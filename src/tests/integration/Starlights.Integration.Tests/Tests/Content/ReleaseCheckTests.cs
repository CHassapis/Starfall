using System.Net;
using System.Text.Json;
using AwesomeAssertions;
using Starlights.Integration.Extensions;
using Starlights.Application.Content;

namespace Starlights.Integration.Tests.Content;

/// <summary>
/// The official-release check on the admin's Content page: how GitHub's compare answer reads for the install, and that
/// it stays off where it is turned off (the test settings: no request leaves the test host).
/// </summary>
[TestClass]
public sealed class ReleaseCheckTests : IntegrationTestBase
{
    // compare/{release}...{installed}
    [TestMethod]
    [DataRow("identical", 0, 0, "up-to-date")]
    [DataRow("behind", 0, 3, "update-available")]
    [DataRow("ahead", 5, 0, "development-ahead")]
    [DataRow("diverged", 2, 4, "diverged")]
    [DataRow("unknown", 0, 0, "up-to-date")]
    [DataRow("unknown", 1, 0, "diverged")]
    public void Classify_ReadsTheInstallAgainstTheRelease(string compareStatus, int ahead, int behind, string expected)
    {
        ReleaseCheck.Classify(compareStatus, ahead, behind).Should().Be(expected);
    }

    [TestMethod]
    public async Task ServerStatus_ReportsTheCheckAsDisabled_WhenItIsTurnedOff()
    {
        using var integration = IntegrationHost.CreateDefaultBuilder(this).Build();
        using var client = integration.CreateAdminClient();

        var response = await client.GetAsync("/api/admin/status", integration.CancellationToken);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(integration.CancellationToken));
        var release = json.RootElement.GetProperty("release");
        release.GetProperty("status").GetString().Should().Be("disabled");
        release.GetProperty("repository").GetString().Should().Be(ReleaseCheck.OfficialRepository);
        release.GetProperty("checkedAt").ValueKind.Should().Be(JsonValueKind.Null);
    }
}
