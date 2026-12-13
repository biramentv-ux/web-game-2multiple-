'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const root=path.resolve(__dirname,'..');
const base=path.join(root,'unreal/DyrakRacingUE');
const cpp=name=>fs.readFileSync(path.join(base,'Source/DyrakRacingUE',name),'utf8');

test('ChaosVehicles UE5.9 plugin and module enabled ONLY in Stage12 pilot',()=>{
 const project=JSON.parse(fs.readFileSync(path.join(base,'DyrakRacingUE.uproject'),'utf8'));
 assert.equal(project.Plugins.find(x=>x.Name==='ChaosVehiclesPlugin')?.Enabled,true);
 const cs=cpp('DyrakChaosWheelRig.cpp');
 const build=fs.readFileSync(path.join(base,'Source/DyrakRacingUE/DyrakRacingUE.Build.cs'),'utf8');
 for(const name of ['ChaosVehicles','WebSockets','PhysicsCore'])assert.match(build,new RegExp(name));
 for(const name of ['wheel_fl','wheel_fr','wheel_rl','wheel_rr'])assert.match(cs,new RegExp(name));
 assert.match(cs,/UChaosWheeledVehicleMovementComponent/);
 assert.match(cs,/SetThrottleInput|SetSteeringInput/);
 assert.match(cs,/PHYS_CarConceptDriveRig/);
 assert.match(cs,/SK_CarConceptDriveRig/);
 assert.match(cs,/CHAOS_WHEELED_RIG_BLOCKED/);
 // 97 static meshes are NOT secretly passed off as a working skeletal wheel physics rig.
 assert.equal(fs.existsSync(path.join(base,'Content/Vehicles/CarConcept/SK_CarConceptDriveRig.uasset')),false);
 assert.equal(fs.existsSync(path.join(base,'Content/Vehicles/CarConcept/PHYS_CarConceptDriveRig.uasset')),false);
});
test('real Chaos rigid-body contact QA uses a source-pinned road and real physical collision; no web physics mutation',()=>{
 const s=cpp('DyrakChaosCollisionQA.cpp');
 for(const x of ['SetSimulatePhysics(true)','AddImpulse(','OnComponentHit.AddDynamic',
  'SetNotifyRigidBodyCollision(true)','SetCollisionProfileName(TEXT("BlockAll"))',
  'RoadSourceApproved(','DYRAK_CHAOS_REAL_CONTACT',
  'DYRAK_CHAOS_COLLISION_QA_PASS'])
  assert.ok(s.includes(x),'missing '+x);
 assert.match(s,/chaos-contact-qa/);
 assert.match(s,/NM_Standalone/);
 assert.match(s,/SofiaChaosContacts_VisualOnly/);
 assert.match(s,/auditedGraphSha256/);
 assert.match(s,/roadSourceSha256/);
 assert.match(s,/L!=0\|\|F!=0/); // no uncertain bridge/tunnel road decks
 assert.match(s,/synthetic_barrier=QA_ONLY/);
 assert.doesNotMatch(s,/SetActorEnableCollision\(true\)|ServerSendPose|network_pose/);
});
test('native websocket bridge only sends sequenced input and renders read-only authoritative ghosts',()=>{
 const s=cpp('DyrakAuthorityBridgeQA.cpp');
 assert.match(s,/ws:\/\/127\.0\.0\.1:%d\/ws/);
 assert.match(s,/SofiaAuthorityBridge_VisualOnly/);
 assert.match(s,/NM_Standalone/);
 assert.match(s,/FWebSocketsModule::Get/);
 assert.match(s,/Socket->Send\(Join\)/);
 assert.match(s,/inputAck/);
 assert.match(s,/serverTick/);
 assert.match(s,/server_owned=1/);
 assert.match(s,/SetCollisionEnabled\(ECollisionEnabled::NoCollision\)/);
 assert.match(s,/SetReplicateMovement\(false\)/);
 assert.match(s,/client_pose_uplink=0/);
 assert.doesNotMatch(s,/resumeToken\s*=/);
 assert.doesNotMatch(s,/SetActorLocation\(.*OwnId/);
 assert.match(s,/Ghosts\.Num\(\)>=9/);
 const sender=s.match(/const FString Payload=FString::Printf\(TEXT\(([\s\S]*?)\)\s*,\s*\+\+OutSequence\)/);
 assert.ok(sender,'exact input serializer required');
 assert.doesNotMatch(sender[1],/x:|y:|z:|yaw|speed|damage/);
});
test('native QA maps are truly saved Unreal packages',()=>{
 for(const n of ['SofiaChaosContacts_VisualOnly','SofiaAuthorityBridge_VisualOnly']){
  const b=fs.readFileSync(path.join(base,'Content/QA',n+'.umap'));
  assert.ok(b.length>5000);
  assert.equal(b.readUInt32LE(0),0x9E2A83C1);
 }
});
test('real server 60Hz / snapshots 15Hz and accepted seq contract are untouched',()=>{
 const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
 const network=fs.readFileSync(path.join(root,'src/network.js'),'utf8');
 assert.match(server,/const STEP_SECONDS = 1 \/ 60/);
 assert.match(server,/const SNAPSHOT_INTERVAL = 4/);
 assert.match(server,/serverTick: tick/);
 assert.match(server,/inputAck:Number\.isSafeInteger/);
 assert.match(network,/data.seq<=ws.lastInputSeq/);
 assert.match(network,/CLIENT_INPUT_MIN_MS=25/);
 assert.match(network,/Number\.isSafeInteger\(data.seq\)/);
 const harness=fs.readFileSync(path.join(root,'scripts/qa_native_unreal_authority.cjs'),'utf8');
 assert.match(harness,/server\.listen\(0,'127\.0\.0\.1'/);
 assert.match(harness,/serverRejectedSpoofedPose/);
 assert.match(harness,/maxPlayers,10/);
 assert.match(harness,/nativePass/);
 assert.match(harness,/server\.close/);
});

test('real Chaos 5.9 contact proof has moving 1.4-ton simulated chassis and actual barrier impact',()=>{
 const file=fs.readFileSync(path.join(root,'docs/evidence/stage12-chaos-contact-source-qa.log'),'utf8');
 for(const line of ['DYRAK_CHAOS_QA_VERIFIED_ROAD_SELECTED','DYRAK_CHAOS_QA_BODY_DEBUG',
 'DYRAK_CHAOS_REAL_CONTACT: other=QA_BARRIER','DYRAK_CHAOS_COLLISION_QA_PASS',
 'DYRAK_CHAOS_COLLISION_HEADLESS_RESULT_PASS']) assert.match(file,new RegExp(line));
 assert.match(file,/body_simulates=1/);
 assert.match(file,/barrier_hit=1/);
 assert.match(file,/server_collision_authority=0/);
 assert.match(file,/primitive=UBoxComponent/);
 assert.match(file,/contact_floor=1|source_road=1/);
 assert.doesNotMatch(file,/Fatal error|CHAOS_COLLISION_HEADLESS_RESULT_FAIL/);
});
test('real 10-client original Node server and native UE active-race WS proof is verified',()=>{
 const p=path.join(root,'docs/evidence/stage12-native-authority-live-10client-qa.json');
 const o=JSON.parse(fs.readFileSync(p,'utf8'));
 assert.equal(o.server,'existing_unmodified_server_js');
 assert.equal(o.nativeWelcome,true);
 assert.equal(o.nativeSnapshot,true);
 assert.equal(o.nativePass,true);
 assert.equal(o.ueProcessExit,0);
 assert.equal(o.roomStarted,true);
 assert.ok(o.hostSnapshots>=15);
 assert.ok(o.hostLastInputAck>=2);
 assert.ok(o.hostLastTick>0);
 assert.equal(o.maxPlayers,10);
 assert.equal(o.serverRejectedSpoofedPose,true);
 assert.equal(o.activeBotInputs,true);
 assert.ok(o.nativeOutputMarkers.some(x=>x.includes('DYRAK_AUTHORITY_NATIVE_WS_PASS')));
 assert.ok(o.nativeOutputMarkers.some(x=>x.includes('cars=10')));
 assert.ok(o.nativeOutputMarkers.some(x=>x.includes('ghosts=9')));
 assert.equal(o.nativeOutputMarkers.some(x=>/resumeToken=|Bearer |Authorization:/.test(x)),false);
});
test('unverified Chaos skeletal-wheel rig cannot become an authoritative vehicle or silently simulate',()=>{
 const s=cpp('DyrakChaosWheelRig.cpp');
 assert.match(s,/GetNetMode\(\)!=NM_Standalone/);
 assert.match(s,/if\(!Rig\|\|!Physics/);
 assert.match(s,/CHAOS_WHEELED_RIG_BLOCKED/);
 assert.match(s,/SetReplicateMovement\(false\)/);
 assert.match(s,/GetRefSkeleton\(\).FindBoneIndex/);
 const n=cpp('DyrakAuthorityBridgeQA.cpp');
 assert.match(n,/RaceStatus!=TEXT\("racing"\)/);
 assert.match(n,/\+\+ConfirmedSnapshots;PlayersInLastSnapshot=Cars->Num\(\)/);
 assert.match(n,/LastServerTick=/);
});
