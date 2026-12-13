#pragma once

#include "CoreMinimal.h"
#include "Dom/JsonObject.h"
#include "Templates/Function.h"

class UProceduralMeshComponent;

/** No authority, collision or gameplay state. Builds only visual meshes from
 * already pinned and validated Plovdiv OSM/DSM tile JSON.
 */
namespace DyrakPlovdivVisuals
{
    struct FCounts
    {
        int32 Buildings = 0;
        int32 RejectedBuildings = 0;
        int32 Trees = 0;
        int32 Lamps = 0;
        int32 RoofTriangles = 0;
        int32 SourceHeightTags = 0; // source tags are NOT surveyed measurement
        int32 LevelHeightEstimates = 0;
        int32 VisualHeightEstimates = 0;
        int32 TaggedFacadeMaterials = 0;
        int32 TaggedFacadeColors = 0;
        int32 TaggedRoofColors = 0;
        int32 TaggedRoofShapes = 0;
    };

    FCounts Build(
        const TSharedPtr<FJsonObject>& VerifiedTile,
        double X0, double Z0, int32 CellX, int32 CellZ,
        TFunctionRef<bool(double, double, double&)> SampleDSM,
        UProceduralMeshComponent* Walls,
        UProceduralMeshComponent* Roofs,
        UProceduralMeshComponent* Foliage,
        UProceduralMeshComponent* Fixtures,
        FVector& FirstLampLocal, bool bSofia = false);
}
