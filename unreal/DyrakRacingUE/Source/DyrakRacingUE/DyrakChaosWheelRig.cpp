#include "DyrakChaosWheelRig.h"
#include "ChaosWheeledVehicleMovementComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Engine/SkeletalMesh.h"
#include "PhysicsEngine/PhysicsAsset.h"

UDyrakChaosFrontWheel::UDyrakChaosFrontWheel(const FObjectInitializer& ObjectInitializer)
    : Super(ObjectInitializer)
{
    WheelRadius=34.f;
    WheelWidth=24.f;
    WheelMass=24.f;
    bAffectedBySteering=true;
    bAffectedByEngine=false;
    bAffectedByBrake=true;
    bAffectedByHandbrake=false;
    MaxSteerAngle=34.f;
    SuspensionMaxRaise=13.f;
    SuspensionMaxDrop=16.f;
}
UDyrakChaosRearWheel::UDyrakChaosRearWheel(const FObjectInitializer& ObjectInitializer)
    : Super(ObjectInitializer)
{
    WheelRadius=34.f;
    WheelWidth=24.f;
    WheelMass=24.f;
    bAffectedBySteering=false;
    bAffectedByEngine=true;
    bAffectedByBrake=true;
    bAffectedByHandbrake=true;
    MaxSteerAngle=0.f;
    SuspensionMaxRaise=13.f;
    SuspensionMaxDrop=16.f;
}
ADyrakChaosCarRig::ADyrakChaosCarRig(const FObjectInitializer& ObjectInitializer)
    : Super(ObjectInitializer)
{
    bReplicates=false;
    SetReplicateMovement(false); // snapshots always server-owned; no UE actor replication!
    if (UChaosWheeledVehicleMovementComponent* Move =
        Cast<UChaosWheeledVehicleMovementComponent>(GetVehicleMovement()))
    {
        Move->WheelSetups.Reset();
        struct FWheelSpec { FName Bone; FVector Offset; bool Front; };
        const FWheelSpec Specs[]={
            {TEXT("wheel_fl"),FVector(139,-88,-37),true},
            {TEXT("wheel_fr"),FVector(139,88,-37),true},
            {TEXT("wheel_rl"),FVector(-133,-88,-37),false},
            {TEXT("wheel_rr"),FVector(-133,88,-37),false}
        };
        for(const auto& Spec:Specs)
        {
            FChaosWheelSetup W;
            W.WheelClass=Spec.Front?
                UDyrakChaosFrontWheel::StaticClass():UDyrakChaosRearWheel::StaticClass();
            W.BoneName=Spec.Bone;
            // Do not sum a fake wheel bone position with a wheel offset.
            W.AdditionalOffset=FVector::ZeroVector;
            Move->WheelSetups.Add(W);
        }
    }
    // Never simulate a car without a real skeletal wheel/chassis physics asset.
    if(GetMesh())GetMesh()->SetSimulatePhysics(false);
    Tags.Add(TEXT("ChaosVehiclesRigRequiresVerifiedSkeletalMeshAndPhysicsAsset"));
}
bool ADyrakChaosCarRig::ActivateVerifiedRig()
{
    if(bRigReady)return true;
    if(GetNetMode()!=NM_Standalone)return false;
    const USkeletalMesh* Rig=LoadObject<USkeletalMesh>(nullptr,
        TEXT("/Game/Vehicles/CarConcept/SK_CarConceptDriveRig.SK_CarConceptDriveRig"));
    const UPhysicsAsset* Physics=LoadObject<UPhysicsAsset>(nullptr,
        TEXT("/Game/Vehicles/CarConcept/PHYS_CarConceptDriveRig.PHYS_CarConceptDriveRig"));
    if(!Rig||!Physics||Rig->GetSkeleton()==nullptr)
    {
        UE_LOG(LogTemp,Warning,TEXT("DYRAK_CHAOS_WHEELED_RIG_BLOCKED missing independently verified skeletal-wheel+PhysicsAsset; 97 static CarConcept meshes cannot be used as substitute"));
        return false;
    }
    static const FName Bones[]={
        TEXT("wheel_fl"),TEXT("wheel_fr"),TEXT("wheel_rl"),TEXT("wheel_rr")
    };
    for(const FName Bone:Bones)
    {
        if(Rig->GetRefSkeleton().FindBoneIndex(Bone)==INDEX_NONE)
        {
            UE_LOG(LogTemp,Error,TEXT("DYRAK_CHAOS_WHEELED_RIG_BLOCKED missing wheel bone %s"),*Bone.ToString());
            return false;
        }
    }
    USkeletalMeshComponent* ChassisMesh=GetMesh();
    UChaosWheeledVehicleMovementComponent* Move=
        Cast<UChaosWheeledVehicleMovementComponent>(GetVehicleMovement());
    if(!ChassisMesh||!Move||Move->WheelSetups.Num()!=4)return false;
    ChassisMesh->SetSkeletalMesh(const_cast<USkeletalMesh*>(Rig));
    ChassisMesh->SetPhysicsAsset(const_cast<UPhysicsAsset*>(Physics),true);
    ChassisMesh->SetCollisionProfileName(TEXT("Vehicle"));
    ChassisMesh->SetSimulatePhysics(true);
    bRigReady=ChassisMesh->IsSimulatingPhysics();
    UE_LOG(LogTemp,Display,
        TEXT("DYRAK_CHAOS_WHEELED_RIG_ACTIVATION_%s"),bRigReady?TEXT("READY"):TEXT("BLOCKED"));
    return bRigReady;
}
void ADyrakChaosCarRig::SetVerifiedInput(float Throttle,float Steering,float Brake,bool bHandbrake)
{
    if(!bRigReady||GetNetMode()!=NM_Standalone)return;
    if(UChaosWheeledVehicleMovementComponent* Move=
        Cast<UChaosWheeledVehicleMovementComponent>(GetVehicleMovement()))
    {
        Move->SetThrottleInput(FMath::Clamp(Throttle,0.f,1.f));
        Move->SetSteeringInput(FMath::Clamp(Steering,-1.f,1.f));
        Move->SetBrakeInput(FMath::Clamp(Brake,0.f,1.f));
        Move->SetHandbrakeInput(bHandbrake);
    }
}
