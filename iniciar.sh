#!/usr/bin/env bash
# Roteiro: inicia no Mac/Linux. No Windows, use o iniciar.bat.
# Tudo fica dentro de uma funcao, de proposito: a atualizacao pode trocar este arquivo enquanto o
# servidor esta aberto, e o bash se perderia se lesse linha a linha do arquivo novo.
principal() {
  local dir self abrir codigo
  dir="$(cd "$(dirname "$0")" && pwd)" || return 1
  self="$dir/$(basename "$0")"
  cd "$dir" || return 1
  export PORT="${PORT:-4173}"
  export ROTEIRO_LAUNCHER=1   # depois de "Atualizar" o servidor se reinicia sozinho

  if ! command -v node >/dev/null 2>&1; then
    echo "Node.js nao encontrado. Instale a versao LTS em https://nodejs.org e rode de novo."
    return 1
  fi

  abrir() {
    if command -v open >/dev/null 2>&1; then open "http://127.0.0.1:$PORT"
    elif command -v xdg-open >/dev/null 2>&1; then xdg-open "http://127.0.0.1:$PORT"
    fi
  }

  # Confere o Node, a porta, as dependencias e o navegador de teste (so baixa se faltar).
  node preparar.cjs
  codigo=$?
  if [ "$codigo" -eq 2 ]; then
    # Ja esta aberto em outra janela: so abre o navegador nele.
    [ -z "$ROTEIRO_SEM_NAVEGADOR" ] && abrir >/dev/null 2>&1
    return 0
  fi
  [ "$codigo" -ne 0 ] && return 1

  echo
  echo "Abrindo o Roteiro em http://127.0.0.1:$PORT (Ctrl+C para encerrar)"
  [ -z "$ROTEIRO_SEM_NAVEGADOR" ] && [ -z "$ROTEIRO_REINICIO" ] && ( sleep 2; abrir ) >/dev/null 2>&1 &
  node servidor.js
  if [ $? -eq 75 ]; then
    echo
    echo "Reiniciando com a atualizacao..."
    ROTEIRO_REINICIO=1 exec bash "$self"
  fi
}
principal "$@"; exit $?
