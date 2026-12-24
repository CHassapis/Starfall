using FastEndpoints;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain;
using Starlights.Modules.Characters.Domain.Appearances;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Endpoints.Characters.Portraits;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Endpoints.Characters.DeleteCharacter;

sealed class DeleteCharacterEndpoint : EndpointWithoutRequest
{
    private readonly IPersistence _persistence;
    private readonly IRegistrationProcessor _processor;

    public DeleteCharacterEndpoint(IPersistence persistence, IRegistrationProcessor processor)
    {
        _persistence = persistence;
        _processor = processor;
    }

    public override void Configure()
    {
        Delete("/{characterId:guid}");
        Group<CharactersGroup>();
        AllowAnonymous();
    }

    public override async Task HandleAsync(CancellationToken c)
    {
        using var activity = CharactersInstrumentation.StartActivity(nameof(DeleteCharacterEndpoint));

        var characterId = new CharacterId(Route<Guid>("characterId"));

        string? portraitUrl;
        // a choice made a moment ago may still be worked through: the character goes between two steps of that, with the
        // rows there are then (its registrations, a build neither saved nor discarded), and what is left to work through
        // finds nothing any more
        using (await _processor.HoldAsync(characterId))
        {
            var characters = _persistence.GetRepository<ICharactersRepository>();
            await using var locked = await characters.LockAsync(characterId.Value);
            if (await characters.GetCharacterAsync(characterId) is not { } character)
            {
                await Send.NotFoundAsync(cancellation: c);
                return;
            }
            portraitUrl = character.GetRequiredComponent<AppearanceComponent>().PortraitUrl;
            await _persistence.GetRepository<ICharacterSnapshotsRepository>().DeleteRowsAsync(characterId.Value);
            await locked.CommitAsync();
        }

        // the uploaded pictures go with the character
        PortraitFiles.DeleteUploaded(Config, portraitUrl);
        var storyImages = StoryImages.Folder(Config, characterId.Value);
        if (Directory.Exists(storyImages))
        {
            Directory.Delete(storyImages, recursive: true);
        }

        await Send.NoContentAsync(cancellation: c);
    }
}
