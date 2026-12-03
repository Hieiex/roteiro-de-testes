# Manual de instalação do Roteiro

**Repositório:** https://github.com/Hieiex/roteiro-de-testes

Este manual leva você, passo a passo, da máquina sem nada até o primeiro teste rodando. Não precisa saber programar. Tempo estimado: **10 a 15 minutos** (a maior parte é esperar o download na primeira vez).

> Para o dia a dia depois de instalado, veja o **Guia de uso** (uma página): dentro do Roteiro, clique em **📖 Guia de uso**.

---

## Antes de começar

| Você precisa de | Como saber / onde conseguir |
|---|---|
| **Windows 10 ou 11** | O Roteiro foi desenvolvido e testado no Windows. |
| **Git** | Passo 1 abaixo. |
| **Node.js 20 ou mais novo** | O Roteiro tenta instalar sozinho (Passo 3). Se preferir, instale antes em https://nodejs.org (botão **LTS**, opções padrão). |
| **Internet** na primeira vez | Depois de instalado, o Roteiro abre mesmo sem internet. |
| **Cerca de 700 MB livres** | Para o navegador de teste que o Roteiro baixa. |
| **Acesso ao sistema que será testado** | Por exemplo, VPN ligada se o ambiente for interno. |

---

## Passo 1: instalar o Git

1. Acesse https://git-scm.com/download/win e baixe o instalador.
2. Execute e clique em **Next** até o fim (as opções padrão servem).

> Para saber se já tem: abra o menu Iniciar, digite `cmd`, abra o **Prompt de Comando** e digite `git --version`. Se aparecer um número de versão, já está instalado e você pode ir ao Passo 2.

## Passo 2: baixar o Roteiro (clone)

1. Escolha onde o Roteiro vai ficar. Sugestão: **`C:\`** (evite pastas sincronizadas, como OneDrive, porque o Roteiro cria muitos arquivos).
2. Abra o **Prompt de Comando** (menu Iniciar → digite `cmd`) e digite, uma linha de cada vez, apertando Enter:

```
cd C:\
git clone https://github.com/Hieiex/roteiro-de-testes.git
```

3. Vai surgir a pasta **`C:\roteiro-de-testes`**. É nela que o Roteiro vive.

> Usar o botão "Download ZIP" do GitHub também funciona para rodar, **mas essa cópia não consegue se atualizar sozinha**. Use o `git clone`.

## Passo 3: abrir pela primeira vez

1. Abra a pasta `C:\roteiro-de-testes` e dê **duplo clique em `iniciar.bat`**.
2. Vai abrir uma **janela preta**. **Não feche**: ela é o próprio Roteiro rodando. Ela mostra o andamento:
   - Se o Node.js não estiver instalado, aparece *"Node.js nao encontrado. Tentando instalar automaticamente..."*. Pode surgir um **pedido de permissão do Windows**: aceite.
   - *"Primeira vez: instalando dependências..."*
   - *"Baixando o navegador de teste..."* (é o trecho mais demorado; leva alguns minutos conforme a internet).
   - *"Abrindo o Roteiro em http://127.0.0.1:4173"*
3. O navegador abre sozinho no Roteiro.

Nas próximas vezes não baixa nada e abre em poucos segundos, mesmo sem internet.

## Passo 4: conferir que deu certo

Você deve ver a tela **📝 Roteiro**, com os blocos **1. Ambiente**, **2. Gravar um teste** e **3. Rodar os testes**, e no topo **"Versão x.y.z"**.

Agora faça a prova final, que leva menos de um minuto e não precisa configurar nada:

1. Em **2. Gravar um teste**, clique em **▶ Experimentar com um teste de exemplo**.
2. Uma janela do navegador abre sozinha, preenche um login de exemplo e fecha.
3. Em **3. Rodar os testes** aparece **✔ exemplo de login**. Se apareceu, **a instalação está funcionando**.

O teste de exemplo roda num "sistema de mentira" que o próprio Roteiro mostra, não no seu sistema. Ele fica na lista com a etiqueta **exemplo** e não entra quando você roda os seus testes. Quando não precisar mais dele, clique em **Excluir o teste de exemplo**.

Se aparecer uma mensagem de erro na janela preta, ou o exemplo falhar, vá para **Se algo der errado**, no fim deste manual.

## Passo 5: configurar o ambiente

Em **1. Ambiente**:

1. Em **URL do sistema**, digite o endereço completo do sistema a testar, começando com `https://` (ou `http://`). Exemplo: `https://ambiente-qa.com.br`.
2. Preencha o **e-mail** e a **senha** que o teste deve usar para entrar.
3. Pronto: tudo é salvo sozinho, **somente neste computador** (arquivo `ambientes.json`, que nunca vai para o GitHub).

Para ter mais de um lugar de teste (por exemplo, `qa` e `homologação`), use **+ Novo ambiente**. O mesmo teste roda em qualquer um: é só trocar a lista.

## Passo 6: receber os testes

