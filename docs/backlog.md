# Pendências

Itens combinados e deixados para depois. Estado em 2026-12-02, versão 0.7.0. Só o autor usa o app por enquanto: priorizar o que atrapalha o uso diário.

## A fazer

### Liberado para o dev agendado

O autor põe aqui, em ordem, só os itens que a tarefa agendada de desenvolvimento pode fazer sozinha, cada um com o nome do item do backlog que tem os detalhes. A tarefa pega o primeiro sem marca, marca "✅ feito na X.Y.Z (branch `auto/dev-agendado`)" ou "⛔ parado: <dúvida>" e passa ao próximo. Regras no item "Tarefas agendadas no Claude Desktop" abaixo.

1. **Versão mínima do Claude Code no plugin** (ideia 28 em "Ideias", liberada em 2026-12-06). Declarar `engines["claude-code"]` no `plugin/.claude-plugin/plugin.json`, só com mínimo e sem máximo. Proposta para a versão mínima: a mais antiga com amostra testada em `test/fixtures/claude-code/` (hoje a 2.1.332). Se o dev achar no CHANGELOG do Claude Code que algum recurso usado pelo plugin (`asyncRewake`, `modules`/mods, `claude agents --json`, hooks com `args`) exige versão mais nova, usa essa e diz no relatório. Atualizar os READMEs (requisito) e o teste que confere o `plugin.json`, se houver. O Claude Code anterior à 2.1.323 ignora o campo; dizer isso no relatório.

### Do changelog do Claude Code (a revisar)

A tarefa agendada de análise escreve aqui o que achou em cada versão nova do Claude Code. O autor decide o que passa para "A fazer" ou para "Liberado para o dev agendado" e apaga o resto.

Última versão analisada: 2.1.337 (ponto de partida marcado em 2026-12-06: é a versão instalada e a das amostras de teste do app; o histórico anterior foi lido uma vez no inventário em "Ideias")

### CI vermelho no Windows (visto em 2026-12-04 e 2026-12-05)

