#!/usr/bin/env python3
"""Reproducible REAL HTDemucs ONNX inference benchmark, never mock tensors.

Model is user/operator-supplied (pinned MIT model recommended).
No model weights, private music or reference audio leave the host.
GPU VRAM is reported ONLY if a real CUDA GPU process is measurable.
Synthetic references are a smoke test, NOT a MUSDB18/music-quality score.
"""
import argparse
import hashlib
import json
import math
import os
import platform
import subprocess
import threading
import time
from pathlib import Path

RATE=44100
N=343980
MODEL_SHA256="d05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a"
ROLES=("drums","bass","other","vocals")

def sha256_file(file):
    digest=hashlib.sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda:stream.read(1024*1024),b""):
            digest.update(chunk)
    return digest.hexdigest()

def synthetic_sources(np):
    x=np.arange(N,dtype=np.float64)/RATE
    def stereo(signal):
        return np.stack((signal,signal*.94),axis=0).astype(np.float32)
    # Separately known signals, intentionally NOT realistic musical training
    # data. Four independent sources exercise actual ONNX inference and QA.
    drums=0.08*np.exp(-((x%0.5)/.035)**2)*np.sin(2*np.pi*130*x)
    bass=0.09*np.sin(2*np.pi*75*x)
    other=.055*np.sin(2*np.pi*440*x)+.04*np.sin(2*np.pi*554.37*x)
    vocals=.075*np.sin(2*np.pi*(225*x+15*np.sin(2*np.pi*.8*x)))
    sources=np.stack([stereo(s) for s in (drums,bass,other,vocals)])
    return sources.sum(axis=0).astype(np.float32),sources

def audio_sources(np,mixture,references):
    import soundfile as sf
    def read(file):
        audio,rate=sf.read(str(file),dtype="float32",always_2d=True)
        if rate!=RATE or audio.shape[1]!=2 or audio.shape[0]<N:
            raise ValueError("Need at least 343980 frames of 44.1k stereo WAV")
        return audio[:N].T.copy()
    mix=read(mixture)
    stem=np.stack([read(references/str(role+".wav")) for role in ROLES])
    return mix,stem

def si_sdr_db(np,reference,estimate):
    a=reference.astype(np.float64).ravel()
    b=estimate.astype(np.float64).ravel()
    truth=float(a@a)
    if truth<1.e-12:return None
    projection=float(a@b)/truth
    desired=a*projection
    power=float(desired@desired)
    residual=float(((b-desired)**2).sum())
    if power<1.e-14:return -120.
    return float(np.clip(10*np.log10(power/max(1.e-14,residual)),-120,120))

