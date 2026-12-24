using FastEndpoints;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Classes;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Endpoints.Generation.Registrations;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Characters.Services.Statistics;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Integration.Models;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Endpoints.Characters.Multiclass;

/// <summary>A class to multiclass into. <c>Prerequisite</c>: what it takes, in words, with what the character's own classes ask for when that is what is lacking.</summary>
public sealed record MulticlassOption(Guid ElementId, string Name, string Source, string? Prerequisite, bool Eligible, string? AskDm = null);

/// <summary>A class taken as an additional one; marked like a builder choice's pick when its prerequisites are not known to be met (see <see cref="PickNote"/>).</summary>
public sealed record MulticlassTaken(string ExtraId, Guid ElementId, string Name, string? Warning = null, string? AskDm = null, string? Allowed = null, DateTimeOffset? AllowedAt = null);

public sealed record MulticlassResponse(List<MulticlassTaken> Taken, List<MulticlassOption> Options);

/// <param name="DmAgreed">The player's DM agreed, although the prerequisites are not (known to be) met: kept on record. Of a class already taken this way, only the record is made.</param>
public sealed record AddMulticlassRequest(Guid ElementId, bool DmAgreed = false);

/// <summary>
/// Multiclassing: the classes a character can take as an additional class ("Fighter (multiclass)", imported from
/// each class's &lt;multiclass&gt;), whether it meets the prerequisites (the ability scores of the new class and of the
/// classes it has), and the ones it has taken.
/// A taken multiclass is kept with the character's extras (hidden from the Extras list) and registered at the root:
/// it grants the class, which becomes an additional, non-primary class with its own level.
/// </summary>
public sealed class GetMulticlassEndpoint : EndpointWithoutRequest<MulticlassResponse>
{
    private readonly IPersistence _persistence;
    private readonly IElementsModuleQueries _elements;

    public GetMulticlassEndpoint(IPersistence persistence, IElementsModuleQueries elements)
    {
        _persistence = persistence;
        _elements = elements;
    }

    public override void Configure()
    {
        Get("{characterId:guid}/multiclass");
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

        var options = await _elements.GetElementsByType("Multiclass");
        var byId = options.ToDictionary(o => o.Id);
        var registrations = await _persistence.GetRepository<IRegistrationRepository>().GetRegistrationsAsync(character.Id);
        var classNames = character.GetRequiredComponent<ClassComponent>().Classes.Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var eligibility = await MulticlassEligibility.ForAsync(character, registrations, options, _elements);

        var taken = character.Extras.Where(e => byId.ContainsKey(e.ElementId)).Select(e =>
        {
            var allowedAt = registrations.FirstOrDefault(r => r.Id.Value == e.RegistrationId)?.ExceptionAllowedAt;
            var (judgement, needs) = eligibility.Judge(byId[e.ElementId]);
            var note = PickNote.For(judgement, needs, allowed: allowedAt is not null);
            return new MulticlassTaken(e.Id, e.ElementId, byId[e.ElementId].Name, note.Warning, note.AskDm, note.Allowed, note.Allowed is null ? null : allowedAt);
        }).ToList();
        var available = options
            // not a class the character already has
            .Where(o => !classNames.Contains(MulticlassEligibility.ClassName(o)))
            .Select(o =>
            {
                var (judgement, needs) = eligibility.Judge(o);
                return new MulticlassOption(o.Id, MulticlassEligibility.ClassName(o), o.Source, judgement.Met ? o.Prerequisite : needs, judgement.Met, judgement.Unknown ? PickNote.InWords(judgement) : null);
            })
            .OrderBy(o => o.Name, StringComparer.Ordinal).ThenBy(o => o.Source, StringComparer.Ordinal)
            .ToList();
        await Send.OkAsync(new MulticlassResponse(taken, available), ct);
    }
}

/// <summary>
/// Whether a character may take levels in another class, for the list, the add and the marks alike: it must meet the
/// prerequisites (ability scores) of the new class and of every class it has, as both Player's Handbooks ask.
/// </summary>
internal sealed class MulticlassEligibility
{
    private readonly List<ElementDataModel> _own;
    private readonly Func<ElementDataModel, RequirementJudgement> _judge;

