#include "DyrakChaosCollisionQA.h"

#include "Components/StaticMeshComponent.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "Components/BoxComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "HAL/PlatformMisc.h"
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "TimerManager.h"

namespace
{
bool IsValidNumber(const TArray<TSharedPtr<FJsonValue>>& Array,int I,double& Out)
{
    if(!Array.IsValidIndex(I)||!Array[I].IsValid()||Array[I]->Type!=EJson::Number)
        return false;
    Out=Array[I]->AsNumber();
    return FMath::IsFinite(Out);
}
bool RoadSourceApproved(const TSharedPtr<FJsonObject>& Root)
{
    if(!Root.IsValid()||Root->GetStringField(TEXT("city"))!=TEXT("Sofia")||
        Root->GetStringField(TEXT("cell"))!=TEXT("-1:-1")||
        Root->GetStringField(TEXT("schema"))!=TEXT("dyrak-unreal-osm-city-tile-v1"))
        return false;
    const auto P=Root->GetObjectField(TEXT("provenance"));
    return P.IsValid()&&
        P->GetStringField(TEXT("auditedGraphSha256"))==
        TEXT("d907c92a6dd962b5e85cb4c9cc892f416cbbe5e6d401ea178abcd4c6e1ba8f4f")&&
        P->GetStringField(TEXT("roadSourceSha256"))==
        TEXT("ae189e1667890e2810134f163488ac820ef61067863303243ee72ce5d327b059")&&
        P->GetStringField(TEXT("license"))==TEXT("ODbL-1.0");
}
}

ADyrakChaosCollisionQA::ADyrakChaosCollisionQA()
{
    PrimaryActorTick.bCanEverTick=false;
    bReplicates=false;
    SetReplicateMovement(false);
    SetActorEnableCollision(false);
    Tags.Add(TEXT("QA_ONLY_ChaosPhysics_NoAuthoritativeServerCollision"));
}

void ADyrakChaosCollisionQA::BeginPlay()
{
    Super::BeginPlay();
    if(GetNetMode()!=NM_Standalone||!GetWorld()||
       !GetWorld()->GetMapName().Contains(TEXT("SofiaChaosContacts_VisualOnly")))
    {
        UE_LOG(LogTemp,Error,TEXT("DYRAK_CHAOS_QA_REJECTED non-standalone or wrong map"));
        return;
    }
    bReady=BuildVerifiedRoadAndChaosBody();
    if(!bReady){FinishQA(false,TEXT("missing source road/collision actors"));return;}
    GetWorldTimerManager().SetTimer(VerifyTimer,this,
        &ADyrakChaosCollisionQA::VerifySolver,.12f,true);
    UE_LOG(LogTemp,Display,
        TEXT("DYRAK_CHAOS_NATIVE_SOLVER_READY: simulated_body=1 physical_road_collision=1 source_cell=-1:-1 source_hash_pinned=1 synthetic_barrier=QA_ONLY authoritative=0"));
}