A main está vermelha só nos jobs `test (windows-latest, …)`. Dois motivos diferentes:
- **`test/hub/claudeCodeFixtures.test.ts` (Node 22 e 24, em toda execução, desde a 0.9.x):** o caminho da pasta das amostras sai `D:\D:\a\…\test\fixtures\claude-code\` (ENOENT). Provável causa: caminho montado com `new URL(...).pathname` em vez de `fileURLToPath`. Correção só no teste, sem troca de versão.
- **`test/hub/fileCache.test.ts` "dir lists a folder…" (Node 22, às vezes):** no CI de 2026-12-04 (run 47397780312), mesmo esperando 5 s, o `stat` da pasta não mudou depois de criar um arquivo nela. Não é atraso: no Windows com Node 22 a data da pasta pode não mudar. Efeito real no Windows: uma mensagem nova da fila pode levar até ~10 s para aparecer no app; aí a conferência periódica (VERIFY_MS) percebe e desliga o cache daquele hub. A entrega ao Claude não é afetada (o waiter lê a pasta direto). Correção proposta: no Windows, o `FileCache` não confia no `stat` de pastas e relê a lista a cada montagem (no máximo a cada 200 ms); Linux e macOS iguais. O teste passa a cobrir os dois modos, sem esperar o `stat`. Muda o `plugin/dist`: precisa de versão nova.

### "Retomar" falhou com "claude not found on the PATH" (visto em 2026-12-04)

No `hub.log`, às 17:59 UTC de 2026-12-04, quatro tentativas de retomar a sessão `cf06539f` falharam com `claude not found on the PATH`, enquanto o modo terminal e o `claude agents` funcionavam no mesmo hub. Investigar como o caminho do Retomar procura o `claude` (a 0.6.13 já procura nas pastas comuns de instalação para o `claude agents`; talvez o Retomar não use a mesma busca).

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
- Segurança: código de pareamento na linha de comando do navegador (só pesa em máquina com outros usuários); `claude`/`script` achados pelo PATH herdado com a pasta do projeto como cwd. (Corrigidos na 0.6.13: `/cc answers on` digitado pelo app, `statusline.json` sem assinatura, CSP sem `base-uri`/`form-action`.)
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
15. **Tarefas agendadas:** no estilo das tarefas agendadas do Claude Code. A pessoa descreve o que quer agendar: o que a tarefa deve fazer e como, com que frequência, e se manda um relatório de cada execução. Redefinida pelo autor em 2026-12-04 (antes era só agendar uma mensagem para uma hora). Precisa de desenho antes de construir.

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
    - Um grupo por pasta da sessão, com o nome da última parte do caminho e a contagem ("ai-chat-center (3)"); o caminho completo ao passar o mouse.
    - Grupos ordenados pela conversa mais recente de cada um; dentro do grupo, também da mais recente para a mais antiga.
    - ▾/▸ abre e fecha cada grupo; o app lembra o estado.
    - Fixadas continuam no topo, fora dos grupos.
    - Grupo fechado mostra se alguma conversa dele está trabalhando, agentes trabalhando ou tem mensagem nova.
    - A busca ignora os grupos e mostra os resultados direto.

23. ✅ 0.8.4 **"O que há de novo" no app:** depois de uma troca de versão, mostrar as entradas novas do `CHANGELOG.md` (ideia do item do changelog, 2026-12-04).

### Permissões
20. ✅ 0.8.0 (no modo terminal) **Responder permissões pelo app:** liberado só no modo terminal, que é o próprio teclado da sessão: desligado por padrão, ligado com `/ai-chat-center:cc terminal on`, só em 127.0.0.1. No modo chat continua proibido.

### Acesso de outros lugares
21. ★ **Celular na rede de casa:** o hub escuta só no `127.0.0.1`. Pareamento por QR code e token; o `src/hub/pairing.ts` pode servir de base.
22. **Remote Control oficial:** comparar o `claude --remote-control` (acesso pelo claude.ai) com a ideia 21 antes de construir.

### Do histórico do CHANGELOG do Claude Code (inventário de 2026-12-06, até a 2.1.337)

Leitura única das 453 versões, filtrada pelo que toca o app (hooks, `claude agents`, sessões em segundo plano, transcrição, plugins, uso e custo, Remote Control). Conferido no código o que o app já usa. Daqui em diante, a tarefa agendada de análise cuida só das versões novas.

**Para usar no app:**
24. ★ **Hooks que dizem o fim do turno:** `Interrupt` (2.1.335) avisa que o turno foi interrompido e por quem (a pessoa, outra sessão ou o sistema), e `StopFailure` (2.1.78) avisa que ele terminou por erro de API (limite de uso, login). Hoje o app deduz os dois pela transcrição (0.6.17). Com os hooks, o "trabalhando" some na hora e o app pode dizer "parou: limite de uso".
25. ★ **O mod do plugin informar o estado e o uso:** o plugin já tem um mod (`suggestion.mjs`). Desde a 2.1.333 um mod recebe `session.state` (ocupada, esperando, parada) e lê `$.session.usage()` com o `promptCache` (cache quente ou frio, quando expira). Mandando isso ao hub, o app deixa de adivinhar o estado e ganha a base da ideia 18 (uso e custo por sessão). Avaliar também se `$.process.open` (2.1.336) permite um waiter mais leve que o hook com `asyncRewake` (item dos waiters).
26. **Aviso de cache frio ao retomar:** o Claude Code avisa, desde a 2.1.304, quando retomar uma conversa parada gasta uma parte visível do limite de 5 horas, e o `SessionStart` de retomada recebe há quanto tempo a sessão está parada e o custo estimado de recarregar o cache (2.1.251). O app pode mostrar o mesmo aviso no "Responder" ou "Retomar" de uma sessão parada há mais de uma hora.
27. **Modelo e esforço sem ler comandos:** hooks `PreModelSwitch`/`PostModelSwitch` (2.1.251), e o esforço gravado em cada resposta da transcrição (2.1.212). Hoje o chip lê o `/model` e o `/effort` da transcrição (0.6.15) e o esforço padrão das configurações.
28. ★ → Liberada para o dev agendado em 2026-12-06. **Versão mínima do Claude Code no plugin:** `engines["claude-code"]` no `plugin.json` (2.1.323). Fora da faixa, o plugin não instala, não atualiza e não carrega, em vez de quebrar sem aviso numa versão velha (o app depende de `asyncRewake`, `claude agents --json` (2.1.145), mods etc.). Escolher a versão mínima testada.
29. **Atualização para quem instalou pelo GitHub:** a atualização automática de marketplace existe desde a 2.0.70 (por marketplace, em `/plugin`); desde a 2.1.337 um plugin atualizado em outro terminal carrega sem `/reload-plugins`. Pôr no README a dica de ligar a atualização automática; o aviso "versão nova disponível" no app fica como ideia, opcional e explicado na privacidade (conversa de 2026-12-03).
30. **Resposta final no próprio Stop:** o hook `Stop` recebe `last_assistant_message` (2.1.47). A notificação de "terminou" poderia sair dali, sem esperar a leitura da transcrição.
31. **Remote Control amadureceu** (para a ideia 22): respostas em tempo real no celular (2.1.326), permissões de agentes respondidas por ele (2.1.336), `CLAUDE_CLIENT_PRESENCE_FILE` para não mandar push quando a pessoa está no computador (2.1.181).

**Conferir no uso (pode afetar o app):**
- **Mensagem longa do app:** desde a 2.1.89, saída de hook com mais de 10 mil caracteres vira um arquivo e Claude recebe só 2 mil caracteres de prévia. Ver se isso vale para a entrega do waiter: um texto grande colado no app pode chegar cortado.
- **Modo terminal:** desde a 2.1.337, um `←` com o prompt vazio já abre a visão de agentes no primeiro toque (antes eram dois). Uma seta para a esquerda digitada pelo app pode abrir a visão sem querer.
- **`claude agents` sem o serviço em segundo plano** (Linux sem o serviço instalado, 2.1.295): as sessões em segundo plano param em cerca de um minuto se ele não rodar de novo. Ver se o `claude agents --json` do hub conta como "rodar de novo".
- **Teste da 0.7.0 ("Retomar" reaproveita a sessão?):** desde a 2.1.257, `claude --resume <id> --bg` continua a mesma sessão quando nada a está rodando; uma cópia é anunciada.

## A testar no uso

- 0.9.2 (visual do quadro de design; rode `/reload-plugins` e mande uma mensagem numa sessão conectada):
  - **Faixa do terminal:** numa sessão em segundo plano, peça ao Claude algo que ele tenha de pedir no terminal ("rode isto no seu terminal"): aparece a faixa com `claude attach <id>`, "Abrir no modo terminal" e "Abrir no terminal"; o ícone ao lado do campo sumiu. Depois de responder, a faixa some. Conferir falsos acertos em respostas comuns.
  - **Modo terminal ligado por padrão:** numa instalação nova (`AI_CHAT_CENTER_HOME` vazio) a chave Chat/Terminal aparece sem `terminal on`. Atenção: quem já tinha o `config.json` gravado por uma versão antiga tem `terminalMode: false` salvo (o app grava a configuração inteira ao trocar o idioma ou o tamanho da janela) e continua desligado até `/ai-chat-center:cc terminal on`.
  - **Configurações novas:** temas claro e escuro, Dracula, Terminal, Solarized e Nord; Tab, Enter e Espaço nos interruptores; Esc volta da tela de Tema e depois fecha; celular (largura do painel).
  - **Sessão de janela:** com `terminal on`, clique em "Terminal" numa sessão aberta numa janela: aparece o aviso para fechar a janela (ou `/exit`) e usar o Retomar; "Ficar no chat" desfaz. Feche a janela, clique em Retomar: a conversa volta em segundo plano já no modo terminal.
  - **Volta ao chat:** saindo do modo terminal, a conversa fica no fim, nas mensagens mais recentes.
- 0.9.1 (só o token do app escondido): no modo terminal, peça ao Claude um comando com `localhost:<porta>/caminho` e outro com `?token=abc123` de outro sistema: aparecem inteiros. Rode `/cc` nessa sessão: o link mostra o endereço e o token como `••••`, também com a janela estreita a ponto de quebrar o link. Com o terminal aberto, rode `/cc` em outra sessão: a linha da chave aparece mascarada. Na tela da sessão (painel) e na exportação (Markdown e PDF), o mesmo: link com `#token=••••`, `curl` inteiro, hashes do git visíveis.
- 0.9.0 (rode `/reload-plugins` e mande uma mensagem numa sessão conectada; a partir desta versão o hub troca sozinho):
  - **Hub dividido em módulos:** uso normal de tudo (conversas, comandos, terminal, painel); qualquer erro novo de rota é regressão da divisão. Os logs de falha de nova sessão, comando, abrir terminal, retomar e tela não passam pelo `redactAppSecrets` (como antes): conferir se vale padronizar.
  - **Troca do hub:** com o app aberto e `window on`, depois de juntar uma versão nova na `main`, um prompt numa sessão conectada troca o hub e a janela fecha e reabre. Com uma aba comum e `window off`, a aba mostra "atualizado". Duas cópias do plugin (antiga e nova) abertas: uma única troca. Uma mensagem mandada pelo app também conta como prompt e pode disparar a troca enquanto você usa. Log em `~/.ai-chat-center/logs/hook.log`.
  - **Temas:** Dracula, Terminal, Solarized claro e Nord; com o sistema no escuro e Solarized claro escolhido, a página fica clara; a lista do tema e as barras de rolagem em cada tema; o painel do modo terminal continua escuro.
  - **Botão "Abrir no terminal":** clique de verdade numa sessão em segundo plano; o destaque em respostas reais do Claude nos dois idiomas, e falsos acertos.
  - **Arquivos (⋮ → Arquivos):** temas claro e escuro e conversa com fundo; celular; pasta grande (corta em 500); sessão na pasta pessoal; sessão desconectada; sessão num worktree (o cabeçalho pode mostrar uma pasta diferente da listada se a sessão mudou de pasta depois do `/cc`). Pastas com ponto (`.github`, `.claude`) não aparecem.
  - **Sessão isolada (+ → Sessão isolada):** `claude --bg --worktree=<nome>` funciona, a sessão conecta e aparece no app; o que o `claude rm` faz com um worktree com mudanças não commitadas.
  - **Node:** com um Node 16 de verdade, o `/cc` mostra a mensagem "velho demais"; sem Node no PATH, o que o Claude Code mostra e a resposta do `/cc`.
  - **Partida do hub:** reinicie o hub com conversas conectadas longas: a lista mostra a última mensagem e o modelo certos, abrir mostra o histórico inteiro, mensagens mandadas nesse momento aparecem uma vez, a busca acha mensagens antigas, e a hora da última compactação aparece depois de abrir.
  - **Formato novo da transcrição:** o aviso nos temas claro e escuro. Roteiro novo a cada versão do Claude Code: `docs/testing/claude-code-update.md`.
  - **Modo terminal:** sessão com `CLAUDE_CONFIG_DIR` diferente; duas abas de tamanhos diferentes; Terminal → Chat → Terminal rápido (e o StrictMode no dev); fechar ou recarregar uma aba e sair pela outra (o terminal fecha na hora); depois de reabrir pela visão de agentes, modos do mouse ou linhas antigas na segunda aba; colar muito texto num `claude attach` de verdade; abrir o terminal enquanto um `/` do app está sendo digitado.
  - **Windows:** `usage on` com uma linha de status em `~/.claude/statusline.sh`, com Git Bash e com PowerShell; o app esconde a tela, os comandos e o "Conectar"; pasta usada como `c:\…` e `C:\…` aparece uma vez; "+" numa pasta de rede dá a mensagem; arquivo em `~/AppData` citado numa resposta não abre.
  - **macOS:** primeiro, o que `ps -o comm=` mostra para o `claude` nativo (link para um arquivo com versão), do que a detecção depende; `claude` numa pasta com espaço; Safari 15 ou 16.0–16.3 mostra a mensagem; `~/Library` recusado, mas um projeto no iCloud Drive ou no CloudStorage abre.
  - **Linux/WSL:** `/cc` por SSH mostra o aviso de sem tela; WSL sem WSLg continua abrindo o navegador do Windows, sem aviso; o lock num pendrive exFAT e numa pasta SMB (`AI_CHAT_CENTER_HOME` lá).