    private MulticlassEligibility(List<ElementDataModel> own, Func<ElementDataModel, RequirementJudgement> judge) => (_own, _judge) = (own, judge);

    /// <param name="entries">Every class's multiclass entry.</param>
    public static async Task<MulticlassEligibility> ForAsync(Character character, IReadOnlyCollection<Registration> registrations, IReadOnlyCollection<ElementDataModel> entries, IElementsModuleQueries elements)
    {
        // the entry of each class the character has: from the class's own book, there are two Fighters. A class the DM
        // allowed without its prerequisites does not ask for them again when the next one is taken
        var classes = registrations.Where(r => string.Equals(r.AssociatedElementType, "Class", StringComparison.OrdinalIgnoreCase)).Select(r => r.AssociatedElementId.Value).Distinct().ToList();
        var allowed = registrations.Where(r => r.ExceptionAllowedAt is not null).Select(r => r.AssociatedElementId.Value).ToHashSet();
        var own = (await elements.GetElementsWithRules(classes))
            .Select(c => entries.FirstOrDefault(e => e.Source == c.Source && string.Equals(ClassName(e), c.Name, StringComparison.OrdinalIgnoreCase)))
            .OfType<ElementDataModel>().Where(e => !allowed.Contains(e.Id)).ToList();

        var registered = registrations.Select(r => r.AssociatedElementId.Value).ToHashSet();
        var values = CharacterRequirementValues.For(character, () => registrations, () => new StatisticValuesGroupCollection());
        return new(own, entry => RequirementsExpression.Judge(entry.PrerequisiteRequirements, registered.Contains, values));
    }

    /// <summary>The judgement, and what the class takes in words, with what the character's own classes ask for where that is not met.</summary>
    public (RequirementJudgement Judgement, string Needs) Judge(ElementDataModel entry)
    {
        var judgement = _judge(entry);
        var inTheWay = _own.Where(o => o.Id != entry.Id).Select(o => (Entry: o, Judgement: _judge(o))).Where(o => !o.Judgement.Met).ToList();

        var needs = inTheWay.Select(o => $"{PickNote.Needs(o.Entry, OtherScores)} for its {ClassName(o.Entry)} levels");
        if (!judgement.Met || !string.IsNullOrWhiteSpace(entry.Prerequisite))
        {
            needs = needs.Prepend(PickNote.Needs(entry, OtherScores));
        }

        var open = inTheWay.Select(o => o.Judgement).Append(judgement).Where(j => !j.Met).ToList();
        var all = open.Count == 0 ? RequirementJudgement.IsMet
            : open.Exists(j => !j.Unknown) ? RequirementJudgement.NotMet
            : new(false, open.SelectMany(j => j.AskDm).Distinct().ToList());
        return (all, string.Join(", and ", needs));
    }

    private const string OtherScores = "ability scores this character does not have";

    /// <summary>"Fighter (multiclass)": Fighter.</summary>
    public static string ClassName(ElementDataModel entry) => entry.Name.Replace(" (multiclass)", string.Empty, StringComparison.Ordinal);
}

public sealed class AddMulticlassEndpoint : Endpoint<AddMulticlassRequest, MulticlassTaken>
{
    private readonly IPersistence _persistence;
    private readonly IElementsModuleQueries _elements;
    private readonly AttachedRegistrations _attached;
    private readonly IRegistrationProcessor _processor;

    public AddMulticlassEndpoint(IPersistence persistence, IElementsModuleQueries elements, AttachedRegistrations attached, IRegistrationProcessor processor)
    {
        _persistence = persistence;
        _elements = elements;
        _attached = attached;
        _processor = processor;
    }

