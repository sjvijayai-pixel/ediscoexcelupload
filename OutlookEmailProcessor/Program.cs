using Microsoft.Extensions.Configuration;
using Microsoft.Graph.Models;
using OutlookEmailProcessor.Services;

var config = new ConfigurationBuilder()
    .AddJsonFile("appsettings.json")
    .AddEnvironmentVariables()
    .Build();

var tenantId    = config["AzureAd:TenantId"]    ?? throw new InvalidOperationException("TenantId missing");
var clientId    = config["AzureAd:ClientId"]    ?? throw new InvalidOperationException("ClientId missing");
var clientSecret = config["AzureAd:ClientSecret"];
var userEmail   = config["Outlook:UserEmail"]   ?? throw new InvalidOperationException("UserEmail missing");
var maxPerPage  = int.Parse(config["Outlook:MaxEmailsPerPage"] ?? "50");

// ── Build Graph client ─────────────────────────────────────────────────────────
// Use client-credentials when a secret is configured (service/daemon scenario).
// Fall back to interactive device-code for delegated access.
var graphClient = string.IsNullOrEmpty(clientSecret)
    ? GraphClientFactory.CreateWithDeviceCode(tenantId, clientId)
    : GraphClientFactory.CreateWithClientCredentials(tenantId, clientId, clientSecret);

var service = new OutlookEmailService(graphClient, userEmail, maxPerPage);

// ── Step 1: retrieve unique emails ────────────────────────────────────────────
// Deduplication is done by internetMessageId (RFC-2822, globally unique).
// The returned dictionary also carries the Exchange 'id' required for updates.
Console.WriteLine("Fetching unique emails...");
var uniqueEmails = await service.GetUniqueEmailsAsync();

Console.WriteLine("\nSample — first 10 unique emails:");
foreach (var (imi, email) in uniqueEmails.Take(10))
{
    Console.WriteLine($"  [{email.FolderName}] {email.Subject} | from: {email.From} | flagged: {email.IsFlagged}");
    Console.WriteLine($"    InternetMessageId : {imi}");
    Console.WriteLine($"    ExchangeId        : {email.ExchangeId}");
}

// ── Step 2: select emails to flag (your business logic here) ──────────────────
// Example: flag every unflagged email whose subject contains "Invoice".
var toFlag = uniqueEmails.Values
    .Where(e => !e.IsFlagged && (e.Subject?.Contains("Invoice", StringComparison.OrdinalIgnoreCase) ?? false))
    .ToList();

Console.WriteLine($"\nEmails to flag: {toFlag.Count}");

if (toFlag.Count > 0)
{
    // ── Step 3: update flags using the Exchange ID (not internetMessageId) ─────
    // Graph API PATCH /users/{user}/messages/{id} requires the Exchange 'id'.
    // Attempting to pass an internetMessageId here returns 404/400.
    await service.UpdateFlagsAsync(toFlag, FollowupFlagStatus.Flagged);
}

Console.WriteLine("\nDone.");
