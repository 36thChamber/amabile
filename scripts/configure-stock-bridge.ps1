# Store the bridge configuration under Windows DPAPI for the current user's account.
# Enter one JSON object at the masked prompt; never pass credentials on the command line.
$ErrorActionPreference = 'Stop'
$settings = Read-Host 'Configuracao da ponte em JSON (entrada protegida)' -AsSecureString
$directory = Join-Path $env:LOCALAPPDATA 'AmabileEstoque'
[void][IO.Directory]::CreateDirectory($directory)
$settings | Export-Clixml -LiteralPath (Join-Path $directory 'conexao.xml')
Write-Output 'Configuracao protegida salva para este usuario do Windows.'
