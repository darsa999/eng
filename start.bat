@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
if not exist .env copy .env.example .env >nul
start "" http://localhost:5173
node server.mjs
pause
