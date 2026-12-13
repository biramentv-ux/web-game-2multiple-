#include "DyrakVerifiedTileActor.h"
#include "DyrakPlovdivVisuals.h"
#include "Components/PointLightComponent.h"

#include "ProceduralMeshComponent.h"
#include "Materials/Material.h"
#include "Materials/MaterialInterface.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonReader.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "String/LexFromString.h"

namespace
{
constexpr double MetersToCentimeters = 100.0;
constexpr double TileSizeMeters = 512.0;

bool NumberAt(const TArray<TSharedPtr<FJsonValue>>& Array, int32 Index, double& Out)
{
    if (!Array.IsValidIndex(Index) || !Array[Index].IsValid() ||
        Array[Index]->Type != EJson::Number)
        return false;
    Out = Array[Index]->AsNumber();
    return FMath::IsFinite(Out);
}

void EmitTriangle(const FVector& A, const FVector& B, const FVector& C,
                  TArray<FVector>& Vertices, TArray<int32>& Indices)
{
    const int32 Base = Vertices.Num();
    Vertices.Add(A);
    Vertices.Add(B);
    Vertices.Add(C);
    // Unreal's renderer treats the tile's original winding as back-facing.
    // Draw the visible face ONLY: no duplicate reverse triangle or collision.
    // Original OSM vertex positions and physical game geometry are unchanged.
    Indices.Append({ Base, Base + 2, Base + 1 });
}

FVector LocalVertex(double X, double Z, double Height, double X0, double Z0)
{
    // Geometry-only origin subtraction for float precision. The authoritative
    // OSM/GPS/world coordinates are never changed or transmitted.
    return FVector((X - X0) * MetersToCentimeters,
                   (Z - Z0) * MetersToCentimeters,
                   Height * MetersToCentimeters);
}

void RenderSection(UProceduralMeshComponent* Component, int32 Section,
                   const TArray<FVector>& Vertices, const TArray<int32>& Indices,
                   const TCHAR* MaterialAsset)
{
    if (Vertices.IsEmpty()) return;
    TArray<FVector> Normals;
    TArray<FVector2D> UV0;
    Normals.Init(FVector::UpVector, Vertices.Num());
    UV0.Reserve(Vertices.Num());
    for (const FVector& Point : Vertices)
    {
        // 4 m repeat: coordinates are purely for texture projection.
        UV0.Add(FVector2D(Point.X / 400.0, Point.Y / 400.0));
    }
    const TArray<FLinearColor> Colors;
    const TArray<FProcMeshTangent> Tangents;
    Component->CreateMeshSection_LinearColor(
        Section, Vertices, Indices, Normals, UV0, Colors, Tangents, false);
    if (UMaterialInterface* Material = LoadObject<UMaterialInterface>(nullptr, MaterialAsset))
    {
        Component->SetMaterial(Section, Material);
    }
    else
    {
        // Fail visually, never fail the source/physics: exact asset name in the warning.
        UE_LOG(LogTemp, Warning, TEXT("Dyrak QA PBR material unavailable: %s"), MaterialAsset);
        Component->SetMaterial(Section, UMaterial::GetDefaultMaterial(MD_Surface));
    }
}
}

ADyrakVerifiedTileActor::ADyrakVerifiedTileActor()
{
    PrimaryActorTick.bCanEverTick = false;
    VisualMesh = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("VerifiedOSMVisual"));
    SetRootComponent(VisualMesh);
    VisualMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    VisualMesh->SetGenerateOverlapEvents(false);
    VisualMesh->bUseAsyncCooking = false;
    const auto ConfigureVisual = [&](const TCHAR* Name)
    {
        UProceduralMeshComponent* Part = CreateDefaultSubobject<UProceduralMeshComponent>(Name);
        Part->SetupAttachment(VisualMesh);
        Part->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Part->SetGenerateOverlapEvents(false);
        Part->bUseAsyncCooking=false;
        Part->SetCastShadow(false); // preview: visual-only and bounded GPU cost
        return Part;
    };
    FacadeMesh=ConfigureVisual(TEXT("PlovdivFacades"));
    RoofMesh=ConfigureVisual(TEXT("PlovdivRoofs"));
    GreeneryMesh=ConfigureVisual(TEXT("PlovdivTrees"));
    StreetFixturesMesh=ConfigureVisual(TEXT("PlovdivLamps"));
    QAStreetLight=CreateDefaultSubobject<UPointLightComponent>(TEXT("PlovdivLocalLamp"));
    QAStreetLight->SetupAttachment(VisualMesh);
    QAStreetLight->SetMobility(EComponentMobility::Movable);
    QAStreetLight->SetIntensity(350.0f);
    QAStreetLight->SetAttenuationRadius(900.0f);
    QAStreetLight->SetLightColor(FLinearColor(1.0f,0.82f,0.60f));
    QAStreetLight->SetCastShadows(false);
    QAStreetLight->SetVisibility(false);
}