- 0.8.6 (modo terminal, `/exit`): numa sessão em segundo plano no modo terminal, digite `/exit` e Enter: o app volta para o chat sozinho, sem aviso, e a sessão continua na lista (não para). Repita com `/quit`. Confira que ← com o campo vazio e Ctrl+C duas vezes continuam só reabrindo a sessão (aviso da visão de agentes), sem sair. Limite: escolher `/exit` no menu do `/` depois de digitar só `/ex` não é reconhecido; aí o hub reabre como antes.
- 0.8.5 (uso de 5 horas): com `usage on`, troque a `statusLine` do `~/.claude/settings.json` por outro comando (guarde a atual). Em poucos segundos o rodapé da lista diz "Sem atualização" e o balão explica que a status line não passa mais pelo AI Chat Center e manda digitar `/ai-chat-center:cc usage on`. Rode o comando: o aviso some e o uso volta a atualizar na próxima atualização da status line. Confira os dois temas e a lista recolhida (só o percentual, com o aviso no `title`).
- 0.8.4 ("O que há de novo"): a primeira versão com o recurso não mostra o cartão, porque ainda não há versão guardada. Para ver, no devtools do app grave `acc.lastSeenVersion` com uma versão antiga (ex.: `0.8.2`) e recarregue: o cartão "Atualizado para 0.8.4 · Ver novidades" aparece no rodapé da lista. "Ver novidades" abre as entradas desde a guardada (exclusive) no painel lateral, da mais nova para a mais antiga; abrir ou fechar no ✕ some com o cartão. Confira também: o link "Novidades" ao lado da versão no ⚙ (histórico completo); temas claro e escuro; lista recolhida (o cartão some); celular (o painel cobre a tela, Voltar e ✕ fecham); numa troca de versão do hub com o app aberto, o cartão aparece sem recarregar. Limites conhecidos: a versão vista é guardada por porta, então se o hub novo subir em outra porta que não a 7777 conta como instalação nova e não mostra o cartão; Esc não fecha esse painel; fechar o cartão numa aba não o esconde nas outras até recarregar.
- 0.8.4 (modo terminal): digite rápido, segure uma tecla e role a roda do mouse depressa: as teclas chegam na ordem e o aviso "rápido demais" não aparece com uma aba só. Cole um texto com mais de 64 KB: aparece o aviso e nada é digitado; um pouco abaixo de 64 KB chega inteiro. Duas abas na mesma sessão digitando ao mesmo tempo: o aviso de 429 pode aparecer, e as teclas ainda chegam. Com o terminal aberto numa aba, mande `/compact`, troque o modelo e use "Conectar" no painel geral em outra aba: cada um mostra a mensagem nova do modo terminal. Veja os avisos no painel escuro do terminal nos dois temas.
- 0.8.4 (painel geral, sessão parada em "Needs input"): numa sessão em segundo plano parada esperando resposta e sem processo (como a `ai-chat-center-connect`), abra o painel geral e clique em "Retomar" na linha (no celular: toque na linha e use o botão da nota). Em até uns 10 segundos a nota troca para "Conectar"; conecte e responda pelo app. Confira que a conversa é a mesma (nada reenviado) e que a linha continua em "Esperando você" até você responder. O `respawn` foi testado no terminal com uma sessão criada para isso; o caminho todo pelo app, até o "Conectar" entregar o `/cc`, ainda não. No Windows o "Retomar" deve funcionar, mas o "Conectar" ainda responde que não está disponível.
- 0.8.4 (painel geral, grupos): com "Agrupar por pasta", cada pasta é um cartão separado, com o cabeçalho num fundo leve. Confira nos temas claro e escuro, com grupos abertos e fechados, e no celular.
- 0.8.3 (lista do `/`): numa sessão em segundo plano, digite `/` no campo. ↓ até o último comando: a lista rola junto e o item escolhido fica sempre visível e destacado; ↑ de volta ao primeiro: a lista volta ao topo. Com o item escolhido lá embaixo, digite para filtrar (ex.: `/re`): o item destacado continua visível. Apague o `/` e digite de novo: a lista reabre no primeiro comando.
- 0.8.0 (modo terminal; rode `/cc` depois do `/reload-plugins` e ligue com `/ai-chat-center:cc terminal on`): roteiro completo em `docs/testing/terminal-mode.md`. Principais: entrar e sair pelo ícone; aprovar uma permissão pelo app; Esc e Tab; comandos com `/` (e o que `/exit`, `/clear` e `/resume` fazem); rolar; temas claro e escuro e conversa com fundo; redimensionar com um terminal de verdade aberto na mesma sessão; visão de agentes bloqueada; o link do `/cc` mascarado; nada de `claude attach` sobrando.

