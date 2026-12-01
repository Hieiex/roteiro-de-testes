#!/usr/bin/env bash
# Atualiza o Roteiro para a versao mais nova (Mac/Linux). No Windows, use o atualizar.bat.
atualizar() {
  cd "$(dirname "$0")" || return 1
  if ! command -v node >/dev/null 2>&1; then
    echo "Node.js nao encontrado. Rode ./iniciar.sh primeiro, ou instale em https://nodejs.org."
    return 1
  fi
  node atualizar.cjs || return 1
  echo
  echo "Se o Roteiro estiver aberto em outra janela, feche-a e abra de novo com ./iniciar.sh."
}
atualizar "$@"; exit $?
