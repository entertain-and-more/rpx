@echo off
setlocal
title RPX v2 - Chronik Studio
cd /d "%~dp0"

if "%PORT%"=="" set "PORT=3000"
set "RPX_URL=http://127.0.0.1:%PORT%"

where bun >NUL 2>&1
if not errorlevel 1 (
    set "HAS_BUN=1"
) else (
    set "HAS_BUN=0"
)

where node >NUL 2>&1
if errorlevel 1 (
    if "%HAS_BUN%"=="0" (
        echo.
        echo [RPX] Neither Bun nor Node.js was found in PATH.
        echo Please install Node.js 20+ (https://nodejs.org) or Bun (https://bun.sh).
        echo.
        pause
        exit /b 1
    )
)

if not exist "node_modules" (
    echo [RPX] Installing dependencies...
    if "%HAS_BUN%"=="1" (
        bun install
    ) else (
        call npm install
    )
    if errorlevel 1 (
        echo [RPX] Dependency installation failed.
        pause
        exit /b 1
    )
)

set "NEED_BUILD=0"
if not exist "dist\index.html" set "NEED_BUILD=1"
if not exist "dist-server\server.mjs" set "NEED_BUILD=1"

if "%NEED_BUILD%"=="1" (
    echo [RPX] Building production bundle (frontend + server)...
    if "%HAS_BUN%"=="1" (
        bun run build
    ) else (
        call npm run build
    )
    if errorlevel 1 (
        echo [RPX] Build failed.
        pause
        exit /b 1
    )
)

set "NODE_ENV=production"
echo [RPX] Starting RPX v2 (Chronik Studio) on %RPX_URL% ...
echo [RPX] Local console opens without extra login; LAN requests require the GM token printed below.

powershell -NoProfile -Command "Start-Job { param($u) for($i=0;$i -lt 30;$i++){ try { $r = Invoke-WebRequest -UseBasicParsing -Uri ($u + '/api/v1/gm/status') -TimeoutSec 1; if($r.StatusCode -eq 200){ Start-Process $u; break } } catch {}; Start-Sleep -Milliseconds 500 } } -ArgumentList '%RPX_URL%' | Out-Null"

where node >NUL 2>&1
if not errorlevel 1 (
    node scripts\run-server.mjs
) else (
    bun run server.ts
)

if errorlevel 1 (
    echo.
    echo [RPX] Server exited with an error.
    pause
)
