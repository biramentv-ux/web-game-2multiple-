#include "DyrakPlovdivVisualStreamer.h"
#include "DyrakVerifiedTileActor.h"

#include "Camera/PlayerCameraManager.h"
#include "Dom/JsonObject.h"
#include "GameFramework/PlayerController.h"
#include "Kismet/GameplayStatics.h"
#include "Engine/World.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "String/LexFromString.h"

namespace
{
constexpr double CmPerCell = 512.0 * 100.0;
constexpr int32 ExpectedVerifiedCells = 470;

FString ExpectedFilename(const FIntPoint Cell)
{
    const FString X = Cell.X < 0 ?
        FString::Printf(TEXT("n%d"), -Cell.X) :
        FString::Printf(TEXT("p%d"), Cell.X);
    const FString Y = Cell.Y < 0 ?
        FString::Printf(TEXT("n%d"), -Cell.Y) :
        FString::Printf(TEXT("p%d"), Cell.Y);
    return FString::Printf(TEXT("Tiles/tile_%s_%s.json"), *X, *Y);
}
}

ADyrakPlovdivVisualStreamer::ADyrakPlovdivVisualStreamer()
{
    PrimaryActorTick.bCanEverTick = true;
    SetActorEnableCollision(false);
}

bool ADyrakPlovdivVisualStreamer::ReadPinnedManifest()
{
    AvailableTiles.Reset();
    const FString Path = FPaths::Combine(FPaths::ProjectContentDir(),
        TEXT("OSM"), TEXT("Plovdiv"), TEXT("manifest.json"));
    FString Body;
    if (!FFileHelper::LoadFileToString(Body,*Path)) return false;
    TSharedPtr<FJsonObject> Root;
    if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Body),Root)
        || !Root.IsValid()) return false;
    FString Schema, City, Purpose, Licence;
    double TileSize = 0, TileCount = 0;
    if (!Root->TryGetStringField(TEXT("schema"),Schema) ||
        Schema != TEXT("dyrak-unreal-osm-city-manifest-v1") ||
        !Root->TryGetStringField(TEXT("city"),City) || City != TEXT("Plovdiv") ||
        !Root->TryGetStringField(TEXT("purpose"),Purpose) ||
        Purpose != TEXT("OFFLINE_VISUAL_ONLY_NOT_AUTHORITATIVE") ||
        !Root->TryGetStringField(TEXT("license"),Licence) ||
        Licence != TEXT("ODbL-1.0") ||
        !Root->TryGetNumberField(TEXT("tileSizeMeters"),TileSize) ||
        TileSize != 512.0 ||
        !Root->TryGetNumberField(TEXT("roadCells"),TileCount) ||
        TileCount != ExpectedVerifiedCells ||
        !Root->TryGetStringField(TEXT("graphSha256"),GraphSha) ||
        GraphSha.Len() != 64 ||
        !Root->TryGetStringField(TEXT("snapshotSha256"),RoadSourceSha) ||
        RoadSourceSha.Len() != 64) return false;

    const TArray<TSharedPtr<FJsonValue>>* Items = nullptr;
    if (!Root->TryGetArrayField(TEXT("tiles"),Items) || !Items ||
        Items->Num() != ExpectedVerifiedCells) return false;
    for (const TSharedPtr<FJsonValue>& Item : *Items)
    {
        if (!Item.IsValid() || Item->Type != EJson::Object) return false;
        const TSharedPtr<FJsonObject> Entry = Item->AsObject();
        FString Id, File, XText, YText;
        int32 X=0,Y=0;
        if (!Entry->TryGetStringField(TEXT("id"),Id) ||
            !Entry->TryGetStringField(TEXT("file"),File) ||
            !Id.Split(TEXT(":"),&XText,&YText) ||
            !LexTryParseString(X,*XText) || !LexTryParseString(Y,*YText))
            return false;
        const FIntPoint Cell(X,Y);
        // Generated deterministic filename: no traversal or arbitrary loading.
        if (X < -1000 || X > 1000 || Y < -1000 || Y > 1000 ||
            File != ExpectedFilename(Cell) ||
            AvailableTiles.Contains(Cell)) return false;
        AvailableTiles.Add(Cell,File);
    }
    return AvailableTiles.Num() == ExpectedVerifiedCells;
}

