@echo off
echo Setting ANDROID_HOME for this session...
set ANDROID_HOME=C:\Users\%USERNAME%\AppData\Local\Android\Sdk
set PATH=%PATH%;%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\emulator
echo Done. Now run: npm start
echo.
echo If this path is wrong, open Android Studio ^> Settings ^> Android SDK
echo and copy the SDK location shown there.
