// The demo's invented content: projects, conversations and what the fake sessions do when the app sends them
// something. English and Brazilian Portuguese (T(en, pt)). Every name, path and conversation here is made up.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const MIN = 60_000;

export function scenario(lang) {
  const T = (en, pt) => (lang === 'pt-BR' ? pt : en);
  const P = (name) => `/home/dev/projects/${name}`;

  // ---- weather-api: the hero conversation ------------------------------------------------------------------------
  const weather = {
    key: 'weather',
    name: 'weather-api',
    cwd: P('weather-api'),
    branch: 'feat/forecast-cache',
    startedAgo: 95 * MIN,
    history(t, c) {
      let at = Date.now() - 80 * MIN;
      const step = (s) => (at += s * 1000);
      t.user(T('The /forecast endpoint gets slow under load. Can you add caching to it?', 'O endpoint /forecast fica lento sob carga. Dá para colocar cache nele?'), step(0));
      t.tool('Grep', { pattern: 'fetchForecast', path: 'src' }, 'src/routes/forecast.ts:14\nsrc/services/provider.ts:31', step(8));
      t.tool('Read', { file_path: `${P('weather-api')}/src/routes/forecast.ts` }, 'import { fetchForecast } from "../services/provider";\n…', step(4));
      t.tool('Read', { file_path: `${P('weather-api')}/src/services/provider.ts` }, 'export async function fetchForecast(city: string) {…}', step(3));
      t.say(
        T(
          'Every request goes straight to the upstream provider, which takes 300–900 ms. I\'ll add a small in-memory cache keyed by city, with a 10 minute TTL, so repeated requests are answered locally.',
          'Toda requisição vai direto ao provedor externo, que leva de 300 a 900 ms. Vou colocar um cache em memória por cidade, com validade de 10 minutos, para que pedidos repetidos sejam respondidos localmente.',
        ),
        step(9),
      );
      t.tool(
        'Write',
        { file_path: `${P('weather-api')}/src/cache.ts`, content: 'export class TtlCache<T> {\n  private items = new Map<string, { value: T; expires: number }>();\n  constructor(private ttlMs: number) {}\n  get(key: string) {\n    const hit = this.items.get(key);\n    if (!hit || hit.expires < Date.now()) return undefined;\n    return hit.value;\n  }\n  set(key: string, value: T) {\n    this.items.set(key, { value, expires: Date.now() + this.ttlMs });\n  }\n}\n' },
        'File created successfully',
        step(14),
      );
      t.tool(
        'Edit',
        {
          file_path: `${P('weather-api')}/src/routes/forecast.ts`,
          old_string: '  const data = await fetchForecast(city);\n  res.json(data);',
          new_string: '  const cached = cache.get(city);\n  if (cached) return res.json(cached);\n  const data = await fetchForecast(city);\n  cache.set(city, data);\n  res.json(data);',
        },
        'The file has been updated successfully.',
        step(10),
      );
      t.tool('Bash', { command: 'npm test', description: T('Run the test suite', 'Roda os testes') }, ' ✓ test/forecast.test.ts (9 tests) 412ms\n ✓ test/cities.test.ts (15 tests) 188ms\n\n Test Files  2 passed (2)\n      Tests  24 passed (24)', step(12));
      t.say(
        T(
          'Done. `/forecast` now answers repeated requests from a cache:\n\n```ts\nconst cache = new TtlCache<Forecast>(10 * 60_000);\n\nrouter.get("/forecast", async (req, res) => {\n  const city = normalizeCity(req.query.city);\n  const cached = cache.get(city);\n  if (cached) return res.json(cached);\n  const data = await fetchForecast(city);\n  cache.set(city, data);\n  res.json(data);\n});\n```\n\nAll 24 tests pass. The cache lives in the process, so each instance keeps its own copy; that is fine for one or two instances.',
          'Pronto. O `/forecast` agora responde pedidos repetidos pelo cache:\n\n```ts\nconst cache = new TtlCache<Forecast>(10 * 60_000);\n\nrouter.get("/forecast", async (req, res) => {\n  const city = normalizeCity(req.query.city);\n  const cached = cache.get(city);\n  if (cached) return res.json(cached);\n  const data = await fetchForecast(city);\n  cache.set(city, data);\n  res.json(data);\n});\n```\n\nOs 24 testes passam. O cache fica no processo, então cada instância tem sua cópia; para uma ou duas instâncias está ótimo.',
        ),
        step(10),
      );
      at = Date.now() - 22 * MIN;
      t.appMessage(c.app(T('Nice! How does it do in the load test?', 'Ótimo! Como ficou no teste de carga?')), step(0));
      t.tool('Bash', { command: 'npm run loadtest -- --duration 60s', description: T('Run the load test', 'Roda o teste de carga') }, 'Running 60s test @ http://localhost:3000/forecast\n  200 connections\n  Requests/sec: 2318.4\n  Latency p50 18ms  p95 61ms', step(75));
      t.say(
        T(
          'Same 60 s run, 200 connections, before and after the cache:\n\n| Metric | Before | After |\n|---|---:|---:|\n| Requests/s | 212 | 2,318 |\n| Latency p50 | 640 ms | 18 ms |\n| Latency p95 | 1,420 ms | 61 ms |\n| Upstream calls | 12,720 | 96 |\n\nAbout **11× the throughput**, and the upstream provider now sees one call per city every 10 minutes.',
          'Mesma rodada de 60 s, 200 conexões, antes e depois do cache:\n\n| Métrica | Antes | Depois |\n|---|---:|---:|\n| Requisições/s | 212 | 2.318 |\n| Latência p50 | 640 ms | 18 ms |\n| Latência p95 | 1.420 ms | 61 ms |\n| Chamadas ao provedor | 12.720 | 96 |\n\nCerca de **11× mais vazão**, e o provedor agora recebe uma chamada por cidade a cada 10 minutos.',
        ),
        step(8),
      );
    },
    // Clip (a): the reply typed in the app and what Claude does with it.
    reply: T('Great. Can you also add a test for the cache expiry?', 'Show. Pode adicionar também um teste para a expiração do cache?'),
    onMessage: (w, s) =>
      w.play(s.sid, [
        { wait: 1800, tool: ['Read', { file_path: `${P('weather-api')}/test/forecast.test.ts` }, 'describe("GET /forecast", () => {…})'] },
        {
          wait: 1600,
          tool: [
            'Edit',
            {
              file_path: `${P('weather-api')}/test/forecast.test.ts`,
              old_string: '});\n',
              new_string: '  it("asks the provider again after 10 minutes", async () => {\n    vi.useFakeTimers();\n    await get("/forecast?city=lisbon");\n    vi.advanceTimersByTime(10 * 60_000 + 1);\n    await get("/forecast?city=lisbon");\n    expect(provider.fetchForecast).toHaveBeenCalledTimes(2);\n  });\n});\n',
            },
            'The file has been updated successfully.',
          ],
        },
        { wait: 1500, tool: ['Bash', { command: 'npm test -- forecast', description: T('Run the forecast tests', 'Roda os testes do forecast') }, ' ✓ test/forecast.test.ts (10 tests) 431ms\n\n      Tests  10 passed (10)'] },
        {
          wait: 1800,
          say: T(
            'Added a test that moves the clock past the 10 minute TTL and checks that the provider is called again:\n\n```ts\nit("asks the provider again after 10 minutes", async () => {\n  vi.useFakeTimers();\n  await get("/forecast?city=lisbon");\n  vi.advanceTimersByTime(10 * 60_000 + 1);\n  await get("/forecast?city=lisbon");\n  expect(provider.fetchForecast).toHaveBeenCalledTimes(2);\n});\n```\n\nAll 10 forecast tests pass.',
            'Adicionei um teste que avança o relógio além dos 10 minutos e confere que o provedor é chamado de novo:\n\n```ts\nit("asks the provider again after 10 minutes", async () => {\n  vi.useFakeTimers();\n  await get("/forecast?city=lisbon");\n  vi.advanceTimersByTime(10 * 60_000 + 1);\n  await get("/forecast?city=lisbon");\n  expect(provider.fetchForecast).toHaveBeenCalledTimes(2);\n});\n```\n\nOs 10 testes do forecast passam.',
          ),
        },
      ]),
  };

  // ---- recipe-app: code blocks and a table -----------------------------------------------------------------------
  const recipe = {
    key: 'recipe',
    name: 'recipe-app',
    cwd: P('recipe-app'),
    branch: 'fix/search-duplicates',
    startedAgo: 150 * MIN,
    history(t, c) {
      let at = Date.now() - 130 * MIN;
      const step = (s) => (at += s * 1000);
      t.appMessage(c.app(T('Searching for "pasta" shows some recipes twice. Can you find out why?', 'Buscar "massa" mostra algumas receitas duas vezes. Descobre o porquê?')), step(0));
      t.tool('Grep', { pattern: 'searchRecipes', path: 'src' }, 'src/db/search.ts:8', step(6));
      t.tool('Read', { file_path: `${P('recipe-app')}/src/db/search.ts` }, 'SELECT r.* FROM recipes r JOIN tags t …', step(4));
      t.say(
        T(
          'Found it. The search joins `recipes` with `tags`, so a recipe that matches through two tags comes back once per tag:\n\n```sql\nSELECT r.id, r.title\nFROM recipes r\nJOIN recipe_tags rt ON rt.recipe_id = r.id\nJOIN tags t ON t.id = rt.tag_id\nWHERE r.title ILIKE $1 OR t.name ILIKE $1;\n```\n\nI\'ll switch it to `EXISTS`, which keeps one row per recipe and lets the index on `recipes.title` work.',
          'Achei. A busca junta `recipes` com `tags`, então uma receita que casa por duas tags volta uma vez por tag:\n\n```sql\nSELECT r.id, r.title\nFROM recipes r\nJOIN recipe_tags rt ON rt.recipe_id = r.id\nJOIN tags t ON t.id = rt.tag_id\nWHERE r.title ILIKE $1 OR t.name ILIKE $1;\n```\n\nVou trocar por `EXISTS`, que mantém uma linha por receita e deixa o índice de `recipes.title` funcionar.',
        ),
        step(12),
      );
      t.tool(
        'Edit',
        {
          file_path: `${P('recipe-app')}/src/db/search.ts`,
          old_string: 'FROM recipes r\nJOIN recipe_tags rt ON rt.recipe_id = r.id\nJOIN tags t ON t.id = rt.tag_id\nWHERE r.title ILIKE $1 OR t.name ILIKE $1',
          new_string: 'FROM recipes r\nWHERE r.title ILIKE $1\n   OR EXISTS (\n     SELECT 1 FROM recipe_tags rt\n     JOIN tags t ON t.id = rt.tag_id\n     WHERE rt.recipe_id = r.id AND t.name ILIKE $1\n   )',
        },
        'The file has been updated successfully.',
        step(9),
      );
      t.tool('Bash', { command: 'npm test -- search', description: T('Run the search tests', 'Roda os testes de busca') }, ' ✓ test/search.test.ts (12 tests) 96ms\n\n      Tests  12 passed (12)', step(10));
      t.say(
        T(
          'Fixed, with a regression test for each case:\n\n| Query | Before | After |\n|---|---:|---:|\n| `pasta` | 14 results (5 duplicated) | 9 results |\n| `vegan` | 22 results (8 duplicated) | 14 results |\n| `quick dinner` | 6 results | 6 results |\n| `tomato` | 11 results (3 duplicated) | 8 results |\n\nThe query plan now uses `recipes_title_trgm_idx`, so search went from ~48 ms to ~7 ms on the sample data:\n\n```text\nIndex Scan using recipes_title_trgm_idx on recipes r  (cost=0.28..41.20 rows=9)\n  Filter: ((title ~~* \'%pasta%\') OR (SubPlan 1))\n```',
          'Corrigido, com um teste de regressão para cada caso:\n\n| Busca | Antes | Depois |\n|---|---:|---:|\n| `massa` | 14 resultados (5 repetidos) | 9 resultados |\n| `vegano` | 22 resultados (8 repetidos) | 14 resultados |\n| `jantar rápido` | 6 resultados | 6 resultados |\n| `tomate` | 11 resultados (3 repetidos) | 8 resultados |\n\nO plano da consulta agora usa o `recipes_title_trgm_idx`, e a busca caiu de ~48 ms para ~7 ms nos dados de exemplo:\n\n```text\nIndex Scan using recipes_title_trgm_idx on recipes r  (cost=0.28..41.20 rows=9)\n  Filter: ((title ~~* \'%pasta%\') OR (SubPlan 1))\n```',
        ),
        step(10),
      );
    },
  };

  // ---- docs-site: a question answered from the app ---------------------------------------------------------------
  const deployQuestion = [
    {
      question: T('Where should the docs be published?', 'Onde a documentação deve ser publicada?'),
      header: T('Deploy target', 'Destino'),
      multiSelect: false,
      options: [
        { label: T('Static hosting bucket', 'Bucket de hospedagem estática'), description: T('Cheapest; a CDN in front, deploy on every merge to main', 'O mais barato; CDN na frente, publica a cada merge na main') },
        { label: T('Team server (container)', 'Servidor do time (contêiner)'), description: T('Runs next to the other internal tools', 'Roda junto com as outras ferramentas internas') },
        { label: T('Keep manual deploys', 'Manter a publicação manual'), description: T('Only add a script that builds and uploads', 'Só um script que gera e envia') },
      ],
    },
  ];
  const docs = {
    key: 'docs',
    name: 'docs-site',
    cwd: P('docs-site'),
    branch: 'main',
    startedAgo: 45 * MIN,
    history(t) {
      let at = Date.now() - 40 * MIN;
      const step = (s) => (at += s * 1000);
      t.user(T('Check the docs build for broken links', 'Verifica se a documentação tem links quebrados'), step(0));
      t.tool('Bash', { command: 'npm run build && npm run check-links', description: T('Build the docs and check the links', 'Gera a documentação e confere os links') }, 'Built 48 pages in 3.1s\nChecked 412 links: 2 broken\n  guides/setup.md → ../api/auth.md (not found)\n  index.md → /changelog#v2 (anchor not found)', step(20));
      t.tool('Edit', { file_path: `${P('docs-site')}/guides/setup.md`, old_string: '](../api/auth.md)', new_string: '](../api/authentication.md)' }, 'The file has been updated successfully.', step(9));
      t.tool('Edit', { file_path: `${P('docs-site')}/index.md`, old_string: '](/changelog#v2)', new_string: '](/changelog#2-0-0)' }, 'The file has been updated successfully.', step(6));
      t.say(T('Both broken links are fixed and the link check is clean: 412 links, 0 broken.', 'Os dois links quebrados foram corrigidos e a verificação passou: 412 links, nenhum quebrado.'), step(12));
    },
    reply: T('Set up automatic deploys for the docs', 'Configura a publicação automática da documentação'),
    question: deployQuestion,
    onMessage: (w, s) =>
      w.play(s.sid, [
        { wait: 1500, tool: ['Read', { file_path: `${P('docs-site')}/package.json` }, '{ "scripts": { "build": "docs build", … } }'] },
        { wait: 1300, ask: deployQuestion },
        {
          then: async (answers) => {
            const pick = Object.values(answers ?? {})[0] ?? deployQuestion[0].options[0].label;
            await new Promise((r) => setTimeout(r, 1500));
            s.t.tool('Write', { file_path: `${P('docs-site')}/.ci/deploy-docs.yml`, content: 'on:\n  push:\n    branches: [main]\njobs:\n  deploy:\n    steps:\n      - run: npm ci\n      - run: npm run build\n      - run: ./scripts/publish.sh dist/\n' }, 'File created successfully');
            await new Promise((r) => setTimeout(r, 1500));
            s.t.say(
              T(
                `Automatic deploys are set up, to ${pick.toLowerCase()}. I added \`.ci/deploy-docs.yml\`: every merge to \`main\` builds the site and publishes \`dist/\`.\n\n\`\`\`yaml\non:\n  push:\n    branches: [main]\njobs:\n  deploy:\n    steps:\n      - run: npm ci\n      - run: npm run build\n      - run: ./scripts/publish.sh dist/\n\`\`\`\n\nThe first deploy runs on the next merge.`,
                `A publicação automática está pronta (${pick.toLowerCase()}). Criei o \`.ci/deploy-docs.yml\`: cada merge na \`main\` gera o site e publica o \`dist/\`.\n\n\`\`\`yaml\non:\n  push:\n    branches: [main]\njobs:\n  deploy:\n    steps:\n      - run: npm ci\n      - run: npm run build\n      - run: ./scripts/publish.sh dist/\n\`\`\`\n\nA primeira publicação roda no próximo merge.`,
              ),
            );
          },
        },
      ]),
  };

  // ---- background sessions ---------------------------------------------------------------------------------------
  const inventory = {
    key: 'inventory',
    name: 'inventory-service',
    cwd: P('inventory-service'),
    kind: 'background',
    state: 'working',
    status: 'busy',
    branch: 'chore/stock-schema-v2',
    startedAgo: 18 * MIN,
    history(t) {
      let at = Date.now() - 16 * MIN;
      const step = (s) => (at += s * 1000);
      t.user(T('Migrate the stock tables to the v2 schema and keep the API backwards compatible', 'Migra as tabelas de estoque para o schema v2 mantendo a API compatível'), step(0));
      t.tool('Read', { file_path: `${P('inventory-service')}/db/schema.sql` }, 'CREATE TABLE stock (…)', step(10));
      t.tool('Write', { file_path: `${P('inventory-service')}/db/migrations/0042_stock_v2.sql`, content: 'ALTER TABLE stock ADD COLUMN warehouse_id integer;\n' }, 'File created successfully', step(30));
      t.tool('Bash', { command: 'npm run migrate -- --dry-run', description: T('Check the migration', 'Confere a migração') }, 'Migration 0042_stock_v2: OK (dry run, 3 statements)', step(40));
      t.say(T('The migration runs cleanly. Now updating the repository layer and the API mappers.', 'A migração roda sem erros. Agora vou atualizar a camada de repositório e os mapeadores da API.'), step(20));
      t.tool('Edit', { file_path: `${P('inventory-service')}/src/repo/stock.ts`, old_string: 'quantity: row.qty', new_string: 'quantity: row.quantity,\n    warehouseId: row.warehouse_id' }, 'The file has been updated successfully.', step(50));
      t.tool('Bash', { command: 'npm test -- repo', description: T('Run the repository tests', 'Roda os testes do repositório') }, ' ✓ test/repo/stock.test.ts (18 tests)\n      Tests  18 passed (18)', step(60));
    },
    // While the demo runs it keeps working: one more action every few seconds.
    ticker: [
      ['Read', { file_path: `${P('inventory-service')}/src/api/stock.ts` }, 'export function toApi(stock) {…}'],
      ['Edit', { file_path: `${P('inventory-service')}/src/api/stock.ts`, old_string: 'qty: s.quantity', new_string: 'qty: s.quantity, // v1 field, kept for old clients\n    quantity: s.quantity' }, 'The file has been updated successfully.'],
      ['Bash', { command: 'npm test -- api', description: T('Run the API tests', 'Roda os testes da API') }, ' ✓ test/api/stock.test.ts (22 tests)\n      Tests  22 passed (22)'],
      ['Grep', { pattern: 'row.qty', path: 'src' }, 'src/reports/low-stock.ts:27'],
      ['Edit', { file_path: `${P('inventory-service')}/src/reports/low-stock.ts`, old_string: 'row.qty', new_string: 'row.quantity' }, 'The file has been updated successfully.'],
    ],
  };
  const checkout = {
    key: 'checkout',
    name: 'mobile-checkout',
    cwd: P('mobile-checkout'),
    kind: 'background',
    state: 'blocked',
    status: 'waiting',
    branch: 'feat/express-pay-button',
    startedAgo: 35 * MIN,
    waiting: 'permission',
    history(t) {
      let at = Date.now() - 30 * MIN;
      const step = (s) => (at += s * 1000);
      t.user(T('Update the checkout screen snapshots after the new pay button', 'Atualiza os snapshots da tela de pagamento depois do novo botão'), step(0));
      t.tool('Bash', { command: 'npm run test:ui', description: T('Run the UI tests', 'Roda os testes de interface') }, ' ✗ checkout/summary.snap (3 snapshots differ)\n      Tests  3 failed | 41 passed (44)', step(40));
      t.say(T('Three snapshots differ, all from the new pay button. I need to rewrite them with `--update-snapshots`.', 'Três snapshots mudaram, todos por causa do novo botão. Preciso regravá-los com `--update-snapshots`.'), step(15));
      t.toolUse('Bash', { command: 'npm run test:ui -- --update-snapshots', description: T('Rewrite the checkout snapshots', 'Regrava os snapshots do checkout') }, step(5));
    },
  };
  const releaseNotes = {
    key: 'release',
    name: 'release-notes',
    cwd: P('weather-api'),
    kind: 'background',
    state: 'done',
    status: 'idle',
    branch: 'main',
    startedAgo: 70 * MIN,
    history(t) {
      let at = Date.now() - 62 * MIN;
      const step = (s) => (at += s * 1000);
      t.user(T('Draft the release notes for 2.4.0 from the merged pull requests', 'Escreve as notas da versão 2.4.0 a partir dos pull requests aceitos'), step(0));
      t.tool('Bash', { command: 'git log v2.3.0..HEAD --oneline --merges', description: T('List the merges since 2.3.0', 'Lista os merges desde a 2.3.0') }, '9f2c1ab Merge: forecast cache\n41d0e7e Merge: city aliases\n7aa31c0 Merge: hourly endpoint\nc0ffee1 Merge: fix timezone in alerts', step(15));
      t.say(
        T(
          'The release notes for 2.4.0 are ready in `CHANGELOG.md`:\n\n- **New:** `/hourly` endpoint with 48 hours of forecast\n- **New:** city aliases (`NYC`, `SF`, …)\n- **Faster:** `/forecast` answers from a 10 minute cache\n- **Fixed:** weather alerts showed UTC times\n\nReady for review.',
          'As notas da 2.4.0 estão prontas no `CHANGELOG.md`:\n\n- **Novo:** endpoint `/hourly` com 48 horas de previsão\n- **Novo:** apelidos de cidades (`SP`, `BH`, …)\n- **Mais rápido:** `/forecast` responde de um cache de 10 minutos\n- **Corrigido:** alertas mostravam horários em UTC\n\nPronto para revisão.',
        ),
        step(70),
      );
    },
  };

  // ---- portfolio: a conversation with a scene in the background --------------------------------------------------
  const portfolio = {
    key: 'portfolio',
    name: 'portfolio',
    cwd: P('portfolio'),
    branch: 'main',
    startedAgo: 200 * MIN,
    background: { kind: 'scene', value: 'aquarium' },
    history(t, c) {
      let at = Date.now() - 190 * MIN;
      const step = (s) => (at += s * 1000);
      t.user(T('Make the project cards look better on small screens', 'Melhora os cartões de projeto em telas pequenas'), step(0));
      t.tool('Read', { file_path: `${P('portfolio')}/src/components/ProjectCard.css` }, '.card { width: 360px; … }', step(6));
      t.tool('Edit', { file_path: `${P('portfolio')}/src/components/ProjectCard.css`, old_string: '.card {\n  width: 360px;', new_string: '.card {\n  width: min(100%, 360px);' }, 'The file has been updated successfully.', step(8));
      t.say(T('The cards now shrink to the screen width and the grid drops to one column under 600 px.', 'Os cartões agora encolhem até a largura da tela e a grade passa a uma coluna abaixo de 600 px.'), step(10));
      t.appMessage(c.app(T('Looks good. Add a dark mode too?', 'Ficou bom. Coloca um modo escuro também?')), step(300));
      t.tool('Edit', { file_path: `${P('portfolio')}/src/styles/theme.css`, old_string: ':root {', new_string: '@media (prefers-color-scheme: dark) {\n  :root { --bg: #0f1115; --fg: #e8e8ea; }\n}\n:root {' }, 'The file has been updated successfully.', step(12));
      t.say(T('Dark mode follows the system setting now, with the same accent color in both themes.', 'O modo escuro agora segue a configuração do sistema, com a mesma cor de destaque nos dois temas.'), step(9));
    },
  };

  // ---- an older one, to fill the list ---------------------------------------------------------------------------
  const pipeline = {
    key: 'pipeline',
    name: 'data-pipeline',
    cwd: P('data-pipeline'),
    branch: 'main',
    startedAgo: 300 * MIN,
    history(t) {
      let at = Date.now() - 280 * MIN;
      const step = (s) => (at += s * 1000);
      t.user(T('Why did last night\'s import skip 40 rows?', 'Por que a importação de ontem pulou 40 linhas?'), step(0));
      t.tool('Bash', { command: 'grep -c "invalid date" logs/import-2026-12-18.log', description: T('Count the date errors', 'Conta os erros de data') }, '40', step(9));
      t.say(T('All 40 rows have dates written as `18/12/2026`; the importer only reads ISO dates. I made the parser accept both and re-ran the import: 0 rows skipped.', 'As 40 linhas têm datas como `18/12/2026`, e o importador só lê datas ISO. Fiz o parser aceitar os dois formatos e rodei de novo: nenhuma linha pulada.'), step(30));
    },
  };

  // ---- the session started with "+" (clip c) ---------------------------------------------------------------------
  const started = {
    name: 'recipe-app-tests',
    reply: T('Add tests for the shopping list module', 'Adiciona testes para o módulo de lista de compras'),
    steps: [
      { wait: 1500, tool: ['Glob', { pattern: 'src/shopping/**/*.ts' }, 'src/shopping/list.ts\nsrc/shopping/merge.ts'] },
      { wait: 1500, tool: ['Read', { file_path: `${P('recipe-app')}/src/shopping/merge.ts` }, 'export function mergeItems(a, b) {…}'] },
      { wait: 2000, tool: ['Write', { file_path: `${P('recipe-app')}/test/shopping.test.ts`, content: 'describe("mergeItems", () => {…});\n' }, 'File created successfully'] },
      { wait: 2000, tool: ['Bash', { command: 'npm test -- shopping', description: T('Run the new tests', 'Roda os testes novos') }, ' ✓ test/shopping.test.ts (8 tests)\n      Tests  8 passed (8)'] },
      { wait: 1500, say: T('Added 8 tests for the shopping list: merging duplicate items, unit conversion (g ↔ kg), and removing checked items. All pass.', 'Adicionei 8 testes para a lista de compras: junção de itens repetidos, conversão de unidades (g ↔ kg) e remoção de itens marcados. Todos passam.') },
      { state: 'done' },
    ],
  };

  // The run of the first schedule, started once at setup (its card then shows the last run).
  const scheduleRun = [
    { wait: 1200, tool: ['Bash', { command: 'npm outdated --json', description: T('List outdated packages', 'Lista os pacotes desatualizados') }, '{ "undici": { "current": "6.19.2", "latest": "6.21.0" } }'] },
    { wait: 1200, tool: ['Bash', { command: 'npm audit --omit=dev', description: T('Check for known vulnerabilities', 'Procura vulnerabilidades conhecidas') }, 'found 0 vulnerabilities'] },
    { wait: 1200, say: T('No known vulnerabilities. One minor update is available: `undici` 6.19.2 → 6.21.0 (bug fixes only). Nothing urgent.', 'Nenhuma vulnerabilidade conhecida. Há uma atualização menor: `undici` 6.19.2 → 6.21.0 (só correções). Nada urgente.') },
  ];

  const schedules = [
    { name: T('Dependency check', 'Verificar dependências'), prompt: T('Check for outdated or vulnerable dependencies and open a short report.', 'Procura dependências desatualizadas ou vulneráveis e escreve um relatório curto.'), cwd: P('weather-api'), frequency: { kind: 'weekdays', days: [1, 2, 3, 4, 5] }, time: '08:30' },
    { name: T('Weekly release notes', 'Notas da semana'), prompt: T('Draft release notes from the pull requests merged this week.', 'Escreve as notas da versão a partir dos pull requests aceitos na semana.'), cwd: P('recipe-app'), frequency: { kind: 'weekdays', days: [5] }, time: '17:00' },
    { name: T('Nightly test run', 'Testes da madrugada'), prompt: T('Run the full test suite and summarize any failures.', 'Roda todos os testes e resume as falhas.'), cwd: P('inventory-service'), frequency: { kind: 'daily' }, time: '02:00', paused: true },
    { name: T('Monthly docs review', 'Revisão mensal da documentação'), prompt: T('Look for pages that mention removed features.', 'Procura páginas que citam recursos removidos.'), cwd: P('docs-site'), frequency: { kind: 'monthly', day: 1 }, time: '09:00' },
  ];

  return { weather, recipe, docs, inventory, checkout, releaseNotes, portfolio, pipeline, started, scheduleRun, schedules, order: [pipeline, portfolio, releaseNotes, recipe, checkout, inventory, docs, weather] };
}

