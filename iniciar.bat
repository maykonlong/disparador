@echo off
cd /d "%~dp0"
title Disparador Curl - Servidor
echo ===================================================
echo   INICIANDO DISPARADOR DE CURL
echo ===================================================
echo.

:: Verifica se node esta instalado
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERRO] O Node.js nao esta configurado no PATH do seu sistema.
  echo Por favor, instale o Node.js antes de continuar.
  echo.
  pause
  exit /b 1
)

echo [1/3] Liberando a porta 3000 se estiver ocupada...
node kill-port.js 3000
echo.

if not exist node_modules (
  echo [2/3] Instalando dependencias do projeto com npm install...
  call npm install
) else (
  echo [2/3] Dependencias ja instaladas.
)
echo.

echo [3/3] Iniciando o servidor Node.js...
echo O painel sera aberto automaticamente no seu navegador.
echo.

:: Abre o navegador padrao no 127.0.0.1:3000 apos 2 segundos usando ping de atraso
start "" cmd /c "ping 127.0.0.1 -n 3 >nul && start http://127.0.0.1:3000"

node server.js
pause

