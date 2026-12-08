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
    int32 GetDistantDetailComponentCount() const { return DistantDetailComponentCount; }

    /** Visual-only far-distance culling of eight exact, tiny cosmetic meshes.
     *  Never deletes meshes, moves pivots, changes collision, or touches gameplay.
     *  At short distance ALL 97 original meshes are rendered unchanged.
     *  Set false for strict visual/reference comparison and future Ultra preset.
     */
    UPROPERTY(EditAnywhere, Category="Dyrak|Visual QA|LOD")
    bool bEnableDistantCosmeticCull = true;

    UPROPERTY(EditAnywhere, Category="Dyrak|Visual QA|LOD",
        meta=(ClampMin="1000.0", ClampMax="100000.0", Units="cm"))
    float DistantCosmeticCullDistanceCm = 5000.0f;

private:
    UPROPERTY(VisibleAnywhere, Category="Dyrak|Visual QA")
    TObjectPtr<USceneComponent> AssemblyRoot;

    UPROPERTY(Transient)
    TArray<TObjectPtr<USceneComponent>> HierarchyComponents;

    int32 LoadedMeshCount = 0;
    int32 HierarchyNodeCount = 0;
    int32 DistantDetailComponentCount = 0;
};
