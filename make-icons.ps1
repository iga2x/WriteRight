Add-Type -AssemblyName System.Drawing
$dir = Join-Path $PSScriptRoot 'icons'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
foreach ($size in 16, 32, 48, 128) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.Clear([System.Drawing.Color]::Transparent)
  $green = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 21, 195, 154))
  $g.FillEllipse($green, 0, 0, $size - 1, $size - 1)
  $font = New-Object System.Drawing.Font 'Segoe UI', ([single]($size * 0.52)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat
  $fmt.Alignment = 'Center'; $fmt.LineAlignment = 'Center'
  $rect = New-Object System.Drawing.RectangleF 0, ([single]($size * 0.03)), $size, $size
  $g.DrawString('W', $font, [System.Drawing.Brushes]::White, $rect, $fmt)
  if ($size -ge 32) {
    $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(230, 255, 255, 255)), ([single][Math]::Max(1.5, $size * 0.045))
    $y = $size * 0.78
    $g.DrawLine($pen, [single]($size * 0.3), [single]$y, [single]($size * 0.7), [single]$y)
  }
  $bmp.Save((Join-Path $dir "icon$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
Get-ChildItem $dir | Select-Object Name, Length
