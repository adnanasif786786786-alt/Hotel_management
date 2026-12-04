@echo off
REM Compile and run the Hotel Reservation System.
REM Requires: JDK 17+ on PATH, MySQL running (XAMPP), lib\mysql-connector-j-8.4.0.jar

if not exist bin mkdir bin

javac -encoding UTF-8 -cp "lib\*" -d bin src\*.java
if errorlevel 1 (
    echo.
    echo Compile error. Upar ka error dekhein.
    pause
    exit /b 1
)

java -cp "bin;lib\*;." Main
pause
