'use strict';
// Prepara o Roteiro antes de abrir (usado por iniciar.bat e iniciar.sh):
//   1. confere a versão do Node;
//   2. confere se o Roteiro já está aberto (porta);
//   3. instala as dependências, se faltarem;
//   4. baixa o navegador de teste SÓ se ele ainda não estiver instalado (assim funciona sem internet depois da 1ª vez).
// Códigos de saída: 0 = pode abrir | 1 = erro (já explicado na tela) | 2 = o Roteiro já está aberto.
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const { spawnSync } = require('child_process');

const raiz = __dirname;
const porta = Number(process.env.PORT) || 4173;
const NODE_MINIMO = 20;
const semPorta = process.argv.indexOf('--sem-porta') !== -1;        // usado pela atualização (o Roteiro está aberto de propósito)
const forcarDeps = process.argv.indexOf('--instalar-deps') !== -1;  // a atualização trouxe pacotes novos

// "Impressão digital" das dependências: se mudar depois de uma atualização, reinstala.
const marcador = path.join(raiz, 'node_modules', '.roteiro-deps');
function impressaoDasDeps() {
  const crypto = require('crypto');
  const h = crypto.createHash('sha1');
  ['package.json', 'package-lock.json'].forEach(function (f) {
    try { h.update(fs.readFileSync(path.join(raiz, f))); } catch (e) { /* sem o arquivo */ }
  });
  return h.digest('hex');
}
function lerMarcador() {
  try { return fs.readFileSync(marcador, 'utf8').trim(); } catch (e) { return ''; }
}
function gravarMarcador() {
  try { fs.writeFileSync(marcador, impressaoDasDeps(), 'utf8'); } catch (e) { /* sem permissão: segue */ }
}

function dizer(linhas) {
  console.log('');
  linhas.forEach(function (l) { console.log(l); });
  console.log('');
}

function falhar(linhas) {
  dizer(linhas);
  process.exit(1);
}

function executar(comando, args) {
  return spawnSync(comando, args, { cwd: raiz, stdio: 'inherit', shell: true });
}

// ---------- 1. Node ----------
const versao = Number(process.versions.node.split('.')[0]);
if (versao < NODE_MINIMO) {
  falhar([
    'O Node.js desta máquina é a versão ' + process.versions.node + ', e o Roteiro precisa da ' + NODE_MINIMO + ' ou mais nova.',
    'Instale a versão LTS em https://nodejs.org (botão LTS, opções padrão) e abra o Roteiro de novo.',
  ]);
}

// ---------- 2. Porta ----------
function verificarPorta() {
  return new Promise(function (resolver) {
    const teste = net.connect({ host: '127.0.0.1', port: porta });
    teste.setTimeout(1500);
    teste.on('error', function () { resolver('livre'); });
    teste.on('timeout', function () { teste.destroy(); resolver('outro'); });
    teste.on('connect', function () {
      teste.destroy();
      const pedido = http.get({ host: '127.0.0.1', port: porta, path: '/api/tests', timeout: 2000 }, function (res) {
        let corpo = '';
        res.on('data', function (c) { corpo += c; });
        res.on('end', function () {
          try { resolver(Array.isArray(JSON.parse(corpo).files) ? 'roteiro' : 'outro'); } catch (e) { resolver('outro'); }
        });
      });
      pedido.on('error', function () { resolver('outro'); });
      pedido.on('timeout', function () { pedido.destroy(); resolver('outro'); });
    });
  });
}

// ---------- 4. Navegador de teste ----------
function pastaDeNavegadores() {
  const configurada = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (configurada && configurada !== '0' && fs.existsSync(configurada)) return configurada;
  if (process.platform === 'win32') return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'ms-playwright');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  return path.join(os.homedir(), '.cache', 'ms-playwright');
}

function navegadorInstalado() {
  let lista;
  try {
    lista = JSON.parse(fs.readFileSync(path.join(raiz, 'node_modules', 'playwright-core', 'browsers.json'), 'utf8')).browsers;
  } catch (e) {
    return false;
  }
  const pasta = pastaDeNavegadores();
  const precisa = ['chromium', 'chromium-headless-shell'];
  return precisa.every(function (nome) {
    const item = lista.find(function (b) { return b.name === nome; });
    if (!item) return true;
    const dir = path.join(pasta, nome.replace(/-/g, '_') + '-' + item.revision);
    return fs.existsSync(path.join(dir, 'INSTALLATION_COMPLETE'));
  });
}

function pedirDependenciasDoSistema() {
  // No Linux o Chromium precisa de bibliotecas do sistema; só dá para saber abrindo o navegador.
  if (process.platform !== 'linux') return;
  const teste = spawnSync(process.execPath, ['-e',
    "require('@playwright/test').chromium.launch().then(function(b){return b.close();}).then(function(){process.exit(0);},function(){process.exit(3);});"],
  { cwd: raiz, stdio: 'ignore' });
  if (teste.status === 3) {
    dizer([
      'O navegador de teste foi baixado, mas faltam bibliotecas do sistema para abri-lo.',
      'Rode uma vez (pede a senha de administrador):  sudo npx playwright install-deps chromium',
    ]);
  }
}

// Um Roteiro aberto desde antes de uma atualização continua rodando o código antigo (a janela preta
// pode ter sido fechada e o processo ficado vivo). Descobre se é o caso e, se for, encerra esse processo.
function versaoEmExecucao() {
  return new Promise(function (resolver) {
    const pedido = http.get({ host: '127.0.0.1', port: porta, path: '/api/versao', timeout: 2000 }, function (res) {
      let corpo = '';
      res.on('data', function (c) { corpo += c; });
      res.on('end', function () { try { resolver(JSON.parse(corpo).emExecucao || ''); } catch (e) { resolver(''); } });
    });
    pedido.on('error', function () { resolver(''); });
    pedido.on('timeout', function () { pedido.destroy(); resolver(''); });
  });
}

