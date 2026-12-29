using System.IO;
using UnrealBuildTool;

public class VeyraGame : ModuleRules
{
    public VeyraGame(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.NoPCHs;
        bUseUnity = false;
        FPSemantics = FPSemanticsMode.Precise;
        PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine" });
        PrivateDependencyModuleNames.AddRange(new[] { "Projects", "RenderCore", "RHI" });
        foreach (string Asset in new[] { "art.bin", "profile.json" })
            RuntimeDependencies.Add(Path.Combine(PluginDirectory, "Content", Asset), StagedFileType.UFS);
    }
}
