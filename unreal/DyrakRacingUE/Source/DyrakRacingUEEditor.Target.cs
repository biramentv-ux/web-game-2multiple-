using UnrealBuildTool;
using System.Collections.Generic;

public class DyrakRacingUEEditorTarget : TargetRules
{
    public DyrakRacingUEEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.V8;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("DyrakRacingUE");
    }
}
