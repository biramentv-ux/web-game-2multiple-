using UnrealBuildTool;

public class DyrakRacingUE : ModuleRules
{
    public DyrakRacingUE(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new string[] {
            "Core", "CoreUObject", "Engine", "InputCore", "Json",
            "ProceduralMeshComponent", "WebSockets", "Networking", "Sockets",
            "ChaosVehicles", "PhysicsCore"
        });
    }
}
