@echo off
rem Lance le serveur Panki Popote (compile au premier lancement, quelques minutes)
cd /d "%~dp0"
cargo run --release
pause
