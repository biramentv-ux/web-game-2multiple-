#include "DyrakCarConceptAssemblyActor.h"

#include "Components/SceneComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "Dom/JsonObject.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

namespace
{
// Exact names from the SHA-256-pinned 101-node CarConcept LOD1 hierarchy.
// Never include doors, wheels, steering-wheel segments, body, glass or lights.
// All eight are retained, and render normally within 50m of the camera.
bool IsTinyInteriorOrWiperDetail(const FString& Name)
{
    return Name == TEXT("BodyWindshieldWipers") ||
           Name == TEXT("BodyWindshieldWipersBase") ||
           Name == TEXT("InteriorFloormats") ||
           Name == TEXT("InteriorPedalAccel") ||
           Name == TEXT("InteriorPedalAccelArm") ||
           Name == TEXT("InteriorPedalBrake") ||
           Name == TEXT("InteriorPedalBrakeArm") ||
           Name == TEXT("InteriorSteeringEmblem");
}

struct FCarVisualNode
{
    int32 Parent = INDEX_NONE;
    FTransform LocalTransform;
    FString Name;
    UStaticMesh* Mesh = nullptr;
};

bool ReadVector3(const TSharedPtr<FJsonObject>& N, const TCHAR* Key, FVector& Out)
{
    const TArray<TSharedPtr<FJsonValue>>* Items = nullptr;
    if (!N->TryGetArrayField(Key, Items) || !Items || Items->Num() != 3) return false;
    for (const TSharedPtr<FJsonValue>& V : *Items)
    {
        if (!V.IsValid() || V->Type != EJson::Number || !FMath::IsFinite(V->AsNumber()))
            return false;
    }
    Out = FVector((*Items)[0]->AsNumber(), (*Items)[1]->AsNumber(),
                  (*Items)[2]->AsNumber());
    return true;
}

bool ReadQuaternion(const TSharedPtr<FJsonObject>& N, FQuat& Out)
{
    const TArray<TSharedPtr<FJsonValue>>* Items = nullptr;
    if (!N->TryGetArrayField(TEXT("rotation_ue_xyzw"), Items) ||
        !Items || Items->Num() != 4) return false;
    for (const TSharedPtr<FJsonValue>& V : *Items)
    {
        if (!V.IsValid() || V->Type != EJson::Number || !FMath::IsFinite(V->AsNumber()))
            return false;
    }
    Out = FQuat((*Items)[0]->AsNumber(), (*Items)[1]->AsNumber(),
                (*Items)[2]->AsNumber(), (*Items)[3]->AsNumber());
    if (!Out.IsNormalized() && FMath::Abs(Out.SizeSquared() - 1.0) > 0.0001)
        return false;
    Out.Normalize();
    return true;
}
}

ADyrakCarConceptAssemblyActor::ADyrakCarConceptAssemblyActor()
{
    PrimaryActorTick.bCanEverTick = false;
    AssemblyRoot = CreateDefaultSubobject<USceneComponent>(TEXT("CarConceptVisualRoot"));
    SetRootComponent(AssemblyRoot);
    AssemblyRoot->SetMobility(EComponentMobility::Movable);
    Tags.Add(TEXT("VisualOnlyNotDriveable"));
}

