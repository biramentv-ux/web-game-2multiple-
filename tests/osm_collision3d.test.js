'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {downRayAt,fourWheelRays,polygonPrismOverlap}=require('../src/osm/collision3d');
const deck=[{vertices:[[-20,6,-20],[20,6,-20],[20,6,20]],source:'surveyor:unit-test-only'},
 {vertices:[[-20,6,-20],[20,6,20],[-20,6,20]],source:'surveyor:unit-test-only'}];
const ground=[{vertices:[[-20,0,-20],[20,0,-20],[20,0,20]],source:'test-ground'},
 {vertices:[[-20,0,-20],[20,0,20],[-20,0,20]],source:'test-ground'}];
const mesh=ground.concat(deck);
test('3D raycast resolves overpass surfaces by actual height, not OSM layer tag',()=>{
  const top=downRayAt(0,8,0,mesh,20);
  assert.equal(top.y,6);
  assert.equal(top.source,'surveyor:unit-test-only');
  const below=downRayAt(0,3,0,mesh,20);
  assert.equal(below.y,0);
  assert.equal(downRayAt(0,-1,0,mesh,20),null);
  const car={x:0,z:0,yaw:0,bodyY:8,pitch:0,roll:0};
  const rays=fourWheelRays(car,mesh,3);
  assert.equal(rays.length,4);
  assert.equal(rays.filter(r=>Math.abs(r.hit?.y-6)<1e-8).length,4);
  car.bodyY=2;
  assert.equal(fourWheelRays(car,mesh,3).filter(r=>Math.abs(r.hit?.y)<1e-8).length,4);
});
test('polygonal 3D obstacles have true vertical clearance and sideways SAT collision',()=>{
  const wall={polygon:[[-2,-2],[2,-2],[2,2],[-2,2]],bottom:6,top:7};
  assert.equal(polygonPrismOverlap({x:0,y:2,z:0},wall),false);
  assert.equal(polygonPrismOverlap({x:0,y:6,z:0},wall),true);
  assert.equal(polygonPrismOverlap({x:30,y:6,z:0},wall),false);
  assert.equal(polygonPrismOverlap({x:0,y:6,z:0}, {polygon:[],bottom:0,top:8}),false);
});
