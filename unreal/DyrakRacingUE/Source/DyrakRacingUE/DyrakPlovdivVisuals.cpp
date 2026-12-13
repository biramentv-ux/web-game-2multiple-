#include "DyrakPlovdivVisuals.h"

#include "ProceduralMeshComponent.h"
#include "Materials/Material.h"
#include "Materials/MaterialInterface.h"
#include "Dom/JsonValue.h"

namespace
{
constexpr double CmPerM = 100.0;
constexpr double CellM = 512.0;
constexpr int32 MaxBuildingsPerTile = 650;
constexpr int32 MaxTreesPerTile = 200;
constexpr int32 MaxLampsPerTile = 120;

struct FSurface
{
    TArray<FVector> Vertices;
    TArray<int32> Indices;
    TArray<FVector> Normals;
    TArray<FVector2D> UV0;
    TArray<FLinearColor> VertexColors; // actual OSM-tagged facade/roof RGB, where present

    // As in the already visually verified Stage 2 surfaces: reverse the
    // procedural section index winding for the Unreal front-face convention.
    void Triangle(const FVector& A, const FVector& B, const FVector& C,
                  const FVector& Normal, bool bVerticalUV = false,
                  const FLinearColor& Tint = FLinearColor::White)
    {
        if (Vertices.Num() > 200000) return; // bounded local preview mesh
        const int32 At = Vertices.Num();
        Vertices.Append({A, B, C});
        VertexColors.Append({Tint,Tint,Tint});
        Indices.Append({At, At + 2, At + 1});
        Normals.Append({Normal, Normal, Normal});
        if (bVerticalUV)
        {
            // Continuous facade UVs independent of triangle vertex order.
            // Horizontal axis follows the original OSM wall edge; height repeats every 4m.
            const FVector Along(-Normal.Y, Normal.X, 0);
            UV0.Append({
                FVector2D(FVector::DotProduct(A,Along)/400.0,A.Z/400.0),
                FVector2D(FVector::DotProduct(B,Along)/400.0,B.Z/400.0),
                FVector2D(FVector::DotProduct(C,Along)/400.0,C.Z/400.0)});
        }
        else
        {
            UV0.Append({FVector2D(A.X/400.0, A.Y/400.0),
                        FVector2D(B.X/400.0, B.Y/400.0),
                        FVector2D(C.X/400.0, C.Y/400.0)});
        }
    }

