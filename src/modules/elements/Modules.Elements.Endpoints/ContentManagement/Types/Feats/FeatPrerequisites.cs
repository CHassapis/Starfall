using Starlights.Modules.Elements.Domain.Components;
using Starlights.Modules.Elements.Integration;

namespace Starlights.Modules.Elements.Endpoints.ContentManagement.Types.Feats;

internal static class FeatPrerequisites
{
    /// <summary>
    /// Writes a feat's prerequisite: its words, and the requirements they stand for (<see cref="RequirementTerms.FromWords"/>),
    /// so the builder does not offer the feat to everybody. Requirements that say more than the words (an import's) stay.
    /// </summary>
    public static void Write(this PrerequisitesComponent component, string words)
    {
        var fromWords = component.Requirements.Length == 0 || component.Requirements == RequirementTerms.FromWords(component.Prerequisites);
        component.UpdatePrerequisites(words);
        if (fromWords)
        {
            component.UpdateRequirements(RequirementTerms.FromWords(words) ?? string.Empty);
        }
    }
}