function pidDaPorta() {
  try {
    if (process.platform === 'win32') {
      const r = spawnSync('powershell', ['-NoProfile', '-Command', '(Get-NetTCPConnection -LocalPort ' + porta + ' -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess'], { encoding: 'utf8', timeout: 8000, windowsHide: true });
      return Number(String(r.stdout).trim()) || 0;
    }
    const r = spawnSync('lsof', ['-ti', 'tcp:' + porta, '-sTCP:LISTEN'], { encoding: 'utf8', timeout: 8000 });
    return Number(String(r.stdout).trim().split(/\s+/)[0]) || 0;
  } catch (e) { return 0; }
}

async function encerrarRoteiroAntigo() {
  const pid = pidDaPorta();
  if (!pid || pid === process.pid) return false;
  try { process.kill(pid); } catch (e) { return false; }
  for (let i = 0; i < 20; i++) {
    await new Promise(function (r) { setTimeout(r, 300); });
    if ((await verificarPorta()) === 'livre') return true;
  }
  return false;
}

(async function () {
  let estado = semPorta ? 'livre' : await verificarPorta();
  if (estado === 'roteiro') {
    let atual = '';
    try { atual = JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8')).version || ''; } catch (e) { /* ignora */ }
    const rodando = await versaoEmExecucao();
    if (atual && rodando !== atual) {
      dizer(['Havia um Roteiro antigo aberto' + (rodando ? ' (versão ' + rodando + ')' : '') + '. Vou fechá-lo e abrir a versão ' + atual + '.']);
      if (await encerrarRoteiroAntigo()) {
        estado = 'livre';
      } else {
        falhar([
          'Não consegui fechar o Roteiro antigo que ainda está aberto.',
          'Reinicie o computador, ou peça ao TI para encerrar o processo "node" que usa a porta ' + porta + '.',
        ]);
      }
    }
  }
  if (estado === 'roteiro') {
    dizer(['O Roteiro já está aberto em http://127.0.0.1:' + porta + '. Vou abrir essa janela para você.']);
    process.exit(2);
  }
  if (estado === 'outro') {
    falhar([
      'A porta ' + porta + ' está ocupada por outro programa.',
      'Feche esse programa, ou use outra porta para o Roteiro (ex.: defina PORT=4180 antes de abrir).',
    ]);
  }

  // "node preparar.cjs --verificar": só diz o que falta, sem instalar nada (útil para o TI).
  if (process.argv.indexOf('--verificar') !== -1) {
    const deps = fs.existsSync(path.join(raiz, 'node_modules', '@playwright', 'test', 'package.json'));
    const nav = deps && navegadorInstalado();
    dizer(['Dependências: ' + (deps ? 'instaladas' : 'FALTAM'), 'Navegador de teste: ' + (nav ? 'instalado' : 'FALTA')]);
    process.exit(deps && nav ? 0 : 1);
  }

  // ---------- 3. Dependências ----------
  const temDeps = fs.existsSync(path.join(raiz, 'node_modules', '@playwright', 'test', 'package.json'));
  const mudou = temDeps && lerMarcador() !== '' && lerMarcador() !== impressaoDasDeps();
  if (!temDeps || forcarDeps || mudou) {
    dizer([temDeps ? 'Atualizando as dependências. Pode levar alguns minutos...' : 'Primeira vez: instalando dependências. Pode levar alguns minutos...']);
    // "npm ci" instala exatamente o que está no package-lock.json e NÃO o reescreve. Com "npm install" o lock
    // mudava nesta máquina e a atualização automática recusava ("arquivos do Roteiro alterados").
    const temLock = fs.existsSync(path.join(raiz, 'package-lock.json'));
    let r = executar('npm', [temLock ? 'ci' : 'install', '--no-audit', '--no-fund']);
    if (r.status !== 0 && temLock) {
      // Lock fora de sincronia com o package.json: tenta o install normal e desfaz a mudança no lock.
      r = executar('npm', ['install', '--no-audit', '--no-fund']);
      spawnSync('git', ['checkout', '--', 'package-lock.json'], { cwd: raiz, stdio: 'ignore' });
    }
    if (r.status !== 0) {
      if (!temDeps) {
        falhar([
          'Falha ao instalar as dependências. Confira a internet ou o proxy da empresa.',
          'Se o problema continuar, envie a mensagem acima para quem cuida do TI.',
        ]);
      }
      // Já havia uma instalação funcionando: segue com ela e avisa.
      dizer(['Não consegui atualizar as dependências agora (sem internet?). Vou abrir com as que já estão aqui.']);
    } else {
      gravarMarcador();
    }
  } else if (lerMarcador() === '') {
    gravarMarcador();
  }

  // ---------- 4. Navegador ----------
  if (!navegadorInstalado()) {
    dizer(['Baixando o navegador de teste (ocupa cerca de 700 MB, só na primeira vez; pode levar alguns minutos)...']);
    const comDeps = process.platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0;
    const r = executar('npx', ['playwright', 'install'].concat(comDeps ? ['--with-deps'] : []).concat(['chromium']));
    if (r.status !== 0) {
      falhar([
        'Não consegui baixar o navegador de teste.',
        'Sem ele os testes não rodam. Causas comuns: sem internet, proxy ou antivírus bloqueando o download.',
        'Corrija a rede e abra o Roteiro de novo. Se persistir, envie a mensagem acima ao TI.',
      ]);
    }
    pedirDependenciasDoSistema();
  }

  process.exit(0);
})();
