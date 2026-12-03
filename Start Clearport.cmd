@echo off
cd /d "%~dp0"
echo Open http://127.0.0.1:8732 in your browser.
node server.mjs
if errorlevel 1 pause
