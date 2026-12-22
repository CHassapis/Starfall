using FastEndpoints;
using Microsoft.AspNetCore.Http;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain.Abilities;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Classes;
using Starlights.Modules.Characters.Services.Magic;
using Starlights.Modules.Characters.Services.Statistics;
using Starlights.Modules.Elements.Integration;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Endpoints.Characters.Magic;

/// <summary>
/// How a character casts spells, worked out from its build: per spellcasting its ability, attack and save DC, slots,
/// spells (and which are always prepared) and what it may prepare. The Magic tab and the sheet read this.
/// </summary>
public sealed class GetSpellcastingEndpoint : EndpointWithoutRequest<SpellcastingFactsModel>
{
    private readonly IPersistence _persistence;
    private readonly ISpellIndex _spells;
    private readonly StatisticsCalculator _statistics;
    private readonly IElementsModuleQueries _elements;

    public GetSpellcastingEndpoint(IPersistence persistence, ISpellIndex spells, StatisticsCalculator statistics, IElementsModuleQueries elements)
    {
        _persistence = persistence;
        _spells = spells;
        _statistics = statistics;
        _elements = elements;
    }

    public override void Configure()
    {
        Get("{characterId:guid}/spellcasting");
        Group<CharactersGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var character = await _persistence.GetRepository<ICharactersRepository>().GetCharacterAsync(new CharacterId(Route<Guid>("characterId")));
        if (character is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }

        var registrations = await _persistence.GetRepository<IRegistrationRepository>().GetRegistrationsAsync(character.Id);
        var statistics = _statistics.Calculate(character, [.. registrations]).Statistics;
        var input = await MagicCharacterFactory.WithClassSourcesAsync(MagicCharacterFactory.Create(character, registrations, statistics), _elements);

        var magic = await _spells.GetElementMagicAsync(input.Registrations.Select(r => r.ElementId).Distinct().ToList(), ct);
        await Send.OkAsync(SpellcastingFacts.Build(input, magic, await _spells.GetAsync(ct)), ct);
    }
}

/// <summary>The character's prepared spells and spent slots.</summary>
public sealed class GetCharacterMagicEndpoint : EndpointWithoutRequest<CharacterMagic>
{
    private readonly IPersistence _persistence;

    public GetCharacterMagicEndpoint(IPersistence persistence)
    {
        _persistence = persistence;
    }

    public override void Configure()
    {
        Get("{characterId:guid}/magic");
        Group<CharactersGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var character = await _persistence.GetRepository<ICharactersRepository>().GetCharacterAsync(new CharacterId(Route<Guid>("characterId")));
        if (character is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }

        await Send.OkAsync(character.Magic, ct);
    }
}

/// <summary>Replaces the prepared spells and spent slots (the rules do not depend on them, so nothing is reprocessed).</summary>
public sealed class UpdateCharacterMagicEndpoint : Endpoint<CharacterMagic>
{
    private readonly IPersistence _persistence;

    public UpdateCharacterMagicEndpoint(IPersistence persistence)
    {
        _persistence = persistence;
    }

    public override void Configure()
    {
        Put("{characterId:guid}/magic");
        Group<CharactersGroup>();
        AllowAnonymous();
        // it answers with the saved state (for the API description)
        Description(b => b.ClearDefaultProduces().Produces<CharacterMagic>(StatusCodes.Status200OK, "application/json"));
    }

    public override async Task HandleAsync(CharacterMagic req, CancellationToken ct)
    {
        if (req.Validate() is { } problem)
        {
            AddError(problem);
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }

        var character = await _persistence.GetRepository<ICharactersRepository>().GetCharacterAsync(new CharacterId(Route<Guid>("characterId")));
        if (character is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }

        character.UpdateMagic(req with { Version = 1 });
        await _persistence.SaveChangesAsync();
        await Send.OkAsync(character.Magic, ct);
    }
}

public sealed record DefensesResponse(List<string> Resistances, List<string> Immunities, List<string> Vulnerabilities);

/// <summary>
/// The character's damage resistances, immunities and vulnerabilities: Aurora grants them as conditions built into
/// the app (ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_FIRE). Starlights has them as elements ("Damage Resistance (Fire)"),
/// so the rules engine registers the ones whose requirements hold; unconditional grants are also read from the XML
/// of the elements the character has, for content imported before those elements existed.
/// </summary>
public sealed class GetDefensesEndpoint : EndpointWithoutRequest<DefensesResponse>
{
    private readonly IPersistence _persistence;
    private readonly ISpellIndex _spells;

    public GetDefensesEndpoint(IPersistence persistence, ISpellIndex spells)
    {
        _persistence = persistence;
        _spells = spells;
    }

    public override void Configure()
    {
        Get("{characterId:guid}/defenses");
        Group<CharactersGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var character = await _persistence.GetRepository<ICharactersRepository>().GetCharacterAsync(new CharacterId(Route<Guid>("characterId")));
        if (character is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }

        var result = await CharacterDefenses.ReadAsync(_persistence, _spells, character.Id, ct);
        await Send.OkAsync(result, ct);
    }
}

/// <summary>
/// A character's damage resistances, immunities and vulnerabilities (see <see cref="GetDefensesEndpoint"/>), for the
/// character's sheet and for the DM's view of the party in a fight.
/// </summary>
internal static partial class CharacterDefenses
{
    public static async Task<DefensesResponse> ReadAsync(IPersistence persistence, ISpellIndex spells, CharacterId characterId, CancellationToken ct)
    {
        var registrations = await persistence.GetRepository<IRegistrationRepository>().GetRegistrationsAsync(characterId);
        var elementIds = registrations.Select(r => r.AssociatedElementId.Value).Distinct().ToList();
        var magic = await spells.GetElementMagicAsync(elementIds, ct);
        var result = new DefensesResponse([], [], []);
        void Add(string kind, string damage)
        {
            var list = kind switch
            {
                "RESISTANCE" => result.Resistances,
                "IMMUNITY" => result.Immunities,
                _ => result.Vulnerabilities,
            };
            var name = System.Globalization.CultureInfo.InvariantCulture.TextInfo.ToTitleCase(damage.Replace('_', ' ').ToLowerInvariant());
            if (!list.Contains(name))
            {
                list.Add(name);
            }
        }
        foreach (var registration in registrations.Where(r => r.AssociatedElementType == "Condition"))
        {
            if (RegisteredConditionRegex().Match(registration.AssociatedElementName) is { Success: true } registered)
            {
                Add(registered.Groups[1].Value.ToUpperInvariant(), registered.Groups[2].Value);
            }
        }
        foreach (var id in elementIds)
        {
            foreach (var condition in magic.GetValueOrDefault(id)?.Conditions ?? [])
            {
                var m = ConditionRegex().Match(condition);
                if (!m.Success)
                {
                    continue;
                }
                Add(m.Groups[1].Value, m.Groups[2].Value);
            }
        }

        return result;
    }

    // the built-in condition elements' names: "Damage Resistance (Fire)"
    [System.Text.RegularExpressions.GeneratedRegex(@"^Damage (Resistance|Immunity|Vulnerability) \((.+)\)$")]
    private static partial System.Text.RegularExpressions.Regex RegisteredConditionRegex();

    // Aurora spells vulnerability "VULNERAILITY" once
    [System.Text.RegularExpressions.GeneratedRegex(@"^ID_INTERNAL_CONDITION_DAMAGE_(RESISTANCE|IMMUNITY|VULNERABILITY|VULNERAILITY)_([A-Z_]+)$")]
    private static partial System.Text.RegularExpressions.Regex ConditionRegex();
}
