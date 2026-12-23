using AwesomeAssertions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Domain.Services;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Characters.Services.Statistics;
using Starlights.Modules.Characters.Services.Statistics.Processors;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Integration.Models;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Tests.Registrations;

/// <summary>
/// A 2024 Fighter brings in about 150 elements at level 1, a hundred of which some requirement mentions, and each used
/// to run all of the character's rules again: 59 runs of which 55 changed nothing, half a minute after one pick. A run
/// is skipped only when it would find exactly the rows on which the last one changed nothing.
/// </summary>
[TestClass]
public sealed class ReprocessIfChangedTests
{
    private readonly Mock<IPersistence> _persistence = new();
    private readonly Mock<IElementsModuleQueries> _elements = new();
    private readonly Mock<IRegistrationRepository> _registrations = new();
    private readonly Mock<ICharactersRepository> _characters = new();
    private readonly Mock<ICharacterSnapshotsRepository> _snapshots = new();
    private readonly Character _character = new CharacterCreationService().Create("Test Fighter");

    public TestContext TestContext { get; set; } = default!;

    private string? _rows = "as created";
    private int _written;
    private int _runs;

    private RegistrationProcessor CreateProcessor(ILogger<RegistrationProcessor>? log = null)
    {
        _persistence.Setup(p => p.GetRepository<IRegistrationRepository>()).Returns(_registrations.Object);
        _persistence.Setup(p => p.GetRepository<ICharactersRepository>()).Returns(_characters.Object);
        _persistence.Setup(p => p.GetRepository<ICharacterSnapshotsRepository>()).Returns(_snapshots.Object);
        _persistence.Setup(p => p.SaveChangesAsync()).ReturnsAsync(() => _written);
        _characters.Setup(c => c.GetCharacterAsync(It.IsAny<Guid>())).ReturnsAsync(() => { _runs++; return _character; });
        _registrations.Setup(r => r.GetRegistrationsAsync(It.IsAny<CharacterId>())).ReturnsAsync(() => []);
        _snapshots.Setup(s => s.FingerprintAsync(It.IsAny<Guid>())).ReturnsAsync(() => _rows);
        var statistics = new StatisticsCalculator(NullLogger<StatisticsCalculator>.Instance, [], [new ProficiencyGroupProcessor(NullLogger<ProficiencyGroupProcessor>.Instance)], []);
        return new RegistrationProcessor(log ?? NullLogger<RegistrationProcessor>.Instance, _persistence.Object,
            new RegistrationManager(NullLogger<RegistrationManager>.Instance, _persistence.Object, []), _elements.Object, statistics);
    }

    [TestMethod]
    public async Task TheSameRowsAsARunThatChangedNothing_AreNotRunAgain()
    {
        var processor = CreateProcessor();

        (await processor.ReprocessIfChanged(_character.Id)).HasError.Should().BeFalse();
        (await processor.ReprocessIfChanged(_character.Id)).AffectedRows.Should().Be(0);
        // another request or event has a processor of its own
        await CreateProcessor().ReprocessIfChanged(_character.Id);

        _runs.Should().Be(1);
    }

    [TestMethod]
    public async Task AnyChangeToTheCharacter_RunsItsRules()
    {
        var processor = CreateProcessor();
        await processor.ReprocessIfChanged(_character.Id);

        _rows = "a level higher";
        await processor.ReprocessIfChanged(_character.Id);
        _rows = "as created";
        await processor.ReprocessIfChanged(_character.Id);

        _runs.Should().Be(3, "only the rows of the last run count");
    }

    [TestMethod]
    public async Task ARunThatChangedSomething_IsFollowedByAnother()
    {
        var processor = CreateProcessor();

        _written = 12;
        await processor.ReprocessIfChanged(_character.Id);
        await processor.ReprocessIfChanged(_character.Id);
        _written = 0;
        await processor.ReprocessIfChanged(_character.Id);
        await processor.ReprocessIfChanged(_character.Id);

        _runs.Should().Be(3, "rules that a run just added can make others apply");
    }

