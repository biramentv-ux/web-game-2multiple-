#include "DyrakAuthorityBridgeQA.h"

#include "IWebSocket.h"
#include "WebSocketsModule.h"
#include "Components/StaticMeshComponent.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "Engine/StaticMeshActor.h"
#include "Engine/World.h"
#include "HAL/PlatformMisc.h"
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"

ADyrakAuthorityBridgeQA::ADyrakAuthorityBridgeQA()
{
    PrimaryActorTick.bCanEverTick=true;
    bReplicates=false;
    SetReplicateMovement(false);
    SetActorEnableCollision(false);
    Tags.Add(TEXT("StandaloneLoopbackNetworkQA_ServerAuthoritative_NoUEReplication"));
}

void ADyrakAuthorityBridgeQA::BeginPlay()
{
    Super::BeginPlay();
    if(!FParse::Param(FCommandLine::Get(),TEXT("dyrak-authority-qa")))
    {
        SetActorTickEnabled(false);return; // optional only; no production traffic
    }
    if(!GetWorld()||GetNetMode()!=NM_Standalone||
       !GetWorld()->GetMapName().Contains(TEXT("SofiaAuthorityBridge_VisualOnly")))
    {
        Finish(false,TEXT("wrong map/netmode"));return;
    }
    int32 Port=0;
    if(!FParse::Value(FCommandLine::Get(),TEXT("DyrakWSQAPort="),Port)||
       Port<1024||Port>65535)
    {
        Finish(false,TEXT("invalid loopback port"));return;
    }
    if(!FParse::Value(FCommandLine::Get(),TEXT("DyrakWSQARoom="),RoomCode)||
       RoomCode.Len()!=6)
    {
        Finish(false,TEXT("invalid room id"));return;
    }
    for(TCHAR C:RoomCode)if(C<TEXT('0')||C>TEXT('9'))
    {
        Finish(false,TEXT("invalid room digits"));return;
    }
    const FString Url=FString::Printf(TEXT("ws://127.0.0.1:%d/ws"),Port);
    Socket=FWebSocketsModule::Get().CreateWebSocket(Url);
    Socket->SetTextMessageMemoryLimit(4*1024*1024);
    Socket->OnConnected().AddUObject(this,&ADyrakAuthorityBridgeQA::HandleConnected);
    Socket->OnMessage().AddUObject(this,&ADyrakAuthorityBridgeQA::HandleMessage);
    Socket->OnConnectionError().AddUObject(this,&ADyrakAuthorityBridgeQA::HandleError);
    Socket->Connect();
    UE_LOG(LogTemp,Display,
        TEXT("DYRAK_AUTHORITY_NATIVE_WS_CONNECTING loopback_only=1 room=%s client_pose_uplink=0 server_port=%d"),
        *RoomCode,Port);
}

