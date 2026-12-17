using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.RegularExpressions;
using Starlights.Modules.Elements.Services.Content;

namespace Starlights.Application.Content;

/// <summary>
/// Where this install stands against the newest official Starfall release, for the admin's Content page. "status":
/// disabled, unknown-version (built without a commit), up-to-date, update-available, development-ahead (a build newer
/// than the release), diverged (on the official history but beside the release), not-on-official-history (a fork's
/// or a local change: an official release can't be assumed to install safely over it), no-release, check-failed.
/// </summary>
public sealed record SoftwareRelease(
    string Status,
    string Repository,
    string? InstalledCommit,
    string? LatestTag,
    string? LatestName,
    DateTimeOffset? PublishedAt,
    string? NotesUrl,
    int? CommitsBehind,
    int? CommitsAhead,
    DateTimeOffset? CheckedAt,
    string? Problem);

/// <summary>
/// Checks GitHub at most once a day (when an admin opens the Content page; no background service) for the newest
/// published release of the official repository (GitHub's "latest" skips drafts and prereleases) and compares it with
/// the commit this server was built from. Sends nothing about the install: two anonymous GitHub API requests.
/// Turned off with <c>Updates:CheckForReleases=false</c>; <c>Updates:Repository</c> names another repository (a fork
/// that publishes its own releases).
/// </summary>
public sealed partial class ReleaseCheck
{
    public const string OfficialRepository = "https://github.com/CHassapis/Starfall";
    private static readonly TimeSpan Fresh = TimeSpan.FromHours(24);
    private static readonly TimeSpan RetryAfterFailure = TimeSpan.FromHours(1);

    private static readonly HttpClient Http = CreateClient();
    private readonly IConfiguration _config;
    private readonly ILogger<ReleaseCheck> _logger;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private (string? Commit, SoftwareRelease Result)? _cached;

    public ReleaseCheck(IConfiguration config, ILogger<ReleaseCheck> logger)
    {
        _config = config;
        _logger = logger;
    }

    private bool Enabled => _config.GetValue("Updates:CheckForReleases", true);
    private string Repository => string.IsNullOrWhiteSpace(_config["Updates:Repository"]) ? OfficialRepository : _config["Updates:Repository"]!.Trim();

    /// <summary>The cached answer when fresh, else a new check (failures are kept for an hour, never retried in a loop).</summary>
    public async Task<SoftwareRelease> GetAsync(string? installedCommit, CancellationToken ct)
    {
        var repository = Repository;
        if (!Enabled)
        {
            return new("disabled", repository, installedCommit, null, null, null, null, null, null, null, null);
        }
        await _gate.WaitAsync(ct);
        try
        {
            if (_cached is { } cached && cached.Commit == installedCommit && cached.Result.CheckedAt is { } at
                && DateTimeOffset.UtcNow - at < (cached.Result.Status == "check-failed" ? RetryAfterFailure : Fresh))
            {
                return cached.Result;
            }
            var result = await CheckAsync(repository, installedCommit, ct);
            _cached = (installedCommit, result);
            return result;
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<SoftwareRelease> CheckAsync(string repository, string? installedCommit, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        SoftwareRelease Result(string status, ReleaseSummary? release = null, string? url = null, int? behind = null, int? ahead = null, string? problem = null) =>
            new(status, repository, installedCommit, release?.Tag, release?.Name, release?.PublishedAt, url, behind, ahead, now, problem);

        var repo = GitHubRepo.Parse(repository);
        if (repo is null)
        {
            return Result("check-failed", problem: "Updates:Repository is not a GitHub repository link.");
        }
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(10));
            var latest = await GetAsync(repo.LatestReleaseUri, timeout.Token);
            if (latest is null || ContentVersions.ParseRelease(latest) is not { } release)
            {
                return Result("no-release");
            }
            var url = $"{repo.Link}/releases/tag/{Uri.EscapeDataString(release.Tag)}";
            if (installedCommit is null || !ShortCommit().IsMatch(installedCommit))
            {
                return Result("unknown-version", release, url);
            }
            if (!ReleaseTag().IsMatch(release.Tag))
            {
                return Result("check-failed", release, url, problem: $"The release tag '{release.Tag}' is not a version.");
            }
            // compare/{release}...{installed}: "ahead" = the install is newer, "behind" = the release is newer
            var compare = await GetAsync(new Uri($"https://api.github.com/repos/{repo.Owner}/{repo.Name}/compare/{Uri.EscapeDataString(release.Tag)}...{installedCommit}"), timeout.Token);
            if (compare is null)
            {
                return Result("not-on-official-history", release, url);
            }
            var (status, ahead, behind) = ParseCompareCounts(compare);
            return Result(Classify(status, ahead, behind), release, url, behind, ahead);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or InvalidOperationException)
        {
            _logger.LogInformation("release check failed: {Problem}", ex.Message);
            return Result("check-failed", problem: ex is TaskCanceledException ? "GitHub did not answer in time." : ex.Message);
        }
    }

    /// <summary>What GitHub's compare status means for the install (compare/{release}...{installed}).</summary>
    public static string Classify(string compareStatus, int aheadBy, int behindBy) => compareStatus switch
    {
        "identical" => "up-to-date",
        "ahead" => "development-ahead",
        "behind" => "update-available",
        "diverged" => "diverged",
        _ => aheadBy == 0 && behindBy == 0 ? "up-to-date" : "diverged",
    };

    private static (string Status, int Ahead, int Behind) ParseCompareCounts(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        static int Number(JsonElement e, string name) => e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetInt32() : 0;
        var status = root.TryGetProperty("status", out var s) && s.ValueKind == JsonValueKind.String ? s.GetString()! : "unknown";
        return (status, Number(root, "ahead_by"), Number(root, "behind_by"));
    }

    private static async Task<string?> GetAsync(Uri uri, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, uri);
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        using var response = await Http.SendAsync(request, ct);
        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.UnprocessableEntity)
        {
            return null;
        }
        if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.TooManyRequests)
        {
            throw new InvalidOperationException("GitHub's limit of 60 checks an hour was reached; the next check is in an hour.");
        }
        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException($"GitHub did not answer ({(int)response.StatusCode}).");
        }
        return await response.Content.ReadAsStringAsync(ct);
    }

    private static HttpClient CreateClient()
    {
        var client = new HttpClient(new SocketsHttpHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(15) };
        // a generic name: nothing that identifies the install
        client.DefaultRequestHeaders.UserAgent.ParseAdd("Starfall-release-check");
        return client;
    }

    [GeneratedRegex("^[0-9a-f]{7,40}$")]
    private static partial Regex ShortCommit();

    [GeneratedRegex(@"^v?\d+\.\d+\.\d+$")]
    private static partial Regex ReleaseTag();
}
