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
    };

    FCounts Build(
        const TSharedPtr<FJsonObject>& VerifiedTile,
        double X0, double Z0, int32 CellX, int32 CellZ,
        TFunctionRef<bool(double, double, double&)> SampleDSM,
        UProceduralMeshComponent* Walls,
        UProceduralMeshComponent* Roofs,
        UProceduralMeshComponent* Foliage,
        UProceduralMeshComponent* Fixtures,
        FVector& FirstLampLocal);
}
