@echo off
title BP Travel Tools — Local Fast Server (http://localhost:8090)
cd /d "%~dp0"
echo =========================================================
echo   BP TRAVEL TOOLS — LOCAL FAST PORTAL (PdaNet Safe!)
echo   Opening http://localhost:8090 in your browser...
echo   (Uses the exact same live Firebase Auth & Cloud DB!)
echo =========================================================
start "" "http://localhost:8090/"
python -m http.server 8090 --bind 127.0.0.1
pause
