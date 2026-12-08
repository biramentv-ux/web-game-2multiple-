#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "DyrakCarConceptAssemblyActor.generated.h"

class USceneComponent;

/**
 * An offline, non-interactive CarConcept preview, never a gameplay vehicle.
 * Reconstructs all 101 glTF transform nodes; 97 imported static meshes have
 * their original world-space transforms baked by Unreal Interchange.
 * Inverse node-world mesh offsets preserve visual alignment and joint pivots.
 */
UCLASS()
class DYRAKRACINGUE_API ADyrakCarConceptAssemblyActor : public AActor
{
    GENERATED_BODY()

public:
    ADyrakCarConceptAssemblyActor();

    /** Loads only the pinned local hierarchy, without physics/network/input. */
    UFUNCTION(BlueprintCallable, Category="Dyrak|Visual QA")
    bool BuildFromPinnedHierarchy();

    int32 GetLoadedMeshCount() const { return LoadedMeshCount; }
    int32 GetHierarchyNodeCount() const { return HierarchyNodeCount; }

private:
    UPROPERTY(VisibleAnywhere, Category="Dyrak|Visual QA")
    TObjectPtr<USceneComponent> AssemblyRoot;

    UPROPERTY(Transient)
    TArray<TObjectPtr<USceneComponent>> HierarchyComponents;

    int32 LoadedMeshCount = 0;
    int32 HierarchyNodeCount = 0;
};
