@echo off
title AWS Cloud Practitioner Path - servidor (feche esta janela para parar)
cd /d "%~dp0app"
start "" http://localhost:8010
python -m http.server 8010
pause