- Windows: conferir se uma mensagem nova da fila aparece no app em poucos segundos. Se demorar até ~10 s, é o `stat` da pasta que não muda no Windows (ver "CI vermelho no Windows" em "A fazer").

- 0.7.0 (rode `/cc` depois do `/reload-plugins`):
  - Painel geral igual ao `claude agents`: sessões em segundo plano marcadas "Needs input" com o processo parado (ex.: Teste, meetaone-v4 prs 550 551, ai-chat-center-session) aparecem em "Esperando você"; uma sessão "busy" com pergunta na tela (ex.: gold excel 4) aparece em "Trabalhando". O número laranja é igual ao filtro e ao "awaiting input" do `claude agents` (menos as removidas do app).
  - "Responder" numa dessas sessões paradas abre a conversa com o foco em "Retomar"; ao retomar, a sessão volta conectada e dá para responder. Conferir se o `claude --bg --resume` reaproveita a sessão parada ou cria outra.
  - Sessão parada que o app não conhece: a nota explica como retomar pelo `claude agents`, sem botão Conectar.

- 0.6.22 (spec do painel `docs/superpowers/specs/2026-12-02-overview-panel-design.md`; rode `/cc` depois do `/reload-plugins` para o hub trocar):
  - Painel geral, botão: ícone de grade no rodapé da lista, ao lado do uso de 5 horas (sozinho sem `usage on`, e também na lista recolhida). Ao passar o mouse, "Painel geral". Número laranja com as sessões que esperam por você; some em zero.
  - Abrir e voltar: com uma conversa aberta, o ícone troca a conversa pelo painel; Esc, o X ou o ícone de novo voltam para a mesma conversa. Resposta que chega nela com o painel aberto aparece como não lida.
  - Resumo e filtros: "N esperando você · N trabalhando · N paradas"; cada filtro mostra só as suas linhas. Grupos só com paradas começam fechados. Desligar "Agrupar por pasta" do painel não muda o "Agrupar por projeto" da lista.
  - Esperando você: numa sessão em segundo plano, pedir algo que termine com uma pergunta. Em até ~5 s (até 30 s se tudo estava parado) a linha fica laranja com "Esperando você", a pergunta e "Responder"; "Responder" abre a conversa com o campo (ou a primeira opção da pergunta, ou "Abrir no terminal" numa permissão) em foco.
  - Trabalhando: durante um turno, "Trabalhando N min"; com subagentes rodando depois do turno, "Agentes trabalhando" e o chip "agentes N".
  - Encerrada: aparece em "Paradas" com a marca "Encerrada"; o clique abre a conversa com "Retomar".
  - Sessão de terminal sem `/cc`: aparece com "não conectada"; o clique mostra a dica de digitar /cc no terminal.
  - Conectar: `claude --bg -n teste "olá"` numa pasta qualquer, esperar parar, abrir a linha no painel → `claude attach <id>` (com copiar) e "Conectar". Clicar → "Conectando…", depois "/cc digitado…", e a linha vira conversa normal. Com a sessão trabalhando não há botão. Depois, `claude rm <id>`.
  - Celular: painel em tela cheia, linhas em duas linhas, seta de voltar. "Responder" só aparece na largura de computador.
  - Temas claro e escuro (linhas laranja, etiquetas, filtro ativo, número) e conversa com fundo antes e depois do painel (não conferido no navegador).
  - CPU do hub com o painel aberto igual à da 0.6.19.
  - Pedir ao Claude uma resposta com uma linha em negrito e, logo abaixo, sem linha em branco, uma lista que começa em 5 ("**Próximos passos:**", "5. faz X", "6. faz Y"): o app mostra a lista numerada 5, 6. O mesmo com "texto" seguido de "- a", "- b".
  - Um bloco de código com "texto" e "5. x" continua igual.
  - Exportar → PDF mostra as mesmas listas.
  - Reabrir a conversa do print ("Sobras dentro de \"A fazer\""): a lista aparece certa.
  - Decisão pendente do autor: quebra simples de linha virar quebra no app (remark-breaks), como no terminal. Recomendação: deixar desligado (ganha em "frase:⏎link" e "**Rótulo:** valor" em linhas seguidas, perde em texto quebrado à mão, que fica serrilhado).

- 0.6.21 (spec `docs/superpowers/specs/2026-12-02-next-message-suggestion-design.md`; rode `/cc` depois do `/reload-plugins`):
  - O módulo novo do plugin carrega pela instalação de sempre (só foi testado com `--plugin-dir`): `claude --debug` sem erro de módulo e `~/.ai-chat-center/logs/suggestion-module.log` sem erros.
  - Sessão de terminal com a janela em foco: quando a sugestão cinza aparece no terminal, o campo do app mostra o mesmo texto em cinza em 1–2 s. Tab, → ou um toque preenche sem enviar; Esc esconde; digitar esconde; mandar a mensagem faz sumir.
  - Aceitar uma sugestão com Tab no terminal: a bolha no app mostra "· sugestão".
  - Sessão em segundo plano: terminar um turno com pergunta ("posso seguir?") mostra a sugestão (pelo módulo ou pelo `state.json`). Medir com o tempo com que frequência aparece.
  - Nenhuma sugestão velha depois de um turno mandado pelo app ou de um Esc. Texto cinza nos temas claro e escuro, sobre fundo de conversa, e com reticências quando longo.
  - Para testar com mais sugestões, abrir a sessão com `CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION=1` (desliga o limite de turnos sem ninguém no terminal, mas não a regra do foco). Para ver se o módulo gravou algo: `ls ~/.ai-chat-center/suggestions/`.
  - Limites do Claude Code, não do app: no terminal só com a janela em foco; em segundo plano só com a tela conectada ou em turnos que terminam com pergunta; nunca no primeiro turno nem no modo de planejamento. Depois de cada atualização do Claude Code, rodar `claude plugin validate plugin` (a interface de módulos é "early access").
  - Windows: caminhos e `USERPROFILE` no módulo.

Decisão do autor (2026-12-02): 0.6.18, 0.6.19 e 0.6.20 ficam validadas pelo uso do dia a dia, sem roteiro de teste à parte. Ajustes entram aqui conforme aparecerem.

- 0.6.21 (indicador de versão; rode `/cc` depois do `/reload-plugins` para o hub trocar):
  - Sessão com plugin mais novo que o hub (ex.: `/reload-plugins` numa sessão sem rodar `/cc`): "plugin 0.6.x ↻" em cinza, sem negrito; a dica diz "o app está desatualizado: rode /ai-chat-center:cc em qualquer sessão". Rodar `/cc` em qualquer sessão: o ↻ some.
  - Sessão com plugin mais antigo que o hub: "plugin 0.6.x ↻" em laranja, com a dica "versão antiga: rode /reload-plugins e /ai-chat-center:cc", como antes.

