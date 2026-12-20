@echo off
rem Shows what Claude is doing, live. Closing this window does not stop the machine.
chcp 65001 >nul
docker cp "%~dp0show-claude.py" ui-machine-builder-1:/tmp/show-claude.py >nul
docker exec -it ui-machine-builder-1 python3 -u /tmp/show-claude.py %*
