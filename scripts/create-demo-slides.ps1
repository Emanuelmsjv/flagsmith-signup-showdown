param(
  [string]$FFmpeg = "C:\Users\melwi\AppData\Local\Temp\opencode\ffmpeg-tools\node_modules\ffmpeg-static\ffmpeg.exe"
)

Add-Type -AssemblyName System.Drawing

$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$slideDir = Join-Path $root "demo\video\slides"
$outputVideo = Join-Path $root "demo\signup-showdown-demo.mp4"
New-Item -ItemType Directory -Force -Path $slideDir | Out-Null

$ink = [System.Drawing.Color]::FromArgb(18, 18, 18)
$paper = [System.Drawing.Color]::FromArgb(245, 240, 232)
$muted = [System.Drawing.Color]::FromArgb(150, 150, 150)
$coral = [System.Drawing.Color]::FromArgb(246, 95, 78)
$amber = [System.Drawing.Color]::FromArgb(239, 183, 92)
$width = 1280
$height = 720

function New-Canvas {
  $bitmap = New-Object System.Drawing.Bitmap($width, $height)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.Clear($ink)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  return @{ Bitmap = $bitmap; Graphics = $graphics }
}

function Draw-Grid($graphics) {
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(26, 26, 26), 1)
  for ($x = 40; $x -lt $width; $x += 40) { $graphics.DrawLine($pen, $x, 0, $x, $height) }
  for ($y = 40; $y -lt $height; $y += 40) { $graphics.DrawLine($pen, 0, $y, $width, $y) }
  $pen.Dispose()
}

function Draw-Section($graphics, $label) {
  $font = New-Object System.Drawing.Font("Segoe UI", 15, [System.Drawing.FontStyle]::Bold)
  $brush = New-Object System.Drawing.SolidBrush($coral)
  $graphics.DrawString($label, $font, $brush, 70, 52)
  $font.Dispose()
  $brush.Dispose()
}

function Draw-Wrapped($graphics, $text, $font, $color, $x, $y, $w, $h) {
  $brush = New-Object System.Drawing.SolidBrush($color)
  $format = New-Object System.Drawing.StringFormat
  $format.Trimming = [System.Drawing.StringTrimming]::Word
  $rect = New-Object System.Drawing.RectangleF($x, $y, $w, $h)
  $graphics.DrawString($text, $font, $brush, $rect, $format)
  $brush.Dispose()
  $format.Dispose()
}

function Save-Slide($canvas, $name) {
  $path = Join-Path $slideDir $name
  $canvas.Bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $canvas.Graphics.Dispose()
  $canvas.Bitmap.Dispose()
  return $path
}

