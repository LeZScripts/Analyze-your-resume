@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Analyze Your Resume
pushd "%~dp0" || exit /b 1
if not exist "compose.yaml" (
    echo Place this file beside compose.yaml in the project folder.
    goto fail
)
docker compose version >nul 2>&1
if errorlevel 1 (
    echo Install Docker Desktop with Docker Compose v2.
    goto fail
)
docker info >nul 2>&1
if errorlevel 1 (
    echo Start Docker Desktop and wait for the engine to be ready. Then try again.
    goto fail
)
if /i "%~1"=="stop" goto stop
if exist ".env" goto launch
echo Creating local MySQL passwords. Keep .env private and backed up.
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $rng=[Security.Cryptography.RandomNumberGenerator]::Create(); function NewPassword { $b=New-Object byte[] 24; $rng.GetBytes($b); [BitConverter]::ToString($b).Replace('-','') }; $data='MYSQL_PASSWORD='+(NewPassword)+[Environment]::NewLine+'MYSQL_ROOT_PASSWORD='+(NewPassword)+[Environment]::NewLine; $f=[IO.File]::Open('.env',[IO.FileMode]::CreateNew); try { $bytes=[Text.Encoding]::ASCII.GetBytes($data); $f.Write($bytes,0,$bytes.Length) } finally { $f.Dispose(); $rng.Dispose() }"
if errorlevel 1 (
    echo Could not create .env. Check folder permissions and Windows PowerShell.
    goto fail
)
:launch
echo Starting Analyze Your Resume. The first build may take several minutes.
docker compose up --build -d --wait
if errorlevel 1 (
    echo Startup failed. Check port 8000 and the MySQL passwords in .env.
    echo For an existing database, restore its original .env.
    docker compose ps -a
    goto fail
)
echo Open http://127.0.0.1:8000
echo To stop the app later, run "%~nx0" stop from this folder.
start "" "http://127.0.0.1:8000"
goto done
:stop
docker compose down
if errorlevel 1 goto fail
echo App stopped. MySQL data retained.
:done
popd
exit /b 0
:fail
popd
pause
exit /b 1
