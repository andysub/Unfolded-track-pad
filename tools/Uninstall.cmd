@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-pc-focus-helper.ps1" -Uninstall %*
