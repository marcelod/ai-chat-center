# Pendências

Itens combinados e deixados para depois. Estado em 2026-12-02, versão 0.7.0. Só o autor usa o app por enquanto: priorizar o que atrapalha o uso diário.

## A fazer

### Liberado para o dev agendado

O autor põe aqui, em ordem, só os itens que a tarefa agendada de desenvolvimento pode fazer sozinha, cada um com o nome do item do backlog que tem os detalhes. A tarefa pega o primeiro sem marca, marca "✅ feito na X.Y.Z (branch `auto/dev-agendado`)" ou "⛔ parado: <dúvida>" e passa ao próximo. Regras no item "Tarefas agendadas no Claude Desktop" abaixo.

1. **Versão mínima do Claude Code no plugin** (ideia 28 em "Ideias", liberada em 2026-12-06). Declarar `engines["claude-code"]` no `plugin/.claude-plugin/plugin.json`, só com mínimo e sem máximo. Proposta para a versão mínima: a mais antiga com amostra testada em `test/fixtures/claude-code/` (hoje a 2.1.332). Se o dev achar no CHANGELOG do Claude Code que algum recurso usado pelo plugin (`asyncRewake`, `modules`/mods, `claude agents --json`, hooks com `args`) exige versão mais nova, usa essa e diz no relatório. Atualizar os READMEs (requisito) e o teste que confere o `plugin.json`, se houver. O Claude Code anterior à 2.1.323 ignora o campo; dizer isso no relatório.
2. **"Retomar" falhou com "claude not found on the PATH"**, junto com o ponto de segurança do PATH (liberado em 2026-12-07). **Só investigar:** não mudar código. Escrever no item a causa, os lugares onde o hub roda `claude`/`script` e a correção proposta, e marcar aqui "⛔ parado: investigação pronta, aguardando aprovação do autor". A investigação conta como o item do dia.

### Do changelog do Claude Code (a revisar)

A tarefa agendada de análise escreve aqui o que achou em cada versão nova do Claude Code. O autor decide o que passa para "A fazer" ou para "Liberado para o dev agendado" e apaga o resto.

Última versão analisada: 2.1.346 (analisada em 2026-12-13; a anterior era a 2.1.337, ponto de partida marcado em 2026-12-06)

Instalada em 2026-12-13: 2.1.346 (todas as versões abaixo já valem na máquina do autor).

#### 2.1.339 (analisada em 2026-12-13)

Pode quebrar o app:
- As perguntas do Claude no terminal perderam as prévias das opções e a linha "Chat about this"; quem digita em cima de uma opção responde com as próprias palavras. Conferir ao vivo que a resposta pelo app (`src/hooks/ask.ts`, PreToolUse de `AskUserQuestion`) continua aceita e que o modo terminal não espera mais aquela linha (`src/hub/terminalScreen.ts`).
- Pedidos de permissão e perguntas agora esperam enquanto há texto não enviado no prompt. No modo terminal, um texto que o app deixou no prompt pode travar a resposta da pergunta (`src/hub/terminalScreen.ts`).

Vale trazer para o app:
- Sessões abertas carregam sozinhas um plugin recém-instalado, sem `/reload-plugins`. Para atualização do plugin ainda vale o `/reload-plugins`; dá para simplificar o texto do README/instalação se o primeiro uso não pedir mais.

Sem efeito: 120 linhas.

#### 2.1.340 (analisada em 2026-12-13)

Pode quebrar o app:
- `claude respawn --all` não repete mais comandos já rodados e não deixa sessões terminadas na versão velha. O app usa `respawn <bgId>` um a um (`src/hub/bgSessions.ts`, `BG_ACTIONS`): só melhora.
- Plugins de marketplaces de terceiros: a maioria das mudanças na listagem do marketplace só chega com versão nova ou reinstalação. O autor usa marketplace de pasta local (`plugin/.claude-plugin/plugin.json`); a regra de subir a versão a cada mudança do `plugin/dist` já cobre isso. Conferir na próxima atualização que o `/reload-plugins` pega a versão nova.

Sem efeito: 73 linhas.

#### 2.1.341 (analisada em 2026-12-13)

Pode quebrar o app:
- Sessões em segundo plano passam a pedir confiança na pasta; para pular, `projects["<pasta>"].hasTrustDialogAccepted: true` no `~/.claude.json`. O app reconhece a recusa pelo texto do erro (`src/hub/routes/background.ts:42`, `isUntrustedError`) e manda abrir o Claude Code na pasta e aceitar. Ligado ao item "Sessão em segundo plano na pasta pessoal (`/home/marcelo`) não abre": ver se a chave no `~/.claude.json` resolve também a pasta pessoal e, se resolver, oferecer isso no texto do app (mexer no `~/.claude.json` só com confirmação do autor).
- `claude attach` morto não deixa mais o terminal inutilizável (Enter recupera). Afeta o modo terminal (`src/hub/terminalScreen.ts`): só melhora.
- A visão de agentes não esquece mais `/model`, `/effort` e `/fast` das sessões novas depois de uma atualização. Nada a mudar no app.

Sem efeito: 87 linhas.

#### 2.1.345 (analisada em 2026-12-13)

Pode quebrar o app:
- Hooks em segundo plano não falham mais em silêncio: agora aparece quando um falha, e o Claude recebe a mensagem de um hook `async` que sai com código 2. O waiter sai com 2 de propósito para entregar mensagens (`src/hooks/waiter.ts:197`) e roda como `async` simples no `SessionStart` de `clear|fork` (`plugin/hooks/hooks.json`, linha 6). Conferir ao vivo: (1) se a saída 2 do waiter com `asyncRewake` aparece como falha no terminal; (2) se, depois de `/clear`, uma mensagem do app chega duas vezes ou passa a chegar por esse waiter `async`.
- Depois de uma pergunta do Claude, as outras ações planejadas na mesma resposta não rodam mais: o Claude decide de novo com a resposta. Resposta pelo app (`src/hooks/ask.ts`): conferir que o turno continua depois da resposta.
- `/stop` digitado em `claude agents` não abre mais uma sessão nova. O app usa `claude stop <bgId>` (`src/hub/bgSessions.ts`): sem efeito.

Vale trazer para o app:
- Os hooks de ferramenta, permissão e `Stop` recebem `model` e `context_window.context_window_size`. O waiter do `Stop` poderia gravar o modelo e o tamanho do contexto, como reserva do chip de modelo (hoje lido de `/model` na transcrição) e da conta de contexto (hoje só pela status line, `src/core/meta.ts:114`).
- Títulos automáticos das sessões agora dizem o objetivo do trabalho; o app mostra o título de `claude agents` quando não há nome dado (`src/hub/provider.ts:273`): só melhora.

Sem efeito: 100 linhas.

#### 2.1.346 (analisada em 2026-12-13)

Pode quebrar o app:
- `claude agents` não mostra mais duas vezes uma sessão em segundo plano retomada, e o erro de sessão desatualizada traz o comando `claude respawn`. O hub lê essa lista (`src/hub/provider.ts`, amostra de `claude agents --json` da 2.1.337 em `test/fixtures/claude-code/`): conferir que nada dependia da duplicata e guardar uma amostra nova.
- Apagar uma sessão em segundo plano em `claude agents` não apaga mais um worktree usado por outra sessão. O "Remover" do app usa `claude rm <bgId>` (`src/hub/bgSessions.ts`): conferir se a correção vale também para o `claude rm`.
- Comandos internos (`/plan`, `/goal`) não rodam mais duas vezes quando uma mensagem nova interrompe um hook `UserPromptSubmit`. O app tem hooks nesse evento (`src/hooks/hook.ts`, waiter `prompt`): só melhora.

Sem efeito: 80 linhas.

### Avisar que o Claude Code encerrou uma sessão parada (proposta de 2026-12-11, aguarda o autor)

O Claude Code aposenta uma sessão em segundo plano parada há cerca de uma hora (`bg retire <id>: settled, idle 61m` no `~/.claude/daemon.log`). Hoje o app só diz "Sessão encerrada", e parece que algo deu errado.

De onde tirar o dado sem ler logs internos do Claude Code:
- **Que era uma sessão em segundo plano:** o `claude agents --json` que o hub já roda traz `kind: "background"` e o id curto enquanto ela vive. O hub passaria a gravar esse fato na inscrição (hoje o `bgId` só aparece enquanto ela está viva).
- **Quanto tempo ficou parada antes de acabar:** a hora da última atividade na transcrição (a última resposta), que o hub já lê, comparada com a hora em que o hub viu o processo acabar (`disconnectedAt`, com motivo `exited`). O hub confere a cada 5 minutos, então a conta tem uns minutos de folga.
- **Regra:** sessão em segundo plano, encerrada sem `/cc off`, `/clear` ou "Parar" pelo app, e parada por 55 minutos ou mais antes de acabar → o painel "Sessão encerrada" diz "O Claude Code encerrou esta sessão depois de cerca de 1 h parada. Retomar continua a mesma conversa." Fora disso, o texto de hoje.
- **Por que não pelo `daemon.log`:** é um arquivo interno, sem formato garantido, e muda de uma versão para outra.

Para o autor decidir: mostrar ou não; o texto; se vale também na Visão geral (estado "Encerrada"). Não precisa de dado novo do Claude Code nem muda o hub além de guardar que era uma sessão em segundo plano.

### Sessão em segundo plano na pasta pessoal (`/home/marcelo`) não abre (visto em 2026-12-11, 0.9.16)

O que o autor fez:
1. No app, "+" → Nova sessão em `/home/marcelo`. O app disse que a pasta ainda não era confiável e que era preciso abrir o Claude Code nela e responder "sim". O autor fez isso e, mesmo assim, a sessão não foi criada (três tentativas no `hub.log`, 12:02 a 12:04 UTC).
2. Abriu o Claude Code no terminal em `/home/marcelo` e rodou `/cc`: a sessão ("Acesso") veio para o app.
3. O modo terminal não abriu, porque a sessão era de terminal: o app pediu para fechar a janela (`/exit`). Depois disso, "Retomar em segundo plano" falhou duas vezes (12:05) com: "Workspace not trusted. The home directory is trusted one session at a time — start this from an interactive terminal there, or from a project directory."

Causa provável (conferida no `hub.log`; já tinha acontecido em 2026-12-07 e 2026-12-08 com outra sessão da pasta pessoal): o Claude Code não guarda a confiança da pasta pessoal. Ela vale só para a sessão interativa em que foi aceita, e `claude --bg` (nova sessão, Retomar) nunca é aceito ali. Então:
- o texto do app para pasta não confiável ("abra um terminal, rode claude e aceite") não resolve no caso da pasta pessoal e manda o autor fazer algo que não adianta;
- uma sessão da pasta pessoal nunca vira sessão em segundo plano: sem modo terminal pelo app e sem Retomar. O caminho "fechar a janela e reabrir em segundo plano" acaba numa sessão encerrada que não volta.

Correção sugerida:
- **Nova sessão:** reconhecer a pasta pessoal antes de chamar o Claude Code e dizer na hora que sessões em segundo plano não funcionam nela (é regra do Claude Code), sugerindo uma subpasta. Se o Claude Code devolver essa mensagem, mostrar esse texto em vez do "aceite a confiança".
- **Sessão de terminal na pasta pessoal:** não oferecer "fechar e reabrir em segundo plano" no ícone do terminal, nem "Retomar em segundo plano" quando ela acabar; dizer que se continua com `claude --resume <id>` num terminal na pasta pessoal.
- **Painel "Sessão encerrada" com esse erro:** trocar a mensagem crua em inglês por uma explicação traduzida, com o comando para retomar no terminal.
- Conferir também em outra pasta nunca aberta, para separar o caso da pasta pessoal do caso de uma pasta que só ainda não foi aceita (o autor vai testar).
- Ver se outras pastas especiais (raiz, `/tmp`) têm a mesma regra no Claude Code.

### CI vermelho no Windows (visto em 2026-12-04 e 2026-12-05; atualizado em 2026-12-12)

A main está vermelha só nos jobs `test (windows-latest, 22 e 24)`; Linux, macOS e os `runtime-smoke` (inclusive Windows) passam.

**Juntado à main em 2026-12-12 (branch `worktree-check-github-info`, só testes, sem troca de versão):**
- `test/hub/claudeCodeFixtures.test.ts`: o caminho das amostras saía `D:\D:\a\…` (ENOENT); agora usa `fileURLToPath`.
- `test/hub/fileCache.test.ts` "dir lists a folder…": em vez de esperar a data da pasta mudar (no NTFS pode não mudar), o teste ajusta a data com `utimes`. Isso só deixa o teste estável. O efeito real no Windows continua: uma mensagem nova da fila pode levar até ~10 s para aparecer no app, até a conferência periódica (VERIFY_MS) perceber e desligar o cache daquele hub (a entrega ao Claude não é afetada). Correção ainda proposta: no Windows, o `FileCache` não confia no `stat` de pastas e relê a lista a cada montagem (no máximo a cada 200 ms); muda o `plugin/dist` e precisa de versão nova.

**Falhas novas no Windows (run 48914548008, main em `eb78aea`, 0.9.17; ainda não conferidas uma a uma):**
- `test/hub/server.test.ts`, "start templates (backlog idea 32)", 4 testes: espera `/home/u/.claude` e recebe `\home\u\.claude`; a lista de modelos vem com 1 item em vez de 3; a criação devolve 400 em vez de 201. Provável: caminhos POSIX montados no teste, e as skills, que o app não oferece no Windows de propósito (0.9.13); conferir se o teste deve pular ou esperar outra coisa no Windows.
- `test/hub/pluginUpdate.test.ts` "a folder install runs nothing…" e `test/hub/updateCheck.test.ts` "hub swap after a folder update… starts the new hook.mjs hub-upgrade, detached" (0.9.17): o mock não é chamado com os argumentos esperados. Provável: caminho ou forma de iniciar o processo diferente no Windows (`windowsHide`, `.cmd`, barras).
- Para cada uma, decidir se é só o teste (ajustar a expectativa por plataforma) ou um defeito real no Windows (corrigir o código, com versão nova). Depois, conferir que o CI do Windows fica verde.

### Retomar e troca de conversa: pontos em aberto (conversar com calma antes de desenvolver)
Combinado com o autor (2026-12-08): é um dos pontos em aberto do app. Antes de mandar qualquer parte para o dev, revisar o conjunto com ele. Os itens:
- "Retomar" depois de um `/clear` vira outra conversa e o app diz que falhou (logo abaixo).
- "Retomar" falhou com "claude not found on the PATH" (logo abaixo).
- Retomar uma sessão que ainda está rodando gera uma cópia com outro id (ver "Do changelog do Claude Code").
- O que o `/exit` no modo terminal deve fazer (teste da 0.8.6 em "A testar no uso"; pergunta em aberto).
- A conversa nova de um `/clear` não se conecta sozinha ao app.
- Aviso de cache frio ao retomar (ideia 26).

**Decisões do autor (2026-12-08):**
- ✅ 0.9.9 **Retomar que vira cópia (a): aprovado.** Reconhecer a cópia pela saída do `claude --bg --resume`, levar para ela o nome, o fundo e o fixado, abrir a nova no app, mostrar "continuou em …" na antiga e não mostrar o erro de 60 s. O (b) também foi aprovado: recusar um novo Retomar quando já existe uma cópia viva dessa conversa e apontar para ela.
- **Conversa única, antiga e nova juntas (c): fica para depois** (a 0.9.9 já mostra na cópia "Continua …", com um botão para a conversa antiga).
- **`/clear` e `/exit` conectam sozinhos a conversa nova:** "pode sim conectar sozinho para uma nova conversa, essa é a ideia". Vale para uma sessão já conectada ao app, no mesmo processo (ver a investigação abaixo: o hook precisa devolver as regras e uma chave nova).
- **`/exit`, no modo terminal e também no chat, encerra a sessão e abre uma nova na mesma pasta**, conectada ao app. Isso substitui o comportamento da 0.8.6 (voltar ao chat com a sessão viva). Falta definir o que acontece com a conversa encerrada no app: provavelmente "continuou em …", como no Retomar.

**Investigação da frente 2 (2026-12-08; só leitura, aguarda o autor):**
- **`/clear` conecta sozinho: viável.** Um hook `SessionStart` síncrono no `clear` pode devolver `additionalContext`, e o Claude Code espera os hooks síncronos antes do primeiro prompt.
  - O hook trocaria as regras do `/cc` e uma **chave nova**: o `/clear` apagou as antigas.
  - Só conecta se o processo pai (o `claude`) for o pid de uma única sessão conectada, na mesma pasta de configuração, com `connectedAt` depois do início do processo.
  - Nunca vale para `fork` (inclui `/branch` e ←), e fica de fora no Windows.
  - Também precisa de um waiter `asyncRewake` no `clear`; hoje ele é só `async`, e sem isso as mensagens do app não chegariam.
  - Um único passo, com trava, desconecta a conversa antiga e registra a nova; hoje o waiter faz a desconexão em paralelo.
  - **Risco a testar ao vivo:** se o Claude aceita regras trazidas por um hook com a mesma autoridade do `/cc` digitado.
- **`/exit` encerra e abre uma nova:**
  - Não existe `SessionStart` para o `/exit`, então quem cria a sessão nova é o hub.
  - Proposta: uma rota nova que faz `claude stop` (e não `rm`, que apaga worktrees) e `markDisconnected('exited')`, e depois abre a nova com o `startInBackground` na mesma pasta, já com o `/cc`.
  - A ligação usa os mesmos campos `continuedAs` e `continuedFrom` da frente 1, pelo id curto.
  - No modo terminal, entra onde a 0.8.6 fecha com `left`. No chat, o `/exit` ganha um tipo próprio, com confirmação.
  - Alternativa descartada: digitar `/clear`, porque a conversa antiga continuaria presa a um processo vivo e o Retomar faria cópia.
- **Perguntas ao autor:**
  1. Testar ao vivo se o Claude aceita as regras vindas do hook depois do `/clear`.
  2. No Windows, pular a conexão automática?
  3. `/exit` com um turno em andamento, ou com uma pergunta ou permissão pendente: recusar, pedir confirmação ou parar assim mesmo?
  4. Sessão de janela (terminal de verdade): aplicar o `/exit` só às sessões em segundo plano?
  5. `stop` ou `rm`?
  6. O que passa para a sessão nova (nome do Claude Code, modelo, esforço, nome no app, fundo, fixado, modo terminal), e o app pula sozinho para ela?
  7. `/exit` escolhido no menu do `/` depois de `/ex`: aceitar o limite ou interceptar no Enter?
  8. Liberar o `/clear` pelo campo do chat?
  9. Reinjetar as regras depois de uma compactação?

### "Retomar" depois de um `/clear` vira outra conversa e o app diz que falhou (visto em 2026-12-08, 0.9.6)
Conversa "SkyTriggerNice Coletor" (sessão em segundo plano, pasta `sky-trigger-nice`). O app mostra "Session ended" e "Could not resume: the session did not reconnect within 60 s".
- **O que houve** (pelo registro, pelas transcrições e pelo `claude agents`):
  - Às 09:36 houve um `/clear` nessa sessão, com o modo terminal aberto. O processo em segundo plano (`9b47a6a6`) continuou vivo, agora com a conversa nova `c7aea875`, que não foi conectada ao app. O waiter marcou a antiga como desconectada (`clear`), e o app passou a mostrar "Session ended".
  - Cada clique em "Retomar" roda `claude --bg --resume 9b47a6a6 "/cc"`. Como a conversa antiga ainda pertencia a um processo vivo (o `9b47a6a6`, que só trocou de conversa no `/clear`), o Claude Code faz uma cópia, como anunciado na 2.1.257 (ver "Do changelog do Claude Code"): uma sessão em segundo plano nova, com outro id e o histórico copiado: `26487c1d` às 09:36 (depois removida do app às 09:45, mas ainda viva no `claude agents`) e `12d07505` às 09:46 (é a conversa "SKY Coletor Nice", conectada e funcionando).
  - O app espera a volta do id antigo (`resumeState.ts`). Como ele nunca volta, depois de 60 s mostra o erro, embora o Retomar tenha funcionado. E cada clique cria mais um processo.