bool ADyrakCarConceptAssemblyActor::BuildFromPinnedHierarchy()
{
    // Do not register duplicate nodes, and never write network/game state.
    if (HierarchyNodeCount != 0) return HierarchyNodeCount == 101 && LoadedMeshCount == 97;

    const FString ManifestPath = FPaths::Combine(FPaths::ProjectContentDir(),
        TEXT("Vehicles/CarConcept/carconcept_hierarchy.json"));
    FString Contents;
    if (!FFileHelper::LoadFileToString(Contents, *ManifestPath))
    {
        UE_LOG(LogTemp, Error, TEXT("Dyrak CarConcept: missing read-only hierarchy"));
        return false;
    }
    TSharedPtr<FJsonObject> Root;
    if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Contents), Root)
        || !Root.IsValid() ||
        Root->GetStringField(TEXT("format")) != TEXT("DyrakCarConceptVisualHierarchy/v1") ||
        Root->GetStringField(TEXT("license")) != TEXT("CC-BY-4.0") ||
        Root->GetStringField(TEXT("source_sha256")) !=
        TEXT("05cefa873c9ae55caffc8f114e472508eece5341dea00fd1788948c1eff67f81"))
    {
        UE_LOG(LogTemp, Error, TEXT("Dyrak CarConcept: manifest integrity rejected"));
        return false;
    }

    const TArray<TSharedPtr<FJsonValue>>& Nodes = Root->GetArrayField(TEXT("nodes"));
    if (Nodes.Num() != 101 || Root->GetIntegerField(TEXT("original_mesh_nodes")) != 97)
        return false;

    // First validate and load ALL parts. A bad import must fail closed instead
    // of displaying a broken partial car or falling back to authoritative physics.
    TArray<FCarVisualNode> Specs;
    Specs.Reserve(Nodes.Num());
    int32 ValidMeshCount = 0;
    int32 ApprovedCosmeticCount = 0;
    for (int32 Index = 0; Index < Nodes.Num(); ++Index)
    {
        const TSharedPtr<FJsonObject> N = Nodes[Index]->AsObject();
        if (!N.IsValid() || N->GetIntegerField(TEXT("index")) != Index)
            return false;

        FCarVisualNode Spec;
        if (!N->TryGetStringField(TEXT("name"), Spec.Name)) return false;
        Spec.Parent = N->GetIntegerField(TEXT("parent"));
        if ((Index == 0 && Spec.Parent != INDEX_NONE) ||
            (Index > 0 && (Spec.Parent < 0 || Spec.Parent >= Index)))
            return false;
        FVector Location;
        FVector Scale;
        FQuat Rotation;
        if (!ReadVector3(N, TEXT("translation_cm"), Location) ||
            !ReadVector3(N, TEXT("scale_ue"), Scale) ||
            !ReadQuaternion(N, Rotation))
            return false;
        Spec.LocalTransform = FTransform(Rotation, Location, Scale);

        FString MeshPath;
        if (N->TryGetStringField(TEXT("asset"), MeshPath) && !MeshPath.IsEmpty())
        {
            if (!MeshPath.StartsWith(TEXT(
                "/Game/Vehicles/CarConcept/CarConcept_LOD1/StaticMeshes/")))
                return false;
            Spec.Mesh = LoadObject<UStaticMesh>(nullptr, *MeshPath);
            if (!Spec.Mesh)
            {
                UE_LOG(LogTemp, Error, TEXT("Dyrak CarConcept missing imported mesh at node %d"),Index);
                return false;
            }
            ++ValidMeshCount;
            if (IsTinyInteriorOrWiperDetail(Spec.Name)) ++ApprovedCosmeticCount;
        }
        Specs.Add(Spec);
    }
    // Prevent silent visual degradation if the pinned source hierarchy changes.
    if (ValidMeshCount != 97 || ApprovedCosmeticCount != 8) return false;
    const float SafeCullDistance = FMath::Clamp(
        DistantCosmeticCullDistanceCm, 1000.0f, 100000.0f);

    TArray<FTransform> WorldRelativeTransforms;
    WorldRelativeTransforms.SetNum(Specs.Num());
    TArray<USceneComponent*> SceneNodes;
    SceneNodes.SetNumZeroed(Specs.Num());
    for (int32 I = 0; I < Specs.Num(); ++I)
    {
        const FCarVisualNode& Spec = Specs[I];
        const FTransform ParentWorld = Spec.Parent == INDEX_NONE ?
            FTransform::Identity : WorldRelativeTransforms[Spec.Parent];
        const FTransform NodeWorld = Spec.LocalTransform * ParentWorld;
        WorldRelativeTransforms[I] = NodeWorld;

        USceneComponent* ParentSceneNode = Spec.Parent == INDEX_NONE ?
            AssemblyRoot.Get() : SceneNodes[Spec.Parent];
        USceneComponent* Node = NewObject<USceneComponent>(this,
            FName(*FString::Printf(TEXT("GLTF_Node_%03d"), I)));
        Node->SetMobility(EComponentMobility::Movable);
        Node->SetupAttachment(ParentSceneNode);
        Node->SetRelativeTransform(Spec.LocalTransform);
        AddInstanceComponent(Node);
        Node->RegisterComponent();
        SceneNodes[I] = Node;
        HierarchyComponents.Add(Node);

        if (Spec.Mesh)
        {
            UStaticMeshComponent* Visual = NewObject<UStaticMeshComponent>(this,
                FName(*FString::Printf(TEXT("VisualMesh_%03d"), I)));
            Visual->SetMobility(EComponentMobility::Movable);
            Visual->SetStaticMesh(Spec.Mesh);
            Visual->SetCollisionEnabled(ECollisionEnabled::NoCollision);
            Visual->SetGenerateOverlapEvents(false);
            Visual->SetCanEverAffectNavigation(false);
            Visual->SetupAttachment(Node);
            // Interchange imported the mesh vertices with world transforms baked
            // in (verified wheel-rim bounds). Cancel cumulative node transforms
            // only for the mesh. The 101 semantic hierarchy pivots stay intact.
            Visual->SetRelativeTransform(NodeWorld.Inverse());
            AddInstanceComponent(Visual);
            Visual->RegisterComponent();
            // Engine-native per-component view-distance culling, in UE centimeters.
            // No runtime tick or network updates, mesh transforms/materials intact.
            if (bEnableDistantCosmeticCull && IsTinyInteriorOrWiperDetail(Spec.Name))
            {
                Visual->SetCullDistance(SafeCullDistance);
                ++DistantDetailComponentCount;
            }
            ++LoadedMeshCount;
        }
    }

    HierarchyNodeCount = SceneNodes.Num();
    UE_LOG(LogTemp, Display, TEXT(
        "Dyrak CarConcept visual assembly: nodes=%d meshes=%d distant_detail_cull=%d "
        "distance_cm=%.0f collisions=off networking=off"),
        HierarchyNodeCount, LoadedMeshCount, DistantDetailComponentCount,
        bEnableDistantCosmeticCull ? SafeCullDistance : 0.0f);
    return HierarchyNodeCount == 101 && LoadedMeshCount == 97;
}
