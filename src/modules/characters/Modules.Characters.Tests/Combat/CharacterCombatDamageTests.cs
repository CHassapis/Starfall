using System.Text.Json;
using AwesomeAssertions;
using Starlights.Modules.Characters.Domain.Characters;

namespace Starlights.Modules.Characters.Tests.Combat;

/// <summary>
/// Damage to a character on the server (the DM's damage) follows the web app's rule exactly: the cases in
/// lib/rules/fixtures/damage-cases.json are checked here and by the web app's damage-cases.test.ts.
/// </summary>
[TestClass]
public class CharacterCombatDamageTests
{
    private const string Fixture = "src/frontend/apps/builder-app/src/lib/rules/fixtures/damage-cases.json";

    private static string FixturePath()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var path = Path.Combine(dir.FullName, Fixture);
            if (File.Exists(path))
            {
                return path;
            }
        }
        throw new FileNotFoundException($"{Fixture} not found above {AppContext.BaseDirectory}");
    }

    public static IEnumerable<object[]> Cases()
    {
        using var document = JsonDocument.Parse(File.ReadAllText(FixturePath()));
        foreach (var c in document.RootElement.GetProperty("cases").EnumerateArray())
        {
            yield return [c.GetProperty("name").GetString()!, c.GetRawText()];
        }
    }

    [TestMethod]
    [DynamicData(nameof(Cases))]
    public void DamageCase_MatchesTheWebApp(string name, string json)
    {
        using var document = JsonDocument.Parse(json);
        var c = document.RootElement;
        var s = c.GetProperty("state");
        int Int(JsonElement e, string key) => e.TryGetProperty(key, out var v) ? v.GetInt32() : 0;
        List<string> List(JsonElement e, string key) => e.TryGetProperty(key, out var v) ? [.. v.EnumerateArray().Select(x => x.GetString()!)] : [];
        var state = new CharacterCombat
        {
            Damage = Int(s, "damage"),
            TemporaryHitPoints = Int(s, "temp"),
            DeathSaveSuccesses = Int(s, "successes"),
            DeathSaveFailures = Int(s, "failures"),
            Concentration = s.TryGetProperty("concentration", out var conc) ? conc.GetString() : null,
            Effects = List(s, "effects"),
            Conditions = List(s, "conditions"),
        };
        var critical = c.TryGetProperty("critical", out var crit) && crit.GetBoolean();

        var (after, outcome) = state.Damaged(c.GetProperty("amount").GetInt32(), c.GetProperty("max").GetInt32(), critical);

        var e = c.GetProperty("expect");
        foreach (var check in e.EnumerateObject())
        {
            var because = $"{name}: {check.Name}";
            switch (check.Name)
            {
                case "damage": after.Damage.Should().Be(check.Value.GetInt32(), because); break;
                case "temp": after.TemporaryHitPoints.Should().Be(check.Value.GetInt32(), because); break;
                case "successes": after.DeathSaveSuccesses.Should().Be(check.Value.GetInt32(), because); break;
                case "failures": after.DeathSaveFailures.Should().Be(check.Value.GetInt32(), because); break;
                case "concentration": after.Concentration.Should().Be(check.Value.ValueKind == JsonValueKind.Null ? null : check.Value.GetString(), because); break;
                case "effects": after.Effects.Should().Equal(List(e, "effects"), because); break;
                case "conditions": after.Conditions.Should().Equal(List(e, "conditions"), because); break;
                case "absorbed": outcome.Absorbed.Should().Be(check.Value.GetInt32(), because); break;
                case "dropped": outcome.Dropped.Should().Be(check.Value.GetBoolean(), because); break;
                case "died": outcome.Died.Should().Be(check.Value.GetBoolean(), because); break;
                case "addedFailures": outcome.Failures.Should().Be(check.Value.GetInt32(), because); break;
                case "concentrationEnded": outcome.ConcentrationEnded.Should().Be(check.Value.ValueKind == JsonValueKind.Null ? null : check.Value.GetString(), because); break;
                case "concentrationDc": outcome.ConcentrationDc.Should().Be(check.Value.ValueKind == JsonValueKind.Null ? null : check.Value.GetInt32(), because); break;
                default: Assert.Fail($"{name}: unknown expectation {check.Name}"); break;
            }
        }
    }

    [TestMethod]
    public void Healing_AtZero_WakesTheCharacter_WhenTheMaximumIsKnown()
    {
        var down = new CharacterCombat { Damage = 20, DeathSaveFailures = 2, Conditions = ["Unconscious", "Prone"] };
        var healed = down.Healed(5, 20);
        healed.Damage.Should().Be(15);
        healed.DeathSaveFailures.Should().Be(0);
        healed.Conditions.Should().Equal("Prone");
        down.Healed(5).Conditions.Should().Contain("Unconscious", "without the maximum it can't tell the character was at 0");
        new CharacterCombat { Damage = 5, Conditions = ["Unconscious"] }.Healed(5, 20).Conditions.Should().Equal(["Unconscious"], "asleep, not down");
    }
}
