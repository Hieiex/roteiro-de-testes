@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Atualizar o Roteiro

rem Bloco lido inteiro antes de rodar: a atualizacao pode trocar este proprio arquivo.
(
  where node >nul 2>nul
  if errorlevel 1 (
    echo Node.js nao encontrado. De duplo clique em iniciar.bat primeiro, ele instala o que falta.
    pause
    exit /b 1
  )
  echo Atualizando o Roteiro...
  echo.
  node atualizar.cjs
  echo.
  echo Se o Roteiro estiver aberto em outra janela, feche-a e abra de novo com iniciar.bat.
  pause
  exit /b 0
)
