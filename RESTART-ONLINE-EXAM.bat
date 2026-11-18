@echo off
setlocal
pushd "%~dp0"
docker compose -f docker-compose.yml up -d --build --force-recreate backend frontend
set "code=%errorlevel%"
popd
exit /b %code%
