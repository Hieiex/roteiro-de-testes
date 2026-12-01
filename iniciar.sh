#!/usr/bin/env bash
# Roteiro: inicia no Mac/Linux. No Windows, use o iniciar.bat.
cd "$(dirname "$0")" || exit 1
PORT="${PORT:-4173}"
export PORT

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js nao encontrado. Instale a versao LTS em https://nodejs.org e rode de novo."
  exit 1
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
  exit 0
fi
[ "$codigo" -ne 0 ] && exit 1

echo
echo "Abrindo o Roteiro em http://127.0.0.1:$PORT (Ctrl+C para encerrar)"
[ -z "$ROTEIRO_SEM_NAVEGADOR" ] && ( sleep 2; abrir ) >/dev/null 2>&1 &
node servidor.js