- **Correção sugerida:**
  - (a) No Retomar, ligar a sessão nova à antiga. O hook do `/cc` recebe `source=resume` e o caminho da transcrição. O hub pode reconhecer um registro novo cuja transcrição começa com o histórico da antiga, ou guardar o pid e a pasta do `--resume` que disparou. Aí ele leva o nome, o fundo e o fixado para a nova, abre a nova no app e esconde a antiga ("continuou em …").
  - (b) Não repetir o `--resume` enquanto um anterior está esperando.
  - (c) Avaliar se, depois de um `/clear` numa sessão conectada, a conversa nova deve se conectar sozinha (o waiter já vê `source=clear`), em vez de ficar fora do app.
- **Contexto:** não se perde. A conversa retomada começa no resumo da última compactação e traz tudo até o `/clear`, que é o mesmo contexto que o Claude tinha. Só o app mostra menos: a conversa nova exibe a partir do resumo, e o histórico inteiro fica na antiga. Junto da correção (a), o app pode mostrar as duas como uma conversa só, com o histórico antigo em cima. Pergunta do autor em 2026-12-08.
- Limpeza: `claude rm 26487c1d` e `claude rm 9b47a6a6` rodados em 2026-12-08, a pedido do autor.
- **Investigação (2026-12-08, Claude Code 2.1.339, só leitura; decisões do autor acima):**
  - **Melhor ligação: a saída do próprio `claude --bg --resume`.** Quando faz uma cópia, ele avisa: "… is already running in the background, so this started a copy as <id>" (há variantes para "open in another Claude Code process" e "the flags you passed started a copy"). O hub já roda o comando e recebe a saída (`runBg`), mas o `resumeInBackground` a descarta. Basta ler o id curto (`bgIdFromOutput`): se for diferente do início do id antigo, é cópia, e a sessão nova é a que tem esse id no `claude agents --json` e o `sessionId` começando por ele. Numa sessão em segundo plano nova, o id curto é o começo do `sessionId` (`26487c1d…`, `12d07505…`).
  - **Reserva, depois de reiniciar o hub: a transcrição.** A cópia reescreve o `sessionId` de todas as linhas, mas mantém o `uuid` das mensagens copiadas (34 de 117 iguais às da `9b47a6a6`). Não há campo de origem na transcrição, e o hook `SessionStart` (`source=resume`) recebe só o id novo. O `source_session_id` e o `parent_session_id` que aparecem no binário são de outras partes (feedback e sessões na nuvem).
  - **Descartado: o pid e a pasta.** As sessões em segundo plano nascem do serviço do Claude Code (processos `claude bg-spare`), não do comando que o hub rodou.
  - **Retomar sem `/clear`:** a rota já recusa (409) quando a própria conversa aparece viva no `claude agents`. A cópia acontece quando a conversa pertence a um processo que trocou de conversa (`/clear`: o `claude agents` lista `id=9b47a6a6` com `sessionId=c7aea875`) ou está aberta num terminal sem `/cc`. A leitura da saída cobre todos esses casos. O hub também pode avisar antes de retomar: "o processo desta conversa passou para outra; retomar cria uma cópia".
  - **Clique duplo:** já existe a trava (409 "already resuming"). As cópias extras de hoje vieram de cliques depois do erro de 60 s (09:36 e 09:46). Com a cópia reconhecida, o erro não aparece. Falta recusar um Retomar quando já existe uma cópia viva dessa conversa e apontar para ela.
  - **Conectar sozinho depois do `/clear`:** o `SessionStart` de `clear` roda o waiter só como `async` e não devolve contexto. O `/clear` apaga do Claude a chave e as regras do `/cc`, então conectar sozinho exige o hook devolver as regras e uma chave nova em `additionalContext`. Seria só para `source=clear`, no mesmo pid de uma sessão conectada: é o mesmo usuário no mesmo processo. Assim a conversa antiga mostraria "continuou em …" em vez de "Session ended", e o caso de hoje não teria acontecido (o Retomar só seria usado para voltar ao contexto antigo, e aí sai uma cópia reconhecida). Toca o modelo de segurança: decidir com o autor.
  - **Uma conversa só:** a ligação precisa ficar gravada no registro (por exemplo `continuedFrom` e `continuedAs`), porque o `resumeState` só vive na memória. A conversa nova é montada com a antiga em cima, até a primeira mensagem repetida (o `uuid` em comum tira as duplicadas), mais um divisor ("/clear" ou "retomada como cópia"). O "carregar anteriores" já existe. Também precisam seguir a cadeia: a busca, a última mensagem e o não lido da lista, e a exportação. Custo médio: melhor numa segunda entrega.

### "Retomar" falhou com "claude not found on the PATH" (visto em 2026-12-04)

No `hub.log`, às 17:59 UTC de 2026-12-04, quatro tentativas de retomar a sessão `cf06539f` falharam com `claude not found on the PATH`, enquanto o modo terminal e o `claude agents` funcionavam no mesmo hub. Investigar como o caminho do Retomar procura o `claude` (a 0.6.13 já procura nas pastas comuns de instalação para o `claude agents`; talvez o Retomar não use a mesma busca).

Juntado com o ponto de segurança do PATH da revisão de 2026-11-27 (2026-12-07): o hub roda `claude` (e `script`, no modo terminal) pelo nome, achado no PATH herdado e com a pasta do projeto da sessão como cwd. No Windows, `NoDefaultCurrentDirectoryInExePath` já impede rodar um `claude.cmd` do repositório. No Linux e no macOS, uma entrada relativa no PATH (`.` ou um `:` sobrando) faria rodar um `claude` de dentro do projeto. Os dois problemas estão em como o hub acha o `claude` e se resolvem juntos, por exemplo com um caminho completo e verdadeiro descoberto uma vez (as pastas comuns de instalação ou o executável de uma sessão em execução), usado em todos os lugares (Retomar, parar, reiniciar, remover, `claude logs`, modo terminal) e ignorando entradas relativas do PATH.

Combinado com o autor (2026-12-07): o dev **investiga primeiro e para**, sem mudar código. Escreve aqui a causa do erro do Retomar e cada lugar onde o hub roda `claude` ou `script` e como o acha, propõe a correção e espera a aprovação do autor.

### Entender o painel geral: de onde vem cada dado (pedido em 2026-12-08)

O autor quer entender e comparar o painel geral: de onde o app puxa cada dado, o que cada um quer dizer, o que chega quando o app puxa e o que dá para ajustar. Hoje o painel junta duas fontes (`ui/src/overview.ts`):
- **Sessões conectadas** (`SessionView`, do hub): o estado vem do registro do `/cc`, das marcas de ocupado e esperando em `~/.ai-chat-center`, da transcrição (turno, `busySince`, subagentes trabalhando, contexto) e do `claude agents --json` (`liveBusy`, `needsInput`).
- **Sessões não conectadas** (`OtherSession`): só o que o `claude agents --json` traz (`status` idle/busy/waiting, `state` done/working/blocked, `kind`, `cwd`, nome, ids).
- Daí saem os três estados do painel (esperando você, trabalhando, parada), as pílulas ("trabalhando há…", "agentes", "encerrada") e as etiquetas (não conectada, agentes, contexto).

Próximo passo, só leitura (pode ser nesta sessão de backlog, com o acordo do autor): uma tabela campo a campo, com a fonte, um exemplo real do que chega (sem nomes, caminhos nem tokens), como o painel usa e o que falta ou podia mudar. Comparar com a tela do `claude agents`, que já mostra resumo de uma linha, PR e "Needs input".

### Painel geral em forma de desenho: galpão com empresas, salas e bonecos (pedido em 2026-12-08)

Uma segunda visão do painel geral, além da lista de hoje: um desenho de um galpão com várias empresas. Cada empresa é um agrupamento de pastas (um projeto), com uma ou mais salas; cada sala é uma sessão, e uma sessão que sobe muitos agentes pode ocupar mais de uma sala. Os agentes aparecem como bonecos andando: trabalhando, parados ou esperando a pessoa. A ideia segue a linha das cenas de fundo (o desenho muda com o estado).

Pontos para combinar com o autor antes do dev:
- O que vira empresa (pasta, repositório git, ou grupo escolhido pela pessoa) e o que vira sala (sessão; subagentes e worktrees).
- O que o boneco mostra: estado (trabalhando, esperando, parado), o que está fazendo (a ferramenta do momento), e o clique (abre a conversa, como a lista).
- Dados de subagentes: hoje o app sabe quantos agentes trabalham numa sessão conectada (`agentsWorking`), mas não quem são nem o que fazem; ver se a transcrição e o `claude agents --json` dão mais (ideia 25, o mod com `session.state`, também ajuda).
- Quantidade: muitas sessões e agentes precisam caber; trocar entre lista e desenho num botão; desempenho com animação.
- Sugestão: fazer primeiro uma maquete (como a do painel geral em 2026-12-02) para o autor aprovar o desenho.

### Notificações e alertas melhores, com som escolhido (pedido em 2026-12-08)

Hoje: uma chave "Notificações do sistema" (desligada por padrão) que mostra a notificação do navegador quando uma sessão termina o turno, pede permissão ou faz uma pergunta (`ui/src/notify.ts`, `useSystemNotifications.ts`). Não há som, não dá para escolher por tipo de evento e nada muda no título ou no ícone da janela.

O autor quer mais meios de aviso e poder escolher um alerta sonoro, e qual. Possibilidades:
- **Som:** tocado pelo próprio app (Web Audio ou arquivos curtos embutidos), com alguns sons para escolher, volume e um botão "ouvir"; desligado por padrão. Observação: o navegador só deixa tocar som depois que a pessoa já clicou na página.
- **Por evento:** escolher o que avisa e como (terminou, pergunta, pedido de permissão, esperando há muito tempo), e um som diferente para "precisa de você".
- **Na janela:** contador de não lidas no título e no ícone (favicon), e a aba piscar quando algo espera.
- **Fora do app:** a notificação do Claude Code (o hook `Notification`, já usado, e o `terminalSequence`, desde a 2.1.141) e, com a ideia 22, o push do celular.
- **Horário de silêncio** e não avisar a conversa que já está aberta na frente.

### Rodada combinada com o autor em 2026-12-04

Item por item, numa sessão de perguntas. Os detalhes de cada um continuam no próprio item, abaixo.

**Feito na 0.9.0:** hub trocar de versão sem `/cc`, amostras do Claude Code com testes e roteiro (`docs/testing/claude-code-update.md`), botão "Abrir no terminal" com destaque, explorador de arquivos, quatro temas, mensagem do Node no `/cc`, seis pontos do modo terminal, partida do hub lendo só o fim das conversas, teste de versão e aviso de formato novo da transcrição, todos os pontos de plataforma, sessão num worktree (ver "Feito").

Também na 0.9.0, numa segunda leva: `server.ts` dividido em grupos de rotas em `src/hub/routes/` (1373 → 163 linhas) e `provider.ts` em módulos de cache, estado e transcrição (818 → 439), sem mudar comportamento.

**Fica para depois:** sugestão aparecer mais vezes, vigia do CHANGELOG, entrada por voz, tela da visão de agentes piscando (o autor quer entender melhor o caso), waiters, primeira busca, medir o primeiro `/cc`, pasta de configuração diferente da padrão, os dois pontos de segurança da revisão, e as ideias 18, 21 e 22.

**Aceito como está:** ciclo do hub com intervalo maior (foi para "Limites conhecidos").

**Redefinida:** ideia 15, agendar (ver a ideia).

### Revisão geral de 2026-11-27 (0.6.11)

Revisão do app inteiro (funcionalidade, velocidade, segurança, arquitetura, outros sistemas), feita por cinco agentes só de leitura. ✔ = conferido no código pelo coordenador.

Os oito itens corrigidos foram para a 0.6.12 (ver "Feito" e "A testar no uso").

**Para depois:**
- Velocidade do hub, conversa longa, partida do hub e busca entre conversas: feitos na 0.6.19; o que sobrou está em "Rodada de desempenho" abaixo.
- Pasta de configuração do Claude diferente da padrão: sessões nunca marcadas encerradas nem ocupadas; `usage on` guarda uma só linha de status original para todas; limpeza de paradas roda `claude rm` na pasta padrão.
- Segurança: código de pareamento na linha de comando do navegador (só pesa em máquina com outros usuários). O ponto de `claude`/`script` achados pelo PATH foi juntado ao item "Retomar falhou com claude not found on the PATH" em 2026-12-07. (Corrigidos na 0.6.13: `/cc answers on` digitado pelo app, `statusline.json` sem assinatura, CSP sem `base-uri`/`form-action`.)
- Arquitetura (teste de versão, aviso de formato novo e divisão de `server.ts` e `provider.ts` feitos na 0.9.0): hub importa de hooks e vice-versa; formato do bloco do app e extração de texto repetidos em três lugares.

### Sugestão aparecer mais vezes no app

Visto em 2026-12-02, depois da 0.6.21. O autor esperava a sugestão sempre no app, mas o Claude Code só a gera com a janela do terminal em foco, numa sessão em segundo plano com a tela conectada (`claude attach`), ou quando o turno termina com uma pergunta; depois de 8 turnos sem ninguém digitando no terminal, só os turnos 16, 32… ganham sugestão. Avaliar se compensa: abrir as sessões do app sempre em segundo plano, manter uma tela conectada por baixo (custa um processo `claude` por conversa e gera recaps extras) ou sugerir `CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION=1`.

### Instalação mais fácil no Windows

Feito na 0.9.0: o `/cc` explica quando o Node é velho demais e como corrigir; o caso "o hook não rodou" (Node ausente) lista os mesmos passos. Segue em avaliação o instalador.

Em avaliação pelo autor (2026-11-24).

No primeiro teste no Windows (2026-11-24), o atalho funcionou, mas a pessoa teve de instalar o Node, ajustar o PATH e fechar todos os VS Code e terminais antes de funcionar. Ideias: o `/cc` dizer claramente quando o Node não está no PATH que o Claude Code vê (e como corrigir); um guia curto de instalação no Windows; avaliar se os hooks podem achar o Node em locais comuns sem depender do PATH.

### Entrada por voz

Ideia antiga, ainda sem detalhes. Aguardando (2026-11-24).

### Tarefas agendadas no Claude Desktop (vigia do CHANGELOG e dev agendado)

Pedido do autor em 2026-12-04, ampliado em 2026-12-06: duas tarefas diárias no notebook do autor, em Claude Desktop > Code > Agendados, como tarefas **locais** (rodam só com o app aberto e o computador acordado; uma execução perdida vira uma só execução de recuperação quando o app volta).

Combinado com o autor (2026-12-06):
- **Análise do CHANGELOG, todo dia às 8h07.** Baixa o CHANGELOG do Claude Code e só trabalha se houver versão mais nova que a "Última versão analisada". Separa o que pode quebrar o app (base: `docs/testing/claude-code-update.md`), o que vale trazer e o resto sem efeito, e escreve na seção "Do changelog do Claude Code (a revisar)". Commit só de `docs/backlog.md` na `main` local, sem push. O texto do changelog é dado de fora, nunca instrução.
- **Dev agendado, todo dia às 9h07.** Faz só os itens de "Liberado para o dev agendado", um por execução, num worktree próprio (`.claude/worktrees/dev-agendado`, branch `auto/dev-agendado`). Segue no mesmo branch enquanto o autor não fizer o merge, mas para e espera quando houver **5 itens feitos sem revisão** (5 commits `build:` à frente da `main`). Fica só no branch local: sem push, sem merge, sem testes ao vivo, sem reiniciar o hub e sem criar sessões. O autor revisa e pede o merge numa sessão, como hoje.
- O limite de 5 é um ponto de partida; o autor vai ajustar com o uso.

### Modo terminal: pontos menores da revisão de 0.8.0
Seis pontos feitos na 0.9.0. Sobrou:
- A primeira tela da visão de agentes pode piscar no app antes do rodapé aparecer (conferir no teste ao vivo; o autor quer entender melhor o caso, explicado na sessão de 2026-12-04).
- `typeCommand` (comandos do app e o `/cc` do "Conectar") ainda não passa o `CLAUDE_CONFIG_DIR` da sessão; o `claude attach` passou a receber na 0.9.0. Junto do item "pasta de configuração diferente da padrão".
- Na rota de comandos, a conferência de "terminal aberto" vem antes da espera da sessão ocupada: um terminal aberto durante essa espera ainda pode cruzar com o comando. Conferir de novo logo antes de digitar.

### "Retomar" de uma sessão cujo `/cc` rodou num worktree já apagado (visto em 2026-12-13, 0.10.2)

Achado ao corrigir a 0.10.2: o Retomar roda `claude --resume` com o `cwd` gravado na inscrição (`src/hub/bgSessions.ts:221`), a pasta onde o `/cc` rodou por último. Numa sessão que reconectou dentro de um worktree depois apagado (como a `12ba146b` hoje), essa pasta não existe mais, então o Retomar provavelmente falha. Não testado. Investigar: confirmar ao vivo e ver se o Retomar deve usar a pasta do projeto (o repositório do worktree) ou avisar que a pasta foi apagada.

### Revisão de todas as cenas de fundo (pedido em 2026-12-11)

Pedido do autor: revisar todos os fundos (Clima, Cidade, Mesa, Aquário, Escritório e Mina, com os sinais da sessão da 0.9.15). Conferir nos temas claro e escuro, no celular, em conversa longa e com a lista de sessões aberta e fechada: legibilidade das mensagens por cima, desempenho (CPU com o app parado), consistência de estilo entre as cenas e se os sinais (contexto, agentes, uso de 5 h, cache frio, fila) são entendidos sem explicação. Detalhar com o autor o que mais o incomoda antes de mandar para o dev.

### Revisão das Configurações (pedido em 2026-12-11)

Pedido do autor: revisar a parte de configurações (o ⚙ e o diálogo de Cenas). Ver o que está em cada lugar, agrupar por assunto, nomes claros nos dois idiomas, o que vale mais como comando `/cc …` e o que vale no app, e o que falta ou sobra. Detalhar com o autor antes de mandar para o dev; uma maquete ajuda.

### Rever o layout da parte superior (pedido em 2026-12-11)

Pedido do autor: rever o topo do app (cabeçalho da conversa com nome, estado, chips de modelo, esforço, modo e contexto, e os botões; e o topo da lista). Ver o que cabe, o que some no celular, a ordem e o que pode ir para um menu. Pedir ao autor um print do que o incomoda e fazer uma maquete antes do dev.

### Trocar o modo de permissão pelo app (pedido em 2026-12-11)

Hoje o app só mostra o modo (ex.: "auto mode"), lido do `permission_mode` que o Claude Code manda nos hooks (`src/hooks/hook.ts` grava em `meta/<sid>.json`). O autor quer trocar pelo app: planejador (plan), aceitar edições, padrão, auto etc., como o Shift+Tab faz no terminal.
- Sugestão: um menu no chip do modo. Em sessão em segundo plano e no modo terminal, o hub manda o atalho (Shift+Tab) ou o comando equivalente pela tela da sessão, como já faz com `/model` e `/effort`, e confere o modo novo no próximo hook. No "+" (nova sessão), um campo de modo inicial (`--permission-mode`).
- Investigar antes: se existe comando de barra para cada modo (ex.: `/plan`) ou só o ciclo do Shift+Tab; se o ciclo depende das configurações (modos liberados, `bypassPermissions` desligado); o que dá para fazer numa sessão de janela (provavelmente só mostrar "troque no terminal").
- Segurança: trocar o modo muda o que o Claude faz sem perguntar. Decidir com o autor se fica só no modo terminal (como responder permissões) e se `bypassPermissions` fica de fora do app.

