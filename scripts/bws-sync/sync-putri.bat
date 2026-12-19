@echo off
title Bridgemate Auto-Sync - PASANGAN PUTRI (Seleksi Pra PON Jatim 2026)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0bws-sync.ps1" -EventId putri -BwsPath "%~1"
pause
