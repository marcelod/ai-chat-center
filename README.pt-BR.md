<p align="center"><img src="assets/brand/logo.svg" width="112" alt="AI Chat Center"></p>

<h1 align="center">AI Chat Center</h1>

<p align="center">Acompanhe e responda às suas sessões do Claude Code numa só janela de chat.<br>
<a href="README.md">English</a> · <a href="CHANGELOG.md">Changelog (em inglês)</a></p>

Um plugin do Claude Code com um pequeno app web local, no estilo do WhatsApp. Fique de olho em tarefas longas, responda quando o Claude terminar e inicie ou retome sessões sem abrir um terminal. Tudo roda no seu computador.

## Recursos

- **Todas as sessões conectadas numa janela:** mensagens, respostas, as ações que o Claude executou e os agentes com quem ele conversou.
- **Mensagens enquanto o Claude trabalha** esperam numa fila e são entregues no fim do turno, ou na hora com "Enviar agora".
- **Estado de cada sessão** (trabalhando, parada, esperando você), um painel geral e notificações do navegador opcionais.
- **Sessões em segundo plano:** inicie, retome, pare e remova, rode comandos `/`, troque modelo e esforço.
- **Modo terminal:** a tela de verdade do Claude Code de uma sessão em segundo plano dentro do app (veja abaixo).
- **Agendamentos:** tarefas que o Claude roda neste computador todo dia, em dias da semana escolhidos ou uma vez por mês, cada execução guardada como uma conversa (veja abaixo).
- **Celular no mesmo Wi-Fi:** o app num celular pareado, por HTTPS com o certificado próprio deste computador, com notificações quando o app está fechado (veja abaixo).
- **Painel lateral:** os arquivos que o Claude cita, a pasta da sessão, os subagentes dela e a tela do terminal.
- **Responda às perguntas de múltipla escolha** pelo app (opcional), anexe arquivos e imagens, use respostas rápidas.
- **Busque, exporte** (Markdown ou PDF), renomeie, fixe, agrupe por projeto, escolha um tema e dê um fundo a cada conversa (cor, degradê, imagem ou uma cena que muda conforme o contexto enche: um clima que vira tempestade, uma cidade que termina numa invasão alienígena, uma mesa que vira bagunça, um aquário cujos peixes mostram o que o Claude está fazendo, um escritório ou uma mina). As cenas também põem um trabalhador para cada subagente trabalhando, esvaziam um recurso com o seu uso de 5 horas e reagem à compactação, ao modelo, a uma pergunta esperando, ao cache frio e às mensagens na fila; **Configurações → Cenas** escolhe o que move cada cena, os limites dos estágios e as reações (guardado no navegador).
- Em inglês e português do Brasil.

## Requisitos

- **Claude Code 2.1.139 ou mais novo** (as sessões em segundo plano usam `claude --bg`, `claude agents` e `claude attach`).
- **Node.js 18 ou mais novo no PATH que o Claude Code enxerga.** Sem ele, todo prompt mostra um erro de hook. No Windows, o instalador nativo do Claude Code não instala o Node: instale (`winget install OpenJS.NodeJS.LTS`) e depois reabra todos os terminais e editores.
- **Um navegador** (Safari 16.4 ou mais novo, ou qualquer navegador atual). Chrome, Chromium ou Edge abrem o app numa janela própria; os outros abrem uma aba.

## Instalação

No Claude Code:

```
/plugin marketplace add marcelod/ai-chat-center
/plugin install ai-chat-center@ai-chat-center
```

Depois ligue a atualização automática: `/plugin` → **Marketplaces** → **ai-chat-center** → ative o auto-update. Assim o Claude Code baixa as versões novas sozinho ao iniciar (o `/cc` lembra enquanto ela estiver desligada). Digite `/cc` numa sessão.

## Atualização

Com a atualização automática ligada, a versão nova é baixada quando o Claude Code inicia. Sem ela, rode `claude plugin marketplace update ai-chat-center` e depois `claude plugin update ai-chat-center@ai-chat-center` num terminal.

As sessões abertas ficam na versão antiga até recarregarem: o app mostra a versão do plugin delas em amarelo, com um botão **Atualizar**. Ele atualiza o plugin e digita `/reload-plugins` nas sessões em segundo plano paradas; numa sessão de terminal, digite `/reload-plugins` você mesmo. O hub é trocado na próxima mensagem de uma sessão conectada. Com `window off`, rode `/cc` para ter um link novo para a sua aba.

O app também avisa quando há uma versão nova, com um botão **Atualizar**.

## Uso

O `/cc` conecta a sessão e abre o app. O link do app aparece no terminal; o Claude nunca o repete.

