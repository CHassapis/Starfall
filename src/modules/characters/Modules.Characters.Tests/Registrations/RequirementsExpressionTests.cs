using AwesomeAssertions;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Elements.Integration;

namespace Starlights.Modules.Characters.Tests.Registrations;

[TestClass]
public class RequirementsExpressionTests
{
    private static readonly Guid BackgroundAsi = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid Fighter = Guid.Parse("22222222-2222-2222-2222-222222222222");
    private static readonly Guid Wizard = Guid.Parse("33333333-3333-3333-3333-333333333333");

    private static bool Evaluate(string expression, int level = 1, params Guid[] registered) =>
        RequirementsExpression.Evaluate(expression, registered.Contains, level);

    [TestMethod]
    public void NegatedElementHoldsUntilTheCharacterHasIt()
    {
        var unlessBackgroundAsi = $"!{BackgroundAsi}";

        Evaluate(unlessBackgroundAsi).Should().BeTrue();
        Evaluate(unlessBackgroundAsi, 1, BackgroundAsi).Should().BeFalse();
    }

    [TestMethod]
    [DataRow(false, false, false)]
    [DataRow(true, false, true)]
    [DataRow(false, true, true)]
    public void OrAndGroups(bool fighter, bool wizard, bool expected)
    {
        var registered = new List<Guid>();
        if (fighter) registered.Add(Fighter);
        if (wizard) registered.Add(Wizard);

        Evaluate($"({Fighter}||{Wizard}),!{BackgroundAsi}", 1, [.. registered]).Should().Be(expected);
    }

    [TestMethod]
    [DataRow(4, false)]
    [DataRow(5, true)]
    [DataRow(9, true)]
    public void LevelTerms(int level, bool expected)
    {
        Evaluate("[level:5]", level).Should().Be(expected);
    }

    [TestMethod]
    [DataRow(0, false)]
    [DataRow(2, true)]
    public void TypeTermsHoldWhenTheCharacterHasSuchAnElement(int spells, bool expected)
    {
        // Spell Sniper: "the ability to cast at least one spell"
        int? Value(string name) => name == "type:spell" ? spells : null;

        RequirementsExpression.Evaluate($"[type:spell],!{Fighter}", _ => false, Value).Should().Be(expected);
    }

    [TestMethod]
    public void UnknownTermsDoNotHold()
    {
        Evaluate("ID_NOT_IMPORTED").Should().BeFalse();
        Evaluate("!ID_NOT_IMPORTED").Should().BeTrue();
        Evaluate("[innate speed:swim:1]").Should().BeFalse();
        Evaluate("!([str:15]||ID_NOT_IMPORTED)").Should().BeTrue();
    }

    [TestMethod]
    [DataRow(14, false)]
    [DataRow(13, false)]
    [DataRow(12, true)]
    public void HeavyArmorSlowsOnlyBelowItsStrength(int strength, bool slowed)
    {
        // Chain Mail: <stat name="innate speed" value="-10" requirements="!([str:13]||ID_…_IGNORE_STRENGTH_REQUIREMENT)" />
        var values = new Dictionary<string, int> { ["str"] = strength };
        RequirementsExpression.Evaluate("!([str:13]||ID_NOT_IMPORTED)", _ => false, n => values.TryGetValue(n, out var v) ? v : null).Should().Be(slowed);
    }

    [TestMethod]
    public void ValueTerms()
    {
        var values = new Dictionary<string, int> { ["level"] = 5, ["character"] = 5, ["level:warlock"] = 3, ["level:cleric"] = 0, ["innate speed:fly"] = 30, ["dex"] = 15 };
        bool Eval(string e) => RequirementsExpression.Evaluate(e, _ => false, n => values.TryGetValue(n, out var v) ? v : null);

        Eval("[character:5]").Should().BeTrue();
        Eval("[level:warlock:3]").Should().BeTrue();
        Eval("[level:warlock:4]").Should().BeFalse();
        Eval("[level:paladin:1]||[level:cleric:1]").Should().BeFalse();
        Eval("[innate speed:fly:1]").Should().BeTrue();
        Eval("[Dex:13],[level:5]").Should().BeTrue();
        Eval("[rune shaper:usage:2]").Should().BeFalse();
    }

