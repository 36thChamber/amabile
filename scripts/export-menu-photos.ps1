<#
.SYNOPSIS
Create website JPEGs from an explicitly reviewed selection of local album photos.
.DESCRIPTION
Requires Windows and System.Drawing. Read map.json from prepare-album.ps1 and
pass the reviewed photo numbers. The original files remain unchanged outside
the repository. Drawing into a fresh bitmap drops EXIF and other source metadata;
only a numbered JPEG with the visible photo is written into the website assets.
.EXAMPLE
& .\scripts\export-menu-photos.ps1 -ReviewDirectory C:\work\album-review -Indices @(2,3,4) -OutputDirectory assets/images
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$ReviewDirectory,
    [Parameter(Mandatory = $true)][int[]]$Indices,
    [Parameter(Mandatory = $true)][string]$OutputDirectory
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$records = @(Get-Content -LiteralPath (Join-Path $ReviewDirectory 'map.json') -Raw | ConvertFrom-Json)
$output = [System.IO.Path]::GetFullPath($OutputDirectory)
[System.IO.Directory]::CreateDirectory($output) | Out-Null
$jpegEncoder = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
    Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
$parameters = [System.Drawing.Imaging.EncoderParameters]::new(1)
$parameters.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [long]88)
$count = 0
try {
    foreach ($index in ($Indices | Sort-Object -Unique)) {
        $record = $records | Where-Object { [int]$_.Index -eq $index } | Select-Object -First 1
        if (-not $record) { throw "Photo $index is not in the local review map." }
        $source = $null; $bitmap = $null; $graphics = $null
        try {
            $source = [System.Drawing.Image]::FromFile([string]$record.OriginalPath)
            # Preserve the complete composition and aspect ratio. These browser
            # renditions are already sized for display; do not upscale them.
            $bitmap = [System.Drawing.Bitmap]::new($source.Width, $source.Height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
            $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
            $graphics.Clear([System.Drawing.Color]::White)
            $graphics.DrawImage($source, 0, 0, $source.Width, $source.Height)
            $destination = Join-Path $output ('album-{0:D3}.jpg' -f $index)
            $bitmap.Save($destination, $jpegEncoder, $parameters)
            $count++
        } finally {
            if ($graphics) { $graphics.Dispose() }
            if ($bitmap) { $bitmap.Dispose() }
            if ($source) { $source.Dispose() }
        }
    }
} finally { $parameters.Dispose() }
Write-Output "Exported $count reviewed JPEGs to $output. Originals are unchanged."
