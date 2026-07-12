@echo off
echo ========================================
echo   Hermes Desktop - Build Script
echo ========================================
echo.

set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
set CSC_IDENTITY_AUTO_DISCOVERY=false

echo [1/2] Building Vite frontend...
call npx vite build
if %errorlevel% neq 0 (
    echo ERROR: Vite build failed!
    exit /b %errorlevel%
)
echo OK

echo.
echo [2/2] Building Windows packages...
call npx electron-builder --win --config.win.signAndEditExecutable=false
if %errorlevel% neq 0 (
    echo ERROR: Electron build failed!
    exit /b %errorlevel%
)

echo.
echo ========================================
echo   Build complete! Output in .\release\
echo ========================================
echo.
echo Files:
dir /b release\*.exe 2>nul
echo.
echo   - Hermes Desktop Setup 1.0.0.exe  (NSIS Installer)
echo   - Hermes Desktop 1.0.0.exe        (Portable, no install needed)
echo.
echo To run without installing, just double-click the portable exe.
pause