| Comando | O que faz |
| --- | --- |
| `/cc` | Conecta (ou reconecta) a sessão e abre o app. |
| `/ai-chat-center:cc off` | Desconecta a sessão. As mensagens ainda não entregues são descartadas. |
| `/ai-chat-center:cc answers on` / `off` | Deixa o app responder às perguntas de múltipla escolha do Claude, inclusive confirmações. Desligado por padrão. |
| `/ai-chat-center:cc window on` / `off` | Abre o app numa janela própria a cada `/cc`. Ligado por padrão. |
| `/ai-chat-center:cc usage on` / `off` | Mostra o seu uso de 5 horas no app (envolve a sua status line); o percentual de contexto passa a usar o ponto de compactação exato que o Claude Code informa, o aviso de cache frio usa o estado do cache que ele informa, e os fundos de cena mostram o seu recurso de 5 horas (o cofrinho, o pote de ração, a garrafa de café…). |
| `/ai-chat-center:cc terminal on` / `off` | Libera o modo terminal. Ligado por padrão. |
| `/ai-chat-center:cc updates on` / `off` | Procura versão nova uma vez por dia e mostra no app. Ligado por padrão. |
| `/ai-chat-center:cc phone on` / `off` | Deixa celulares pareados nesta rede abrirem o app (veja abaixo). Desligado por padrão. |

Essas configurações valem para todas as sessões, e só um comando digitado no terminal as muda. Digite os comandos com argumentos com o nome completo, `/ai-chat-center:cc`: digitado à mão, `/cc off` pode responder "Unknown command".

### Sessões em segundo plano

As sessões iniciadas pelo botão **+** do app, ou retomadas por ele, rodam como sessões em segundo plano do Claude Code (`claude --bg`). O app consegue rodar comandos `/` nelas, trocar o modelo e o esforço e abri-las num terminal pelo menu ⋮. Uma sessão que você abriu num terminal só recebe mensagens: digite os comandos `/` no terminal dela. Como no Claude Code, `/model` e `/effort` pelo app também viram o padrão das novas sessões (`~/.claude/settings.json`).

Novas sessões podem começar em qualquer pasta dentro da sua pasta pessoal; uma pasta que você nunca abriu no Claude Code precisa ser confiável antes (rode `claude` nela uma vez). Numa pasta git, uma sessão nova pode rodar isolada num worktree próprio; remover essa sessão também apaga o worktree dela. Uma sessão nova também pode começar de um modelo: um dos seus agentes do Claude Code (`~/.claude/agents` ou o `.claude/agents` da pasta) ou uma skill (`~/.claude/skills` ou o `.claude/skills` da pasta), que o app digita como `/<nome>` assim que a sessão conecta (ainda não no Windows).

### Agendamentos

O despertador ao lado do botão do painel geral abre **Agendamentos**. Um agendamento é uma tarefa (o que o Claude deve fazer), uma pasta, quando roda (todo dia, em dias da semana escolhidos ou num dia do mês, num horário), o modelo e o esforço, e um de dois modos de permissão: **Automático** (o Claude Code aprova sozinho o que for seguro e para no que for arriscado) ou **Pergunta tudo**. "Configurar com o Claude em vez disso" deixa você descrever a tarefa numa conversa; o Claude só preenche um rascunho, e você confirma como no formulário.

- Cada execução é uma nova sessão em segundo plano que recebe a tarefa como primeira mensagem. A conversa dela aparece só em Agendamentos, com uma notificação quando termina, falha ou espera você (com as notificações do app ligadas). Uma execução para no tempo máximo (30 minutos por padrão); as últimas 32 execuções ficam guardadas (até 200), e as mais antigas são removidas com as sessões delas.
- O agendador do computador (timer do systemd do usuário ou cron no Linux, launchd no macOS, Agendador de Tarefas no Windows) abre o AI Chat Center uns minutos antes de cada execução; nada mais roda por ele. Uma execução perdida com o computador desligado é perguntada quando o app abre, e fica registrada de qualquer jeito.
- Agendamentos não podem usar a pasta pessoal (o Claude Code não aceita sessões em segundo plano nela), e a pasta precisa ser confiável no Claude Code antes.

### Modo terminal

A conversa de uma sessão em segundo plano tem dois ícones no cabeçalho: chat e terminal (`/ai-chat-center:cc terminal off` os tira). No modo terminal, o meio do app é a tela de verdade do Claude Code daquela sessão, e cada tecla vai direto para ela: aprovações, Esc, Tab e todos os comandos `/` funcionam como num terminal.

- Só sessões em segundo plano, no Linux e no macOS. No máximo dois terminais ficam abertos; trocar de conversa fecha o anterior.
- Numa sessão que você abriu numa janela de terminal, o ícone do terminal oferece reabri-la em segundo plano depois que você fechar essa janela.
- Só o token e as chaves aparecem mascarados (••••); endereços e comandos aparecem como são. A visão de agentes (que lista todas as sessões) nunca chega ao app.

