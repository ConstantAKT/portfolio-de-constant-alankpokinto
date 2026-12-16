@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "VPS=akt@57.131.161.62"
set "DOMAINE=%~1"
if "%DOMAINE%"=="" set "DOMAINE=portfolio.57-131-161-62.sslip.io"
set "DOCS="
if exist documents set "DOCS=documents"
set "COPIE=%TEMP%\portfolio-cle-%RANDOM%%RANDOM%"
set "OPT=-o ConnectTimeout=20"
echo.
echo  Envoi du portfolio vers %VPS%
echo  Adresse : https://%DOMAINE%
echo.
echo  Glisse le fichier de ta cle SSH dans cette fenetre, puis appuie sur Entree.
echo  Si "ssh %VPS%" marche deja sans preciser de cle, appuie juste sur Entree.
echo.
set "CLE="
set /p "CLE=Cle : "
if not defined CLE goto envoi
set "CLE=%CLE:"=%"
if not defined CLE goto envoi
if not exist "%CLE%" goto absente
for %%F in ("%CLE%") do set "EXT=%%~xF"
if /i "%EXT%"==".ppk" goto ppk
if /i "%EXT%"==".pub" goto pub
rem Copie temporaire dans ton profil : ssh refuse une cle lisible par d'autres comptes.
copy /y "%CLE%" "%COPIE%" >nul
if errorlevel 1 goto erreur
set "OPT=%OPT% -o IdentitiesOnly=yes -i "%COPIE%""

:envoi
echo.
echo  Si une phrase secrete ou un mot de passe est demande, rien ne s'affiche
echo  pendant la saisie, c'est normal.
echo.
tar -czf "%TEMP%\portfolio.tgz" index.html assets data/portfolio.json server/server.py server/admin.html deploiement %DOCS%
if errorlevel 1 goto erreur
scp %OPT% "%TEMP%\portfolio.tgz" %VPS%:portfolio.tgz
if errorlevel 1 goto erreur
ssh %OPT% -t %VPS% "rm -rf portfolio-envoi && mkdir portfolio-envoi && tar -xzf portfolio.tgz -C portfolio-envoi && sudo bash portfolio-envoi/deploiement/installer.sh %DOMAINE%"
if errorlevel 1 goto erreur
start "" https://%DOMAINE%
echo.
echo  Termine.
goto fin

:absente
echo.
echo  Fichier introuvable. Relance et glisse la cle dans la fenetre.
goto fin

:ppk
echo.
echo  C'est une cle PuTTY (.ppk). Convertis-la d'abord :
echo  PuTTYgen, bouton Load, puis menu Conversions, Export OpenSSH key.
echo  Relance ensuite ce fichier avec la nouvelle cle.
goto fin

:pub
echo.
echo  C'est la cle publique (.pub). Il faut l'autre fichier, sans .pub a la fin.
goto fin

:erreur
echo.
echo  Le deploiement s'est arrete. Envoie une capture de cette fenetre a Claude.

:fin
if exist "%COPIE%" del /q "%COPIE%"
pause
