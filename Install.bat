@echo off
setlocal
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" goto install
echo [1/3] Creating a project-local Python environment...
py -3 -c "import sys; sys.exit(sys.version_info < (3,10))" >nul 2>&1
if errorlevel 1 goto fallback
py -3 -m venv .venv
if errorlevel 1 goto failed
goto install
:fallback
python -c "import sys; sys.exit(sys.version_info < (3,10))" >nul 2>&1
if errorlevel 1 goto missing
python -m venv .venv
if errorlevel 1 goto failed
:install
echo [2/3] Installing dependencies from PyPI...
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto failed
".venv\Scripts\python.exe" -m pip check
if errorlevel 1 goto failed
echo [3/3] Checking local examples and Microsoft Edge...
".venv\Scripts\python.exe" -X utf8 -m unittest discover -s tests
if errorlevel 1 goto failed
echo Ready. Double-click Start.bat to launch Scrapling Studio.
if /I not "%~1"=="--quiet" pause
exit /b 0
:missing
echo Install Python 3.10 or later from python.org and add Python to PATH.
:failed
echo Setup did not finish. Check Python, Edge and the network, then try again.
if /I not "%~1"=="--quiet" pause
exit /b 1