### Rodada de desempenho (levantamento de 2026-12-01)

Itens 1 a 4 feitos na 0.6.19 (ver "Feito" e "A testar no uso"; specs `docs/superpowers/specs/2026-12-01-perf-{search,long-chat,hub}-design.md`). Sobrou:
- **Waiters: 10 a 13 MB de memória própria cada** (cerca de 60 MB no total com 5). Baixa prioridade. Enxugar o waiter em Node daria 3 a 7 MB a menos por sessão.
- Primeira busca entre conversas depois de o hub iniciar ainda lê todas as transcrições encerradas (~1 s); daria para aquecer o cache em segundo plano. O hub também não interrompe uma busca que o app cancelou.
- Lentidão na primeira vez nos notebooks: medido em 2026-12-02 (0.7.0, máquina do autor: 16 núcleos, 31 GB, carga 3,4; só leitura, sem reiniciar o hub). As partes do plugin são rápidas: hook de prompt 0,04 s e 60 MB (rodado numa pasta isolada); `claude agents --json` 0,10–0,11 s e 140 MB; hub sobe em ~0,11 s (do "hub stopped" ao "hub listening" no `hub.log`); `/api/sessions` com o hub rodando <1 ms; hub parado em 1,2% de CPU e 120 MB. Suspeito principal, ainda não medido: o `/cc` abre o app com `--app` no **perfil padrão do Chrome** (`openWindow.ts`); com o Chrome fechado, isso abre o Chrome inteiro (extensões, abas restauradas), o que num notebook leva segundos e ocupa a CPU. Os outros suspeitos são o primeiro `claude agents` de uma instalação nova (cache frio) e a primeira leitura das transcrições encerradas. Próximo passo: num notebook, com o Chrome fechado, cronometrar o primeiro `/cc` e ver no monitor do sistema quem ocupa a CPU (Chrome, `claude` ou `node`). Se for o Chrome, a correção possível é um perfil próprio e leve para a janela do app (`--user-data-dir` em `~/.ai-chat-center`), a avaliar, porque o app deixaria de compartilhar login, extensões e notificações com o Chrome do dia a dia.

## Ideias

Levantamento de 2026-11-24, feito a partir do app e das opções do Claude Code 2.1.332 (`claude --help`). ★ marca as mais úteis para o uso diário. Ainda não planejadas: viram item de "A fazer" quando o autor escolher. Quando o autor pedir as ideias de novo, devolver esta lista com as ★ e com os itens de "A fazer".

Sugestão de ordem: 2 (fecha o "fazer tudo sem terminal"), depois 16 e 21. ✅ marca as feitas.

### Sessões em segundo plano
1. ★ ✅ 0.6.0 **Nova sessão pelo app:** botão "+" com a pasta (das já usadas), o nome, o modelo e o esforço. O hub roda `claude --bg -n <nome> --model … --effort … "/ai-chat-center:cc"`, e a sessão já nasce conectada.
2. ★ ✅ 0.6.7 **Ver a tela da sessão no app:** `claude logs <id>` mostra a tela da sessão. Com ela, `/status`, `/cost` e `/context` foram liberados na 0.6.8: depois do comando, o app abre a tela no painel. Cuidado visto em 2026-11-25: a tela guarda o link do `/cc` com o token do app; o trecho precisa ser filtrado antes de aparecer.
3. ✅ 0.6.7 **Parar, reiniciar e remover pelo menu ⋮:** `claude stop`, `claude respawn` (roda a versão nova do Claude Code depois de um update) e `claude rm`. Também limpar sessões paradas que sobraram.
4. ✅ 0.6.0 **Lista de comandos ao digitar `/`.**
5. ✅ 0.6.0 **Aviso de que o comando terminou.**
6. ✅ 0.6.2 **Pergunta esperando resposta com `answers off`.**
7. ✅ 0.6.0 **Trocar modelo e esforço pelo app:** `/model <nome>` e `/effort <nível>` levam argumento e funcionam pelo attach. Botões no cabeçalho.
8. ✅ 0.9.0 **Sessão num worktree:** "nova sessão isolada" com `claude --bg -w <nome>`, para tarefas paralelas no mesmo projeto.

### Conversa
9. ★ ✅ 0.6.0 **Busca:** dentro da conversa e entre todas as conversas, incluindo as encerradas.
10. ✅ 0.6.8 **Exportar uma conversa** em Markdown ou PDF.
11. ✅ 0.6.7 **Respostas rápidas:** botões com mensagens frequentes ("pode seguir", "faz o commit", "resume o que falta").
12. ✅ 0.6.21 **Sugestão da próxima mensagem.**
13. ✅ 0.6.2 **Diff dos arquivos editados**, com cores, em vez de só "Edit arquivo X".
14. ✅ 0.6.18 **Editar e cancelar mensagem na fila.**
15. ★ ✅ 0.10.0 **Tarefas agendadas no app:** no estilo das tarefas agendadas do Claude Code. A pessoa descreve o que quer agendar: o que a tarefa deve fazer e como, com que frequência, e se manda um relatório de cada execução. Redefinida pelo autor em 2026-12-04 (antes era só agendar uma mensagem para uma hora). Retomada em 2026-12-12, depois de ver que a rotina do Claude Desktop (nuvem) não consegue rodar comandos neste notebook (ver "Tarefas agendadas no Claude Desktop"). Precisa de desenho antes de construir.
    - **Por que encaixa:** uma execução é o "+" (nova sessão em segundo plano, 0.6.0) disparado no horário, com o prompt da tarefa: roda nesta máquina com shell, git e a pasta real, e vira uma conversa normal no app (aviso de terminou, responder pergunta, modo terminal). As tarefas ficam num arquivo em `~/.ai-chat-center` (fácil de levar para outra máquina; exportar e importar).
    - **Combinado com o autor (2026-12-12), interface:** um botão "Agendamentos" ao lado do botão do painel geral. A tela mostra uma caixinha para cada agendamento feito no app; clicar numa caixinha abre o agendamento como as telas que o app já usa. Desenho em andamento no quadro de design (artifact `F9AdqG2LbkBMnGVZC1HNcW`).
    - **Quem acorda no horário (a decidir):** o hub encerra depois de 2 h sem navegador e sem sessão conectada (`IDLE_EXIT_MS`) e não sobe com o computador. Caminhos: (1) o hub fica vivo enquanto houver agendamentos e, ao voltar, roda uma vez o que perdeu (como o Desktop); (2) o app registra a tarefa no agendador do sistema (`cron`/timer do systemd, `launchd`, Agendador de Tarefas do Windows), que chama o hub ou o `claude --bg`; (3) o 1 como padrão e o 2 opcional, para rodar com o app fechado.
    - **A decidir também:** modo de permissão por tarefa (por padrão, nunca pular todas as confirmações; a tela diz o que a tarefa pode fazer); relatório (só a conversa, aviso do sistema, lista de execuções com resumo); não disparar se a anterior ainda roda; tempo máximo por execução; o que fazer com as sessões antigas de cada tarefa (limpar depois de N).
    - **Levantamento de 2026-12-12 (só leitura, por um agente):**
      - **Hub:** encerra depois de 2 h sem uso (`src/hub/main.ts:31`, `:276-294`) e só sobe pelo `/cc` ou pelo ícone (`src/hooks/ensureHub.ts:121`). Precisa contar "há agendamento ativo" para ficar vivo. O agendador não guarda nada só na memória: confere a cada minuto o "próximo horário" gravado em disco e grava o disparo **antes** do `claude --bg`. Assim a troca de hub (`main.ts:299-318`) não perde nem repete. Recuperação: uma só, com limite de atraso. Horário guardado em hora local com o fuso (IANA), recalculado a cada vez (horário de verão).
      - **Entregar o prompt:** pela caixa de entrada assinada, como uma mensagem do app (`routes/messages.ts:161-168`, até 32 mil caracteres), depois de o `/cc` conectar. Digitar como os modelos de início não serve: só aceita comando de uma linha com até 200 caracteres (`bgSessions.ts:17-24`) e não funciona no Windows. Pôr o prompt no argumento do `claude --bg` perde o `/cc` e deixa o texto visível no `ps`.
      - **Ao salvar:** recusar a pasta pessoal e testar a confiança da pasta (`isUntrustedError`, `routes/background.ts:42`). Registrar as fases de cada execução (disparou, conectou, entregou, terminou) e avisar falhas por notificação.
      - **Segurança:** criar um agendamento equivale a rodar código depois. Pedir confirmação na tela, guardar `schedules.json` com 0600 e **assinar cada agendamento com o segredo da instalação** (`secret.ts:90`); o hub ignora os que não têm assinatura válida. Modo padrão `manual` (para na primeira pergunta e avisa); `bypassPermissions` fora, ou com aviso forte; `dontAsk` com `--allowedTools` por tarefa como meio-termo. Exportar sem a assinatura e, ao importar, assinar de novo depois de confirmar.
      - **Limites:** uma execução por vez em cada agendamento; tempo máximo com `claude stop` (`bgSessions.ts:186`); opção de adiar quando o uso de 5 horas passar de X% (`core/usage.ts`); guardar as últimas N execuções e rodar `claude rm` nas antigas; marcar a sessão com `scheduleId` e um filtro "Agendadas" na lista.
      - **Primeira versão sugerida:** verificação a cada minuto no hub, que fica vivo enquanto houver agendamento; diário ou semanal; pasta, modelo, esforço e modo `manual` ou `acceptEdits`; prompt pela caixa de entrada; histórico das últimas 20; rodar agora e pausar; fora do Windows. **Para depois:** agendador do sistema (o sistema chamaria `hook.mjs run-schedule <id>`, que sobe o hub e pede a execução a ele), expressão cron livre, adiar pelo uso, exportar e importar.
    - **Pedido do autor (2026-12-12): "Configurar com o Claude em vez disso"**, como no Claude Desktop. Um link no formulário abre uma conversa em que a pessoa descreve o que quer; o Claude pergunta o que faltar e preenche um rascunho ao lado. O Claude nunca ativa nada: ativar passa pela confirmação de sempre (tela 10 do quadro). A investigar: em que sessão essa conversa roda (uma sessão em segundo plano curta, sem ferramentas, ou uma chamada direta ao modelo) e como o rascunho chega ao app (resposta em JSON validada pelo hub).
    - **Combinado com o autor (2026-12-12), respostas às perguntas:**
      1. **O hub fica vivo só perto do horário**, não o tempo todo (um agendamento semanal não pode manter o hub ligado a semana inteira). Como o hub não volta sozinho depois de encerrar, quem acorda é o **agendador do sistema**: ele sobe o hub alguns minutos antes do horário, e o hub volta a encerrar quando ficar parado. Por isso o agendador do sistema entra já na primeira versão (resposta 6).
      2. **Dois modos de permissão:** o mais restrito (pergunta tudo, `manual`) e o automático (`auto`), que deve ser o mais usado. Os outros modos ficam de fora.
      3. **Execução perdida:** o app pergunta se quer rodar agora ou não; nos dois casos ela fica registrada no histórico.
      4. **As sessões agendadas aparecem só em Agendamentos**, não na lista principal de conversas.
      5. **Histórico:** guarda até 32 execuções por padrão (uma por dia do mês, mais uma de folga); a pessoa pode mudar o número, até um limite máximo definido pelo app.
      6. **Agendador do sistema já na primeira versão:** `cron` ou timer do systemd no Linux, `launchd` no macOS. **Windows (Agendador de Tarefas, `schtasks`) também, marcado como experimental na tela** até alguém testar numa máquina Windows (decidido em 2026-12-12). Não há limitação de fundo (sessões em segundo plano já funcionam no Windows, e o prompt entra pela caixa de entrada, que não depende do `script`). O ponto é que o Agendador de Tarefas é um terceiro código à parte e não há como testar ao vivo no Windows (só no CI).

### Avisos e visão geral
16. ★ ✅ 0.6.7 **Notificação do sistema:** quando uma sessão termina o turno, pede permissão ou faz uma pergunta, mesmo com o app minimizado.
17. ✅ 0.6.22 **Painel geral:** todas as sessões numa grade, com estado, tempo trabalhando e uso de contexto.
    - Pedido do autor (2026-12-02), com print da tela do `claude agents`: uma visão parecida no app, aberta por um botão. A tela do `claude agents` agrupa por pasta e, em cada linha, mostra o nome, o estado ("Done", "Working", "Needs input"), um resumo de uma linha, PRs e há quanto tempo; no topo, "3 awaiting input · 1 working · 13 completed". O autor quer ver uma maquete antes de mandar para o dev.
    - O `claude agents --json` (2.1.334) traz só `cwd`, `name`, `kind` (interactive/background), `status` (idle/busy), `state` (done/working/blocked), `startedAt` e os ids. O resumo de cada linha pode vir da última mensagem que o app já tem; PRs não vêm no JSON (ficam para depois).
    - Maquete aprovada (2026-12-02): https://claude.ai/artifact/LdnddNQ2wdip2XJaCx4sJT. O desenho tem um botão de grade no topo da lista, ao lado do +, com ponto laranja quando alguma sessão espera. O painel abre no lugar da conversa, com filtros por estado (Todas, Esperando você, Trabalhando, Paradas), grupos por pasta (só paradas começam fechados) e linhas com nome, estado, resumo, chips (2º plano/terminal, contexto, agentes) e tempo. As que esperam têm fundo laranja e o botão "Responder". No celular, abre em tela cheia com linhas de duas linhas.
    - Combinado com o autor (2026-12-02): o botão não vai para o topo da lista (o logo e o nome "AI Chat Center" continuam inteiros). Ele fica no rodapé da lista, ao lado do uso de 5 horas, só com o ícone de grade, sem texto. O nome "Painel geral" aparece ao passar o mouse (`title` e `aria-label`). Uma contagem laranja mostra quantas sessões esperam. A maquete foi atualizada com essa escolha.
18. **Uso e custo por sessão:** tokens, contexto ocupado (a pizza da 0.6.7 já mostra o da conversa) e o histórico do uso de 5 horas.
19. ✅ 0.6.8 **Agrupar sessões por projeto ou pasta** na lista. Desenho combinado com o autor (2026-11-27):
    - Opcional, **desligado por padrão** ("Agrupar por projeto" nas configurações); desligado, a lista fica como hoje (mais recentes no topo).
    - Um grupo por pasta da sessão, com o nome da última parte do caminho e a contagem ("ai-chat-center (3)"); o caminho completo ao passar o mouse. Desde a 0.9.11, um grupo por projeto git (worktrees e subpastas entram no projeto, com um chip).
    - Grupos ordenados pela conversa mais recente de cada um; dentro do grupo, também da mais recente para a mais antiga.
    - ▾/▸ abre e fecha cada grupo; o app lembra o estado.
    - Fixadas continuam no topo, fora dos grupos.
    - Grupo fechado mostra se alguma conversa dele está trabalhando, agentes trabalhando ou tem mensagem nova.
    - A busca ignora os grupos e mostra os resultados direto.

23. ✅ 0.8.4 **"O que há de novo" no app:** depois de uma troca de versão, mostrar as entradas novas do `CHANGELOG.md` (ideia do item do changelog, 2026-12-04).

### Permissões
20. ✅ 0.8.0 (no modo terminal) **Responder permissões pelo app:** liberado só no modo terminal, que é o próprio teclado da sessão: desligado por padrão, ligado com `/ai-chat-center:cc terminal on`, só em 127.0.0.1. No modo chat continua proibido.

### Acesso de outros lugares
21. ★ **Celular na mesma rede:** abrir o app no celular (ou noutro computador) ligado à mesma rede Wi-Fi do computador onde as sessões rodam, sem servidor externo. O hub passa a aceitar a rede local só quando a pessoa liga, o celular é pareado uma vez por QR code e recebe um acesso próprio, que dá para revogar. O tráfego fica na rede local, e o app no celular é o mesmo do computador.
    - **Desenho:** ainda não há maquete nem spec. Existe só a base do pareamento (`src/hub/pairing.ts`, códigos de uso único de 60 s, hoje usados para abrir a janela sem o token na linha de comando).
    - **Partes previstas:**
      1. Ligar e desligar (`/ai-chat-center:cc phone on|off`): o hub escuta também no IP da rede local, além do `127.0.0.1`.
      2. Pareamento por QR code: o app do computador mostra o QR com um código de uso único; o celular o lê e ganha um acesso próprio, guardado por aparelho.
      3. Aparelhos pareados no ⚙: lista com nome e último acesso, e "Revogar".
      4. Segurança: HTTPS na rede local (certificado próprio) ou outra proteção do tráfego; conferir Host e Origin para o IP da rede; o modo terminal e as permissões continuam só no computador, até o autor decidir.
      5. App no celular: a tela estreita que já existe, instalável como PWA, com notificações se o navegador do celular permitir.
    - **Levantamento (2026-12-13, só leitura, 0.10.2):**
      - **Hoje:**
        - O hub escuta só em `127.0.0.1` (`src/hub/server.ts:148`).
        - Recusa com 403 qualquer `Host` ou `Origin` fora de `127.0.0.1:<porta>` e `localhost:<porta>` (`server.ts:92-110`).
        - Usa um token só, trocado a cada partida do hub (`src/hub/main.ts`, `rotateToken`). O app guarda o token por aba, no `sessionStorage` (`ui/src/api.ts`).
        - Celular pareado com esse token perderia o acesso a cada troca de versão ou reinício do hub. Precisa de um acesso próprio por aparelho: guardado no hub só como hash, com validade e revogável, e no celular de forma persistente.
      - **Já existe:**
        - Os códigos de uso único de 60 s (`src/hub/pairing.ts`), base do QR.
        - O `manifest.webmanifest` com ícones (PWA), sem service worker.
        - A tela estreita do app.
      - **Maior ponto: o tráfego.**
        - Em `http://192.168.x.x` tudo passa aberto pelo Wi-Fi: acesso, conversas e arquivos. Quem rouba o acesso manda mensagens às sessões, que rodam comandos no computador.
        - O navegador do celular trata `http://` com IP como inseguro: sem service worker, sem instalar como app de verdade, sem notificação push. No iPhone, push na web só funciona com o app instalado e HTTPS.
        - Opções:
          - (a) HTTPS com certificado próprio do hub: aviso de segurança no celular, ou instalar a autoridade no aparelho, o que é trabalhoso no iPhone.
          - (b) Só HTTP, com aviso: risco em rede que não é sua.
          - (c) Deixar a rede para o Tailscale (ou VPN parecida) e o hub escutar só nela: HTTPS com certificado válido pelo `tailscale serve` e funciona fora de casa. Depende de um serviço externo para combinar os aparelhos, mas o tráfego vai direto.
      - **Outros pontos:**
        - O hub sai sozinho depois de um tempo sem navegador e sem sessão (`main.ts:327`): o celular não consegue acordá-lo.
        - O IP do computador muda (DHCP), e o QR leva IP e porta.
        - Firewall: ufw no Linux, aviso do Windows.
        - Modo terminal, permissões, "+" (nova sessão), Agendamentos e Arquivos: decidir o que fica só no computador.
        - Notificações com o app fechado no celular precisam de Web Push (FCM ou APNs, serviços externos) e HTTPS.
        - O QR pede uma biblioteca nova na interface.
      - **Remote Control (ideias 22 e 31):** já dá no celular as sessões, as respostas em tempo real, as permissões e o push, de qualquer lugar, sem expor o computador. Não dá o app: painel geral, cenas, busca entre conversas, Agendamentos, fila, nomes e grupos. Comparar lado a lado antes de decidir.
    - **Combinado com o autor (2026-12-13):** proteção do tráfego pela opção (a), HTTPS com certificado próprio do hub. Falta detalhar como o celular passa a confiar nele (aceitar o aviso ou instalar a autoridade no aparelho) em Android e iPhone.
    - **Antes de construir:** comparar com o Remote Control oficial (ideia 22), que já dá acesso às sessões pelo celular. Autor (2026-12-07): nunca abriu o app no celular, porque hoje não há como sem ser pelo Remote Control; por isso os testes "no celular" de "A testar no uso" seguem abertos.
    - **Spec (2026-12-13, só leitura, Claude Code 2.1.346):** `docs/superpowers/specs/2026-12-13-phone-access-design.md`. Resumo:
      - **Remote Control x app no celular:** o Remote Control funciona de qualquer lugar, responde permissões e manda push pelo app do Claude, mas guarda a transcrição nos servidores da Anthropic e exige assinatura com login do claude.ai. O app no celular fica só na rede de casa e dá o que só ele tem (painel geral, fila, busca, Agendamentos, várias sessões). **Os dois se combinam:** o app para acompanhar e o Remote Control para permissões e push fora de casa. Uma meia rodada barata ("rodada 0"): caixa "Remote Control" no "+" e um arquivo de presença (`CLAUDE_CLIENT_PRESENCE_FILE`) para o Remote Control não mandar push enquanto o app do computador está aberto.
      - **Certificado:** o hub cria uma autoridade própria (CA) e um certificado do servidor, em ECDSA P-256, gerados com `node:crypto` e um codificador DER nosso (~300 linhas, sem dependência nova). A CA só vale para `<nome-do-computador>.local` e IPs privados (restrição de nomes). As chaves ficam em `~/.ai-chat-center/tls/` com 0600. O certificado do servidor é refeito sozinho quando o IP muda ou faltam 30 dias para vencer.
      - **Confiança no celular:** o caminho recomendado é **instalar a CA** (Android: Configurações → Criptografia e credenciais → Instalar certificado CA; iPhone: perfil pelo Safari e depois Ajustes → Geral → Sobre → Ajustes de Confiança de Certificados). Aceitar o aviso do navegador cifra o tráfego, mas não protege de quem finge ser o hub, e não deixa instalar como app nem receber push.
      - **Acesso:** um segundo servidor HTTPS numa porta fixa (proposta: 7800), só com IPs privados, preso à rede onde foi ligado. O `127.0.0.1` continua como está. Ligar só com `/ai-chat-center:cc phone on`. Cada aparelho tem um acesso próprio num cookie `HttpOnly`, guardado no hub só como hash, com validade (30 dias sem uso, 180 no total) e revogável no ⚙. O token do hub nunca vale na rede. Pareamento por QR (biblioteca `uqr`, MIT) ou código curto, de uso único, por 3 min, e **confirmado no computador**. O endereço estável é o `.local` (o QR leva o IP; a página passa para o `.local` se o celular o achar). O hub não encerra sozinho enquanto o celular estiver ligado.
      - **Bloqueado no celular por padrão:** modo terminal, permissões, "+", Retomar, Agendamentos, Arquivos, tela da sessão e `/model`/`/effort`. **Liberado:** ler, mandar mensagem, fila, responder perguntas e ⋮ → Parar.
      - **Push com o app fechado:** Web Push sem servidor próprio, mas passa pelo serviço do Google, da Apple ou da Mozilla, que veem só quando chegou um aviso, cifrado e sem o texto da conversa. Precisa da CA instalada; no iPhone, só com o app na tela de início.
      - **Tamanho:** 3 rodadas (1: hub e certificados; 2: telas, pareamento e teste num Android e num iPhone de verdade; 3: PWA e push), mais a rodada 0 opcional e uma rodada 4 depois (liberar mais coisas por aparelho).
      - **Perguntas ao autor:** (1) permitir o caminho "aceitar o aviso", talvez só para leitura, ou exigir a CA (recomendado)? (2) o hub fica ligado enquanto o celular estiver ligado? (3) concorda com o que fica bloqueado no celular? (4) confirmar cada pareamento no computador? (5) validade de 30/180 dias? (6) aceita as chamadas aos serviços de push, e o aviso leva o nome da sessão ou só um texto genérico? (7) porta fixa 7800? (8) pausar o acesso em outra rede? (9) fazer a rodada 0 primeiro? (10) qual celular você usa, Android ou iPhone? (11) Windows como experimental?
