#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Pawn.h"
#include "DyrakSofiaDrivePawn.generated.h"

class USceneComponent;
class USpringArmComponent;
class UCameraComponent;
class ADyrakCarConceptAssemblyActor;

/**
 * Standalone QA only. Controllable native Unreal pawn on source-pinned Sofia
 * OSM roads, W/S/A/D + Space + E inspection. NOT Chaos, NOT multiplayer,
 * NOT authoritative road-deck geometry, no collision or production physics.
 * Never writes game/server/OSM state or changes the existing web driving.
 */
UCLASS()
class DYRAKRACINGUE_API ADyrakSofiaDrivePawn final : public APawn
{
    GENERATED_BODY()

public:
    ADyrakSofiaDrivePawn();

    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
    virtual void SetupPlayerInputComponent(UInputComponent* Input) override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;

    /** Fails closed if original source-pinned Sofia road/terrain is missing. */
    bool InitializeAtVerifiedSofiaRoad();
    bool AttachPinnedCarConcept();

    /** QA scripted input, never a network/game-state modification. */
    bool RunDeterministicOfflineInputQA();
    void InspectNearestBuilding();

    UFUNCTION(BlueprintPure, Category="Dyrak|Sofia Native Drive QA")
    float GetSpeedKmh() const { return SpeedMps * 3.6f; }

private:
    struct FRoad
    {
        FVector2D A = FVector2D::ZeroVector;
        FVector2D B = FVector2D::ZeroVector;
        float HalfWidthCm = 0.0f;
    };
    struct FVisualBuilding
    {
        FVector2D Center = FVector2D::ZeroVector;
        FString OsmId;
        FString Kind;
        FString HeightSource;
        FString FacadeMaterial;
        FString RoofShape;
        double HeightMeters=0.0;
    };
    struct FTile
    {
        FIntPoint Cell;
        int32 GridN=0;
        TArray<double> DSM;
        TArray<FRoad> Roads;
        TArray<FVisualBuilding> Buildings;
    };
    struct FRoadResult
    {
        bool bFound=false;
        FVector2D Nearest=FVector2D::ZeroVector;
        float DistanceCm=FLT_MAX;
        float HalfWidthCm=0.f;
    };

    UPROPERTY(VisibleAnywhere, Category="Dyrak|Sofia Native Drive QA")
    TObjectPtr<USceneComponent> DrivingRoot;
    UPROPERTY(VisibleAnywhere, Category="Dyrak|Sofia Native Drive QA")
    TObjectPtr<USpringArmComponent> CameraBoom;
    UPROPERTY(VisibleAnywhere, Category="Dyrak|Sofia Native Drive QA")
    TObjectPtr<UCameraComponent> ChaseCamera;

    UPROPERTY()
    TObjectPtr<ADyrakCarConceptAssemblyActor> CarVisual;
    TMap<FIntPoint,FTile> Nearby;
    FIntPoint CacheCenter=FIntPoint(INT32_MAX,INT32_MAX);
    bool bReady=false;
    float SpeedMps=0.f;
    float ThrottleInput=0.f;
    float SteeringInput=0.f;
    bool bBraking=false;
    float TelemetryAccumulator=0.f;
    float RoadDistanceCm=0.f;
    int32 RoadRejections=0;

    static FIntPoint CellFor(const FVector2D& PositionCm);
    static FString FilenameFor(const FIntPoint& Cell);
    bool ReadPinnedSourceCell(const FIntPoint& Cell, FTile& Out) const;
    bool CacheNearby(const FVector2D& PositionCm);
    bool SampleDSM(const FVector2D& PositionCm, double& ZCm) const;
    FRoadResult ClosestVerifiedRoad(const FVector2D& PositionCm) const;
    void SimulateOneStep(float StepSeconds,float Throttle,float Steering,bool bBrake);
    void SetThrottle(float Value);
    void SetSteering(float Value);
    void BrakePressed();
    void BrakeReleased();
};
