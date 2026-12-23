using System.Net.Http.Json;
using AwesomeAssertions;
using Microsoft.Extensions.DependencyInjection;
using Starlights.Integration.Extensions;
using Starlights.Modules.Elements.Endpoints.Content.Attributes.FeatCategories.Create;
using Starlights.Modules.Elements.Endpoints.Content.Attributes.Feats.Create;
using Starlights.Modules.Elements.Endpoints.Content.Attributes.Feats.Update;
using Starlights.Modules.Elements.Integration;

namespace Starlights.Integration.Tests.Elements;

[TestClass]
public sealed class FeatsEndpointTests : IntegrationTestBase
{
    // the words were shown and never asked for: such a feat was open to everybody
    [TestMethod]
    [Timeout(TestConstants.Timeout, CooperativeCancellation = true)]
    public async Task APrerequisiteInWords_IsAskedForInTheBuilder_AndFollowsTheWords()
    {
        using var integration = IntegrationHost.CreateDefaultBuilder(this).Build();
        using var client = integration.CreateAdminClient();

        async Task<T> SendAsync<T>(HttpMethod method, string url, object body)
        {
            var response = await client.SendAsync(new HttpRequestMessage(method, url) { Content = JsonContent.Create(body) }, integration.CancellationToken);
            response.IsSuccessStatusCode.Should().BeTrue(await response.Content.ReadAsStringAsync(integration.CancellationToken));
            return (await response.Content.ReadFromJsonAsync<T>(integration.CancellationToken))!;
        }
        async Task<(string? Words, string? Requirements)> PrerequisiteAsync(Guid id)
        {
            using var scope = integration.Services.CreateScope();
            var feat = await scope.ServiceProvider.GetRequiredService<IElementsModuleQueries>().GetElementWithRules(id);
            return (feat!.Prerequisite, feat.PrerequisiteRequirements);
        }

        var category = (await SendAsync<CreateFeatCategoryResponse>(HttpMethod.Post, "/api/elements/feat-categories/create", new CreateFeatCategoryRequest { Name = "General" })).Id;
        var id = (await SendAsync<CreateFeatResponse>(HttpMethod.Post, "/api/elements/feats/create",
            new CreateFeatRequest { Name = "Guild Fighter", CategoryId = category, Prerequisite = "Level 4+, the Guild's Trust" })).Id;
        (await PrerequisiteAsync(id)).Should().Be(("Level 4+, the Guild's Trust", "[level:4],[dm:the Guild's Trust]"));

        async Task WriteAsync(string? words) => await SendAsync<UpdateFeatResponse>(HttpMethod.Put, $"/api/elements/feats/{id}",
            new UpdateFeatRequest { Id = id, Name = "Guild Fighter", CategoryId = category, Prerequisite = words, Description = "Test." });
        await WriteAsync("Strength 13");
        (await PrerequisiteAsync(id)).Should().Be(("Strength 13", "[str:13]"));
        await WriteAsync(null);
        var none = await PrerequisiteAsync(id);
        (none.Words ?? "", none.Requirements ?? "").Should().Be(("", ""));
    }
}
