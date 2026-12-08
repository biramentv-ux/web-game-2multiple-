using UnrealBuildTool;
using System.Collections.Generic;

public class DyrakRacingUETarget : TargetRules
{
    public DyrakRacingUETarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("DyrakRacingUE");
    }
}