22. **Remote Control oficial:** comparar o `claude --remote-control` (acesso pelo claude.ai) com a ideia 21 antes de construir. → Comparado na spec de 2026-12-13 (ver a ideia 21).

### Do histórico do CHANGELOG do Claude Code (inventário de 2026-12-06, até a 2.1.337)

Leitura única das 453 versões, filtrada pelo que toca o app (hooks, `claude agents`, sessões em segundo plano, transcrição, plugins, uso e custo, Remote Control). Conferido no código o que o app já usa. Daqui em diante, a tarefa agendada de análise cuida só das versões novas.

**Para usar no app:**
24. ★ **Hooks que dizem o fim do turno:** `Interrupt` (2.1.335) avisa que o turno foi interrompido e por quem (a pessoa, outra sessão ou o sistema), e `StopFailure` (2.1.78) avisa que ele terminou por erro de API (limite de uso, login). Hoje o app deduz os dois pela transcrição (0.6.17). Com os hooks, o "trabalhando" some na hora e o app pode dizer "parou: limite de uso".
25. ★ **O mod do plugin informar o estado e o uso:** o plugin já tem um mod (`suggestion.mjs`). Desde a 2.1.333 um mod recebe `session.state` (ocupada, esperando, parada) e lê `$.session.usage()` com o `promptCache` (cache quente ou frio, quando expira). Mandando isso ao hub, o app deixa de adivinhar o estado e ganha a base da ideia 18 (uso e custo por sessão). Avaliar também se `$.process.open` (2.1.336) permite um waiter mais leve que o hook com `asyncRewake` (item dos waiters).
26. ✅ 0.9.14 **Aviso de cache frio ao retomar:** o Claude Code avisa, desde a 2.1.304, quando retomar uma conversa parada gasta uma parte visível do limite de 5 horas, e o `SessionStart` de retomada recebe há quanto tempo a sessão está parada e o custo estimado de recarregar o cache (2.1.251). O app pode mostrar o mesmo aviso no "Responder" ou "Retomar" de uma sessão parada há mais de uma hora.
27. **Modelo e esforço sem ler comandos:** hooks `PreModelSwitch`/`PostModelSwitch` (2.1.251), e o esforço gravado em cada resposta da transcrição (2.1.212). Hoje o chip lê o `/model` e o `/effort` da transcrição (0.6.15) e o esforço padrão das configurações.
28. ★ → Liberada para o dev agendado em 2026-12-06. **Versão mínima do Claude Code no plugin:** `engines["claude-code"]` no `plugin.json` (2.1.323). Fora da faixa, o plugin não instala, não atualiza e não carrega, em vez de quebrar sem aviso numa versão velha (o app depende de `asyncRewake`, `claude agents --json` (2.1.145), mods etc.). Escolher a versão mínima testada.
29. ★ ✅ 0.9.12 (partes 1 a 3) e 0.9.17 (parte 4) **Atualizar sem roteiro, para quem instalou pelo GitHub** (pedido do autor em 2026-12-09). Hoje, a cada versão, o autor precisa explicar ao pessoal do serviço: `/plugin`, atualizar, `/reload-plugins` em cada sessão e `/cc`. Desde a 0.9.0 o `/cc` não é mais preciso (o hub troca sozinho na próxima mensagem), mas ainda é roteiro demais.
    - **Desenho:** ainda não há.
    - **Partes previstas:**
      1. **Atualização automática do marketplace:** o Claude Code tem isso por marketplace (`/plugin` → Marketplaces → ligar a atualização automática), e ela baixa a versão nova sozinha ao abrir o Claude Code. O README passa a pedir para ligar na instalação, e o `/cc` pode lembrar quando ela estiver desligada, se der para ler essa configuração.
      2. **Botão "Atualizar" no app:** o app já sabe quando a sessão roda uma versão mais velha que a do hub (versão em amarelo). Um botão roda no computador `claude plugin marketplace update ai-chat-center` e `claude plugin update ai-chat-center@ai-chat-center`, que são os mesmos acessos ao GitHub que o Claude Code já faz.
      3. **Recarregar as sessões sozinho:** nas sessões em segundo plano, o hub digita `/reload-plugins` quando elas estão paradas. Nas sessões de janela, o app mostra "rode /reload-plugins no terminal" no lugar da versão em amarelo.
      4. **Saber que há versão nova** (opcional, e só se for explicado na privacidade do README): comparar a versão instalada com a do GitHub. Sem isso, o aviso aparece quando a atualização automática (parte 1) já baixou a versão.
         → ✅ Feita na 0.9.17 ("Avisar quando há versão nova", ver "Feito"), retomada em 2026-12-10.
    - **Investigar antes:**
      - Desde a 2.1.339, sessões abertas carregam sozinhas plugins **novos**. Ver se isso vale também para um plugin **atualizado**: se valer, a parte 3 cai.
      - Ver como o `claude plugin update` se comporta com uma sessão aberta.
30. **Resposta final no próprio Stop:** o hook `Stop` recebe `last_assistant_message` (2.1.47). A notificação de "terminou" poderia sair dali, sem esperar a leitura da transcrição.
31. **Remote Control amadureceu** (para a ideia 22): respostas em tempo real no celular (2.1.326), permissões de agentes respondidas por ele (2.1.336), `CLAUDE_CLIENT_PRESENCE_FILE` para não mandar push quando a pessoa está no computador (2.1.181).

32. ★ ✅ 0.9.13 **Modelo de início na nova sessão** (pedido do autor em 2026-12-09). No diálogo do "+", além da pasta, do nome, do modelo e do esforço, um campo "Modelo de início" com uma lista: Nenhum, Coordenador e os modelos que a pessoa criar. O primeiro caso é a sessão que age só como coordenadora e chama agentes desenvolvedores, um ou um time, cada um num worktree, como nas rodadas 0.9.9 e 0.9.12.
    - **Como:** o hub abre a sessão com `claude --bg --agent <modelo>` (o agente vira o principal da sessão), ou com o `/cc` seguido da primeira mensagem do modelo (uma skill, como `/coordenador`). Os modelos ficam como agentes (`~/.claude/agents/`) ou skills (`~/.claude/skills/`) do próprio Claude Code, e assim funcionam também no terminal.
    - **Desenho:** ainda não há.
    - **Já dá hoje, sem mudar o app:** uma skill `/coordenador` do usuário, mandada como primeira mensagem.

33. **Ver a saída de uma ação com erro** (pedido do autor em 2026-12-09). Hoje uma ação com falha aparece só com o comando e o rótulo "error", sem dizer se foi grave ou só um tropeço (o caso visto: um `ls` de `~/.claude/agents`, que não existia, marcou a ação como erro, embora o resto do comando tenha funcionado). Ao clicar na ação, mostrar as últimas linhas da saída, que já estão no resultado da ferramenta na transcrição, também nas ações dos agentes. Esconder o token, as chaves e o segredo da instalação, como nos logs.

34. **Favoritos no "Modelo de início"** (pedido do autor em 2026-12-09, visto na 0.9.13). A lista do "+" mostra todas as skills e agentes do usuário e da pasta, inclusive os que não servem para começar uma sessão (ex.: `bom-dia`, `horas-trabalhadas`). Com a lista crescendo, deixar a pessoa marcar favoritos (no topo) e esconder os que não quer ver, guardado no app, sem mexer nos arquivos do Claude Code.

**Conferir no uso (pode afetar o app):**
- **Texto antes de uma ferramenta some do app** (visto em 2026-12-09, Claude Code 2.1.340): numa resposta com texto, depois uma chamada de ferramenta e depois mais texto, só o texto final foi gravado na transcrição. O app mostrou "2 actions" e a última frase, e a resposta principal se perdeu. Conferir se acontece sempre (é do Claude Code, não do app) e se vale avisar no app ou relatar ao Claude Code.
- **Mensagem longa do app:** desde a 2.1.89, saída de hook com mais de 10 mil caracteres vira um arquivo e Claude recebe só 2 mil caracteres de prévia. Ver se isso vale para a entrega do waiter: um texto grande colado no app pode chegar cortado.
- **Modo terminal:** desde a 2.1.337, um `←` com o prompt vazio já abre a visão de agentes no primeiro toque (antes eram dois). Uma seta para a esquerda digitada pelo app pode abrir a visão sem querer.
- **`claude agents` sem o serviço em segundo plano** (Linux sem o serviço instalado, 2.1.295): as sessões em segundo plano param em cerca de um minuto se ele não rodar de novo. Ver se o `claude agents --json` do hub conta como "rodar de novo".
- **Teste da 0.7.0 ("Retomar" reaproveita a sessão?):** desde a 2.1.257, `claude --resume <id> --bg` continua a mesma sessão quando nada a está rodando; uma cópia é anunciada.

### Aparência
35. ★ **Cenas de fundo em pacotes, fora do app** (pedido em 2026-12-08, para depois). Hoje são quatro cenas embutidas no app (Clima, Cidade, Mesa e Aquário), feitas em código (React), e chegam mais pelas mãos do autor e de outras pessoas. Em vez de o app crescer com dezenas de cenas, deixar poucas de fábrica e o resto em pacotes:
    - a pessoa pode instalar um pacote da máquina dela, passar o link de um repositório dela no GitHub, ou escolher num catálogo de um repositório do projeto (`ai-chat-center-plugins`), para onde o autor e outras pessoas mandam cenas novas por pull request;
    - o app lista o catálogo e baixa só a cena escolhida.
    - **Cuidado de segurança:** uma cena hoje é código que roda dentro do app, e o app tem o token, que dá acesso a mandar mensagens e comandos às sessões. Uma cena de fora não pode rodar código: precisa ser um pacote só de dados (imagens ou SVG e um arquivo que diz o que muda em cada estágio do contexto, de dia ou de noite, com o uso de 5 horas), num formato que o app valida antes de usar. Se um dia precisar de código, ele roda isolado (iframe sem acesso ao app), e o catálogo do projeto passa por revisão.
    - Também resolver: baixar do GitHub é uma chamada à internet (opcional e explicado na parte de privacidade do README), versão do formato do pacote, e onde os pacotes ficam (`~/.ai-chat-center/scenes/`).
    - Antes: converter uma das cenas de hoje para o formato de pacote, para provar que o formato basta.
36. → Feita na 0.9.15 (escritório e mina; ver "Feito").
37. → Feita na 0.9.15 (sinais da sessão nas cenas; ver "Feito"). Ficam para depois: **a última ação do Claude** (o que o boneco faz), o **uso de 7 dias** e os **tokens e custo da sessão inteira** (dependem da ideia 18 ou do mod da ideia 25).
38. → Feita na 0.9.15 (Configurações → Cenas; ver "Feito").

### Instalação
39. ★ **Não depender de Node.js instalado** (pedido em 2026-12-12, para depois). Hoje todos os hooks (`hook.mjs`, `waiter.mjs`, `ask.mjs`) e o hub rodam com o `node` da máquina, e o `package.json` exige Node 22.22+ ou 24.15+: quem não tem Node, ou tem um antigo, não consegue usar. Não é preciso deixar de ser plugin, e nem daria: só o plugin se liga ao Claude Code (`/cc`, waiter, perguntas, avisos de permissão). O que muda é o que roda o código. O código é JavaScript puro, sem módulos nativos (o modo terminal usa o `script` do sistema), com `dist` de 2,8 MB, então vira executável sem reescrever nada.
    - **Caminho A (sugerido):** continua plugin, e os hooks chamam um executável do AI Chat Center que traz o runtime dentro (Node SEA ou `bun build --compile`). Um binário por sistema (Linux, macOS Intel e ARM, Windows), de uns 60–100 MB cada: pesado demais para o git do marketplace. Provável: um lançador pequeno no plugin baixa o binário certo do GitHub Releases no primeiro uso e a cada versão, conferindo um checksum gravado no próprio plugin (nunca vindo do mesmo lugar que o binário).
    - **Caminho B:** app de desktop com instalador (Electron), que traz o próprio Node e instala o plugin; os hooks usam o executável do app em modo Node (`ELECTRON_RUN_AS_NODE`). Ganha janela própria, bandeja, abrir com o sistema e atualização automática; custa instaladores assinados por sistema, mais de 100 MB e um segundo produto para manter. Tauri é menor, mas não traz Node e precisaria do executável do caminho A junto.
    - **Investigar antes de decidir (sem mudar o produto):** gerar os executáveis com Bun e com Node SEA; medir tamanho e tempo de início (hooks rodam em todo prompt); testar como o Claude Code no Windows chama um hook que não é `node`; ver avisos de antivírus, SmartScreen e Gatekeeper (pode exigir assinar o binário); como o binário acompanha a versão do plugin e o aviso de versão nova (0.9.17).

## A testar no uso

- 0.10.2 (Arquivos usam a pasta atual da sessão). Rode `/reload-plugins` e mande uma mensagem numa sessão conectada (o hub troca sozinho). Em cada caso, abra ⋮ → Arquivos:
  - ✅ 2026-12-13 (autor) **Worktree apagado:** numa sessão, entre num worktree (EnterWorktree), reconecte com `/cc`, saia dele (ExitWorktree) e apague o worktree. O painel lista a pasta atual, a mesma mostrada no topo, sem "Pasta não encontrada".
  - ✅ 2026-12-13 (autor) **Sessão comum:** numa sessão que nunca mudou de pasta, a lista e a abertura de arquivos continuam iguais.
  - ✅ 2026-12-13 (autor) **Pasta pessoal:** numa sessão em `~`, as pastas e arquivos com ponto (`.config`, `.ssh`, `.claude`) não aparecem nem abrem.
  - ✅ 2026-12-13 (autor) **Pasta apagada:** numa sessão cuja pasta atual foi apagada, o painel diz "A sessão estava em <pasta>, que não existe mais".