- 0.6.20 (spec `docs/superpowers/specs/2026-12-02-send-now-design.md`; rode `/cc` depois do `/reload-plugins` para o hub e o texto do `/cc` trocarem):
  - ✅ Testado pelo autor em 2026-12-02 (sessão de terminal): durante 10 `sleep 6`, CODE-1 a CODE-5 chegaram no meio do turno, cada um logo depois do passo em andamento (um deles com duas linhas), e o turno seguiu até o fim.
  - Sessão de terminal: pedir algo longo com ferramentas (ex.: "rode `sleep 6` dez vezes, uma por vez; se chegar uma palavra CODE-, rode `echo SEEN <palavra>` e continue"). Durante o turno, mandar pelo app com Ctrl+Enter: chega no próximo passo, sem esperar o fim.
  - Mandar com Enter (fica na fila) e tocar em "Enviar agora" na bolha: a bolha mostra "enviando agora…" e a mensagem chega no próximo passo.
  - Enter normal seguido de Ctrl+Enter: as duas chegam juntas, em ordem.
  - Claude respondendo sem usar ferramentas: a mensagem "agora" chega logo que o turno termina.
  - Editar e Cancelar continuam funcionando; mensagem em edição nunca é entregue.
  - O mesmo roteiro numa sessão em segundo plano aberta pelo app; uma pergunta (AskUserQuestion) depois de um "agora" vai para o app.
  - Não testado ainda: macOS e Windows; "agora" com diálogo de permissão, pergunta aberta ou subagente rodando, ou durante um único comando longo (a mensagem espera aquele passo acabar); sessões conectadas antes da 0.6.20 (têm o texto antigo do `/cc`).

- 0.6.19 (rodada de desempenho; rode `/cc` depois do `/reload-plugins` para o hub trocar):
  - Busca entre conversas: a primeira leva ~1 s; as seguintes aparecem quase na hora, com os mesmos resultados de antes. Digitando rápido, nunca aparece o resultado de uma palavra antiga.
  - Retomar uma conversa encerrada, mandar uma mensagem e buscar um termo dela: é encontrado.
  - Conversa longa (a maior tem ~1600 eventos): abre rápido, com "Carregar mensagens anteriores" no topo; ao clicar, a tela fica nas mesmas mensagens.
  - Busca dentro da conversa por uma palavra do começo: pula para lá, com "Carregar mensagens seguintes" e "Ir para as mais recentes" embaixo; ↑/↓ entre resultados e o contador "i de n+". Mandar uma mensagem com um trecho antigo na tela volta para o fim.
  - Conversa aberta com outras sessões trabalhando: continua lisa. Conferir os botões novos nos temas claro e escuro e numa conversa com fundo.
  - Hub: trabalhando/parada, fila (editar e cancelar), renomear, fixar, `/effort`, modo e `git checkout` na pasta aparecem tão rápido quanto antes. Conversa encerrada mostra a mesma prévia e o mesmo modelo na lista e abre inteira.
  - `top -p <pid do hub>` por um minuto: perto de 2% de um núcleo e ~95 MB (antes ~4% e ~165 MB). `~/.ai-chat-center/logs/hub.log` sem "file cache off".

- 0.6.18 (specs `docs/superpowers/specs/2026-12-01-queue-edit-design.md` e `2026-12-01-composer-history-design.md`):
  - ✅ Testado pelo autor em 2026-12-01: com `sleep 60` rodando, o A foi editado e reenviado (chegou "AA"), o B foi cancelado (não chegou) e o C foi entregue junto no fim do turno.
  - Fila: com a sessão trabalhando (ex.: "rode `sleep 60` e depois diga ok"), mande A, B e C pelo app. Os três balões tracejados têm Editar e Cancelar.
  - Cancelar o A: o balão some e o Claude não recebe o A no fim do turno.
  - Editar o B: o texto vai para o campo com a faixa "Editando mensagem da fila". Deixe o turno terminar: o C é entregue e o B fica retido. Mude o texto e envie: o B volta para a fila e chega com o texto novo.
  - Editar e depois "Cancelar edição" (ou Esc): a mensagem volta como estava, no mesmo lugar da fila.
  - Recarregar o app no meio de uma edição: o balão continua "em edição", com Editar e Cancelar.
  - Já entregue: tocar em Editar logo depois do fim do turno, ou cancelar numa aba e editar na outra: aparece "Esta mensagem já foi entregue." e ela fica como enviada.
  - `/cc off` com uma mensagem em edição: não sobra arquivo `.editing` na pasta da fila.
  - Setas: com o campo vazio, ↑ traz a última mensagem enviada (do app ou do terminal), ↑ de novo a anterior; ↓ volta até o campo vazio ou o rascunho que estava sendo digitado.
  - Texto com várias linhas (Shift+Enter): ↑ só busca o histórico com o cursor na primeira linha; ↓ só na última. Num parágrafo longo que quebra na tela, ↑ primeiro leva o cursor ao início e só o próximo ↑ busca (só testado com medida simulada).
  - Com a lista de `/` aberta, as setas andam na lista. Shift+↑ seleciona texto. Durante a edição de uma mensagem da fila, ↑ não troca o texto.
  - Comandos com `/` não entram no histórico (não ficam como mensagem na conversa); os anexos não voltam, só o texto.

- 0.6.17:
  - Esc no meio de um turno que deixou uma tarefa em segundo plano rodando (ex.: um `Monitor` ou um comando com `run_in_background`): a sessão volta para parada no app em poucos segundos, sem esperar a tarefa acabar.
  - Retomar pelo app uma sessão encerrada: ela continua recebendo mensagens do app normalmente.
  - Remover uma sessão do app (⋮ > Remover): some da lista; ao reabrir o app, não volta contagem de não lidas para ela.
  - Uso normal: sem regressão no "trabalhando"/"parada" das sessões e nas mensagens não lidas.

- 0.6.16 (specs `docs/superpowers/specs/2026-11-30-small-fixes-{a1,a2,b}-design.md`):
  - Janela do app com dois monitores: ✅ testado em 2026-11-30, não invade mais o outro monitor (com o app num ou noutro, maximizado ou não). Observado: abre sempre do mesmo tamanho, menor que a tela; o autor não quer mudar por enquanto, só registrado. Provável causa: o tamanho gravado antes (1920×1048, tela cheia) é encolhido a 90%, e maximizar não grava; redimensionar à mão (sem maximizar) grava um tamanho novo.
  - Busca: abrir um resultado de "Mensagens", fechar a barra, ir a outra conversa e voltar: a barra continua fechada.
  - Voltar à aba: sem novidade na sessão, nenhuma requisição `/events` ao voltar (DevTools > Network, com notificações desligadas); com resposta nova, ela aparece.
  - Conversa que não carrega (bloquear `*/events` no DevTools): aparece "Não foi possível carregar esta conversa" com "Tentar de novo".
  - Subagente rodando: rolar para cima no painel e esperar; a leitura não é puxada para o fim. Subagente terminado não é mais consultado.
  - Diálogos "Nova sessão" e "Sessões paradas": Tab não sai do diálogo e Esc fecha. No celular, o painel lateral em tela cheia não deixa o Tab chegar ao chat.
  - Mensagem com mais de 32.000 caracteres: o app avisa e não envia; o texto fica na caixa. Mensagem longa com emoji (até o limite) é aceita.
  - Logs em `~/.ai-chat-center/logs`: passam de 5 MB para `<nome>.1`; erros repetidos viram uma linha com a contagem.
  - Windows: `src\hub\server.ts:100` e `C:\...\a.md` numa resposta viram link no painel lateral.

