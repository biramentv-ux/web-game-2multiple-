#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "DyrakSofiaDriveSession.generated.h"

class ADyrakSofiaDrivePawn;
class IConsoleObject;

/**
 * Place ONLY in /Game/QA/SofiaNativeDrive_VisualOnly.
 * Spawns and possesses the offline QA pawn without modifying global GameMode,
 * saved project input settings, source OSM or replicated multiplayer state.
 */
UCLASS()
class DYRAKRACINGUE_API ADyrakSofiaDriveSession final : public AActor
{
    GENERATED_BODY()

public:
    ADyrakSofiaDriveSession();
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;

private:
    FTimerHandle SetupTimer;
    UPROPERTY()
    TObjectPtr<ADyrakSofiaDrivePawn> Driver;
    IConsoleObject* ConsoleTestCommand=nullptr;
    void ActivateOfflineDriver();
    void RunQAConsole();
    bool RegisterInputForStandalone();
};
