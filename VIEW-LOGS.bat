@echo off
setlocal
pushd "%~dp0"
docker compose -f docker-compose.yml logs -f --tail=100 backend frontend
set "code=%errorlevel%"
popd
exit /b %code%