- 0.6.15:
  - Numa sessão de terminal, digitar `/model sonnet` no campo do app: o chip muda logo depois do "Command /model sonnet sent.", sem esperar resposta. O mesmo com `/effort max` (o chip mostra "max") e com o comando digitado no terminal. Lembrar de voltar o padrão em `~/.claude/settings.json` depois.
  - Pergunta de resposta única (pedida pelo app, com `answers on`): marcar uma opção e escrever em "Outra" desmarca a opção e envia só o texto; clicar numa opção depois limpa o texto.
  - Pergunta de várias respostas: marcar duas opções e escrever em "Outra" envia todas ("Manga, Uva, Kiwi").

- 0.6.14 (mesmo código da 0.6.13 final): o `/cc` troca o hub que estava na primeira 0.6.13, sem a busca do `claude` nas pastas comuns. Conferir os itens da 0.6.13 abaixo com o hub novo.

- 0.6.13:
  - Hub aberto pelo ícone do menu (sem nenhum `/cc` antes): o estado das sessões aparece e o Retomar funciona. No `hub.log`, nenhuma linha "claude agents lookup failed (ENOENT)". Para forçar o caso: apagar o `~/.ai-chat-center/hub.json`, esperar o hub sair e abrir o app pelo ícone.
  - Chip de modelo e esforço: trocar pelo app e ver o valor novo logo depois do "✓ /model finished", sem esperar a próxima resposta; depois da resposta, aparece o nome completo ("Sonnet 5.5").
  - `/cc` pelo app: na lista do `/`, o `/ai-chat-center:cc` aparece só para reconectar; digitar `/ai-chat-center:cc answers on` no app mostra que precisa do terminal e não envia.
  - Status line (com `usage on`): depois de atualizar, o primeiro `/cc` avisa que a status line antiga não tem assinatura e some do terminal; `/ai-chat-center:cc usage on` a traz de volta e mostra o comando. Conferir que o uso de 5 horas continua aparecendo no app.
  - CSP: o app abre normal (nenhum erro de CSP no console), inclusive o diálogo de nova sessão e as respostas rápidas.

- 0.6.12 (correções da revisão geral; specs `docs/superpowers/specs/2026-11-27-review-fixes-{a,b,c}-design.md`):
  - Múltipla escolha respondida no app: com `/cc answers on` e um turno mandado do app, pedir ao Claude uma pergunta de múltipla escolha e responder no app. O Claude recebe a resposta e o `ask.log` não ganha a linha "not signed by the hub". Na troca de versão, até o hub novo subir, a resposta vai para o diálogo do terminal (esperado).
  - Envio que falhou: com o hub fora do ar, mandar "A" (aparece "não foi possível enviar / Tentar de novo"). Com o hub de volta, mandar "B": B chega e "A" volta para a caixa.
  - Sessão em segundo plano com tarefa rodando depois do turno (o app mostra parada): `/model`, `/effort` e `/compact` passam, sem "sessão ocupada".
  - Sessão retomada com turno longo no terminal (>30 min): a mensagem do app mandada durante o turno é entregue no fim.
  - Log do hub: um "poll timed out" agora vem seguido de "late poll ended with N change(s)", e as respostas aparecem sem recarregar.
  - CI no Windows verde depois do push.
- 0.6.11 (spec `docs/superpowers/specs/2026-11-27-transcript-relocate-design.md`):
  - Sessão que entra num worktree: conectar com `/cc` na pasta do projeto, pedir para entrar num worktree e mandar um prompt. Em até ~10 s o app segue mostrando as respostas, sem o aviso "não salva o histórico"; pasta e branch passam a ser as do worktree; o painel de subagentes continua funcionando. O aviso que o autor viu depois do `/cc` na 0.6.10 não foi reproduzido: conferir se some.
  - Depois do arquivo mudar de lugar (ou de um novo `/cc`), o histórico não volta como mensagens novas nem não lidas.
  - Margens laterais menores na conversa e no campo de mensagem (tela larga); chips de contexto, modelo e modo menores. Conferir tema claro e escuro.
- 0.6.10 (correções da auditoria das 0.6.5–0.6.9; spec `docs/superpowers/specs/2026-11-27-audit-fixes-design.md`):
  - Blocos de código: ligar "Quebrar linhas" e "Copiar" enquanto outra sessão trabalha; a escolha não some. Com a busca aberta, ↑/↓ continua destacando dentro de código.
  - Painel numa sessão rodando em `~`: `~/.claude/.credentials.json` ou `~/.config/gh/hosts.yml` citados não viram link e, abertos direto, mostram "não pode ser mostrado"; arquivos comuns e anexos abrem; um `.log` sendo escrito abre sem "grande demais". Efeito colateral: sessão numa pasta `~/.algo` (ex. `~/.dotfiles`) não abre arquivos no painel.
  - Celular (390 px): chip do modelo → Esforço; a lista de esforço fica inteira na tela.
  - Limpar sessões paradas: parar, retomar e depois limpar a entrada antiga; a conversa viva continua.
  - Recusa do `claude rm`: o app mostra só "Não foi possível remover…" e o motivo vai para `~/.ai-chat-center/logs/`. Decisão pendente: voltar a mostrar o motivo sem caminhos e sem token (recomendado).
  - Painel de subagentes aberto com a aba oculta: sem consultas a cada 3 s; ao voltar, atualiza na hora.
  - pt-BR: "1 subagente trabalhando", tokens como "1,3M".
  - Windows: criar ou retomar uma sessão numa pasta com um `claude.cmd` falso; o falso não roda.

- 0.6.9 (specs `docs/superpowers/specs/2026-11-27-old-window-after-update-design.md`, `…-subagent-background-task-design.md`, `…-side-panel-leftovers-design.md`; reiniciar o hub depois do `/reload-plugins`):
  - Janela antiga depois de um update: só dá para ver no update **seguinte** à 0.6.9 (a janela antiga roda o código da versão dela). Com a janela do app aberta, `/cc` com a versão nova: a antiga se fecha sozinha e a nova abre; numa aba comum aparece "O app foi atualizado; esta janela pode ser fechada"; no Windows, a mesma tela em poucos segundos (lá o hub não consegue avisar antes de sair). Reconectar sozinha ao hub novo ficou de fora (exigiria uma credencial que sobrevive ao reinício ou o token numa URL).
  - Subagente com tarefa própria: pedir um subagente que rode `sleep 60` com `run_in_background`; enquanto espera, o painel mostra "◔ Aguardando tarefa" em cima e o cabeçalho "agentes trabalhando (1)"; quando ele entrega, "Terminado" e o contador some em ~5 s. Um subagente comum continua indo para "Terminado". Notificação com várias tarefas juntas não foi vista nem testada.
  - Painel lateral: "Quebrar linhas" no código, lembrado depois de recarregar; cores em `.json`, `.yml`, `.py` com decorator e `.ts` com template string de várias linhas, nos dois temas; PDF no celular com os links em cima e dica própria.