    [TestMethod]
    public async Task AChangeWhileTheRulesRun_IsNotTakenForSettled()
    {
        var processor = CreateProcessor();
        _snapshots.SetupSequence(s => s.FingerprintAsync(It.IsAny<Guid>())).ReturnsAsync("before").ReturnsAsync("an item was equipped meanwhile")
            .ReturnsAsync("before").ReturnsAsync("before").ReturnsAsync("before");

        await processor.ReprocessIfChanged(_character.Id);
        await processor.ReprocessIfChanged(_character.Id);
        await processor.ReprocessIfChanged(_character.Id);

        _runs.Should().Be(2);
    }

    [TestMethod]
    [Timeout(20_000, CooperativeCancellation = true)]
    public async Task NothingWorksOnACharacter_WhileItIsHeld()
    {
        var hold = await CreateProcessor().HoldAsync(_character.Id);

        // the background processing and another request, each with a processor of its own
        Task<ProcessRegistrationResult>[] runs = [CreateProcessor().ReprocessIfChanged(_character.Id), CreateProcessor().ReproccessRegistrations(_character.Id)];
        await Task.Delay(300, TestContext.CancellationToken);
        runs.Should().OnlyContain(r => !r.IsCompleted, "the character's rows are being taken away or replaced");
        _runs.Should().Be(0);

        // another character is not held up
        (await CreateProcessor().ReproccessRegistrations(CharacterId.New())).HasError.Should().BeFalse();

        hold.Dispose();
        hold.Dispose();
        (await Task.WhenAll(runs)).Should().OnlyContain(r => !r.HasError);
    }

    [TestMethod]
    public async Task ACharacterDeletedMeanwhile_IsNoError()
    {
        var log = new Mock<ILogger<RegistrationProcessor>>();
        var processor = CreateProcessor(log.Object);
        _characters.Setup(c => c.GetCharacterAsync(It.IsAny<Guid>())).ReturnsAsync((Character?)null);

        (await processor.ReprocessIfChanged(_character.Id)).HasError.Should().BeTrue();

        log.Verify(l => l.Log(It.Is<LogLevel>(level => level >= LogLevel.Warning), It.IsAny<EventId>(), It.IsAny<It.IsAnyType>(), It.IsAny<Exception?>(),
            It.IsAny<Func<It.IsAnyType, Exception?, string>>()), Times.Never);
        _persistence.Verify(p => p.SaveChangesAsync(), Times.Never);
    }

    [TestMethod]
    public async Task OtherContent_RunsTheRulesAgain_ThoughTheCharacterIsTheSame()
    {
        var processor = CreateProcessor();
        await processor.ReprocessIfChanged(_character.Id);

        _elements.Setup(e => e.ContentVersion).Returns(2);
        await processor.ReprocessIfChanged(_character.Id);
        await processor.ReprocessIfChanged(_character.Id);

        _runs.Should().Be(2);
    }

    [TestMethod]
    public async Task ARequestedRun_AlwaysRuns_AndTheNextOneIsNotSkipped()
    {
        var processor = CreateProcessor();
        await processor.ReprocessIfChanged(_character.Id);

        await processor.ReproccessRegistrations(_character.Id);
        await processor.ReproccessRegistrations(_character.Id);
        await processor.ReprocessIfChanged(_character.Id);

        _runs.Should().Be(4);
    }

    [TestMethod]
    public async Task AStoreThatCannotTell_AlwaysRuns()
    {
        var processor = CreateProcessor();
        _rows = null;

        await processor.ReprocessIfChanged(_character.Id);
        await processor.ReprocessIfChanged(_character.Id);

        _runs.Should().Be(2);
    }

    [TestMethod]
    public async Task AFailedRun_IsTriedAgain()
    {
        var processor = CreateProcessor();
        _characters.Setup(c => c.GetCharacterAsync(It.IsAny<Guid>())).ReturnsAsync(() => { _runs++; return null; });

        (await processor.ReprocessIfChanged(_character.Id)).HasError.Should().BeTrue();
        (await processor.ReprocessIfChanged(_character.Id)).HasError.Should().BeTrue();

        _runs.Should().Be(2);
    }
}
