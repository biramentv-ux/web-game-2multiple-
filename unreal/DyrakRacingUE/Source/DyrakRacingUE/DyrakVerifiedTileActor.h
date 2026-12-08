#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "DyrakVerifiedTileActor.generated.h"

class UProceduralMeshComponent;

/**
 * Visual-only reader for a bounded, previously QA-approved OSM tile.
 * No collision, vehicle simulation, network connection or geographic edits.
 */
UCLASS()
class DYRAKRACINGUE_API ADyrakVerifiedTileActor final : public AActor
{
    GENERATED_BODY()

public:
    ADyrakVerifiedTileActor();
    virtual void OnConstruction(const FTransform& Transform) override;

    FVector GetPreviewAnchor() const { return PreviewAnchor; }

    /** Configure ONLY for deferred spawn before FinishSpawningActor.
     *  Plovdiv data is read-only visual context, never collision or authority.
     */
    void ConfigureVerifiedPlovdivTile(const FString& FileName,
        const FString& CellId, const FString& RoadSourceSha,
        const FString& AuditedGraphSha);

private:
    FString VisualRelativePath = TEXT("OSM/sofia_verified_center_tile.json");
    FString RequiredCity = TEXT("Sofia");
    FString RequiredCellId;
    FString RequiredSourceSha;
    FString RequiredGraphSha;
    UPROPERTY(VisibleAnywhere, Category = "Dyrak Rendering")
    TObjectPtr<UProceduralMeshComponent> VisualMesh;

    FVector PreviewAnchor = FVector::ZeroVector;
};
