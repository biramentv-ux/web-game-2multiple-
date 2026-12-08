#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "DyrakPlovdivVisualStreamer.generated.h"

class ADyrakVerifiedTileActor;

/** Visual-only manual streaming preview of the entire audited Plovdiv urban
 *  OSM tile set. It DOES NOT drive vehicles, server physics or world authority.
 *  Add this actor to an isolated QA level only; production stays unchanged.
 */
UCLASS()
class DYRAKRACINGUE_API ADyrakPlovdivVisualStreamer final : public AActor
{
    GENERATED_BODY()
public:
    ADyrakPlovdivVisualStreamer();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
    virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;

    UPROPERTY(EditAnywhere, Category="Dyrak|Plovdiv Visual QA")
    bool bFollowCamera = true;

    UPROPERTY(EditAnywhere, Category="Dyrak|Plovdiv Visual QA",
        meta=(ClampMin="0", ClampMax="1"))
    int32 StreamingRadiusInTiles = 1;

private:
    bool ReadPinnedManifest();
    void RefreshVisibleCells();
    FString RoadSourceSha, GraphSha;
    TMap<FIntPoint, FString> AvailableTiles;
    TMap<FIntPoint, TWeakObjectPtr<ADyrakVerifiedTileActor>> ActiveTiles;
    FIntPoint CurrentCenter = FIntPoint(0,-1);
    float SinceLastRefresh = 0.0f;
    bool bManifestReady = false;
};