void ADyrakVerifiedTileActor::ConfigureVerifiedPlovdivTile(
    const FString& FileName, const FString& CellId,
    const FString& RoadSourceSha, const FString& AuditedGraphSha)
{
    // Fail-closed on untrusted file paths; never allow arbitrary disk reads.
    if (!FileName.StartsWith(TEXT("tile_")) ||
        !FileName.EndsWith(TEXT(".json")) || FileName.Len() > 64 ||
        FileName.Contains(TEXT("..")) || FileName.Contains(TEXT("/")) ||
        FileName.Contains(TEXT("\\")) ||
        CellId.IsEmpty() || RoadSourceSha.Len() != 64 ||
        AuditedGraphSha.Len() != 64) return;
    VisualRelativePath = TEXT("OSM/Plovdiv/Tiles/") + FileName;
    RequiredCity = TEXT("Plovdiv");
    RequiredCellId = CellId;
    RequiredSourceSha = RoadSourceSha;
    RequiredGraphSha = AuditedGraphSha;
}

void ADyrakVerifiedTileActor::ConfigureVerifiedSofiaTile(
    const FString& FileName, const FString& CellId,
    const FString& RoadSourceSha, const FString& AuditedGraphSha)
{
    // Same narrow trusted filename policy as Plovdiv; no disk traversal.
    if(!FileName.StartsWith(TEXT("tile_")) ||
       !FileName.EndsWith(TEXT(".json")) || FileName.Len()>64 ||
       FileName.Contains(TEXT("..")) || FileName.Contains(TEXT("/")) ||
       FileName.Contains(TEXT("\\")) || CellId.IsEmpty() ||
       RoadSourceSha.Len()!=64 || AuditedGraphSha.Len()!=64) return;
    VisualRelativePath=TEXT("OSM/Sofia/Tiles/")+FileName;
    RequiredCity=TEXT("Sofia");
    RequiredCellId=CellId;
    RequiredSourceSha=RoadSourceSha;
    RequiredGraphSha=AuditedGraphSha;
}

