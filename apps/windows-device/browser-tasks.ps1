#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory)][uri]$ApiUrl,
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9]{1,64}$')][string]$DeviceId,
    [ValidateRange(1024, 65535)][int]$BrowserPort = 9222,
    [switch]$Once
)

$ErrorActionPreference = 'Stop'
if (!$ApiUrl.IsAbsoluteUri -or ($ApiUrl.Scheme -ne 'https' -and !($ApiUrl.Scheme -eq 'http' -and $ApiUrl.IsLoopback)) -or
    $ApiUrl.UserInfo -or $ApiUrl.Query -or $ApiUrl.Fragment) {
    throw 'Specify an HTTPS API URL or a local HTTP API URL.'
}

$secureToken = Read-Host 'Device token' -AsSecureString
$credential = [System.Net.NetworkCredential]::new('', $secureToken)
$api = '{0}/devices/{1}/browser-tasks' -f $ApiUrl.AbsoluteUri.TrimEnd('/'), $DeviceId

do {
    try {
        $headers = @{ Authorization = 'Bearer ' + $credential.Password }
        $claim = Invoke-RestMethod -Uri "$api/claim" -Method Post -Headers $headers -MaximumRedirection 0 -TimeoutSec 15
        if ($claim.task) {
            $report = @{ leaseUntil = $claim.task.leaseUntil }
            try {
                $collector = Join-Path $PSScriptRoot 'douyin-profile.mjs'
                $outcome = (& node $collector $BrowserPort | Out-String) | ConvertFrom-Json
                if ($LASTEXITCODE -ne 0 -or !$outcome) { throw 'Profile collector failed' }
                if ($outcome.profile) { $report.profile = $outcome.profile }
                else { $report.error = $outcome.error }
            } catch {
                $report.error = 'BROWSER_UNAVAILABLE'
            }
            $destination = '{0}/{1}/finish' -f $api, $claim.task.id
            $null = Invoke-RestMethod -Uri $destination -Method Post -Headers $headers -MaximumRedirection 0 -TimeoutSec 15 -ContentType 'application/json; charset=utf-8' -Body (ConvertTo-Json $report -Compress)
            Write-Output ('Reported task {0}' -f $claim.task.id)
        }
    } catch {
        $status = $_.Exception.Response.StatusCode
        if ($status -in @(401, 403)) { throw 'Device authorization failed. Check enrollment status.' }
        if ($Once) { throw 'Browser task request failed.' }
        Write-Warning 'Browser task request failed. Retrying on the next interval.'
    }
    if (!$Once) { Start-Sleep -Seconds 15 }
} until ($Once)
