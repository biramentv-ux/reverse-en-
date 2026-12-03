// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: Copyright (c) 2024-present ESEngine Team
// Adapted for VECTOR DJ from esengine/estella, commit
// 36d22aa440674a380f218086a2eff8a4f3942b91:
// sdk/src/ui/binding/signal.ts & sdk/src/ui/collection/kinetic-scroll.ts
// Changes: TypeScript erased, Vec2 represented by plain objects; no ECS/WASM.
// https://github.com/esengine/estella/blob/36d22aa440674a380f218086a2eff8a4f3942b91/LICENSE
//
// Source design: reactive signals notify only when Object.is changes and
// snapshot subscribers, and inertia uses EMA sampling plus exponential decay.

export function signal(initial) {
  let value=initial;
  const subs=new Set();
  const set=next=>{
    if(Object.is(next,value))return;
    value=next;
    for(const fn of [...subs])fn(value);
  };
  return {
    get:()=>value,set,
    update:fn=>set(fn(value)),
    subscribe:fn=>{
      if(typeof fn!=='function')throw TypeError('subscriber must be callable');
      subs.add(fn);
      return ()=>subs.delete(fn);
    }
  };
}

export class KineticScroll {
  constructor({decelerationRate=.135,restVelocity=4,sampleRate=12}={}){
    if(!(decelerationRate>0&&decelerationRate<=1)&&decelerationRate!==0)
      throw RangeError('decelerationRate must be between 0 and 1');
    if(!Number.isFinite(restVelocity)||restVelocity<0||
       !Number.isFinite(sampleRate)||sampleRate<=0)
      throw RangeError('Invalid kinetic scroll sampling values');
    this.decayLog_=Math.log(decelerationRate);
    this.restVelocity_=restVelocity;
    this.sampleRate_=sampleRate;
    this.velocity_={x:0,y:0};
    this.dragging_=false;
  }
  beginDrag(){this.dragging_=true;this.velocity_={x:0,y:0};}
  sample(delta,dt){
    if(!this.dragging_||!Number.isFinite(dt)||dt<=0)return;
    const instant={x:delta.x/dt,y:delta.y/dt};
    if(!Number.isFinite(instant.x)||!Number.isFinite(instant.y))return;
    const blend=1-Math.exp(-this.sampleRate_*dt);
    this.velocity_.x+=(instant.x-this.velocity_.x)*blend;
    this.velocity_.y+=(instant.y-this.velocity_.y)*blend;
  }
  endDrag(){this.dragging_=false;}
  stop(){this.dragging_=false;this.velocity_={x:0,y:0};}
  killAxis(axis){if(axis!=='x'&&axis!=='y')throw RangeError('Unknown axis');this.velocity_[axis]=0;}
  isDragging(){return this.dragging_;}
  isCoasting(){return !this.dragging_&&Math.hypot(this.velocity_.x,this.velocity_.y)>this.restVelocity_;}
  getVelocity(){return {...this.velocity_};}
  tick(dt){
    if(this.dragging_||!Number.isFinite(dt)||dt<=0)return {x:0,y:0};
    const speed=Math.hypot(this.velocity_.x,this.velocity_.y);
    if(!(speed>this.restVelocity_))return {x:0,y:0};
    const decay=Math.exp(this.decayLog_*dt);
    const atRest=speed*decay<=this.restVelocity_;
    const movingTime=atRest&&this.restVelocity_>0&&this.decayLog_<0?
      Math.min(dt,Math.log(this.restVelocity_/speed)/this.decayLog_):dt;
    const integratedTime=this.decayLog_===-Infinity?0:
      this.decayLog_===0?movingTime:Math.expm1(this.decayLog_*movingTime)/this.decayLog_;
    const delta={x:this.velocity_.x*integratedTime,y:this.velocity_.y*integratedTime};
    this.velocity_.x*=decay;
    this.velocity_.y*=decay;
    if(atRest)this.velocity_={x:0,y:0};
    return delta;
  }
}