def gpu_process_memory_mib(pid):
    try:
        result=subprocess.run(["nvidia-smi","--query-compute-apps=pid,used_gpu_memory",
          "--format=csv,noheader,nounits"],capture_output=True,text=True,timeout=2,check=True)
        for line in result.stdout.splitlines():
            cols=[v.strip() for v in line.split(",")]
            if len(cols)==2 and cols[0]==str(pid):
                return float(cols[1])
    except (FileNotFoundError,subprocess.TimeoutExpired,subprocess.CalledProcessError,
            ValueError):
        return None
    return None

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model",type=Path,required=True)
    parser.add_argument("--sha256",default=MODEL_SHA256)
    parser.add_argument("--provider",choices=("cpu","cuda"),default="cpu")
    parser.add_argument("--mixture",type=Path)
    parser.add_argument("--references",type=Path)
    parser.add_argument("--report",type=Path,required=True)
    args=parser.parse_args()
    if bool(args.mixture)!=bool(args.references):
        parser.error("Provide BOTH a reference mixture WAV and a four-stem reference folder.")
    if not (len(args.sha256)==64 and all(ch in "0123456789abcdef" for ch in args.sha256.lower())):
        parser.error("Expected real SHA-256 reference digest.")
    if args.model.stat().st_size<1024*1024 or args.model.stat().st_size>500*1024*1024:
        parser.error("Unexpected model size.")
    digest=sha256_file(args.model)
    if digest!=args.sha256.lower():
        parser.error("ONNX model SHA-256 mismatch; inference refused.")
    import numpy as np
    import onnxruntime as ort
    import psutil
    if args.mixture:
        audio,truth=audio_sources(np,args.mixture,args.references)
        source="user_provided_real_reference_wav"
    else:
        audio,truth=synthetic_sources(np)
        source="deterministic_synthetic_only_not_music_quality"
    expected_provider={"cpu":"CPUExecutionProvider","cuda":"CUDAExecutionProvider"}[args.provider]
    if expected_provider not in ort.get_available_providers():
        parser.error("Requested execution provider is unavailable, no silent CPU fallback.")
    ram_samples=[]
    gpu_samples=[]
    stop=threading.Event()
    process=psutil.Process(os.getpid())
    def monitor():
        while not stop.wait(.08):
            ram_samples.append(process.memory_info().rss/(1024*1024))
            if args.provider=="cuda":
                used=gpu_process_memory_mib(os.getpid())
                if used is not None:gpu_samples.append(used)
    thread=threading.Thread(target=monitor,daemon=True)
    thread.start()
    started=time.perf_counter()
    try:
        options=ort.SessionOptions()
        options.intra_op_num_threads=2
        session=ort.InferenceSession(str(args.model),options,providers=[expected_provider])
        if session.get_providers()[0]!=expected_provider:
            raise RuntimeError("Requested execution provider not actually selected.")
        load_s=time.perf_counter()-started
        names=[x.name for x in session.get_inputs()]
        outputs=[x.name for x in session.get_outputs()]
        if len(names)!=1 or len(outputs)!=1:
            raise ValueError("Need exactly one mix input and one stems output.")
        input_data=audio[np.newaxis,...].astype(np.float32,copy=False)
        run_started=time.perf_counter()
        predicted=session.run(outputs,{names[0]:input_data})[0]
        run_s=time.perf_counter()-run_started
        if predicted.shape!=(1,4,2,N) or not np.isfinite(predicted).all():
            raise ValueError("Real model inference returned invalid 4-stem tensor.")
        out=predicted[0]
        discrepancy=audio-out.sum(axis=0)
        baseline=float((audio.astype(np.float64)**2).sum())
        error=float((discrepancy.astype(np.float64)**2).sum())
        residual_db=10*math.log10(max(error,1.e-14)/max(baseline,1.e-14))
        scores={role:si_sdr_db(np,truth[i],out[i]) for i,role in enumerate(ROLES)}
    finally:
        stop.set()
        thread.join(timeout=5)
    report={
      "schema":"vector-real-onnx-qa-v1",
      "model_repo":"StemSplitio/htdemucs-onnx",
      "model_file_sha256":digest,
      "model_license_card":"MIT (operator must verify licensing before reuse)",
      "model_inference_performed":True,
      "provider_requested":args.provider,
      "provider_actual":session.get_providers()[0],
      "sample_rate":RATE,"frames":N,"stems":list(ROLES),
      "model_load_seconds":round(load_s,4),
      "inference_seconds":round(run_s,4),
      "realtime_factor":round(run_s/(N/RATE),4),
      "peak_process_ram_mib":round(max(ram_samples+[process.memory_info().rss/(1024*1024)]),2),
      "peak_cuda_process_vram_mib":round(max(gpu_samples),2) if gpu_samples else None,
      "gpu_vram_verified":bool(gpu_samples),
      "platform":platform.system(),
      "reference_source":source,
      "synthetic_music_quality_claim":False,
      "relative_mix_reconstruction_db":round(residual_db,3),
      "si_sdr_db_per_role":{k:round(v,3) if v is not None else None for k,v in scores.items()},
      "limitations":[
         "Synthetic source SI-SDR does NOT represent real-song separation quality",
         "No independent MUSDB18 benchmark unless legally provided as --references",
         "GPU process VRAM is unknown unless nvidia-smi exposes this process",
         "No model weights or audio copied into this JSON report"
      ]
    }
    args.report.parent.mkdir(parents=True,exist_ok=True)
    with args.report.open("x",encoding="utf-8") as stream:
        json.dump(report,stream,indent=2)
        stream.write("\n")
    print(json.dumps(report,indent=2))

if __name__=="__main__":
    main()