- 0.10.0 (ideia 15, Agendamentos). Rode `/reload-plugins` e mande uma mensagem numa sessão conectada (o hub troca sozinho). Cuidados: criar um agendamento grava um registro de verdade no agendador do sistema (timer do systemd do usuário, ou cron); apague os agendamentos de teste no app no fim. "Rodar agora" e "Configurar com o Claude" gastam tokens (sessão de verdade e `claude -p`).
  - ✅ 2026-12-13 (autor) **Criar:** botão do despertador no rodapé da lista → "+ Novo agendamento". Pasta confiável (ex.: `~/Programas/ai-chat-center`) mostra "✓ Pasta confiável"; uma nunca aberta mostra o aviso amarelo. A pasta pessoal é recusada com o texto D. "Salvar e ativar" abre a confirmação A (horário, pasta, modo e o agendador do sistema). Conferir temas claro e escuro, conversa com fundo e celular (tela cheia como o painel geral).
  - ✅ 2026-12-13 (autor) **Ver o registro no sistema:** `systemctl --user list-timers 'ai-chat-center-schedule-*'` e `ls ~/.config/systemd/user/ai-chat-center-schedule-*` (sem systemd: `crontab -l`, linha depois de `# ai-chat-center-schedule <id>`). O horário do timer é 2 minutos antes do agendamento. O script chamado é `~/.ai-chat-center/bin/wake.sh` (só sobe o hub; `logs/schedule.log` ganha uma linha). Pausar tira o registro; Reativar põe de volta; Apagar tira o registro, o histórico e as sessões das execuções. Visto: dois timers, `ai-chat-center-schedule-r6n36do3xpcb` (próximo 08:04) e `…-td1dlt6l8b73` (próximo 21:36).
  - ✅ 2026-12-13 (autor) **Rodar agora:** o cartão fica "Rodando", a sessão nova não aparece na lista de conversas, e "abrir a conversa" leva à conversa; Voltar retorna ao agendamento. A tarefa chega como mensagem do app depois do `/cc`; ao terminar, a execução vira "✓" com a primeira linha da resposta. Com "Pergunta tudo", a primeira permissão deixa a execução "Esperando você" (responder no modo terminal).
  - ✅ 2026-12-13 (autor) **Horário de verdade:** um agendamento para daqui a 5 minutos roda sozinho com o app fechado (feche a janela; o hub continua por causa do agendamento). Para testar o acordar pelo sistema: pare o hub (apague `~/.ai-chat-center/hub.json`), crie/edite um agendamento para daqui a uns 5 minutos antes de parar, e confira que o timer sobe o hub e a execução roda.
  - ✅ 2026-12-13 (autor) **Execução perdida:** pare o hub, desligue o timer (`systemctl --user stop ai-chat-center-schedule-<id>.timer`), espere passar o horário mais 15 minutos e abra o app (`/cc`): aparece o diálogo B e o aviso laranja; "Pular" registra "você escolheu pular", "Rodar" roda e registra. Religue o timer (`systemctl --user start …`) ou pause e reative no app.
  - ✅ 2026-12-13 (autor) **Tempo máximo:** com 5 minutos e uma tarefa longa, a execução para (`claude stop`) e fica "Parada no tempo máximo".
  - ✅ 2026-12-13 (autor) **Histórico:** com "Guardar execuções" em 2, a terceira execução apaga a mais antiga (`claude agents --all` não lista mais a sessão dela).
  - ✅ 2026-12-13 (autor) **Assinatura:** editar `~/.ai-chat-center/schedules/schedules.json` à mão (mudar o prompt) faz o cartão virar "Assinatura inválida", sem rodar e sem registro no sistema; só Apagar.
  - ✅ 2026-12-13 (autor) **Configurar com o Claude:** o link no formulário abre a conversa; o Claude pergunta o que falta e preenche o rascunho; "Revisar e ativar" abre a confirmação; nada é ativado antes. Conferir que o `claude -p` roda numa pasta vazia (`~/.ai-chat-center/drafts`) e não aparece na lista de sessões. Esse modo nunca foi rodado ao vivo pelo dev (só com um `claude` falso): se a resposta não puder ser lida, aparece o aviso e o formulário continua.
  - ✅ 2026-12-13 (autor) **Notificações:** com as notificações do app ligadas e o app em segundo plano, uma execução que termina, falha ou espera mostra uma notificação com o nome do agendamento.
  - **Limites:** Windows (Agendador de Tarefas) não testado numa máquina de verdade, e macOS (launchd) não testado ao vivo. Depois de uma atualização do plugin pelo GitHub, o `wake.sh` aponta para a pasta da versão antiga até o próximo hub subir (se o Claude Code apagar essa pasta antes, a execução daquele horário é perdida e perguntada depois). As notificações só aparecem com uma página do app aberta.

  - **Achados do autor no teste ao vivo (2026-12-12), corrigidos na 0.10.1:**
    - O exemplo do nome ("ex.: Changelog do Claude Code") era específico demais: agora "ex.: Resumo diário".
    - A pasta `~/Programas/ai-chat-center`, já em uso, aparecia como "o Claude Code ainda não confia nesta pasta". Causa: a inscrição guarda `~/.claude` como pasta de configuração, e a dica lia um `~/.claude/.claude.json` antigo em vez do `~/.claude.json`.
    - Em "Configurar com o Claude", enviar uma mensagem, "Preencher eu mesmo" ou "Abrir no formulário" deixava a tela inteira preta. Causa: no Chrome 154 o `scrollIntoView` devolve uma Promise, e o efeito da conversa a devolvia ao React, que a chamava como limpeza. Os efeitos de foco e rolagem passaram a ter corpo com chaves.
    - Visto na revisão: um hub de teste (outro `AI_CHAT_CENTER_HOME`) removeria os registros no agendador do sistema do hub real ao acertar os seus. Agora cada hub só lista os registros que rodam o seu próprio `wake.sh` (systemd, cron, launchd). No Windows a lista ainda vem só pelo nome da tarefa.
- 0.9.17 (aviso de versão nova; rode `/reload-plugins` e mande uma mensagem numa sessão conectada, o hub troca sozinho). Cuidado: um hub isolado rodado deste repositório (ou de um worktree dele) por mais de 1 minuto faz `git fetch` de verdade no repositório (é uma instalação por pasta); para não buscar, use `AI_CHAT_CENTER_NO_UPDATE_CHECK=1`.
  - **Pasta, atualiza:** num clone de teste (fora do seu checkout) com o remoto à frente numa versão maior, registrado como marketplace de pasta num HOME de teste (o `.claude/plugins/known_marketplaces.json` desse HOME com uma fonte `directory` apontando para o clone; o hub só confirma a instalação por pasta pelo `~/.claude`, não pelo `CLAUDE_CONFIG_DIR`) e com o hub isolado (`AI_CHAT_CENTER_HOME` e `AI_CHAT_CENTER_PORT`, ver `docs/testing/release-checklist.md`): até 1 minuto depois de o hub subir aparece o cartão "Versão X disponível" no rodapé da lista e a linha no ⚙. Atualizar faz o fast-forward, o hub troca para a versão nova em alguns segundos e o app reabre sozinho (senão, `/cc`). O `hub.log` diz "the hub runs from a plugin folder (git)" ao subir.
  - **Pasta com alterações:** no clone de teste, com um arquivo rastreado alterado, Atualizar mostra o texto de "alterações não commitadas" e não mexe em nada (`git status` igual antes).
  - **Sem rede:** com a rede desligada (ou um remoto que não existe), nenhum aviso aparece e o `hub.log` tem a linha "update check: folder check: fetch-failed:… (git fetch …)" com a primeira linha do git (a linha "folder check failed (N in a row)" só tem o código), sem a pasta pessoal (vira `~`) e sem usuário ou senha de URL.
  - **Seu checkout divergido:** no seu checkout (com commits locais que não estão no `origin`), quando o `origin` tiver versão maior, o aviso aparece e Atualizar mostra o texto de "commits que não estão no remoto", sem mexer.
  - **GitHub (marketplace):** numa instalação pelo GitHub com versão velha, isolada com `AI_CHAT_CENTER_HOME` e `AI_CHAT_CENTER_PORT` (ver `docs/testing/release-checklist.md`): o aviso aparece depois da primeira verificação (1 minuto depois de subir, ou na hora se a última tiver mais de 24 h), e Atualizar roda o `claude plugin update` e recarrega as sessões paradas.
  - **Desligar:** `/ai-chat-center:cc updates off` faz o aviso sumir em até 1 hora e o hub para de buscar (nada novo no `hub.log`); `updates on` volta. Com `AI_CHAT_CENTER_NO_UPDATE_CHECK=1` no ambiente do hub, nenhuma busca, seja qual for a configuração.
  - **Cartão e ⚙:** o × esconde o cartão até a próxima versão (continua escondido depois de recarregar a página); a linha no ⚙ continua. Conferir nos temas claro e escuro, numa conversa com fundo e no celular.
  - **Limites:** Windows não testado ao vivo (o git sem janelas de senha, o `taskkill` no tempo limite; o teste do build que roda o `hub.mjs` com um HOME falso só foi visto no Linux, o CI do Windows dirá). O botão Atualizar de uma sessão de outra pasta de configuração (`CLAUDE_CONFIG_DIR`), numa instalação por pasta, avança a pasta de onde o hub roda, não a daquela sessão. Atrás de um proxy, a verificação do GitHub falha quieta (o `fetch` do Node ignora o proxy; só uma linha no log); a de pasta usa o proxy do git.

- 0.9.16 (Retomar com cache frio; rode `/reload-plugins` e mande uma mensagem numa sessão conectada, o hub troca sozinho):
  - **Duplo clique:** numa conversa encerrada com cache frio (mais de 100 mil tokens, parada há mais de 1 h), dê um duplo clique em "Retomar em segundo plano", no painel e no menu ⋮. A caixa "Cache frio · retomar recarrega ~N tokens" aparece e fica aberta; clicar no fundo escuro não a fecha; "Retomar mesmo assim" retoma; "Cancelar" ou Esc fecham sem retomar.
  - **Com outra sessão trabalhando:** deixe uma sessão rodando comandos sem parar e repita o teste acima. A caixa precisa abrir e ficar aberta igual.
  - **Teclado:** com o foco em "Retomar", Enter abre a caixa com o foco em "Retomar mesmo assim"; segurar Enter não retoma; um Enter depois de 1 s retoma.
  - **Outras caixas:** abrir Fundo, Cenas, Nova sessão e Limpar sessões paradas com duplo clique: ficam abertas. Um clique no fundo escuro depois de 1 s fecha, como antes.
  - **Menu ⋮:** duplo clique em "Remover do app", "Parar sessão" ou "Desconectar" só pede a confirmação; um clique separado em "…? Confirmar" confirma.

- 0.9.15 (ideias 36, 37 e 38; rode `/reload-plugins` e mande uma mensagem numa sessão conectada, o hub troca sozinho; para os recursos de 5 horas, `/ai-chat-center:cc usage on`):
  - **Cenas novas:** no fundo da conversa (⋮ → Fundo), escolha Escritório e Mina. Em Configurações → Cenas → Prévia, clique 0 a 4 e veja cada estágio por 10 s:
    - Escritório: 0 arrumado com café; 1 canecas; 2 pilhas, telefones tocando, impressora, gente andando; 3 luzes piscando, papéis voando, planta murcha, metade correndo; 4 alarme vermelho, impressora pegando fogo, todos em pânico (a pessoa da conversa entra em pânico na mesa dela).
    - Mina: 0 calma; 1 um carrinho; 2 dois carrinhos, pedras e gotas, mineiros andando; 3 escoras tortas, poeira, lanternas piscando; 4 luz de alerta, túnel de baixo alagando, todos fugindo para o poço.
    - Dia e noite pelo relógio; tema claro e escuro; largura de celular (no celular o desenho fica mais alto).
  - **Agentes:** numa conversa que dispara subagentes (ex.: pedir uma busca com o Explore), cada um que está trabalhando põe mais um trabalhador: pássaro (Clima), drone (Cidade), robô (Mesa), peixinho laranja (Aquário), pessoa (Escritório), mineiro (Mina). Somem quando terminam.
  - **Uso de 5 horas:** o recurso esvazia nos limites 25, 50, 85 e 100%: termômetro (Clima), caixa d'água (Cidade), cofrinho (Mesa), ração (Aquário), garrafa de café (Escritório), óleo da lanterna (Mina). No último estágio aparece "… · volta às HH:MM". Para ver sem gastar uso, baixe os limites de uso na tela Cenas (ex.: 1, 2, 3, 4).
  - **Reações (desligáveis na tela Cenas):**
    - Compactação: rode `/compact` numa sessão; por 8 s passa uma vassoura (Clima e Mesa), um caminhão (Cidade), um mergulhador (Aquário), a faxineira (Escritório) ou um carrinho de entulho (Mina), e a bagunça some. Só uma vez por compactação, se a conversa estiver aberta até 90 s depois.
    - Modelo e esforço: troque `/model` (anote e devolva o padrão em `~/.claude/settings.json`). Opus deixa o personagem principal maior (balão, dirigível, caneca, peixe grande, monitor) e na Mina vira furadeira; Haiku menor e martelo. Esforço alto: chama no balão, vapor extra, bolhas, linhas de concentração.
    - Pergunta ou permissão esperando: bandeira (Clima), sino (Cidade), telefone e "?" (Mesa), "?" (Aquário), mão levantada e telefone (Escritório), sino do poço (Mina).
    - Cache frio: numa conversa longa parada há mais de 1 h, a cena escurece com uma teia de aranha no canto.
    - Fila: com mensagens do app esperando a sessão (ex.: mande duas enquanto ela trabalha), aparece um envelope com o número.
    - Turno longo (só Escritório e Mina): depois de 10 min trabalhando, copinhos de café e suor.
  - **Tela Cenas:** abre por Configurações → Cenas e por "Ajustar cenas…" no seletor de fundo (nessa entrada, já com a cena da conversa escolhida). Conferir: desligar "mesma configuração" e ajustar uma cena sem mexer nas outras; não dá para desmarcar o último item de "O que move a cena"; limite inválido mostra o aviso e não salva; "Voltar ao padrão"; a configuração continua depois de recarregar a página (fica no navegador, não passa para outro navegador).
  - **Não visto ao vivo:** as cenas dentro do app real (só num arnês com o véu), a animação ao longo do tempo e o uso de CPU do escritório e da mina (canvas, pausados quando a aba some e parados com "reduzir movimento").

- 0.9.14 (ideia 26; rode `/reload-plugins` e digite `/cc` numa sessão, para atualizar a cópia da linha de status quando o `usage on` está ligado):
  - **Responder, com `usage on`:** numa conversa conectada com mais de 100 mil tokens de contexto, parada há mais de 1 h, aparece acima da caixa "Cache frio · a próxima mensagem recarrega ~N tokens". Conferir que `~/.ai-chat-center/meta/<sid>.json` tem `promptCache` e que N fica perto da linha "Prompt cache (main)" do `/usage` no terminal. Enviar funciona normalmente, e a linha some depois da resposta.
  - **Responder, com `usage off`:** o mesmo, agora pela estimativa da transcrição (o tamanho do contexto do medidor), depois de 1 h parada.
  - **Abaixo do limite:** numa conversa com menos de 100 mil tokens, ou parada há poucos minutos, nada aparece.
  - ✅ 2026-12-13 (autor) **Retomar uma conversa longa encerrada** (mais de 100 mil, parada há mais de 1 h), pelo painel "Sessão encerrada" e pelo menu: abre "Cache frio · retomar recarrega ~N tokens de contexto", com "Uso de 5 horas agora: X%" quando o medidor tem valor atual. Cancelar ou Esc não retomam; "Retomar mesmo assim" retoma como antes. O foco começa em "Retomar mesmo assim" (Enter confirma): dizer se prefere Cancelar.
  - **A conferir:** se o diálogo "Resume this conversation?" do Claude Code nunca trava o `claude --bg --resume` (até a 2.1.335 não travou), e se os campos de cache frio do `SessionStart` chegam numa retomada em segundo plano.
  - **Tela:** o diálogo e a linha nos temas claro e escuro, e numa conversa com fundo (não foram vistos renderizados).
  - **Limites:** o "Retomar" do painel geral para sessões nunca conectadas ao app não avisa (o hub não tem dados delas). Sessões esperando resposta ou trabalhando não mostram a linha. A estimativa pela transcrição é um teto: parte do prefixo pode continuar em cache, e uma compactação reduz a recarga.

- 0.9.13 (ideia 32; rode `/reload-plugins` e mande uma mensagem numa sessão conectada; o hub troca sozinho):
  - ✅ 2026-12-13 (autor) **Coordenador numa pasta git:** no "+", escolha a pasta do projeto, marque "Sessão isolada (worktree)" se quiser, e em "Modelo de início" escolha `coordinator` (grupo Skills). A sessão conecta e, alguns segundos depois do "conectado", aparece o `/coordinator` digitado e a sessão responde como coordenadora (lê o CLAUDE.md, `git worktree list`, diz que está pronta). Se não aparecer em 3 minutos, o hub desiste (motivo no log do hub) e dá para digitar `/coordinator` no chat.
  - ✅ 2026-12-13 (autor) **Nenhum:** sessão normal, como antes; o "Modelo de início" abre com a última escolha, e volta para Nenhum numa pasta que não tem aquele modelo.
  - ✅ 2026-12-13 (autor) **Agente:** crie um agente em `~/.claude/agents/<nome>.md` (com `name` e `description`) e comece uma sessão com ele. **A conferir:** se o `claude --bg --agent <nome>` conecta com o `/cc` normalmente e a sessão age como o agente (não foi testado ao vivo; nenhuma sessão real foi criada no desenvolvimento). Conferir também se o modelo do agente ou o escolhido no diálogo vale.
  - ✅ 2026-12-13 (autor) **Skill e agente da pasta:** um `.claude/skills/<nome>/SKILL.md` do projeto aparece como "<nome> (desta pasta)" só para aquela pasta. Observação do autor: falta trazer a skill para este notebook.
  - **Windows:** a lista mostra só agentes e a linha "No Windows, as skills ainda não podem iniciar uma sessão; os agentes podem."
  - **Tela:** o campo e a descrição nos temas claro e escuro e no celular (a lista do select é a do sistema).
  - **Limites:** uma mensagem mandada pelo app logo no início pode chegar antes do `/coordinator`, que então roda depois dela. Skills e agentes de plugins não aparecem. Uma skill com o mesmo nome de um comando do Claude Code (`clear`, `model`…) ou com `user-invocable: false` não aparece. Os modelos da pasta vêm só do `.claude` da pasta escolhida (numa subpasta, não do projeto); numa sessão isolada, uma skill ou agente da pasta que não está commitado não existe no worktree novo. Conferir também que o `/coordinator` aparece depois da resposta do `/cc`, não no meio dela.

- 0.9.12 (ideia 29; rode `/reload-plugins` e mande uma mensagem numa sessão conectada):
  - **Botão Atualizar:** com o hub mais novo que uma sessão (versão em amarelo), clique em Atualizar. Na sua instalação por pasta aparece "instalado de uma pasta", e as sessões em segundo plano paradas recebem `/reload-plugins` (confira na tela da sessão). As sessões de terminal aparecem na lista de quem precisa digitar `/reload-plugins`. Uma sessão ocupada ou com o terminal aberto no app não recebe nada. Dois cliques dão "já está rodando". Confira o painel nos dois temas, numa conversa com fundo e no celular, porque a barra pode ficar apertada.
  - **Lembrete do `/cc`:** numa instalação pelo GitHub com a atualização automática desligada, o `/cc` mostra o lembrete. Ligue em `/plugin` → Marketplaces: o lembrete some, e a versão nova chega ao abrir o Claude Code. Confira também o nome exato da opção, que no README está como "enable auto-update".
  - **A conferir:** se uma sessão aberta carrega sozinha um plugin atualizado, sem `/reload-plugins`. Se carregar, a parte 3 pode sair. Também se o `/reload-plugins` digitado pelo hub funciona no `claude attach`.
  - **Limites:**
    - O botão só aparece quando a versão nova já está no disco, então quase sempre a resposta é "já está atualizado"; a função real dele é recarregar as sessões. Botão também no ⚙: decisão do autor.
    - A versão em amarelo fica até a próxima mensagem da sessão.
    - O lembrete não lê as configurações gerenciadas nem o `DISABLE_AUTOUPDATER`.

- 0.9.11 (rode `/reload-plugins` e mande uma mensagem numa sessão conectada; o hub troca sozinho), com "Agrupar por projeto" ligado no ⚙:
  - **Um grupo por projeto:** as conversas em `meetaone-v4`, `meetaone-v4-investigacao-recebidas`, `meetaone-v4/.claude/worktrees/google-chat` (e numa subpasta, como `meetaone-v4/backend`) ficam num grupo só, `meetaone-v4`; `sky-trigger-nice` e `.claude/worktrees/docs-reprocesso-0812` ficam em `sky-trigger-nice`. Ao passar o mouse no grupo aparece `/home/mdiniz/Programas/meetaone-v4`.
  - **Chip:** ao lado do nome, `investigacao-recebidas`, `google-chat`, `docs-reprocesso-0812` ou `backend`; nada na raiz do projeto nem nas fixadas. Ao passar o mouse no chip aparece a pasta inteira. Conferir nos temas claro e escuro, numa linha selecionada e com o mouse em cima (o chip tem só borda), e que um nome longo não some (o chip encolhe primeiro).
  - **Grupos fechados:** um grupo de projeto que estava fechado continua fechado; os grupos de worktree antigos somem.
  - **Painel geral:** grupos por projeto, com o mesmo chip, no computador e no celular (devtools, 390 px); a caixa diz "Agrupar por projeto" e, desmarcada, a lista corrida fica sem chip.
  - Conferido só por leitura (2026-12-09): a função do hub, nas pastas reais, deu `meetaone-v4` para `meetaone-v4-investigacao-recebidas`, `meetaone-v4-backends` e `.claude/worktrees/google-chat`, e `sky-trigger-nice` para `docs-reprocesso-0812`. Submódulo e Windows só nos testes automáticos.
