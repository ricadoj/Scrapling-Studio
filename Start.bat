@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
 echo Run Install.bat first.
 pause
 exit /b 1
)
".venv\Scripts\python.exe" -X utf8 Studio\studio.py
if errorlevel 1 (
 echo Check Data\studio.log, then run Install.bat again.
 pause
 exit /b 1
)
