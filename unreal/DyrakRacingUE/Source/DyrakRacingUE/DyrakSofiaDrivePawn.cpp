#include "DyrakSofiaDrivePawn.h"
#include "DyrakCarConceptAssemblyActor.h"

#include "Camera/CameraComponent.h"
#include "Components/InputComponent.h"
#include "Components/SceneComponent.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "Engine/Engine.h"
#include "Engine/World.h"
#include "GameFramework/SpringArmComponent.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

namespace
{
constexpr double CmPerM=100.0;
constexpr double CellCm=51200.0;
constexpr float WheelbaseM=2.72f;
constexpr float MaxForwardMps=32.f;
constexpr float MaxReverseMps=9.f;
constexpr float AccelMps2=8.5f;
constexpr float ReverseAccelMps2=5.0f;
constexpr float BrakeMps2=20.f;
constexpr float RoadMarginCm=55.f;
constexpr int32 MaxRoadsPerCell=15000;
constexpr int32 MaxBuildingsPerCell=2500;
const FString SourceGraphSha=TEXT("d907c92a6dd962b5e85cb4c9cc892f416cbbe5e6d401ea178abcd4c6e1ba8f4f");
const FString SourceOsmSha=TEXT("ae189e1667890e2810134f163488ac820ef61067863303243ee72ce5d327b059");

bool NumAt(const TArray<TSharedPtr<FJsonValue>>& Array,int32 Index,double& Out)
{
    if(!Array.IsValidIndex(Index)||!Array[Index].IsValid()||
       Array[Index]->Type!=EJson::Number)return false;
    Out=Array[Index]->AsNumber();
    return FMath::IsFinite(Out);
}
bool ParseFootprintPoint(const TSharedPtr<FJsonValue>& Item,double& X,double& Y)
{
    if(!Item.IsValid()||Item->Type!=EJson::Array)return false;
    const auto& A=Item->AsArray();
    return A.Num()==2 && NumAt(A,0,X)&&NumAt(A,1,Y);
}
}

ADyrakSofiaDrivePawn::ADyrakSofiaDrivePawn()
{
    PrimaryActorTick.bCanEverTick=true;
    bReplicates=false;
    SetReplicateMovement(false);
    SetActorEnableCollision(false);
    AutoPossessPlayer=EAutoReceiveInput::Disabled;
    DrivingRoot=CreateDefaultSubobject<USceneComponent>(TEXT("OfflineNativeDriveRoot"));
    SetRootComponent(DrivingRoot);
    CameraBoom=CreateDefaultSubobject<USpringArmComponent>(TEXT("ChaseCameraBoom"));
    CameraBoom->SetupAttachment(DrivingRoot);
    CameraBoom->TargetArmLength=960.f;
    CameraBoom->bDoCollisionTest=false;
    CameraBoom->bEnableCameraLag=true;
    CameraBoom->CameraLagSpeed=8.f;
    CameraBoom->SetRelativeLocation(FVector(0,0,220));
    CameraBoom->SetRelativeRotation(FRotator(-14.f,0.f,0.f));
    ChaseCamera=CreateDefaultSubobject<UCameraComponent>(TEXT("NativeChaseCamera"));
    ChaseCamera->SetupAttachment(CameraBoom,USpringArmComponent::SocketName);
    ChaseCamera->bUsePawnControlRotation=false;
    Tags.Add(TEXT("OfflineQA_NotAuthoritative_NotChaos_NotMultiplayer"));
}

FIntPoint ADyrakSofiaDrivePawn::CellFor(const FVector2D& PositionCm)
{
    return FIntPoint(FMath::FloorToInt(PositionCm.X/CellCm),
                     FMath::FloorToInt(PositionCm.Y/CellCm));
}

