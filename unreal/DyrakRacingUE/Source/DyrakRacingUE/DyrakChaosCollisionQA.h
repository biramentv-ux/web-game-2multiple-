#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "DyrakChaosCollisionQA.generated.h"

class AActor;
class UPrimitiveComponent;

/** Native UE5.9 Chaos solver CONTACT test on a source-verified Sofia road.
 * Only exists in QA map; approximate DSM + QA obstacle, NEVER game authority. */
UCLASS()
class DYRAKRACINGUE_API ADyrakChaosCollisionQA final : public AActor
{
    GENERATED_BODY()
public:
    ADyrakChaosCollisionQA();
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;

private:
    UPROPERTY() TObjectPtr<AActor> RoadFloor;
    UPROPERTY() TObjectPtr<AActor> SafetyBarrier;
    UPROPERTY() TObjectPtr<AActor> ChaosBody;
    UPROPERTY() TObjectPtr<UPrimitiveComponent> BodyComponent;
    FTimerHandle VerifyTimer;
    FVector StartingLocation=FVector::ZeroVector;
    FVector Forward=FVector::ForwardVector;
    double TimerSeconds=0;
    int32 ContactCount=0;int32 BarrierContacts=0;
    bool bReady=false;
    bool BuildVerifiedRoadAndChaosBody();

    UFUNCTION()
    void OnPhysicsContact(UPrimitiveComponent* HitComp,AActor* OtherActor,
        UPrimitiveComponent* OtherComp,FVector NormalImpulse,
        const FHitResult& Hit);
    void VerifySolver();
    void FinishQA(bool Pass,const TCHAR* Reason);
};