Os testes **não vêm no clone** (ficam fora do repositório de propósito). Quem criou os testes envia os arquivos terminados em **`.spec.js`**. Copie todos para a pasta:

```
C:\roteiro-de-testes\tests\e2e\gravados
```

Volte ao Roteiro e aperte **F5**: os testes aparecem na lista de **3. Rodar os testes**. Você também pode **gravar os seus** em **2. Gravar um teste**.

## Passo 7: rodar o primeiro teste

1. Em **3. Rodar os testes**, marque o teste desejado (o de exemplo fica desmarcado de propósito).
2. Marque **"Ver o navegador rodando"** para acompanhar na tela (recomendado na primeira vez).
3. Clique em **Rodar selecionados**.
4. No fim aparece o resultado: **✔ passou** ou **✘ falhou** (com o passo e o motivo).

---

## No dia a dia

| Quero… | Faça |
|---|---|
| **Abrir o Roteiro** | Duplo clique em `iniciar.bat`. |
| **Criar um atalho** | Botão direito em `iniciar.bat` → **Enviar para** → **Área de trabalho (criar atalho)**. |
| **Encerrar** | Feche a **janela preta**. |
| **Atualizar** | Quando houver versão nova aparece um aviso 🔔 no topo do Roteiro: clique em **Atualizar agora**. Se o Roteiro não abrir, dê duplo clique em `atualizar.bat`. Seus testes e ambientes não mudam. |
| **Ler o guia** | Clique em **📖 Guia de uso** no topo do Roteiro. |

---

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| *"Nao consegui instalar o Node.js sozinho"* | Instale o Node.js em https://nodejs.org (botão **LTS**, opções padrão), feche a janela e abra o `iniciar.bat` de novo. |
| *"O Node.js desta maquina e antigo"* | Instale o Node.js **LTS** (versão 20 ou mais nova) e abra de novo. |
| *"Falha ao instalar as dependências"* | Confira a internet ou o proxy da empresa. Se persistir, envie a mensagem da janela preta ao TI. |
| *"Não consegui baixar o navegador de teste"* | Internet, proxy ou antivírus bloqueando o download. Corrija e abra o `iniciar.bat` de novo: ele tenta baixar outra vez. |
| *"A porta 4173 está ocupada por outro programa"* | Feche o outro programa que usa essa porta, ou peça ajuda ao TI para usar outra porta. |
| O navegador abre, mas fica **"Não encontrado"** | Você abriu uma versão antiga ainda aberta. Feche a janela preta e abra o `iniciar.bat` de novo. |
| *"Endereço não permitido"* | Abra o Roteiro exatamente por `http://127.0.0.1:4173`. |
| *"O ambiente … não tem URL"* | Preencha a **URL do sistema** em **1. Ambiente**. |
| *"Não consegui abrir o endereço"* (ao rodar) | Confira a URL do ambiente e se a VPN/rede está ligada. |
| Um teste travou | Clique em **■ Parar**. |
| Atualização diz que há arquivos alterados neste computador | Ela não sobrescreve nada. Peça ajuda a quem mantém o Roteiro. |

### Rede da empresa com bloqueios

Se a rede bloqueia downloads, peça ao TI para liberar o acesso a:

- `github.com` (baixar e atualizar o Roteiro);
- `registry.npmjs.org` (pacotes);
- `cdn.playwright.dev` (navegador de teste);
- `nodejs.org` (somente se o Node.js for instalado pelo Roteiro).

Se a empresa usa **proxy**, o TI pode precisar informar o endereço dele ao Git e ao npm.

---

## Para saber mais

- **Onde ficam os arquivos:** testes em `tests\e2e\gravados`, ambientes e senhas em `ambientes.json`, cópias de segurança em `.roteiro\backup`, relatórios de bug em `.roteiro\bugs`. **Nada disso vai para o GitHub.**
- **Segurança:** o Roteiro só aceita pedidos feitos por ele mesmo, nesta máquina (`127.0.0.1`).
- **Documentação completa:** [README](README.md).

## Desinstalar

1. **Antes de apagar**, copie para outro lugar a pasta `tests\e2e\gravados` (seus testes) e, se quiser, o arquivo `ambientes.json`.
2. Feche a janela preta do Roteiro e apague a pasta `C:\roteiro-de-testes`.
3. Opcional: para liberar os cerca de 700 MB do navegador de teste, apague a pasta `ms-playwright` em `%LOCALAPPDATA%` (digite isso na barra de endereços do Explorador). Se você usa o Playwright em outros projetos, não apague: ela é compartilhada.

## Mac e Linux

No lugar do `iniciar.bat`, use `./iniciar.sh` (e `./atualizar.sh` para atualizar), no terminal, dentro da pasta. No Linux, se o iniciador avisar que faltam bibliotecas do sistema, rode `sudo npx playwright install-deps chromium` uma vez. O Roteiro foi desenvolvido e testado no Windows; Mac e Linux não foram testados.