FString ADyrakSofiaDrivePawn::FilenameFor(const FIntPoint& Cell)
{
    const FString X=Cell.X<0?FString::Printf(TEXT("n%d"),-Cell.X):
                            FString::Printf(TEXT("p%d"),Cell.X);
    const FString Y=Cell.Y<0?FString::Printf(TEXT("n%d"),-Cell.Y):
                            FString::Printf(TEXT("p%d"),Cell.Y);
    return FString::Printf(TEXT("tile_%s_%s.json"),*X,*Y);
}

bool ADyrakSofiaDrivePawn::ReadPinnedSourceCell(const FIntPoint& Cell,FTile& Out) const
{
    // Bounded, locally exported, source-matched. No runtime network access.
    if(FMath::Abs(Cell.X)>32||FMath::Abs(Cell.Y)>32)return false;
    const FString Path=FPaths::Combine(FPaths::ProjectContentDir(),
                        TEXT("OSM"),TEXT("Sofia"),TEXT("Tiles"),FilenameFor(Cell));
    FString Body;
    if(!FFileHelper::LoadFileToString(Body,*Path)||Body.Len()>4000000)return false;
    TSharedPtr<FJsonObject> Root;
    if(!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Body),Root)
       ||!Root.IsValid())return false;
    FString City, CellString, Schema, Purpose;
    bool bReal=false;
    if(!Root->TryGetStringField(TEXT("city"),City)||City!=TEXT("Sofia")||
       !Root->TryGetBoolField(TEXT("realOsm"),bReal)||!bReal||
       !Root->TryGetStringField(TEXT("cell"),CellString)||
       CellString!=FString::Printf(TEXT("%d:%d"),Cell.X,Cell.Y)||
       !Root->TryGetStringField(TEXT("schema"),Schema)||
       Schema!=TEXT("dyrak-unreal-osm-city-tile-v1")||
       !Root->TryGetStringField(TEXT("purpose"),Purpose)||
       Purpose!=TEXT("OFFLINE_VISUAL_ONLY_NOT_AUTHORITATIVE"))
        return false;
    const TSharedPtr<FJsonObject>* Prov=nullptr;
    if(!Root->TryGetObjectField(TEXT("provenance"),Prov)||!Prov||
       !Prov->IsValid()||
       (*Prov)->GetStringField(TEXT("roadSourceSha256"))!=SourceOsmSha||
       (*Prov)->GetStringField(TEXT("auditedGraphSha256"))!=SourceGraphSha||
       (*Prov)->GetStringField(TEXT("license"))!=TEXT("ODbL-1.0"))
        return false;

    const TSharedPtr<FJsonObject>* Terrain=nullptr;
    double ND=0;
    const TArray<TSharedPtr<FJsonValue>>* Heights=nullptr;
    if(!Root->TryGetObjectField(TEXT("terrain"),Terrain)||!Terrain||
       !Terrain->IsValid()||
       !(*Terrain)->TryGetNumberField(TEXT("n"),ND)||
       ND<2||ND>128||ND!=FMath::FloorToDouble(ND)||
       !(*Terrain)->TryGetArrayField(TEXT("values"),Heights)||!Heights||
       Heights->Num()!=int32(ND)*int32(ND))return false;
    Out.Cell=Cell;Out.GridN=int32(ND);
    Out.DSM.Reserve(Heights->Num());
    for(const TSharedPtr<FJsonValue>& Val:*Heights)
    {
        if(!Val.IsValid()||Val->Type!=EJson::Number||
           !FMath::IsFinite(Val->AsNumber()))return false;
        Out.DSM.Add(Val->AsNumber());
    }

    const TArray<TSharedPtr<FJsonValue>>* Edges=nullptr;
    if(!Root->TryGetArrayField(TEXT("edges"),Edges)||!Edges||
       Edges->Num()>MaxRoadsPerCell)return false;
    const double X0=double(Cell.X)*512.0,Y0=double(Cell.Y)*512.0;
    for(const TSharedPtr<FJsonValue>& E:*Edges)
    {
        if(!E.IsValid()||E->Type!=EJson::Array)continue;
        const auto& V=E->AsArray();
        if(V.Num()<8)continue;
        double X,Y,BX,BY,Width,Layer,Flag;
        if(!NumAt(V,0,X)||!NumAt(V,1,Y)||!NumAt(V,2,BX)||
           !NumAt(V,3,BY)||!NumAt(V,4,Width)||!NumAt(V,5,Layer)||
           !NumAt(V,6,Flag))continue;
        // Never invent bridges/tunnels/decks, and reject invalid road widths.
        if(Layer!=0||Flag!=0||Width<2.5||Width>45||
           X<X0-0.01||X>X0+512.01||BX<X0-0.01||BX>X0+512.01||
           Y<Y0-0.01||Y>Y0+512.01||BY<Y0-0.01||BY>Y0+512.01)
            continue;
        const FVector2D A(X*CmPerM,Y*CmPerM);
        const FVector2D B(BX*CmPerM,BY*CmPerM);
        if((B-A).SizeSquared()<2500.0)continue;
        FRoad Road;Road.A=A;Road.B=B;Road.HalfWidthCm=float(Width*CmPerM*0.5);
        Out.Roads.Add(Road);
    }

    const TSharedPtr<FJsonObject>* Streets=nullptr;
    const TArray<TSharedPtr<FJsonValue>>* Buildings=nullptr;
    if(Root->TryGetObjectField(TEXT("streetscape"),Streets)&&Streets&&
       Streets->IsValid()&&(*Streets)->TryGetArrayField(TEXT("buildings"),Buildings)&&
       Buildings&&Buildings->Num()<=MaxBuildingsPerCell)
    {
        for(const auto& Item:*Buildings)
        {
            if(!Item.IsValid()||Item->Type!=EJson::Object)continue;
            const auto B=Item->AsObject();
            const TArray<TSharedPtr<FJsonValue>>* Shape=nullptr;
            FString OsmId,HeightSource,Kind;
            double Height=0;
            if(!B->TryGetStringField(TEXT("id"),OsmId)||
               !B->TryGetStringField(TEXT("heightSource"),HeightSource)||
               !B->TryGetStringField(TEXT("kind"),Kind)||
               !B->TryGetNumberField(TEXT("height"),Height)||
               !B->TryGetArrayField(TEXT("outline"),Shape)||!Shape||
               Shape->Num()<3||Shape->Num()>128)continue;
            // Each OSM footprint has its own source ID and evidence class.
            FVector2D Center=FVector2D::ZeroVector;
            bool bValid=true;
            for(const auto& Point:*Shape)
            {
                double PX,PY;
                if(!ParseFootprintPoint(Point,PX,PY)){bValid=false;break;}
                Center+=FVector2D(PX*CmPerM,PY*CmPerM);
            }
            if(!bValid)continue;
            FVisualBuilding Record;
            Record.Center=Center/double(Shape->Num());
            Record.OsmId=OsmId;Record.Kind=Kind;Record.HeightSource=HeightSource;
            Record.HeightMeters=Height;
            const TSharedPtr<FJsonObject>* Appearance=nullptr;
            const TSharedPtr<FJsonObject>* Roof=nullptr;
            if(B->TryGetObjectField(TEXT("appearance"),Appearance)&&Appearance&&
               Appearance->IsValid())
                (*Appearance)->TryGetStringField(TEXT("material"),Record.FacadeMaterial);
            if(B->TryGetObjectField(TEXT("roof"),Roof)&&Roof&&Roof->IsValid())
                (*Roof)->TryGetStringField(TEXT("shape"),Record.RoofShape);
            Out.Buildings.Add(MoveTemp(Record));
        }
    }
    return Out.GridN>=2 && Out.Roads.Num()>0;
}