### Celular no mesmo Wi-Fi

O `/ai-chat-center:cc phone on` abre uma segunda porta, só HTTPS (7800), na rede local deste computador; **⚙ → Celular** no app mostra então um QR code e um código curto para parear um celular, e este computador pede para você permitir cada celular novo. O celular abre o mesmo app, sem o que fica no computador: modo terminal, pedidos de permissão, sessões novas, Retomar, Agendamentos, Arquivos, a tela da sessão e `/model` ou `/effort`.

- **Instale o certificado deste computador no celular uma vez** (o celular mostra os passos; no Android fica em Configurações → Criptografia e credenciais). Sem ele o celular não pareia. Compare a impressão digital com a de ⚙ → Celular e pareie em casa, não num Wi-Fi público.
- Cada celular ganha um acesso próprio, que acaba depois de 30 dias sem uso (180 dias no total) e pode ser revogado em ⚙ → Celular; o celular também pode esquecer o computador. Só entram endereços privados da rede onde você digitou `phone on`. O computador reconhece essa rede pela faixa de endereços e pelo roteador: em outra rede (mesmo com os mesmos endereços) o acesso fica pausado até você digitar lá; se não der para ler o roteador, ele pausa sempre que o computador sai da rede.
- O AI Chat Center continua parando depois de 2 horas sem uso: aí digite `/cc` numa sessão no computador. Se o celular não conectar, veja a ajuda do firewall em ⚙ → Celular. No Windows é experimental. No iPhone, as notificações precisam do app adicionado à Tela de Início.

## Como funciona

O `/cc` inicia um servidor local, o **hub**, em 127.0.0.1. Ele lê as transcrições que o Claude Code já grava, pergunta ao `claude agents` o estado de cada sessão e envia as mudanças ao app. Uma mensagem que você manda pelo app é assinada pelo hub e colocada na caixa de entrada da sessão em `~/.ai-chat-center`. Um pequeno processo por sessão, o **waiter**, confere a assinatura e entrega a mensagem ao Claude no fim do turno, como se você a tivesse digitado.

Os hooks do plugin estão em `src/hooks/`, o hub em `src/hub/` e o app React em `ui/`. Não há banco de dados nem serviço na nuvem. Os detalhes para quem contribui estão no [CLAUDE.md](CLAUDE.md) (em inglês).

## Privacidade e confiança

Tudo fica no seu computador: o hub só escuta em 127.0.0.1 (e, com o acesso pelo celular ligado, na porta HTTPS dele para celulares pareados na sua rede) e o plugin não lê credenciais. Ele só usa a rede para procurar versão nova, uma vez por dia: instalado do GitHub, o hub baixa o pequeno `plugin.json` do plugin no GitHub (raw.githubusercontent.com), sem credenciais e sem nada sobre as suas sessões; instalado de uma pasta do plugin, ele roda um `git fetch` do branch que essa pasta segue, que só usa as suas credenciais do git se o remoto pedir. `/ai-chat-center:cc updates off` (ou `AI_CHAT_CENTER_NO_UPDATE_CHECK=1`) desliga. O botão **Atualizar** roda `claude plugin marketplace update` e `claude plugin update`, então o Claude Code busca o plugin no GitHub, como o `/plugin` faz; numa pasta do plugin, ele roda `git fetch` e avança o branch dela (fast-forward), só sem alterações não commitadas e sem commits locais.

- **Mensagens do app têm a mesma autoridade que digitar no terminal**, com as mesmas regras de permissão, exceto que nunca respondem a algo que o Claude perguntou no terminal (um pedido de permissão, "posso continuar?"). Isso depende do comportamento do modelo: se uma versão futura recusar mensagens do app, digite o pedido no terminal.
- **O link do app leva um token.** Ele muda a cada início do hub e sai da barra de endereço quando o app carrega. O Claude Code o grava na transcrição da sessão, então uma transcrição exportada o leva até o hub reiniciar.
- **As mensagens são assinadas** com um segredo criado uma vez por instalação, e o waiter só entrega as válidas. Uma chave por conexão permite ao Claude distinguir uma mensagem real do app de um texto que só se parece com uma.
- **Um agendamento roda código depois, sozinho.** Salvar um pede confirmação; os agendamentos são assinados com o segredo da instalação e guardados em `~/.ai-chat-center/schedules`, e um que foi alterado fora do app nunca roda. O registro no agendador do sistema só guarda o caminho de um pequeno script que acorda o app e o id do agendamento. "Configurar com o Claude" roda o Claude Code no modo de impressão sem ferramentas, então ele só consegue escrever o rascunho.
- **O modo terminal é o teclado:** nele, o app consegue aprovar permissões e rodar tudo o que a sessão roda. Ele vem ligado; só `/ai-chat-center:cc terminal off` ou `on`, digitado num terminal, muda isso, nunca o app.
- **Um celular pareado é um teclado remoto** de todas as sessões conectadas: uma mensagem dele roda com o modo de permissão da sessão. O acesso pelo celular vem desligado, só liga com `/ai-chat-center:cc phone on` digitado numa sessão, e o token do hub nunca vale pela rede. A autoridade certificadora dele vale só para o nome `.local` deste computador e endereços privados; as chaves ficam em `~/.ai-chat-center/tls`, e o acesso de cada celular fica guardado ali só como hash.
- **As notificações no celular** com o app fechado passam pelo serviço de push do celular (Google, Apple ou Mozilla): ele vê que uma notificação foi para o celular, quando e o tamanho, nunca o conteúdo, que vai cifrado e leva só o nome da sessão e uma frase fixa.
- **Recomendado:** acrescente `"Read(~/.ai-chat-center/**)"` e `"Edit(~/.ai-chat-center/**)"` em `permissions.deny` no `~/.claude/settings.json`.

