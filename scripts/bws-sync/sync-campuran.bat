@echo off
title Bridgemate Auto-Sync - PASANGAN CAMPURAN (8-10 Januari 2027)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0bws-sync.ps1" -EventId campuran -BwsPath "%~1"
pause