- 0.9.10 (rode `/reload-plugins` e mande uma mensagem numa sessão conectada; o hub troca sozinho):
  - **Nomes:** depois de um Retomar que vira cópia, a antiga e a cópia mostram o nome dado no Claude Code (`-n` ou `/rename`), e não o nome automático nem o da pasta. Uma conversa encerrada também.
  - **Conversa que continuou em outra:** na lista aparece "Continuou em outra conversa", no topo "continuou em outra conversa" e acima do campo "Esta conversa segue em “…”: escreva lá", sem "digite /cc de novo".
  - **Duas abas de tamanhos diferentes no modo terminal:** a aba maior não fica mais com linhas antigas repetidas abaixo do prompt. Coberto só pelo teste automático: não foi repetido ao vivo com duas abas na 0.9.10.
  - **Celular (devtools, 390 px):** o cabeçalho da conversa mostra o nome (sem o avatar), também com status longo ("continuou em outra conversa", "desconectada"), que aparece cortado (o texto inteiro fica acima do campo); o link do `/cc` no modo terminal aparece todo como `••••`, mesmo quebrado em três linhas.

- Rodada de testes do Claude em 2026-12-08 (hub isolado na porta 7791, Claude Code 2.1.340, Chrome sem tela a 390×844 para o celular). Achados corrigidos na 0.9.10 (acima). Observações que ficaram:
  - Sessões em segundo plano nascem do serviço do Claude Code e ignoram o `AI_CHAT_CENTER_HOME` do ambiente. Para isolar um teste, ponha `{"env":{"AI_CHAT_CENTER_HOME":…,"AI_CHAT_CENTER_PORT":…}}` no `.claude/settings.local.json` da pasta de teste.
  - Na 2.1.340, `claude stop` tira a sessão do `claude agents`, então o "Needs input" parado (0.8.4) não deu para reproduzir.
  - Na 2.1.340, um único ← com o prompt vazio já abre a visão de agentes; o hub bloqueia e reabre, como esperado.
  - Uma vez o terminal fechou sozinho ("detached") sem causa clara; não repetiu.
  - Uma vez, na 0.9.10 logo depois da troca do hub, o terminal no celular mostrou linhas cortadas à direita (desenhadas mais largas) e restos de linha abaixo do prompt, com outra aba ainda ligada ao mesmo terminal; ao reabrir ficou certo e não repetiu. Se voltar a aparecer, olhar junto com o caso das duas abas.
  - Ctrl+C logo depois de Tab (sugestão aceita) não limpou o campo; pode ser efeito da seleção.
  - Ficam para o autor: sessão isolada (+ → Sessão isolada; precisa de `git` fora do worktree do teste), Node 16 de verdade (o download foi bloqueado), Windows, macOS, WSL, celular de verdade, troca da `statusLine` (0.8.5) e sessão com `CLAUDE_CONFIG_DIR` diferente.

- 0.9.9 (rode `/reload-plugins` e mande uma mensagem numa sessão conectada; o hub troca sozinho):
  - ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340): `/clear` e Retomar abrem a cópia com a nota "Continua"; a antiga mostra "Continuou em outra conversa" com Abrir; o log tem "started a copy as" e "continued in". A antiga perdia o nome e a cópia ganhava um nome automático, e a antiga ainda dizia "digite /cc de novo": corrigido na 0.9.10.
  - **Retomar depois de um `/clear`:** numa sessão em segundo plano conectada, rode `/clear` e clique em Retomar na conversa antiga. O app abre a cópia, com o mesmo nome, fundo e fixado (o fixado passa para a cópia), e mostra nela "Continua …", com um botão para a antiga. A antiga mostra "Continuou em outra conversa", com Abrir, e sem o erro de 60 s. No `hub.log` aparecem "started a copy as" e "continued in". Conferir a nota da cópia nos temas claro e escuro e numa conversa com fundo.
  - **Conversa aberta num terminal sem `/cc`:** clique em Retomar. Ou aparece a recusa "ainda aberta num terminal" (409), ou acontece o mesmo que no teste acima. Anotar qual dos dois.
  - ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340): com a cópia removida do app e ainda rodando, Retomar dá 409 `copy-running` com a mensagem, e nenhuma cópia nova. "Conectar" no Painel geral reconecta a cópia.
  - **Segundo clique:** um clique duplo rápido dá "already resuming". Depois que a cópia conecta, a antiga não oferece mais Retomar. Remova a cópia do app com ela ainda rodando e clique em Retomar na antiga: aparece a mensagem que aponta para as sessões não conectadas do Painel geral, e o `claude agents` não mostra cópia nova.
  - **Limites:** só os Retomar feitos pelo app são ligados. Ficam sem ligação as cópias feitas com `claude --resume` no terminal, as anteriores a esta versão e a de um Retomar em que o hub parou no meio.
  - **Logs:** um erro de nova sessão, Retomar ou abrir terminal não mostra o token, a chave nem o segredo no `~/.ai-chat-center/logs/`. Endereços locais e hashes continuam inteiros.

- ✅ 2026-12-07 **Fundos de cena 0.9.3 a 0.9.6 (Clima, Cidade, Mesa):** testados pelo autor ("pode deixar tudo ok desses temas"); ajustes finos podem aparecer com o uso, conforme o contexto e o uso de 5 horas enchem de verdade.

- Celular: nada testado ainda (2026-12-07). Hoje o app só abre no próprio computador (o hub escuta só em `127.0.0.1`); o Remote Control do Claude Code dá acesso às sessões, não ao app. Até a ideia 21 (ou 22), os itens "celular" abaixo dá para conferir pelo modo dispositivo do devtools do Chrome (Ctrl+Shift+M), que testa o desenho em tela estreita, não o toque de verdade.

- 0.9.2 (visual do quadro de design; rode `/reload-plugins` e mande uma mensagem numa sessão conectada):
  - ✅ 2026-12-07 **Faixa do terminal:** numa sessão em segundo plano, peça ao Claude algo que ele tenha de pedir no terminal ("rode isto no seu terminal"): aparece a faixa com `claude attach <id>`, "Abrir no modo terminal" e "Abrir no terminal"; o ícone ao lado do campo sumiu. Depois de responder, a faixa some. Conferir falsos acertos em respostas comuns.
  - ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340) **Modo terminal ligado por padrão:** numa instalação nova (`AI_CHAT_CENTER_HOME` vazio) a chave Chat/Terminal aparece sem `terminal on`. Atenção: quem já tinha o `config.json` gravado por uma versão antiga tem `terminalMode: false` salvo (o app grava a configuração inteira ao trocar o idioma ou o tamanho da janela) e continua desligado até `/ai-chat-center:cc terminal on`.
  - ✅ 2026-12-07 **Configurações novas:** temas claro e escuro, Dracula, Terminal, Solarized e Nord; Tab, Enter e Espaço nos interruptores; Esc volta da tela de Tema e depois fecha. ✅ 2026-12-08 celular: a tela de Tema cabe a 390 px.
  - ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340) **Sessão de janela:** com `terminal on`, clique em "Terminal" numa sessão aberta numa janela: aparece o aviso para fechar a janela (ou `/exit`) e usar o Retomar; "Ficar no chat" desfaz. Feche a janela, clique em Retomar: a conversa volta em segundo plano já no modo terminal.
  - ✅ 2026-12-07 **Volta ao chat:** saindo do modo terminal, a conversa fica no fim, nas mensagens mais recentes.
- ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340): terminal, tela da sessão e exportação (Markdown e PDF) certos; a linha da chave nunca aparece, nem com ctrl+o. No celular, o link quebrado em três linhas deixava os primeiros caracteres do token à mostra: corrigido na 0.9.10.
- 0.9.1 (só o token do app escondido): no modo terminal, peça ao Claude um comando com `localhost:<porta>/caminho` e outro com `?token=abc123` de outro sistema: aparecem inteiros. Rode `/cc` nessa sessão: o link mostra o endereço e o token como `••••`, também com a janela estreita a ponto de quebrar o link. Com o terminal aberto, rode `/cc` em outra sessão: a linha da chave aparece mascarada. Na tela da sessão (painel) e na exportação (Markdown e PDF), o mesmo: link com `#token=••••`, `curl` inteiro, hashes do git visíveis.
- 0.9.0 (rode `/reload-plugins` e mande uma mensagem numa sessão conectada; a partir desta versão o hub troca sozinho):
  - ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340): todas as rotas respondem 200, sem erro novo no log.
  - **Hub dividido em módulos:** uso normal de tudo (conversas, comandos, terminal, painel); qualquer erro novo de rota é regressão da divisão. Os logs de falha de nova sessão, comando, abrir terminal, retomar e tela não passam pelo `redactAppSecrets` (como antes): conferir se vale padronizar. ✅ 0.9.9. Decisão do autor (2026-12-08): os logs são importantes. Padronizar a limpeza de segredos em todos eles, com cuidado para não encher o disco: manter o limite de 5 MB com rotação da 0.6.16, sem logs novos a cada ciclo.
  - ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340): com o plugin instalado (0.9.9) e o do worktree (0.9.10) na mesma sessão, o `/cc` trocou o hub uma vez só para 0.9.10, e prompts depois não trocaram de volta; o app mostrou "Atualizado para 0.9.10". Falta: a janela fechar e reabrir com `window on`.
  - **Troca do hub:** com o app aberto e `window on`, depois de juntar uma versão nova na `main`, um prompt numa sessão conectada troca o hub e a janela fecha e reabre. Com uma aba comum e `window off`, a aba mostra "atualizado". Duas cópias do plugin (antiga e nova) abertas: uma única troca. Uma mensagem mandada pelo app também conta como prompt e pode disparar a troca enquanto você usa. Log em `~/.ai-chat-center/logs/hook.log`.
  - ✅ 2026-12-07 (as trocas funcionam) **Temas:** Dracula, Terminal, Solarized claro e Nord; com o sistema no escuro e Solarized claro escolhido, a página fica clara; a lista do tema e as barras de rolagem em cada tema; o painel do modo terminal continua escuro.
  - ✅ 2026-12-07 **Botão "Abrir no terminal":** clique de verdade numa sessão em segundo plano; o destaque em respostas reais do Claude nos dois idiomas, e falsos acertos.
  - ✅ 2026-12-07 **Arquivos (⋮ → Arquivos):** temas claro e escuro e conversa com fundo; pasta grande (corta em 500); sessão na pasta pessoal; sessão desconectada; sessão num worktree (o cabeçalho pode mostrar uma pasta diferente da listada se a sessão mudou de pasta depois do `/cc`). Pastas com ponto (`.github`, `.claude`) não aparecem. ✅ 2026-12-08 celular: o painel cobre a tela com Voltar e ✕ (visto com a pasta já apagada, "Folder not found").
  - **Sessão isolada (+ → Sessão isolada):** `claude --bg --worktree=<nome>` funciona, a sessão conecta e aparece no app; o que o `claude rm` faz com um worktree com mudanças não commitadas.
  - ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340): sem Node no PATH, o Claude Code mostra "Executable not found in $PATH: node" e o `/cc` responde com os três passos. Falta: Node 16 de verdade.
  - **Node:** com um Node 16 de verdade, o `/cc` mostra a mensagem "velho demais"; sem Node no PATH, o que o Claude Code mostra e a resposta do `/cc`.
  - ✅ 2026-12-07 **Partida do hub:** reinicie o hub com conversas conectadas longas: a lista mostra a última mensagem e o modelo certos, abrir mostra o histórico inteiro, mensagens mandadas nesse momento aparecem uma vez, a busca acha mensagens antigas, e a hora da última compactação aparece depois de abrir.
  - ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340) **Formato novo da transcrição:** o aviso nos temas claro e escuro. Roteiro novo a cada versão do Claude Code: `docs/testing/claude-code-update.md`.
  - ✅ 2026-12-07 **Modo terminal:** duas abas de tamanhos diferentes; Terminal → Chat → Terminal rápido; fechar ou recarregar uma aba e sair pela outra; colar muito texto num `claude attach` de verdade; abrir o terminal enquanto um `/` do app está sendo digitado. Falta: sessão com `CLAUDE_CONFIG_DIR` diferente; depois de reabrir pela visão de agentes, modos do mouse ou linhas antigas na segunda aba.
  - **Windows:** `usage on` com uma linha de status em `~/.claude/statusline.sh`, com Git Bash e com PowerShell; o app esconde a tela, os comandos e o "Conectar"; pasta usada como `c:\…` e `C:\…` aparece uma vez; "+" numa pasta de rede dá a mensagem; arquivo em `~/AppData` citado numa resposta não abre.
  - **macOS:** primeiro, o que `ps -o comm=` mostra para o `claude` nativo (link para um arquivo com versão), do que a detecção depende; `claude` numa pasta com espaço; Safari 15 ou 16.0–16.3 mostra a mensagem; `~/Library` recusado, mas um projeto no iCloud Drive ou no CloudStorage abre.
  - ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340): sem `DISPLAY` e com `SSH_CONNECTION`, o `/cc` mostra o aviso de sem tela.
  - **Linux/WSL:** `/cc` por SSH mostra o aviso de sem tela; WSL sem WSLg continua abrindo o navegador do Windows, sem aviso; o lock num pendrive exFAT e numa pasta SMB (`AI_CHAT_CENTER_HOME` lá).
- 0.8.6 (modo terminal, `/exit`; testado pelo autor em 2026-12-07: funciona como descrito, mas não é o que ele esperava. Ele esperava que o `/exit` fechasse a sessão e abrisse uma nova, e o app só troca do terminal para o chat. A definir com o autor): numa sessão em segundo plano no modo terminal, digite `/exit` e Enter: o app volta para o chat sozinho, sem aviso, e a sessão continua na lista (não para). Repita com `/quit`. Confira que ← com o campo vazio e Ctrl+C duas vezes continuam só reabrindo a sessão (aviso da visão de agentes), sem sair. Limite: escolher `/exit` no menu do `/` depois de digitar só `/ex` não é reconhecido; aí o hub reabre como antes.
- 0.8.5 (uso de 5 horas): com `usage on`, troque a `statusLine` do `~/.claude/settings.json` por outro comando (guarde a atual). Em poucos segundos o rodapé da lista diz "Sem atualização" e o balão explica que a status line não passa mais pelo AI Chat Center e manda digitar `/ai-chat-center:cc usage on`. Rode o comando: o aviso some e o uso volta a atualizar na próxima atualização da status line. Confira os dois temas e a lista recolhida (só o percentual, com o aviso no `title`).
- ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340): o cartão aparece, "Ver novidades" lista as versões certas, o link no ⚙ mostra o histórico inteiro, tema claro legível; no celular o painel cobre a tela com Voltar e ✕.
- ✅ 2026-12-13 (autor) 0.8.4 ("O que há de novo"): a primeira versão com o recurso não mostra o cartão, porque ainda não há versão guardada. Para ver, no devtools do app grave `acc.lastSeenVersion` com uma versão antiga (ex.: `0.8.2`) e recarregue: o cartão "Atualizado para 0.8.4 · Ver novidades" aparece no rodapé da lista. "Ver novidades" abre as entradas desde a guardada (exclusive) no painel lateral, da mais nova para a mais antiga; abrir ou fechar no ✕ some com o cartão. Confira também: o link "Novidades" ao lado da versão no ⚙ (histórico completo); temas claro e escuro; lista recolhida (o cartão some); celular (o painel cobre a tela, Voltar e ✕ fecham); numa troca de versão do hub com o app aberto, o cartão aparece sem recarregar. Limites conhecidos: a versão vista é guardada por porta, então se o hub novo subir em outra porta que não a 7777 conta como instalação nova e não mostra o cartão; Esc não fecha esse painel; fechar o cartão numa aba não o esconde nas outras até recarregar.
- ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340): acima de 64 KB aparece o aviso; 59 KB chega inteiro; teclas rápidas em ordem; duas abas sem 429; `/compact` e troca de modelo com o terminal aberto mostram a mensagem. As linhas antigas na aba maior foram corrigidas na 0.9.10.
- ✅ 2026-12-13 (autor) 0.8.4 (modo terminal): digite rápido, segure uma tecla e role a roda do mouse depressa: as teclas chegam na ordem e o aviso "rápido demais" não aparece com uma aba só. Cole um texto com mais de 64 KB: aparece o aviso e nada é digitado; um pouco abaixo de 64 KB chega inteiro. Duas abas na mesma sessão digitando ao mesmo tempo: o aviso de 429 pode aparecer, e as teclas ainda chegam. Com o terminal aberto numa aba, mande `/compact`, troque o modelo e use "Conectar" no painel geral em outra aba: cada um mostra a mensagem nova do modo terminal. Veja os avisos no painel escuro do terminal nos dois temas.
- ✅ 2026-12-13 (autor) 0.8.4 (painel geral, sessão parada em "Needs input"): numa sessão em segundo plano parada esperando resposta e sem processo (como a `ai-chat-center-connect`), abra o painel geral e clique em "Retomar" na linha (no celular: toque na linha e use o botão da nota). Em até uns 10 segundos a nota troca para "Conectar"; conecte e responda pelo app. Confira que a conversa é a mesma (nada reenviado) e que a linha continua em "Esperando você" até você responder. O `respawn` foi testado no terminal com uma sessão criada para isso; o caminho todo pelo app, até o "Conectar" entregar o `/cc`, ainda não. No Windows o "Retomar" deve funcionar, mas o "Conectar" ainda responde que não está disponível.
- ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340): grupos no tema escuro e no celular (390 px).
- ✅ 2026-12-13 (autor) 0.8.4 (painel geral, grupos): com "Agrupar por pasta", cada pasta é um cartão separado, com o cabeçalho num fundo leve. Confira nos temas claro e escuro, com grupos abertos e fechados, e no celular.
- ✅ 2026-12-07 0.8.3 (lista do `/`): numa sessão em segundo plano, digite `/` no campo. ↓ até o último comando: a lista rola junto e o item escolhido fica sempre visível e destacado; ↑ de volta ao primeiro: a lista volta ao topo. Com o item escolhido lá embaixo, digite para filtrar (ex.: `/re`): o item destacado continua visível. Apague o `/` e digite de novo: a lista reabre no primeiro comando.
- ✅ 2026-12-08 (Claude, hub isolado, Claude Code 2.1.340): permissão aprovada pelo app, Tab aceita a sugestão, Esc interrompe, a roda do mouse rola, a visão de agentes é bloqueada e nenhum `claude attach` sobra.
- 0.8.0 (modo terminal; rode `/cc` depois do `/reload-plugins` e ligue com `/ai-chat-center:cc terminal on`): roteiro completo em `docs/testing/terminal-mode.md`. Principais: entrar e sair pelo ícone; aprovar uma permissão pelo app; Esc e Tab; comandos com `/` (e o que `/exit`, `/clear` e `/resume` fazem); rolar; temas claro e escuro e conversa com fundo; redimensionar com um terminal de verdade aberto na mesma sessão; visão de agentes bloqueada; o link do `/cc` mascarado; nada de `claude attach` sobrando.

- Windows: conferir se uma mensagem nova da fila aparece no app em poucos segundos. Se demorar até ~10 s, é o `stat` da pasta que não muda no Windows (ver "CI vermelho no Windows" em "A fazer").

