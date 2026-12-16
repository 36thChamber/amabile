# Load this user's DPAPI-protected settings only into the bridge process environment.
# -Pair opens the local pairing service. Normal startup reuses an existing session.
param([switch]$Pair, [switch]$Check)
$ErrorActionPreference = 'Stop'
$settingsPath = Join-Path $env:LOCALAPPDATA 'AmabileEstoque/conexao.xml'
$secret = Import-Clixml -LiteralPath $settingsPath
$settings = [Net.NetworkCredential]::new('', $secret).Password | ConvertFrom-Json
foreach ($key in @('AMABILE_SITE_URL', 'AMABILE_WHATSAPP_NUMBER', 'STOCK_BRIDGE_KEY', 'OAI_SITES_TOKEN')) {
  if (-not $settings.$key) { throw "Configuracao ausente: $key" }
  [Environment]::SetEnvironmentVariable($key, $settings.$key, 'Process')
}
if ($Check) {
  # A stock inquiry tests both credentials and the database without changing production.
  $headers = @{
    'OAI-Sites-Authorization' = "Bearer $env:OAI_SITES_TOKEN"
    'Authorization' = "Bearer $env:STOCK_BRIDGE_KEY"
  }
  $payload = @{ id = [guid]::NewGuid().ToString(); command = 'saldo brownie tradicional' } | ConvertTo-Json
  $uri = $env:AMABILE_SITE_URL.TrimEnd('/') + '/api/stock/command'
  $result = Invoke-RestMethod -Uri $uri -Method Post -ContentType 'application/json' -Headers $headers -Body $payload -MaximumRedirection 0
  if (-not $result.message) { throw 'Resposta inesperada na consulta de estoque.' }
  Write-Output $result.message
  return
}
$entry = Join-Path $PSScriptRoot '../bridge/index.mjs'
if ($Pair) { & node $entry --pair } else { & node $entry }
exit $LASTEXITCODE
