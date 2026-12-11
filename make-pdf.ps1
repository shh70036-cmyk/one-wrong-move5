# Builds ONE-WRONG-MOVE-submission.pdf from submission.html using Microsoft Edge (already on Windows).
# 1) Open submission.html in a text editor and replace [YOUR NAME] and [PASTE GAME LINK] (it appears twice).
# 2) Run:  powershell -ExecutionPolicy Bypass -File make-pdf.ps1
$edge = @("C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", "C:\Program Files\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { Write-Host "Microsoft Edge not found. Open submission.html in Chrome/Edge and use Print > Save as PDF (A4, margins None, background graphics ON)."; exit 1 }
$html = Join-Path $PSScriptRoot "submission.html"
$pdf = Join-Path $PSScriptRoot "ONE-WRONG-MOVE-submission.pdf"
$url = "file:///" + ($html -replace "\\", "/")
& $edge --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=15000 "--print-to-pdf=$pdf" $url | Out-Null
Start-Sleep -Seconds 2
if (Test-Path $pdf) { Write-Host "PDF written: $pdf" } else { Write-Host "PDF was not created." }
