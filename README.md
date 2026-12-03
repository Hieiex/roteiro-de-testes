# Roteiro

> Grave, rode e acompanhe testes do seu sistema, sem escrever código.

O Roteiro é para quem faz QA e quer automatizar testes sem programar. Você usa o sistema no navegador, o Roteiro grava os passos, e depois repete tudo sozinho, quantas vezes quiser, em um teste ou em vários de uma vez. Por baixo usa o [Playwright](https://playwright.dev).

## Instalação

> **Passo a passo completo, para quem nunca instalou:** [INSTALACAO.md](INSTALACAO.md) (do Git ao primeiro teste rodando, com o que fazer se algo der errado). Abaixo, o resumo.
>
> **Vai escrever testes à mão ou com outra IA?** Siga [REGRAS-PARA-TESTES.md](REGRAS-PARA-TESTES.md) (dá para colar o arquivo inteiro na conversa com a IA).

Você precisa de internet na primeira vez e do [Node.js](https://nodejs.org) (versão **20** ou mais nova). No Windows, se o Node não estiver instalado, o `iniciar.bat` tenta instalá-lo sozinho (pode aparecer um pedido de permissão). Se não conseguir, ele avisa e você instala em nodejs.org (botão LTS, opções padrão). O Google Chrome é opcional: se não tiver, o Roteiro usa o navegador que ele mesmo baixa.

```bash
git clone https://github.com/Hieiex/roteiro-de-testes.git
cd roteiro-de-testes
```

**Windows:** dê duplo clique em **`iniciar.bat`**.
**Mac/Linux:** rode `./iniciar.sh`.

O iniciador confere tudo antes de abrir (Node, dependências, navegador de teste e porta) e só instala o que falta:

- **Primeira vez:** instala as dependências e baixa o navegador de teste (várias centenas de MB; ocupa cerca de 700 MB em disco; leva alguns minutos).
- **Das próximas vezes:** não baixa nada, então **funciona sem internet** e abre em poucos segundos.
- **Se algo falhar**, ele mostra o erro em português e explica o que fazer, por exemplo quando a rede da empresa ou o antivírus bloqueia o download.
- **Se o Roteiro já estiver aberto** em outra janela, ele não tenta abrir outro: só abre o navegador nele.
- **Se a porta estiver ocupada por outro programa**, ele avisa e explica como usar outra porta.

O Roteiro abre sozinho no navegador, em **http://127.0.0.1:4173**. Para encerrar, feche a janela preta do terminal.

Para atualizar depois, veja **Atualizar o Roteiro** abaixo.

Para só **conferir o que falta** sem instalar nada (útil para o TI): `node preparar.cjs --verificar`.

No **Linux**, o navegador de teste precisa de bibliotecas do sistema. Se o iniciador avisar que faltam, rode uma vez `sudo npx playwright install-deps chromium`.

Pelo terminal, se preferir: `npm install`, `npx playwright install chromium` e `npm start`.

## Guia de uso de uma página

Dentro do Roteiro, clique em **📖 Guia de uso** (ou abra `http://127.0.0.1:4173/guia`). É uma página só, em linguagem simples, feita para a QA: do abrir ao rodar, ler o resultado, atualizar e o que fazer quando algo dá errado. Pelo botão **Imprimir / salvar em PDF** dá para gerar um PDF para mandar.

## Atualizar o Roteiro

Quando sai uma versão nova, ninguém precisa baixar nem instalar nada à mão:

1. Ao abrir o Roteiro, ele confere sozinho. Se houver novidade, aparece um aviso **🔔** no topo, com a lista do que mudou.
2. Clique em **Atualizar agora**. Ele baixa a versão nova, reinicia sozinho e a página recarrega (menos de um minuto).
3. Para conferir quando quiser: **Verificar atualização**, no topo. A versão em uso aparece ao lado.

**Seus testes, ambientes, senhas e cópias de segurança não são mexidos** (eles não fazem parte do repositório). Se a atualização trouxer pacotes ou navegador novos, o Roteiro instala sozinho.

Se o Roteiro não abrir, dê duplo clique em **`atualizar.bat`** (Mac/Linux: `./atualizar.sh`): faz a mesma coisa sem precisar da página. Ou, pelo terminal, `git pull` e abrir de novo.

Requisitos: a cópia precisa ter sido baixada com **git clone** (como na instalação acima) e ter internet. Se a atualização disser que há arquivos da ferramenta alterados nesse computador, ela **não sobrescreve nada** e avisa; peça ajuda a quem mantém o Roteiro.

### Para quem mantém o Roteiro: publicar uma atualização

1. Faça o ajuste, teste e dê `git commit` e `git push` na branch `main`.
2. Pronto. Na próxima vez que a QA abrir o Roteiro, o aviso **🔔** aparece, com a mensagem de cada commit como "novidade". **Escreva mensagens de commit que a QA entenda**, por exemplo "Passa a mostrar o motivo da falha em português", e não "fix parser".
3. Se mudar `package.json` ou `package-lock.json`, a atualização reinstala as dependências sozinha.
4. Evite reescrever o histórico (`push --force`). Se acontecer, a atualização ainda funciona: alinha com o GitHub e guarda a versão antiga numa branch local chamada `antes-da-atualizacao`.

## Criar um teste

A tela segue três passos, de cima para baixo: **1. Ambiente → 2. Gravar um teste → 3. Rodar os testes**. A parte de montar passos à mão fica recolhida em **Avançado**.

> **Primeira vez?** Clique em **▶ Experimentar com um teste de exemplo** (no passo 2). O Roteiro cria um teste pronto e roda com o navegador aberto num "sistema de exemplo" que ele mesmo mostra (funciona sem internet e sem configurar ambiente). Depois, abra **Avançado → exemplo-login** para ver como o teste foi montado, e troque o texto do último passo para ver como uma falha aparece. O exemplo fica na lista com a etiqueta **exemplo**, **desmarcado** e fora de "Marcar todos", para não se misturar com os testes do seu sistema; quando não precisar mais, use **Excluir o teste de exemplo**.

1. Em **1. Ambiente**, escolha o **ambiente** (veja "Ambientes" abaixo), informe a **URL do sistema** e, se o teste precisar de login, o **e-mail** e a **senha**. Eles ficam só no seu computador (`ambientes.json`), nunca dentro dos testes.
2. Em **2. Gravar um teste**, dê um **nome** ao teste (por exemplo `login-valido`).
3. Clique em **Gravar no Chrome**. Uma janela abre: use o sistema normalmente. Ao **fechar a janela**, o teste fica salvo e já aparece, marcado, na lista de **3. Rodar os testes**.
   - Outra opção: exporte a gravação do **Recorder** do Chrome (DevTools) e importe em "Importar uma gravação feita em outro lugar".
4. **Faça o teste conferir alguma coisa**, algo que só aparece quando deu certo (por exemplo `Bem-vindo`). Sem isso, o teste só clica e pode passar mesmo com a tela errada. Ao fechar a janela de gravação, se o teste não confere nada, o Roteiro pergunta na hora **"Como o teste sabe que deu certo?"**: escreva um texto que só aparece quando deu certo e clique em **Adicionar verificação**. (Também dá para usar os botões de verificar da barra do gravador.) Num teste montado em **Avançado**, adicione o passo **"Verificar que aparece o texto"**.
5. Se o nome já existir, o Roteiro **pergunta** antes de substituir.

Montar ou editar passos à mão (sem gravar) é em **Avançado: montar ou editar passos à mão**: escolha o tipo de passo, **+ Adicionar passo**, e **Salvar teste**. Nos passos **Preencher campo** e **Clicar**, escreva o nome **exatamente como aparece na tela** (ex.: `E-mail`, `Entrar`): o Roteiro procura o campo pelo rótulo (ou pelo texto de exemplo dentro dele) e o botão ou link por esse nome. Seletores técnicos (`#email`, `input[name=email]`) continuam funcionando para quem preferir. Ali também há **Ver no navegador** e **Rodar sem abrir** para um teste só.

### Testes gravados no Chrome: só leitura

Ao abrir um teste gravado em **Avançado**, aparece **"O que este teste faz"**: a lista dos passos em português, com um botão **Excluir** ao lado de cada passo (para tirar um clique errado ou a mais, sem gravar tudo de novo), e uma caixa para **acrescentar uma verificação no fim**, sem mexer em código. A versão anterior sempre fica nas cópias de segurança. O título do teste gravado passa a ser o nome do arquivo (o gravador escrevia sempre "test").

O gravador escreve o teste de um jeito que o editor de passos nem sempre consegue mostrar por inteiro. Quando isso acontece, aparece um **aviso amarelo** e o botão **Salvar teste** fica desativado. O Roteiro faz isso de propósito: se regerasse o arquivo a partir da lista de passos, partes do teste seriam apagadas.

- **Ver no navegador**, **Rodar sem abrir** e o **lote** funcionam normalmente: rodam o arquivo exatamente como foi gravado.
- Para mudar um teste assim, edite o arquivo em `tests/e2e/gravados/` ou grave de novo com outro nome.
- **Novo teste (limpar)** esvazia o editor para você montar outro do zero.

### Nunca perde um teste

- Se você tentar salvar, gravar ou importar com o **nome de um teste que já existe**, o Roteiro pergunta antes de substituir.
- Toda vez que um teste é substituído, a versão anterior fica guardada em `.roteiro/backup/` (as 10 últimas de cada teste). Para recuperar, abra **"Recuperar um teste excluído ou uma versão anterior"** em "3. Rodar os testes", escolha a cópia e clique em **Recuperar** (se o teste existir, a versão atual também vira cópia).
- **Excluir teste**: o botão **Excluir** na lista de "3. Rodar os testes" (ou **Excluir teste** em "Avançado") pede confirmação e guarda uma cópia em `.roteiro/backup/` antes de apagar.

## Ambientes: o mesmo teste em local, QA, homologação...

Um **ambiente** é um lugar onde o sistema roda, com a sua própria **URL**, **e-mail** e **senha**. Por exemplo: `local` (http://localhost:3000) e `qa` (https://ambiente-qa.com.br).

- Em **1. Ambiente**, use a lista **Ambiente** para escolher onde os testes vão rodar. **+ Novo ambiente** cria outro; **Excluir este** remove.
- Acima dos botões de rodar, o Roteiro mostra sempre **"Rodando no ambiente ...: URL"**, para ninguém rodar no lugar errado sem perceber. O resultado do lote também diz em qual ambiente rodou.
- **Os testes não guardam o endereço do sistema.** Ao salvar ou gravar, o Roteiro troca `http://localhost:3000/login` por `/login`. Na hora de rodar, o Playwright completa com a URL do ambiente escolhido. Por isso **o mesmo arquivo de teste vale para todos os ambientes**: quem desenvolve grava no `local`, e quem testa roda o mesmo arquivo no `qa`, só trocando a lista.
- O e-mail e a senha seguem a mesma ideia: cada ambiente tem os seus e o teste usa os do ambiente escolhido.
- A troca do endereço acontece em testes novos e também nos que já existem na pasta, quando você preenche a URL de um ambiente (a versão anterior fica em `.roteiro/backup/`). Endereços de **outros** sites (login externo, por exemplo) não são mexidos.
- Se o ambiente não tem URL e o teste precisa dela, o Roteiro avisa antes de rodar.
- A máquina de quem testa precisa **alcançar** o ambiente (VPN, rede da empresa) e confiar no certificado HTTPS dele.

Pelo terminal, o `npm run e2e` usa o ambiente que está escolhido na tela. Para forçar outro: `TESTE_URL=https://ambiente-qa.com.br npm run e2e` (no Windows, `set TESTE_URL=...` antes).

## Rodar os testes (um ou vários)

Use o painel **3. Rodar os testes**. Para rodar **um só**, deixe marcado apenas ele:

1. Marque os testes que quer rodar. **Marcar todos** e **Desmarcar todos** ajudam.
2. Escolha como rodar:
   - **Ver o navegador rodando**: um teste por vez, com a janela aberta. Bom para acompanhar.
   - Sem marcar: escondido, e você escolhe em **Testes ao mesmo tempo** quantos rodam juntos (1 a 4). Mais rápido, bom para rodar tudo.
3. Clique em **Rodar selecionados** e espere.
4. No fim aparece o resumo, por exemplo **"5 teste(s): 4 passou(aram), 1 falhou(aram)"**, com uma linha por teste:
   - ✔ passou
   - ✘ falhou: mostra **em qual passo falhou** e **o motivo em português**, com o botão **Ver passo a passo** e links para o **print** e o **vídeo** da falha. O "Detalhe técnico" tem a mensagem original.
   - ⚠ **passou só na 2ª tentativa**: o teste ou o sistema está instável.
   - ⚠ **sem verificação**: o teste não confere nada. Adicione "Verificar que aparece o texto".

### Ver passo a passo (por que falhou)

Em todo teste que falhou aparece o botão **Ver passo a passo**. Ele abre uma janela do **Trace Viewer do Playwright** com a linha do tempo do teste:

- à esquerda, cada passo executado (clique, preenchimento, verificação). Clique em um passo para ver **como a tela estava naquele momento**, antes e depois;
- o passo que falhou aparece em vermelho, com a mensagem do erro;
- as abas **Rede** e **Console** mostram as chamadas do sistema e os erros do navegador, úteis para saber se o problema é do teste ou do sistema.

Funciona também para um teste rodado sozinho em **Avançado → Executar e salvar**. O registro fica em `test-results/` e é apagado quando você roda de novo; se aparecer "Esse registro já foi apagado", rode o teste outra vez. Feche a janela do Trace Viewer quando terminar.

### É bug? Etiqueta da falha e relatório pronto

Em todo teste que falha, o Roteiro **sugere a causa** com uma etiqueta e uma dica do que fazer:

| Etiqueta | Quando aparece | O que fazer |
|---|---|---|
| 🐞 **Possível bug do sistema** | O teste chegou até uma verificação (um texto, um endereço) e o resultado não foi o esperado. | Reproduzir à mão; se repetir, abrir o bug. |
| 🌐 **Provável problema de ambiente ou acesso** | Não conseguiu abrir o sistema (fora do ar, sem VPN/internet, certificado). | Conferir a URL do ambiente e a rede, e rodar de novo. |
| 🧩 **Elemento não encontrado** | Um botão ou campo não foi achado ou está coberto. | Ver o passo a passo: se a tela mudou de propósito, gravar o teste de novo; se quebrou sem querer, é bug. |
| 🧩 **Teste ambíguo: mais de um elemento combina** | O texto ou nome usado no teste aparece mais de uma vez na tela. | Não é bug do sistema: usar um texto que só aparece uma vez, ou gravar de novo. |
| ❔ **Causa incerta** | Qualquer outro erro. | Ver o passo a passo e o detalhe técnico. |

É uma **sugestão** baseada na mensagem de erro. Quem decide é a pessoa, depois de reproduzir à mão.

Para abrir o bug, clique em **Criar relatório do bug** (no lote e no teste único). O Roteiro:

1. **copia para a área de transferência** um texto pronto para colar, com título, ambiente, data/hora, **passos para reproduzir** (em português, com o endereço completo; o e-mail e a senha do ambiente nunca aparecem), **resultado obtido**, **resultado esperado**, detalhe técnico e os campos Tipo (bug ou melhoria) e Severidade para preencher;
2. **guarda as evidências** (print, vídeo e passo a passo) em `.roteiro/bugs/<data>_<teste>/`, junto com o texto em `relatorio-do-bug.md`, e **abre essa pasta**. Diferente de `test-results/`, ela **não é apagada** quando você roda de novo;
3. é só colar o texto no bug e **arrastar os arquivos** da pasta. Os devs abrem o `passo-a-passo.zip` arrastando-o em https://trace.playwright.dev (roda no próprio navegador) ou com `npx playwright show-trace`.

O texto está em Markdown simples e fica legível em qualquer sistema de bugs. Revise o "Resultado esperado" e a Severidade antes de enviar.

### Rodar só os que falharam

Depois de um lote com falhas aparece o botão **Rodar só os que falharam (N)**. Corrija o teste (ou o sistema) e clique nele: rodam apenas os que falharam, sem refazer os que já passaram. Quando todos passam, o botão some. Para uma conferência final, rode o lote completo.

Se você fechar ou recarregar a página, o último resultado do lote volta sozinho, e se ele ainda estiver rodando o Roteiro retoma o acompanhamento.

### Parar um teste

Enquanto algo está rodando aparece o botão **■ Parar** (ao lado de "Salvar teste", e ao lado de "Rodar selecionados" no lote). Ele interrompe a execução na hora e **fecha o navegador de teste**. Use quando um teste travou ou foi iniciado por engano. Os testes que não terminaram ficam sem resultado, e você pode rodar de novo em seguida. Para encerrar uma **gravação**, feche a janela do Chrome, como sempre.

Só um lote ou teste roda por vez. No lote, se um teste falhar, o Roteiro tenta mais uma vez automaticamente. Um teste rodado sozinho (em Avançado) e o modo "Ver no navegador" não repetem, para você ver o erro de primeira e mais rápido.

Pelo terminal, também dá para rodar todos os testes gravados: `npm run e2e`.

## Onde ficam os arquivos

| O quê | Onde | Vai para o Git? |
|---|---|---|
| Testes gravados | `tests/e2e/gravados/*.spec.js` | Não |
| Ambientes (URL, e-mail e senha) | `ambientes.json` | Não |
| Cópias de segurança dos testes | `.roteiro/backup/` | Não |
| Relatórios de bug (texto + evidências) | `.roteiro/bugs/` | Não |
| Prints e vídeos das falhas | `test-results/` | Não |

Nada disso é versionado, de propósito: o `.gitignore` libera apenas os arquivos da ferramenta. **Os testes são feitos em cima do sistema de quem os grava (muitas vezes de uma empresa), então não devem ir para este repositório**, que é só da ferramenta. Para compartilhar testes com o time, copie os arquivos de `tests/e2e/gravados/` para o repositório do próprio sistema ou para outro lugar combinado.

## Segurança

O Roteiro só aceita pedidos feitos pela própria página dele, aberta em `http://127.0.0.1:4173` (ou `localhost`). Pedidos vindos de outros sites ou de outro endereço são recusados com a mensagem "Pedido de outro site bloqueado". Isso impede que uma página qualquer aberta no mesmo navegador grave ou rode testes, ou leia suas credenciais. Se aparecer "Endereço não permitido", abra o Roteiro pelo endereço certo, sem usar o IP da rede nem outro nome.

## Problemas comuns

- **Aviso azul "Este teste foi gravado no Chrome"**: é esperado, veja "Testes gravados no Chrome: só leitura" acima.
- **Apaguei ou sobrescrevi um teste sem querer**: em "3. Rodar os testes", abra **Recuperar um teste excluído ou uma versão anterior**.
- **"Já existe um teste em execução"**: espere o atual terminar ou feche a janela de gravação.
- **"Não consegui abrir o endereço"**: confira se o sistema está no ar, se a URL do **ambiente** está certa e se você está na rede/VPN que alcança esse ambiente.
- **"O ambiente ... não tem URL"**: preencha a "URL do sistema" em 1. Ambiente. Ela precisa começar com `http://` ou `https://`.
- **O Chrome não abre para gravar**: rode `npx playwright install chromium` e tente de novo.
- **"A porta 4173 está ocupada por outro programa"**: feche esse programa, ou use outra porta para o Roteiro (`PORT=4180 ./iniciar.sh`; no Windows, `set PORT=4180` e depois `iniciar.bat`). Se for outro Roteiro, o iniciador já só abre o navegador nele.
- **"O Node.js desta máquina é antigo"**: instale a versão LTS em nodejs.org (precisa ser a 20 ou mais nova).
- **Um teste travou e não termina**: clique em **■ Parar**.

## Variáveis (opcional)

- `PORT`: porta do Roteiro (padrão 4173).
- `TESTE_URL`: força a URL do sistema (sobrepõe o ambiente escolhido), útil no terminal ou em automações.
- `TESTE_IDIOMA`: idioma do navegador de teste (padrão `pt-BR`, igual ao da gravação). Mude só se o sistema testado for aberto em outro idioma, por exemplo `en-US`.
- `PW_RETRIES`: tentativas extras quando um teste falha no lote (padrão 1; no modo visual e no teste avulso é 0).

## Para quem mantém o Roteiro: testes da ferramenta

`npm test` roda os testes da própria ferramenta (relatório de bug, nomes dos testes gravados, verificação, passos em português, excluir passo, teste de exemplo). Eles também rodam sozinhos no GitHub a cada envio e em cada pull request (aba **Actions**, "Testes do Roteiro"), no Windows e no Linux. **Se ficar vermelho, não junte na `main`**: quem usa o Roteiro receberia a versão quebrada no próximo "Atualizar". Ao mudar a versão no `package.json`, mude também no `package-lock.json` (ou rode `npm install --package-lock-only`), senão a instalação nova cai no caminho mais lento.