bool ADyrakSofiaDrivePawn::CacheNearby(const FVector2D& P)
{
    const FIntPoint Center=CellFor(P);
    if(Center==CacheCenter)return !Nearby.IsEmpty();
    TMap<FIntPoint,FTile> Next;
    for(int32 X=-1;X<=1;++X)
    for(int32 Y=-1;Y<=1;++Y)
    {
        const FIntPoint Cell(Center.X+X,Center.Y+Y);
        if(const FTile* Existing=Nearby.Find(Cell))
        {
            Next.Add(Cell,*Existing);continue;
        }
        FTile Loaded;
        if(ReadPinnedSourceCell(Cell,Loaded))
            Next.Add(Cell,MoveTemp(Loaded));
    }
    if(!Next.Contains(Center))return false; // no driving in unverified cells
    Nearby=MoveTemp(Next);
    CacheCenter=Center;
    return true;
}

bool ADyrakSofiaDrivePawn::SampleDSM(const FVector2D& P,double& OutZCm) const
{
    const FTile* Tile=Nearby.Find(CellFor(P));
    if(!Tile||Tile->GridN<2)return false;
    const int32 N=Tile->GridN;
    const double X0=double(Tile->Cell.X)*CellCm;
    const double Y0=double(Tile->Cell.Y)*CellCm;
    const double U=FMath::Clamp((P.X-X0)/(CellCm/double(N-1)),0.0,double(N-1));
    const double V=FMath::Clamp((P.Y-Y0)/(CellCm/double(N-1)),0.0,double(N-1));
    const int32 I=FMath::Min(N-2,FMath::FloorToInt(U));
    const int32 J=FMath::Min(N-2,FMath::FloorToInt(V));
    const double A=U-I,B=V-J;
    auto At=[&](int32 X,int32 Y){return Tile->DSM[Y*N+X];};
    const double H=At(I,J)*(1-A)*(1-B)+At(I+1,J)*A*(1-B)+
                    At(I,J+1)*(1-A)*B+At(I+1,J+1)*A*B;
    if(!FMath::IsFinite(H))return false;
    OutZCm=H*CmPerM;
    return true;
}

