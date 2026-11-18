@echo off
setlocal
pushd "%~dp0"
docker compose -f docker-compose.yml stop
set "code=%errorlevel%"
popd
exit /b %code%
