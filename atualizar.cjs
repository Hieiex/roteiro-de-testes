'use strict';
// Atualiza o Roteiro para a versão mais nova do GitHub (usado pelo botão "Atualizar", por atualizar.bat e por atualizar.sh).
//   node atualizar.cjs              atualiza
//   node atualizar.cjs --verificar  só diz se existe versão nova (não altera nada)
// Os testes, os ambientes (ambientes.json) e os backups NÃO são tocados: não fazem parte do repositório.
// A última linha escrita começa com @@RESULTADO e traz o resultado em JSON (lida pelo servidor).
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const raiz = __dirname;
const soVerificar = process.argv.indexOf('--verificar') !== -1;
const env = Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: '0' });

function git(args, tempo) {
  return spawnSync('git', args, { cwd: raiz, encoding: 'utf8', env: env, timeout: tempo || 60000 });
}

function saida(r) {
  return String(r.stdout || '').trim();
}

function falar(texto) {
  if (!soVerificar) console.log(texto);
}

function terminar(resultado, codigo) {
  // Linha para o servidor ler; quem roda no terminal (atualizar.bat) não precisa vê-la.
  if (!process.stdout.isTTY || process.argv.indexOf('--json') !== -1) console.log('@@RESULTADO ' + JSON.stringify(resultado));
  process.exit(codigo);
}

function erro(mensagem) {
  falar('');
  if (soVerificar) terminar({ estado: 'erro', mensagem: mensagem }, 1);
  console.log(mensagem);
  terminar({ estado: 'erro', mensagem: mensagem }, 1);
}

// ---------- 1. Esta cópia veio do Git? ----------
const versaoGit = git(['--version'], 15000);
if (versaoGit.error || versaoGit.status !== 0) {
  erro('Não encontrei o Git neste computador. Instale em https://git-scm.com e tente de novo.');
}
const dentro = git(['rev-parse', '--is-inside-work-tree'], 15000);
if (dentro.status !== 0 || saida(dentro) !== 'true') {
  erro('Esta cópia do Roteiro não foi baixada com o Git, então não dá para atualizar sozinha. Baixe de novo em https://github.com/Hieiex/roteiro-de-testes (git clone) e copie para lá a pasta tests/e2e/gravados e o arquivo ambientes.json.');
}
const remoto = git(['remote', 'get-url', 'origin'], 15000);
if (remoto.status !== 0) {
  erro('Esta cópia não está ligada ao GitHub (falta o "origin"). Baixe de novo com git clone.');
}

// ---------- 2. Tem versão nova? ----------
falar('Consultando o GitHub...');
const upstreamR = git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], 15000);
const upstream = upstreamR.status === 0 && saida(upstreamR) ? saida(upstreamR) : 'origin/main';
const busca = git(['fetch', 'origin', '--quiet'], 60000);
if (busca.error || busca.status !== 0) {
  erro('Não consegui consultar o GitHub. Confira a internet, a VPN ou o proxy da empresa e tente de novo.');
}
const atual = saida(git(['rev-parse', 'HEAD'], 15000));
const alvoR = git(['rev-parse', upstream], 15000);
if (alvoR.status !== 0) erro('Não encontrei a versão mais nova no GitHub (' + upstream + ').');
const alvo = saida(alvoR);

if (atual === alvo) {
  falar('Você já está na versão mais nova.');
  terminar({ estado: 'igual' }, 0);
}
const contagem = parseInt(saida(git(['rev-list', '--count', 'HEAD..' + alvo], 15000)), 10) || 0;
const novidades = saida(git(['log', '--format=%s', '-n', '15', 'HEAD..' + alvo], 15000)).split(/\r?\n/).filter(Boolean);
if (contagem === 0) {
  // Só tem commits a mais aqui (desenvolvimento): nada a baixar.
  falar('Você já está na versão mais nova.');
  terminar({ estado: 'igual' }, 0);
}
if (soVerificar) terminar({ estado: 'disponivel', quantidade: contagem, novidades: novidades }, 0);

// ---------- 3. Não sobrescrever alterações feitas nesta máquina ----------
// O package-lock.json é regerado pelo npm (versões antigas do Roteiro rodavam "npm install", que o reescreve).
// Não é uma alteração de quem usa: volta ao original antes de conferir o resto.
let sujo = saida(git(['status', '--porcelain', '--untracked-files=no'], 15000));
if (/^\s*M\s+package-lock\.json$/m.test(sujo)) {
  git(['checkout', '--', 'package-lock.json'], 15000);
  sujo = saida(git(['status', '--porcelain', '--untracked-files=no'], 15000));
}
if (sujo) {
  erro('Alguns arquivos do próprio Roteiro foram alterados neste computador, e não vou sobrescrevê-los:\n' + sujo +
    '\nPeça ajuda a quem mantém o Roteiro.');
}

// ---------- 4. Atualizar ----------
falar('Baixando ' + contagem + ' novidade(s)...');
const antes = atual;
const avanco = git(['merge', '--ff-only', alvo], 60000);
if (avanco.status !== 0) {
  // O histórico mudou no GitHub (ex.: reescrito). Como não há alteração local nos arquivos da ferramenta,
  // alinha com o GitHub, guardando a versão antiga num atalho para nunca perder nada.
  git(['branch', '-f', 'antes-da-atualizacao', 'HEAD'], 15000);
  const forcar = git(['reset', '--hard', alvo], 60000);
  if (forcar.status !== 0) erro('Não consegui aplicar a atualização:\n' + String(forcar.stderr || forcar.stdout || '').trim());
  falar('(O histórico mudou no GitHub; a versão antiga ficou guardada em "antes-da-atualizacao".)');
}

// ---------- 5. Dependências e navegador, se a atualização trouxe mudança ----------
const mudou = saida(git(['diff', '--name-only', antes, 'HEAD'], 15000)).split(/\r?\n/).filter(Boolean);
const depsMudaram = mudou.some(function (f) { return f === 'package.json' || f === 'package-lock.json'; });
if (fs.existsSync(path.join(raiz, 'preparar.cjs'))) {
  falar(depsMudaram ? 'Atualizando as dependências (pode levar alguns minutos)...' : 'Conferindo o navegador de teste...');
  const prep = spawnSync(process.execPath, ['preparar.cjs', '--sem-porta'].concat(depsMudaram ? ['--instalar-deps'] : []), { cwd: raiz, stdio: 'inherit' });
  if (prep.status !== 0) {
    erro('A atualização foi baixada, mas não consegui terminar a preparação. Veja a mensagem acima, corrija a rede e rode "Atualizar" de novo.');
  }
}

falar('');
falar('Pronto! Novidades desta atualização:');
novidades.forEach(function (n) { falar(' - ' + n); });
terminar({ estado: 'atualizado', quantidade: contagem, novidades: novidades }, 0);
