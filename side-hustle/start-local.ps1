# Run from this repository's side-hustle folder. No public tunnel, no API key.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
foreach ($command in @('node', 'npm.cmd', 'ollama')) {
    if (-not (Get-Command $command -ErrorAction SilentlyContinue)) {
        throw "Install $command and reopen PowerShell before starting."
    }
}
$ollamaProcess = $null
try {
    try {
        Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 3 | Out-Null
    } catch {
        Write-Host 'Starting Ollama on this device...'
        $env:OLLAMA_HOST = '127.0.0.1:11434'
        $ollamaProcess = Start-Process -FilePath 'ollama' -ArgumentList 'serve' -PassThru -NoNewWindow
        $ready = $false
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Seconds 1
            try { Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2 | Out-Null; $ready = $true; break } catch {}
        }
        if (-not $ready) { throw 'Ollama did not start. Open the Ollama app and run ollama list.' }
    }
    if (-not (Test-Path 'node_modules/.bin/vite.cmd')) {
        npm.cmd install --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
    }
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Website build failed.' }
    $env:SIDE_HUSTLE_LOCAL = '1'
    $env:PORT = '3000'
    Write-Host 'Open http://127.0.0.1:3000 in your browser. Keep this window open.'
    Write-Host 'Settings -> Local device -> Connect to local models.'
    node server/index.mjs
} finally {
    if ($ollamaProcess -and -not $ollamaProcess.HasExited) {
        Stop-Process -Id $ollamaProcess.Id -ErrorAction SilentlyContinue
    }
}
