@echo off
setlocal
cd /d "%~dp0"
if not exist "work\env\Scripts\python.exe" (
  echo On a new computer, run setup\Setup.cmd from this folder first.
  echo On an installed copy, keep the work folder inside this app.
  pause
  exit /b 1
)
"work\env\Scripts\python.exe" -B -X utf8 "runtime\server.py" %*
if errorlevel 1 pause
