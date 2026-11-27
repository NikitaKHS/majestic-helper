# Логотип → logo.png 1024x1024 с прозрачными углами (для tauri icon и шапки программы).
# Запуск: powershell -ExecutionPolicy Bypass -File tools\logo.ps1 <исходник .webp/.png/.jpg>
param([Parameter(Mandatory)][string]$Src)
Add-Type -AssemblyName PresentationCore, WindowsBase, System.Drawing
$root = Split-Path $PSScriptRoot -Parent

# 1) декодируем исходник через WIC (умеет WebP, если в Windows есть расширение WebP)
$fs = [IO.File]::OpenRead($Src)
$dec = [Windows.Media.Imaging.BitmapDecoder]::Create($fs, 'PreservePixelFormat', 'OnLoad')
$enc = New-Object Windows.Media.Imaging.PngBitmapEncoder
$enc.Frames.Add($dec.Frames[0])
$ms = New-Object IO.MemoryStream
$enc.Save($ms); $fs.Close()
$ms.Position = 0
$img = [System.Drawing.Image]::FromStream($ms)

# 2) обрезаем по скруглённому квадрату: снаружи — прозрачно (у исходника там белый фон)
$N = 1024
$out = New-Object System.Drawing.Bitmap $N, $N, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($out)
$g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
$g.Clear([System.Drawing.Color]::Transparent)
# квадрат исходника занимает почти всю картинку; чуть утапливаем край, чтобы не захватить белую кайму
$inset = [int]($N * 0.012); $r = [int]($N * 0.205); $s = $N - 2 * $inset
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddArc($inset, $inset, 2 * $r, 2 * $r, 180, 90)
$path.AddArc($inset + $s - 2 * $r, $inset, 2 * $r, 2 * $r, 270, 90)
$path.AddArc($inset + $s - 2 * $r, $inset + $s - 2 * $r, 2 * $r, 2 * $r, 0, 90)
$path.AddArc($inset, $inset + $s - 2 * $r, 2 * $r, 2 * $r, 90, 90)
$path.CloseFigure()
$scaled = New-Object System.Drawing.Bitmap $img, $N, $N
$brush = New-Object System.Drawing.TextureBrush $scaled
$g.FillPath($brush, $path)
$dst = Join-Path $root 'logo.png'
$out.Save($dst, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $out.Dispose(); $scaled.Dispose(); $img.Dispose()
"ok: $dst"
