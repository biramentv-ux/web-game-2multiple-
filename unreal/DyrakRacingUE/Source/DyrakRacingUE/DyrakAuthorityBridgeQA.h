#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "DyrakAuthorityBridgeQA.generated.h"

class IWebSocket;
class FJsonObject;
class AStaticMeshActor;

/** Real standalone WS bridge to the EXISTING Node authoritative server.
 * Input-only uplink, server-owned positions downlink, zero UE replication.
 * Only enabled for explicit loopback QA - never a production network client.
 */
UCLASS()
class DYRAKRACINGUE_API ADyrakAuthorityBridgeQA final : public AActor
{
    GENERATED_BODY()
public:
    ADyrakAuthorityBridgeQA();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;

private:
    TSharedPtr<IWebSocket> Socket;
    FString OwnId, RoomCode;
    bool bAccepted=false,bStopped=false;
    int32 OutSequence=0;
    int32 LastAck=-1;
    int64 LastServerTick=-1;
    int32 ConfirmedSnapshots=0,PlayersInLastSnapshot=0;
    float Timer=0,TestTime=0;
    TMap<FString,TObjectPtr<AStaticMeshActor>> Ghosts;
    void HandleMessage(const FString& Text);
    void HandleConnected();
    void HandleError(const FString& Error);
    bool AcceptSnapshot(const TSharedPtr<FJsonObject>& Payload);
    void SendInput();
    void Finish(bool bPass,const FString& Reason);
};
