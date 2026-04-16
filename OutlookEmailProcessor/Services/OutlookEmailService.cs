using Microsoft.Graph;
using Microsoft.Graph.Models;
using OutlookEmailProcessor.Models;

namespace OutlookEmailProcessor.Services;

public class OutlookEmailService
{
    private readonly GraphServiceClient _graphClient;
    private readonly string _userEmail;
    private readonly int _maxPerPage;

    public OutlookEmailService(GraphServiceClient graphClient, string userEmail, int maxPerPage = 50)
    {
        _graphClient = graphClient;
        _userEmail = userEmail;
        _maxPerPage = maxPerPage;
    }

    /// <summary>
    /// Retrieves all emails from every mail folder, deduplicating by internetMessageId.
    /// Returns a dictionary keyed by internetMessageId so callers can look up the
    /// Exchange ID needed for flag updates.
    /// </summary>
    public async Task<Dictionary<string, EmailRecord>> GetUniqueEmailsAsync(
        CancellationToken ct = default)
    {
        var seen = new Dictionary<string, EmailRecord>(StringComparer.OrdinalIgnoreCase);

        var folders = await GetAllMailFoldersAsync(ct);

        foreach (var folder in folders)
        {
            await ProcessFolderAsync(folder.Id!, folder.DisplayName ?? string.Empty, seen, ct);
        }

        Console.WriteLine($"Total unique emails retrieved: {seen.Count}");
        return seen;
    }

    /// <summary>
    /// Updates the follow-up flag for a list of emails.
    /// IMPORTANT: The Graph API requires the Exchange 'id' for PATCH operations.
    /// internetMessageId is read-only and cannot be used as a path parameter here.
    /// </summary>
    public async Task UpdateFlagsAsync(
        IEnumerable<EmailRecord> emails,
        FollowupFlagStatus flagStatus,
        CancellationToken ct = default)
    {
        foreach (var email in emails)
        {
            if (string.IsNullOrEmpty(email.ExchangeId))
            {
                Console.WriteLine($"Skipping '{email.Subject}': missing Exchange ID.");
                continue;
            }

            try
            {
                var patch = new Message
                {
                    Flag = new FollowupFlag { FlagStatus = flagStatus }
                };

                // Must use Exchange 'id' — internetMessageId is not accepted here.
                await _graphClient
                    .Users[_userEmail]
                    .Messages[email.ExchangeId]
                    .PatchAsync(patch, cancellationToken: ct);

                Console.WriteLine($"Flag updated ({flagStatus}): {email.Subject}");
            }
            catch (ODataError ex)
            {
                Console.WriteLine($"Failed to update '{email.Subject}': {ex.Error?.Message}");
            }
        }
    }

    // ── private helpers ────────────────────────────────────────────────────────

    private async Task<List<MailFolder>> GetAllMailFoldersAsync(CancellationToken ct)
    {
        var folders = new List<MailFolder>();

        var response = await _graphClient
            .Users[_userEmail]
            .MailFolders
            .GetAsync(req =>
            {
                req.QueryParameters.Top = 100;
                req.QueryParameters.Select = ["id", "displayName"];
            }, ct);

        var pageIterator = PageIterator<MailFolder, MailFolderCollectionResponse>
            .CreatePageIterator(_graphClient, response!, folder =>
            {
                folders.Add(folder);
                return true;
            });

        await pageIterator.IterateAsync(ct);
        return folders;
    }

    private async Task ProcessFolderAsync(
        string folderId,
        string folderName,
        Dictionary<string, EmailRecord> seen,
        CancellationToken ct)
    {
        var response = await _graphClient
            .Users[_userEmail]
            .MailFolders[folderId]
            .Messages
            .GetAsync(req =>
            {
                req.QueryParameters.Top = _maxPerPage;
                // Fetch both IDs together — Graph never exposes update via internetMessageId.
                req.QueryParameters.Select =
                [
                    "id",                  // Exchange ID  → needed for PATCH
                    "internetMessageId",   // RFC-2822 ID  → used for deduplication
                    "subject",
                    "from",
                    "receivedDateTime",
                    "flag"
                ];
                req.QueryParameters.Orderby = ["receivedDateTime desc"];
            }, ct);

        var pageIterator = PageIterator<Message, MessageCollectionResponse>
            .CreatePageIterator(_graphClient, response!, message =>
            {
                var imiKey = message.InternetMessageId;

                if (string.IsNullOrEmpty(imiKey))
                    return true; // skip messages without an internet message ID

                if (!seen.ContainsKey(imiKey))
                {
                    seen[imiKey] = new EmailRecord
                    {
                        ExchangeId       = message.Id ?? string.Empty,
                        InternetMessageId = imiKey,
                        Subject          = message.Subject ?? "(no subject)",
                        From             = message.From?.EmailAddress?.Address,
                        ReceivedDateTime = message.ReceivedDateTime,
                        IsFlagged        = message.Flag?.FlagStatus == FollowupFlagStatus.Flagged,
                        FolderName       = folderName
                    };
                }

                return true;
            });

        await pageIterator.IterateAsync(ct);
    }
}
