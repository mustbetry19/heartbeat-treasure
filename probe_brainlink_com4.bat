@echo off
cd /d "%~dp0"
if not exist ".brainlink-venv\Scripts\python.exe" (
  echo Run setup_brainlink.bat first.
  pause
  exit /b 1
)
.brainlink-venv\Scripts\python.exe tools\brainlink_live.py --port COM4 --baud 115200 --probe-seconds 20
pause
