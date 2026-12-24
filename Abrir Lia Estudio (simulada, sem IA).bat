@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Instale o Node.js 20 ou mais novo: https://nodejs.org & pause & exit /b)
if not exist node_modules (echo Instalando dependencias... & call npm install --silent)
node src\servidor.js --estudio --simulada --abrir
pause
