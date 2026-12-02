# Regras para escrever testes do Roteiro

Este arquivo serve para **pessoas e IAs** que escrevem testes à mão para o Roteiro.
Para usar com uma IA, copie este arquivo inteiro na conversa e peça: *"Escreva o teste seguindo estas regras"*.

Um teste que segue estas regras roda em qualquer ambiente (local, QA, homologação), roda várias vezes seguidas sem quebrar e, quando falha, o Roteiro consegue dizer em qual passo foi e montar o relatório do bug.

---

## 1. Arquivo

- Pasta: `tests/e2e/gravados/`.
- Nome: só letras minúsculas, números e `-`, terminando em `.spec.js`. Ex.: `login-valido.spec.js`, `configuracoes-modo-escuro.spec.js`.
- JavaScript puro (não TypeScript), começando com:

```js
import { test, expect } from '@playwright/test';
```

- Um assunto por arquivo. Vários `test(...)` no mesmo arquivo só se forem variações do mesmo assunto.
- Funções reaproveitadas (como o login) podem ficar num arquivo `nome.helper.js` na mesma pasta e ser importadas com `import { ... } from './nome.helper.js';`.

## 2. Endereço do sistema: sempre relativo

O Roteiro completa o endereço com a URL do ambiente escolhido na tela.

```js
await page.goto('/');               // certo
await page.goto('/configuracoes');  // certo
await page.goto('https://ambiente-qa.com.br/configuracoes');  // errado: só funciona num ambiente
```

- **Nunca** copie para o teste um endereço de login com `state=`, `code_challenge=`, `session_code=` ou `tab_id=` (login OAuth/Keycloak). Esses valores valem para uma única sessão. Comece em `page.goto('/')` e deixe o sistema redirecionar para o login.
- Para conferir o endereço, use trechos ou expressões regulares: `await expect(page).toHaveURL(/\/configuracoes/);`.

## 3. E-mail e senha: nunca escritos no teste

Use as variáveis que o Roteiro preenche com o e-mail e a senha do ambiente escolhido:

```js
const EMAIL = process.env.TESTE_EMAIL ?? '';
const PASSWORD = process.env.TESTE_SENHA ?? '';

await page.getByLabel('Endereço de e-mail').fill(EMAIL);
await page.getByLabel('Senha').fill(PASSWORD);
```

## 4. Como achar os elementos (do mais estável para o menos)

1. `page.getByRole('button', { name: 'Salvar' })`: papel + nome visível. **Preferido.**
2. `page.getByLabel('Bairro')`: campo pelo rótulo.
3. `page.getByPlaceholder('Buscar')` / `page.getByText('Bem-vindo')`.
4. `page.getByTestId('...')`: se o sistema tiver `data-testid`.
5. `page.locator('#id')`: só quando não há nada acima.

Evite: classes de estilo (`.pf-v5-c-...`, `.css-1x2y3z`), `nth()`, `div > div > span` e caminhos XPath. Mudam com qualquer ajuste visual.

O navegador de teste roda em **português (pt-BR)**. Escreva os nomes como aparecem na tela em português.

## 5. Elementos cujo nome muda conforme o estado

Alguns elementos trazem o estado no nome: `"Modo escuro: Claro"` / `"Modo escuro: Escuro"`, `"Mostrar senha"` / `"Ocultar senha"`, `"Seguir"` / `"Seguindo"`. Se o teste usar o nome exato, ele só passa quando a tela começa igual à da gravação.

Use uma **expressão regular com a parte fixa do nome** e **garanta o estado final**, em vez de só clicar:

```js
// errado: só funciona se o modo escuro começar desligado, e inverte a cada rodada
await page.getByRole('switch', { name: 'Modo escuro: Claro' }).click();

// certo: funciona começando ligado ou desligado
const modoEscuro = page.getByRole('switch', { name: /Modo escuro/ });
await modoEscuro.setChecked(true);
await expect(modoEscuro).toBeChecked();
```

Para caixas de seleção e switches, use `setChecked(true/false)` ou `check()`/`uncheck()`, nunca `click()`.

## 6. Dados que ficam salvos: o teste tem que poder rodar de novo

Tudo o que o teste salva (preferências, cadastro, telefone, endereço) continua salvo na próxima rodada.

- **Preencha sempre o valor final** com `fill(...)`, que apaga o que havia antes. Não dependa do valor anterior.
- Para criar algo novo (cadastro, item), use um nome único: `` const nome = `Teste ${Date.now()}`; ``.
- Se o teste muda algo que atrapalha outros testes (ex.: tema), volte ao estado original no fim.

## 7. Todo teste confere o resultado

Um teste que só clica não pega bug. O Roteiro marca esse caso com **"⚠ sem verificação"**. Depois de cada ação importante, confira o que deveria acontecer:

```js
await expect(page.getByText('Preferência salva')).toBeVisible();
await expect(page.getByLabel('Bairro')).toHaveValue('São Joaquim');
await expect(page).toHaveURL(/\/configuracoes/);
await expect(page.getByRole('heading', { name: 'Configurações' })).toBeVisible();
```

## 8. Um passo por linha, sem esperas fixas

- Cada ação numa linha própria, começando com `await`. O Roteiro lê essas linhas para montar os "passos para reproduzir" do relatório de bug.
- **Não use** `page.waitForTimeout(...)` (espera fixa). O Playwright já espera cada elemento aparecer, por até 15 s. Para esperar algo, use um `expect(...)`.
- Não use `test.setTimeout`, `test.describe.configure`, `page.pause()` nem `test.only`.
- Não mexa no `playwright.config.ts`: idioma, tempos, vídeo e "passo a passo" já estão configurados.

## 9. Nome do teste

O texto do `test('...')` aparece na lista de resultados e no título do bug. Descreva o que se verifica:

```js
test('salvar bairro nas informações da empresa', async ({ page }) => { ... });
```

---

## Modelo completo

```js
import { test, expect } from '@playwright/test';

const EMAIL = process.env.TESTE_EMAIL ?? '';
const PASSWORD = process.env.TESTE_SENHA ?? '';

test('ligar o modo escuro nas configurações', async ({ page }) => {
  // Login (o sistema redireciona para a tela de login)
  await page.goto('/');
  await page.getByLabel('Endereço de e-mail').fill(EMAIL);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible();

  // Ir para Configurações
  await page.getByRole('link', { name: 'Configurações' }).click();
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible();

  // Garantir o modo escuro ligado (funciona com qualquer estado inicial)
  const modoEscuro = page.getByRole('switch', { name: /Modo escuro/ });
  await modoEscuro.setChecked(true);
  await expect(modoEscuro).toBeChecked();
});
```

## Checklist antes de entregar o teste

- [ ] Arquivo em `tests/e2e/gravados/`, nome `minusculas-com-hifen.spec.js`.
- [ ] Nenhum `http://` ou `https://` do sistema testado; `goto` começa com `/`.
- [ ] Nenhum e-mail ou senha escritos; usa `EMAIL` e `PASSWORD`.
- [ ] Elementos achados por papel/rótulo/texto, não por classe de estilo.
- [ ] Nenhum nome com estado (`: Claro`, `Mostrar`/`Ocultar`); switches com `setChecked`.
- [ ] Roda duas vezes seguidas e passa nas duas.
- [ ] Tem pelo menos um `expect(...)` conferindo o resultado.
- [ ] Nenhum `waitForTimeout`.
