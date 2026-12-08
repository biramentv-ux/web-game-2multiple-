#include "DyrakPreviewGameMode.h"

#include "DyrakVerifiedTileActor.h"
#include "Camera/CameraActor.h"
#include "Engine/DirectionalLight.h"
#include "Engine/SkyLight.h"
#include "Components/SkyLightComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Engine/StaticMeshActor.h"
#include "Components/StaticMeshComponent.h"
#include "Components/LightComponent.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"

void ADyrakPreviewGameMode::StartPlay()
{
    Super::StartPlay();
    UWorld* World = GetWorld();
    if (!World) return;

    ADyrakVerifiedTileActor* Tile = World->SpawnActor<ADyrakVerifiedTileActor>();
    if (!Tile || Tile->GetPreviewAnchor().IsNearlyZero())
    {
        UE_LOG(LogTemp, Warning, TEXT("Unreal OSM visual pilot has no verified tile: fail closed"));
        return;
    }

    const FVector Anchor = Tile->GetPreviewAnchor();

    // Static reference object, not a driveable or network-synchronized car.
    // Replace only after CarConcept GLB import and a separate visual QA gate.
    AStaticMeshActor* CarPlaceholder = World->SpawnActor<AStaticMeshActor>();
    if (CarPlaceholder)
    {
        UStaticMeshComponent* MeshComponent = CarPlaceholder->GetStaticMeshComponent();
        if (MeshComponent)
        {
            UStaticMesh* Cube = LoadObject<UStaticMesh>(
                nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"));
            if (Cube)
            {
                MeshComponent->SetMobility(EComponentMobility::Movable);
                MeshComponent->SetStaticMesh(Cube);
                MeshComponent->SetCollisionEnabled(ECollisionEnabled::NoCollision);
                CarPlaceholder->SetActorScale3D(FVector(4.5f, 2.0f, 1.1f));
                CarPlaceholder->SetActorLocation(Anchor + FVector(0, 0, 120));
            }
        }
        CarPlaceholder->Tags.Add(TEXT("VisualPlaceholderNotDriveable"));
    }

    // Fully dynamic daylight; the camera and tile never affect OSM or physics.
    World->SpawnActor<ASkyAtmosphere>();
    ADirectionalLight* Sun = World->SpawnActor<ADirectionalLight>();
    if (Sun)
    {
        if (UDirectionalLightComponent* SunComponent =
                Cast<UDirectionalLightComponent>(Sun->GetLightComponent()))
        {
            SunComponent->SetMobility(EComponentMobility::Movable);
            SunComponent->SetAtmosphereSunLight(true);
            SunComponent->SetIntensity(10.0f);
        }
        Sun->SetActorRotation(FRotator(-50.0f, 35.0f, 0));
    }

    ASkyLight* AmbientSky = World->SpawnActor<ASkyLight>();
    if (AmbientSky)
    {
        if (USkyLightComponent* SkyComponent = AmbientSky->GetLightComponent())
        {
            SkyComponent->SetMobility(EComponentMobility::Movable);
            SkyComponent->SetRealTimeCapture(true);
            SkyComponent->SetIntensity(0.65f);
        }
    }

    ACameraActor* Camera = World->SpawnActor<ACameraActor>();
    if (Camera)
    {
        const FVector CameraPosition = Anchor + FVector(20000, -23000, 11500);
        Camera->SetActorLocation(CameraPosition);
        Camera->SetActorRotation((Anchor - CameraPosition).Rotation());
        if (APlayerController* PC = World->GetFirstPlayerController())
        {
            PC->SetViewTarget(Camera);
        }
    }
    UE_LOG(LogTemp, Display, TEXT("Dyrak Unreal pilot: offline visual road tile loaded; no race controls or multiplayer"));
}