bool ADyrakChaosCollisionQA::BuildVerifiedRoadAndChaosBody()
{
    const FString File=FPaths::Combine(FPaths::ProjectContentDir(),
       TEXT("OSM/Sofia/Tiles/tile_n1_n1.json"));
    FString Body;
    if(!FFileHelper::LoadFileToString(Body,*File)||Body.Len()>4000000){UE_LOG(LogTemp,Error,TEXT("DYRAK_CHAOS_QA_SOURCE_LOAD_FAILED"));return false;}
    TSharedPtr<FJsonObject> Root;
    if(!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Body),Root)||
       !RoadSourceApproved(Root)){UE_LOG(LogTemp,Error,TEXT("DYRAK_CHAOS_QA_PROVENANCE_FAILED"));return false;}
    const TArray<TSharedPtr<FJsonValue>>* Edges=nullptr;
    if(!Root->TryGetArrayField(TEXT("edges"),Edges)||!Edges)return false;
    const FVector2D Desired(-256,-256);
    double Best=DBL_MAX;
    FVector2D RoadA,RoadB;
    double Width=0;
    for(const auto& Item:*Edges)
    {
        if(!Item.IsValid()||Item->Type!=EJson::Array)continue;
        const auto& V=Item->AsArray();
        if(V.Num()<8)continue;
        double X,Y,BX,BY,W,L,F;
        if(!IsValidNumber(V,0,X)||!IsValidNumber(V,1,Y)||
           !IsValidNumber(V,2,BX)||!IsValidNumber(V,3,BY)||
           !IsValidNumber(V,4,W)||!IsValidNumber(V,5,L)||
           !IsValidNumber(V,6,F))continue;
        if(L!=0||F!=0||W<5.2||W>12.0)continue; // bridges/tunnels fail closed
        const FVector2D A(X,Y),B(BX,BY);
        if((B-A).Size()<55.0)continue;
        const double Score=((A+B)*.5-Desired).SizeSquared();
        if(Score<Best){Best=Score;RoadA=A;RoadB=B;Width=W;}
    }
    if(!FMath::IsFinite(Best)||Best==DBL_MAX){UE_LOG(LogTemp,Error,TEXT("DYRAK_CHAOS_QA_ROAD_CANDIDATE_FAILED"));return false;}UE_LOG(LogTemp,Display,TEXT("DYRAK_CHAOS_QA_VERIFIED_ROAD_SELECTED width=%.2f"),Width);
    const auto Terrain=Root->GetObjectField(TEXT("terrain"));
    const TArray<TSharedPtr<FJsonValue>>* Values=nullptr;
    double NDouble=0;
    if(!Terrain.IsValid()||!Terrain->TryGetNumberField(TEXT("n"),NDouble)||
       NDouble!=17||!Terrain->TryGetArrayField(TEXT("values"),Values)||
       !Values||Values->Num()!=289){UE_LOG(LogTemp,Error,TEXT("DYRAK_CHAOS_QA_DSM_HEADER_FAILED"));return false;}
    // Bilinear DSM only for QA contact elevation, not measured road deck.
    const FVector2D Middle=(RoadA+RoadB)*.5;
    const double U=FMath::Clamp((Middle.X+512.)/32.,0.,16.);
    const double V=FMath::Clamp((Middle.Y+512.)/32.,0.,16.);
    const int32 I=FMath::Min(15,FMath::FloorToInt(U));
    const int32 J=FMath::Min(15,FMath::FloorToInt(V));
    double H[4];
    if(!IsValidNumber(*Values,J*17+I,H[0])||
       !IsValidNumber(*Values,J*17+I+1,H[1])||
       !IsValidNumber(*Values,(J+1)*17+I,H[2])||
       !IsValidNumber(*Values,(J+1)*17+I+1,H[3]))return false;
    const double A=U-I,B=V-J;
    const double Z=(H[0]*(1-A)*(1-B)+H[1]*A*(1-B)+
                    H[2]*(1-A)*B+H[3]*A*B)*100.0;
    if(!FMath::IsFinite(Z)||FMath::Abs(Z)>300000)return false;
    const FVector2D Direction=(RoadB-RoadA).GetSafeNormal();
    Forward=FVector(Direction.X,Direction.Y,0);
    const float Yaw=FMath::RadiansToDegrees(
        FMath::Atan2(Direction.Y,Direction.X));
    const float LengthCm=float((RoadB-RoadA).Size()*100.);
    const FVector Center(Middle.X*100.,Middle.Y*100.,Z);
    // Native Chaos primitive collisions, without dependency on rendered static
    // mesh cooking or a skeletal rig. These are isolated QA contact shapes.
    UWorld* W=GetWorld();
    RoadFloor=W->SpawnActor<AActor>();
    SafetyBarrier=W->SpawnActor<AActor>();
    ChaosBody=W->SpawnActor<AActor>();
    if(!RoadFloor||!SafetyBarrier||!ChaosBody)
    {
        UE_LOG(LogTemp,Error,TEXT("DYRAK_CHAOS_QA_ACTOR_SPAWN_FAILED"));return false;
    }
    auto MakeBox=[](AActor* TargetActor,const TCHAR* Name,
                    const FVector& Extent)->UBoxComponent*
    {
        UBoxComponent* Box=NewObject<UBoxComponent>(TargetActor,FName(Name));
        if(!Box)return nullptr;
        Box->InitBoxExtent(Extent);
        Box->SetMobility(EComponentMobility::Movable);
        TargetActor->SetRootComponent(Box);
        TargetActor->AddInstanceComponent(Box);
        Box->SetCollisionProfileName(TEXT("BlockAll"));
        Box->SetCollisionEnabled(ECollisionEnabled::QueryAndPhysics);
        Box->RegisterComponent();
        return Box->IsRegistered()?Box:nullptr;
    };
    UBoxComponent* Floor=MakeBox(RoadFloor,TEXT("VerifiedRoadQAShape"),
        FVector(LengthCm*.5f,float(Width)*50.f,15.f));
    UBoxComponent* Wall=MakeBox(SafetyBarrier,TEXT("SyntheticContactBarrier"),
        FVector(20.f,float(Width)*50.f,100.f));
    UBoxComponent* BodyMesh=MakeBox(ChaosBody,TEXT("ChaosSimulatedCarChassis"),
        FVector(200.f,91.f,29.f));
    if(!Floor||!Wall||!BodyMesh)
    {
        UE_LOG(LogTemp,Error,TEXT("DYRAK_CHAOS_QA_BOX_COMPONENT_FAILED"));return false;
    }
    RoadFloor->SetActorLocation(Center-FVector(0,0,15));
    RoadFloor->SetActorRotation(FRotator(0,Yaw,0));
    Floor->SetSimulatePhysics(false);
    SafetyBarrier->SetActorLocation(Center+Forward*850.f+FVector(0,0,100));
    SafetyBarrier->SetActorRotation(FRotator(0,Yaw,0));
    Wall->SetSimulatePhysics(false);
    StartingLocation=Center-Forward*650.f+FVector(0,0,130.f);
    ChaosBody->SetActorLocation(StartingLocation);
    ChaosBody->SetActorRotation(FRotator(0,Yaw,0));
    BodyMesh->SetNotifyRigidBodyCollision(true);
    BodyMesh->SetLinearDamping(.2f);
    BodyMesh->SetAngularDamping(1.f);
    BodyMesh->SetEnableGravity(true);
    BodyMesh->SetSimulatePhysics(true);
    BodyMesh->SetMassOverrideInKg(NAME_None,1400.f,true);
    UE_LOG(LogTemp,Display,TEXT("DYRAK_CHAOS_QA_BODY_DEBUG mobility=%d collision=%d registered=%d sim=%d primitive=UBoxComponent"),
        int32(BodyMesh->Mobility),int32(BodyMesh->GetCollisionEnabled()),
        BodyMesh->IsRegistered()?1:0,BodyMesh->IsSimulatingPhysics()?1:0);
    if(!BodyMesh->IsSimulatingPhysics())
    {
        UE_LOG(LogTemp,Error,TEXT("DYRAK_CHAOS_QA_BODY_NOT_SIMULATING"));return false;
    }    BodyComponent=BodyMesh;
    BodyMesh->OnComponentHit.AddDynamic(this,
        &ADyrakChaosCollisionQA::OnPhysicsContact);
    // Impulse is applied by the real Chaos rigid-body solver, not by SetActorLocation.
    BodyMesh->AddImpulse(Forward*3000000.f,NAME_None);
    UE_LOG(LogTemp,Display,
        TEXT("DYRAK_CHAOS_PHYSICS_IMPULSE: mass_kg=1400 impulse_kg_cm_s=3000000 contact_floor=1 barrier=1 source_width_m=%.2f source_length_m=%.2f"),
        Width,LengthCm/100.f);
    return true;
}