ADyrakSofiaDrivePawn::FRoadResult
ADyrakSofiaDrivePawn::ClosestVerifiedRoad(const FVector2D& P) const
{
    FRoadResult R;
    double Best=DBL_MAX;
    for(const auto& Cell:Nearby)
    for(const FRoad& Road:Cell.Value.Roads)
    {
        const FVector2D AB=Road.B-Road.A;
        const double L2=AB.SizeSquared();
        if(L2<1.0)continue;
        const double T=FMath::Clamp(FVector2D::DotProduct(P-Road.A,AB)/L2,0.0,1.0);
        const FVector2D Q=Road.A+AB*T;
        const double D=(P-Q).SizeSquared();
        if(D<Best)
        {
            Best=D;R.bFound=true;R.Nearest=Q;
            R.DistanceCm=FMath::Sqrt(D);R.HalfWidthCm=Road.HalfWidthCm;
        }
    }
    return R;
}

bool ADyrakSofiaDrivePawn::InitializeAtVerifiedSofiaRoad()
{
    if(bReady)return true;
    const FVector2D Desired(-76800.0,-76800.0); // central source cell -1:-1
    if(!CacheNearby(Desired))return false;
    const FTile* Tile=Nearby.Find(FIntPoint(-1,-1));
    if(!Tile)return false;
    const FRoad* Best=nullptr;
    double BestScore=DBL_MAX;
    for(const FRoad& Road:Tile->Roads)
    {
        const FVector2D Mid=(Road.A+Road.B)*0.5;
        if(Road.HalfWidthCm<260||(Road.B-Road.A).Size()<700.0)continue;
        const double Score=(Mid-Desired).SizeSquared();
        if(Score<BestScore){Best=&Road;BestScore=Score;}
    }
    if(!Best)return false;
    const FVector2D Mid=(Best->A+Best->B)*0.5;
    if(!CacheNearby(Mid))return false;
    double Z;
    if(!SampleDSM(Mid,Z))return false;
    const FRoadResult R=ClosestVerifiedRoad(Mid);
    if(!R.bFound||R.DistanceCm>R.HalfWidthCm)return false;
    SetActorLocation(FVector(Mid.X,Mid.Y,Z+82.0));
    const FVector2D Dir=(Best->B-Best->A).GetSafeNormal();
    SetActorRotation(FRotator(0,FMath::RadiansToDegrees(FMath::Atan2(Dir.Y,Dir.X)),0));
    RoadDistanceCm=R.DistanceCm;
    SpeedMps=0.f;bReady=true;
    UE_LOG(LogTemp,Display,TEXT("Dyrak Stage11 SOFIA NATIVE DRIVE QA READY: source cell=-1:-1 road_dist_cm=%.1f heading=%.2f physical_deck_surveyed=0 multiplayer=off collision=off"),
        RoadDistanceCm,GetActorRotation().Yaw);
    return true;
}

