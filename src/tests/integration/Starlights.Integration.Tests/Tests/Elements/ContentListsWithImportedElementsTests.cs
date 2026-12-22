using System.Net;
using System.Net.Http.Json;
using AwesomeAssertions;
using Starlights.Integration.Extensions;
using Starlights.Modules.Elements.Endpoints.ContentManagement.Elements.Create;

namespace Starlights.Integration.Tests.Elements;

/// <summary>
/// The content manager's lists (classes, feats, spells, ...) next to elements that have only a name and a type, the
/// way imported Aurora and 5etools content is stored: the lists answer 200 and leave those elements out, instead of
/// failing as a whole (they used to answer 500 on any real install).
/// </summary>
[TestClass]
public sealed class ContentListsWithImportedElementsTests : IntegrationTestBase
{
    private IntegrationHost _integration = default!;

    [TestInitialize]
    public void Initialize() => _integration = IntegrationHost.CreateDefaultBuilder(this).Build();

    [TestCleanup]
    public void Cleanup() => _integration.Dispose();

    [TestMethod]
    [DataRow("Ability", "/api/elements/ability-scores")]
    [DataRow("Class", "/api/elements/classes")]
    [DataRow("Class Feature", "/api/elements/class-features")]
    [DataRow("SubClass", "/api/elements/sub-classes")]
    [DataRow("Feat", "/api/elements/feats")]
    [DataRow("Feat Category", "/api/elements/feat-categories")]
    [DataRow("Language", "/api/elements/languages")]
    [DataRow("Spell", "/api/elements/spells")]
    public async Task AList_WithAnImportedElementOfItsType_StillAnswers(string type, string list)
    {
        var client = _integration.CreateAdminClient();
        var name = $"Imported {type} {Guid.NewGuid():N}";
        var created = await client.PostAsJsonAsync("/api/elements/create", new CreateElementRequest { Name = name, Type = type }, _integration.CancellationToken);
        created.IsSuccessStatusCode.Should().BeTrue(await created.Content.ReadAsStringAsync(_integration.CancellationToken));

        var response = await client.GetAsync(list, _integration.CancellationToken);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync(_integration.CancellationToken))
            .RootElement.GetProperty("items").ValueKind.Should().Be(System.Text.Json.JsonValueKind.Array);
    }
}
