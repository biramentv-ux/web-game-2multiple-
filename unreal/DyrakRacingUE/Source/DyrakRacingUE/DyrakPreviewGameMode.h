#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "DyrakPreviewGameMode.generated.h"

/** Standalone offline Unreal visual pilot. No production networking or game state. */
UCLASS()
class DYRAKRACINGUE_API ADyrakPreviewGameMode : public AGameModeBase
{
    GENERATED_BODY()

public:
    virtual void StartPlay() override;
};
