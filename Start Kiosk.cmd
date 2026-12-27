@echo off
cd /d "%~dp0"
if not exist "node_modules\@vladmandic\face-api\dist\face-api.js" call npm ci
if not exist "node_modules\node-id3\index.js" call npm ci
if exist "node_modules\electron\dist\electron.exe" (
  start "" "node_modules\electron\dist\electron.exe" .
  exit /b
)

if not exist "node_modules\electron\cli.js" call npm ci
if exist "node_modules\electron\cli.js" call npm start
if errorlevel 1 pause
