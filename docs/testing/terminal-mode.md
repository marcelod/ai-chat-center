# Modo terminal: roteiro de teste ao vivo (0.8.0)

Spec: `docs/superpowers/specs/2026-12-03-terminal-mode-design.md`. Desenho: https://claude.ai/artifact/EsJ5EsuaQEgswTBBCUfo8R

Use uma sessão em segundo plano descartável (ex.: `claude --bg -n tm-teste --model haiku "oi"` numa pasta confiável) e remova no fim (`claude stop <id>`, `claude rm <id>`). Para isolar do uso diário: `AI_CHAT_CENTER_HOME` e `AI_CHAT_CENTER_PORT` (ver `release-checklist.md`).

Já conferido pela sessão de dev (2026-12-04, Claude Code 2.1.336, Linux): primeira tela em ~25 ms; eco das teclas; redimensionar; ← duas vezes no prompt vazio abre a visão de agentes no Claude Code, o hub a bloqueia e reabre a sessão sem deixar o rodapé da lista chegar ao app; Ctrl+Z fecha o attach ("exited"); nenhum `script`/`claude attach` sobra depois de fechar.

1. **Ligar:** digite `/ai-chat-center:cc terminal on` numa sessão. Abra uma conversa em segundo plano: aparecem os dois ícones no cabeçalho (balão e prompt). Numa sessão aberta numa janela de terminal, o ícone de terminal fica apagado, com a dica ao passar o mouse.
2. **Entrar:** clique no ícone de terminal. A tela do Claude Code aparece em menos de meio segundo, com o selo "terminal aberto". Some a busca, o campo de mensagem e os botões de modelo/esforço.
3. **Digitar:** escreva no prompt (eco imediato), Enter manda. Durante um turno, Esc interrompe. Tab aceita a sugestão em cinza.
4. **Aprovar:** peça um comando Bash que precise de permissão e responda pelo app (1, 2 ou 3).
5. **Comandos com `/`:** `/model`, `/effort`, `/context`, `/compact`, `/status` funcionam como no terminal. `/exit` e `/quit` (desde a 0.8.6): o app volta para o chat e a sessão continua em segundo plano; no `claude attach` eles levam à visão de agentes, que o hub não mostra (visto pelo autor em 2026-12-04 na 0.8.5: parecia não fazer nada, porque o hub reabria a sessão). Conferir à parte: `/clear` e `/resume` de outra conversa (a lista acompanha a conversa nova?).
6. **Rolar:** uma resposta longa rola com a roda do mouse e com PgUp/PgDn. Cores, emojis e acentos certos, nos temas claro e escuro, e numa conversa com fundo.
7. **Tamanho:** redimensione a janela: a tela redesenha. Abra a mesma sessão num terminal de verdade (`claude attach <id>`): os dois espelham; ao voltar o foco para o app, ele retoma o tamanho dele.
8. **Visão de agentes:** ← duas vezes no prompt vazio e Ctrl+C duas vezes: o app nunca mostra a lista de sessões; aparece o aviso e a sessão volta. Repita com a janela estreita (celular ou painel de ~30 colunas), e veja se algum pedaço da lista pisca antes do aviso.
9. **Segredos:** digite `/cc` de novo nessa sessão (mostra o link) e role até ele: o endereço aparece, mas o valor do token fica •••• (também quando o link quebra de linha); nenhum token ou chave aparece, nem um pedaço deles numa tabela, entre aspas ou cortado com `…`. Com o terminal aberto, rode `/cc` em outra sessão: a chave nova também sai mascarada. Copie a tela e cole em outro lugar: mascarado. Peça ao Claude um comando com endereço local (ex.: `curl -s http://localhost:4000/graphql`): aparece inteiro.
10. **Fila:** com uma mensagem do app na fila, clicar no terminal mostra o aviso antes; "Abrir terminal" segue.
11. **Fechar:** troque de conversa e volte: o terminal fecha e reabre (`ps -eo args | grep "claude attach"` sem sobras). Pare o hub com um terminal aberto: nada sobra. Mate o attach: o app mostra "Reconectar" e a sessão continua.
12. **Desligar:** `/ai-chat-center:cc terminal off` com um terminal aberto: em até 2 s ele fecha com "O modo terminal foi desligado". Recarregar o app: os ícones somem. O app não consegue ligar sozinho (um `PUT /api/config` com `terminalMode` é ignorado).
13. **Custo:** com um terminal aberto e uma resposta em andamento, `ps -o rss,pcpu` no hub e no `claude attach` (esperado: ~55 MB privados no attach, poucos % de um núcleo).