void ADyrakChaosCollisionQA::OnPhysicsContact(
    UPrimitiveComponent* HitComp,AActor* OtherActor,
    UPrimitiveComponent* OtherComp,FVector NormalImpulse,const FHitResult& Hit)
{
    if(!bReady||!OtherActor)return;
    if(OtherActor==SafetyBarrier||OtherActor==RoadFloor)
    {
        ++ContactCount;if(OtherActor==SafetyBarrier)++BarrierContacts;
        UE_LOG(LogTemp,Display,
            TEXT("DYRAK_CHAOS_REAL_CONTACT: other=%s impulse=%.2f penetration=%.2f count=%d"),
            OtherActor==SafetyBarrier?TEXT("QA_BARRIER"):TEXT("VERIFIED_QA_ROAD"),
            NormalImpulse.Size(),Hit.PenetrationDepth,ContactCount);
    }
}
void ADyrakChaosCollisionQA::VerifySolver()
{
    TimerSeconds+=.12;
    if(!bReady||!ChaosBody||!BodyComponent)return;
    const FVector Delta=ChaosBody->GetActorLocation()-StartingLocation;
    const float Advanced=FVector::DotProduct(Delta,Forward);
    const bool bHitBarrier=BarrierContacts>0 &&
        Advanced>500.0f && Advanced<5500.f;
    if(bHitBarrier&&TimerSeconds>=2.0)
    {
        UE_LOG(LogTemp,Display,
            TEXT("DYRAK_CHAOS_COLLISION_QA_PASS solver=Chaos body_simulates=1 source_road=1 barrier_hit=1 forward_cm=%.1f contacts=%d server_collision_authority=0"),
            Advanced,ContactCount);
        FinishQA(true,TEXT("Chaos contact solver verified"));
    }
    else if(TimerSeconds>9.)
        FinishQA(false,TEXT("missing verified motion or Chaos collision contact"));
}
void ADyrakChaosCollisionQA::FinishQA(bool Pass,const TCHAR* Reason)
{
    GetWorldTimerManager().ClearTimer(VerifyTimer);
    UE_LOG(LogTemp,Display,
        TEXT("DYRAK_CHAOS_COLLISION_HEADLESS_RESULT_%s reason=%s"),
        Pass?TEXT("PASS"):TEXT("FAIL"),Reason);
    if(FParse::Param(FCommandLine::Get(),TEXT("dyrak-chaos-contact-qa")))
        FGenericPlatformMisc::RequestExit(false);
}
void ADyrakChaosCollisionQA::EndPlay(const EEndPlayReason::Type Reason)
{
    GetWorldTimerManager().ClearTimer(VerifyTimer);
    if(ChaosBody)ChaosBody->Destroy();
    if(SafetyBarrier)SafetyBarrier->Destroy();
    if(RoadFloor)RoadFloor->Destroy();
    Super::EndPlay(Reason);
}
