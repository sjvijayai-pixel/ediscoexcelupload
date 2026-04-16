namespace OutlookEmailProcessor.Models;

/// <summary>
/// Holds both the Graph-API Exchange ID (used for flag updates) and the
/// Internet Message-ID (used for cross-folder deduplication).
/// The Graph API only accepts the Exchange 'id' in PATCH/update requests;
/// the internetMessageId is RFC-2822 and globally unique but read-only via Graph.
/// </summary>
public class EmailRecord
{
    /// <summary>Graph API Exchange ID — required for flag updates (PATCH /messages/{id}).</summary>
    public string ExchangeId { get; set; } = string.Empty;

    /// <summary>RFC-2822 Internet Message-ID — used for deduplication across folders/mailboxes.</summary>
    public string InternetMessageId { get; set; } = string.Empty;

    public string Subject { get; set; } = string.Empty;
    public string? From { get; set; }
    public DateTimeOffset? ReceivedDateTime { get; set; }
    public bool IsFlagged { get; set; }
    public string FolderName { get; set; } = string.Empty;
}
