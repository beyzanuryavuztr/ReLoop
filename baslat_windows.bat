@echo off
REM ============================================================================
REM  ReLoop - Windows BASLATICI  (CIFT TIKLA calisir; komut yazmak YOK)
REM  Python bulur -> sanal ortam kurar -> bagimliliklari yukler ->
REM  bos port bulur -> backend'i baslatir -> tarayicida arayuzu acar.
REM  Kapatmak icin bu pencereyi kapatin.
REM
REM  NOT: %errorlevel% parantezli bloklarin ICINDE kullanilmaz (blok okunurken
REM  bir kez acilir ve yanlis deger verir). Bu yuzden akis goto ile kuruldu.
REM ============================================================================
setlocal
cd /d "%~dp0"
REM Turkce Windows'ta pip/Python dosyalari cp1254 ile okumasin:
set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8
echo ReLoop klasoru: %CD%

REM --- Python bul: py -> python -> python3 ---
set PY=
where py >nul 2>&1
if not errorlevel 1 set PY=py
if defined PY goto :py_ok
where python >nul 2>&1
if not errorlevel 1 set PY=python
if defined PY goto :py_ok
where python3 >nul 2>&1
if not errorlevel 1 set PY=python3
if defined PY goto :py_ok
echo.
echo   HATA: Python bulunamadi.
echo   Kur:  https://www.python.org/downloads/   ^(kurulumda "Add Python to PATH" isaretleyin^)
echo.
pause
exit /b 1

:py_ok
%PY% --version
cd backend

REM --- Sanal ortam (ilk acilista bir kez) ---
if exist ".venv\Scripts\python.exe" goto :venv_ok
echo.
echo ^>^> Ilk kurulum: sanal ortam olusturuluyor ^(bir kez^)...
%PY% -m venv .venv
if errorlevel 1 goto :venv_fail
:venv_ok
set VENV_PY=.venv\Scripts\python.exe

REM --- Bagimliliklar (kurulu degilse yukle) ---
"%VENV_PY%" -c "import fastapi, uvicorn, sqlalchemy, reportlab, qrcode, numpy" >nul 2>&1
if not errorlevel 1 goto :deps_ok
echo ^>^> Bagimliliklar yukleniyor ^(bir kez, ~1-2 dk^)...
"%VENV_PY%" -m pip install --upgrade pip >nul 2>&1
"%VENV_PY%" -m pip install -r requirements.txt
if errorlevel 1 goto :deps_fail
:deps_ok

REM --- Bos port bul (8000 doluysa 8001...) ---
set PORT=8000
for /f %%p in ('"%VENV_PY%" find_port.py') do set PORT=%%p
set URL=http://127.0.0.1:%PORT%/app

REM Demo modu: arayuzdeki "Demoyu sifirla" sunucudaki ornek veriyi de yeniler
set RELOOP_DEMO_MODE=true
set HOST=127.0.0.1
if /i "%~1"=="stant" goto :stand
goto :run

:stand
REM --- STANT MODU: ayni Wi-Fi'daki telefonlar QR ile pasaportu acabilsin ---
set HOST=0.0.0.0
set LANIP=127.0.0.1
for /f %%i in ('"%VENV_PY%" lan_ip.py') do set LANIP=%%i
set RELOOP_PUBLIC_BASE_URL=http://%LANIP%:%PORT%
echo.
echo ======================================================================
echo   STANT MODU / STAND MODE
echo   Telefonlar ayni Wi-Fi'da olmali. Phones must be on the same Wi-Fi.
echo   QR adresi / QR address:  %RELOOP_PUBLIC_BASE_URL%
echo   Windows Guvenlik Duvari sorarsa: "Ozel aglar" icin IZIN VERIN.
echo   If Windows Firewall asks: ALLOW access on private networks.
echo ======================================================================

:run
echo.
echo ^>^> Backend baslatiliyor...
echo ^>^> Arayuz:  %URL%
echo ^>^> Swagger: http://127.0.0.1:%PORT%/docs
echo.

REM Tarayiciyi birkac saniye sonra ac
start "" cmd /c "timeout /t 4 >nul & start %URL%"

REM Backend'i baslat (bu pencerede calisir; kapatmak icin pencereyi kapatin)
"%VENV_PY%" -m uvicorn app.main:app --host %HOST% --port %PORT%
pause
exit /b 0

:venv_fail
echo.
echo   Sanal ortam kurulamadi. backend\.venv klasorunu silip tekrar deneyin.
pause
exit /b 1

:deps_fail
echo.
echo   Bagimliliklar yuklenemedi ^(internet baglantisini kontrol edin^).
pause
exit /b 1
