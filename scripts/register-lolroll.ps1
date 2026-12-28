# One-time guild command registration. No credentials stored.
param([SecureString]$Secret)
$ErrorActionPreference = 'Stop'
$command = @{
    name = 'lolroll'
    type = 1
    description = 'Собрать команду и разыграть чемпионов'
    contexts = @(0)
    integration_types = @(0)
    options = @(@{
        type = 3
        name = 'mode'
        description = 'Помощь или восстановление удалённой панели'
        required = $false
        choices = @(
            @{name = 'Помощь'; value = 'help'}
            @{name = 'Новая панель вместо удалённой (ведущий)'; value = 'reset'}
        )
    })
}
$payload = [Text.Encoding]::UTF8.GetBytes(($command | ConvertTo-Json -Depth 8))
if (!$Secret) { $Secret = Read-Host 'Discord bot token' -AsSecureString }
$uri = 'https://discord.com/api/v10/applications/1586730993048490066/commands'
$stage = 'input'
try {
    $value = [Net.NetworkCredential]::new('', $Secret).Password.Trim() -replace '^Bot\s+', ''
    if (!$value -or $value -match '\s') {throw 'Invalid input'}
    $options = @{
        Uri = $uri
        UserAgent = 'DiscordBot (https://github.com/intensa-emozione/LoLRoll, 1.6.2)'
        Headers = @{Authorization = 'Bot ' + $value}
        MaximumRedirection = 0
        TimeoutSec = 20
    }
    $stage = 'register'
    $result = Invoke-RestMethod @options -Method Post -ContentType 'application/json' -Body $payload
    $stage = 'verify'
    $commands = Invoke-RestMethod @options -Method Get
    if (!$result.id -or !($commands | Where-Object { $_.name -eq 'lolroll' -and $_.id -eq $result.id })) {
        throw 'Missing command'
    }
    Write-Output '/lolroll registered and verified'
} catch {
    $status = [int]$_.Exception.Response.StatusCode
    $code = 0
    try { $code = [int]($_.ErrorDetails.Message | ConvertFrom-Json).code } catch {}
    throw "Failed at $stage (HTTP $status, Discord $code)"
} finally {
    $options = $null
    $value = $null
    $Secret.Dispose()
}
