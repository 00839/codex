#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory)][uri]$ApiUrl,
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9]{1,64}$')][string]$DeviceId,
    [Parameter(Mandatory)][uri]$MerchantOrigin,
    [ValidateRange(1024, 65535)][int]$BrowserPort = 9222,
    [switch]$Once
)

$ErrorActionPreference = 'Stop'
if (!$ApiUrl.IsAbsoluteUri -or ($ApiUrl.Scheme -ne 'https' -and !($ApiUrl.Scheme -eq 'http' -and $ApiUrl.IsLoopback)) -or
    $ApiUrl.UserInfo -or $ApiUrl.Query -or $ApiUrl.Fragment) {
    throw 'Specify an HTTPS API URL or a local HTTP API URL.'
}
if (!$MerchantOrigin.IsAbsoluteUri -or $MerchantOrigin.Scheme -ne 'https' -or $MerchantOrigin.UserInfo -or
    $MerchantOrigin.AbsolutePath -ne '/' -or $MerchantOrigin.Query -or $MerchantOrigin.Fragment) {
    throw 'Specify the HTTPS origin of the merchant tab.'
}

$secureToken = Read-Host 'Device token' -AsSecureString
$credential = [System.Net.NetworkCredential]::new('', $secureToken)
$api = '{0}/devices/{1}/browser-tasks' -f $ApiUrl.AbsoluteUri.TrimEnd('/'), $DeviceId
$browser = 'http://127.0.0.1:{0}/json/list' -f $BrowserPort
$merchant = $MerchantOrigin.GetLeftPart([System.UriPartial]::Authority)

do {
    try {
        $headers = @{ Authorization = 'Bearer ' + $credential.Password }
        $claim = Invoke-RestMethod -Uri "$api/claim" -Method Post -Headers $headers -MaximumRedirection 0 -TimeoutSec 15
        if ($claim.task) {
            $report = @{ leaseUntil = $claim.task.leaseUntil }
            try {
                $tabs = Invoke-RestMethod -Uri $browser -MaximumRedirection 0 -TimeoutSec 10
                $matches = @($tabs | Where-Object {
                    $url = $null
                    $_.type -eq 'page' -and [uri]::TryCreate($_.url, [UriKind]::Absolute, [ref]$url) -and
                    $url.GetLeftPart([System.UriPartial]::Authority) -eq $merchant -and $_.title -and $_.title.Trim()
                })
                if ($matches.Count -eq 1) {
                    $title = $matches[0].title.Trim()
                    $report.title = $title.Substring(0, [Math]::Min(300, $title.Length))
                } else {
                    $report.error = 'PAGE_UNAVAILABLE'
                }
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
