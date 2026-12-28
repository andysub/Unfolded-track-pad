@echo off
rem Opens the folder with your apps for the remote, and Windows' list of all apps next to it: drag what you want into the first.
if not exist "%APPDATA%\PC Trackpad\Apps" mkdir "%APPDATA%\PC Trackpad\Apps"
start "" explorer.exe "%APPDATA%\PC Trackpad\Apps"
start "" explorer.exe shell:AppsFolder
