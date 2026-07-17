@echo off
cd /d "%~dp0"
title Disparador Curl - Parar
echo ===================================================
echo   PARANDO DISPARADOR DE CURL
echo ===================================================
echo.

echo Parando o servidor rodando na porta 3000...
node kill-port.js 3000

echo.
echo Servidor parado com sucesso.
ping 127.0.0.1 -n 3 >nul

