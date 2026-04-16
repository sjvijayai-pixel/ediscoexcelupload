using Azure.Identity;
using Microsoft.Graph;

namespace OutlookEmailProcessor.Services;

public static class GraphClientFactory
{
    /// <summary>
    /// Creates a GraphServiceClient using client credentials (app-only).
    /// Register an Azure AD app with Mail.Read + Mail.ReadWrite application permissions.
    /// </summary>
    public static GraphServiceClient CreateWithClientCredentials(
        string tenantId, string clientId, string clientSecret)
    {
        var credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
        return new GraphServiceClient(credential,
            ["https://graph.microsoft.com/.default"]);
    }

    /// <summary>
    /// Creates a GraphServiceClient using delegated permissions (interactive/device-code).
    /// Requires Mail.Read + Mail.ReadWrite delegated permissions.
    /// </summary>
    public static GraphServiceClient CreateWithDeviceCode(string tenantId, string clientId)
    {
        var credential = new DeviceCodeCredential(new DeviceCodeCredentialOptions
        {
            TenantId = tenantId,
            ClientId = clientId,
            DeviceCodeCallback = (info, _) =>
            {
                Console.WriteLine(info.Message);
                return Task.CompletedTask;
            }
        });

        return new GraphServiceClient(credential,
            ["https://graph.microsoft.com/.default"]);
    }
}
