#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory)][uri]$ApiUrl,
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9]{1,64}$')][string]$DeviceId,
    [ValidateRange(10, 300)][int]$IntervalSeconds = 30,
    [switch]$Once
)

$ErrorActionPreference = 'Stop'
if (!$ApiUrl.IsAbsoluteUri -or ($ApiUrl.Scheme -ne 'https' -and !($ApiUrl.Scheme -eq 'http' -and $ApiUrl.IsLoopback))) {
    throw 'Specify an HTTPS API URL, or an HTTP loopback URL for local testing.'
}
if ($ApiUrl.UserInfo -or $ApiUrl.Query -or $ApiUrl.Fragment) {
    throw 'The API URL must contain only the origin and API path.'
}

$secureToken = Read-Host 'Device token' -AsSecureString
$credential = [System.Net.NetworkCredential]::new('', $secureToken)
$uri = '{0}/devices/{1}/heartbeat' -f $ApiUrl.AbsoluteUri.TrimEnd('/'), $DeviceId

do {
    try {
        $response = Invoke-RestMethod -Uri $uri -Method Post -Headers @{
            Authorization = 'Bearer ' + $credential.Password
        } -MaximumRedirection 0 -TimeoutSec 15 -ErrorAction Stop
        Write-Output ('Heartbeat accepted at {0}' -f $response.receivedAt)
    } catch {
        $status = $_.Exception.Response.StatusCode
        if ($status -in @(401, 403)) { throw 'Device authorization failed. Check enrollment status.' }
        if ($Once) { throw 'Heartbeat request failed.' }
        Write-Warning 'Heartbeat request failed. Retrying on the next interval.'
    }
    if (!$Once) { Start-Sleep -Seconds $IntervalSeconds }
} until ($Once)