bool ADyrakSofiaDrivePawn::AttachPinnedCarConcept()
{
    if(!bReady||CarVisual||!GetWorld())return false;
    ADyrakCarConceptAssemblyActor* Car=GetWorld()->SpawnActor<ADyrakCarConceptAssemblyActor>();
    if(!Car||!Car->BuildFromPinnedHierarchy())
    {
        if(Car)Car->Destroy();
        UE_LOG(LogTemp,Error,TEXT("Dyrak Stage11 cannot attach pinned 97-part CarConcept: missing visual or source integrity"));
        return false;
    }
    Car->AttachToActor(this,FAttachmentTransformRules::SnapToTargetNotIncludingScale);
    Car->SetActorRelativeLocation(FVector(0,0,-80.0));
    CarVisual=Car;
    UE_LOG(LogTemp,Display,TEXT("Dyrak Stage11 SOFIA REAL CAR VISUAL: pinned 97 meshes attached to keyboard-drive Pawn"));
    return true;
}

void ADyrakSofiaDrivePawn::BeginPlay()
{
    Super::BeginPlay();
}

void ADyrakSofiaDrivePawn::SetupPlayerInputComponent(UInputComponent* Input)
{
    Super::SetupPlayerInputComponent(Input);
    check(Input);
    Input->BindAxis(TEXT("DyrakSofiaQAThrottle"),this,
        &ADyrakSofiaDrivePawn::SetThrottle);
    Input->BindAxis(TEXT("DyrakSofiaQASteer"),this,
        &ADyrakSofiaDrivePawn::SetSteering);
    Input->BindAction(TEXT("DyrakSofiaQABrake"),IE_Pressed,this,
        &ADyrakSofiaDrivePawn::BrakePressed);
    Input->BindAction(TEXT("DyrakSofiaQABrake"),IE_Released,this,
        &ADyrakSofiaDrivePawn::BrakeReleased);
    Input->BindAction(TEXT("DyrakSofiaQAInspect"),IE_Pressed,this,
        &ADyrakSofiaDrivePawn::InspectNearestBuilding);
    UE_LOG(LogTemp,Display,TEXT("Dyrak Stage11 INPUT BOUND: W forward S reverse A left D right Space brake E source-building inspect"));
}

void ADyrakSofiaDrivePawn::SetThrottle(float Value)
{
    ThrottleInput=FMath::Clamp(Value,-1.f,1.f);
}
void ADyrakSofiaDrivePawn::SetSteering(float Value)
{
    SteeringInput=FMath::Clamp(Value,-1.f,1.f);
}
void ADyrakSofiaDrivePawn::BrakePressed(){bBraking=true;}
void ADyrakSofiaDrivePawn::BrakeReleased(){bBraking=false;}

