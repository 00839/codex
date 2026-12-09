$ErrorActionPreference = 'Stop'

function Invoke-LocalCompose {
    docker compose -f compose.local.yml @args
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose failed.' }
}

Push-Location (Join-Path $PSScriptRoot '..')
try {
    $env:JWT_ACCESS_SECRET = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $env:VERIFICATION_MAIL_KEY = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))

    Invoke-LocalCompose build
    Invoke-LocalCompose up -d --wait postgres
    Invoke-LocalCompose run --rm --no-deps api apps/api/node_modules/.bin/prisma migrate deploy --schema packages/database/prisma/schema.prisma
    Invoke-LocalCompose up -d

    Write-Host 'Workbench: http://127.0.0.1:3000/register'
    Write-Host 'Local verification inbox: http://127.0.0.1:8025/'
} finally {
    Pop-Location
}
