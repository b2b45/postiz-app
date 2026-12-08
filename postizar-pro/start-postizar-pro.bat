@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 22 or newer is required. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)
if not exist .env (
  copy /Y .env.example .env >nul
  echo Created .env from .env.example. Mock mode is on, so you can look around without keys.
)
if not exist data mkdir data
echo Starting PostiZar Pro at http://127.0.0.1:4420
node --experimental-sqlite src/index.ts
if errorlevel 1 pause
