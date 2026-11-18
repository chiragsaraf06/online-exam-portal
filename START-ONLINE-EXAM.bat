@echo off
setlocal
pushd "%~dp0"
if not exist ".env" (
  echo Missing .env. Copy .env.example and set strong credentials first.
  popd
  exit /b 1
)
docker compose -f docker-compose.yml up -d --build
if errorlevel 1 (
  echo Startup failed. Check Docker Desktop and Compose configuration.
  popd
  exit /b 1
)
docker compose -f docker-compose.yml ps
echo Portal: http://localhost:5173
echo First run: docker compose -f docker-compose.yml exec backend npm run create-admin
popd
exit /b 0
