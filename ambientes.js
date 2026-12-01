// Ambientes de teste (ex.: "local", "qa"): cada um tem a URL do sistema e o login.
// Ficam em ambientes.json, só neste computador (não vai para o Git). Usado pelo servidor e pelo playwright.config.ts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const arquivo = path.join(root, 'ambientes.json');
const arquivoAntigo = path.join(root, 'credenciais.json');
const NOME_PADRAO = 'Padrão';

function texto(valor, max) {
  return String(valor ?? '').slice(0, max);
}

export function origemDe(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : '';
  } catch {
    return '';
  }
}

function normalizar(dados) {
  const entrada = dados && typeof dados === 'object' ? dados.ambientes : null;
  const ambientes = {};
  Object.keys(entrada && typeof entrada === 'object' ? entrada : {}).slice(0, 30).forEach((nome) => {
    const limpo = texto(nome, 40).trim();
    const item = entrada[nome] || {};
    if (!limpo || ambientes[limpo]) return;
    const url = texto(item.url, 500).trim();
    ambientes[limpo] = { url: origemDe(url) ? url : '', email: texto(item.email, 200), senha: texto(item.senha, 200) };
  });
  if (!Object.keys(ambientes).length) ambientes[NOME_PADRAO] = { url: '', email: '', senha: '' };
  const atual = ambientes[dados && dados.atual] ? dados.atual : Object.keys(ambientes)[0];
  return { atual, ambientes };
}

export function lerAmbientes() {
  try {
    return normalizar(JSON.parse(fs.readFileSync(arquivo, 'utf8')));
  } catch {
    // Primeira vez: aproveita o e-mail e a senha que já estavam em credenciais.json.
    let antigo = {};
    try { antigo = JSON.parse(fs.readFileSync(arquivoAntigo, 'utf8')); } catch { /* nada a migrar */ }
    const dados = normalizar({ atual: NOME_PADRAO, ambientes: { [NOME_PADRAO]: { url: '', email: antigo.email, senha: antigo.senha } } });
    try { fs.writeFileSync(arquivo, JSON.stringify(dados, null, 2), 'utf8'); } catch { /* sem permissão: segue em memória */ }
    return dados;
  }
}

export function gravarAmbientes(dados) {
  const limpo = normalizar(dados);
  fs.writeFileSync(arquivo, JSON.stringify(limpo, null, 2), 'utf8');
  return limpo;
}

export function ambienteAtual() {
  const dados = lerAmbientes();
  return { nome: dados.atual, ...dados.ambientes[dados.atual] };
}

// Entrega o ambiente escolhido aos testes por variáveis de ambiente. Não sobrescreve o que já foi definido
// (assim `TESTE_URL=... npm run e2e` continua valendo).
export function aplicarAmbienteNoProcesso(env, forcar = false) {
  const amb = ambienteAtual();
  const defina = (nome, valor) => { if (forcar || env[nome] === undefined) env[nome] = valor; };
  defina('TESTE_URL', origemDe(amb.url));
  defina('TESTE_EMAIL', amb.email);
  defina('TESTE_SENHA', amb.senha);
  defina('TESTE_AMBIENTE', amb.nome);
  return amb;
}
