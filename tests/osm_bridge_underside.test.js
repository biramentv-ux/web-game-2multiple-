'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/osm/surface_world');
const roof=[
  {vertices:[[-10,2,-10],[10,2,-10],[10,2,10]],source:'synthetic-fixture'},
  {vertices:[[-10,2,-10],[10,2,10],[-10,2,10]],source:'synthetic-fixture'}
];
test('real 3D underside mesh stops a roof only when its measured slab intersects',()=>{
  const colliding=S.detectUndersideContact({x:0,z:0,bodyY:1.1,yaw:.3},roof);
  assert.ok(colliding.length>=1);
  assert.ok(colliding.every(h=>h.penetration>0&&h.undersideY===2));
  assert.equal(S.detectUndersideContact({x:0,z:0,bodyY:.2,yaw:0},roof).length,0);
  assert.equal(S.detectUndersideContact({x:0,z:0,bodyY:4,yaw:0},roof).length,0);
  assert.equal(S.detectUndersideContact({x:100,z:0,bodyY:1.1,yaw:0},roof).length,0);
});
test('unmeasured real-city bridge underside remains absent rather than invented',()=>{
  assert.deepEqual(S.collideBridgeUnderside({x:0,z:0,bodyY:.8,yaw:0}),[]);
  assert.equal(S.undersideTrianglesForCell('0:0').length,0);
});