- 0.6.8 (rodada em paralelo; specs em `docs/superpowers/specs/2026-11-27-*`; reiniciar o hub depois do `/reload-plugins` para ele carregar o código novo):
  - Tela da sessão: ⋮ → "Tela da sessão" mostra só a tela atual (sem a lista de quadros "Doodling…"), com espaços entre as palavras e o link do `/cc` como `[app link removed]`. Com a sessão pensando, "Atualizar" algumas vezes mostra sempre um único quadro. Linhas de até 200 colunas, rolando para o lado; dois temas.
  - `/status`, `/cost`, `/context`, `/usage`, `/help`, `/doctor` (só em segundo plano): aparecem na lista do `/`; enviar `/context` mostra "/context enviado…", o painel abre sozinho na tela da sessão e o resultado aparece em até ~6 s. **Risco**: `/status`, `/usage` e `/help` abrem um diálogo na sessão; depois deles, mandar uma mensagem comum e um `/rename x` e conferir que a sessão aceita (se travar, anotar qual comando; dá para voltar a bloquear ou o hub mandar Esc). Em sessão de terminal, continua bloqueado.
  - Abrir no terminal com o Ptyxis: ⋮ → "Abrir no terminal" abre uma janela do Ptyxis na pasta da sessão rodando `claude attach <id>`, sem a janela "(Falhou)". Se a pasta ou o `--new-window` derem problema, anotar (alternativa: `ptyxis -d <pasta> -- …`). Com gnome-terminal e Ptyxis instalados, abre o gnome-terminal (dá para inverter). Console do GNOME (`kgx`) não testado.
  - Agent bloqueado: pedir um subagente que o modo auto negue; o balão "Claude → …" fica apagado, com o selo "Não executado" e o motivo numa linha curta, sem recarregar; não conta em "agentes trabalhando". Dois temas e com fundo.
  - Painel de subagentes: os que rodam em cima ("Nenhum subagente rodando agora" se nenhum), os terminados desde a sua última mensagem logo abaixo, e "Histórico (N)" fechado com o resto; ▸/▾; voltar de um subagente mantém o Histórico aberto.
  - Respostas rápidas sugeridas: mandar a mesma mensagem curta 3 vezes (variando maiúsculas/pontuação); depois de até 10 min (cache do hub; ou reiniciar o hub), ⚡ mostra "Sugestões" com ela, "+" adiciona e "×" dispensa para sempre. Conferir se a primeira abertura do ⚡ demora.
  - Painel lateral: `src/hub/server.ts:100` citado abre o código rolado e destacado na linha 100; `docs/backlog.md:20` abre como fonte, sem linha abre formatado; um PDF (citado ou anexo) aparece no painel no computador ("Abrir numa nova aba" e "Baixar" também); com "Mostrar alterações dos arquivos" ligado, "Abrir no painel" ao lado de "Ver alterações" mostra o diff maior.
  - Exportar: ⋮ → "Exportar conversa" → "Markdown (.md)" baixa `<nome>-AAAA-MM-DD.md` (procurar no arquivo: nada de `127.0.0.1`, `token=`, `[AI Chat Center message` nem `key=`); "PDF" abre a impressão com página clara só com a conversa, também com o tema escuro e com fundo. Um hash git completo numa mensagem sai como `[redacted]` (mesmo filtro da tela).
  - Agrupar por projeto (⚙, desligado por padrão): grupos "pasta (n)", fixadas no topo, ▾/▸ lembrado depois de recarregar, grupo fechado mostra trabalhando/agentes/não lidas, a busca ignora os grupos; lista recolhida só com ícones fica sem grupos. Grupo fechado não mostra "esperando permissão/resposta": dizer se quer.

- 0.6.7 (rodada em paralelo; specs em `docs/superpowers/specs/2026-11-26-*`):
  - Janela maior: ✅ lembra o último tamanho (2026-11-27, `/cc` em outra sessão abriu no tamanho deixado). Falta: abrir sem tamanho guardado (tirar `windowSize` do `~/.ai-chat-center/config.json`) e ver se cresce para 1280×860. Com o Chrome aberto, `/cc` abre a janela e ela cresce para 1280×860 (ou o último tamanho); redimensionar e esperar 1 s grava `windowSize` em `~/.ai-chat-center/config.json`; maximizada não grava; F5 não muda o tamanho. Conferir no Windows e no macOS.
  - Contexto: ✅ ok no uso (2026-11-27). Pizza "◔ N%" na barra; balão com tokens, modelo, quanto falta e o último compact; com `usage on` o total passa a ser exato (1M numa sessão 1M); `/compact` derruba o percentual na hora; amarelo ≥80% e vermelho ≥90%; no celular o balão não sai da tela.
  - Respostas rápidas (⚡): escolher preenche o campo sem enviar; editar a lista e recarregar mantém.
  - Notificações do sistema: ✅ fim do turno com o app sem foco mostra a notificação no Linux (2026-11-27). Clicar no corpo da notificação abre a conversa ✅ (o botão "Configurações" é do Chrome). Pergunta ✅ (a notificação diz "Fez uma pergunta" e leva ao app, onde a pergunta aparece). Falta: permissão (numa sessão fora do modo auto), Windows e macOS. (Configurações, desligadas por padrão): fim do turno, pedido de permissão e pergunta, só com o app escondido ou sem foco; clicar abre a conversa. Linux, Windows e macOS/Safari.
  - Painel lateral: ✅ `.md` e imagem citados abrem no painel (2026-11-27); o autor quer usar o painel para mais coisas com o tempo (código, PDF e diff vieram na 0.6.8 e 0.6.9). Caminho de `.md` ou imagem citado vira link só se existir; painel abre à direita (tela cheia no celular), X/Esc fecham, links relativos e "Voltar"; anexo de imagem clicável. Imagens remotas nas mensagens agora mostram só o texto alternativo: confirmar se é o desejado.
  - Subagentes e "agentes trabalhando (N)": ✅ (2026-11-27) cabeçalho mostra "agents working (1)", a lista mostra o contador, o painel lista os subagentes com tipo, modelo, tempo, última ferramenta e Working/Finished. Achado: um `Agent` que o modo auto bloqueou ainda aparece na conversa como "Claude → Teste B…", como se tivesse sido lançado; mostrar como bloqueado (ou esconder) quando o resultado da ferramenta for um erro. Subagentes: clicar no estado do cabeçalho abre a lista (descrição, tipo, modelo, tempo, última ferramenta) e a transcrição de cada um.
  - "Agentes trabalhando (N)": lançar 2 subagentes em segundo plano e encerrar o turno; cabeçalho e lista mostram o estado; volta para "parada" em até ~5 s quando terminam; sessão morta não prende (no máximo 10 min).
  - Tela da sessão: ✅ abre pelo ⋮ e o filtro funciona: o link do `/cc` aparece como `[app link removed]`, sem 127.0.0.1 nem token (2026-11-27), mas o conteúdo vinha como quadros soltos da animação (corrigido na 0.6.8, ver o bloco 0.6.8). Outro achado em 2026-11-27: o app ainda **bloqueia** `/status` ("only shows its result on the session's screen, so the app would show nothing. Use it in a terminal"), regra da 0.6.0 de antes da tela da sessão existir. Liberados na 0.6.8 (ver o bloco 0.6.8). (⋮, só em segundo plano): depois de `/status`, o texto aparece sem link 127.0.0.1, sem token e sem a chave (`[app link removed]`/`[redacted]`); conferir a largura das linhas.
  - Parar / reiniciar / remover: ✅ aparentemente ok no teste do autor com uma sessão criada pelo "+" (2026-11-27). (⋮ em sessão de segundo plano viva) e "Limpar sessões paradas" nas configurações. Testar com uma sessão de teste criada pelo "+": parar (confirmação no menu), reiniciar (deve reconectar sozinha em até ~1 min, sem `/cc`; anotar se não), remover (some da lista e de `claude agents --json --all`).

