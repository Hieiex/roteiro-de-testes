import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lerAmbientes, gravarAmbientes, aplicarAmbienteNoProcesso, origemDe } from './ambientes.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const playwrightDir = path.join(root, 'tests', 'e2e', 'gravados');
const port = Number(process.env.PORT) || 4173;
let running = null;

fs.mkdirSync(playwrightDir, { recursive: true });

// Só existe um motor de teste (Playwright). As funções abaixo mantêm a forma antiga das chamadas.
function engineOf() {
  return 'playwright';
}

function folderOf() {
  return playwrightDir;
}

function safeName(name) {
  const base = path.basename(String(name || ''));
  return /^[a-z0-9][a-z0-9-_]*\.spec\.js$/.test(base) ? base : null;
}

function listTests() {
  return fs.readdirSync(playwrightDir)
    .filter((file) => file.endsWith('.spec.js'))
    .map((name) => {
      let semVerificacao = false;
      try { semVerificacao = !hasVerification(fs.readFileSync(path.join(playwrightDir, name), 'utf8')); } catch { /* ignora */ }
      // O teste de exemplo roda na página de mentira do Roteiro, não no sistema: a tela o deixa fora do lote.
      return { name, engine: 'playwright', semVerificacao, exemplo: name === EXEMPLO_ARQUIVO };
    });
}

// ---------- Segurança ----------
// O servidor só atende o próprio Roteiro aberto em 127.0.0.1/localhost. Sem isso, qualquer site
// aberto no mesmo navegador conseguiria gravar e rodar testes (e ler credenciais) nesta máquina.
const hostsPermitidos = new Set(['127.0.0.1:' + port, 'localhost:' + port]);
const originsPermitidas = new Set(['http://127.0.0.1:' + port, 'http://localhost:' + port]);

function bloqueioDeSeguranca(req) {
  if (!hostsPermitidos.has(String(req.headers.host || '').toLowerCase())) {
    return 'Endereço não permitido. Abra o Roteiro em http://127.0.0.1:' + port;
  }
  const origin = req.headers.origin;
  if (origin && !originsPermitidas.has(origin)) return 'Pedido de outro site bloqueado.';
  if (req.headers['sec-fetch-site'] === 'cross-site') return 'Pedido de outro site bloqueado.';
  if (req.method === 'POST' && !/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) {
    return 'Formato de pedido não aceito.';
  }
  return '';
}

// ---------- Nunca perder um teste ----------
const backupDir = path.join(root, '.roteiro', 'backup');
const BACKUPS_POR_TESTE = 10;

// Guarda uma cópia antes de qualquer sobrescrita. Fica em .roteiro/backup (não vai para o Git).
function backupSeExistir(dest) {
  if (!fs.existsSync(dest)) return '';
  fs.mkdirSync(backupDir, { recursive: true });
  const base = path.basename(dest, '.spec.js');
  const agora = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 23);
  const copia = path.join(backupDir, base + '.' + agora + '.bak');
  fs.copyFileSync(dest, copia);
  const antigas = fs.readdirSync(backupDir)
    .filter((f) => f.startsWith(base + '.') && f.endsWith('.bak') && /^\d{4}-/.test(f.slice(base.length + 1)))
    .sort();
  antigas.slice(0, Math.max(0, antigas.length - BACKUPS_POR_TESTE))
    .forEach((f) => { try { fs.unlinkSync(path.join(backupDir, f)); } catch { /* ignora */ } });
  return path.relative(root, copia).split(path.sep).join('/');
}

// Lista as cópias em .roteiro/backup: { arquivo, teste, quando (ISO) }.
function listarCopias() {
  let nomes = [];
  try { nomes = fs.readdirSync(backupDir); } catch { return []; }
  return nomes.map((arquivo) => {
    const m = arquivo.match(/^([a-z0-9][a-z0-9-_]*)\.(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})-(\d{3})Z?\.bak$/);
    if (!m) return null;
    return { arquivo, teste: m[1], quando: m[2] + 'T' + m[3] + ':' + m[4] + ':' + m[5] + '.' + m[6] + 'Z' };
  }).filter(Boolean).sort((a, b) => (a.quando < b.quando ? 1 : -1));
}

