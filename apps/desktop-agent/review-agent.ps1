param(
    [Parameter(Mandatory=$true)][uri]$ApiRoot,
    [string]$ProfileMapPath,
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
$headers = @{ Authorization = 'Bearer ' + [System.Net.NetworkCredential]::new('', $credential).Password }
$base = $ApiRoot.AbsoluteUri.TrimEnd('/')

function Send-AgentRequest($Path, $Body) {
    Invoke-RestMethod -Method Post -Uri ($base + $Path) -Headers $headers -ContentType 'application/json' -Body ($Body | ConvertTo-Json -Compress) -TimeoutSec 10 -MaximumRedirection 0 -ErrorAction Stop
}

$profileMap = @{}
if ($ProfileMapPath) {
    $profileMap = Get-Content -LiteralPath $ProfileMapPath -Raw -ErrorAction Stop | ConvertFrom-Json -AsHashtable -ErrorAction Stop
    foreach ($account in $profileMap.Keys) {
        $entry = $profileMap[$account]
        if ($entry.browser -notin @('Chrome', 'Edge') -or $entry.profile -notmatch '^(Default|Profile [1-9][0-9]{0,4})$') {
            throw ('Invalid browser or profile for account: ' + $account)
        }
    }
}

function Open-ShopBrowser($Account) {
    $shopUrl = 'https://fxg.jinritemai.com/login/common'
    if (-not $ProfileMapPath) {
        Start-Process $shopUrl
        return
    }

    $entry = $profileMap[$Account]
    if (-not $entry) {
        throw ('Browser profile is not configured for account: ' + $Account)
    }
    $relative = @{
        Chrome = 'Google\Chrome\Application\chrome.exe'
        Edge = 'Microsoft\Edge\Application\msedge.exe'
    }[$entry.browser]
    $executable = @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA) |
        Where-Object { $_ } |
        ForEach-Object { Join-Path $_ $relative } |
        Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
        Select-Object -First 1
    if (-not $executable) {
        throw ('Configured browser is not installed: ' + $entry.browser)
    }
    Start-Process -FilePath $executable -ArgumentList ('--profile-directory="' + $entry.profile + '"'), $shopUrl
}

$pending = $null
do {
    try {
        if (-not $pending) {
            $task = (Send-AgentRequest '/agent/reviews/claim' @{}).task
            if ($task) {
                Write-Host ('Shop: {0} | Browser account: {1} | Deadline: {2}' -f $task.shop.name, $task.accountLabel, $task.dueAt)
                Write-Host ('Creator: {0} | ID: {1}' -f $task.creator.nickname, $task.creator.platformUserId)
                Write-Host ('Template: {0}' -f $task.script.title)
                Write-Host $task.script.body
                Write-Host ('Writeback lease expires: {0}' -f $task.leaseUntil)
                try {
                    Open-ShopBrowser $task.accountLabel
                } catch {
                    Write-Warning $_.Exception.Message
                    Write-Warning 'Open the assigned profile and shop manually, or stop and correct the local profile map.'
                }
                do {
                    $note = (Read-Host 'Confirm shop and browser account before reviewing. Enter review result (1-2000 characters)').Trim()
                } while (-not $note -or $note.Length -gt 2000)
                $pending = @{ taskId = $task.id; leaseToken = $task.leaseToken; note = $note }
            }
        }
        if ($pending) {
            $body = @{ leaseToken = $pending.leaseToken; note = $pending.note }
            Send-AgentRequest ('/agent/reviews/' + $pending.taskId + '/complete') $body | Out-Null
            Write-Host 'Review result saved.'
            $pending = $null
        }
    } catch {
        $response = $_.Exception.Response
        if ($response -and [int]$response.StatusCode -in @(401, 403)) {
            throw 'Device credential rejected.'
        }
        if ($response -and [int]$response.StatusCode -eq 404 -and $pending) {
            Write-Warning ('Lease unavailable. Unsaved review result: ' + $pending.note)
            $pending = $null
        } elseif ($Once) {
            if ($pending) { Write-Warning ('Unsaved review result: ' + $pending.note) }
            throw 'Device request failed.'
        } else {
            Write-Warning 'Device request failed. Retrying at the next interval.'
        }
    }
    if (-not $Once) { Start-Sleep -Seconds $IntervalSeconds }
} while (-not $Once)
