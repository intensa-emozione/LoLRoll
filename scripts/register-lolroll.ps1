# One-time guild command registration. No credentials stored.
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
$secret = Read-Host 'Discord bot token' -AsSecureString
try {
    $headers = @{ Authorization = 'Bot ' + [Net.NetworkCredential]::new('', $secret).Password }
    $result = Invoke-RestMethod -Method Post -Uri 'https://discord.com/api/v10/applications/1586730993048490066/commands' -Headers $headers -ContentType 'application/json' -Body $payload -MaximumRedirection 0
    if ($result.name -ne 'lolroll') {throw 'Unexpected response'}
    Write-Output '/lolroll registered'
} catch {
    throw 'Registration failed. Check bot credentials and application access.'
} finally {
    $headers = $null
    $secret.Dispose()
}