function send(res, status, body, type) {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function chromeInstalled() {
  const env = process.env;
  const candidates = [
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    env.PROGRAMFILES && path.join(env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    env['PROGRAMFILES(X86)'] && path.join(env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ].filter(Boolean);
  return candidates.some((file) => fs.existsSync(file));
}

function browserEnv(headed) {
  const env = { ...process.env };
  if (headed) env.PW_VER = '1';
  else delete env.PW_VER;
  // O ambiente escolhido na tela (URL + login) vale para esta execução.
  aplicarAmbienteNoProcesso(env, true);
  env.PLAYWRIGHT_JSON_OUTPUT_NAME = jsonOut;
  const configured = env.PLAYWRIGHT_BROWSERS_PATH;
  if (!configured) return env;
  let found = false;
  try {
    found = fs.readdirSync(configured).some((name) => {
      if (!/^chromium[-_]/.test(name)) return false;
      const dir = path.join(configured, name);
      return ['chrome-win64/chrome.exe', 'chrome-linux/chrome', 'chrome-mac/Chromium.app'].some((rel) => {
        return fs.existsSync(path.join(dir, ...rel.split('/')));
      });
    });
  } catch {
    found = false;
  }
  if (!found) delete env.PLAYWRIGHT_BROWSERS_PATH;
  return env;
}

let runState = { status: 'idle', code: null, log: '', kind: 'test', results: null };

// ---------- Ambientes: URL e login ficam fora dos testes ----------
const stateDir = path.join(root, '.roteiro');
fs.mkdirSync(stateDir, { recursive: true });

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Troca e-mail/senha escritos no código por variáveis (vale para qualquer ambiente cadastrado).
function externalizeCredentials(code) {
  let out = String(code);
  if (!out.includes("from '@playwright/test'")) return out;
  const todos = Object.values(lerAmbientes().ambientes);
  const swap = (value, name) => {
    if (!value) return;
    const literal = escapeRegExp(jsLiteral(value));
    const re = new RegExp("(\\.fill\\((?:[^\\n]*?,\\s*)?)'" + literal + "'(\\s*\\))", 'g');
    out = out.replace(re, '$1' + name + '$2');
  };
  todos.forEach((amb) => { swap(amb.email, 'EMAIL'); swap(amb.senha, 'PASSWORD'); });
  out = out.replace(/^const EMAIL = .*\r?\n/m, '').replace(/^const PASSWORD = .*\r?\n/m, '');
  const decl = [];
  if (/\bEMAIL\b/.test(out)) decl.push("const EMAIL = process.env.TESTE_EMAIL ?? '';");
  if (/\bPASSWORD\b/.test(out)) decl.push("const PASSWORD = process.env.TESTE_SENHA ?? '';");
  if (decl.length) {
    out = out.replace(/^(import .*from '@playwright\/test';\r?\n)/m, '$1\n' + decl.join('\n') + '\n');
  }
  return out;
}

// Tira o endereço do sistema de dentro do teste: 'http://localhost:3000/login' vira '/login'.
// Na hora de rodar, o Playwright completa com a URL do ambiente escolhido (baseURL).
function externalizeUrls(code) {
  let out = String(code);
  if (!out.includes("from '@playwright/test'")) return out;
  const origens = new Set(Object.values(lerAmbientes().ambientes).map((amb) => origemDe(amb.url)).filter(Boolean));
  origens.forEach((origem) => {
    const re = new RegExp('([\'"`])' + escapeRegExp(origem) + '(?=[/?#\'"`])', 'gi');
    out = out.replace(re, '$1');
  });
  // 'http://sistema.com' sozinho virou '' -> a raiz do sistema.
  return out.replace(/(goto\(\s*)(['"`])\2/g, '$1$2/$2');
}

function normalizeSpec(code) {
  return externalizeUrls(externalizeCredentials(code));
}

// O gravador do Playwright sempre escreve test('test', ...). Esse título aparece na lista de resultados e
// no título do bug, então todo teste gravado virava "test". Troca pelo nome do arquivo (ex.: login-valido).
function nomearTesteGravado(code, fileName) {
  const nome = path.basename(String(fileName || ''), '.spec.js');
  if (!nome) return String(code);
  return String(code).replace(/^(\s*test\()(['"])test\2(\s*,\s*async)/m, "$1'" + jsLiteral(nome) + "'$3");
}

// Acrescenta "Verificar que aparece o texto" no fim do (último) teste do arquivo.
function adicionarVerificacao(code, texto) {
  const valor = String(texto || '').trim();
  if (!valor) return null;
  const linhas = String(code).split(/\r?\n/);
  let fim = -1;
  for (let i = linhas.length - 1; i >= 0; i -= 1) {
    if (/^\}\);\s*$/.test(linhas[i])) { fim = i; break; }
  }
  if (fim < 0) return null;
  linhas.splice(fim, 0, "  await expect(page.getByText('" + jsLiteral(valor) + "').first()).toBeVisible({ timeout: 15000 });");
  let out = linhas.join('\n');
  // Gravações antigas importavam só { test }: o expect precisa vir junto.
  out = out.replace(/^import \{\s*test\s*\} from '@playwright\/test';/m, "import { test, expect } from '@playwright/test';");
  return out;
}

// Teste de exemplo: abre o "sistema de mentira" servido pelo próprio Roteiro (/exemplo), então funciona sem
// internet e sem configurar ambiente. Escrito no formato do editor, para dar para abrir em "Avançado" e mexer.
const EXEMPLO_ARQUIVO = 'exemplo-login.spec.js';
function exemploSpec(porta) {
  return [
    "import { test, expect } from '@playwright/test';",
    '',
    "test('exemplo de login', async ({ page }) => {",
    '  test.setTimeout(90000);',
    "  await page.goto('http://127.0.0.1:" + Number(porta) + "/exemplo');",
    "  await page.getByLabel('E-mail').or(page.getByPlaceholder('E-mail')).first().fill('maria@exemplo.com');",
    "  await page.getByLabel('Senha').or(page.getByPlaceholder('Senha')).first().fill('1234');",
    "  await page.getByRole('button', { name: 'Entrar' }).or(page.getByRole('link', { name: 'Entrar' })).or(page.getByText('Entrar', { exact: true })).first().click();",
    "  await expect(page.getByText('Bem-vinda, Maria!').first()).toBeVisible({ timeout: 15000 });",
    '});',
    '',
  ].join('\n');
}

// Os passos do teste em português, para quem não lê código (usado na tela de testes gravados).
// Cada passo com a linha do arquivo de onde veio (para poder excluir um passo pela tela).
function linhasDosPassos(code) {
  const passos = [];
  String(code).split(/\r?\n/).forEach((raw, linha) => {
    const l = raw.trim();
    if (!/^(await |expect\()/.test(l) || /Promise\.race|waitForLoadState|waitForTimeout|setViewportSize/.test(l)) return;
    passos.push({ linha, texto: descreverPasso(l) + valorDoPasso(l) });
  });
  return passos;
}

function passosDoTeste(code) {
  return linhasDosPassos(code).map((p) => p.texto);
}

// Exclui o passo da linha indicada. Só aceita se a linha ainda descreve o mesmo passo que a pessoa viu
// (o arquivo pode ter mudado) e se o passo cabe numa linha só (senão, apagar quebraria o teste).
function excluirPasso(code, linha, textoVisto) {
  const linhas = String(code).split(/\r?\n/);
  const passo = linhasDosPassos(code).find((p) => p.linha === Number(linha));
  if (!passo || passo.texto !== String(textoVisto)) return null;
  if (!/;\s*$/.test(linhas[passo.linha])) return null;
  linhas.splice(passo.linha, 1);
  return linhas.join('\n');
}

function scrubFile(file) {
  try {
    const before = fs.readFileSync(file, 'utf8');
    const after = nomearTesteGravado(normalizeSpec(before), file);
    if (after !== before) {
      backupSeExistir(file);
      fs.writeFileSync(file, after, 'utf8');
    }
  } catch {
    // arquivo ausente: nada a fazer
  }
}

function scrubAllSpecs() {
  fs.readdirSync(playwrightDir)
    .filter((file) => file.endsWith('.spec.js'))
    .forEach((file) => scrubFile(path.join(playwrightDir, file)));
}

// ---------- Resultado por teste ----------
const jsonOut = path.join(stateDir, 'ultimo-resultado.json');

function stripAnsi(text) {
  return String(text || '').replace(/\u001b\[[0-9;]*m/g, '');
}

function relFromRoot(abs) {
  return path.relative(root, abs).split(path.sep).join('/');
}

// ---------- Erros em português ----------
function nomeAmigavel(raw) {
  let value = String(raw || '').replace(/\\'/g, "'").trim();
  value = value.replace(/^text=/, '').replace(/^button:text-is\("(.*)"\)$/, '$1');
  return value.length > 70 ? value.slice(0, 67) + '...' : value;
}

// Acha o nome do elemento em qualquer forma que o gravador do Playwright escreve
// (getByRole, getByLabel, getByPlaceholder, getByTestId, getByText, locator, click('...')).
function alvoDoPasso(l) {
  const q = "'((?:\\\\'|[^'])*)'";
  const tentativas = [
    new RegExp('getByRole\\([^)]*?\\bname:\\s*' + q),
    new RegExp('getBy(?:Label|Placeholder|Text|TestId|AltText|Title)\\(\\s*' + q),
    new RegExp('(?:page\\.(?:click|fill|dblclick|hover)|page\\.locator)\\(\\s*' + q),
  ];
  for (const re of tentativas) {
    const m = l.match(re);
    if (m) return nomeAmigavel(m[1]);
  }
  const role = l.match(/getByRole\(\s*'([^']+)'/);
  return role ? nomeAmigavel(role[1]) : '';
}

function descreverPasso(line) {
  // Aceita textos entre aspas duplas (testes escritos à mão) como se fossem simples.
  const l = String(line || '').trim().replace(/"((?:\\"|[^"'])*)"/g, "'$1'");
  if (!l) return '';
  const first = (re) => { const m = l.match(re); return m ? nomeAmigavel(m[1]) : ''; };
  const alvo = alvoDoPasso(l);
  if (/\.fill\(/.test(l) || l.startsWith('await preencherRotulo(')) return 'Preencher o campo "' + (alvo || first(/preencherRotulo\(\s*'((?:\\'|[^'])*)'/)) + '"';
  if (/\.selectOption\(/.test(l)) return 'Escolher uma opção em "' + (alvo || 'lista') + '"';
  if (/\.(?:check|setChecked)\(/.test(l)) return 'Marcar "' + alvo + '"';
  if (/\.uncheck\(/.test(l)) return 'Desmarcar "' + alvo + '"';
  if (/\.dblclick\(/.test(l)) return 'Clicar duas vezes em "' + alvo + '"';
  if (/\.hover\(/.test(l)) return 'Passar o mouse sobre "' + alvo + '"';
  if (/\.click\(/.test(l)) return 'Clicar em "' + alvo + '"';
  if (/\.press\(/.test(l) && !/keyboard\.press/.test(l)) return 'Apertar a tecla ' + first(/press\(\s*'((?:\\'|[^'])*)'/) + ' em "' + alvo + '"';
  if (/toBeVisible\(/.test(l) && !/getByText\(/.test(l)) return 'Verificar que "' + alvo + '" aparece na tela';
  if (/page\.goto\(/.test(l)) {
    const destino = first(/goto\(\s*'((?:\\'|[^'])*)'/);
    return 'Abrir a página' + (destino ? ' "' + destino + '"' : '');
  }
  if (/waitForURL\(/.test(l)) {
    const m = l.match(/includes\('((?:\\'|[^'])*)'\)/);
    return 'Esperar chegar no endereço' + (m ? ' "' + nomeAmigavel(m[1]) + '"' : '');
  }
  if (/expect\(page\.getByText\(/.test(l)) return 'Verificar que aparece o texto "' + first(/getByText\(\s*'((?:\\'|[^'])*)'/) + '"';
  if (/toContainText\(/.test(l)) return 'Verificar o texto "' + first(/toContainText\(\s*'((?:\\'|[^'])*)'/) + '" em "' + alvo + '"';
  if (/keyboard\.press\(/.test(l)) return 'Apertar a tecla ' + first(/press\(\s*'((?:\\'|[^'])*)'/);
  return 'Um passo do teste';
}

function explicarMotivo(message) {
  const m = stripAnsi(message);
  if (/ERR_CONNECTION_REFUSED|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION_TIMED_OUT|ERR_INTERNET_DISCONNECTED/.test(m)) {
    return 'Não consegui abrir o endereço. Confira se o sistema está no ar e se a internet está ok.';
  }
  if (/invalid URL|Cannot navigate to invalid URL/.test(m)) {
    return 'O teste abre uma página sem endereço completo e o ambiente escolhido não tem URL. Preencha a "URL do sistema" em 1. Ambiente.';
  }
  if (/ERR_CERT|ERR_SSL|certificate/i.test(m)) {
    return 'O certificado HTTPS do sistema não é confiável neste computador. Peça ao TI para instalar o certificado ou use o endereço correto do ambiente.';
  }
  if (/strict mode violation/.test(m)) {
    return 'Mais de um elemento da tela combina com esse passo, e o teste não sabe qual escolher. Grave de novo clicando em algo mais específico.';
  }
  if (/intercepts pointer events|not visible|not stable|not enabled/.test(m)) {
    return 'O elemento existe, mas está coberto, escondido ou desabilitado (talvez ainda carregando).';
  }
  if (/waitForURL/.test(m) && /Timeout/.test(m)) {
    return 'A página não chegou no endereço esperado a tempo. O login pode ter falhado ou o sistema redirecionou para outro lugar.';
  }
  if (/Timeout \d+ms exceeded/.test(m) && /waiting for|locator|getBy/.test(m)) {
    return 'Não encontrei esse elemento na tela a tempo. O nome pode estar diferente do que aparece na tela, ele pode ter mudado de lugar, ou a página demorou.';
  }
  if (/toContainText|toBeVisible|Expected (substring|string)|Expected:/.test(m)) {
    return 'O texto esperado não apareceu na tela.';
  }
  if (/Timeout/.test(m)) return 'O teste demorou mais que o tempo permitido.';
  return 'Erro inesperado. Veja o detalhe técnico.';
}

function sourceLineOf(file, lineNo) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    return lines[lineNo - 1] || '';
  } catch {
    return '';
  }
}

function hasVerification(code) {
  return /expect\(|waitForURL\(/.test(String(code));
}

// ---------- Ajudar a QA a decidir: bug do sistema, teste desatualizado ou ambiente? ----------
// É uma SUGESTÃO baseada na mensagem de erro; quem decide é a pessoa, depois de reproduzir à mão.
function classificarFalha(message) {
  const m = stripAnsi(message);
  if (/ERR_CONNECTION|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_TIMED_OUT|ERR_CERT|ERR_SSL|invalid URL/i.test(m)) {
    return {
      tipo: 'ambiente',
      rotulo: 'Provável problema de ambiente ou acesso',
      dica: 'O teste nem chegou a usar o sistema. Confira a URL do ambiente, a VPN/internet e se o sistema está no ar, e rode de novo. Se o sistema estiver fora do ar, isso também vale um aviso aos devs.',
    };
  }
  // Antes do "bug": numa verificação com mais de um elemento igual, o problema é o teste (ambíguo), não o
  // sistema. Sem esta checagem, o Roteiro sugeria abrir bug para os devs por causa do "expect(" na mensagem.
  if (/strict mode violation/.test(m)) {
    return {
      tipo: 'elemento',
      rotulo: 'Teste ambíguo: mais de um elemento combina',
      dica: 'Há mais de um elemento na tela com esse texto ou nome, e o teste não sabe qual usar. Não é bug do sistema: use um texto mais específico (que só aparece uma vez) ou grave de novo clicando em algo mais específico.',
    };
  }
  if (/expect\(|Expected (?:substring|string|pattern)|toBeVisible|toContainText|toHaveText|toHaveURL|waitForURL/.test(m)) {
    return {
      tipo: 'bug',
      rotulo: 'Possível bug do sistema',
      dica: 'O teste chegou até a verificação e o resultado não foi o esperado. Reproduza à mão: se aparecer o mesmo problema, abra o bug (use "Criar relatório do bug").',
    };
  }
  if (/strict mode violation|intercepts pointer events|not visible|not stable|not enabled|waiting for (?:locator|getBy)|Timeout \d+ms exceeded/.test(m)) {
    return {
      tipo: 'elemento',
      rotulo: 'Elemento não encontrado: teste desatualizado ou bug de tela',
      dica: 'Um botão ou campo não foi achado (ou está coberto). Se você montou o passo à mão, confira se o nome está escrito exatamente como aparece na tela. Depois abra o "Ver passo a passo": se a tela mudou de propósito, grave o teste de novo; se o elemento sumiu ou quebrou sem querer, é bug.',
    };
  }
  return { tipo: 'incerto', rotulo: 'Causa incerta', dica: 'Veja o "Ver passo a passo" e o detalhe técnico. Reproduza à mão antes de abrir um bug.' };
}

// Valor usado no passo (para os "passos para reproduzir"). E-mail e senha nunca aparecem.
function valorDoPasso(line) {
  const l = String(line || '').trim().replace(/"((?:\\"|[^"'])*)"/g, "'$1'");
  const chamada = l.match(/\.(fill|selectOption)\((.*)\)\s*;?\s*$/) || l.match(/^await preencherRotulo\((.*)\)\s*;?\s*$/);
  if (!chamada) return '';
  const args = chamada[chamada.length - 1];
  // O valor é o ÚLTIMO argumento: um texto entre aspas (que pode ter \' dentro) ou EMAIL/PASSWORD.
  const v = args.match(/(?:^|,\s*)(EMAIL|PASSWORD|'(?:\\.|[^'\\])*')\s*$/);
  if (!v) return '';
  const verbo = chamada[1] === 'selectOption' ? ' escolhendo ' : ' com ';
  if (v[1] === 'EMAIL') return ' com o e-mail do ambiente';
  if (v[1] === 'PASSWORD') return ' com a senha do ambiente';
  const valor = v[1].slice(1, -1).replace(/\\(.)/g, '$1');
  // Se só há um argumento no .fill('texto'), o "texto" é o valor; se há seletor + valor, é o último.
  return valor ? verbo + '"' + valor + '"' : '';
}

function passosParaReproduzir(abs, lineNo) {
  let linhas;
  try { linhas = fs.readFileSync(abs, 'utf8').split(/\r?\n/); } catch { return []; }
  const ate = lineNo > 0 ? Math.min(lineNo, linhas.length) : linhas.length;
  const passos = [];
  for (let i = 0; i < ate; i += 1) {
    const l = linhas[i].trim();
    if (!/^(await |expect\()/.test(l)) continue;
    if (/Promise\.race|waitForLoadState|waitForTimeout|setViewportSize/.test(l)) continue;
    const d = descreverPasso(l);
    if (!d || d === 'Um passo do teste') continue;
    passos.push(d + valorDoPasso(l));
  }
  return passos;
}

function resultadoEsperado(passo) {
  let m;
  if ((m = passo.match(/^Verificar que aparece o texto "(.*)"$/))) return 'O texto "' + m[1] + '" deveria aparecer na tela.';
  if ((m = passo.match(/^Verificar que "(.*)" aparece na tela$/))) return '"' + m[1] + '" deveria aparecer na tela.';
  if ((m = passo.match(/^Verificar o texto "(.*)" em "(.*)"$/))) return 'O campo "' + m[2] + '" deveria conter "' + m[1] + '".';
  if (passo.startsWith('Esperar chegar no endereço')) return 'A página deveria ir para o endereço indicado.';
  return passo ? 'O passo "' + passo + '" deveria funcionar e o sistema seguir normalmente para o próximo.' : '(descreva o que deveria acontecer)';
}

function summarizeReport(estado = runState) {
  let report;
  try {
    report = JSON.parse(fs.readFileSync(jsonOut, 'utf8'));
  } catch {
    return null;
  }
  const items = [];
  const walk = (suite) => {
    (suite.specs || []).forEach((spec) => {
      (spec.tests || []).forEach((test) => {
        const last = (test.results || []).slice(-1)[0] || {};
        const attach = last.attachments || [];
        const pick = (type) => {
          const found = attach.find((a) => a.path && String(a.contentType || '').startsWith(type));
          return found ? relFromRoot(found.path) : '';
        };
        const status = test.status === 'expected' ? 'passed'
          : test.status === 'skipped' ? 'skipped'
          : test.status === 'flaky' ? 'flaky' : 'failed';
        const abs = path.resolve(root, 'tests', 'e2e', spec.file || '');
        const err = last.error || {};
        const lineNo = (err.location && err.location.line)
          || Number((String(err.stack || '').match(/\.spec\.js:(\d+)/) || [])[1]) || 0;
        let code = '';
        try { code = fs.readFileSync(abs, 'utf8'); } catch { code = ''; }
        items.push({
          file: path.basename(spec.file || ''),
          title: spec.title,
          status,
          duration: last.duration || 0,
          passo: status === 'failed' && lineNo ? descreverPasso(sourceLineOf(abs, lineNo)) : '',
          motivo: status === 'failed' ? explicarMotivo(err.message || '') : '',
          semVerificacao: status !== 'failed' && !hasVerification(code),
          error: status === 'failed' ? stripAnsi(err.message || '').slice(0, 800) : '',
          screenshot: pick('image/'),
          video: pick('video/'),
          causa: status === 'failed' ? classificarFalha(err.message || '') : null,
          passosRepro: status === 'failed' && lineNo ? passosParaReproduzir(abs, lineNo) : [],
          esperado: status === 'failed' && lineNo ? resultadoEsperado(descreverPasso(sourceLineOf(abs, lineNo))) : '',
          trace: (attach.find((a) => a.name === 'trace' && a.path) || {}).path ? relFromRoot(attach.find((a) => a.name === 'trace').path) : '',
        });
      });
    });
    (suite.suites || []).forEach(walk);
  };
  (report.suites || []).forEach(walk);
  return {
    items,
    ambiente: estado.ambiente || '',
    ambienteUrl: estado.ambienteUrl || '',
    total: items.length,
    passed: items.filter((i) => i.status === 'passed' || i.status === 'flaky').length,
    failed: items.filter((i) => i.status === 'failed').length,
    skipped: items.filter((i) => i.status === 'skipped').length,
  };
}

// ---------- Relatório de bug pronto para colar ----------
const bugsDir = path.join(stateDir, 'bugs');

function dois(n) { return String(n).padStart(2, '0'); }

function montarRelatorio(item, resultados, quando, evidencias) {
  const amb = resultados.ambiente ? resultados.ambiente + (resultados.ambienteUrl ? ' (' + resultados.ambienteUrl + ')' : '') : '(não informado)';
  const data = dois(quando.getDate()) + '/' + dois(quando.getMonth() + 1) + '/' + quando.getFullYear() + ' ' + dois(quando.getHours()) + ':' + dois(quando.getMinutes());
  const titulo = '[' + (resultados.ambiente || 'sistema') + '] ' + item.title + (item.passo ? ': falhou em ' + item.passo : ': falhou');
  const linhas = [
    '## ' + titulo,
    '',
    '**Ambiente:** ' + amb,
    '**Data/hora:** ' + data,
    '**Teste automatizado:** ' + item.title + ' (' + item.file + ')',
    item.causa ? '**Classificação sugerida pelo Roteiro:** ' + item.causa.rotulo + ' (confirmar reproduzindo à mão)' : '',
    '',
    '### Passos para reproduzir',
  ];
  (item.passosRepro && item.passosRepro.length ? item.passosRepro : ['(o Roteiro não conseguiu listar os passos; veja o vídeo anexo)'])
    .map((p) => p.replace(/^Abrir a página "(\/[^"]*)"$/, (todo, caminho) => 'Abrir a página "' + (resultados.ambienteUrl || '') + caminho + '"'))
    .forEach((p, i) => linhas.push((i + 1) + '. ' + p));
  linhas.push(
    '',
    '### Resultado obtido',
    item.motivo || 'O teste falhou.',
    '',
    '### Resultado esperado',
    item.esperado || '(descreva o que deveria acontecer)',
    '',
    '### Evidências (anexar ao bug)',
  );
  if (evidencias.length) evidencias.forEach((e) => linhas.push('- ' + e));
  else linhas.push('- (sem arquivos de evidência)');
  linhas.push(
    '',
    '### Detalhe técnico',
    '```',
    item.error || '(sem detalhe)',
    '```',
    '',
    '**Tipo:** [ ] Bug   [ ] Melhoria',
    '**Severidade / prioridade:** (preencher)',
    '',
  );
  return linhas.filter((l, i) => l !== '' || linhas[i - 1] !== '').join('\n');
}

function abrirPasta(dir) {
  if (process.env.ROTEIRO_SEM_ABRIR_PASTA) return;
  try {
    const comando = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    const filho = spawn(comando, [dir], { detached: true, stdio: 'ignore' });
    filho.on('error', () => {});
    filho.unref();
  } catch { /* sem gerenciador de arquivos: o texto continua copiado */ }
}

async function readJson(req, res) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    send(res, 400, 'JSON inválido', 'text/plain; charset=utf-8');
    return null;
  }
}

// Testes salvos pelo Roteiro usam endereços relativos ('/login'): sem a URL do ambiente não há onde abrir.
function faltaUrlDoAmbiente(files) {
  const amb = lerAmbientes();
  if (origemDe(amb.ambientes[amb.atual].url)) return '';
  const relativo = files.some((rel) => {
    try { return /goto\(\s*['"`]\//.test(fs.readFileSync(path.join(root, rel), 'utf8')); } catch { return false; }
  });
  return relativo ? 'O ambiente "' + amb.atual + '" não tem URL. Preencha a "URL do sistema" em 1. Ambiente e rode de novo.' : '';
}

function startTestRun(res, engine, files, headed, workers, repetir = true) {
  const semUrl = faltaUrlDoAmbiente(files);
  if (semUrl) {
    send(res, 400, semUrl, 'text/plain; charset=utf-8');
    return;
  }
  const env = browserEnv(headed);
  // Um teste rodado sozinho é para ver o resultado logo: sem a 2ª tentativa, o erro aparece na metade do tempo.
  if (!repetir) env.PW_RETRIES = '0';
  const ambiente = lerAmbientes();
  const args = ['playwright', 'test', ...files, '--reporter=list,json', '--workers=' + workers, ...(headed ? ['--headed'] : [])];
  runState = { status: 'running', code: null, log: '', kind: 'test', engine, results: null, ambiente: ambiente.atual, ambienteUrl: origemDe(ambiente.ambientes[ambiente.atual].url) };
  try {
    try { fs.unlinkSync(jsonOut); } catch { /* ainda não existe */ }
    running = spawn('npx', args, { cwd: root, shell: true, windowsHide: !headed, env, detached: process.platform !== 'win32' });
  } catch (err) {
    running = null;
    runState = { status: 'error', code: null, log: err.message, kind: 'test', results: null };
    send(res, 500, err.message, 'text/plain; charset=utf-8');
    return;
  }
  watchRun(running);
  send(res, 202, JSON.stringify({ started: true, engine, files }), 'application/json; charset=utf-8');
}

function jsLiteral(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function safeUrl(value) {
  try {
    const parsed = new URL(String(value || ''));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

// Ids/classes gerados automaticamente (mudam a cada versão do sistema) quebram o teste.
function unstableSelector(sel) {
  return /#:r|\[id=['"]?:r|radix-|headlessui-|react-select-|mui-\d|\bcss-[a-z0-9]{5,}|\b(?:sc|jsx|svelte)-[a-z0-9]{5,}|#[\w-]*\d{4,}|\.[\w-]*\d{5,}/i.test(sel);
}

function selectorList(selectors) {
  const list = [];
  (selectors || []).forEach((item) => {
    const value = Array.isArray(item) ? item[0] : item;
    if (value) list.push(String(value));
  });
  const stable = list.filter((sel) => !unstableSelector(sel));
  return stable.length ? stable : list;
}

function buttonAccessibleName(list) {
  const stronger = list.some((sel) => (
    sel.includes('data-testid') || sel.includes('data-test') || sel.startsWith('#') || /\[name=/.test(sel)
  ));
  if (stronger) return '';
  const label = list.find((sel) => sel.startsWith('aria/') || sel.startsWith('text/'));
  if (!label) return '';
  const name = label.slice(label.indexOf('/') + 1).trim();
  if (!name || name.startsWith('[')) return '';
  const targetsButton = list.some((sel) => (
    !sel.startsWith('aria/')
    && !sel.startsWith('text/')
    && !sel.startsWith('xpath/')
    && !sel.startsWith('pierce/')
    && /\bbutton\b/.test(sel)
    && !/>\s*svg\b/.test(sel)
  ));
  return targetsButton ? name : '';
}

function pickSelector(selectors) {
  const list = selectorList(selectors);
  const rank = (sel) => {
    if (sel.includes('data-testid') || sel.includes('data-test')) return 0;
    if (/\[name=/.test(sel) || sel.startsWith('#')) return 1;
    if (sel.startsWith('aria/')) return 2;
    if (sel.startsWith('text/')) return 3;
    if (sel.includes(':nth')) return 5;
    if (sel.startsWith('xpath/') || sel.startsWith('pierce/')) return 6;
    return 4;
  };
  list.sort((a, b) => rank(a) - rank(b));
  return list[0] || '';
}

function qualifiedButtonCss(list) {
  const candidates = list.filter((sel) => (
    !sel.startsWith('aria/')
    && !sel.startsWith('text/')
    && !sel.startsWith('xpath/')
    && !sel.startsWith('pierce/')
    && /(^|[\s>+~])button\b/.test(sel)
    && !/>\s*svg\b/.test(sel)
    && (/[.#]/.test(sel) || /[\s>+~]/.test(sel))
  ));
  if (!candidates.length) return '';
  candidates.sort((a, b) => {
    const score = (sel) => ((sel.includes('.') || sel.includes('#')) ? 10 : 0) + sel.length;
    return score(b) - score(a);
  });
  return candidates[0];
}

function controlCss(list, tag) {
  const re = new RegExp('(^|[\\s>+~])' + tag + '\\b');
  const candidates = list.filter((sel) => (
    !sel.startsWith('aria/')
    && !sel.startsWith('text/')
    && !sel.startsWith('xpath/')
    && !sel.startsWith('pierce/')
    && re.test(sel)
    && !/>\s*svg\b/.test(sel)
  ));
  if (!candidates.length) return '';
  candidates.sort((a, b) => {
    const score = (sel) => ((sel.includes('.') || sel.includes('#')) ? 10 : 0) + sel.length;
    return score(b) - score(a);
  });
  return candidates[0];
}

function locatorExpr(selectors) {
  const list = selectorList(selectors);
  const tagged = qualifiedButtonCss(list);
  if (tagged) return "page.locator('" + jsLiteral(tagged) + "')";
  const field = controlCss(list, 'select') || controlCss(list, 'textarea') || controlCss(list, 'input');
  if (field) return "page.locator('" + jsLiteral(field) + "')";
  const buttonName = buttonAccessibleName(list);
  if (buttonName) {
    const name = String(buttonName).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return "page.locator('button:text-is(\"" + name + "\")')";
  }
  const sel = pickSelector(list);
  if (!sel) return "page.locator('body')";
  if (sel.startsWith('aria/') || sel.startsWith('text/')) {
    return "page.getByText('" + jsLiteral(sel.slice(sel.indexOf('/') + 1)) + "')";
  }
  if (sel.startsWith('xpath/')) return "page.locator('" + jsLiteral('xpath=' + sel.slice(6)) + "')";
  const css = sel.startsWith('pierce/') ? sel.slice(7) : sel;
  return "page.locator('" + jsLiteral(css) + "')";
}

function waitForRecordedNavigation(url) {
  if (!url) {
    return [
      "  await page.waitForLoadState('load');",
      "  await Promise.race([page.waitForLoadState('networkidle'), page.waitForTimeout(8000)]);",
    ];
  }
  // Só confere o endereço (sem ?parâmetros e #âncora), que mudam a cada execução.
  let clean = String(url);
  try {
    const parsed = new URL(clean);
    clean = parsed.origin + parsed.pathname;
  } catch {
    clean = clean.split(/[?#]/)[0];
  }
  clean = clean.replace(/\/+$/, '');
  return [
    "  await page.waitForURL(url => url.href.replace(/\\/+$/, '').includes('" + jsLiteral(clean) + "'), { timeout: 30000, waitUntil: 'commit' });",
    "  await Promise.race([page.waitForLoadState('networkidle'), page.waitForTimeout(8000)]);",
  ];
}

function valueCall(selectors, value) {
  const list = selectorList(selectors);
  const expr = locatorExpr(selectors);
  const quoted = "'" + jsLiteral(value) + "'";
  if (controlCss(list, 'select')) return expr + '.selectOption(' + quoted + ')';
  return expr + '.fill(' + quoted + ')';
}

function navigationUrl(step) {
  const events = (step && step.assertedEvents) || [];
  const found = events.find((event) => event && event.type === 'navigation' && event.url);
  return found ? found.url : '';
}

function chromeRecordingToSpec(recording, title) {
  const steps = Array.isArray(recording) ? recording : recording && recording.steps;
  if (!Array.isArray(steps)) return null;
  const name = title || (recording && recording.title) || 'gravacao';
  const lines = [
    "import { test, expect } from '@playwright/test';",
    '',
    "test('" + jsLiteral(name) + "', async ({ page }) => {",
    '  test.setTimeout(90000);',
  ];
  let actions = 0;
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const type = step && step.type;
    if (type === 'setViewport' && step.width && step.height) {
      lines.push('  await page.setViewportSize({ width: ' + Number(step.width) + ', height: ' + Number(step.height) + ' });');
      actions += 1;
      continue;
    }
    if (type === 'navigate' && step.url) {
      lines.push("  await page.goto('" + jsLiteral(step.url) + "');");
      actions += 1;
      continue;
    }
    if (type === 'click' || type === 'doubleClick' || type === 'hover') {
      const method = type === 'doubleClick' ? 'dblclick' : type === 'hover' ? 'hover' : 'click';
      const locator = locatorExpr(step.selectors);
      const extra = step.button === 'secondary' ? "{ button: 'right' }" : '';
      lines.push('  await ' + locator + '.' + method + '(' + extra + ')' + ';');
      actions += 1;
      continue;
    }
    if (type === 'change') {
      lines.push('  await ' + valueCall(step.selectors, step.value) + ';');
      actions += 1;
      continue;
    }
    if (type === 'keyDown' && step.key) {
      const next = steps[i + 1];
      const pair = next && next.type === 'keyUp' && next.key === step.key;
      lines.push("  await page.keyboard.press('" + jsLiteral(step.key) + "');");
      if (pair) {
        const destination = navigationUrl(next);
        if (destination) lines.push(...waitForRecordedNavigation(destination));
        i += 1;
      }
      actions += 1;
      continue;
    }
    if (type === 'keyUp') {
      const destination = navigationUrl(step);
      if (destination) {
        lines.push(...waitForRecordedNavigation(destination));
        actions += 1;
      }
      continue;
    }
    if (type === 'scroll') {
      lines.push('  await page.mouse.wheel(' + Number(step.x || 0) + ', ' + Number(step.y || 0) + ');');
      actions += 1;
    }
  }
  lines.push('});', '');
  if (!actions) return null;
  return lines.join('\n');
}

function quotedAt(source, start) {
  const quote = source[start];
  if (quote !== "'" && quote !== '"') return null;
  let value = '';
  for (let i = start + 1; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '\\') {
      const next = source[i + 1];
      if (next === 'n') value += '\n';
      else if (next === 'r') value += '\r';
      else value += next || '';
      i += 1;
      continue;
    }
    if (ch === quote) return { value, end: i + 1 };
    value += ch;
  }
  return null;
}

function puppeteerQuotedName(raw) {
  let label = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '\\' && raw[i + 1]) {
      label += raw[i + 1];
      i += 1;
      continue;
    }
    if (ch === ')') return label;
    label += ch;
  }
  return label;
}

function puppeteerSelectors(block) {
  const found = [];
  const marker = '.locator(';
  let from = 0;
  while (from < block.length) {
    const at = block.indexOf(marker, from);
    if (at < 0) break;
    const quoteAt = block.slice(at + marker.length).search(/['"]/);
    if (quoteAt < 0) break;
    const parsed = quotedAt(block, at + marker.length + quoteAt);
    if (!parsed) break;
    found.push(parsed.value);
    from = parsed.end;
  }
  return found.map((sel) => {
    if (sel.startsWith('::-p-aria(')) {
      const label = puppeteerQuotedName(sel.slice('::-p-aria('.length));
      if (!label || label.startsWith('[')) return '';
      return 'aria/' + label;
    }
    if (sel.startsWith('::-p-text(')) {
      const label = puppeteerQuotedName(sel.slice('::-p-text('.length));
      return label ? 'text/' + label : '';
    }
    if (sel.startsWith('::-p-xpath(')) {
      const inner = sel.endsWith(')') ? sel.slice('::-p-xpath('.length, -1) : sel.slice('::-p-xpath('.length);
      return 'xpath/' + inner;
    }
    if (sel.includes('>>>')) return sel.split('>>>').pop().trim();
    return sel;
  }).filter(Boolean);
}

function puppeteerExportToSpec(source, title) {
  if (!source.includes('puppeteer') || !source.includes('Locator.race')) return null;
  const lines = [
    "import { test, expect } from '@playwright/test';",
    '',
    "test('" + jsLiteral(title || 'gravacao') + "', async ({ page }) => {",
    '  test.setTimeout(90000);',
  ];
  const pending = [];
  let cursor = 0;
  const markers = ['setViewport(', '.goto(', 'Locator.race(', 'keyboard.down(', 'keyboard.up('];
  while (cursor < source.length) {
    let nextAt = -1;
    let kind = '';
    markers.forEach((marker) => {
      const at = source.indexOf(marker, cursor);
      if (at >= 0 && (nextAt < 0 || at < nextAt)) {
        nextAt = at;
        kind = marker;
      }
    });
    if (nextAt < 0) break;
    if (kind === 'setViewport(') {
      const width = source.slice(nextAt).match(/width:\s*(\d+)/);
      const height = source.slice(nextAt).match(/height:\s*(\d+)/);
      if (width && height) pending.push({ type: 'viewport', width: width[1], height: height[1] });
      cursor = nextAt + kind.length;
      continue;
    }
    if (kind === '.goto(') {
      const parsed = quotedAt(source, source.slice(nextAt + kind.length).search(/['"]/) + nextAt + kind.length);
      if (parsed) pending.push({ type: 'goto', url: parsed.value });
      cursor = parsed ? parsed.end : nextAt + kind.length;
      continue;
    }
    if (kind === 'keyboard.down(' || kind === 'keyboard.up(') {
      const parsed = quotedAt(source, source.slice(nextAt + kind.length).search(/['"]/) + nextAt + kind.length);
      const around = source.slice(Math.max(0, nextAt - 250), nextAt);
      pending.push({
        type: kind === 'keyboard.down(' ? 'down' : 'up',
        key: parsed ? parsed.value : 'Enter',
        navigation: kind === 'keyboard.up(' && around.includes('waitForNavigation'),
      });
      cursor = parsed ? parsed.end : nextAt + kind.length;
      continue;
    }
    const tail = source.slice(nextAt);
    const method = tail.match(/\]\)[\s\S]*?\.(click|dblclick|fill|hover)\(/);
    if (!method) {
      cursor = nextAt + kind.length;
      continue;
    }
    const block = tail.slice(0, method.index + method[0].length);
    const callAt = nextAt + method.index + method[0].length;
    let value = '';
    if (method[1] === 'fill') {
      const parsed = quotedAt(source, source.slice(callAt).search(/['"]/) + callAt);
      value = parsed ? parsed.value : '';
      cursor = parsed ? parsed.end : callAt;
    } else {
      cursor = callAt;
    }
    pending.push({
      type: method[1],
      selectors: puppeteerSelectors(block),
      value,
    });
  }

  let actions = 0;
  for (let i = 0; i < pending.length; i += 1) {
    const step = pending[i];
    if (step.type === 'viewport') {
      lines.push('  await page.setViewportSize({ width: ' + step.width + ', height: ' + step.height + ' });');
      actions += 1;
      continue;
    }
    if (step.type === 'goto') {
      lines.push("  await page.goto('" + jsLiteral(step.url) + "');");
      actions += 1;
      continue;
    }
    if (step.type === 'fill') {
      lines.push('  await ' + valueCall(step.selectors, step.value) + ';');
      actions += 1;
      continue;
    }
    if (step.type === 'click' || step.type === 'dblclick' || step.type === 'hover') {
      const method = step.type === 'dblclick' ? 'dblclick' : step.type;
      const locator = locatorExpr(step.selectors);
      lines.push('  await ' + locator + '.' + method + '()' + ';');
      actions += 1;
      continue;
    }
    if (step.type === 'down') {
      const next = pending[i + 1];
      lines.push("  await page.keyboard.press('" + jsLiteral(step.key) + "');");
      if (next && next.type === 'up' && next.key === step.key) {
        if (next.navigation) lines.push(...waitForRecordedNavigation(''));
        i += 1;
      }
      actions += 1;
    }
  }
  lines.push('});', '');
  if (!actions) return null;
  return lines.join('\n');
}

function recordingToSpec(source, title) {
  const text = String(source || '');
  if (text.includes("from '@playwright/test'") || text.includes('from "@playwright/test"')) {
    return text.endsWith('\n') ? text : text + '\n';
  }
  const puppeteer = puppeteerExportToSpec(text, title);
  if (puppeteer) return puppeteer;
  try {
    return chromeRecordingToSpec(JSON.parse(text), title);
  } catch {
    return null;
  }
}

// Janelas do Trace Viewer abertas por este servidor: fecham junto com ele.
const janelasDeTrace = new Set();

function encerrar(child) {
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else child.kill();
  } catch { /* já encerrou */ }
}
// Encerra o processo e tudo o que ele abriu (o navegador de teste inclusive).
function encerrarArvore(child) {
  if (!child || !child.pid) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    try { child.kill('SIGKILL'); } catch { /* já encerrou */ }
  }
}

function watchRun(child) {
  // Cada execução mexe só no próprio estado: se ela terminar depois de outra já ter começado, não atrapalha a nova.
  const estado = runState;
  const append = (chunk) => { estado.log += chunk.toString(); };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  child.on('error', (err) => {
    estado.status = 'error';
    estado.log += '\n' + err.message;
    if (running === child) running = null;
  });
  child.on('exit', (code) => {
    if (estado.parado) {
      estado.status = 'stopped';
    } else if (estado.kind === 'record' && code === 0) {
      if (estado.file) scrubFile(estado.file);
      estado.status = 'saved';
    } else {
      estado.status = code === 0 ? 'passed' : 'failed';
      if (estado.kind === 'test') estado.results = summarizeReport(estado);
    }
    estado.code = code;
    if (running === child) running = null;
  });
}

// ---------- Versão e atualização ----------
// A atualização é feita por atualizar.cjs (git). Aqui só se acompanha e, no fim, o servidor se reinicia
// (código 75): iniciar.bat / iniciar.sh percebem e abrem de novo já com a versão nova.
const CODIGO_REINICIAR = 75;
let atualizacao = { status: 'idle', log: '', resultado: null, reiniciando: false };

function versaoAtual() {
  let versao = '';
  let commit = '';
  try { versao = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || ''; } catch { /* sem package.json */ }
  try {
    const r = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 5000, windowsHide: true });
    if (r.status === 0) commit = String(r.stdout).trim();
  } catch { /* sem git */ }
  return { versao, commit, emExecucao: versaoQueIniciou, reinicioAutomatico: !!process.env.ROTEIRO_LAUNCHER };
}

// Versão do código quando este processo começou (o package.json pode mudar depois, numa atualização).
let versaoQueIniciou = '';
try { versaoQueIniciou = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || ''; } catch { /* sem package.json */ }

function resultadoDoTexto(texto) {
  const m = String(texto).match(/@@RESULTADO (.*)/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

function textoLimpo(texto) {
  return String(texto).split(/\r?\n/).filter((l) => !l.startsWith('@@RESULTADO')).join('\n').trim();
}

// Roda atualizar.cjs e devolve { resultado, log } (nunca rejeita).
function executarAtualizar(args, aoReceber) {
  return new Promise((resolve) => {
    let log = '';
    let child;
    try {
      child = spawn(process.execPath, ['atualizar.cjs', ...args], { cwd: root, windowsHide: true });
    } catch (err) {
      resolve({ resultado: { estado: 'erro', mensagem: err.message }, log: err.message });
      return;
    }
    const limite = setTimeout(() => encerrarArvore(child), 20 * 60 * 1000);
    const juntar = (c) => { log += c.toString(); if (aoReceber) aoReceber(log); };
    child.stdout.on('data', juntar);
    child.stderr.on('data', juntar);
    child.on('error', (err) => { clearTimeout(limite); resolve({ resultado: { estado: 'erro', mensagem: err.message }, log }); });
    child.on('exit', () => {
      clearTimeout(limite);
      resolve({ resultado: resultadoDoTexto(log) || { estado: 'erro', mensagem: 'A atualização terminou sem resposta.' }, log });
    });
  });
}

const server = http.createServer(async (req, res) => {
  const bloqueio = bloqueioDeSeguranca(req);
  if (bloqueio) {
    send(res, 403, bloqueio, 'text/plain; charset=utf-8');
    return;
  }
  const url = new URL(req.url || '/', 'http://127.0.0.1:' + port);

  if (req.method === 'GET' && url.pathname === '/favicon.ico') {
    res.writeHead(204, { 'Cache-Control': 'no-store' });
    res.end();
    return;
  }

  if (req.method === 'GET' && (url.pathname === '/guia' || url.pathname === '/guia.html')) {
    send(res, 200, fs.readFileSync(path.join(root, 'guia.html')), 'text/html; charset=utf-8');
    return;
  }

  if (req.method === 'GET' && (url.pathname === '/exemplo' || url.pathname === '/exemplo/')) {
    send(res, 200, fs.readFileSync(path.join(root, 'exemplo.html')), 'text/html; charset=utf-8');
    return;
  }

  // Cria (ou recria) o teste de exemplo. A versão anterior, se houver, vai para as cópias de segurança.
  if (req.method === 'POST' && url.pathname === '/api/exemplo') {
    if (running) {
      send(res, 409, 'Espere o teste atual terminar.', 'text/plain; charset=utf-8');
      return;
    }
    const dest = path.join(playwrightDir, EXEMPLO_ARQUIVO);
    backupSeExistir(dest);
    fs.writeFileSync(dest, exemploSpec(port), 'utf8');
    send(res, 200, JSON.stringify({ fileName: EXEMPLO_ARQUIVO }), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/roteiro.html')) {
    send(res, 200, fs.readFileSync(path.join(root, 'roteiro.html')), 'text/html; charset=utf-8');
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/tests') {
    send(res, 200, JSON.stringify({ files: listTests() }), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/tests/file') {
    const engine = engineOf(url.searchParams.get('engine'));
    const fileName = safeName(url.searchParams.get('name'), engine);
    if (!fileName) {
      send(res, 400, 'Nome inválido', 'text/plain; charset=utf-8');
      return;
    }
    const dest = path.join(folderOf(engine), fileName);
    if (!fs.existsSync(dest)) {
      send(res, 404, 'Teste não encontrado', 'text/plain; charset=utf-8');
      return;
    }
    const code = fs.readFileSync(dest, 'utf8');
    send(res, 200, JSON.stringify({ fileName, engine, code, passos: passosDoTeste(code), passosComLinha: linhasDosPassos(code), semVerificacao: !hasVerification(code) }), 'application/json; charset=utf-8');
    return;
  }

  // Exclui um passo de um teste (inclusive gravado no Chrome), com cópia de segurança antes.
  if (req.method === 'POST' && url.pathname === '/api/tests/passo/excluir') {
    const body = await readJson(req, res);
    if (!body) return;
    if (running) {
      send(res, 409, 'Espere o teste terminar antes de mudar o arquivo.', 'text/plain; charset=utf-8');
      return;
    }
    const fileName = safeName(body.fileName);
    const dest = fileName && path.join(playwrightDir, fileName);
    if (!dest || !fs.existsSync(dest)) {
      send(res, 404, 'Teste não encontrado.', 'text/plain; charset=utf-8');
      return;
    }
    const novo = excluirPasso(fs.readFileSync(dest, 'utf8'), body.linha, body.texto);
    if (novo === null) {
      send(res, 409, 'Não consegui excluir esse passo com segurança (o teste pode ter mudado). Recarregue o teste e tente de novo.', 'text/plain; charset=utf-8');
      return;
    }
    const backup = backupSeExistir(dest);
    fs.writeFileSync(dest, novo, 'utf8');
    send(res, 200, JSON.stringify({ ok: true, backup }), 'application/json; charset=utf-8');
    return;
  }

  // Acrescenta "Verificar que aparece o texto" no fim de um teste (inclusive gravado no Chrome).
  if (req.method === 'POST' && url.pathname === '/api/tests/verificacao') {
    const body = await readJson(req, res);
    if (!body) return;
    if (running) {
      send(res, 409, 'Espere o teste terminar antes de mudar o arquivo.', 'text/plain; charset=utf-8');
      return;
    }
    const fileName = safeName(body.fileName);
    const dest = fileName && path.join(playwrightDir, fileName);
    if (!dest || !fs.existsSync(dest)) {
      send(res, 404, 'Teste não encontrado.', 'text/plain; charset=utf-8');
      return;
    }
    const texto = String(body.texto || '').trim().slice(0, 300);
    const novo = adicionarVerificacao(fs.readFileSync(dest, 'utf8'), texto);
    if (!novo) {
      send(res, 400, texto ? 'Não consegui achar o fim do teste para acrescentar a verificação.' : 'Escreva o texto que deve aparecer na tela.', 'text/plain; charset=utf-8');
      return;
    }
    const backup = backupSeExistir(dest);
    fs.writeFileSync(dest, novo, 'utf8');
    send(res, 200, JSON.stringify({ ok: true, backup, passos: passosDoTeste(novo) }), 'application/json; charset=utf-8');
    return;
  }

  // Cópias de segurança (testes substituídos ou excluídos), da mais nova para a mais velha.
  if (req.method === 'GET' && url.pathname === '/api/backups') {
    send(res, 200, JSON.stringify({ copias: listarCopias() }), 'application/json; charset=utf-8');
    return;
  }

  // Recupera uma cópia: ela volta para a lista de testes. Se o teste existir, a versão atual vira cópia antes.
  if (req.method === 'POST' && url.pathname === '/api/backups/restaurar') {
    const body = await readJson(req, res);
    if (!body) return;
    const copia = listarCopias().find((c) => c.arquivo === String(body.arquivo || ''));
    if (!copia) {
      send(res, 404, 'Essa cópia não existe mais.', 'text/plain; charset=utf-8');
      return;
    }
    const dest = path.join(playwrightDir, copia.teste + '.spec.js');
    backupSeExistir(dest);
    fs.copyFileSync(path.join(backupDir, copia.arquivo), dest);
    send(res, 200, JSON.stringify({ restaurado: copia.teste + '.spec.js' }), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/tests') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      send(res, 400, 'JSON inválido', 'text/plain; charset=utf-8');
      return;
    }

    const engine = engineOf(body.engine);
    const fileName = safeName(body.fileName, engine);
    const code = normalizeSpec(String(body.code || ''));
    const recognizable = code.includes("from '@playwright/test'");
    if (!fileName || !recognizable || code.length > 200000) {
      send(res, 400, 'Nome ou código inválido.', 'text/plain; charset=utf-8');
      return;
    }

    const dest = path.join(folderOf(engine), fileName);
    if (fs.existsSync(dest) && body.overwrite !== true) {
      send(res, 409, 'Já existe um teste com o nome ' + fileName + '.', 'text/plain; charset=utf-8');
      return;
    }
    const backup = backupSeExistir(dest);
    fs.writeFileSync(dest, code, 'utf8');
    const relative = path.relative(root, dest).split(path.sep).join('/');
    send(res, 200, JSON.stringify({ path: relative, engine, backup }), 'application/json; charset=utf-8');
    return;
  }

  // Excluir um teste: antes de apagar, guarda uma cópia em .roteiro/backup (dá para recuperar).
  if (req.method === 'POST' && url.pathname === '/api/tests/delete') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      send(res, 400, 'JSON inválido', 'text/plain; charset=utf-8');
      return;
    }
    const fileName = safeName(body.fileName);
    if (!fileName) {
      send(res, 400, 'Nome inválido', 'text/plain; charset=utf-8');
      return;
    }
    const dest = path.join(playwrightDir, fileName);
    if (!fs.existsSync(dest)) {
      send(res, 404, 'Teste não encontrado', 'text/plain; charset=utf-8');
      return;
    }
    const backup = backupSeExistir(dest);
    fs.unlinkSync(dest);
    send(res, 200, JSON.stringify({ excluido: fileName, backup }), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/run') {
    send(res, 200, JSON.stringify(runState), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/run') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      send(res, 400, 'JSON inválido', 'text/plain; charset=utf-8');
      return;
    }
    if (running) {
      send(res, 409, 'Já existe um teste em execução. Espere a janela fechar.', 'text/plain; charset=utf-8');
      return;
    }
    const engine = engineOf(body.engine);
    const fileName = safeName(body.fileName, engine);
    const spec = fileName && path.join(folderOf(engine), fileName);
    if (!spec || !fs.existsSync(spec)) {
      send(res, 404, 'Salve o teste antes de rodar.', 'text/plain; charset=utf-8');
      return;
    }
    const relative = path.relative(root, spec).split(path.sep).join('/');
    const headed = body.headed !== false;
    startTestRun(res, engine, [relative], headed, 1, false);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/ambientes') {
    send(res, 200, JSON.stringify(lerAmbientes()), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/ambientes') {
    const body = await readJson(req, res);
    if (!body) return;
    const salvo = gravarAmbientes(body);
    scrubAllSpecs();
    send(res, 200, JSON.stringify(salvo), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/run-all') {
    const body = await readJson(req, res);
    if (!body) return;
    if (running) {
      send(res, 409, 'Já existe um teste em execução. Espere terminar.', 'text/plain; charset=utf-8');
      return;
    }
    const available = fs.readdirSync(playwrightDir).filter((f) => f.endsWith('.spec.js'));
    const asked = Array.isArray(body.files) && body.files.length ? body.files : available;
    const files = asked
      .map((name) => safeName(name, 'playwright'))
      .filter((name) => name && available.includes(name))
      .map((name) => 'tests/e2e/gravados/' + name);
    if (!files.length) {
      send(res, 400, 'Nenhum teste para rodar.', 'text/plain; charset=utf-8');
      return;
    }
    const headed = body.headed === true;
    const workers = headed ? 1 : Math.min(4, Math.max(1, Number(body.workers) || 2));
    startTestRun(res, 'playwright', files, headed, workers);
    if (runState.status === 'running') runState.lote = true;
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/versao') {
    send(res, 200, JSON.stringify(versaoAtual()), 'application/json; charset=utf-8');
    return;
  }

  // Só consulta (não altera nada): existe versão nova no GitHub?
  if (req.method === 'GET' && url.pathname === '/api/atualizacao') {
    const { resultado } = await executarAtualizar(['--verificar']);
    send(res, 200, JSON.stringify(resultado), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/atualizar') {
    send(res, 200, JSON.stringify({ ...atualizacao, log: textoLimpo(atualizacao.log) }), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/atualizar') {
    if (running) {
      send(res, 409, 'Espere o teste terminar (ou clique em Parar) antes de atualizar.', 'text/plain; charset=utf-8');
      return;
    }
    if (atualizacao.status === 'running') {
      send(res, 409, 'Já está atualizando.', 'text/plain; charset=utf-8');
      return;
    }
    atualizacao = { status: 'running', log: '', resultado: null, reiniciando: false };
    const estado = atualizacao;
    executarAtualizar([], (log) => { estado.log = log; }).then(({ resultado, log }) => {
      estado.log = log;
      estado.resultado = resultado;
      estado.status = resultado.estado === 'atualizado' ? 'atualizado' : resultado.estado === 'igual' ? 'igual' : 'erro';
      if (estado.status === 'atualizado' && process.env.ROTEIRO_LAUNCHER) {
        estado.reiniciando = true;
        setTimeout(() => process.exit(CODIGO_REINICIAR), 2500);
      }
    });
    send(res, 202, JSON.stringify({ started: true }), 'application/json; charset=utf-8');
    return;
  }

  // Cria o relatório de bug: guarda print/vídeo/passo a passo numa pasta que não é apagada e devolve o texto.
  if (req.method === 'POST' && url.pathname === '/api/bug') {
    const body = await readJson(req, res);
    if (!body) return;
    const resultados = runState.results;
    const item = resultados && resultados.items.find((i) => i.status === 'failed' && i.file === body.file && i.title === body.title);
    if (!item) {
      send(res, 404, 'Não encontrei esse resultado. Rode o teste de novo e crie o relatório em seguida.', 'text/plain; charset=utf-8');
      return;
    }
    const quando = new Date();
    const carimbo = quando.getFullYear() + '-' + dois(quando.getMonth() + 1) + '-' + dois(quando.getDate()) + '_' + dois(quando.getHours()) + '-' + dois(quando.getMinutes()) + '-' + dois(quando.getSeconds());
    const nome = item.file.replace(/\.spec\.js$/, '').replace(/[^a-z0-9-_]/gi, '-');
    const dir = path.join(bugsDir, carimbo + '_' + nome);
    fs.mkdirSync(dir, { recursive: true });
    const evidencias = [];
    [[item.screenshot, 'print-da-falha.png', 'print da falha'], [item.video, 'video-da-falha.webm', 'vídeo da execução'], [item.trace, 'passo-a-passo.zip', 'passo a passo da execução (os devs abrem arrastando o arquivo em https://trace.playwright.dev, que roda no próprio navegador, ou com npx playwright show-trace)']]
      .forEach(([rel, destino, descricao]) => {
        if (!rel) return;
        try {
          fs.copyFileSync(path.join(root, rel), path.join(dir, destino));
          evidencias.push(destino + ' — ' + descricao);
        } catch { /* o arquivo já foi apagado por outra execução */ }
      });
    const texto = montarRelatorio(item, resultados, quando, evidencias);
    fs.writeFileSync(path.join(dir, 'relatorio-do-bug.md'), texto, 'utf8');
    abrirPasta(dir);
    send(res, 200, JSON.stringify({ texto, pasta: path.relative(root, dir).split(path.sep).join('/') }), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/parar') {
    if (!running) {
      send(res, 200, JSON.stringify({ parado: false }), 'application/json; charset=utf-8');
      return;
    }
    if (runState.kind === 'record') {
      send(res, 409, 'Para encerrar a gravação, feche a janela do Chrome.', 'text/plain; charset=utf-8');
      return;
    }
    const child = running;
    runState.parado = true;
    const terminou = new Promise((resolve) => { child.once('exit', resolve); setTimeout(resolve, 8000); });
    encerrarArvore(child);
    await terminou;
    send(res, 200, JSON.stringify({ parado: true }), 'application/json; charset=utf-8');
    return;
  }

  // Abre o Trace Viewer do Playwright (linha do tempo da falha, com a tela em cada passo) numa janela.
  if (req.method === 'POST' && url.pathname === '/api/trace') {
    const body = await readJson(req, res);
    if (!body) return;
    const rel = String(body.path || '');
    // O caminho vai para um comando de terminal: só aceita o formato exato que o Playwright gera.
    if (!/^test-results\/[A-Za-z0-9_.\-\/]+\/trace\.zip$/.test(rel) || rel.includes('..')) {
      send(res, 400, 'Caminho inválido.', 'text/plain; charset=utf-8');
      return;
    }
    if (!fs.existsSync(path.join(root, rel))) {
      send(res, 404, 'Esse registro já foi apagado por uma execução mais nova. Rode o teste de novo.', 'text/plain; charset=utf-8');
      return;
    }
    try {
      const child = spawn('npx', ['playwright', 'show-trace', rel], { cwd: root, shell: true, windowsHide: false, env: browserEnv(true), stdio: 'ignore' });
      janelasDeTrace.add(child);
      child.on('exit', () => janelasDeTrace.delete(child));
      child.on('error', () => janelasDeTrace.delete(child));
    } catch (err) {
      send(res, 500, err.message, 'text/plain; charset=utf-8');
      return;
    }
    send(res, 202, JSON.stringify({ aberto: true }), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/arquivo') {
    const abs = path.resolve(root, String(url.searchParams.get('path') || ''));
    const allowed = path.join(root, 'test-results') + path.sep;
    if (!abs.startsWith(allowed) || !fs.existsSync(abs)) {
      send(res, 404, 'Não encontrado', 'text/plain; charset=utf-8');
      return;
    }
    const types = { '.png': 'image/png', '.webm': 'video/webm', '.zip': 'application/zip' };
    send(res, 200, fs.readFileSync(abs), types[path.extname(abs)] || 'application/octet-stream');
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/import') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      send(res, 400, 'JSON inválido', 'text/plain; charset=utf-8');
      return;
    }
    const fileName = safeName(body.fileName, 'playwright');
    const code = recordingToSpec(body.source, body.title || fileName);
    if (!fileName || !code || code.length > 200000 || !code.includes("from '@playwright/test'")) {
      send(res, 400, 'A gravação não tem passos que o Playwright reconhece. Exporte o JSON ou o script Puppeteer do Recorder do Chrome.', 'text/plain; charset=utf-8');
      return;
    }
    const dest = path.join(playwrightDir, fileName);
    if (fs.existsSync(dest) && body.overwrite !== true) {
      send(res, 409, 'Já existe um teste com o nome ' + fileName + '.', 'text/plain; charset=utf-8');
      return;
    }
    const backup = backupSeExistir(dest);
    fs.writeFileSync(dest, normalizeSpec(code), 'utf8');
    const relative = path.relative(root, dest).split(path.sep).join('/');
    send(res, 200, JSON.stringify({ path: relative, fileName, engine: 'playwright', backup }), 'application/json; charset=utf-8');
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/record') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      send(res, 400, 'JSON inválido', 'text/plain; charset=utf-8');
      return;
    }
    if (running) {
      send(res, 409, 'Feche a janela de gravação ou espere o teste terminar.', 'text/plain; charset=utf-8');
      return;
    }
    const fileName = safeName(body.fileName, 'playwright');
    const target = safeUrl(body.url);
    if (!fileName || !target) {
      send(res, 400, 'Informe um nome de arquivo e uma URL http(s).', 'text/plain; charset=utf-8');
      return;
    }
    const dest = path.join(playwrightDir, fileName);
    const relative = path.relative(root, dest).split(path.sep).join('/');
    if (fs.existsSync(dest) && body.overwrite !== true) {
      send(res, 409, 'Já existe um teste com o nome ' + fileName + '.', 'text/plain; charset=utf-8');
      return;
    }
    // O gravador substitui o arquivo ao salvar: guarda a versão anterior antes.
    backupSeExistir(dest);
    // Usa o Google Chrome se estiver instalado; senão, o Chromium que o Playwright baixou.
    const channel = chromeInstalled() ? ['--channel', 'chrome'] : [];
    const args = ['playwright', 'codegen', ...channel, '--target', 'playwright-test', '--output', relative, target];
    runState = { status: 'running', code: null, log: '', kind: 'record', file: dest, results: null };
    try {
      running = spawn('npx', args, {
        cwd: root,
        shell: true,
        windowsHide: false,
        env: browserEnv(true),
      });
    } catch (err) {
      running = null;
      runState = { status: 'error', code: null, log: err.message, kind: 'record' };
      send(res, 500, err.message, 'text/plain; charset=utf-8');
      return;
    }
    watchRun(running);
    send(res, 202, JSON.stringify({ started: true, fileName, path: relative }), 'application/json; charset=utf-8');
    return;
  }

  send(res, 404, 'Não encontrado', 'text/plain; charset=utf-8');
});

// Funções puras exportadas para os testes da própria ferramenta (npm test). Importar não liga o servidor.
export {
  valorDoPasso, descreverPasso, passosParaReproduzir, passosDoTeste, linhasDosPassos, excluirPasso, exemploSpec,
  nomearTesteGravado, adicionarVerificacao, classificarFalha, hasVerification, recordingToSpec,
};

const executadoDireto = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) iniciarServidor();

function iniciarServidor() {
process.on('exit', () => janelasDeTrace.forEach(encerrar));
process.on('SIGINT', () => process.exit(0));

scrubAllSpecs();

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error('');
    console.error('A porta ' + port + ' já está em uso. Provavelmente o Roteiro já está aberto em outra janela.');
    console.error('Abra http://127.0.0.1:' + port + ' no navegador, ou feche a outra janela e tente de novo.');
    console.error('Para usar outra porta: defina PORT (ex.: PORT=4180).');
  } else {
    console.error('Não foi possível iniciar o Roteiro: ' + (err && err.message));
  }
  process.exit(1);
});

server.listen(port, '127.0.0.1', () => {
  console.log('Roteiro em http://127.0.0.1:' + port);
  console.log('Testes em tests/e2e/gravados');
});
}
