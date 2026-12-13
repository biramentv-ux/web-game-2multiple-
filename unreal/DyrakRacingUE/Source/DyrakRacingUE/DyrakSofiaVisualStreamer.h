#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "DyrakSofiaVisualStreamer.generated.h"

class ADyrakVerifiedTileActor;

/** Visual-only manual streaming preview of the entire audited Sofia urban
 *  OSM tile set. It DOES NOT drive vehicles, server physics or world authority.
 *  Add this actor to an isolated QA level only; production stays unchanged.
 */
UCLASS()
class DYRAKRACINGUE_API ADyrakSofiaVisualStreamer final : public AActor
{
    GENERATED_BODY()
public:
    ADyrakSofiaVisualStreamer();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
    virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;

    UPROPERTY(EditAnywhere, Category="Dyrak|Sofia Visual QA")
    bool bFollowCamera = true;

    UPROPERTY(EditAnywhere, Category="Dyrak|Sofia Visual QA",
        meta=(ClampMin="0", ClampMax="1"))
    int32 StreamingRadiusInTiles = 1;

    // Explicit, QA-only cell selection for individually OSM-tagged buildings.
    // Never use as a replacement for authoritative map origin or real GPS.
    UPROPERTY(EditAnywhere, Category="Dyrak|Sofia Architecture QA")
    bool bUseManualEvidenceCenter = false;

    UPROPERTY(EditAnywhere, Category="Dyrak|Sofia Architecture QA",
        meta=(ClampMin="-30", ClampMax="30"))
    int32 EvidenceCenterX = -1;

    UPROPERTY(EditAnywhere, Category="Dyrak|Sofia Architecture QA",
        meta=(ClampMin="-30", ClampMax="30"))
    int32 EvidenceCenterZ = -1;

private:
    bool ReadPinnedManifest();
    void RefreshVisibleCells();
    FString RoadSourceSha, GraphSha;
    TMap<FIntPoint, FString> AvailableTiles;
    TMap<FIntPoint, TWeakObjectPtr<ADyrakVerifiedTileActor>> ActiveTiles;
    FIntPoint CurrentCenter = FIntPoint(-1,-1);
    float SinceLastRefresh = 0.0f;
    bool bManifestReady = false;
};
