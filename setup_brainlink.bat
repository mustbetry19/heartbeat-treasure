@echo off
cd /d "%~dp0"
py -3 -c "import sys;sys.exit(0 if sys.version_info >= (3,11) else 1)"
if errorlevel 1 (
  echo Python 3.11 or newer is required. Install Python, then retry.
  pause
  exit /b 1
)
if not exist ".brainlink-venv\Scripts\python.exe" py -3 -m venv .brainlink-venv
if errorlevel 1 goto failed
.brainlink-venv\Scripts\python.exe -m pip install -r tools\brainlink-requirements.txt
if errorlevel 1 goto failed
echo Ready. Close the course BrainLink app, then run start_brainlink_com4.bat.
pause
exit /b 0
:failed
echo Setup failed. Keep this window open and report the error text.
pause
exit /b 1
