@echo off
rem Opens the public address for the Figma screen. Close this window to take it offline.
ngrok http 127.0.0.1:6080 --traffic-policy-file "%~dp0policy.yml"