    [TestMethod]
    [DataRow("11111111-1111-1111-1111-111111111111", RequirementTermKind.Element)]
    [DataRow("[level:5]", RequirementTermKind.Value)]
    [DataRow("[str:13]", RequirementTermKind.Value)]
    [DataRow("[innate speed:fly:1]", RequirementTermKind.Value)]
    [DataRow("[type:spell]", RequirementTermKind.Type)]
    [DataRow("[equipped:armor:none]", RequirementTermKind.Equipped)]
    [DataRow("ID_NOT_IMPORTED", RequirementTermKind.Missing)]
    [DataRow("[dm:Renown 25+, or the DM's word]", RequirementTermKind.Dm)]
    [DataRow("[odd thing]", RequirementTermKind.Unknown)]
    [DataRow("[type]", RequirementTermKind.Unknown)]
    public void TheImporterAndTheEvaluator_AgreeOnWhatCannotBeChecked(string term, RequirementTermKind kind)
    {
        // a character that has every element, every value and every piece of equipment meets every term that can be checked
        var met = RequirementsExpression.Evaluate(term, _ => true, _ => 99, _ => true);
        var uncheckable = kind is RequirementTermKind.Missing or RequirementTermKind.Dm or RequirementTermKind.Unknown;

        RequirementTerms.Classify(term).Should().Be(kind);
        met.Should().Be(!uncheckable);
        RequirementTerms.Unchecked($"!{term},[level:1],{term}").Should().Equal(uncheckable ? [term] : Array.Empty<string>());
    }

    // ---- what a character may take: met, not met, or for the DM ----

    private static RequirementJudgement Judge(string? expression, int level = 1, params Guid[] registered) =>
        RequirementsExpression.Judge(expression, registered.Contains, name => name is "level" or "character" ? level : null);

    [TestMethod]
    [DataRow(null)]
    [DataRow("")]
    [DataRow("[level:4]")]
    [DataRow("![level:9]")]
    [DataRow("!ID_NOT_IMPORTED")]
    [DataRow("[dm:Planescape Campaign]||[level:4]")] // the other way to qualify is met: nobody has to be asked
    public void WhatACharacterHas_IsMet(string? expression)
    {
        Judge(expression, level: 5).Should().Be(RequirementJudgement.IsMet);
    }

    [TestMethod]
    [DataRow("[level:8]")]
    [DataRow("ID_NOT_IMPORTED")] // an element that is not in the content: nobody has it, and no DM can say otherwise
    [DataRow("[dm:Planescape Campaign],[level:8]")] // the DM could not make up for the level
    [DataRow("[dm:Planescape Campaign],ID_NOT_IMPORTED")]
    public void WhatACharacterLacks_IsNotMet_WhateverTheDmSays(string expression)
    {
        var judgement = Judge(expression, level: 5);

        judgement.Should().Be(RequirementJudgement.NotMet);
        judgement.Unknown.Should().BeFalse();
    }

    [TestMethod]
    [DataRow("[dm:Planescape Campaign]", "Planescape Campaign")]
    [DataRow("[level:4],[dm:Renown 25+]", "Renown 25+")]
    [DataRow("![dm:Firearms are banned]", "Firearms are banned")]
    [DataRow("[odd thing]", "odd thing")]
    // only what the answer hangs on: the second way in needs level 8 as well
    [DataRow("[dm:Planescape Campaign]||([dm:Dragonlance Campaign],[level:8])", "Planescape Campaign")]
    // either would do, so both are named
    [DataRow("[dm:Planescape Campaign]||[dm:Dragonlance Campaign]", "Planescape Campaign|Dragonlance Campaign")]
    // both are needed
    [DataRow("[dm:Planescape Campaign],[dm:Renown 3+]", "Planescape Campaign|Renown 3+")]
    // one of two pairs: none decides it alone, so all are named
    [DataRow("([dm:Planescape Campaign],[dm:Renown 3+])||([dm:Dragonlance Campaign],[dm:Renown 10+])", "Planescape Campaign|Renown 3+|Dragonlance Campaign|Renown 10+")]
    public void WhatOnlyTheTableCanTell_IsNeitherMetNorFailed(string expression, string asks)
    {
        var judgement = Judge(expression, level: 5);

        judgement.Met.Should().BeFalse("nothing unknown counts as met");
        judgement.Unknown.Should().BeTrue();
        judgement.AskDm.Should().Equal(asks.Split('|'));
    }

    [TestMethod]
    public void WordsInBrackets_StayOneTerm()
    {
        var term = RequirementTerms.AskDm(" A suit [or two] of armor, or (either|both) ");

        term.Should().Be("[dm:A suit (or two) of armor, or (either|both)]");
        RequirementTerms.Tokenize($"({term},[level:1])").Should().Equal("(", term, ",", "[level:1]", ")");
        RequirementTerms.Words(term).Should().Be("A suit (or two) of armor, or (either|both)");
    }

    [TestMethod]
    public void AGrantThatHangsOnTheDm_IsKeptWhenAsked()
    {
        // what a character already has is not taken away for want of an answer (RegistrationProcessor)
        RequirementsExpression.Evaluate("[dm:Renown 3+],[level:1]", _ => false, _ => 5, uncheckable: _ => true).Should().BeTrue();
        RequirementsExpression.Evaluate("[dm:Renown 3+],[level:1]", _ => false, _ => 5).Should().BeFalse("a rule's condition never holds unanswered");
    }
}