void ADyrakSofiaDrivePawn::SimulateOneStep(
    float Dt,float Throttle,float Steering,bool bBrake)
{
    if(!bReady||Dt<=0.f||Dt>1.f/30.f)return;
    const float T=FMath::Clamp(Throttle,-1.f,1.f);
    if(bBrake || (T*SpeedMps<-.1f))
        SpeedMps=FMath::FInterpConstantTo(SpeedMps,0.f,Dt,BrakeMps2);
    else if(FMath::Abs(T)>0.001f)
        SpeedMps+=T*(T>=0.f?AccelMps2:ReverseAccelMps2)*Dt;
    const float Drag=0.11f+0.009f*SpeedMps*SpeedMps;
    SpeedMps=FMath::FInterpConstantTo(SpeedMps,0.f,Dt,Drag);
    SpeedMps=FMath::Clamp(SpeedMps,-MaxReverseMps,MaxForwardMps);
    if(FMath::Abs(SpeedMps)<0.001f)SpeedMps=0.f;

    const float TurnAngle=FMath::DegreesToRadians(
        FMath::Lerp(29.f,11.f,FMath::Clamp(FMath::Abs(SpeedMps)/MaxForwardMps,0.f,1.f)));
    const float Rate=SpeedMps/WheelbaseM*FMath::Tan(TurnAngle)*
                     FMath::Clamp(Steering,-1.f,1.f);
    const float Yaw=GetActorRotation().Yaw+FMath::RadiansToDegrees(Rate*Dt);
    const FVector Forward=FRotator(0,Yaw,0).Vector();
    const FVector Current=GetActorLocation();
    const FVector2D Proposed(Current.X+Forward.X*SpeedMps*Dt*CmPerM,
                             Current.Y+Forward.Y*SpeedMps*Dt*CmPerM);
    if(!CacheNearby(Proposed))
    {
        SpeedMps=0.f;++RoadRejections;return;
    }
    const FRoadResult Road=ClosestVerifiedRoad(Proposed);
    if(!Road.bFound || Road.DistanceCm>Road.HalfWidthCm+RoadMarginCm)
    {
        SpeedMps=0.f;++RoadRejections;return;
    }
    double GroundZ=0;
    if(!SampleDSM(Proposed,GroundZ))
    {
        SpeedMps=0.f;++RoadRejections;return;
    }
    RoadDistanceCm=Road.DistanceCm;
    SetActorLocation(FVector(Proposed.X,Proposed.Y,GroundZ+82.0));
    SetActorRotation(FRotator(0,Yaw,0));
}

void ADyrakSofiaDrivePawn::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    if(!bReady)return;
    // Fixed-step bounded QA integration: hitch frames cannot teleport the car.
    float Remaining=FMath::Clamp(DeltaSeconds,0.f,1.f/30.f);
    for(int32 I=0;I<5&&Remaining>0.00001f;++I)
    {
        const float Step=FMath::Min(Remaining,1.f/120.f);
        SimulateOneStep(Step,ThrottleInput,SteeringInput,bBraking);
        Remaining-=Step;
    }
    TelemetryAccumulator+=DeltaSeconds;
    if(TelemetryAccumulator>=2.f)
    {
        TelemetryAccumulator=0.f;
        const FIntPoint Tile=CellFor(FVector2D(GetActorLocation().X,GetActorLocation().Y));
        UE_LOG(LogTemp,Display,
            TEXT("Dyrak Stage11 DRIVE TELEMETRY: speed_kmh=%.2f tile=%d:%d deviation_cm=%.1f rejected=%d network=off"),
            GetSpeedKmh(),Tile.X,Tile.Y,RoadDistanceCm,RoadRejections);
        if(GEngine)GEngine->AddOnScreenDebugMessage(42711,2.1f,FColor::Cyan,
            FString::Printf(TEXT("SOFIA OFFLINE QA  %.1f km/h  road %.1fm  W/S drive A/D steer Space brake E OSM info"),
              GetSpeedKmh(),RoadDistanceCm/100.f));
    }
}

