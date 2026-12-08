'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const base=path.join(root,'unreal/DyrakRacingUE/Source/DyrakRacingUE');
const streamer=fs.readFileSync(path.join(base,'DyrakPlovdivVisualStreamer.cpp'),'utf8');
const tile=fs.readFileSync(path.join(base,'DyrakVerifiedTileActor.cpp'),'utf8');
const actorHeader=fs.readFileSync(path.join(base,'DyrakVerifiedTileActor.h'),'utf8');
const gameMode=fs.readFileSync(path.join(base,'DyrakPreviewGameMode.cpp'),'utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(root,
  'unreal/DyrakRacingUE/Content/OSM/Plovdiv/manifest.json')));

test('the C++ manager only accepts SHA-pinned Plovdiv visual manifest and no more than nine cells',()=>{
  assert.equal(manifest.roadCells,470);
  assert.match(streamer,/ExpectedVerifiedCells = 470/);
  assert.match(streamer,/Root->TryGetStringField\(TEXT\("graphSha256"\),GraphSha\)/);
  assert.match(streamer,/Root->TryGetStringField\(TEXT\("snapshotSha256"\),RoadSourceSha\)/);
  assert.match(streamer,/RoadSourceSha.Len\(\) != 64/);
  assert.match(streamer,/TileCount != ExpectedVerifiedCells/);
  assert.match(streamer,/FMath::Clamp\(StreamingRadiusInTiles,0,1\)/);
  assert.match(streamer,/for \(int32 DX=-Radius; DX<=Radius/);
  assert.match(streamer,/for \(int32 DY=-Radius; DY<=Radius/);
  assert.match(streamer,/SinceLastRefresh < 0\.75f/);
  assert.match(streamer,/RefreshVisibleCells\(\)/);
});
test('original Sofia mode stays default while Plovdiv requires explicit safe path and provenance',()=>{
  assert.match(actorHeader,/VisualRelativePath = TEXT\("OSM\/sofia_verified_center_tile\.json"\)/);
  assert.match(actorHeader,/RequiredCity = TEXT\("Sofia"\)/);
  assert.match(tile,/ConfigureVerifiedPlovdivTile/);
  assert.match(tile,/VisualRelativePath = TEXT\("OSM\/Plovdiv\/Tiles\/"\)/);
  assert.match(tile,/FileName\.Contains\(TEXT\("\.\."\)\)/);
  assert.match(tile,/Cell != RequiredCellId/);
  assert.match(tile,/GetStringField\(TEXT\("auditedGraphSha256"\)\)/);
  assert.match(tile,/GetStringField\(TEXT\("roadSourceSha256"\)\)/);
  assert.match(tile,/GetStringField\(TEXT\("license"\)\) != TEXT\("ODbL-1\.0"\)/);
  assert.match(gameMode,/SpawnActor<ADyrakVerifiedTileActor>/);
  assert.doesNotMatch(gameMode,/SpawnActor<ADyrakPlovdivVisualStreamer>/);
});
test('visual-only instancing cannot update road/physics/network game state',()=>{
  assert.match(streamer,/SpawnActorDeferred<ADyrakVerifiedTileActor>/);
  assert.match(streamer,/FinishSpawningActor\(Tile,SpawnAt\)/);
  assert.match(streamer,/It\.Value\(\)->Destroy\(\)/);
  assert.match(tile,/SetCollisionEnabled\(ECollisionEnabled::NoCollision\)/);
  assert.doesNotMatch(streamer,/WebSocket|ChaosVehicle|Replication|AntiCheat|SetPhysicsLinearVelocity|SetActorLocation|SetActorRotation/);
  assert.doesNotMatch(tile,/WebSocket|ChaosVehicle|SetPhysicsLinearVelocity/);
  assert.match(streamer,/Plovdiv visual tile manifest failed closed/);
});