void ADyrakPlovdivVisualStreamer::BeginPlay()
{
    Super::BeginPlay();
    bManifestReady = ReadPinnedManifest();
    if (!bManifestReady)
    {
        SetActorTickEnabled(false); // no fallback to invented geometry
        UE_LOG(LogTemp, Error, TEXT("Plovdiv visual tile manifest failed closed"));
        return;
    }
    if (bUseManualEvidenceCenter)
    {
        const FIntPoint Requested(EvidenceCenterX,EvidenceCenterZ);
        if(!AvailableTiles.Contains(Requested))
        {
            UE_LOG(LogTemp,Error,TEXT("Dyrak architecture QA manual center rejected; no source tile"));
            SetActorTickEnabled(false);
            bManifestReady=false;
            return;
        }
        CurrentCenter=Requested;
        UE_LOG(LogTemp,Display,TEXT("Dyrak architecture QA manual source cell: %d:%d"),
            CurrentCenter.X,CurrentCenter.Y);
    }
    RefreshVisibleCells();
}

void ADyrakPlovdivVisualStreamer::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    if (!bManifestReady) return;
    SinceLastRefresh += DeltaSeconds;
    if (SinceLastRefresh < 0.75f) return;
    SinceLastRefresh = 0.0f;
    if (bFollowCamera && !bUseManualEvidenceCenter)
    {
        if (APlayerController* PC = GetWorld()->GetFirstPlayerController())
        {
            if (APlayerCameraManager* Cam = PC->PlayerCameraManager)
            {
                const FVector Pos = Cam->GetCameraLocation();
                const int32 X = FMath::FloorToInt(Pos.X / CmPerCell);
                const int32 Y = FMath::FloorToInt(Pos.Y / CmPerCell);
                if (FMath::Abs(X) < 1000 && FMath::Abs(Y) < 1000)
                    CurrentCenter = FIntPoint(X,Y);
            }
        }
    }
    RefreshVisibleCells();
}

void ADyrakPlovdivVisualStreamer::RefreshVisibleCells()
{
    UWorld* World = GetWorld();
    if (!World || !bManifestReady) return;
    const int32 Radius = FMath::Clamp(StreamingRadiusInTiles,0,1);
    TSet<FIntPoint> Keep;
    for (int32 DX=-Radius; DX<=Radius; ++DX)
    for (int32 DY=-Radius; DY<=Radius; ++DY)
    {
        const FIntPoint Cell(CurrentCenter.X+DX,CurrentCenter.Y+DY);
        const FString* File = AvailableTiles.Find(Cell);
        if (!File) continue;
        Keep.Add(Cell);
        if (ActiveTiles.Contains(Cell) && ActiveTiles[Cell].IsValid()) continue;
        const FVector Location(double(Cell.X)*CmPerCell,
                               double(Cell.Y)*CmPerCell, 0.0);
        const FTransform SpawnAt(Location);
        ADyrakVerifiedTileActor* Tile = World->SpawnActorDeferred<ADyrakVerifiedTileActor>(
            ADyrakVerifiedTileActor::StaticClass(),SpawnAt,this,nullptr,
            ESpawnActorCollisionHandlingMethod::AlwaysSpawn);
        if (!Tile) continue;
        const FString Id=FString::Printf(TEXT("%d:%d"),Cell.X,Cell.Y);
        Tile->ConfigureVerifiedPlovdivTile(
            FPaths::GetCleanFilename(*File),Id,RoadSourceSha,GraphSha);
        UGameplayStatics::FinishSpawningActor(Tile,SpawnAt);
        if (Tile->GetPreviewAnchor().IsNearlyZero())
        {
            Tile->Destroy(); // invalid tile, do not fake a replacement
            UE_LOG(LogTemp, Warning,TEXT("Plovdiv visual tile rejected: %s"),*Id);
            continue;
        }
        ActiveTiles.Add(Cell,Tile);
    }
    for (auto It=ActiveTiles.CreateIterator();It;++It)
    {
        if (!Keep.Contains(It.Key()))
        {
            if (It.Value().IsValid()) It.Value()->Destroy();
            It.RemoveCurrent();
        }
    }
    UE_LOG(LogTemp, Verbose,
        TEXT("Plovdiv offline visual streaming: loaded=%d / source=%d radius=%d"),
        ActiveTiles.Num(),AvailableTiles.Num(),Radius);
}

void ADyrakPlovdivVisualStreamer::EndPlay(const EEndPlayReason::Type Reason)
{
    for (auto& Pair:ActiveTiles)
        if (Pair.Value.IsValid()) Pair.Value->Destroy();
    ActiveTiles.Empty();
    Super::EndPlay(Reason);
}
