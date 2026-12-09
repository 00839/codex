param(
    [Parameter(Mandatory=$true)][uri]$ApiRoot,
    [ValidateRange(15, 600)][int]$IntervalSeconds = 30,
    [switch]$Once
)

if ($ApiRoot.Scheme -ne 'https' -and -not ($ApiRoot.Scheme -eq 'http' -and $ApiRoot.IsLoopback)) {
    throw 'ApiRoot must use HTTPS or loopback HTTP.'
}
if ($ApiRoot.UserInfo -or $ApiRoot.Query -or $ApiRoot.Fragment) {
    throw 'ApiRoot must be an API base URL without credentials, query, or fragment.'
}

$credential = Read-Host 'Device credential' -AsSecureString
$secret = [System.Net.NetworkCredential]::new('', $credential).Password
$headers = @{ Authorization = 'Bearer ' + $secret }
$endpoint = $ApiRoot.AbsoluteUri.TrimEnd('/') + '/agent/heartbeat'

do {
    try {
        Invoke-RestMethod -Method Post -Uri $endpoint -Headers $headers -ContentType 'application/json' -Body '{}' -TimeoutSec 10 -MaximumRedirection 0 -ErrorAction Stop | Out-Null
        Write-Host "Heartbeat accepted at $(Get-Date -Format o)"
    } catch {
        $response = $_.Exception.Response
        if ($response -and [int]$response.StatusCode -in @(401, 403)) {
            throw 'Device credential rejected. Verify that the device is active.'
        }
        if ($Once) {
            throw 'Heartbeat request failed.'
        }
        Write-Warning 'Heartbeat request failed. Retrying at the next interval.'
    }
    if (-not $Once) {
        Start-Sleep -Seconds $IntervalSeconds
    }
} while (-not $Once)
