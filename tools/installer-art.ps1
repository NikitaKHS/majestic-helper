# Картинки установщика (NSIS): боковая панель 164x314 (приветствие/финал) и шапка 150x57 (остальные страницы).
# Запуск: powershell -ExecutionPolicy Bypass -File tools\installer-art.ps1
# NSIS понимает только BMP 24 бита — поэтому рисуем System.Drawing, а не берём PNG.
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent
$outDir = Join-Path $root 'src-tauri\windows'
$logo = [System.Drawing.Image]::FromFile((Join-Path $root 'src-tauri\icons\128x128@2x.png'))

function New-Canvas($w, $h) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'; $g.TextRenderingHint = 'AntiAlias'
  return @($bmp, $g)
}
function C($hex, $a = 255) { $c = [System.Drawing.ColorTranslator]::FromHtml($hex); [System.Drawing.Color]::FromArgb($a, $c) }
$orange = C '#ff8a3d'; $pink = C '#ff3d7f'

function Draw-Centered($g, $text, $font, $brush, $w, $y) {
  $sz = $g.MeasureString($text, $font)
  $g.DrawString($text, $font, $brush, [single](($w - $sz.Width) / 2), [single]$y)
  return $sz.Height
}

# ---------- боковая панель 164x314 ----------
$bmp, $g = New-Canvas 164 314
$bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Rectangle 0, 0, 164, 314), (C '#1c1320'), (C '#0c0d13'), 90
$g.FillRectangle($bg, 0, 0, 164, 314)
# мягкое свечение за логотипом
$glow = New-Object System.Drawing.Drawing2D.GraphicsPath
$glow.AddEllipse(-20, -10, 204, 170)
$pgb = New-Object System.Drawing.Drawing2D.PathGradientBrush $glow
$pgb.CenterColor = C '#ff6a5a' 70; $pgb.SurroundColors = @(C '#ff6a5a' 0)
$g.FillPath($pgb, $glow)
$g.DrawImage($logo, 46, 34, 72, 72)
$fTitle = New-Object System.Drawing.Font 'Segoe UI', 15, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$fTitle = New-Object System.Drawing.Font 'Segoe UI', 17, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Rectangle 30, 0, 104, 20), $orange, $pink, 0
$y = 122
$y += Draw-Centered $g 'MAJESTIC' $fTitle $grad 164 $y
$y += Draw-Centered $g 'HELPER' $fTitle ([System.Drawing.Brushes]::White) 164 ($y - 4)
$fSub = New-Object System.Drawing.Font 'Segoe UI', 10, ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
$sub = New-Object System.Drawing.SolidBrush (C '#b9bdcc')
$y = 168
foreach ($line in @('Помощник для госструктур', 'Majestic RP', 'Server ORLANDO')) { $y += (Draw-Centered $g $line $fSub $sub 164 $y) - 1 }
# полоска-акцент
$g.FillRectangle((New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Rectangle 52, 0, 60, 3), $orange, $pink, 0), 52, 216, 60, 3)
$fNote = New-Object System.Drawing.Font 'Segoe UI', 9, ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
$muted = New-Object System.Drawing.SolidBrush (C '#7d8194')
$fmt = New-Object System.Drawing.StringFormat; $fmt.Alignment = 'Center'
$g.DrawString("Законы, памятки, чек-лист`nзадержания и тренажёр`nпрямо поверх игры", $fNote, $sub, (New-Object System.Drawing.RectangleF 6, 226, 152, 40), $fmt)
$g.DrawString("Неофициальный проект.`nНе связан с администрацией`nMajestic RP.", $fNote, $muted, (New-Object System.Drawing.RectangleF 6, 274, 152, 38), $fmt)
$bmp.Save((Join-Path $outDir 'installer-sidebar.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$bmp.Save((Join-Path $outDir 'installer-sidebar.preview.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()

# ---------- шапка 150x57 (на белом фоне страниц установщика) ----------
$bmp, $g = New-Canvas 150 57
$g.Clear([System.Drawing.Color]::White)
$g.DrawImage($logo, 8, 10, 37, 37)
$fH = New-Object System.Drawing.Font 'Segoe UI', 14, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$gradH = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Rectangle 52, 0, 80, 20), $orange, $pink, 0
$g.DrawString('MAJESTIC', $fH, $gradH, 50, 10)
$g.DrawString('HELPER', $fH, (New-Object System.Drawing.SolidBrush (C '#1c1d24')), 50, 27)
$bmp.Save((Join-Path $outDir 'installer-header.bmp'), [System.Drawing.Imaging.ImageFormat]::Bmp)
$bmp.Save((Join-Path $outDir 'installer-header.preview.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose(); $logo.Dispose()
'ok'