    void Render(UProceduralMeshComponent* Target, int32 Section, const TCHAR* Material)
    {
        if (!Target || Vertices.IsEmpty()) return;
        const TArray<FProcMeshTangent> Tangents;
        Target->CreateMeshSection_LinearColor(
            Section, Vertices, Indices, Normals, UV0, VertexColors, Tangents, false);
        if (UMaterialInterface* MaterialAsset =
                LoadObject<UMaterialInterface>(nullptr, Material))
        {
            Target->SetMaterial(Section, MaterialAsset);
        }
        else
        {
            UE_LOG(LogTemp, Warning,
                TEXT("Dyrak streetscape QA material unavailable: %s"), Material);
            Target->SetMaterial(Section, UMaterial::GetDefaultMaterial(MD_Surface));
        }
    }
};

// Optional close-detail overlays; never change the OSM polygon, actor transform,
// authoritative geometry or terrain. Each quad is a pair of visual-only triangles.
void OverlayQuad(FSurface& Surface, const FVector& A, const FVector& B,
                 const FVector& C, const FVector& D, const FVector& Normal)
{
    Surface.Triangle(A,B,C,Normal);
    Surface.Triangle(A,C,D,Normal);
}

void DetailWindowsOnWall(const FVector& A, const FVector& B,
                         const FVector& Normal, double HeightCm,
                         FSurface& Glass, FSurface& Trim,
                         int32& WindowCount, int32 MaxWindows=2800)
{
    const FVector Edge=B-A;
    const double Len=Edge.Size2D();
    if (Len<520.0 || HeightCm<580.0 || WindowCount>=MaxWindows) return;
    const FVector Along=Edge.GetSafeNormal2D();
    const int32 Cols=FMath::Clamp(FMath::FloorToInt((Len-160)/295.0),1,12);
    const int32 Rows=FMath::Clamp(FMath::FloorToInt((HeightCm-180)/310.0),1,10);
    const double Step=Len/Cols;
    const FVector Offset=Normal*10.0;
    for(int32 Row=0;Row<Rows && WindowCount<MaxWindows;++Row)
    {
        const double Z=110.0+Row*310.0;
        if(Z+160.0>HeightCm-60.0)break;
        for(int32 Col=0;Col<Cols && WindowCount<MaxWindows;++Col)
        {
            const FVector Center=A+Along*((Col+0.5)*Step)+FVector(0,0,Z)+Offset;
            const double Width=FMath::Min(148.0,Step*0.52);
            const FVector Right=Along*Width*0.5;
            const FVector Up=FVector(0,0,158.0);
            const FVector L=Center-Right, R=Center+Right;
            OverlayQuad(Glass,L,R,R+Up,L+Up,Normal);
            constexpr double Border=10.0;
            const FVector BDown(0,0,Border), BUp(0,0,Border);
            const FVector Side=Along*Border;
            // Flat projection of four simple window trim elements.
            // Their dimensions are algorithmic, not surveyed façade facts.
            OverlayQuad(Trim,L-Side-BDown,L+Side-BDown,L+Side+Up+BUp,L-Side+Up+BUp,Normal);
            OverlayQuad(Trim,R-Side-BDown,R+Side-BDown,R+Side+Up+BUp,R-Side+Up+BUp,Normal);
            OverlayQuad(Trim,L+Up-BDown,R+Up-BDown,R+Up+BUp,L+Up+BUp,Normal);
            OverlayQuad(Trim,L-BDown,R-BDown,R+BDown,L+BDown,Normal);
            ++WindowCount;
        }
    }
}

bool PairAt(const TArray<TSharedPtr<FJsonValue>>& Array, FVector2D& Out)
{
    if (Array.Num() != 2 || !Array[0].IsValid() || !Array[1].IsValid() ||
        Array[0]->Type != EJson::Number || Array[1]->Type != EJson::Number)
        return false;
    Out = FVector2D(Array[0]->AsNumber(), Array[1]->AsNumber());
    return FMath::IsFinite(Out.X) && FMath::IsFinite(Out.Y);
}

bool PointAt(const TSharedPtr<FJsonObject>& Object, const TCHAR* Field,
             FVector2D& Out)
{
    if (!Object.IsValid()) return false;
    const TArray<TSharedPtr<FJsonValue>>* Items = nullptr;
    return Object->TryGetArrayField(Field, Items) && Items &&
           PairAt(*Items, Out);
}

// OSM architecture colours are independently source-tagged, not inferred
// from the CC0 photographed material. Only canonical #RRGGBB may tint a mesh.
bool SourceHexColour(const FString& Value, FLinearColor& Result)
{
    if (Value.Len()!=7 || Value[0]!=TEXT('#')) return false;
    for (int32 I=1;I<7;++I) if (!FChar::IsHexDigit(Value[I])) return false;
    Result=FLinearColor(FColor::FromHex(Value));
    return true;
}

FVector Local(double X, double Y, double H, double X0, double Y0)
{
    return FVector((X-X0)*CmPerM, (Y-Y0)*CmPerM, H*CmPerM);
}

double Cross(const FVector2D& A, const FVector2D& B, const FVector2D& C)
{
    return (B.X-A.X)*(C.Y-A.Y) - (B.Y-A.Y)*(C.X-A.X);
}

bool WithinTileContext(const FVector2D& P, double X0, double Y0)
{
    // Crossing footprints are legal. Never accept arbitrary world coordinates.
    return P.X >= X0-128 && P.X <= X0+CellM+128 &&
           P.Y >= Y0-128 && P.Y <= Y0+CellM+128;
}

bool InTriangle(const FVector2D& P, const FVector2D& A,
                const FVector2D& B, const FVector2D& C)
{
    constexpr double Epsilon = 1e-7;
    return Cross(A,B,P) >= -Epsilon &&
           Cross(B,C,P) >= -Epsilon &&
           Cross(C,A,P) >= -Epsilon;
}

bool Triangulate(const TArray<FVector2D>& Outline, TArray<FIntVector>& Triangles)
{
    const int32 N = Outline.Num();
    if (N < 3 || N > 128) return false;
    double SignedArea = 0;
    for (int32 I=0; I<N; ++I)
    {
        const FVector2D& A=Outline[I];
        const FVector2D& B=Outline[(I+1)%N];
        SignedArea += A.X*B.Y-B.X*A.Y;
    }
    if (!FMath::IsFinite(SignedArea) || FMath::Abs(SignedArea) < 0.1 ||
        FMath::Abs(SignedArea) > 400000.0) return false;
    TArray<int32> Remaining;
    for (int32 I=0; I<N; ++I) Remaining.Add(SignedArea > 0 ? I : N-1-I);
    // Ear clipping respects original concave footprints. Invalid polygons
    // fail closed: NEVER replace with a fabricated convex hull.
    int32 Guard = N*N;
    while (Remaining.Num() > 3 && Guard-- > 0)
    {
        bool bRemoved = false;
        for (int32 I=0; I<Remaining.Num(); ++I)
        {
            const int32 Prev=Remaining[(I+Remaining.Num()-1)%Remaining.Num()];
            const int32 Curr=Remaining[I];
            const int32 Next=Remaining[(I+1)%Remaining.Num()];
            if (Cross(Outline[Prev],Outline[Curr],Outline[Next]) < 0.0001)
                continue;
            bool bContains = false;
            for (const int32 Check : Remaining)
            {
                if (Check == Prev || Check == Curr || Check == Next) continue;
                if (InTriangle(Outline[Check],Outline[Prev],Outline[Curr],Outline[Next]))
                { bContains=true; break; }
            }
            if (bContains) continue;
            Triangles.Add(FIntVector(Prev,Curr,Next));
            Remaining.RemoveAt(I);
            bRemoved = true;
            break;
        }
        if (!bRemoved) return false;
    }
    if (Remaining.Num() != 3 ||
        Cross(Outline[Remaining[0]],Outline[Remaining[1]],Outline[Remaining[2]]) < 0.0001)
        return false;
    Triangles.Add(FIntVector(Remaining[0],Remaining[1],Remaining[2]));
    return Triangles.Num() == N-2;
}

void Cylinder(FSurface& Surface, const FVector& Base,
              double RadiusCm, double HeightCm, int32 Sides)
{
    for (int32 I=0; I<Sides; ++I)
    {
        const double A=2*PI*I/Sides, B=2*PI*(I+1)/Sides;
        const FVector P=Base+FVector(FMath::Cos(A)*RadiusCm,FMath::Sin(A)*RadiusCm,0);
        const FVector Q=Base+FVector(FMath::Cos(B)*RadiusCm,FMath::Sin(B)*RadiusCm,0);
        const FVector R=P+FVector(0,0,HeightCm);
        const FVector S=Q+FVector(0,0,HeightCm);
        const FVector N=FVector(FMath::Cos((A+B)/2), FMath::Sin((A+B)/2), 0);
        Surface.Triangle(P,S,Q,N);
        Surface.Triangle(P,R,S,N);
    }
}

void Crown(FSurface& Surface, const FVector& Center, double RadiusCm, double HeightCm)
{
    constexpr int32 Sides=6;
    const FVector Peak=Center+FVector(0,0,HeightCm);
    for (int32 I=0;I<Sides;++I)
    {
        const double A=2*PI*I/Sides,B=2*PI*(I+1)/Sides;
        const FVector P=Center+FVector(FMath::Cos(A)*RadiusCm,
                                       FMath::Sin(A)*RadiusCm,0);
        const FVector Q=Center+FVector(FMath::Cos(B)*RadiusCm,
                                       FMath::Sin(B)*RadiusCm,0);
        const FVector N=FVector::CrossProduct(Q-P,Peak-P).GetSafeNormal();
        Surface.Triangle(P,Peak,Q,N);
    }
}
} // namespace

