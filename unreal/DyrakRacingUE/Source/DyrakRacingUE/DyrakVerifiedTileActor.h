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

private:
    UPROPERTY(VisibleAnywhere, Category = "Dyrak Rendering")
    TObjectPtr<UProceduralMeshComponent> VisualMesh;

    FVector PreviewAnchor = FVector::ZeroVector;
};
