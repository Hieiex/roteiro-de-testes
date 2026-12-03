// Testes da própria ferramenta (não do sistema testado). Rodar com: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  valorDoPasso, descreverPasso, passosDoTeste, linhasDosPassos, excluirPasso, exemploSpec,
  nomearTesteGravado, adicionarVerificacao, classificarFalha, hasVerification,
} from '../../servidor.js';

const GRAVADO = [
  "import { test, expect } from '@playwright/test';",
  '',
  "test('a', async ({ page }) => {",
  "  await page.goto('/');",
  "  await page.getByRole('link', { name: 'Checkboxes' }).click();",
  "  await page.getByRole('checkbox').first().check();",
  '});',
].join('\n');

test('excluir passo: tira só a linha certa', () => {
  const passos = linhasDosPassos(GRAVADO);
  assert.deepEqual(passos.map((p) => p.texto), ['Abrir a página "/"', 'Clicar em "Checkboxes"', 'Marcar "checkbox"']);
  const novo = excluirPasso(GRAVADO, passos[1].linha, passos[1].texto);
  assert.deepEqual(passosDoTeste(novo), ['Abrir a página "/"', 'Marcar "checkbox"']);
});

test('excluir passo: recusa se o arquivo mudou desde que a pessoa viu', () => {
  const passos = linhasDosPassos(GRAVADO);
  assert.equal(excluirPasso(GRAVADO, passos[1].linha, 'Clicar em "Outra coisa"'), null);
  assert.equal(excluirPasso(GRAVADO, 0, 'qualquer'), null); // linha do import não é passo
});

test('excluir passo: recusa passo que ocupa mais de uma linha', () => {
  const code = "test('a', async ({ page }) => {\n  await page.getByRole('button', {\n    name: 'Salvar' }).click();\n});";
  const [p] = linhasDosPassos(code);
  assert.equal(excluirPasso(code, p.linha, p.texto), null);
});

test('teste de exemplo: abre a página de exemplo da porta certa e confere o resultado', () => {
  const code = exemploSpec(4180);
  assert.match(code, /page\.goto\('http:\/\/127\.0\.0\.1:4180\/exemplo'\)/);
  assert.ok(hasVerification(code));
  assert.deepEqual(passosDoTeste(code), [
    'Abrir a página "http://127.0.0.1:4180/exemplo"',
    'Preencher o campo "E-mail" com "maria@exemplo.com"',
    'Preencher o campo "Senha" com "1234"',
    'Clicar em "Entrar"',
    'Verificar que aparece o texto "Bem-vinda, Maria!"',
  ]);
});

test('relatório: valor do passo com campo e valor (editor)', () => {
  assert.equal(valorDoPasso("await page.fill('#user', 'tomsmith');"), ' com "tomsmith"');
});

test('relatório: valor do passo gravado (um argumento)', () => {
  assert.equal(valorDoPasso("await page.getByLabel('Usuário').fill('maria');"), ' com "maria"');
});

test('relatório: valor com aspas escapadas', () => {
  assert.equal(valorDoPasso("await page.getByLabel('Nome').fill('D\\'Ávila');"), ' com "D\'Ávila"');
});

test('relatório: e-mail e senha nunca aparecem', () => {
  assert.equal(valorDoPasso("await page.getByLabel('E-mail').fill(EMAIL);"), ' com o e-mail do ambiente');
  assert.equal(valorDoPasso("await page.fill('#senha', PASSWORD);"), ' com a senha do ambiente');
});

test('passos novos do editor (nome da tela) são descritos em português', () => {
  assert.equal(
    descreverPasso("await page.getByLabel('Username').or(page.getByPlaceholder('Username')).first().fill('tomsmith');"),
    'Preencher o campo "Username"',
  );
  assert.equal(
    descreverPasso("await page.getByRole('button', { name: 'Login' }).or(page.getByRole('link', { name: 'Login' })).or(page.getByText('Login', { exact: true })).first().click();"),
    'Clicar em "Login"',
  );
});

test('teste gravado ganha o nome do arquivo no lugar de "test"', () => {
  const gravado = "import { test, expect } from '@playwright/test';\n\ntest('test', async ({ page }) => {\n  await page.goto('/');\n});\n";
  const saida = nomearTesteGravado(gravado, 'C:/x/login-valido.spec.js');
  assert.match(saida, /test\('login-valido', async/);
  // Não mexe em títulos que já foram escolhidos por alguém.
  assert.equal(nomearTesteGravado(saida.replace('login-valido', 'meu teste'), 'outro.spec.js'), saida.replace('login-valido', 'meu teste'));
});

test('adicionar verificação no fim do teste', () => {
  const code = "import { test } from '@playwright/test';\n\ntest('a', async ({ page }) => {\n  await page.goto('/');\n});\n";
  const novo = adicionarVerificacao(code, "Bem-vindo, D'Ávila");
  assert.ok(hasVerification(novo));
  assert.match(novo, /import \{ test, expect \}/);
  assert.match(novo, /getByText\('Bem-vindo, D\\'Ávila'\)[^\n]*\n\}\);/);
  assert.equal(adicionarVerificacao(code, '   '), null);
});

test('passos do teste em português', () => {
  const code = "test('a', async ({ page }) => {\n  await page.goto('/login');\n  await page.getByLabel('Senha').fill(PASSWORD);\n  await page.getByRole('button', { name: 'Entrar' }).click();\n});";
  assert.deepEqual(passosDoTeste(code), [
    'Abrir a página "/login"',
    'Preencher o campo "Senha" com a senha do ambiente',
    'Clicar em "Entrar"',
  ]);
});

test('mais de um elemento numa verificação NÃO é sugerido como bug do sistema', () => {
  const msg = "Error: expect(locator).toBeVisible() failed\n\nLocator: getByText('Sistema de exemplo')\nError: strict mode violation: getByText('Sistema de exemplo') resolved to 2 elements";
  const c = classificarFalha(msg);
  assert.equal(c.tipo, 'elemento');
  assert.match(c.dica, /mais de um/i);
});

test('elemento não encontrado lembra de conferir o nome', () => {
  const c = classificarFalha("TimeoutError: page.fill: Timeout 15000ms exceeded. waiting for locator('Username')");
  assert.equal(c.tipo, 'elemento');
  assert.match(c.dica, /exatamente como aparece na tela/);
});
