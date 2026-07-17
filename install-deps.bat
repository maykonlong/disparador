@echo off
cd /d "%~dp0"
echo Instalando dependencias completas do Postman Dispatcher...
echo.
echo [1/2] Instalando dependencias base (express, cors)...
call npm install
echo.
echo [2/2] Instalando protocolos avancados (gRPC, MQTT)...
call npm install @grpc/grpc-js @grpc/proto-loader mqtt --save
echo.
echo ================================
echo Instalacao concluida!
echo Execute iniciar.bat para rodar.
echo ================================
pause