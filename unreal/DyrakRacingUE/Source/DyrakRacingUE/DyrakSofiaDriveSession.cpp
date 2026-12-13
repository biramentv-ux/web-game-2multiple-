#include "DyrakSofiaDriveSession.h"
#include "DyrakSofiaDrivePawn.h"

#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/InputSettings.h"
#include "GameFramework/PlayerInput.h"
#include "HAL/IConsoleManager.h"
#include "InputCoreTypes.h"
#include "TimerManager.h"
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"
#include "HAL/PlatformMisc.h"

namespace
{
const FName ThrottleName(TEXT("DyrakSofiaQAThrottle"));
const FName SteerName(TEXT("DyrakSofiaQASteer"));
const FName BrakeName(TEXT("DyrakSofiaQABrake"));
const FName InspectName(TEXT("DyrakSofiaQAInspect"));
}

ADyrakSofiaDriveSession::ADyrakSofiaDriveSession()
{
    PrimaryActorTick.bCanEverTick=false;
    bReplicates=false;
    SetReplicateMovement(false);
    SetActorEnableCollision(false);
    Tags.Add(TEXT("SofiaOfflineNativeDrivingQAOnly"));
}

bool ADyrakSofiaDriveSession::RegisterInputForStandalone()
{
    UInputSettings* Input=GetMutableDefault<UInputSettings>();
    if(!Input)return false;
    bool bAnyChanged=false;
    const auto EnsureAxis=[&](const FName Name,const FKey Key,const float Scale)
    {
        const FInputAxisKeyMapping Candidate(Name,Key,Scale);
        for(const auto& Present:Input->GetAxisMappings())
            if(Present.AxisName==Name && Present.Key==Key &&
               FMath::IsNearlyEqual(Present.Scale,Scale))return;
        Input->AddAxisMapping(Candidate,false);
        bAnyChanged=true;
    };
    const auto EnsureAction=[&](const FName Name,const FKey Key)
    {
        const FInputActionKeyMapping Candidate(Name,Key);
        for(const auto& Present:Input->GetActionMappings())
            if(Present.ActionName==Name && Present.Key==Key)return;
        Input->AddActionMapping(Candidate,false);
        bAnyChanged=true;
    };
    EnsureAxis(ThrottleName,EKeys::W,+1.f);
    EnsureAxis(ThrottleName,EKeys::S,-1.f);
    EnsureAxis(SteerName,EKeys::A,+1.f); // positive yaw is left
    EnsureAxis(SteerName,EKeys::D,-1.f);
    EnsureAction(BrakeName,EKeys::SpaceBar);
    EnsureAction(InspectName,EKeys::E);
    if(bAnyChanged)
    {
        // Runtime memory only. Do not write DefaultInput.ini or project config.
        Input->ForceRebuildKeymaps();
    }
    return true;
}

void ADyrakSofiaDriveSession::BeginPlay()
{
    Super::BeginPlay();
    if(GetNetMode()!=NM_Standalone)
    {
        UE_LOG(LogTemp,Error,
            TEXT("Dyrak Stage11 SOFIA drive refused: multiplayer/server world is forbidden"));
        return;
    }
    if(!GetWorld())return;
    // Resolve GameMode/editor camera ownership first; don't touch other maps.
    GetWorldTimerManager().SetTimer(SetupTimer,this,
        &ADyrakSofiaDriveSession::ActivateOfflineDriver,0.65f,false);
}

