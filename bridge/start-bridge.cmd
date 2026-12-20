@echo off
rem Connects the machine to Bitbucket for every ui/ branch. Keep this window open. Run only one at a time.
"C:\Program Files\Git\bin\bash.exe" "%~dp0sync.sh" "ui/*"
