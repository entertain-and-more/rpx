@echo off
setlocal
title RPX v2 - Chronik Studio
cd /d "%~dp0"

rem Uses labels instead of ( ) blocks: a closing bracket inside an echo ends a block early.

if "%PORT%"=="" set "PORT=3000"
set "RPX_URL=http://127.0.0.1:%PORT%"
set "NODE_ENV="

set "RUNTIME=node"
set "INSTALL_CMD=call npm install"
set "BUILD_CMD=call npm run build"

where bun >NUL 2>&1
if errorlevel 1 goto check_node
set "INSTALL_CMD=call bun install"
set "BUILD_CMD=call bun run build"
where node >NUL 2>&1
if not errorlevel 1 goto prepare
set "RUNTIME=bun"
set "BUILD_CMD=call bun run --bun build"
goto prepare

:check_node
where node >NUL 2>&1
if not errorlevel 1 goto prepare
echo.
echo [RPX] Neither Bun nor Node.js was found in PATH.
echo Please install Node.js 22+ (https://nodejs.org) or Bun (https://bun.sh).
echo.
pause
exit /b 1

:prepare
%RUNTIME% scripts\setup-state.mjs check install
if not errorlevel 1 goto build
echo [RPX] Installing dependencies...
%INSTALL_CMD%
if errorlevel 1 goto install_failed
%RUNTIME% scripts\setup-state.mjs mark install

:build
%RUNTIME% scripts\setup-state.mjs check build
if not errorlevel 1 goto run
echo [RPX] Building production bundle (frontend + server)...
%BUILD_CMD%
if errorlevel 1 goto build_failed
%RUNTIME% scripts\setup-state.mjs mark build

:run
set "NODE_ENV=production"
echo [RPX] Starting RPX v2 (Chronik Studio) on %RPX_URL% ...
echo [RPX] Local console opens without extra login; LAN requests require the GM token printed below.

if "%RPX_NO_BROWSER%"=="1" goto serve
start "" /b powershell -NoProfile -Command "for ($i = 0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri ($env:RPX_URL + '/api/v1/gm/status') -TimeoutSec 1; if ($r.StatusCode -eq 200) { Start-Process $env:RPX_URL; break } } catch {}; Start-Sleep -Milliseconds 500 }"

:serve
if "%RUNTIME%"=="node" node scripts\run-server.mjs
if "%RUNTIME%"=="bun" bun run server.ts
if not errorlevel 1 exit /b 0
echo.
echo [RPX] Server exited with an error.
pause
exit /b 1

:install_failed
echo [RPX] Dependency installation failed.
pause
exit /b 1

:build_failed
echo [RPX] Build failed.
pause
exit /b 1