/** Real project folders under the fake HOME (the app checks folders for "+", schedules and the file panel). */
export function makeProjects(home, env) {
  const files = {
    'weather-api': ['package.json', 'README.md', 'src/routes/forecast.ts', 'src/services/provider.ts', 'src/cache.ts', 'test/forecast.test.ts'],
    'recipe-app': ['package.json', 'README.md', 'src/db/search.ts', 'src/shopping/list.ts', 'src/shopping/merge.ts', 'test/search.test.ts'],
    'docs-site': ['package.json', 'index.md', 'guides/setup.md', 'api/authentication.md'],
    'inventory-service': ['package.json', 'db/schema.sql', 'src/repo/stock.ts', 'src/api/stock.ts'],
    'mobile-checkout': ['package.json', 'src/screens/Checkout.tsx'],
    portfolio: ['package.json', 'src/components/ProjectCard.css', 'src/styles/theme.css'],
    'data-pipeline': ['pyproject.toml', 'pipeline/importer.py'],
  };
  const trust = {};
  for (const [name, list] of Object.entries(files)) {
    const dir = path.join(home, 'projects', name);
    for (const f of list) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), f.endsWith('.json') ? `{\n  "name": "${name}",\n  "private": true\n}\n` : `// ${name}: ${f}\n`);
    }
    const genv = { ...env, GIT_AUTHOR_NAME: 'Dev', GIT_AUTHOR_EMAIL: 'dev@example.com', GIT_COMMITTER_NAME: 'Dev', GIT_COMMITTER_EMAIL: 'dev@example.com' };
    try {
      execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env: genv, stdio: 'ignore' });
      execFileSync('git', ['add', '.'], { cwd: dir, env: genv, stdio: 'ignore' });
      execFileSync('git', ['commit', '-q', '-m', 'Initial commit'], { cwd: dir, env: genv, stdio: 'ignore' });
    } catch {
      /* git is optional */
    }
    trust[dir] = { hasTrustDialogAccepted: true };
  }
  return trust;
}