function New-TextSlide($name, $section, $title, $body, $footer) {
  $canvas = New-Canvas
  Draw-Grid $canvas.Graphics
  Draw-Section $canvas.Graphics $section

  $titleFont = New-Object System.Drawing.Font("Georgia", 54, [System.Drawing.FontStyle]::Italic, [System.Drawing.GraphicsUnit]::Pixel)
  Draw-Wrapped $canvas.Graphics $title $titleFont $paper 70 110 1140 180
  $titleFont.Dispose()

  $bodyFont = New-Object System.Drawing.Font("Consolas", 20, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  Draw-Wrapped $canvas.Graphics $body $bodyFont $amber 70 330 1140 260
  $bodyFont.Dispose()

  $footerFont = New-Object System.Drawing.Font("Segoe UI", 15, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  Draw-Wrapped $canvas.Graphics $footer $footerFont $muted 70 640 1140 40
  $footerFont.Dispose()

  return Save-Slide $canvas $name
}

function New-ScreenshotSlide($name, $section, $source, $title, $caption) {
  $canvas = New-Canvas
  Draw-Grid $canvas.Graphics
  Draw-Section $canvas.Graphics $section

  $image = [System.Drawing.Image]::FromFile($source)
  $maxW = 1140
  $maxH = 470
  $scale = [Math]::Min($maxW / $image.Width, $maxH / $image.Height)
  $w = [int]($image.Width * $scale)
  $h = [int]($image.Height * $scale)
  $x = [int](($width - $w) / 2)
  $y = 100
  $canvas.Graphics.DrawImage($image, $x, $y, $w, $h)
  $image.Dispose()

  $border = New-Object System.Drawing.Pen($coral, 2)
  $canvas.Graphics.DrawRectangle($border, $x, $y, $w, $h)
  $border.Dispose()

  $titleFont = New-Object System.Drawing.Font("Georgia", 30, [System.Drawing.FontStyle]::Italic, [System.Drawing.GraphicsUnit]::Pixel)
  Draw-Wrapped $canvas.Graphics $title $titleFont $paper 70 585 1140 50
  $titleFont.Dispose()

  $captionFont = New-Object System.Drawing.Font("Consolas", 17, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  Draw-Wrapped $canvas.Graphics $caption $captionFont $muted 70 635 1140 55
  $captionFont.Dispose()

  return Save-Slide $canvas $name
}

$slides = @()
$slides += New-TextSlide "slide-00.png" "FLAGSMITH EXPERIMENTATION HACKATHON" "Signup Showdown." "One experiment I actually ran.`nThree hackathon tracks.`nNo fake significance." "Built by Melwin Siril Joel  |  Track 01 experiment  |  Track 02 agent tool  |  Track 04 Agent Skill"
$slides += New-TextSlide "slide-01.png" "TRACK 01 / MY HYPOTHESIS" "Does annual first win?" "Flag: pricing_variant  (control / annual_first)`nMetric: plan_selected  (occurrence, up)`nExperiment 1674  |  100% rollout  |  50 / 50 split" "I let Flagsmith own assignment, exposure tracking, and conversion events."
$slides += New-ScreenshotSlide "slide-02.png" "LIVE ASSIGNMENT" (Join-Path $root "demo\assets\hero.png") "The UI follows the flag." "I keep the visitor ID stable -> identify() -> getExperimentFlag('pricing_variant') -> real exposure."
$slides += New-TextSlide "slide-03.png" "INSTRUMENTATION" "One identity, two events." "I call trackExposureEvent('pricing_variant', { identifier })`nI call trackEvent('plan_selected', { identifier, value: 1 })`nThen I call await client.flushEvents()" "I join the conversion to the same identity that received the exposure."
$slides += New-ScreenshotSlide "slide-04.png" "SIMULATED TRAFFIC" (Join-Path $root "demo\assets\traffic.png") "No real users needed." "I generate fresh identities -> Flagsmith assigns -> I simulate the outcome. Events return HTTP 202."
$slides += New-TextSlide "slide-05.png" "TRACK 02 / AI AGENT TOOL" "I built a tool, not theatre." "agent status    -> I read only`nagent evaluate  -> I resolve variants`nagent propose   -> I write a local proposal`nagent apply     -> needs --approve I_APPROVE" "I refuse stale proposals and missing human approval."
$slides += New-ScreenshotSlide "slide-06.png" "HUMAN APPROVAL GATE" (Join-Path $root "demo\assets\approval.png") "A person presses pause." "I require the typed phrase PAUSE and a server control token.`nI tested the wrong phrase; it was rejected."
$slides += New-TextSlide "slide-07.png" "RESULTS & NEXT STEP" "Honest results." "After 116 identities: annual_first +64.4% lift, 94% chance to win.`n95% interval -16.1% to 144.9%, so I do not claim certainty." "I show the interval, not a fabricated winner. Repo links are in the README."

$durations = @(7, 7, 7, 6, 7, 7, 7, 7)
$concatPath = Join-Path $slideDir "concat.txt"
$lines = @()
for ($i = 0; $i -lt $slides.Count; $i++) {
  $lines += "file '$([System.IO.Path]::GetFileName($slides[$i]))'"
  $lines += "duration $($durations[$i])"
}
$lines += "file '$([System.IO.Path]::GetFileName($slides[$slides.Count - 1]))'"
[System.IO.File]::WriteAllLines($concatPath, $lines)

if (-not (Test-Path $FFmpeg)) { throw "FFmpeg not found at $FFmpeg" }
& $FFmpeg -y -f concat -safe 0 -i $concatPath -vf "fps=30,format=yuv420p" -c:v libx264 -preset medium -crf 22 -movflags +faststart $outputVideo 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed with exit code $LASTEXITCODE" }

Get-Item $outputVideo | Select-Object FullName, Length | Format-List
