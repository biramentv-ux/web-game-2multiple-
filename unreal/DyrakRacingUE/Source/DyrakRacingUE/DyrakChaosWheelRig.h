#pragma once

#include "CoreMinimal.h"
#include "WheeledVehiclePawn.h"
#include "ChaosVehicleWheel.h"
#include "DyrakChaosWheelRig.generated.h"

/** Actual ChaosVehicles UE5.9 wheel configuration; independent of 97 static CarConcept meshes. */
UCLASS()
class DYRAKRACINGUE_API UDyrakChaosFrontWheel final : public UChaosVehicleWheel
{
    GENERATED_BODY()
public:
    UDyrakChaosFrontWheel(const FObjectInitializer& ObjectInitializer);
};

UCLASS()
class DYRAKRACINGUE_API UDyrakChaosRearWheel final : public UChaosVehicleWheel
{
    GENERATED_BODY()
public:
    UDyrakChaosRearWheel(const FObjectInitializer& ObjectInitializer);
};

/** Fail-closed: NEVER claim Chaos Vehicle driving without verified skeletal wheel rig + PhysicsAsset. */
UCLASS()
class DYRAKRACINGUE_API ADyrakChaosCarRig final : public AWheeledVehiclePawn
{
    GENERATED_BODY()
public:
    ADyrakChaosCarRig(const FObjectInitializer& ObjectInitializer);
    UFUNCTION(BlueprintCallable, Category="Dyrak|Chaos QA")
    bool ActivateVerifiedRig();
    UFUNCTION(BlueprintPure, Category="Dyrak|Chaos QA")
    bool IsRigReady() const { return bRigReady; }
    void SetVerifiedInput(float Throttle, float Steering, float Brake, bool bHandbrake);
private:
    bool bRigReady=false;
};