void ADyrakSofiaDrivePawn::InspectNearestBuilding()
{
    if(!bReady)return;
    const FVector P=GetActorLocation();
    const FVector2D Pos(P.X,P.Y);
    const FVisualBuilding* Best=nullptr;
    double Score=FMath::Square(15000.0);
    for(const auto& Tile:Nearby)
    for(const FVisualBuilding& Building:Tile.Value.Buildings)
    {
        const double Dist=(Building.Center-Pos).SizeSquared();
        if(Dist<Score){Best=&Building;Score=Dist;}
    }
    if(!Best)
    {
        UE_LOG(LogTemp,Display,TEXT("Dyrak Sofia Inspector: no original OSM building within 150m"));
        return;
    }
    const FString Info=FString::Printf(
        TEXT("OSM building way=%s kind=%s h=%.1fm source=%s material=%s roof=%s [NOT SURVEY VERIFIED]"),
        *Best->OsmId,*Best->Kind,Best->HeightMeters,*Best->HeightSource,
        Best->FacadeMaterial.IsEmpty()?TEXT("untagged"):*Best->FacadeMaterial,
        Best->RoofShape.IsEmpty()?TEXT("untagged"):*Best->RoofShape);
    UE_LOG(LogTemp,Display,TEXT("Dyrak Stage11 SOURCE BUILDING INSPECTOR: %s"),*Info);
    if(GEngine)GEngine->AddOnScreenDebugMessage(-1,7.f,FColor::Yellow,Info);
}

bool ADyrakSofiaDrivePawn::RunDeterministicOfflineInputQA()
{
    if(!bReady)return false;
    const FVector InitialP=GetActorLocation();
    const FRotator InitialR=GetActorRotation();
    const float OldSpeed=SpeedMps,OldThrottle=ThrottleInput,OldSteer=SteeringInput;
    const bool OldBrake=bBraking;
    const int32 OldRejections=RoadRejections;
    const FRoadResult InitialRoad=ClosestVerifiedRoad(
        FVector2D(InitialP.X,InitialP.Y));
    if(!InitialRoad.bFound||InitialRoad.DistanceCm>InitialRoad.HalfWidthCm)
        return false;

    // W: move forward; Space: brake; S: reverse; A/D: headings.
    for(int32 I=0;I<25;++I)SimulateOneStep(1.f/120.f,1.f,0.f,false);
    const bool bW=SpeedMps>0.25f;
    for(int32 I=0;I<25;++I)SimulateOneStep(1.f/120.f,0.f,0.f,true);
    const bool bSpace=FMath::Abs(SpeedMps)<0.02f;
    for(int32 I=0;I<35;++I)SimulateOneStep(1.f/120.f,-1.f,0.f,false);
    const bool bS=SpeedMps < -0.25f;
    const float BeforeYaw=GetActorRotation().Yaw;
    for(int32 I=0;I<12;++I)SimulateOneStep(1.f/120.f,-1.f,1.f,false);
    const bool bA=GetActorRotation().Yaw!=BeforeYaw;
    for(int32 I=0;I<12;++I)SimulateOneStep(1.f/120.f,-1.f,-1.f,false);
    const bool bD=GetActorRotation().Yaw!=BeforeYaw;
    const bool bSafe=RoadRejections==OldRejections;

    SetActorLocation(InitialP);
    SetActorRotation(InitialR);
    SpeedMps=OldSpeed;ThrottleInput=OldThrottle;
    SteeringInput=OldSteer;bBraking=OldBrake;
    RoadRejections=OldRejections;
    const bool bPass=bW&&bS&&bSpace&&bA&&bD&&bSafe;
    UE_LOG(LogTemp,Display,
        TEXT("DYRAK_SOFIA_NATIVE_DRIVE_QA_%s W=%d S=%d A=%d D=%d Space=%d source_road_bounds=%d offline=1"),
        bPass?TEXT("PASS"):TEXT("FAIL"),bW,bS,bA,bD,bSpace,bSafe);
    return bPass;
}

void ADyrakSofiaDrivePawn::EndPlay(const EEndPlayReason::Type Reason)
{
    CarVisual=nullptr;
    Nearby.Empty();
    bReady=false;
    Super::EndPlay(Reason);
}
