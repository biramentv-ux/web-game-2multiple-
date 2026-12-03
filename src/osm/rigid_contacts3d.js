'use strict';
// Server-side oriented-box 3D narrow phase (15-axis separating axis theorem)
// and deterministic sequential impulse response. No third-party solver claims.
// Each body has a centered OBB aligned with its yaw, pitch and roll.
// Works with dynamic 6DoF cars and kinematic OSM AI traffic.
// Not an independently calibrated finite-element crash simulation.
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const V={
  add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],
  sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],
  mul:(a,k)=>[a[0]*k,a[1]*k,a[2]*k],
  dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
  cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
  length:a=>Math.hypot(...a),
  unit:a=>{const n=Math.hypot(...a);return n<1e-10?null:a.map(v=>v/n);}
};
const WIDTH=2.35,HEIGHT=1.65,LENGTH=4.65;
const MASS=1400,IX=2400,IY=2800,IZ=900;
function transform(p){
  const yaw=p.yaw||0,pitch=p.pitch||0,roll=p.roll||0;
  let right=[Math.cos(yaw),0,-Math.sin(yaw)],
    forward=[Math.sin(yaw),0,Math.cos(yaw)],
    up=[0,1,0];
  // pitch about chassis right axis; roll about forward. Keep an
  // orthonormal basis by rebuilding cross products.
  const cp=Math.cos(pitch),sp=Math.sin(pitch),
    cr=Math.cos(roll),sr=Math.sin(roll);
  forward=V.add(V.mul(forward,cp),V.mul(up,sp));
  up=V.sub(V.mul(up,cp),V.mul([Math.sin(yaw),0,Math.cos(yaw)],sp));
  right=V.add(V.mul(right,cr),V.mul(up,sr));
  up=V.cross(forward,right);
  const x=p.x||0,z=p.z||0,
    y=Number.isFinite(p.bodyY)?p.bodyY:Number.isFinite(p.y)?p.y+.69:0;
  return {center:[x,y+.23,z],axes:[right,up,forward],
    half:[(p.widthM||WIDTH)/2,(p.heightM||HEIGHT)/2,(p.lengthM||LENGTH)/2],
    p};
}
function projectRadius(o,axis){
  return o.half.reduce((r,size,i)=>r+size*Math.abs(V.dot(axis,o.axes[i])),0);
}
function detectPair(a,b){
  const A=transform(a),B=transform(b),delta=V.sub(A.center,B.center);
  let min=Infinity,normal=null;
  const axes=[...A.axes,...B.axes];
  for(const u of A.axes)for(const v of B.axes){
    const c=V.unit(V.cross(u,v));if(c)axes.push(c);
  }
  for(const n of axes){
    const overlap=projectRadius(A,n)+projectRadius(B,n)-Math.abs(V.dot(delta,n));
    if(overlap< -1e-7)return null;
    if(overlap<min){
      min=overlap;normal=V.dot(delta,n)>=0?n:V.mul(n,-1);
    }
  }
  if(!normal)return null;
  // Approximate contact manifold: support points from both oriented boxes.
  // Response is collision-grade OBB, but still uses one effective contact.
  function support(o,d){
    return o.axes.reduce((p,axis,i)=>
      V.add(p,V.mul(axis,(V.dot(axis,d)>=0?1:-1)*o.half[i])),
      o.center);
  }
  const ca=support(A,V.mul(normal,-1)),cb=support(B,normal);
  const point=V.mul(V.add(ca,cb),.5);
  return {normal,depth:Math.max(0,min),point,A,B};
}
function invMass(p){
  return p.kinematic===true?0:1/Math.max(500,Number.isFinite(p.massKg)?p.massKg:MASS);
}
function velocity(p){
  return [p.vx||0,p.vy||0,p.vz||0];
}
function inertiaInverse(p,vector,axes){
  if(p.kinematic===true)return [0,0,0];
  const values=[1/IX,1/IY,1/IZ];
  return axes.reduce((v,axis,i)=>V.add(v,V.mul(axis,V.dot(vector,axis)*values[i])),[0,0,0]);
}
function angularVelocity(p,axes){
  return V.add(V.add(V.mul(axes[0],p.pitchRate||0),
    V.mul(axes[1],p.yawRate||0)),V.mul(axes[2],p.rollRate||0));
}
function updateAngular(p,dOmega,axes){
  if(p.kinematic===true)return;
  p.pitchRate=clamp((p.pitchRate||0)+V.dot(dOmega,axes[0]),-3,3);
  p.yawRate=clamp((p.yawRate||0)+V.dot(dOmega,axes[1]),-3,3);
  p.rollRate=clamp((p.rollRate||0)+V.dot(dOmega,axes[2]),-3,3);
}
function pointVelocity(p,axes,offset){
  return V.add(velocity(p),V.cross(angularVelocity(p,axes),offset));
}
function applyImpulse(p,impulse,offset,axes){
  const mass=invMass(p);if(mass===0)return;
  p.vx=(p.vx||0)+impulse[0]*mass;
  p.vy=(p.vy||0)+impulse[1]*mass;
  p.vz=(p.vz||0)+impulse[2]*mass;
  updateAngular(p,inertiaInverse(p,V.cross(offset,impulse),axes),axes);
}
function axisDenominator(A,B,ra,rb,n){
  const u=inertiaInverse(A.p,V.cross(ra,n),A.axes),
    v=inertiaInverse(B.p,V.cross(rb,n),B.axes);
  return invMass(A.p)+invMass(B.p)+
    V.dot(V.cross(u,ra),n)+V.dot(V.cross(v,rb),n);
}
function resolvePair(a,b,{restitution=.13,friction=.55,positionPercent=.6}={}){
  const hit=detectPair(a,b);if(!hit)return null;
  const {normal,depth,point,A,B}=hit;
  const ia=invMass(a),ib=invMass(b),sum=ia+ib;
  if(sum===0)return {...hit,impulse:0};
  const ra=V.sub(point,A.center),rb=V.sub(point,B.center);
  const rv=V.sub(pointVelocity(a,A.axes,ra),pointVelocity(b,B.axes,rb));
  const closing=V.dot(rv,normal);
  let j=0;
  if(closing<0){
    const den=axisDenominator(A,B,ra,rb,normal);
    if(den>1e-9){
      j=-(1+restitution)*closing/den;
      const impulse=V.mul(normal,j);
      applyImpulse(a,impulse,ra,A.axes);
      applyImpulse(b,V.mul(impulse,-1),rb,B.axes);
      // Tangential impulse with Coulomb friction bound: |Jt| <= mu*Jn.
      const relative=V.sub(pointVelocity(a,A.axes,ra),pointVelocity(b,B.axes,rb));
      const tangent=V.sub(relative,V.mul(normal,V.dot(relative,normal)));
      const t=V.unit(tangent);
      if(t){
        const td=axisDenominator(A,B,ra,rb,t);
        if(td>1e-9){
          const jt=clamp(-V.dot(relative,t)/td,-j*friction,j*friction);
          const f=V.mul(t,jt);applyImpulse(a,f,ra,A.axes);
          applyImpulse(b,V.mul(f,-1),rb,B.axes);
        }
      }
    }
  }
  const correction=V.mul(normal,Math.max(depth-.002,0)*positionPercent/sum);
  for(const [p,sign,inv] of [[a,1,ia],[b,-1,ib]]){
    if(inv===0)continue;
    p.x+=sign*correction[0]*inv;
    p.bodyY+=sign*correction[1]*inv;
    p.z+=sign*correction[2]*inv;
    if(Number.isFinite(p.y))p.y+=sign*correction[1]*inv;
    if(j>0){
      p.damage=clamp((p.damage||0)+Math.min(5,j*.00055),0,100);
      p.impact=Math.max(p.impact||0,Math.min(100,j/100));
    }
    p.speed=(p.vx||0)*Math.sin(p.yaw||0)+(p.vz||0)*Math.cos(p.yaw||0);
  }
  return {normal,depth,point,impulse:j};
}
function resolveFleet(cars,{iterations=2}={}){
  // Deterministic order by stable, authoritative ID rather than packet order.
  const ordered=[...cars].filter(c=>c.is6dof===true||c.kinematic===true)
    .sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  let contacts=0;
  for(let iter=0;iter<iterations;iter++){
    for(let i=0;i<ordered.length;i++)for(let j=i+1;j<ordered.length;j++){
      const a=ordered[i],b=ordered[j];
      if(Math.abs(a.x-b.x)>6.5||Math.abs(a.z-b.z)>6.5||
        Math.abs((a.bodyY||0)-(b.bodyY||0))>3.5)continue;
      if(resolvePair(a,b)!==null&&iter===0)contacts++;
    }
  }
  return contacts;
}
module.exports={transform,detectPair,resolvePair,resolveFleet};
