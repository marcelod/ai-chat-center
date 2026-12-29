# Conferência a cada versão nova do Claude Code

O app mostra o que o Claude Code grava e responde. Quando a Anthropic muda um formato, o app pode quebrar sem erro nenhum. Rode este roteiro a cada versão nova (`claude --version`).

## 1. Automático

- `npm test`. O teste `test/hub/claudeCodeFixtures.test.ts` lê as amostras reais anonimizadas de `test/fixtures/claude-code/<versão>/` com os parsers do app. Hoje são estas amostras:
  - `claude agents --json` e `--json --all`, da 2.1.337;
  - a transcrição com `queued_command` (prompt e `task-notification`), `promptSource: "suggestion_accepted"`, mensagem do app, pergunta, recap, compactação e Esc, da 2.1.336;
  - `jobs/<id>/state.json` com `suggestedReply`, da 2.1.336;
  - `/model`, `/effort` e erro de API, da 2.1.332.
  - o `effort` gravado em cada resposta: depois do Shift+↑, num turno com `ultrathink` (marcado por `ultrathink_effort`) e o `/effort max`, da 2.1.355;
  - as telas de `claude attach` paradas no prompt em cada modo (rodapé `⏸ manual mode on`, `⏵⏵ accept edits on`…), com texto digitado, com a lista de comandos e com a ajuda aberta, da 2.1.347 (`mode-screens/`, lidas em `test/hub/permissionMode.test.ts`). Se o rodapé ou a caixa do prompt mudarem, a troca de modo pelo app para sem apertar nada; capture as telas de novo numa sessão de teste sem `/cc`.
  - a pergunta paralela (`/btw`), da 2.1.355 (`side-question/`, lida em `test/hub/sideScreen.test.ts` e `test/hub/sideQuestions.test.ts`): as telas do painel lateral e do painel antigo (o que aparece com o plugin embutido `cc-plugin-btw` desligado), a linha `state:kept` da transcrição e o que o hook `SubagentStop` recebe.
  - as skills e o agente da sessão (`transcript-skills*.jsonl`, lidas em `test/hub/skills.test.ts`): só `attributionSkill`, da 2.1.341; `invokedSkill` de uma skill digitada e de uma chamada pelo Claude, `agent-setting`, compactação (`invoked_skills`), `/clear` e a cópia feita ao retomar, da 2.1.358. Se um desses campos mudar, a etiqueta some sem erro.
- Amostras novas: copie linhas de uma sessão de teste da versão nova para uma pasta `test/fixtures/claude-code/<versão>/`. Mantenha as chaves, os tipos e os valores de estrutura (`type`, `subtype`, `commandMode`, `promptSource`, `version`, modelo, `kind`, `status`, `state`, `tempo`). Troque todo o resto por valores neutros: ids por `00000000-0000-4000-8000-…`, bgIds por `a000000N`, horários por `2026-01-15T10:MM`, pastas por `/home/user/project`, textos por frases de exemplo e `CLAUDE_BG_SESSION_CREDENTIAL` por `redacted`. Nada de nomes, caminhos, prompts, tokens, chaves ou links das suas sessões. Leia cada byte antes do commit e acrescente o que o app deve ler da amostra ao teste.

## 2. Ao vivo

Use uma sessão de teste e remova-a no fim (`claude rm`). Não cole a saída de `claude logs`, nem a tela da sessão, em chat ou em arquivo: ela traz o link do `/cc` com o token.

- **`claude agents --json`:** os campos `kind`, `status` (idle/busy), `state` (done/working/blocked), `pid` e `id` continuam lá. No app, o painel geral mostra as sessões em segundo plano, a presença e o "Precisa de você".
- **Transcrição:** um prompt digitado com o Claude ocupado aparece uma vez só (`queued_command`), e uma mensagem "enviar agora" chega no meio do turno (`task-notification`). Uma sugestão aceita com Tab mostra a marca de sugestão. `/model` e `/effort` trocam o modelo e o esforço no cabeçalho na hora; o Shift+↑/↓ do terminal aparece na resposta seguinte (campo `effort` de cada resposta).
- **Hooks:** a entrega com `asyncRewake` no meio do turno, a saída 2 do waiter, e os hooks `SessionStart`, `Stop` e `UserPromptSubmit`.
- **Sugestão:** o módulo `prompt.suggest` (interface "early access") ainda roda, e `~/.claude/jobs/<id>/state.json` ainda tem `suggestedReply` e `tempo`.
- **Tela da sessão:** `claude logs` e `claude attach` mostram a tela, os comandos digitados pelo app chegam e "Conectar" funciona. O link com o token não aparece no app.
- **Pergunta paralela:** `/btw` pelo modo chat, com o Claude parado e trabalhando: a resposta chega inteira, o painel fecha sozinho na sessão (`ctrl+x x`, ou espaço no painel antigo) e o turno continua.
- **Modo terminal:** o rodapé da visão de agentes ("enter to return · space to reply", `AGENT_VIEW_RE` em `src/hub/terminalScreen.ts`), as teclas que a abrem (← duas vezes, Ctrl+C duas vezes), o `claude attach` que vira `claude agents` em `/proc/<pid>/cmdline`, e o Ctrl+Z que fecha o attach.
- **Comandos:** `claude --bg`, `--resume`, `stop`, `respawn` e `rm` pelo app.
- **Formato novo:** se uma conversa conectada aparecer com o aviso de que a transcrição está num formato que o app não reconhece, guarde uma amostra anonimizada e ajuste o parser.

Anote a versão conferida e o que mudou em `docs/backlog.md`.