void ADyrakAuthorityBridgeQA::HandleConnected()
{
    if(!Socket||!Socket->IsConnected()||bStopped)return;
    const FString Join=FString::Printf(TEXT(
        "{\"type\":\"join\",\"code\":\"%s\",\"name\":\"NativeUEQA\"}"),*RoomCode);
    Socket->Send(Join);
}
void ADyrakAuthorityBridgeQA::HandleError(const FString& Error)
{
    // Do not log full connection payloads/resume tokens.
    UE_LOG(LogTemp,Error,TEXT("DYRAK_AUTHORITY_NATIVE_WS_ERROR (redacted)"));
    Finish(false,TEXT("WebSocket transport error"));
}
void ADyrakAuthorityBridgeQA::HandleMessage(const FString& Text)
{
    if(bStopped||Text.Len()>4000000)return;
    TSharedPtr<FJsonObject> Root;
    if(!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text),Root)||
       !Root.IsValid())return;
    FString Type;
    if(!Root->TryGetStringField(TEXT("type"),Type))return;
    if(Type==TEXT("welcome"))
    {
        FString Code,Id;
        if(!Root->TryGetStringField(TEXT("code"),Code)||
           !Root->TryGetStringField(TEXT("id"),Id)||
           Code!=RoomCode||Id.IsEmpty()||Id.Len()>128)
        {
            Finish(false,TEXT("welcome room/id mismatch"));return;
        }
        // Never log or store the server-supplied resumeToken in this QA.
        OwnId=Id;bAccepted=true;
        UE_LOG(LogTemp,Display,
            TEXT("DYRAK_AUTHORITY_WELCOME_VERIFIED room_match=1 opaque_id=1 private_resume_token_not_logged=1"));
    }
    else if(Type==TEXT("state")&&bAccepted)
    {
        if(!AcceptSnapshot(Root))
            Finish(false,TEXT("malformed/out-of-order server state"));
    }
    else if(Type==TEXT("error"))
        Finish(false,TEXT("server rejected native QA client"));
}
bool ADyrakAuthorityBridgeQA::AcceptSnapshot(const TSharedPtr<FJsonObject>& Root)
{
    FString MapId;
    double ServerTick=0,Ack=-1;
    if(!Root->TryGetStringField(TEXT("mapId"),MapId)||
       MapId!=TEXT("sofia-osm")||
       !Root->TryGetNumberField(TEXT("serverTick"),ServerTick)||
       !FMath::IsFinite(ServerTick)||ServerTick<0||
       FMath::FloorToDouble(ServerTick)!=ServerTick||
       (int64)ServerTick%4!=0||
       ServerTick<=LastServerTick||
       !Root->TryGetNumberField(TEXT("inputAck"),Ack)||
       !FMath::IsFinite(Ack)||FMath::FloorToDouble(Ack)!=Ack||
       Ack < -1 || Ack > OutSequence)return false;

    const TArray<TSharedPtr<FJsonValue>>* Cars=nullptr;
    if(!Root->TryGetArrayField(TEXT("cars"),Cars)||!Cars||
       Cars->Num()<1||Cars->Num()>10)return false;
    TSet<FString> Seen;
    bool bOwnCar=false;
    UStaticMesh* Cube=LoadObject<UStaticMesh>(
        nullptr,TEXT("/Engine/BasicShapes/Cube.Cube"));
    for(const auto& Item:*Cars)
    {
        if(!Item.IsValid()||Item->Type!=EJson::Object)return false;
        const auto Car=Item->AsObject();
        FString Id;
        double X,Z,Yaw,Speed;
        if(!Car->TryGetStringField(TEXT("id"),Id)||
           Id.IsEmpty()||Id.Len()>128||Seen.Contains(Id)||
           !Car->TryGetNumberField(TEXT("x"),X)||
           !Car->TryGetNumberField(TEXT("z"),Z)||
           !Car->TryGetNumberField(TEXT("yaw"),Yaw)||
           !Car->TryGetNumberField(TEXT("speed"),Speed)||
           !FMath::IsFinite(X)||!FMath::IsFinite(Z)||
           !FMath::IsFinite(Yaw)||!FMath::IsFinite(Speed)||
           FMath::Abs(X)>100000||FMath::Abs(Z)>100000||
           FMath::Abs(Speed)>1000)return false;
        Seen.Add(Id);
        if(Id==OwnId){bOwnCar=true;continue;}
        // Ghosts are read-only, NO COLLISION, never set server/Chaos authority.
        if(!GetWorld()||!Cube)continue;
        AStaticMeshActor* Ghost=Ghosts.FindRef(Id);
        if(!Ghost||!IsValid(Ghost))
        {
            Ghost=GetWorld()->SpawnActor<AStaticMeshActor>();
            if(!Ghost)return false;
            UStaticMeshComponent* M=Ghost->GetStaticMeshComponent();
            M->SetMobility(EComponentMobility::Movable);
            M->SetStaticMesh(Cube);
            M->SetCollisionEnabled(ECollisionEnabled::NoCollision);
            M->SetCanEverAffectNavigation(false);
            Ghost->SetActorScale3D(FVector(4.0,1.8,.6));
            Ghost->Tags.Add(TEXT("ServerAuthoritativeSnapshotGhost_NoCollision"));
            Ghosts.Add(Id,Ghost);
        }
        // OSM x/z are meters. The server owns exact pose, this is render-only.
        double Height=0;
        if(!Car->TryGetNumberField(TEXT("y"),Height)||
           !FMath::IsFinite(Height)) Height=0; // 2D server mode; vertical not surveyed
        const FVector Position(X*100.,Z*100.,Height*100.+120.);
        if(Ghost->GetActorLocation().IsNearlyZero())
            Ghost->SetActorLocation(Position);
        else
            Ghost->SetActorLocation(FMath::VInterpTo(
                Ghost->GetActorLocation(),Position,1.f/15.f,12.f));
        Ghost->SetActorRotation(FRotator(
            0,FMath::RadiansToDegrees(Yaw),0));
    }
    if(!bOwnCar)return false;
    FString RaceStatus;if(!Root->TryGetStringField(TEXT("status"),RaceStatus))return false;
    LastServerTick=(int64)ServerTick;LastAck=FMath::Max(LastAck,(int32)Ack);
    if(RaceStatus!=TEXT("racing")){if(((int64)ServerTick%240)==0)UE_LOG(LogTemp,Display,TEXT("DYRAK_AUTHORITY_RACE_GATE status=%s tick=%.0f"),*RaceStatus,ServerTick);return true;}UE_LOG(LogTemp,Verbose,TEXT("DYRAK_AUTHORITY_RACING_FRAME tick=%.0f"),ServerTick);
    ++ConfirmedSnapshots;PlayersInLastSnapshot=Cars->Num();
    if(ConfirmedSnapshots%20==1)
        UE_LOG(LogTemp,Display,
            TEXT("DYRAK_AUTHORITY_NATIVE_SNAPSHOT: tick=%lld cars=%d server_owned=1 input_ack=%d native_ghosts=%d"),
            LastServerTick,PlayersInLastSnapshot,LastAck,Ghosts.Num());
    return true;
}
void ADyrakAuthorityBridgeQA::SendInput()
{
    if(!bAccepted||!Socket||!Socket->IsConnected())return;
    // STRICT input-only uplink; no x/z/y/yaw/velocity/damage fields EVER.
    const FString Payload=FString::Printf(TEXT(
       "{\"type\":\"input\",\"seq\":%d,\"input\":{\"throttle\":0.28,\"brake\":0,\"reverse\":false,\"steer\":0,\"nitro\":false,\"handbrake\":false,\"focus\":false}}"),
        ++OutSequence);
    Socket->Send(Payload);
}
void ADyrakAuthorityBridgeQA::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    if(bStopped)return;
    Timer+=DeltaSeconds;
    TestTime+=DeltaSeconds;
    if(Timer>=.08f){Timer=0;SendInput();}
    if(ConfirmedSnapshots>=15&&PlayersInLastSnapshot==10&&
       LastAck>=3&&Ghosts.Num()>=9)
        Finish(true,TEXT("60Hz authoritative server / 15Hz snapshots / 10 valid players / inputAck validated"));
    else if(TestTime>=30.f)
        Finish(false,TEXT("missing input acknowledgements or 10-player authoritative snapshots"));
}
void ADyrakAuthorityBridgeQA::Finish(bool bPass,const FString& Reason)
{
    if(bStopped)return;
    bStopped=true;
    UE_LOG(LogTemp,Display,TEXT("DYRAK_AUTHORITY_NATIVE_WS_%s: snapshots=%d players=%d ghosts=%d last_server_tick=%lld last_input_ack=%d client_pose_uplink=0 reason=%s"),
        bPass?TEXT("PASS"):TEXT("FAIL"),ConfirmedSnapshots,
        PlayersInLastSnapshot,Ghosts.Num(),LastServerTick,LastAck,*Reason);
    if(Socket&&Socket->IsConnected())Socket->Close();
    // Only this explicit test game exits. Existing UE Editors remain alive.
    if(FParse::Param(FCommandLine::Get(),TEXT("dyrak-authority-qa")))
        FGenericPlatformMisc::RequestExit(false);
}
void ADyrakAuthorityBridgeQA::EndPlay(const EEndPlayReason::Type Reason)
{
    bStopped=true;
    if(Socket)
    {
        Socket->OnConnected().RemoveAll(this);
        Socket->OnMessage().RemoveAll(this);
        Socket->OnConnectionError().RemoveAll(this);
        if(Socket->IsConnected())Socket->Close();
        Socket.Reset();
    }
    for(auto& Item:Ghosts)if(IsValid(Item.Value))Item.Value->Destroy();
    Ghosts.Empty();
    Super::EndPlay(Reason);
}