void ADyrakVerifiedTileActor::OnConstruction(const FTransform& Transform)
{
    Super::OnConstruction(Transform);
    VisualMesh->ClearAllMeshSections();
    FacadeMesh->ClearAllMeshSections();
    RoofMesh->ClearAllMeshSections();
    GreeneryMesh->ClearAllMeshSections();
    StreetFixturesMesh->ClearAllMeshSections();
    QAStreetLight->SetVisibility(false);
    PreviewAnchor = FVector::ZeroVector;

    if (RequiredCity != TEXT("Sofia") && RequiredCity != TEXT("Plovdiv")) return;
    if (RequiredCity == TEXT("Plovdiv") &&
        !VisualRelativePath.StartsWith(TEXT("OSM/Plovdiv/Tiles/tile_"))) return;
    if (RequiredCity == TEXT("Sofia") && !RequiredCellId.IsEmpty() &&
        !VisualRelativePath.StartsWith(TEXT("OSM/Sofia/Tiles/tile_"))) return;
    // Preserve the original Sofia preview path, only for the unconfigured legacy actor.
    const FString File = RequiredCity == TEXT("Sofia") && RequiredCellId.IsEmpty() ?
        FPaths::Combine(FPaths::ProjectContentDir(),
            TEXT("OSM"), TEXT("sofia_verified_center_tile.json")) :
        FPaths::Combine(FPaths::ProjectContentDir(), VisualRelativePath);
    FString Body;
    if (!FFileHelper::LoadFileToString(Body, *File)) return;

    TSharedPtr<FJsonObject> Root;
    const TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(Body);
    if (!FJsonSerializer::Deserialize(Reader, Root) || !Root.IsValid()) return;

    FString City, Cell;
    bool bIsRealOsm = false;
    if (!Root->TryGetBoolField(TEXT("realOsm"), bIsRealOsm) || !bIsRealOsm ||
        !Root->TryGetStringField(TEXT("city"), City) || City != RequiredCity ||
        !Root->TryGetStringField(TEXT("cell"), Cell)) return;
    if (RequiredCity == TEXT("Plovdiv") ||
        (RequiredCity == TEXT("Sofia") && !RequiredCellId.IsEmpty()))
    {
        if (Cell != RequiredCellId || RequiredGraphSha.IsEmpty() ||
            RequiredSourceSha.IsEmpty()) return;
        const TSharedPtr<FJsonObject>* Prov = nullptr;
        if (!Root->TryGetObjectField(TEXT("provenance"), Prov) ||
            !Prov || !Prov->IsValid() ||
            (*Prov)->GetStringField(TEXT("auditedGraphSha256")) != RequiredGraphSha ||
            (*Prov)->GetStringField(TEXT("roadSourceSha256")) != RequiredSourceSha ||
            (*Prov)->GetStringField(TEXT("license")) != TEXT("ODbL-1.0")) return;
    }

    FString XPart, ZPart;
    int32 CellX = 0, CellZ = 0;
    if (!Cell.Split(TEXT(":"), &XPart, &ZPart) ||
        !LexTryParseString(CellX, *XPart) || !LexTryParseString(CellZ, *ZPart))
        return;

    const double X0 = double(CellX) * TileSizeMeters;
    const double Z0 = double(CellZ) * TileSizeMeters;

    const TSharedPtr<FJsonObject>* Terrain = nullptr;
    if (!Root->TryGetObjectField(TEXT("terrain"), Terrain) ||
        !Terrain || !Terrain->IsValid()) return;

    double NDouble = 0;
    const TArray<TSharedPtr<FJsonValue>>* Values = nullptr;
    if (!(*Terrain)->TryGetNumberField(TEXT("n"), NDouble) ||
        !(*Terrain)->TryGetArrayField(TEXT("values"), Values) ||
        NDouble < 2 || NDouble > 128 ||
        FMath::FloorToDouble(NDouble) != NDouble) return;

    const int32 N = int32(NDouble);
    if (!Values || Values->Num() != N * N) return;
    const double Step = TileSizeMeters / double(N - 1);

    // All four DSM samples must be valid; do not generate fake elevation.
    const auto Sample = [&](double X, double Z, double& Out) -> bool
    {
        const double U = FMath::Clamp((X - X0) / Step, 0.0, double(N - 1));
        const double V = FMath::Clamp((Z - Z0) / Step, 0.0, double(N - 1));
        const int32 I = FMath::Min(N - 2, FMath::FloorToInt(U));
        const int32 J = FMath::Min(N - 2, FMath::FloorToInt(V));
        const double TX = U - I;
        const double TZ = V - J;
        double A, B, C, D;
        if (!NumberAt(*Values, J*N + I, A) ||
            !NumberAt(*Values, J*N + I + 1, B) ||
            !NumberAt(*Values, (J + 1)*N + I, C) ||
            !NumberAt(*Values, (J + 1)*N + I + 1, D))
            return false;
        Out = A*(1-TX)*(1-TZ) + B*TX*(1-TZ) + C*(1-TX)*TZ + D*TX*TZ;
        return FMath::IsFinite(Out);
    };

    TArray<FVector> TerrainVertices;
    TArray<int32> TerrainIndices;
    for (int32 J = 0; J < N - 1; ++J)
    for (int32 I = 0; I < N - 1; ++I)
    {
        const double X = X0 + I*Step, Z = Z0 + J*Step;
        double A, B, C, D;
        if (!Sample(X,Z,A) || !Sample(X+Step,Z,B) ||
            !Sample(X+Step,Z+Step,C) || !Sample(X,Z+Step,D))
            continue;

        const FVector PA = LocalVertex(X,Z,A,X0,Z0);
        const FVector PB = LocalVertex(X+Step,Z,B,X0,Z0);
        const FVector PC = LocalVertex(X+Step,Z+Step,C,X0,Z0);
        const FVector PD = LocalVertex(X,Z+Step,D,X0,Z0);
        EmitTriangle(PA,PC,PD,TerrainVertices,TerrainIndices);
        EmitTriangle(PA,PB,PC,TerrainVertices,TerrainIndices);
    }

    const TArray<TSharedPtr<FJsonValue>>* Edges = nullptr;
    if (!Root->TryGetArrayField(TEXT("edges"), Edges) ||
        !Edges || Edges->Num() > 20000) return;

    TArray<FVector> RoadVertices;
    TArray<int32> RoadIndices;
    TSet<FString> Seen;
    for (const TSharedPtr<FJsonValue>& Item : *Edges)
    {
        if (!Item.IsValid() || Item->Type != EJson::Array) continue;
        const TArray<TSharedPtr<FJsonValue>>& Edge = Item->AsArray();
        if (Edge.Num() < 8 || !Edge[7].IsValid() || Edge[7]->Type != EJson::String)
            continue;
        double X,Z,BX,BZ,Width,Layer,Flag;
        if (!NumberAt(Edge,0,X)||!NumberAt(Edge,1,Z)||
            !NumberAt(Edge,2,BX)||!NumberAt(Edge,3,BZ)||
            !NumberAt(Edge,4,Width)||!NumberAt(Edge,5,Layer)||
            !NumberAt(Edge,6,Flag))
            continue;
        const FString Id = Edge[7]->AsString();
        if (Id.IsEmpty() || Id.Len() > 160) continue;
        FString UniqueId = Id;
        UniqueId.RemoveFromEnd(TEXT(":forward"));
        UniqueId.RemoveFromEnd(TEXT(":reverse"));
        if (Seen.Contains(UniqueId)) continue;
        Seen.Add(UniqueId);

        if (Layer != 0 || Flag != 0 || Width <= 0 || Width > 100 ||
            X < X0 - 0.0001 || X > X0 + TileSizeMeters + 0.0001 ||
            BX < X0 - 0.0001 || BX > X0 + TileSizeMeters + 0.0001 ||
            Z < Z0 - 0.0001 || Z > Z0 + TileSizeMeters + 0.0001 ||
            BZ < Z0 - 0.0001 || BZ > Z0 + TileSizeMeters + 0.0001)
            continue;

        double HeightA, HeightB;
        if (!Sample(X,Z,HeightA) || !Sample(BX,BZ,HeightB)) continue;
        const double DX = BX-X, DZ = BZ-Z, Len = FMath::Sqrt(DX*DX+DZ*DZ);
        if (Len < .02) continue;
        const double HalfWidth = FMath::Min(Width/2.0, 8.0);
        const double PX = DZ/Len*HalfWidth, PZ = -DX/Len*HalfWidth;
        const FVector A = LocalVertex(X+PX,Z+PZ,HeightA+.063,X0,Z0);
        const FVector B = LocalVertex(X-PX,Z-PZ,HeightA+.063,X0,Z0);
        const FVector C = LocalVertex(BX+PX,BZ+PZ,HeightB+.063,X0,Z0);
        const FVector D = LocalVertex(BX-PX,BZ-PZ,HeightB+.063,X0,Z0);
        EmitTriangle(A,C,B,RoadVertices,RoadIndices);
        EmitTriangle(B,C,D,RoadVertices,RoadIndices);
        if (RoadVertices.Num() == 6) PreviewAnchor = (A+B+C+D)*0.25;
    }

    RenderSection(VisualMesh, 0, TerrainVertices, TerrainIndices,
                  TEXT("/Game/Materials/M_Terrain.M_Terrain"));
    RenderSection(VisualMesh, 1, RoadVertices, RoadIndices,
                  TEXT("/Game/Materials/M_Asphalt.M_Asphalt"));
    if (RequiredCity == TEXT("Plovdiv") ||
        (RequiredCity == TEXT("Sofia") && !RequiredCellId.IsEmpty()))
    {
        const bool bSofia=RequiredCity==TEXT("Sofia");
        FVector LampPosition=FVector::ZeroVector;
        const DyrakPlovdivVisuals::FCounts Counts=DyrakPlovdivVisuals::Build(
            Root, X0, Z0, CellX, CellZ, Sample,
            FacadeMesh, RoofMesh, GreeneryMesh, StreetFixturesMesh, LampPosition,bSofia);
        if (!LampPosition.IsNearlyZero())
        {
            QAStreetLight->SetRelativeLocation(LampPosition);
            QAStreetLight->SetVisibility(true);
        }
        UE_LOG(LogTemp, Display,
            TEXT("Dyrak Stage10 Verified %s: cell=%s buildings=%d rejected=%d roofs=%d trees=%d lamps=%d collisions=off"),
            *RequiredCity,*Cell,Counts.Buildings,Counts.RejectedBuildings,Counts.RoofTriangles,
            Counts.Trees,Counts.Lamps);
        UE_LOG(LogTemp,Display,
            TEXT("Dyrak Stage10 Evidence %s: cell=%s osm_height_tag=%d levels_estimate=%d visual_estimate=%d material_tag=%d facade_color_tag=%d roof_color_tag=%d roof_shape_tag=%d independently_surveyed=0"),
            *RequiredCity,*Cell,Counts.SourceHeightTags,Counts.LevelHeightEstimates,
            Counts.VisualHeightEstimates,Counts.TaggedFacadeMaterials,
            Counts.TaggedFacadeColors,Counts.TaggedRoofColors,Counts.TaggedRoofShapes);
    }
    UE_LOG(LogTemp, Display, TEXT("Dyrak OSM QA visual: %d terrain triangles, %d road triangles; collisions disabled"),
           TerrainIndices.Num()/3, RoadIndices.Num()/3);
}
