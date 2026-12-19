@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "CHECK=import sys,sysconfig; raise SystemExit(sys.version_info[:2] != (3,12) or sysconfig.get_platform() != 'win-amd64')"
set "EXE=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if exist "%EXE%" (
  "%EXE%" -I -B -c "%CHECK%" >nul 2>nul
  if not errorlevel 1 goto run_exe
)
set "EXE=%USERPROFILE%\AppData\Local\Programs\Python\Python312\python.exe"
if exist "%EXE%" (
  "%EXE%" -I -B -c "%CHECK%" >nul 2>nul
  if not errorlevel 1 goto run_exe
)
where.exe /q py.exe
if not errorlevel 1 (
  py -3.12-64 -I -B -c "%CHECK%" >nul 2>nul
  if not errorlevel 1 goto run_launcher
)
echo Python 3.12 x64 was not found. See setup\README.md for the python.org installer.
set "RESULT=1"
goto finish

:run_exe
"%EXE%" -E -s -B -X utf8 "%~dp0portable_setup.py" %*
set "RESULT=%ERRORLEVEL%"
goto finish

:run_launcher
py -3.12-64 -E -s -B -X utf8 "%~dp0portable_setup.py" %*
set "RESULT=%ERRORLEVEL%"

:finish
if "%~2"=="" pause
exit /b %RESULT%