## Limitações

- Pedidos de permissão são aprovados no terminal ou no modo terminal, não no modo chat.
- Uma pergunta de múltipla escolha de um turno que você começou no terminal é respondida no terminal.
- As mensagens do app esperam o fim do turno (a não ser com "Enviar agora"). Depois de mais de 24 horas com a sessão parada, elas esperam o próximo turno dela.
- Depois de um `/compact`, o Claude pode esquecer a conexão: rode `/cc` de novo.
- Comandos `/`, a tela da sessão e o modo terminal ainda não funcionam no Windows, e lá uma sessão não pode começar numa pasta de rede.
- Agendamentos no Windows (Agendador de Tarefas) são experimentais: ainda não foram testados numa máquina de verdade. As execuções precisam do computador ligado e acordado; no Linux, o timer do systemd do usuário só funciona com a sua sessão de usuário aberta (ou com lingering ligado).
- O app só é acessível deste computador e de celulares pareados na mesma rede, não de outros lugares (para isso, veja o Remote Control do Claude Code). Por enquanto, só para o Claude Code.

## Solução de problemas

- **O app não alcança o hub:** digite `/cc` em qualquer sessão.
- **Todo prompt mostra um erro de hook:** falta o Node.js no PATH do Claude Code.
- **Porta:** 127.0.0.1:7777, ou a próxima livre até a 7787. `AI_CHAT_CENTER_PORT` muda a primeira.
- **Estado e logs:** `~/.ai-chat-center` e a pasta `logs/` dele (`AI_CHAT_CENTER_HOME` muda o lugar).
- **Parar o hub:** apague `~/.ai-chat-center/hub.json`; ele sai em até um minuto.

## Desinstalação

1. Se você usou `usage on`, rode `/ai-chat-center:cc usage off`. Apague os seus agendamentos no app (isso remove os registros deles no agendador do sistema).
2. `/plugin uninstall ai-chat-center@ai-chat-center` e depois `/plugin marketplace remove ai-chat-center`.
3. Apague `~/.ai-chat-center` (no Windows: `Remove-Item -Recurse -Force "$HOME\.ai-chat-center"`).
4. No Linux, depois de `window on`, apague também `~/.local/share/applications/ai-chat-center.desktop`.
5. Se você pareou celulares, tire o certificado deste computador de cada um (Android: Configurações → Criptografia e credenciais → Credenciais do usuário; iPhone: Ajustes → Geral → VPN e Gerenciamento de Dispositivos).

## Desenvolvimento

Precisa do Node.js `^22.22.2 || >=24.15`.

```
npm install
npm test            # hub, hooks e core
npm -w ui test      # app web
npm run build       # empacota o plugin em plugin/dist (vai no commit)
```

Para testar mudanças, adicione o clone como marketplace (`/plugin marketplace add /caminho/para/ai-chat-center`) e rode `/reload-plugins` depois de cada build.

## Lançamento de versão

Suba a versão em `package.json`, `ui/package.json`, `plugin/.claude-plugin/plugin.json` e `src/core/version.ts`, acrescente a entrada dela no [CHANGELOG.md](CHANGELOG.md), rode `npm run build` e faça o commit do `plugin/dist`. Depois siga o [docs/testing/release-checklist.md](docs/testing/release-checklist.md) e crie a tag `vX.Y.Z`. As cópias instaladas só atualizam quando a versão muda.

## Licença

MIT. Veja [LICENSE](LICENSE) e [plugin/THIRD-PARTY-NOTICES.md](plugin/THIRD-PARTY-NOTICES.md). Projeto independente, sem vínculo com a Anthropic nem endosso dela.
