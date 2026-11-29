import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,readFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {auditLocalOnnxModel} from '../scripts/audit-local-onnx.mjs';
import {auditRealXmlFolder} from '../scripts/audit-real-xml-fixtures.mjs';
import {mountNativeControls} from '../public/native-controls-ui.js';
import {midiTargets} from '../public/midi-targets.js';
import {xml} from './helpers/dom.mjs';

test('Local ONNX provenance audit verifies sha256 and explicit weights rights declaration',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'vector-ai-rights-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'local.onnx'),manifest=path.join(dir,'rights.json');
 const contents=Buffer.alloc(2048,42);
 await writeFile(file,contents);
 const declaration={
  schema:'vector-model-attestation-v1',model:'Operator-supplied test graph',
  sha256:createHash('sha256').update(contents).digest('hex'),
  weightsLicense:'Example-Test-License',
  licenseEvidence:'https://example.org/weights/license',
  localUseAuthorized:true,redistributionAuthorized:false
 };
 await writeFile(manifest,JSON.stringify(declaration));
 const report=await auditLocalOnnxModel(file,manifest);
 assert.equal(report.verifiedHash,true);
 assert.equal(report.redistributionAttested,false);
 assert.deepEqual(Object.keys(report).includes('filePath'),false);
 await writeFile(manifest,JSON.stringify({...declaration,sha256:'0'.repeat(64)}));
 await assert.rejects(auditLocalOnnxModel(file,manifest),/digest/);
 await writeFile(manifest,JSON.stringify({...declaration,weightsLicense:'unknown'}));
 await assert.rejects(auditLocalOnnxModel(file,manifest),/rights declaration/);
});
test('Private XML corpus audit never copies artists or track paths into its report',async t=>{
 const folder=await mkdtemp(path.join(tmpdir(),'vector-private-xml-'));
 t.after(()=>rm(folder,{recursive:true,force:true}));
 await writeFile(path.join(folder,'real-export-test.xml'),xml);
 const report=await auditRealXmlFolder(folder);
 assert.equal(report.total,1);
 assert.equal(report.ok,true);
 assert.equal(report.compatible,1);
 assert.match(report.fixtures[0].source_sha256,/^[a-f0-9]{64}$/);
 assert.doesNotMatch(JSON.stringify(report),/TrackID=|Location=|Artist=|Epiphany|Mix/);
 await writeFile(path.join(folder,'bad.xml'),xml.replace('</DJ_PLAYLISTS>','<EXTRA_METADATA/></DJ_PLAYLISTS>'));
 const broken=await auditRealXmlFolder(folder);
 assert.equal(broken.ok,false);
 assert.equal(broken.failed,1);
 assert.equal(broken.fixtures[0].issues?.unsupported_xml_elements,1);
});
test('Native controls are Electron-only, fail closed in browsers and offer MIDI-learn targets',async()=>{
 const dom=new JSDOM('<!doctype html><html><head></head><body><header></header></body></html>');
 const doc=dom.window.document;
 assert.equal(mountNativeControls({document:doc,bridge:null}),null);
 const targets=midiTargets(doc);
 assert.ok(targets.some(t=>t.id==='native.deck.a.toggle'));
 assert.ok(targets.some(t=>t.id==='native.crossfade'));
 let callback=null;
 const received=[];
 const bridge={
  snapshot:async()=>({available:true,running:true,deckCount:2,playing:[true,true,false,false]}),
  subscribe:fn=>{callback=fn;return()=>{};},
  control:async request=>{
   received.push(request);
   return {available:true,running:true,deckCount:2,
     playing:request.action==='pause'?[false,true,false,false]:[true,true,false,false]};
  }
 };
 const output=mountNativeControls({document:doc,bridge});
 assert.ok(output);
 await new Promise(resolve=>setImmediate(resolve)); // Wait for snapshot() and async view update.
 const buttons=[...doc.querySelectorAll('.native-deck-toggle')];
 assert.equal(buttons.length,4);
 assert.equal(buttons[2].disabled,true);
 await buttons[0].onclick();
 assert.deepEqual(received[0],{action:'pause',deck:0});
 const fade=doc.querySelector('.native-crossfade');
 fade.value='-0.5';await fade.oninput();
 assert.deepEqual(received[1],{action:'crossfade',value:-.5});
 const scratch=doc.querySelector('.native-scratch-speed[data-deck="0"]');
 assert.ok(scratch);
 scratch.value='-1.25';
 await scratch.oninput();
 assert.deepEqual(received.at(-1),{action:'scratch',deck:0,value:-1.25});
 await scratch.onchange();
 assert.deepEqual(received.at(-1),{action:'scratchOff',deck:0});
 assert.ok(midiTargets(doc).some(target=>target.id==='native.deck.a.scratchSpeed'));

 callback({available:true,running:false,deckCount:0,playing:[]});
 assert.equal(buttons[0].disabled,true);
 output.dispose();
 dom.window.close();
});