DyrakPlovdivVisuals::FCounts DyrakPlovdivVisuals::Build(
    const TSharedPtr<FJsonObject>& VerifiedTile,
    double X0, double Z0, int32 CellX, int32 CellZ,
    TFunctionRef<bool(double,double,double&)> SampleDSM,
    UProceduralMeshComponent* Walls,
    UProceduralMeshComponent* Roofs,
    UProceduralMeshComponent* Foliage,
    UProceduralMeshComponent* Fixtures,
    FVector& FirstLampLocal, bool bSofia)
{
    FCounts Counts;
    FirstLampLocal=FVector::ZeroVector;
    const TSharedPtr<FJsonObject>* Streetscape = nullptr;
    if (!VerifiedTile.IsValid() ||
        !VerifiedTile->TryGetObjectField(TEXT("streetscape"),Streetscape) ||
        !Streetscape || !Streetscape->IsValid()) return Counts;
    const TArray<TSharedPtr<FJsonValue>>* Buildings=nullptr;
    const TArray<TSharedPtr<FJsonValue>>* Trees=nullptr;
    const TArray<TSharedPtr<FJsonValue>>* Lamps=nullptr;
    if (!(*Streetscape)->TryGetArrayField(TEXT("buildings"),Buildings) ||
        !(*Streetscape)->TryGetArrayField(TEXT("trees"),Trees) ||
        !(*Streetscape)->TryGetArrayField(TEXT("lamps"),Lamps) ||
        !Buildings || !Trees || !Lamps ||
        Buildings->Num() > MaxBuildingsPerTile ||
        Trees->Num() > MaxTreesPerTile ||
        Lamps->Num() > MaxLampsPerTile) return Counts;

    FSurface Wall, Brick, TaggedWall, SourceGlass, SourceConcrete, SourceMetal,
             Roof, TaggedRoof, Leaf, Trunk, LampPole, LampGlow;
    FSurface WindowGlass, WindowTrim;
    int32 DetailedWindows=0;
    for (const TSharedPtr<FJsonValue>& Item : *Buildings)
    {
        if (!Item.IsValid() || Item->Type != EJson::Object) { ++Counts.RejectedBuildings; continue; }
        const TSharedPtr<FJsonObject> Object=Item->AsObject();
        double Height=0;
        FString Source, Id, Kind;
        Object->TryGetStringField(TEXT("kind"),Kind);
        const TArray<TSharedPtr<FJsonValue>>* OutlineArray=nullptr;
        if (!Object->TryGetStringField(TEXT("id"),Id) || Id.IsEmpty() ||
            !Object->TryGetStringField(TEXT("heightSource"),Source) ||
            (Source != TEXT("levels-estimate") && Source != TEXT("visual-estimate") &&
             Source != TEXT("osm-height-tag")) ||
            !Object->TryGetNumberField(TEXT("height"),Height) ||
            !FMath::IsFinite(Height) || Height < 2.5 || Height > 120 ||
            !Object->TryGetArrayField(TEXT("outline"),OutlineArray) ||
            !OutlineArray || OutlineArray->Num() < 3 || OutlineArray->Num() > 129)
        { ++Counts.RejectedBuildings; continue; }

        TArray<FVector2D> Outline;
        bool bValid=true;
        for (const TSharedPtr<FJsonValue>& Point : *OutlineArray)
        {
            if (!Point.IsValid() || Point->Type != EJson::Array)
            { bValid=false; break; }
            FVector2D Value;
            if (!PairAt(Point->AsArray(),Value) || !WithinTileContext(Value,X0,Z0))
            { bValid=false; break; }
            Outline.Add(Value);
        }
        if (!bValid) { ++Counts.RejectedBuildings; continue; }
        if (Outline.Num() > 3 && Outline[0].Equals(Outline.Last(),0.002))
            Outline.Pop();
        if (Outline.Num() < 3) { ++Counts.RejectedBuildings; continue; }

        // Every OSM id appears in all overlapping cells. The first source
        // vertex deterministically owns its visual mesh, preventing z-fighting.
        // This is NOT a change to the authoritative building/road dataset.
        const int32 OwnerX=FMath::FloorToInt(Outline[0].X/CellM);
        const int32 OwnerZ=FMath::FloorToInt(Outline[0].Y/CellM);
        if (OwnerX != CellX || OwnerZ != CellZ) continue;
        TArray<FIntVector> RoofTriangles;
        if (!Triangulate(Outline,RoofTriangles))
        { ++Counts.RejectedBuildings; continue; }

        double DSM=0;
        if (!SampleDSM(Outline[0].X,Outline[0].Y,DSM) || !FMath::IsFinite(DSM))
        { ++Counts.RejectedBuildings; continue; }
        // GLO-30 is DSM, not DTM: approximate vertical placement only.
        const double BaseH = DSM-FMath::Min(2.0,Height*0.2);
        // OSM height=* is a SOURCE TAG, not independently surveyed.
        if(Source==TEXT("osm-height-tag")) ++Counts.SourceHeightTags;
        else if(Source==TEXT("levels-estimate")) ++Counts.LevelHeightEstimates;
        else ++Counts.VisualHeightEstimates;
        const TSharedPtr<FJsonObject>* RoofTag=nullptr;
        if(Object->TryGetObjectField(TEXT("roof"),RoofTag) && RoofTag && RoofTag->IsValid())
            ++Counts.TaggedRoofShapes; // no ridge direction: keep preview roof flat
        const TSharedPtr<FJsonObject>* AppearanceTag=nullptr;
        FString MaterialTag,FacadeHex,RoofHex;
        if(Object->TryGetObjectField(TEXT("appearance"),AppearanceTag) &&
           AppearanceTag && AppearanceTag->IsValid())
        {
            (*AppearanceTag)->TryGetStringField(TEXT("material"),MaterialTag);
            (*AppearanceTag)->TryGetStringField(TEXT("facade"),FacadeHex);
            (*AppearanceTag)->TryGetStringField(TEXT("roof"),RoofHex);
            if(!MaterialTag.IsEmpty())++Counts.TaggedFacadeMaterials;
        }
        FLinearColor FacadeTint=FLinearColor::White;
        FLinearColor RoofTint=FLinearColor::White;
        const bool bHasFacadeTint=SourceHexColour(FacadeHex,FacadeTint);
        const bool bHasRoofTint=SourceHexColour(RoofHex,RoofTint);
        if(bHasFacadeTint)++Counts.TaggedFacadeColors;
        if(bHasRoofTint)++Counts.TaggedRoofColors;
        TArray<FVector> Low, High;
        for (const FVector2D& P : Outline)
        {
            Low.Add(Local(P.X,P.Y,BaseH,X0,Z0));
            High.Add(Local(P.X,P.Y,BaseH+Height,X0,Z0));
        }

        double Sign=0;
        for (int32 I=0;I<Outline.Num();++I)
        {
            const int32 J=(I+1)%Outline.Num();
            Sign += Outline[I].X*Outline[J].Y-Outline[J].X*Outline[I].Y;
        }
        // Use actual tagged facade colours where present, and tagged brick
        // material where available. Non-tagged industrial brick is PREVIEW STYLE.
        const bool bPreviewBrick=Kind==TEXT("industrial") || Kind==TEXT("warehouse");
        const bool bTaggedBrick=MaterialTag==TEXT("brick");
        // Explicit source building:material drives only visual shader class.
        // These are material-category approximations, never per-building surveys.
        FSurface& BuildingWall=MaterialTag==TEXT("glass") ? SourceGlass :
            MaterialTag==TEXT("concrete") ? SourceConcrete :
            MaterialTag==TEXT("metal") ? SourceMetal :
            bHasFacadeTint ? TaggedWall :
            (bTaggedBrick || (MaterialTag.IsEmpty()&&bPreviewBrick) ? Brick : Wall);
        for (int32 I=0;I<Outline.Num();++I)
        {
            const int32 J=(I+1)%Outline.Num();
            FVector Out=FVector(Outline[J].Y-Outline[I].Y,
                                -(Outline[J].X-Outline[I].X),0).GetSafeNormal();
            if (Sign < 0) Out *= -1;
            if (Sign > 0)
            {
                BuildingWall.Triangle(Low[I],High[J],Low[J],Out,true,FacadeTint);
                BuildingWall.Triangle(Low[I],High[I],High[J],Out,true,FacadeTint);
            }
            else
            {
                BuildingWall.Triangle(Low[J],High[I],Low[I],Out,true,FacadeTint);
                BuildingWall.Triangle(Low[J],High[J],High[I],Out,true,FacadeTint);
            }
            // Stage 8 focused detail LOD: representative Center tile only.
            // These are algorithmic windows, not surveyed or OSM-tagged windows.
            if ((CellX==0 && CellZ==-1 && !bSofia) ||
                (CellX==-1 && CellZ==-1 && bSofia))
                DetailWindowsOnWall(Low[I],Low[J],Out,Height*CmPerM,
                    WindowGlass,WindowTrim,DetailedWindows);
        }
        FSurface& BuildingRoof=bHasRoofTint ? TaggedRoof : Roof;
        for (const FIntVector& Triangle : RoofTriangles)
            BuildingRoof.Triangle(High[Triangle.X],High[Triangle.Y],High[Triangle.Z],
                FVector::UpVector,false,RoofTint);
        ++Counts.Buildings;
        Counts.RoofTriangles += RoofTriangles.Num();
    }

    auto ValidPlacement = [&](const FVector2D& P, double& HeightOut)
    {
        return WithinTileContext(P,X0,Z0) &&
            FMath::FloorToInt(P.X/CellM) == CellX &&
            FMath::FloorToInt(P.Y/CellM) == CellZ &&
            SampleDSM(P.X,P.Y,HeightOut) && FMath::IsFinite(HeightOut);
    };

    for (const TSharedPtr<FJsonValue>& Item : *Trees)
    {
        if (!Item.IsValid() || Item->Type != EJson::Object) continue;
        const TSharedPtr<FJsonObject> Object=Item->AsObject();
        FVector2D P;
        double H=0;
        if (!PointAt(Object,TEXT("position"),P) || !ValidPlacement(P,H)) continue;
        const FVector Root=Local(P.X,P.Y,H+0.15,X0,Z0);
        Cylinder(Trunk,Root,13.0,230.0,6);
        Crown(Leaf,Root+FVector(0,0,190),160.0,420.0);
        ++Counts.Trees;
    }
    for (const TSharedPtr<FJsonValue>& Item : *Lamps)
    {
        if (!Item.IsValid() || Item->Type != EJson::Object) continue;
        const TSharedPtr<FJsonObject> Object=Item->AsObject();
        FVector2D P;
        double H=0;
        if (!PointAt(Object,TEXT("position"),P) || !ValidPlacement(P,H)) continue;
        const FVector Root=Local(P.X,P.Y,H+0.10,X0,Z0);
        Cylinder(LampPole,Root,7.0,580.0,6);
        Cylinder(LampGlow,Root+FVector(0,0,565),28.0,30.0,8);
        if (FirstLampLocal.IsNearlyZero()) FirstLampLocal=Root+FVector(0,0,580);
        ++Counts.Lamps;
    }

    Wall.Render(Walls,0,TEXT("/Game/Materials/M_PhotoPlaster.M_PhotoPlaster"));
    Brick.Render(Walls,1,TEXT("/Game/Materials/M_PhotoBrick.M_PhotoBrick"));
    WindowGlass.Render(Walls,2,TEXT("/Game/Materials/M_WindowGlassPreview.M_WindowGlassPreview"));
    WindowTrim.Render(Walls,3,TEXT("/Game/Materials/M_WindowTrimPreview.M_WindowTrimPreview"));
    TaggedWall.Render(Walls,4,TEXT("/Game/Materials/M_OSMTaggedFacade.M_OSMTaggedFacade"));
    SourceGlass.Render(Walls,5,TEXT("/Game/Materials/M_OSMSourceGlass.M_OSMSourceGlass"));
    SourceConcrete.Render(Walls,6,TEXT("/Game/Materials/M_OSMSourceConcrete.M_OSMSourceConcrete"));
    SourceMetal.Render(Walls,7,TEXT("/Game/Materials/M_OSMSourceMetal.M_OSMSourceMetal"));
    Roof.Render(Roofs,0,TEXT("/Game/Materials/M_PhotoRoofTiles.M_PhotoRoofTiles"));
    TaggedRoof.Render(Roofs,1,TEXT("/Game/Materials/M_OSMTaggedRoof.M_OSMTaggedRoof"));
    if ((!bSofia && CellX==0 && CellZ==-1) ||
        (bSofia && CellX==-1 && CellZ==-1))
        UE_LOG(LogTemp,Display,TEXT("Dyrak Stage10 %s facade detail: %d procedural windows, visual-only"),
            bSofia?TEXT("Sofia"):TEXT("Plovdiv"),DetailedWindows);
    Leaf.Render(Foliage,0,TEXT("/Game/Materials/M_CityLeaves.M_CityLeaves"));
    Trunk.Render(Foliage,1,TEXT("/Game/Materials/M_CityTrunk.M_CityTrunk"));
    LampPole.Render(Fixtures,0,TEXT("/Game/Materials/M_CityMetal.M_CityMetal"));
    LampGlow.Render(Fixtures,1,TEXT("/Game/Materials/M_CityGlow.M_CityGlow"));
    return Counts;
}
