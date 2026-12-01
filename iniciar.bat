@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Roteiro

rem O servidor sabe que foi aberto por este arquivo: depois de "Atualizar" ele se reinicia sozinho.
set "ROTEIRO_LAUNCHER=1"
if not defined PORT set "PORT=4173"

:inicio
rem ---------- 1. Node.js ----------
where node >nul 2>nul
if not errorlevel 1 goto node_ok

echo Node.js nao encontrado. Tentando instalar automaticamente...
where winget >nul 2>nul
if errorlevel 1 goto node_manual
winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
rem O Node recem instalado ainda nao esta no PATH desta janela.
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>nul
if not errorlevel 1 goto node_ok

:node_manual
echo.
echo Nao consegui instalar o Node.js sozinho.
echo 1. Instale em https://nodejs.org  escolhendo o botao LTS e deixando as opcoes padrao.
echo 2. Feche esta janela e de duplo clique em iniciar.bat de novo.
pause
exit /b 1

:node_ok
node -e "process.exit(Number(process.versions.node.split('.')[0])<20?1:0)"
if errorlevel 1 (
  echo O Node.js desta maquina e antigo. O Roteiro precisa da versao 20 ou mais nova.
  echo Instale a versao LTS em https://nodejs.org e abra este arquivo de novo.
  pause
  exit /b 1
)

rem ---------- 2. Preparar: dependencias, navegador de teste e porta ----------
rem O navegador so e baixado se ainda nao estiver instalado, entao funciona sem internet depois da 1a vez.
node preparar.cjs
if errorlevel 2 goto ja_aberto
if errorlevel 1 (
  pause
  exit /b 1
)

rem ---------- 3. Iniciar ----------
echo.
echo Abrindo o Roteiro em http://127.0.0.1:%PORT%
echo Para encerrar, feche esta janela.
if not defined ROTEIRO_SEM_NAVEGADOR if not defined ROTEIRO_REINICIO start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:%PORT%"

rem Este bloco e lido inteiro antes de rodar, de proposito: a atualizacao pode trocar este arquivo
rem enquanto o servidor esta aberto, e o cmd se perderia se lesse linha a linha do arquivo novo.
(
  node servidor.js
  if errorlevel 75 (
    set "ROTEIRO_REINICIO=1"
    echo.
    echo Reiniciando com a atualizacao...
    goto inicio
  )
  pause
  exit /b 0
)

:ja_aberto
rem O Roteiro ja esta rodando em outra janela: so abre o navegador nele.
if not defined ROTEIRO_SEM_NAVEGADOR start "" "http://127.0.0.1:%PORT%"
exit /b 0
