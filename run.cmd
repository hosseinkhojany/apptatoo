@echo off
where node >nul 2>nul || (echo Node.js is required: https://nodejs.org & pause & exit /b 1)
node "%~dp0tools\run.mjs" %*
if errorlevel 1 pause