void ADyrakSofiaDriveSession::ActivateOfflineDriver()
{
    UWorld* World=GetWorld();
    if(!World||Driver||GetNetMode()!=NM_Standalone)return;
    const FString ActiveMap=World->GetMapName();
    if(!ActiveMap.Contains(TEXT("SofiaNativeDrive_VisualOnly")))
    {
        UE_LOG(LogTemp,Error,
            TEXT("Dyrak Stage11 DRIVE REJECTED outside dedicated isolated Sofia QA map"));
        return;
    }
    APlayerController* PC=World->GetFirstPlayerController();
    if(!PC || !PC->IsLocalController())
    {
        UE_LOG(LogTemp,Error,TEXT("Dyrak Stage11 DRIVE REJECTED: no local controller"));
        return;
    }
    if(!RegisterInputForStandalone())
    {
        UE_LOG(LogTemp,Error,TEXT("Dyrak Stage11 DRIVE REJECTED: no input settings"));
        return;
    }
    ADyrakSofiaDrivePawn* NewPawn=World->SpawnActor<ADyrakSofiaDrivePawn>();
    if(!NewPawn||!NewPawn->InitializeAtVerifiedSofiaRoad())
    {
        if(NewPawn)NewPawn->Destroy();
        UE_LOG(LogTemp,Error,TEXT("Dyrak Stage11 DRIVE REJECTED: missing source-pinned Sofia flat road or DSM"));
        return;
    }
    if(!NewPawn->AttachPinnedCarConcept())
    {
        NewPawn->Destroy();
        UE_LOG(LogTemp,Error,TEXT("Dyrak Stage11 DRIVE REJECTED: visual 97-part car not available"));
        return;
    }
    Driver=NewPawn;
    PC->Possess(Driver);
    if(PC->GetPawn()!=Driver)
    {
        UE_LOG(LogTemp,Error,TEXT("Dyrak Stage11 DRIVE REJECTED: controller possession did not succeed"));
        Driver->Destroy();
        Driver=nullptr;
        return;
    }
    PC->SetViewTarget(Driver);
    PC->bShowMouseCursor=false;
    FInputModeGameOnly Mode;
    PC->SetInputMode(Mode);
    if(PC->PlayerInput)PC->PlayerInput->ForceRebuildingKeyMaps(false);
    if(!IConsoleManager::Get().FindConsoleObject(TEXT("dyrak.sofia.driveqa")))
        ConsoleTestCommand=IConsoleManager::Get().RegisterConsoleCommand(
            TEXT("dyrak.sofia.driveqa"),
            TEXT("Run deterministic source-bounded offline Sofia W/S/A/D/Space native driving smoke tests"),
            FConsoleCommandDelegate::CreateUObject(this,
                &ADyrakSofiaDriveSession::RunQAConsole),
            ECVF_Default);
    UE_LOG(LogTemp,Display,
        TEXT("DYRAK_SOFIA_NATIVE_DRIVE_PLAYER_POSSESSED: car=97-pinned-meshes W=forward S=reverse A=left D=right Space=brake E=OSM-inspector net=standalone world=%s"),
        *ActiveMap);
    // Dedicated headless QA mode uses the exact same live Pawn as keyboard PIE.
    // Only the newly launched QA process exits; never stop existing Editors.
    if(FParse::Param(FCommandLine::Get(),TEXT("dyrak-sofia-native-qa")))
    {
        const bool bPass=Driver->RunDeterministicOfflineInputQA();
        Driver->InspectNearestBuilding(); // same E inspection path, source OSM id
        UE_LOG(LogTemp,Display,TEXT("DYRAK_SOFIA_NATIVE_DRIVE_HEADLESS_RESULT_%s"),
            bPass?TEXT("PASS"):TEXT("FAIL"));
        FGenericPlatformMisc::RequestExit(false);
    }
}

void ADyrakSofiaDriveSession::RunQAConsole()
{
    if(!Driver||!IsValid(Driver))
    {
        UE_LOG(LogTemp,Error,TEXT("DYRAK_SOFIA_NATIVE_DRIVE_QA_FAIL missing live pawn"));
        return;
    }
    Driver->RunDeterministicOfflineInputQA();
}

void ADyrakSofiaDriveSession::EndPlay(const EEndPlayReason::Type Reason)
{
    GetWorldTimerManager().ClearTimer(SetupTimer);
    if(ConsoleTestCommand)
    {
        IConsoleManager::Get().UnregisterConsoleObject(ConsoleTestCommand);
        ConsoleTestCommand=nullptr;
    }
    if(Driver&&IsValid(Driver))Driver->Destroy();
    Driver=nullptr;
    Super::EndPlay(Reason);
}
