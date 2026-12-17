using Starlights.Modules.Characters.Domain.Campaigns;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Data;

public interface ICampaignsRepository : IRepository
{
    Task<List<Campaign>> GetCampaignsAsync();

    Task<Campaign?> GetCampaignAsync(Guid id);

    Task<List<CampaignEntry>> GetEntriesAsync(Guid campaignId);

    Task<CampaignEntry?> GetEntryAsync(Guid campaignId, Guid entryId);

    Task<int> CountEntriesAsync(Guid campaignId);

    /// <summary>
    /// Holds an entry's row until the lock is committed or disposed (as <see cref="ICharactersRepository.LockAsync"/>
    /// does for characters, in the same transaction when both are taken): a fight's revision check and its write happen
    /// while no other request can change the fight. Take it before loading the entry.
    /// </summary>
    Task<ICharacterLock> LockEntryAsync(Guid entryId);

    void Add(Campaign campaign);

    void Add(CampaignEntry entry);

    /// <summary>Removes a campaign; its entries go with it.</summary>
    void Remove(Campaign campaign);

    void Remove(CampaignEntry entry);
}