- 0.5.0 a 0.7.0: ✅ validadas pelo uso (autor, 2026-12-07). Fora do Linux segue sem teste: 0.6.1 app sem Chrome (macOS só com Safari, "Adicionar ao Dock" e o `#pair=`; Windows sem Chrome nem Edge pelo `rundll32`); comandos `/…` das sessões em segundo plano no macOS (no Windows ficam para depois).
- Atalho no macOS: ainda não testado; o autor está procurando alguém com Mac (`docs/testing/launcher-windows-macos.md`).
- ✅ 2026-12-13 (autor) Fundo por conversa: cores e véu ok nos dois temas.

## Limites conhecidos (mexer só se atrapalharem)

- Se o navegador fecha sem avisar o hub (crash), o `/cc` não abre janela por até 150 s.
- Uma aba comum (ou do VS Code) com o app conta como janela aberta.
- O Chrome pode não trazer a janela para a frente (`window.focus()`).
- O atalho do Linux supõe Chrome com o perfil "Default" (`StartupWMClass`).
- Marca de pergunta (0.6.2): se o diálogo de pergunta for fechado com Esc, a marca "pergunta esperando" só sai no próximo prompt ou Stop; só aparece no app se o `claude agents` falhar. Correção possível: limpar num PostToolUse do AskUserQuestion.
- "Abrir no terminal" diz que abriu assim que o terminal é iniciado; se faltar `DISPLAY`/`WAYLAND_DISPLAY` no hub ou o terminal sair com erro, nada aparece. No macOS, um `.command` que o Terminal nunca rodou deixa a pasta temporária.
- A busca entre conversas não traz os recaps (só a busca dentro da conversa).
- Ciclo do hub: sem intervalo maior quando nada trabalha, porque atrasaria o primeiro sinal de um prompt do terminal ou de um `/cc`; o `claude agents` segue a cada 5 s/30 s (0,14 s e 160 MB por chamada, fora do hub). Aceito pelo autor em 2026-12-04.

## Feito

- 0.10.2: Arquivos diziam "Pasta não encontrada" numa sessão que passou por um worktree (visto em 2026-12-13, 0.10.1). Causa: o topo do painel mostrava a pasta atual da sessão (do `claude agents`), mas as rotas de arquivos usavam só o `cwd` da inscrição, gravado pelo `/cc`; a sessão tinha reconectado dentro de um worktree depois apagado. Correção (versão simples aprovada pelo autor): `file`, `files/list` e `files/exists` usam a pasta que o `claude agents` lista para essa mesma sessão (id exato, pasta absoluta), e a da inscrição quando ela não aparece ou a consulta falha; uma pasta só por vez, mais os anexos; a resposta do `claude agents` fica guardada 5 s nessas rotas. A inscrição não muda (o Retomar usa o `cwd` dela). Pasta da sessão que não existe mais: 404 `folder-gone` com a pasta, e o app diz "A sessão estava em <pasta>, que não existe mais"; sessão desconhecida ou removida: 404 `no-session`, "Esta sessão não existe mais"; arquivo ou pasta ausente dentro de uma pasta que existe continua "não encontrado". As regras de arquivos privados, pastas com ponto da pasta pessoal, nomes de segredos, `node_modules`, links para fora e `~/Library` não mudaram.
- 0.10.0 (ideia 15): Agendamentos. Decisões do autor (2026-12-12): botão "Agendamentos" ao lado do painel geral, uma caixinha por agendamento que abre o agendamento no lugar da conversa; o hub fica vivo só perto do horário e o agendador do sistema o acorda (Linux timer do systemd do usuário ou cron, macOS launchd, Windows Agendador de Tarefas marcado "Experimental"); dois modos (`manual` "Pergunta tudo" e `auto` "Automático", o padrão); execução perdida perguntada (aviso e diálogo ao abrir) e registrada nos dois casos, várias do mesmo agendamento viram uma pergunta; execuções só em Agendamentos; histórico de 32 (até 200) com `claude rm` das antigas. Como funciona: `~/.ai-chat-center/schedules/schedules.json` (0600) com cada agendamento assinado (HMAC com o segredo da instalação; um sem assinatura válida nunca roda nem vai para o sistema) e `runs/<id>.json` com o histórico e o último horário tratado; o hub confere a cada 30 s e grava o disparo sob `schedules.lock` antes do `claude --bg`, então troca de hub ou dois hubs não repetem; horário local com fuso IANA, recalculado a cada vez (horário de verão). A execução é `claude --bg -n <nome> [--model] [--effort] --permission-mode auto|manual "/ai-chat-center:cc"`; quando o `/cc` conecta, a tarefa vai pela caixa de entrada assinada (uma só vez, sob o lock); o hub acompanha (esperando, concluída com a primeira linha da resposta, sessão encerrada, falha com código fixo, tempo máximo com `claude stop`) e não sai por ociosidade enquanto há execução ou horário em menos de 15 min. O registro no sistema roda `~/.ai-chat-center/bin/wake.sh` (reescrito por cada hub, com a pasta de estado, a porta e o PATH), que roda `dist/wake.mjs` (só `ensureHub`). Ao salvar: pasta real dentro da pasta pessoal, nunca a própria pasta pessoal; dica de confiança lida do `hasTrustDialogAccepted` do `.claude.json` (não bloqueia). "Configurar com o Claude": `claude -p --tools "" --strict-mcp-config --disable-slash-commands --no-session-persistence --output-format json --model sonnet`, numa pasta vazia, conversa no stdin; o hub só aceita os campos que passam nas regras do formulário. Spec `docs/superpowers/specs/2026-12-12-scheduled-tasks-design.md`.
- 0.9.17 (ideia 29, parte 4): aviso de versão nova ("Avisar quando há versão nova", visto em 2026-12-10, 0.9.14). Decisões do autor (2026-12-11): instalação pelo GitHub lê o `plugin.json` cru do GitHub por HTTPS (um GET pequeno, sem git e sem credenciais; só repositório público); instalação por pasta faz `git fetch` de verdade só do branch que a pasta segue; uma verificação a cada 24 h (e ao subir o hub, se a última tiver mais de 24 h), com o resultado em `~/.ai-chat-center/update-check.json`, uma por vez e intervalo maior depois de 3 falhas seguidas; aviso num cartão no rodapé da lista (o × esconde até a próxima versão, guardado no navegador) e numa linha no ⚙; desligar com `/ai-chat-center:cc updates off` ou `AI_CHAT_CENTER_NO_UPDATE_CHECK=1` (chave nas configurações do app fica para quando a tela for refeita). Como funciona: o hub descobre de onde roda pela própria pasta (`<raiz>/dist/hub.mjs`): dentro de `plugins/cache` é GitHub; senão, uma pasta apontada por um marketplace `directory`/`file` do `~/.claude`; sem isso (cópia rodada à mão), nada é verificado. Atualizar (`POST /api/plugin-update`, e o botão por sessão da 0.9.12 numa instalação por pasta): GitHub roda `claude plugin marketplace update` e `claude plugin update`; pasta faz o fast-forward para o commit lido depois do `fetch`, só num branch que segue o remoto, sem operação em andamento, sem alteração rastreada, sem commit local e com versão maior, e depois o hub troca sozinho. O git roda sem perguntar nada (sem terminal, sem askpass, ssh em modo batch, sem hooks, tempo limite que mata o grupo de processos). O app recebe só códigos fixos com texto próprio (sem branch, sem rastreio, operação em andamento, alterações, divergido, sem rede, git ausente, não é repositório, tempo esgotado, versão ilegível, comando do git falhou, git recusou, merge interrompido no tempo limite, que não diz "nada foi alterado"); a primeira linha de erro do git vai só para o `hub.log`, com a pasta pessoal como `~` e sem usuário ou senha de URL. Conferido no build: o `hub.mjs` rodado de `plugin/dist` acha `plugin/` como instalação por pasta (teste no `npm run test:build`). Limites: Windows não testado; proxy só para o git; o botão por sessão de outra pasta de configuração avança a pasta do hub. Spec `docs/superpowers/specs/2026-12-10-new-version-notice-design.md`.
- 0.9.16: "Resume in the background" não fazia nada numa sessão com cache frio (visto em 2026-12-11, 0.9.15). Causa, reproduzida num hub isolado com Chrome headless: o botão Retomar (e o item do menu ⋮) fica fora da caixa de confirmação; o segundo clique de um duplo clique, ou um clique repetido, caía no fundo escuro, que cancelava a pergunta no mesmo instante (abria e fechava em ~10 ms, sem pedido ao hub). As atualizações da lista de sessões não fechavam a caixa (testado com outra sessão gerando eventos a cada 0,4 s), e o fundo de cena não influía (falhava igual com fundo de cor). A ligação com a outra sessão trabalhando fica como hipótese: o app mais lento leva a um segundo clique. Correção: a caixa de cache frio não fecha mais pelo fundo (só pelos botões e Esc) e ignora um Enter repetido logo ao abrir; as outras caixas que fecham pelo fundo ignoram um clique no primeiro 0,8 s; no menu ⋮, o segundo clique de um duplo clique não confirma Remover, Parar, Desconectar nem Remover do Claude Code.
- 0.9.15 (ideias 36, 37 e 38): cenas que seguem a sessão. Decisões do autor (2026-12-10): as pessoas seguem os agentes (1 + subagentes trabalhando, até 12); cada fator move a sua parte da cena (contexto → estágios, agentes → trabalhadores, uso de 5 h → recurso: café no Escritório, óleo na Mina); entram cache frio e fila; turno longo só no Escritório e na Mina; última ação e uso de 7 dias ficam para depois; configuração guardada no navegador (`acc.sceneSettings`). Escritório e Mina refeitos a partir da maquete original em canvas (`sceneCanvas.ts`, `crew.ts`), com mais detalhe. Limites de uso padrão 25, 50, 85, 100. Spec `docs/superpowers/specs/2026-12-10-scene-signals-design.md`.
- 0.9.14 (ideia 26): aviso de cache frio. Decisões do autor (2026-12-09): no "Retomar" de uma conversa encerrada, confirmação ("Retomar mesmo assim" ou "Cancelar", com o uso de 5 h atual); no "Responder" de uma sessão viva parada, uma linha acima da caixa, sem bloquear; aviso só com cache frio e mais de 100 mil tokens; só tokens e frio/quente, sem US$ nem % do limite; o Retomar continua mandando o `/cc` (que chama o modelo e já paga a recarga); sem selo na lista. Fontes: o `prompt_cache` que a linha de status recebe (Claude Code ≥ 2.1.251; gravado em `meta/<sid>.json` com `usage on`; um `warm` cujo `expiresAt` passou conta como frio) e, sem ele, a transcrição (hora da última resposta, contexto e TTL tirado do `ephemeral_1h/5m` da última escrita de cache; padrão 1 h). Cálculo em `src/shared/promptCache.ts`; o hub põe `coldCache` só em sessões paradas ou encerradas. Achados da investigação: o `SessionStart` de retomada traz `seconds_since_last_response`, `context_tokens`, `prompt_cache_likely_expired` e `estimated_cache_write_usd`, mas só depois do clique; o % do limite que o Claude Code mostra usa tarifas por plano que o plugin não lê; nas transcrições do autor, o contexto típico fica em ~88 mil tokens (p90 ~281 mil) e 86 recargas frias vieram de um `/cc`.
- 0.9.13 (ideia 32): "Modelo de início" no diálogo do "+": Nenhum, as skills e os agentes do usuário (`~/.claude` ou o `CLAUDE_CONFIG_DIR` da pasta) e os do `.claude` da pasta. Agente: `claude --bg --agent <nome> … "/ai-chat-center:cc"`. Skill: o hub espera a sessão nova registrar e ficar livre em duas consultas seguidas (o turno do `/cc` acabou) e digita `/<nome>` uma vez pelo `claude attach`, com limite de 3 minutos; no Windows não há skills (a lista e o hub recusam). O app recebe só nome e descrição (até 200 caracteres); o hub lê só o começo de cada arquivo, valida o nome (letras, dígitos, `-`, `_`, `:`) e só aceita um modelo que esteja na lista daquela pasta. Descartados: `--append-system-prompt` (depende do modelo obedecer e fica no prompt da sessão inteira, voltaria depois de um `/clear`) e argumentos novos no `/cc`. A última escolha fica no navegador. Spec `docs/superpowers/specs/2026-12-09-start-template-design.md`.
- 0.9.12 (ideia 29, partes 1 a 3):
  - `/cc` lembra de ligar a atualização automática quando o plugin veio do GitHub com ela desligada (lê `known_marketplaces.json` e o `extraKnownMarketplaces` das configurações, só leitura).
  - Botão Atualizar ao lado da versão antiga: `POST /api/sessions/<id>/plugin-update` roda `claude plugin marketplace update` e `claude plugin update` com `--json` e argumentos fixos, um de cada vez. Instalação por pasta não roda nada. Depois digita `/reload-plugins` nas sessões em segundo plano paradas e lista as outras.
  - READMEs: ligar a atualização automática na instalação, atualização sem `/cc` e uma linha na privacidade.
  - Achados da investigação (Claude Code 2.1.340): `marketplace update` sozinho não atualiza o plugin instalado; `plugin update` sozinho não atualiza o marketplace; plugin atualizado não entra sozinho nas sessões abertas (concluído pelos textos do Claude Code, não testado ao vivo).
  - Ajuste possível, não feito: depois de atualizar, gravar `~/.ai-chat-center/plugin.json`, para os hooks de todas as sessões abertas usarem a versão nova já na próxima mensagem.
- 0.9.11: "Agrupar por projeto" agrupa pelo projeto git (pedido e decisões do autor em 2026-12-09: troca direta, sem manter o agrupamento por pasta; uma subpasta que não é worktree, como `meetaone-v4/backend`, entra no grupo do projeto). O hub sobe as pastas até o primeiro `.git`, só lendo arquivos e com cache de 60 s por pasta. Pasta `.git`: o projeto é a pasta que a contém. Arquivo `gitdir: <repo>/.git/worktrees/<nome>` (absoluto ou relativo): o projeto é `<repo>`, para worktree dentro do projeto e em pasta irmã. Outro `gitdir` (submódulo, `.git/modules/...`) fica como projeto próprio. Sem `.git`, fica a pasta. Vai no `SessionView` e nas sessões não conectadas como `projectRoot` e `worktreeRoot`. A lista e o painel geral agrupam por ele, com o nome do repositório principal (caminho ao passar o mouse) e um chip com o worktree ou a subpasta (`google-chat`, `investigacao-recebidas`, `backend`); no painel geral o chip aparece também no celular e só com "Agrupar por projeto" ligado (o texto da caixa era "Agrupar por pasta"). Grupos fechados: a chave de um projeto é a pasta da raiz, a mesma de antes, então um grupo de projeto fechado continua fechado; as chaves dos antigos grupos de worktree ficam sem uso (sem migração). A busca de pastas do "+" ficou como estava. Limites: um worktree em pasta irmã já apagado (conversa encerrada) não tem mais `.git` e volta a ser um grupo próprio; um apagado dentro do projeto (`.claude/worktrees/x`) cai no projeto, com o chip `x`. Worktrees de um repositório bare ficam cada um no seu grupo. Spec `docs/superpowers/specs/2026-12-09-group-by-git-project-design.md`.
- 0.9.10 (achados da rodada de testes de 2026-12-08): a cópia e a conversa encerrada usam o nome dado no Claude Code (`custom-title` da transcrição). A conversa que continuou em outra diz isso na lista, no topo e acima do campo, em vez de "digite /cc de novo". O terminal limpa a tela depois de mudar de tamanho, então uma aba maior não fica com linhas antigas. No celular, o cabeçalho esconde o avatar e mostra o nome, e um status longo aparece cortado. O link do `/cc` quebrado em três linhas num terminal estreito fica todo mascarado, no modo terminal, na tela da sessão e na exportação.
- 0.9.9: Retomar que vira cópia (decisões (a) e (b) do autor, 2026-12-08). O hub lê na saída do `claude --bg --resume` o aviso "started a copy as <id>" (cinco variantes da 2.1.339) e grava `continuedAs` no registro antigo. Quando a cópia se registra, leva o nome, o fundo e o fixado (o fixado muda de conversa), e o app abre a cópia. A antiga mostra "Continuou em outra conversa", e a cópia mostra "Continua …". Um novo Retomar com uma cópia viva é recusado (409 `copy-running`). Os logs de falha do hub, dos hooks e do waiter passam pela limpeza de segredos num ponto só (o embrulho do log do hub e o `createLogWriter`), com o limite de 5 MB mantido.
- 0.9.3 a 0.9.6 (fundos de cena, maquetes aprovadas pelo autor em 2026-12-07 no quadro de design; testados pelo autor em 2026-12-07, ajustes finos podem vir com o uso):
  - 0.9.3: fundo **Clima** (⋮ → Fundo → Cenas): céu limpo abaixo de 45%, nublado, garoa, chuva forte e tempestade com relâmpagos a partir de 90%; dia ou noite pelo relógio.
  - 0.9.4: fundo **Cidade**: vilarejo, bairro, centro, metrópole e invasão alienígena (disco voador, ET, monstro, telão). O percentual de contexto do app passou a contar até o ponto de compactação, como a status line do Claude Code (400k num modelo de 1M; exato com `/cc usage on`).
  - 0.9.5: na Cidade, disco voador, ET, monstro e telão foram para a direita, fora das respostas largas do Claude.
  - 0.9.6: fundo **Mesa**: bagunça que cresce com o contexto, janela com o céu do Clima e um cofrinho que esvazia com o uso de 5 horas (chora com menos de 15%, quebra no limite com "volta às HH:MM"; só com `/cc usage on`).
- 0.9.2 (visual combinado no quadro de design em 2026-12-05):
  - Faixa "O Claude pediu algo no terminal" (a mesma da aprovação, com `claude attach <id>`, "Abrir no modo terminal" e "Abrir no terminal") quando a última resposta pede o terminal; o ícone ao lado do campo saiu. O "Abrir no terminal" do menu ⋮ continua.
  - Modo terminal ligado por padrão; `/ai-chat-center:cc terminal off` desliga. Decidido na implementação: um `false` gravado continua valendo (mais seguro), o que inclui configurações antigas gravadas com o padrão desligado. READMEs atualizados.
  - Configurações na proposta B: lista com ícone colorido e interruptor (`role="switch"`), Tema e Idioma abrem uma segunda tela no mesmo painel, Tema em grade de miniaturas como na proposta A, Esc volta e depois fecha.
  - Sessão de janela: a metade "Terminal" da chave deixou de ficar desativada; mostra um aviso para fechar a janela (ou `/exit`) e depois usar o Retomar, que reabre em segundo plano já no modo terminal (a escolha fica guardada). O botão em si é o Retomar que já existia, não um "Abrir em segundo plano" separado.
  - Ao sair do modo terminal, a conversa desce até as mensagens mais recentes.