- 0.6.6:
  - Atualização para todas as sessões: só vale a partir da 0.6.6 (as sessões abertas numa versão anterior não têm o código novo e ainda precisam de `/reload-plugins` uma vez). Na próxima atualização instalada pelo marketplace (0.6.7 ou maior), conferir que uma sessão aberta antes passa a mostrar a versão nova na barra sob o campo de mensagem depois do próximo turno, sem `/reload-plugins`. Um waiter já esperando continua no código antigo até o próximo evento. Com o plugin carregado da pasta do repositório (`plugin/`) nada muda: todas as sessões já leem os mesmos arquivos. Voltar para uma versão mais antiga não vale enquanto a pasta da mais nova existir no cache: apagar `~/.ai-chat-center/plugin.json` e a pasta da versão mais nova.
  - CPU do hub: com tudo parado (inclusive uma sessão em segundo plano com tarefa rodando depois do turno), conferir que o hub consulta o `claude agents` cerca de 2 vezes por minuto. A causa não foi confirmada ao vivo: se continuar em 6, medir de novo quem consulta (os waiters também consultam em alguns casos).
  - Busca na conversa: destaque amarelo em todas as ocorrências e laranja na atual, ↑/↓ rolando até ela; aberta a partir de um resultado da busca da lista, começa na ocorrência mais recente. Não acha texto dividido pela formatação (metade em negrito) nem o que está recolhido numa mensagem de agente.
  - Blocos de código com Copiar e Quebrar linhas; balão da mensagem "Claude → agente" sobre o fundo; cor do fundo no círculo das iniciais (lista e cabeçalho): conferir nos dois temas.

- 0.6.5: barra sob o campo de mensagem (chip de modelo · esforço com lista e submenu de esforço, modo, versão do plugin) em tela larga e no celular; o menu abre para cima sem sair da tela; sessão de terminal mostra o chip apagado com a dica ao passar o mouse.

- 0.6.3: diff escondido por padrão ("Mostrar alterações dos arquivos" nas configurações liga); numa sessão criada pelo "+", escolher modelo e esforço logo de cara e conferir que são aplicados quando o primeiro `/cc` termina (sem erro 409 entre `/model` e `/effort`); CI do Windows deve passar depois do push.

- 0.6.2 (rodada em paralelo, specs e roteiros em `docs/testing/background-sessions.md`):
  - Pergunta esperando numa sessão em segundo plano: conferir que o `claude agents` mostra `waiting` durante o diálogo e que o aviso aparece (com e sem `answers on`).
  - Abrir no terminal (menu ⋮ e aviso): Linux (qual terminal abre; o `-e` do `x-terminal-emulator`), macOS (o `.command` no Terminal com o PATH do shell de login), Windows (`wt -d .` e, sem `wt`, o `cmd start`). Conferir também dois `claude attach` ao mesmo tempo: o do terminal aberto e o que o hub usa por ~2 s ao mandar um comando `/…`.
  - Nova sessão em qualquer pasta: navegador de pastas e caminho colado; numa pasta nunca aberta no Claude Code, ver o texto real do erro de confiança do `claude --bg` e se o app mostra a mensagem clara (ou se o `--bg` trava e cai no limite de 60 s). Decisão pendente do autor: avisar antes lendo `~/.claude.json` (`hasTrustDialogAccepted`) ou deixar como está.
  - Botões de segundo plano desativados numa sessão de terminal, e a linha de aviso ao digitar `/`.
  - Versões: versão do app nas configurações; "plugin X" e "Claude Code X" no cabeçalho; destaque de versão antiga numa sessão aberta antes de atualizar o plugin.
  - Título numa linha só, com reticências numa lista estreita. No print de 2026-11-25 aparece "AI Chat C…" mesmo com a lista larga: o nome inteiro deveria caber (fonte um pouco menor ou menos espaço entre os botões +, ⚙ e ▢).
  - Recap: cartão "Resumo" numa conversa com `away_summary`, nos dois temas.
  - Diff: "Ver alterações" em Edit/MultiEdit/Write, rolagem, cores nos dois temas, e o peso de abrir uma conversa grande com muitas edições (cada ação leva até 400 linhas).

- 0.6.1, app sem Chrome: no macOS só com Safari, o `/cc` abre o app numa aba do Safari e mostra a dica "Arquivo > Adicionar ao Dock"; a janela criada pelo Dock deve trocar o código `#pair=` sozinha. Testar também com o Chrome em `~/Applications`. No Windows sem Chrome nem Edge, conferir que o `rundll32` abre a aba com o `#pair=` (o fragmento não pode se perder). Uma aba aberta conta como janela: o `/cc` seguinte não abre outra. O Safari pode suspender uma aba em segundo plano por muito tempo; se ela parar de avisar o hub por 150 s, o `/cc` abre uma aba nova.

- Atalho no macOS: ainda não testado; o autor está procurando alguém com Mac (`docs/testing/launcher-windows-macos.md`).
- Fundo por conversa: ok por enquanto; rever cores e véu (76%) com calma nos dois temas.

- 0.5.0, sessões em segundo plano: retomar pelo app e comandos `/…` (`docs/testing/background-sessions.md`). Comandos no Windows ficam para depois (sem `script`; o node-pty traz ~30 MB); macOS não testado.

- 0.6.0 (`docs/superpowers/specs/2026-11-25-app-batch-design.md`):
  - Nova sessão pelo app: testada ao vivo pelo hub do worktree; falta testar pelo botão "+" no app.
  - Lista de comandos ao digitar `/`: conferir se os comandos marcados como "rodam pelo app" rodam mesmo, um por um.
  - Aviso de comando terminado: conferir com um `/compact` real.
  - Trocar modelo e esforço: o Claude Code também salva a escolha como padrão das novas sessões. No teste ao vivo, o modelo padrão foi devolvido para `opus`, mas o esforço padrão ficou `high` (o valor anterior não era conhecido): conferir `effortLevel` no `~/.claude/settings.json`. Avaliar se o hub deve devolver o padrão anterior depois de trocar.
  - Busca: conferir a velocidade com transcrições grandes (uma tem 9 MB).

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