    public override void Configure()
    {
        Post("{characterId:guid}/multiclass");
        Group<CharactersGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(AddMulticlassRequest req, CancellationToken ct)
    {
        var character = await _persistence.GetRepository<ICharactersRepository>().GetCharacterAsync(new CharacterId(Route<Guid>("characterId")));
        if (character is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }

        var element = await _elements.GetElementWithRules(req.ElementId);
        if (element is not { Type: "Multiclass" })
        {
            AddError(r => r.ElementId, "That is not a class to multiclass into.");
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }
        var className = MulticlassEligibility.ClassName(element);
        var classes = character.GetRequiredComponent<ClassComponent>();
        var registrationRepository = _persistence.GetRepository<IRegistrationRepository>();
        var registrations = await registrationRepository.GetRegistrationsAsync(character.Id);
        // the server decides, as the list shows it: a class whose prerequisites the character does not meet is refused
        var eligibility = await MulticlassEligibility.ForAsync(character, registrations, await _elements.GetElementsByType("Multiclass"), _elements);
        var (judgement, needs) = eligibility.Judge(element);

        // the DM agreed to a class the character already took: only that is written down
        if (req.DmAgreed && character.Extras.FirstOrDefault(e => e.ElementId == element.Id) is { RegistrationId: { } takenId } takenExtra)
        {
            if (!judgement.Met)
            {
                registrations.FirstOrDefault(r => r.Id.Value == takenId)?.AllowException(DateTimeOffset.UtcNow);
                await _persistence.SaveChangesAsync();
            }
            await Send.OkAsync(new MulticlassTaken(takenExtra.Id, takenExtra.ElementId, element.Name), ct);
            return;
        }

        if (classes.Classes.Count == 0 || classes.Classes.Any(c => string.Equals(c.Name, className, StringComparison.OrdinalIgnoreCase)))
        {
            AddError(r => r.ElementId, classes.Classes.Count == 0 ? "Pick the character's first class in the Build tab." : $"The character already has {className} levels.");
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }
        if (classes.CalculateCharacterLevel() >= 20)
        {
            AddError("A character can't go above level 20.");
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }
        if (!judgement.Met && !req.DmAgreed)
        {
            AddError(r => r.ElementId, judgement.Unknown
                ? $"{className} asks for something Starfall cannot check ({PickNote.InWords(judgement)}): take it when your DM agrees."
                : $"{className} needs {needs}.");
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }

        var extra = new CharacterExtra { Id = Guid.NewGuid().ToString("N"), ElementId = req.ElementId };
        extra = extra with { RegistrationId = await _attached.SyncAsync(character.Id, null, req.ElementId, shouldExist: true) };
        if (!judgement.Met && extra.RegistrationId is { } registrationId)
        {
            (await registrationRepository.GetRegistrationAsync(new RegistrationId(registrationId)))?.AllowException(DateTimeOffset.UtcNow);
        }
        character.UpdateExtras([.. character.Extras, extra]);
        await _persistence.SaveChangesAsync();
        await _processor.ReproccessRegistrations(character.Id);
        await Send.OkAsync(new MulticlassTaken(extra.Id, extra.ElementId, element.Name), ct);
    }
}

public sealed class RemoveMulticlassEndpoint : EndpointWithoutRequest
{
    private readonly IPersistence _persistence;
    private readonly AttachedRegistrations _attached;
    private readonly IRegistrationProcessor _processor;

    public RemoveMulticlassEndpoint(IPersistence persistence, AttachedRegistrations attached, IRegistrationProcessor processor)
    {
        _persistence = persistence;
        _attached = attached;
        _processor = processor;
    }

    public override void Configure()
    {
        Delete("{characterId:guid}/multiclass/{extraId}");
        Group<CharactersGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var character = await _persistence.GetRepository<ICharactersRepository>().GetCharacterAsync(new CharacterId(Route<Guid>("characterId")));
        var extra = character?.Extras.FirstOrDefault(e => e.Id == Route<string>("extraId"));
        if (character is null || extra is null)
        {
            await Send.NotFoundAsync(ct);
            return;
        }

        if (extra.RegistrationId is { } registration)
        {
            await _attached.RemoveAsync(character.Id, registration);
        }
        character.UpdateExtras(character.Extras.Where(e => e.Id != extra.Id));
        await _persistence.SaveChangesAsync();
        await _processor.ReproccessRegistrations(character.Id);
        await Send.NoContentAsync(ct);
    }
}