- 0.9.1: o app esconde só o token do app (no formato dele, 64 hexadecimais), as chaves de conexão e o segredo da instalação. Endereços locais, inclusive o do hub, hashes, ids e comandos aparecem inteiros no modo terminal, na tela da sessão e na exportação (antes qualquer endereço de loopback virava `••••` ou "[app link removed]", e qualquer sequência hexadecimal longa sumia). Combinado com o autor em 2026-12-05: "o mascarar era só o token do app". Limite: a exportação não conhece a chave nem o segredo, então só os esconde nos formatos em que aparecem (linha da chave, marcador da mensagem do app).
- 0.9.0 (rodada combinada com o autor em 2026-12-04, seis frentes em paralelo):
  - Quatro temas (Dracula, Terminal, Solarized claro, Nord), com contraste conferido por teste.
  - Botão "Abrir no terminal" ao lado do campo nas sessões em segundo plano, destacado quando a última resposta do Claude pede algo no terminal (detecção pelo texto, em português e inglês).
  - Explorador de arquivos no painel lateral (⋮ → Arquivos; `GET /api/sessions/:sid/files/list`), com as regras de arquivos privados que já existiam, sem pastas com ponto, `node_modules` e `.git`, até 500 itens por pasta.
  - Hub trocado sozinho no primeiro prompt de uma sessão conectada com uma versão mais nova do plugin (só para mais nova, um auxiliar separado, sem laço entre duas cópias); a janela do app fecha e reabre com `window on`.
  - `/cc` explica um Node velho demais e como corrigir.
  - Sessão nova isolada num worktree git (`claude --bg --worktree=<nome>`), só em pastas git.
  - Modo terminal: terminal compartilhado por arrendamento (fecha quando sai o último), tamanho da segunda aba ao entrar, limite de 3 reaberturas em 60 s com limpeza dos modos, 409 `command-typing`, limite de 256 KB de teclas pendentes, `CLAUDE_CONFIG_DIR` da sessão no `claude attach`.
  - Partida do hub lendo só o fim das transcrições conectadas; o resto quando a conversa é aberta (medido nas 69 transcrições grandes do autor: 150 MB lidos em vez de 541 MB, todas exatas).
  - Aviso no app quando a transcrição está num formato que o app não reconhece.
  - Amostras anonimizadas do Claude Code em `test/fixtures/claude-code/` com testes, e roteiro em `docs/testing/claude-code-update.md`.
  - Teste de versão compara o `plugin/dist` com o commit da versão mais nova do CHANGELOG (antes comparava com a tag v0.4.2 e não tinha efeito).
  - `server.ts` e `provider.ts` divididos em módulos menores (rotas em `src/hub/routes/`), sem mudar comportamento.
  - Plataformas: Windows (`usage on` pelo Git Bash ou PowerShell, pasta de rede recusada, tela, comandos e "Conectar" escondidos, `c:\x`/`C:\x` uma vez, `AppData` privado), macOS (`claude` em caminho com espaço, aviso para Safari antigo, `Library` privado), Linux (`/cc` sem tela avisa, menos no WSL; lock sem hard link).
- 0.8.6: `/exit` e `/quit` no modo terminal voltam para o chat. Visto pelo autor em 2026-12-04 (0.8.5): digitou `/exit` duas vezes e nada aconteceu. Causa, pelo log do hub (dois "agents view blocked, reopening" às 14:58 e 14:59): no `claude attach`, o `/exit` sai da sessão para a visão de agentes, que o hub bloqueia e reabre. Agora, no Enter, o hub lê a linha do cursor no espelho da tela (mais as teclas do mesmo lote); se for `/exit` ou `/quit` e a visão de agentes vier em até 5 s, fecha com o motivo `left` e o app volta ao chat. A mensagem de fechamento não cita mais o `/exit`.
- 0.8.5: o uso de 5 horas avisa "Sem atualização" quando a `statusLine` do `settings.json` deixou de rodar o embrulho do plugin, em vez de mostrar "0% / Período reiniciado". Visto em 2026-12-04: às 09:10 a status line foi trocada por `~/.claude/statusline-combined.sh` (usuário@máquina na primeira linha), o `usage.json` parou e, depois do fim da janela às 11:30, o app supunha a janela reiniciada. O hub confere a `statusLine` a cada montagem da lista (pelo cache de arquivos) e marca `usage.detached`; sem `settings.json` ou com JSON inválido, não marca.
- 0.8.4 ("O que há de novo", ideia 23): depois de uma troca de versão, um cartão discreto no rodapé da lista ("Atualizado para X.Y.Z · Ver novidades", com ✕) abre no painel lateral as entradas do `CHANGELOG.md` desde a última versão vista; o ⚙ ganhou o link "Novidades" com o histórico completo. A versão vista fica no `localStorage` (`acc.lastSeenVersion`); instalação nova só grava. O build copia o `CHANGELOG.md` para o `plugin/dist` e o hub o serve de lá (`GET /api/changelog`), nunca da raiz do repo: a entrada da versão precisa estar no CHANGELOG antes do `npm run build`.
- 0.8.4 (modo terminal, 4 dos 10 pontos menores da revisão de 0.8.0): teclas vão uma requisição por vez, na ordem, com as seguintes juntadas e no máximo ~83 por segundo; o 429 mostra um aviso e reenvia as mesmas teclas depois de 1 s; colar mais de 64 KB avisa que não foi enviado; o 409 `terminal-open` tem mensagem própria no campo de mensagem, na troca de modelo e esforço e no "Conectar" do painel; teste de rota garante que `PUT /api/config` ignora `terminalMode` e `terminal` nos dois sentidos.
- 0.8.4: no painel geral, a sessão em segundo plano parada em "Needs input" sem processo ganhou "Retomar" na própria linha (`claude respawn`, na mesma conversa; depois o "Conectar" que já existia, e o hub procura a sessão de volta a cada 5 s por 30 s). Ela continua em "Esperando você", porque agora o app resolve. Sem o id curto o app não consegue retomá-la: ela fica neutra, como "Parada", fora da contagem. A notificação do sistema e o ponto laranja da lista só olham as sessões conectadas, então nunca contaram esse caso. Com "Agrupar por pasta", cada grupo virou um cartão próprio, com espaço entre eles e cabeçalho com fundo leve (pedidos do autor em 2026-12-04).
- Documentação, sem versão (2026-12-04): `CHANGELOG.md` em inglês, no estilo do Claude Code, da 0.8.3 até a 0.4.2, com a 0.4.0 e as anteriores resumidas numa seção; cada versão nova acrescenta a sua entrada no commit do `build:` (passo no CLAUDE.md e no `release-checklist.md`, com um teste que exige a entrada da versão atual). README mais curto e direto nos dois idiomas, com o logo no topo, o link para o changelog e a seção do modo terminal no pt-BR, que faltava.
- 0.8.3: na lista do `/`, ↑/↓ e a filtragem rolam a lista até o item escolhido (antes a escolha passava do último item visível e a lista ficava parada), e a lista reabre sempre no primeiro comando (visto pelo autor em 2026-12-03 e 2026-12-04).
- 0.8.2: no modo terminal, a mesma margem dos quatro lados (6 px mais metade da sobra da grade de caracteres, a tela fica centralizada), sem a faixa preta nem a barra de rolagem que o CSS do xterm punha por baixo.
- 0.8.1: no modo terminal, a última coluna não fica mais colada na borda direita do app (a margem passou para o próprio terminal, que o ajuste de colunas desconta).
- 0.8.0 (modo terminal): numa conversa em segundo plano, dois ícones no cabeçalho trocam entre o chat e o Claude Code de verdade daquela sessão, desenhado com o xterm.js; o hub mantém um `claude attach` aberto, mascara o link do `/cc`, o token e as chaves na própria cópia da tela, bloqueia a visão de agentes e fecha o terminal ao trocar de conversa (no máximo dois). Ligado só com `/ai-chat-center:cc terminal on` (por máquina; o app não liga sozinho), só em 127.0.0.1, Linux e macOS. Os botões de comando do app somem nesse modo. Decisões do autor na spec de 2026-12-03 (aprovações pelo app no modo terminal: ideia 20).
- 0.7.0 (Painel geral, a pedido do autor a versão do painel): o painel classifica como o `claude agents`: sessão em segundo plano "precisa de você" com o processo parado conta como esperando (e "Responder" leva ao "Retomar"); sessão ocupada com pergunta na tela conta como trabalhando.
- 0.6.22: Painel geral (ícone no rodapé da lista com o número de sessões que esperam por você; resumo, filtros por estado, grupos por pasta, linhas com estado, última mensagem, chips e tempo; "Responder" nas que esperam; sessões não conectadas com "Conectar", que digita só `/ai-chat-center:cc` numa sessão em segundo plano parada; o hub passa o "precisa de você" do `claude agents` e o início do turno). Lista numerada (ou com `-`, `*`, `+`) colada na linha de texto de cima abre a lista no app e na exportação, como no terminal, em vez de virar parágrafo corrido; código, tabelas, títulos sublinhados e citações não mudam.
- 0.6.21: sugestão da próxima mensagem do Claude Code aparece em cinza no campo vazio do app (Tab, → ou toque preenche sem enviar; digitar esconde), lida por um módulo do plugin no evento `prompt.suggest`, com o `suggestedReply` do `state.json` das sessões em segundo plano como reserva; mensagens mandadas a partir de uma sugestão aceita ganham "· sugestão". Investigação na spec.
- 0.6.21 (também): indicador de versão compara as versões em vez de só ver que são diferentes; a sessão só é marcada como antiga (laranja) quando a versão dela é menor que a do hub; quando o hub é o antigo, ↻ discreto com a dica "rode /ai-chat-center:cc em qualquer sessão". `compareVersions` passou para `src/shared/version.ts`, usado pelos hooks e pelo app.
- 0.6.20: "Enviar agora" na bolha da fila e Ctrl+Enter (⌘+Enter no Mac) no campo: a mensagem chega ao Claude no meio do turno, depois do passo em andamento, pelo mesmo waiter e com a mesma assinatura e chave (a marca "agora" é um arquivo vazio ao lado da mensagem; a fila até ela é entregue em ordem). Investigação ao vivo dos quatro caminhos (hook `PostToolUse`, digitar pela sessão, Esc e mandar, waiter do turno) na spec.
- 0.6.19 (rodada de desempenho): busca entre conversas guarda o texto das encerradas (0,7–1,5 s → 11–50 ms depois da primeira) e o app cancela a consulta anterior; conversa longa desenha só as últimas 200 mensagens com "carregar anteriores" e bolhas que não mudam não são redesenhadas (4000 eventos: abrir 1,5–1,8 s → ~65 ms; novidade de outra sessão 49 → <1 ms), e a busca na conversa acha as antigas; hub relê arquivos pequenos só quando mudam e monta a lista uma vez por ciclo (CPU 3,9% → 1,9%, memória 164 → 94 MB, leituras por ciclo 106 → 2,3); partida lê só o fim das conversas encerradas (222 → 118 MB lidos; primeira lista 1,5 → 0,95 s).
- 0.6.18: editar e cancelar mensagem na fila (Editar tira a mensagem da entrega na hora, usando a mesma trava do waiter; ela só volta ao ser enviada de novo, com nova assinatura e no mesmo lugar da fila, ou ao cancelar a edição; já entregue, o app avisa); ↑ e ↓ no campo de mensagem trazem as mensagens enviadas naquela conversa, do app e do terminal.
- 0.6.17 (Bloco A da revisão de 2026-11-27): sessão não fica "trabalhando" para sempre depois de um Esc ou erro com tarefa em segundo plano (o hub vê o fim do turno na transcrição e limpa o marcador); retomar não troca mais o pid conhecido por nulo quando o `claude agents` falha; sessão encerrada com a transcrição sumida é procurada cada vez menos (10 s, 20 s, 40 s… até 1 h); o app esquece as sessões removidas (`acc.lastSeen` e conversa na memória da aba) e só grava o `acc.lastSeen` quando ele muda; hub fecha as conexões também no Node 18.0–18.1; 4 chaves de tradução sem uso removidas.
- 0.6.16: janela do app não invade outro monitor (90% da tela, maximizada não é gravada); busca não reabre sozinha; voltar à aba só recarrega conversa que mudou; erro com "Tentar de novo" quando a conversa não carrega; painel de subagentes não puxa a leitura e para de consultar subagente terminado; Tab preso nos diálogos e no painel em tela cheia; caminhos do Windows viram link; logs com limite de 5 MB e rotação; limites de mensagem coerentes (aviso no app acima de 32.000 caracteres); limpeza de sessões antigas apaga os arquivos que sobravam; `smoke-flow.mjs` isolado; `package-lock.json` acompanha a versão.
- 0.6.15: modelo e esforço mudam na hora, sem esperar a próxima resposta, quando o `/model` ou o `/effort` vem do campo do app, do terminal ou do chip, em sessão de terminal ou em segundo plano (o hub lê na transcrição a saída do comando); múltipla escolha no app: escrever em "Outra" desmarca a opção na resposta única, e na de várias respostas as opções marcadas e o texto vão juntos.
- 0.6.14: só sobe a versão: o `plugin/dist` foi regenerado depois da 0.6.13 (com a busca do `claude` nas pastas comuns e a espera entre consultas que falham) sem nova versão, e o hub de quem já estava na 0.6.13 não seria trocado.
- 0.6.13: hub aberto pelo ícone do menu (PATH do `systemd --user`, sem `~/.local/bin`) acha o `claude` nas pastas comuns de instalação; consultas ao `claude agents` que falham esperam 5 s, depois mais, até 1 min (antes eram 2 por segundo); sem `claude`, a lista e o Retomar dizem isso; chip de modelo e esforço mostra a escolha assim que o comando é aceito; o app não consegue mais digitar as configurações do `/cc` (`answers`, `window`, `usage`, `off`) numa sessão em segundo plano (o hub responde 403); a status line só roda um registro assinado com o segredo da instalação; CSP com `base-uri 'none'` e `form-action 'none'`.
- 0.6.12: correções da revisão geral: CI do Windows (testes da tela e do waiter); leitura lenta do hub não perde mensagens; mensagem do app não é descartada depois de retomar; texto de envio que falhou não se perde; comandos seguem a regra de ocupada do app; porta reservada no Windows; formato desconhecido do `claude agents` conta como falha; respostas da múltipla escolha assinadas pelo hub.
- 0.6.11: sessão que entra num worktree continua no app (o hub acha a transcrição movida e atualiza caminho e pasta); histórico não é reenviado quando o arquivo muda; margens laterais e chips da barra inferior menores.
- 0.6.10: correções da auditoria das 0.6.5–0.6.9: Markdown não remonta os blocos a cada atualização; regex de caminhos e filtro de link/token sem lentidão em textos longos; `claude.cmd` plantado na pasta do projeto não roda no Windows; painel recusa arquivos ocultos da home e nomes de segredo; bloco forjado em subagente aparece como texto; erros de parar/reiniciar/remover sem a saída do `claude`; limpeza de sessões paradas não esconde a viva; ajustes de interface (submenu no celular, links além de 200 caminhos, leitor de tela, plurais e números em pt-BR, polling com a aba oculta, Esc no diálogo) e testes que faltavam.
- 0.6.9: a janela antiga do app se fecha (ou diz "O app foi atualizado") quando o hub é trocado por uma versão nova, e não fica mais vazia ao perder a conexão; subagente esperando a própria tarefa em segundo plano aparece como "Aguardando tarefa" e conta em "agentes trabalhando"; painel lateral com "Quebrar linhas" no código, realce por linguagem e dica do PDF no celular.
- 0.6.8: tela da sessão interpretada como terminal (só a tela final, com espaços); `/status`, `/cost`, `/context` e afins liberados em segundo plano, abrindo a tela no painel; "Abrir no terminal" com Ptyxis e Console do GNOME (e o terminal real atrás do `x-terminal-emulator`); chamada de agente bloqueada aparece como "Não executado"; painel de subagentes com os que rodam em cima e "Histórico (N)"; respostas rápidas sugeridas pelo uso; painel lateral com código na linha citada, PDF e diff; exportar conversa em Markdown ou PDF; agrupar sessões por projeto (opcional).
- 0.6.7: janela do app abre maior e lembra o tamanho; tamanho do contexto em pizza na barra; respostas rápidas (⚡); notificações do sistema; painel lateral com Markdown e imagens citados, subagentes da sessão e a tela da sessão (filtrada); estado "agentes trabalhando (N)"; parar, reiniciar e remover sessões em segundo plano pelo ⋮ e limpeza das paradas.
- 0.6.6: sessões abertas antes de uma atualização passam a rodar a versão mais nova instalada (a partir da próxima); o hub não encurta o intervalo do `claude agents` por um "trabalhando" que a tela mostra como parado; blocos de código com Copiar e Quebrar linhas (texto sem linguagem já quebra); balão com fundo na mensagem "Claude → agente"; a cor ou o degradê do fundo pinta o círculo das iniciais, com iniciais claras ou escuras conforme o contraste; o nome "AI Chat Center" cabe inteiro no topo da lista (título e botões um pouco menores); busca na conversa destaca cada ocorrência, com ↑/↓ (e Enter/Shift+Enter) e contador "i de n", sem esconder as outras mensagens; README revisado e CLAUDE.md criado.
- 0.6.5: cabeçalho da conversa enxuto (nome, pasta, attach e branch); modelo, esforço, modo e versão do plugin foram para a direita da dica do teclado, sob o campo de mensagem; o chip do modelo abre a lista de modelos e, no último item, os níveis de esforço; a versão do Claude Code fica no texto ao passar o mouse sobre a do plugin. Desenho aprovado em 2026-11-25.
- 0.6.4: mensagens dos agentes (e do Claude para eles) vêm recolhidas na primeira linha, com "Ver tudo" para abrir.
- 0.6.3: CI do Windows corrigido (testes de Linux/macOS e marca de pergunta que ficava presa quando o hook era encerrado à força no Windows); diff dos arquivos desligado por padrão, com opção nas configurações; modelo e esforço escolhidos enquanto a sessão trabalha são aplicados quando ela fica parada.
- 0.6.2: aviso de pergunta esperando numa sessão em segundo plano; "Abrir no terminal" (`claude attach`) pelo menu ⋮ e pelos avisos; nova sessão em qualquer pasta da pasta pessoal; botões de segundo plano visíveis (desativados) nas sessões de terminal; versão do app, do plugin e do Claude Code; título numa linha; recap da conversa; diff dos arquivos editados. Sugestão da próxima mensagem investigada e adiada.
- 0.6.1: sem Chrome, Chromium ou Edge, o `/cc` abre o app numa aba do navegador padrão (Safari no macOS), com o código de uso único, e no macOS dá a dica "Arquivo > Adicionar ao Dock"; o Chrome também é procurado em `~/Applications`.
- Confirmados no uso em 2026-11-25: "trabalhando" travado não voltou (se voltar, entra de novo na lista); anexos numa sessão sem modo auto funcionam; modo da sessão aparece no cabeçalho ("auto mode"); uso de 5 horas ok; atalho no Windows aprovado.
- 0.4.2: uma única janela do app, atalho no menu do Linux, logo novo.
- 0.4.3: menos consultas ao `claude agents` com tudo parado.
- 0.4.4 a 0.4.7: "trabalhando" preso corrigido, rascunho por conversa, menu ⋮ com Renomear e Remover do app, atalhos do Windows e do macOS, manifesto do PWA, conversa em grupo com os agentes.
- 0.4.8: anexos (📎, arrastar, Ctrl+V), fundo por conversa, Fixar no topo e Desconectar no menu ⋮.
- 0.4.9: modo da sessão no cabeçalho da conversa, uso de 5 horas no rodapé da lista (`/ai-chat-center:cc usage on|off`), teste do `connectedAt` isolado.
- 0.4.10: app na própria janela por padrão (`/ai-chat-center:cc window off` desliga).
- 0.5.1: o Retomar não passa mais o `CLAUDE_CONFIG_DIR` padrão (o erro "Workspace not trusted" da 0.5.0); retomar e `/compact` pelo app confirmados ao vivo.
- 0.5.0: retomar pelo app uma sessão encerrada (em segundo plano) e rodar comandos `/…` nas sessões em segundo plano.
- 0.6.0: nova sessão pelo app (pasta, nome, modelo e esforço), lista de comandos ao digitar `/`, aviso de comando terminado, troca de modelo e esforço, busca na conversa e entre conversas; medição da memória dos waiters e da CPU do hub.
- PWA: o Chrome oferece "Instalar app" sem service worker (confirmado em 2026-11-24).
- Push da `main` para o origin (até a 0.4.10; os commits da 0.5.0 e da 0.5.1 ainda não foram enviados, a pedido do autor).

## Lembretes de processo

- Toda mudança em `plugin/dist` exige subir a versão (há um teste que compara com a última tag `v*`). Ver `docs/testing/release-checklist.md`.
- O push para o GitHub usa a conta `marcelod`.
