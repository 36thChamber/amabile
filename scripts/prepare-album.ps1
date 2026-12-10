<#
.SYNOPSIS
Build local, numbered contact sheets from browser-exported Amabile photos.
.DESCRIPTION
Requires Windows PowerShell/PowerShell on Windows and System.Drawing. No network
requests are made. Pass the first export directory as AnchorDirectory: only
newer sibling exports are inspected, and only Google Photos display-size image
assets are accepted. Original bytes are preserved outside the repository.

map.json intentionally omits remote URLs. SHA-256 keeps photo numbers stable
across repeated or overlapping browser exports. Contact sheets are for review;
this script never copies unreviewed photos into the public website.
.EXAMPLE
pwsh -File scripts/prepare-album.ps1 -AnchorDirectory C:\work\exports\first-bundle -OutputDirectory C:\work\album-review
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$AnchorDirectory,
    [string]$OutputDirectory = (Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'album-review')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$anchor = Get-Item -LiteralPath $AnchorDirectory
if (-not $anchor.PSIsContainer) { throw 'AnchorDirectory must be an export directory.' }
$output = [System.IO.Path]::GetFullPath($OutputDirectory)
$originals = Join-Path $output 'originals'
[System.IO.Directory]::CreateDirectory($originals) | Out-Null
$mapPath = Join-Path $output 'map.json'
$records = [System.Collections.Generic.List[object]]::new()
$byHash = @{}

if (Test-Path -LiteralPath $mapPath -PathType Leaf) {
    $previous = @(Get-Content -LiteralPath $mapPath -Raw | ConvertFrom-Json)
    foreach ($record in $previous) {
        $records.Add($record)
        $byHash[[string]$record.Hash] = $record
    }
}

$candidates = Get-ChildItem -LiteralPath $anchor.Parent.FullName -Directory |
    Where-Object { $_.CreationTimeUtc -ge $anchor.CreationTimeUtc } |
    Sort-Object CreationTimeUtc, Name
$added = 0
$ignored = 0
foreach ($directory in $candidates) {
    $manifestPath = Join-Path $directory.FullName 'manifest.json'
    if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) { continue }
    $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
    foreach ($asset in @($manifest.assets)) {
        if ($asset.kind -ne 'image' -or $asset.contentType -notin @('image/jpeg', 'image/png', 'image/webp')) { continue }
        # Only the full display rendition observed by the browser, never icons,
        # low-resolution placeholders, video posters, or unrelated downloads.
        $uri = $null
        if (-not [Uri]::TryCreate([string]$asset.url, [UriKind]::Absolute, [ref]$uri)) { continue }
        if ($uri.Host -notmatch '(^|\.)googleusercontent\.com$' -or $uri.AbsolutePath -notmatch '^/pw/.+-s-no-gm$') { continue }
        $source = [System.IO.Path]::GetFullPath([string]$asset.path)
        $allowedPrefix = $directory.FullName.TrimEnd([char[]]'\/') + [System.IO.Path]::DirectorySeparatorChar
        if (-not $source.StartsWith($allowedPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'An exported image points outside its bundle.' }
        if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { $ignored++; continue }
        $hash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($byHash.ContainsKey($hash)) { continue }

        $image = $null
        try {
            $image = [System.Drawing.Image]::FromFile($source)
            if ($image.Width -lt 200 -or $image.Height -lt 200) { $ignored++; continue }
            $index = if ($records.Count) { 1 + ($records | Measure-Object -Property Index -Maximum).Maximum } else { 1 }
            $extension = switch ($asset.contentType) { 'image/png' { 'png' } 'image/webp' { 'webp' } default { 'jpg' } }
            $destination = Join-Path $originals ('photo-{0:D3}.{1}' -f [int]$index, $extension)
            # Preserve exact bytes; contact-sheet resizing never changes originals.
            [System.IO.File]::Copy($source, $destination, $false)
            $record = [pscustomobject]@{
                Index = [int]$index
                Hash = $hash
                OriginalPath = $destination
                SourceFile = $source
                Width = $image.Width
                Height = $image.Height
            }
            $records.Add($record)
            $byHash[$hash] = $record
            $added++
        } catch {
            # Unsupported encodings are retained in the browser export and are
            # reported without exposing remote URLs or access parameters.
            $ignored++
            Write-Warning ('Image asset could not be prepared: ' + [System.IO.Path]::GetFileName($source))
        } finally {
            if ($image) { $image.Dispose() }
        }
    }
}

$ordered = @($records | Sort-Object Index)
ConvertTo-Json -InputObject $ordered -Depth 4 | Set-Content -LiteralPath $mapPath -Encoding utf8
$columns = 5
$rows = 4
$perSheet = $columns * $rows
$cellWidth = 220
$cellHeight = 260
$font = [System.Drawing.Font]::new('Segoe UI', 13, [System.Drawing.FontStyle]::Bold)
$brush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(60, 37, 41))
$jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -EQ 'image/jpeg' | Select-Object -First 1
$encoderSettings = [System.Drawing.Imaging.EncoderParameters]::new(1)
$encoderSettings.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [long]90)
$sheets = [System.Collections.Generic.List[string]]::new()
try {
    for ($offset = 0; $offset -lt $ordered.Count; $offset += $perSheet) {
        $sheet = [System.Drawing.Bitmap]::new($columns * $cellWidth, $rows * $cellHeight)
        $graphics = [System.Drawing.Graphics]::FromImage($sheet)
        try {
            $graphics.Clear([System.Drawing.Color]::FromArgb(255, 250, 250))
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            for ($slot = 0; $slot -lt $perSheet -and ($offset + $slot) -lt $ordered.Count; $slot++) {
                $record = $ordered[$offset + $slot]
                $image = [System.Drawing.Image]::FromFile([string]$record.OriginalPath)
                try {
                    $x = ($slot % $columns) * $cellWidth
                    $y = [int][Math]::Floor($slot / $columns) * $cellHeight
                    # Contain the entire frame so screenshots, labels and other
                    # material needing exclusion remain visible during review.
                    $scale = [Math]::Min(($cellWidth - 16) / $image.Width, ($cellHeight - 40) / $image.Height)
                    $width = [int][Math]::Round($image.Width * $scale)
                    $height = [int][Math]::Round($image.Height * $scale)
                    $rectangle = [System.Drawing.Rectangle]::new([int]($x + ($cellWidth - $width) / 2), [int]($y + 8 + (($cellHeight - 40) - $height) / 2), $width, $height)
                    $graphics.DrawImage($image, $rectangle)
                    $graphics.DrawString(('#{0:D3}' -f [int]$record.Index), $font, $brush, [single]($x + 10), [single]($y + $cellHeight - 30))
                } finally { $image.Dispose() }
            }
            $sheetPath = Join-Path $output ('contact-{0:D2}.jpg' -f (1 + [int][Math]::Floor($offset / $perSheet)))
            $sheet.Save($sheetPath, $jpeg, $encoderSettings)
            $sheets.Add($sheetPath)
        } finally {
            $graphics.Dispose()
            $sheet.Dispose()
        }
    }
} finally {
    $encoderSettings.Dispose()
    $brush.Dispose()
    $font.Dispose()
}

[pscustomobject]@{ Total = $ordered.Count; Added = $added; Ignored = $ignored; Map = $mapPath; ContactSheets = @($sheets) } | ConvertTo-Json -Depth 3
