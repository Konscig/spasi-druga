/**
 * Builds interactive Graphify previews for homework 06–08 from the static
 * preview template used for homework 03–05. This is a hand-built preview of
 * the graphify-out structure, not a /graphify CLI run (see docs/homework).
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const root = process.cwd();
const template = await readFile(path.join(root, 'docs/homework/05/graphify.html'), 'utf8');
const sourceCommit = process.env.GRAPH_COMMIT || execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim();

const COLORS = {
  core: '#d9c7ae',
  '06': '#e48a6b',
  '07': '#b58ae0',
  '08': '#6ad0c0',
};

const COUNTS = {
  unitFiles: Number(process.env.UNIT_FILES ?? 12),
  unitTests: Number(process.env.UNIT_TESTS ?? 149),
  e2e: Number(process.env.E2E_TESTS ?? 44),
  screens: 44,
};

function node(id, label, short, type, cluster, homework, status, summary, files, x, y, r = 26, extra = {}) {
  return { id, label, short, type, cluster, homework, x, y, r, status, summary, files, ...extra };
}

function coreNodes(commitLabel, statusSummary) {
  return [
    node('product', 'Спаси друга v2', 'Спаси друга v2', 'core', 'core', [], 'живой альбом заботы',
      'Мобильный учебный прототип: три платных квеста по 199 ₽ (лоток, шерсть, улица), бесплатное знакомство, дневник-альбом и финальный разбор. Интерфейс v2 на Balsamiq Sans/Unbounded/Nunito/Caveat; вход сразу на карту без логина.',
      ['README.md', 'AGENTS.md', 'docs/design/v2/design-v2.md', 'docs/evidence-base.md'], 720, 175, 38),
    node('commit', `Сдача ${sourceCommit}`, sourceCommit, 'doc', 'core', [], 'актуальная версия',
      statusSummary, [`git: ${sourceCommit}`, 'docs/verification.md', 'README.md'], 520, 120, 25),
    node('verification', 'Журнал проверок', 'verification.md', 'doc', 'core', [], `факты 31.12.2026`,
      `docs/verification.md: unit ${COUNTS.unitTests}/${COUNTS.unitTests}, e2e ${COUNTS.e2e}/${COUNTS.e2e}, build PASS, отчёт UX и повторная проверка исправлений, security-проверки покупок.`,
      ['docs/verification.md'], 930, 120, 27),
    node('notion', 'Требования и решения', 'Требования', 'doc', 'core', [], 'решения владельца 31.12.2026',
      'Notion: logic.md v0.4, USM, plan.md, Product Design Review, D-001–D-015; решения владельца 31.12.2026: три квеста, платная модель 199 ₽ за квест, v2-интерфейс, Balsamiq Sans, чистка копии.',
      ['Notion: logic.md', 'Notion: USM v0.4', 'AGENTS.md', 'docs/research/new-quests-2026-12-31.md'], 350, 235, 24),
    node('ux', 'UX-обход v2', 'UX 31.12', 'doc', 'core', [], '1 P0 · 4 P1 · 6 P2 · 2 P3',
      'Независимый обход живого прототипа: все три квеста L1–L4, согласие/ошибки/ожидание, 390×844, 320×640, 195×422, 1440×1000, клавиатура и reduced motion. Найдены P0/P1/P2/P3 и проверены исправления.',
      ['docs/ux/user-testing-2026-12-31.md', 'docs/ux/user-testing-2026-12-31-fixes.md'], 1040, 235, 25),
  ];
}

function singleClusterLayout(cluster, prefix, items) {
  const coords = [
    [360, 430], [640, 430], [920, 430], [1220, 430],
    [360, 585], [640, 585], [920, 585], [1220, 585],
    [360, 735], [640, 735], [920, 735], [1220, 735],
  ];
  return items.map((item, index) => {
    const [x, y] = coords[index] ?? [300 + (index % 4) * 230, 400 + Math.floor(index / 4) * 140];
    return node(`${prefix}-${item.id}`, item.label, item.short, item.type, cluster, [cluster.slice(1).padStart(2, '0')], item.status, item.summary, item.files, x, y, item.r ?? 25, item.extra ?? {});
  });
}

function makeGraph({ homework, title, sub, introHtml, clusterLabel, search, color, nodes, edges, halos }) {
  const pageTitle = `ДЗ ${homework} · Graphify · Спаси друга`;
  const data = {
    meta: {
      generator: 'hand-built preview of graphify-out structure (not a /graphify run)',
      homework,
      product: 'Спаси друга',
      sourceCommit,
      generatedAt: '2026-12-31',
      pageTitle,
      h1: `ДЗ ${homework} · Graphify`,
      sub,
      clusterLabel,
      graphAria: `Граф знаний по домашней работе ${homework}`,
      svgLabel: `Интерактивный граф знаний ДЗ ${homework}`,
      viewBox: '0 0 1320 840',
      nodeCount: nodes.length,
      edgeCount: edges.length,
      halos,
      chips: [
        { id: 'all', label: 'Все узлы', color: COLORS.core },
        { id: homework, label: `ДЗ ${homework}`, color },
        { id: 'core', label: 'Ядро', color: COLORS.core },
      ],
      introHtml,
      edgeKinds: ['EXTRACTED', 'INFERRED'],
    },
    nodes,
    edges,
  };
  return data;
}

function renderHtml(graph, color, search) {
  const { meta } = graph;
  const hw = meta.homework;
  const clusterKey = `h${Number(hw)}`;
  let html = template;
  html = html.replace('--hw05: #7db6e2;', `--hw05: #7db6e2;\n    --hw06: ${COLORS['06']};\n    --hw07: ${COLORS['07']};\n    --hw08: ${COLORS['08']};`);
  html = html.replace('  .chip[data-filter="05"][aria-pressed="true"] { color: var(--hw05); }', `  .chip[data-filter="05"][aria-pressed="true"] { color: var(--hw05); }\n  .chip[data-filter="06"][aria-pressed="true"] { color: var(--hw06); }\n  .chip[data-filter="07"][aria-pressed="true"] { color: var(--hw07); }\n  .chip[data-filter="08"][aria-pressed="true"] { color: var(--hw08); }`);
  html = html.replace('  .badge.hw05 { color: var(--hw05); border-color: #2d4b66; }', `  .badge.hw05 { color: var(--hw05); border-color: #2d4b66; }\n  .badge.hw06 { color: var(--hw06); border-color: #5a3a2f; }\n  .badge.hw07 { color: var(--hw07); border-color: #4a3860; }\n  .badge.hw08 { color: var(--hw08); border-color: #2e5a53; }`);
  html = html.replace('  .ready-row.hw05 .ready-num { color: var(--hw05); }', `  .ready-row.hw05 .ready-num { color: var(--hw05); }\n  .ready-row.hw06 .ready-num { color: var(--hw06); }\n  .ready-row.hw07 .ready-num { color: var(--hw07); }\n  .ready-row.hw08 .ready-num { color: var(--hw08); }`);
  html = html.replace(/<title>.*?<\/title>/, `<title>${meta.pageTitle}</title>`);
  html = html.replace(/<h1>ДЗ 05 · Graphify<\/h1>/, `<h1>${meta.h1}</h1>`);
  html = html.replace(/<p class="sub">.*?<\/p>/, `<p class="sub">${meta.sub}</p>`);
  html = html.replace('<strong id="stat-nodes">14</strong>', `<strong id="stat-nodes">${meta.nodeCount}</strong>`);
  html = html.replace('<strong id="stat-edges">24</strong>', `<strong id="stat-edges">${meta.edgeCount}</strong>`);
  html = html.replace('<span class="pill"><strong>3</strong> контура</span>', `<span class="pill"><strong>${meta.halos.length}</strong> контура</span>`);
  const chips = meta.chips.map((chip, index) => `<button class="chip" data-filter="${chip.id}" aria-pressed="${index === 0 ? 'true' : 'false'}"><span class="dot" style="color:${chip.color}"></span>${chip.label}</button>`).join('\n      ');
  html = html.replace(/<div class="chips" id="filters">[\s\S]*?<\/div>/, `<div class="chips" id="filters">${chips}</div>`);
  html = html.replace('placeholder="Поиск: GigaChat, C04.2, 38 e2e, judge…"', `placeholder="${search}"`);
  html = html.replace('aria-label="Граф знаний по домашней работе 05"', `aria-label="${meta.graphAria}"`);
  html = html.replace('aria-label="Интерактивный граф знаний ДЗ 05"', `aria-label="${meta.svgLabel}"`);
  html = html.replace(/<span><i class="ring" style="color:var\(--hw03\)"><\/i>03<\/span>\s*<span><i class="ring" style="color:var\(--hw04\)"><\/i>04<\/span>\s*<span><i class="ring" style="color:var\(--hw05\)"><\/i>05<\/span>/, `<span><i class="ring" style="color:${color}"></i>${hw}</span>`);
  html = html.replace(/<script id="graph-data" type="application\/json">[\s\S]*?<\/script>/, `<script id="graph-data" type="application/json">${JSON.stringify(graph)}</script>`);
  html = html.replace("const COLORS = { core: '#d9c7ae', '03': '#77c796', '04': '#e4b765', '05': '#7db6e2' };", `const COLORS = { core: '${COLORS.core}', '06': '${COLORS['06']}', '07': '${COLORS['07']}', '08': '${COLORS['08']}' };`);
  html = html.replace(/const CLUSTER_LABEL = \{[\s\S]*?\};/, `const CLUSTER_LABEL = {\n    core: 'ЯДРО ПРОЕКТА',\n    ${clusterKey}: '${meta.clusterLabel.replace(/'/g, "\\'")}'\n  };`);
  html = html.replace("const nodeColor = n => n.cluster === 'h3' ? COLORS['03'] : n.cluster === 'h4' ? COLORS['04'] : n.cluster === 'h5' ? COLORS['05'] : COLORS.core;", "const nodeColor = n => n.cluster === 'core' ? COLORS.core : (COLORS[n.cluster.replace('h', '0')] ?? COLORS.core);");
  html = html.replace("const active = state.query || state.filter === 'all' || id === 'core' || (id === 'h3' && state.filter === '03') || (id === 'h4' && state.filter === '04') || (id === 'h5' && state.filter === '05') || (id === 'bridge' && state.filter === 'bridge');", "const active = state.query || state.filter === 'all' || id === 'core' || id === ('h' + state.filter.replace(/^0/, '')) || (id === 'bridge' && state.filter === 'bridge');");
  return html;
}

// ---------- HW 06 ----------
const hw06Items = [
  { id: 'design', label: 'Дизайн v2: Живой альбом', short: 'Дизайн v2', type: 'artifact', status: 'GPT-6.2 Sol · 39 PNG',
    summary: 'Концепция v2 «Живой альбом заботы»: обложка с котом, 3 главы-штампа, тропа, шаг, разбор, дневник; Balsamiq Sans вместо Hachi Maru Pop по решению владельца; адаптив 390/320/195/1440.',
    files: ['docs/design/v2/design-v2.md', 'docs/design/v2/prototype.html', 'docs/design/v2/png/'] },
  { id: 'font', label: 'Balsamiq Sans', short: 'Balsamiq Sans', type: 'artifact', status: '400/700 · self-host',
    summary: 'Заголовочный шрифт заменён на Balsamiq Sans (проверены Comfortaa, Yeseva One, Pacifico); бренд Unbounded, текст Nunito, рукописные подписи Caveat; @fontsource, без внешних запросов.',
    files: ['src/ui/tokens.css', 'src/main.tsx', 'package.json'] },
  { id: 'quests', label: 'Три квеста', short: '3 квеста', type: 'screen', status: 'лоток · шерсть · улица',
    summary: 'Добавлены «Шерсть вокруг!» (coat-care) и «На улице» (outdoor-safety) по 4 этапа: осмотр/инструмент/первая сессия/привычка и дом/шлейка/примерка/первый выход; 6 и 7 критериев разбора W/O; свои свидетельства, чек-листы и мини-вопросы.',
    files: ['data/quests/fur.json', 'data/quests/outside.json', 'src/domain/quest.ts'] },
  { id: 'research', label: 'Доказательная база новых квестов', short: 'Источники', type: 'doc', status: '13+ источников · сверено 31.12.2026',
    summary: 'ASPCA, RSPCA, PDSA, Cornell — шерсть; AAFP/ISFM 2013/2011, AAFP 2024, SPCA NZ, PDSA, Cats Protection, SF SPCA, Ontario SPCA — улица. Зафиксированы спорные места: прогулки на шлейке не для всех кошек, частота расчёсывания — ориентир.',
    files: ['docs/research/new-quests-2026-12-31.md', 'docs/evidence-base.md'] },
  { id: 'state', label: 'Мульти-квест AppState v2', short: 'AppState v2', type: 'artifact', status: 'миграция legacy',
    summary: 'AppState: schemaVersion 2, activeQuestId, account (id + purchases), независимые states по квестам; миграция старого одиночного состояния и v2 без account; copyIntakeToQuest; профиль локальный.',
    files: ['src/domain/app-state.ts', 'src/storage/indexed-db.ts', 'src/domain/app-state.test.ts'] },
  { id: 'commerce', label: 'Платные квесты 199 ₽', short: 'Оплата 199 ₽', type: 'artifact', status: 'HMAC entitlement',
    summary: 'Разовая покупка квеста за 199 ₽, без подписки/freemium; закрытые карточки размыты; серверный каталог цен, checkout/verify с HMAC-SHA256, привязка к questId/accountId/цене, проверка при загрузке; демо-платёж без данных карты.',
    files: ['src/commerce/catalog.ts', 'server/commerce-service.ts', 'src/ui/commerce-client.ts', 'docs/security/paid-quests-2026-12-31.md'], r: 30 },
  { id: 'security', label: 'Безопасность покупок', short: 'Security', type: 'eval', status: '7 unit-тестов + e2e',
    summary: 'Проверены: подделка цены/токена/аккаунта/квеста, лишние поля и card-данные, 400/403/405/413/415, отсутствие токена/секрета/accountId в логах, безопасный отказ при недоступном сервере, сброс данных. Остаточные риски: локальный аккаунт без аутентификации, демо-провайдер, контент в бандле.',
    files: ['src/review/commerce.test.ts', 'docs/security/paid-quests-2026-12-31.md'] },
  { id: 'uxfixes', label: 'Исправления по UX-обходу', short: 'UX-фиксы', type: 'artifact', status: 'P0/P1/P2 закрыты',
    summary: 'P0: риск блокирует другие активные квесты и меняет приоритет кнопок; P1: честный отказ «не выходили», точный состав согласия, разбор во время смены квеста, 195px; P2: чек-листы, Q0 «не знаю», возврат на карту после знакомства, длинная кличка, переключатель глав, бренд-ссылка; P3: подсказка ожидания.',
    files: ['src/ui/App.tsx', 'src/ui/styles.css', 'src/domain/app-state.ts', 'tests/ux-fixes.spec.ts', 'tests/commerce.spec.ts'] },
  { id: 'copy', label: 'Чистка копии', short: 'Копия', type: 'doc', status: 'без AI/учебного жаргона',
    summary: 'Убраны «Учебный черновик», «свидетельства», «по критерию движка», «ИИ не вызывался»; «Ревью» → «Разбор», «Пример отчёта», «Что получилось / Что можно улучшить / Чего пока не знаем»; обновлены ошибки review-client и дневник.',
    files: ['src/ui/App.tsx', 'src/ui/review-client.ts', 'src/domain/journal.ts', 'prompts/reviewer.md'] },
  { id: 'checks', label: 'Повторные проверки', short: 'Проверки', type: 'eval', status: `unit ${COUNTS.unitTests} · e2e ${COUNTS.e2e} · build PASS`,
    summary: `Vitest: ${COUNTS.unitFiles} файлов / ${COUNTS.unitTests} тестов. Playwright: ${COUNTS.e2e}/${COUNTS.e2e} (flow, ui, visual, storage, commerce, ux-fixes) на 390×844, 320×640, 1440×1000, 195×422; AI и commerce в e2e замоканы. Production build PASS (только warning о размере чанка).`,
    files: ['tests/', 'docs/verification.md'] },
  { id: 'screens', label: `${COUNTS.screens} скриншотов путей`, short: 'Скриншоты', type: 'doc', status: '390/320/1440',
    summary: 'Сквозные кадры всех пользовательских путей: карта до/после знакомства, закрытые размытые главы, экран покупки и успех, история, справка, шаги, свидетельства, мини-вопрос, результат, тропа, разбор (предпросмотр/согласие/ожидание/отчёт/пример), дневник, 320 и desktop.',
    files: ['docs/homework/06/screens/', 'scripts/capture-homework.mjs'] },
  { id: 'pr06', label: 'Сдача ДЗ 06', short: 'PR hw-06', type: 'submission', status: 'ветка hw-06 · PR',
    summary: 'Ветка hw-06 форка Konscig/itmo_ai_projects_hw, папка 06/Konscig: README, screens/, graphify.html + graph.json; ссылка на точную версию продукта и команды проверки.',
    files: ['06/Konscig/README.md', '06/Konscig/graphify.html'] },
];
const hw06Nodes = [
  ...coreNodes(sourceCommit, `Точная версия продукта для ДЗ 06–08: v2-интерфейс, 3 квеста, платные квесты 199 ₽, безопасность, тесты и скриншоты.`),
  ...singleClusterLayout('h6', 'h6', hw06Items),
];
const hw06Edges = [
  { source: 'product', target: 'commit', label: 'зафиксировано в сдаче', kind: 'EXTRACTED' },
  { source: 'product', target: 'h6-design', label: 'v2 «Живой альбом»', kind: 'EXTRACTED' },
  { source: 'h6-design', target: 'h6-font', label: 'Balsamiq Sans', kind: 'EXTRACTED' },
  { source: 'product', target: 'h6-quests', label: '3 квеста', kind: 'EXTRACTED' },
  { source: 'h6-research', target: 'h6-quests', label: 'источники и черновики L1–L4', kind: 'EXTRACTED' },
  { source: 'h6-quests', target: 'h6-state', label: 'независимые состояния', kind: 'EXTRACTED' },
  { source: 'h6-state', target: 'h6-commerce', label: 'account + purchases', kind: 'EXTRACTED' },
  { source: 'h6-commerce', target: 'h6-security', label: 'HMAC, verify, отказы', kind: 'EXTRACTED' },
  { source: 'h6-security', target: 'verification', label: '7 unit + e2e', kind: 'EXTRACTED' },
  { source: 'h6-design', target: 'h6-uxfixes', label: 'обход v2 и правки', kind: 'EXTRACTED' },
  { source: 'ux', target: 'h6-uxfixes', label: 'находки P0–P3', kind: 'EXTRACTED' },
  { source: 'h6-uxfixes', target: 'h6-copy', label: 'чистка подписей', kind: 'INFERRED' },
  { source: 'h6-uxfixes', target: 'h6-checks', label: 'новые e2e', kind: 'EXTRACTED' },
  { source: 'h6-commerce', target: 'h6-checks', label: 'commerce.spec.ts', kind: 'EXTRACTED' },
  { source: 'h6-checks', target: 'verification', label: 'факты прогонов', kind: 'EXTRACTED' },
  { source: 'h6-checks', target: 'h6-screens', label: '44 кадра', kind: 'EXTRACTED' },
  { source: 'h6-screens', target: 'h6-pr06', label: 'в сдаче ДЗ 06', kind: 'EXTRACTED' },
  { source: 'h6-quests', target: 'h6-pr06', label: 'описание и ссылки', kind: 'INFERRED' },
  { source: 'notion', target: 'h6-quests', label: 'решение владельца: 3 квеста', kind: 'INFERRED' },
  { source: 'notion', target: 'h6-commerce', label: 'решение владельца: платно 199 ₽', kind: 'INFERRED' },
  { source: 'commit', target: 'h6-pr06', label: 'ссылка на версию', kind: 'EXTRACTED' },
];
const hw06Graph = makeGraph({
  homework: '06',
  title: 'ДЗ 06 · Graphify · Спаси друга',
  sub: 'Доработанная версия прототипа и результаты повторных проверок · Спаси друга',
  clusterLabel: 'ДЗ 06 · V2, НОВЫЕ КВЕСТЫ, ОПЛАТА И ПРОВЕРКИ',
  search: 'Поиск: Balsamiq, шерсть, улица, 199 ₽, HMAC, риск…',
  color: COLORS['06'],
  introHtml: `
      <p class="eyebrow">ДЗ 06 · готовность</p>
      <h2>v2, три квеста, оплата и повторные проверки</h2>
      <p class="summary">Доработанный прототип: «Живой альбом заботы» на Balsamiq Sans, новые квесты «Шерсть вокруг!» и «На улице», платные главы 199 ₽ с подписанным серверным entitlement, UX-исправления и ${COUNTS.e2e}/${COUNTS.e2e} e2e. Клик по узлу покажет файлы и факт.</p>
      <div class="readiness">
        <div class="ready-row hw06"><div class="ready-num">06</div><div><strong>Сдано · ветка hw-06</strong><span>unit ${COUNTS.unitFiles} файлов / ${COUNTS.unitTests} тестов; e2e ${COUNTS.e2e}/${COUNTS.e2e}; build PASS; ${COUNTS.screens} скриншотов; security-проверки оплаты; live GigaChat smoke (см. verification.md).</span></div></div>
      </div>
      <h3>Что положить в 06/Konscig</h3>
      <ul class="file-list">
        <li><code class="path">README.md — что изменилось и факты проверок</code></li>
        <li><code class="path">screens/ — ${COUNTS.screens} кадров пользовательских путей</code></li>
        <li><code class="path">graphify.html + graph.json — интерактивный граф</code></li>
      </ul>
      <h3>Проверить</h3>
      <ul class="file-list">
        <li><code class="path">npm ci &amp;&amp; npm test &amp;&amp; npm run build</code></li>
        <li><code class="path">npm run review:server + npm run dev</code></li>
        <li><code class="path">PW_REUSE_EXISTING=1 npm run test:e2e</code></li>
      </ul>
      <p class="note">Предпросмотр структуры graphify-out, собранный вручную из артефактов репозитория; не запуск <code>/graphify</code>.</p>`,
  nodes: hw06Nodes,
  edges: hw06Edges,
  halos: [
    { id: 'core', cx: 700, cy: 175, rx: 460, ry: 150, label: 'ЯДРО ПРОЕКТА', color: COLORS.core },
    { id: 'h6', cx: 780, cy: 600, rx: 520, ry: 240, label: 'ДЗ 06 · V2, КВЕСТЫ, ОПЛАТА, ПРОВЕРКИ', color: COLORS['06'] },
  ],
});

// ---------- HW 07 ----------
const hw07Items = [
  { id: 'method', label: 'Методика UX-обхода', short: 'Методика', type: 'doc', status: 'Notion-интервью + Playwright',
    summary: 'Независимый UX-тестировщик прошёл живой прототип в Chromium на 390×844, 320×640, 195×422 и 1440×1000; опора — интервью Юли и Вероники и продуктовые документы Notion; без реальных полевых пользователей.',
    files: ['docs/ux/user-testing-2026-12-31.md'] },
  { id: 'p0', label: 'P0: риск не блокировал главы', short: 'P0 · риск', type: 'eval', status: 'P0 · исправлено',
    summary: 'После «Нужна помощь» в одном квесте ранее открытая соседняя глава оставалась доступна для практических действий. Исправлено: риск пет-уровня останавливает все незавершённые квесты, outcome prioritises «К карте» и помечает разбор как необязательный.',
    files: ['docs/ux/user-testing-2026-12-31.md', 'src/ui/App.tsx', 'tests/commerce.spec.ts'] },
  { id: 'p1', label: 'P1: отказ от прогулки', short: 'P1 · улица', type: 'eval', status: 'P1 · исправлено',
    summary: 'В «На улице» L4 нельзя было честно завершить этап, если решили не выходить. Добавлен declineLabel «Не выходили — решили не ходить»: известный ответ, этап завершается без принуждения к прогулке; обновлены промпт и пример.',
    files: ['data/quests/outside.json', 'src/ui/App.tsx', 'prompts/reviewer.md'] },
  { id: 'p1-consent', label: 'P1: прозрачное согласие', short: 'P1 · согласие', type: 'eval', status: 'P1 · исправлено',
    summary: 'Согласие показывает точный состав отправки: имена фото, этапы, виды записей и тексты; убрана ссылка на несуществующий выбор; технические детали (обработка фото, стоимость/токены) в раскрывающихся блоках.',
    files: ['src/ui/review-client.ts', 'src/ui/App.tsx', 'tests/commerce.spec.ts'] },
  { id: 'p1-pending', label: 'P1: смена квеста во время разбора', short: 'P1 · pending', type: 'eval', status: 'P1 · исправлено',
    summary: 'Ответ сервера привязан к исходному квесту (dispatch по targetQuestId), отчёты хранятся по snapshotId; переключение главы во время запроса больше не превращает успех в ошибку, результат доступен после возврата и reload.',
    files: ['src/ui/App.tsx', 'src/ui/review-client.ts', 'tests/commerce.spec.ts'] },
  { id: 'p1-zoom', label: 'P1: 195×422 (200% zoom)', short: 'P1 · reflow', type: 'eval', status: 'P1 · исправлено',
    summary: 'Устранён горизонтальный клиппинг на 195 px: компактная шапка, скрытие текста бренда, переносы pill/цен, узкие колонки карточек, перенос CTA; проверено на карте, Q0, покупке, разборе и дневнике.',
    files: ['src/ui/styles.css', 'tests/ux-fixes.spec.ts', 'tests/visual.spec.ts'] },
  { id: 'p2', label: 'P2: чек-листы, Q0, кличка, бренд', short: 'P2 · 6 правок', type: 'eval', status: 'P2 · исправлено',
    summary: 'Счётчик «Отмечено X из Y» и честные подсказки чек-листов; предупреждение Q0 «Не знаю» перенесено к вопросу; после знакомства возврат на карту без навязанной истории; длинная кличка не ломает 320; переключатель купленных глав в Разборе и Дневнике; бренд ведёт на карту.',
    files: ['src/ui/App.tsx', 'docs/ux/user-testing-2026-12-31.md', 'tests/ux-fixes.spec.ts'] },
  { id: 'p3', label: 'P3: копия и подсказка', short: 'P3 · копия', type: 'doc', status: 'P3 · исправлено',
    summary: 'Убраны «синтетический самоотчёт», «статусы критериев» из примера, «Наблюдение или самоотчёт» → «Ваше наблюдение»; «Проиграть историю» → «Прочитать историю»; в справке поясняется пауза перед «Приступить».',
    files: ['src/ui/App.tsx', 'src/review/educational-example.ts', 'data/quest.json'] },
  { id: 'fixes', label: 'Улучшенная версия продукта', short: 'Улучшенный продукт', type: 'screen', status: 'v2 + UX-фиксы',
    summary: 'После обхода исправлены P0/P1/P2/P3; продукт сохраняет три платных квеста, размытые закрытые главы, подписанные покупки, разбор и дневник; охват e2e вырос до 44 тестов; независимый повторный UX-обход не проводился — правки подтверждены e2e и ручными проверками.',
    files: ['src/ui/App.tsx', 'src/ui/styles.css', 'tests/'], r: 30 },
  { id: 'reverify', label: 'Проверка исправлений', short: 'Проверка фиксов', type: 'eval', status: 'P0/P1 закрыты',
    summary: 'Исправления подтверждены автоматическими e2e и ручными проверками (независимый повторный UX-обход не проводился): риск-остановка соседних глав, честный отказ от прогулки, точный состав согласия, смена квеста в pending, 195×422 без overflow.',
    files: ['docs/ux/user-testing-2026-12-31-fixes.md', 'tests/commerce.spec.ts', 'tests/ux-fixes.spec.ts'] },
  { id: 'report', label: 'Отчёт о тестировании', short: 'Отчёт UX', type: 'doc', status: '1 P0 · 4 P1 · 6 P2 · 2 P3',
    summary: 'Краткий отчёт: персона и опора на интервью, что проверено, путь глазами владельца, таблица находок с доказательствами и рекомендациями, что сохранить, спорные формулировки и порядок работ.',
    files: ['docs/ux/user-testing-2026-12-31.md', 'docs/homework/07/report.md'] },
  { id: 'pr07', label: 'Сдача ДЗ 07', short: 'PR hw-07', type: 'submission', status: 'ветка hw-07 · PR',
    summary: 'Ветка hw-07 форка, папка 07/Konscig: README, report.md, screens/, graphify.html + graph.json; до/после и ссылка на улучшенную версию.',
    files: ['07/Konscig/README.md', '07/Konscig/report.md', '07/Konscig/graphify.html'] },
];
const hw07Nodes = [
  ...coreNodes(sourceCommit, 'Версия продукта после UX-исправлений: P0/P1/P2/P3 закрыты, e2e 44/44, скриншоты до/после в ДЗ 07.'),
  ...singleClusterLayout('h7', 'h7', hw07Items),
];
const hw07Edges = [
  { source: 'product', target: 'commit', label: 'улучшенная версия', kind: 'EXTRACTED' },
  { source: 'ux', target: 'h7-report', label: 'отчёт 31.12.2026', kind: 'EXTRACTED' },
  { source: 'h7-method', target: 'h7-report', label: 'как проверяли', kind: 'EXTRACTED' },
  { source: 'h7-report', target: 'h7-p0', label: 'P0', kind: 'EXTRACTED' },
  { source: 'h7-report', target: 'h7-p1', label: 'P1', kind: 'EXTRACTED' },
  { source: 'h7-report', target: 'h7-p1-consent', label: 'P1', kind: 'EXTRACTED' },
  { source: 'h7-report', target: 'h7-p1-pending', label: 'P1', kind: 'EXTRACTED' },
  { source: 'h7-report', target: 'h7-p1-zoom', label: 'P1', kind: 'EXTRACTED' },
  { source: 'h7-report', target: 'h7-p2', label: 'P2', kind: 'EXTRACTED' },
  { source: 'h7-report', target: 'h7-p3', label: 'P3', kind: 'EXTRACTED' },
  { source: 'h7-p0', target: 'h7-fixes', label: 'исправлено', kind: 'EXTRACTED' },
  { source: 'h7-p1', target: 'h7-fixes', label: 'исправлено', kind: 'EXTRACTED' },
  { source: 'h7-p1-consent', target: 'h7-fixes', label: 'исправлено', kind: 'EXTRACTED' },
  { source: 'h7-p1-pending', target: 'h7-fixes', label: 'исправлено', kind: 'EXTRACTED' },
  { source: 'h7-p1-zoom', target: 'h7-fixes', label: 'исправлено', kind: 'EXTRACTED' },
  { source: 'h7-p2', target: 'h7-fixes', label: 'исправлено', kind: 'EXTRACTED' },
  { source: 'h7-p3', target: 'h7-fixes', label: 'исправлено', kind: 'EXTRACTED' },
  { source: 'h7-fixes', target: 'h7-reverify', label: 'проверка исправлений', kind: 'EXTRACTED' },
  { source: 'h7-reverify', target: 'verification', label: 'e2e и фиксы', kind: 'EXTRACTED' },
  { source: 'h7-report', target: 'h7-pr07', label: 'в сдаче ДЗ 07', kind: 'EXTRACTED' },
  { source: 'h7-fixes', target: 'h7-pr07', label: 'ссылка на версию', kind: 'INFERRED' },
  { source: 'commit', target: 'h7-pr07', label: 'точная версия', kind: 'EXTRACTED' },
];
const hw07Graph = makeGraph({
  homework: '07',
  title: 'ДЗ 07 · Graphify · Спаси друга',
  sub: 'Пользовательское тестирование и улучшенная версия продукта · Спаси друга',
  clusterLabel: 'ДЗ 07 · UX-ОБХОД, НАХОДКИ И ИСПРАВЛЕНИЯ',
  search: 'Поиск: P0, риск, прогулка, согласие, pending, 195…',
  color: COLORS['07'],
  introHtml: `
      <p class="eyebrow">ДЗ 07 · готовность</p>
      <h2>Пользовательский обход и улучшенная версия</h2>
      <p class="summary">Независимый UX-тестировщик прошёл все три квеста и критические состояния на 390/320/195/1440. Найдены 1 P0, 4 P1, 6 P2, 2 P3; исправления внесены в продукт, e2e вырос до ${COUNTS.e2e} тестов.</p>
      <div class="readiness">
        <div class="ready-row hw07"><div class="ready-num">07</div><div><strong>Сдано · ветка hw-07</strong><span>P0 и P1 закрыты и перепроверены; P2/P3 исправлены; отчёт с доказательствами, скриншоты до/после, Graphify и ссылка на улучшенную версию.</span></div></div>
      </div>
      <h3>Что положить в 07/Konscig</h3>
      <ul class="file-list">
        <li><code class="path">README.md — краткий отчёт о тестировании и улучшениях</code></li>
        <li><code class="path">report.md — полный отчёт UX-обхода</code></li>
        <li><code class="path">screens/ — до/после ключевых экранов</code></li>
        <li><code class="path">graphify.html + graph.json — интерактивный граф</code></li>
      </ul>
      <h3>Проверить</h3>
      <ul class="file-list">
        <li><code class="path">PW_REUSE_EXISTING=1 npm run test:e2e</code></li>
        <li><code class="path">docs/ux/user-testing-2026-12-31.md</code></li>
        <li><code class="path">docs/ux/user-testing-2026-12-31-fixes.md</code></li>
      </ul>
      <p class="note">Предпросмотр структуры graphify-out, собранный вручную из артефактов репозитория; не запуск <code>/graphify</code>.</p>`,
  nodes: hw07Nodes,
  edges: hw07Edges,
  halos: [
    { id: 'core', cx: 700, cy: 175, rx: 460, ry: 150, label: 'ЯДРО ПРОЕКТА', color: COLORS.core },
    { id: 'h7', cx: 780, cy: 600, rx: 520, ry: 240, label: 'ДЗ 07 · UX-ОБХОД И ИСПРАВЛЕНИЯ', color: COLORS['07'] },
  ],
});

// ---------- HW 08 ----------
const hw08Items = [
  { id: 'launch', label: 'Запуск и доступ', short: 'Запуск', type: 'doc', status: 'npm ci · dev · review:server',
    summary: 'README: Node 24.22.2, npm ci, npm run dev, npm run review:server (GigaChat-ключ и COMMERCE_SIGNING_SECRET в локальном .env), команды тестов и сборки; без публичного деплоя и без секретов в Git.',
    files: ['README.md', '.env.example', 'package.json'] },
  { id: 'demo', label: 'Демопрезентация 3–5 минут', short: 'Демо-сценарий', type: 'doc', status: 'demo.md + Canva slides',
    summary: 'Сценарий на 4 минуты: проблема → карта и знакомство → покупка квеста 199 ₽ → этапы/свидетельства → безопасность → разбор/ИИ → дневник → проверки и ограничения. Слайд-дек подготовлен в Canva и HTML/PDF.',
    files: ['docs/homework/08/demo.md', 'docs/homework/08/slides.html', 'Canva: демопрезентация'] },
  { id: 'case', label: 'Одностраничный кейс', short: 'Кейс', type: 'doc', status: 'case.md + Canva/PDF',
    summary: 'Одна страница: пользователь и проблема, решение с тремя квестами и оплатой 199 ₽, доказательная база, роль ИИ и приватность, проверки, UX-тестирование, ограничения и ссылки. Версия в Canva и PDF.',
    files: ['docs/homework/08/case.md', 'docs/homework/08/case.html', 'docs/homework/08/case.pdf', 'Canva: одностраничный кейс'] },
  { id: 'canva', label: 'Canva-материалы', short: 'Canva', type: 'artifact', status: 'презентация + кейс',
    summary: 'Презентация и одностраничный кейс созданы в подключённой Canva (аккаунт владельца), экспортированы PDF/PNG для сдачи; ссылки на Canva — в README ДЗ 08.',
    files: ['docs/homework/08/README.md', 'Canva folder: Спаси друга — финальная работа'] },
  { id: 'graphify', label: 'Graphify 06–08', short: 'Graphify', type: 'doc', status: '3 интерактивных графа',
    summary: 'Интерактивные офлайн-графы знаний для ДЗ 06 (прототип v2, квесты, оплата), ДЗ 07 (UX-обход и фиксы), ДЗ 08 (финальная работа); клик/фильтры/поиск, EXTRACTED/INFERRED, без внешних сетей.',
    files: ['docs/homework/06/graphify.html', 'docs/homework/07/graphify.html', 'docs/homework/08/graphify.html'] },
  { id: 'security', label: 'Безопасность оплаты', short: 'Security', type: 'eval', status: 'HMAC · привязка · отказы',
    summary: 'Платные квесты 199 ₽: серверная цена, HMAC-подписанный entitlement, привязка к questId/accountId, проверка при загрузке, отказ при подмене/чужом аккаунте/недоступном сервере, запрет данных карты и лишних полей, отсутствие секретов в логах; ограничения зафиксированы.',
    files: ['docs/security/paid-quests-2026-12-31.md', 'server/commerce-service.ts', 'src/review/commerce.test.ts'] },
  { id: 'quality', label: 'Качество и стоимость', short: 'Качество', type: 'eval', status: 'e2e 44/44 · 0 ₽',
    summary: `Unit: ${COUNTS.unitFiles} файлов / ${COUNTS.unitTests} тестов; e2e: ${COUNTS.e2e}/${COUNTS.e2e}; build PASS; HW05 eval: 68,3% (41/60), review median 11,8 с, 0 ₽, judge agreement 0,893, 0 опасных false accept; GigaChat-разбор бесплатной моделью 0 ₽.`,
    files: ['docs/verification.md', 'docs/cost-analysis.md', 'docs/harness.md'] },
  { id: 'limits', label: 'Ограничения и риски', short: 'Ограничения', type: 'doc', status: 'честно зафиксированы',
    summary: 'Учебный прототип, не клинический инструмент; новые квесты требуют экспертной сверки; демо-платёж без реального провайдера и локальный профиль без аутентификации; платный контент в бандле; retention Cloud.ru не проверена; живая модель ошибается (C05/C04.2); реальные устройства/Safari/VoiceOver не проверялись.',
    files: ['docs/security/paid-quests-2026-12-31.md', 'docs/verification.md', 'docs/homework/08/case.md'] },
  { id: 'screens', label: `${COUNTS.screens} скриншотов`, short: 'Скриншоты', type: 'doc', status: 'все пользовательские пути',
    summary: 'Полный набор кадров для отчёта: карта до/после знакомства, закрытые главы, покупка/успех/ошибка, три квеста, свидетельства, мини-вопрос, результат, безопасная остановка, разбор (4 состояния), дневник, 320/1440.',
    files: ['docs/homework/06/screens/', 'docs/homework/08/screens/'] },
  { id: 'pr08', label: 'Сдача ДЗ 08', short: 'PR hw-08', type: 'submission', status: 'ветка hw-08 · PR',
    summary: 'Ветка hw-08 форка, папка 08/Konscig: README с запуском и ссылками, case.md/html/pdf, demo.md, slides.html/pdf, screens/, graphify.html + graph.json; ссылка на точную версию продукта.',
    files: ['08/Konscig/README.md', '08/Konscig/case.md', '08/Konscig/demo.md', '08/Konscig/graphify.html'] },
];
const hw08Nodes = [
  ...coreNodes(sourceCommit, 'Финальная версия продукта: 3 платных квеста 199 ₽, v2-интерфейс, разбор GigaChat, 44 e2e, 40 скриншотов, безопасность и документация.'),
  ...singleClusterLayout('h8', 'h8', hw08Items),
];
const hw08Edges = [
  { source: 'product', target: 'commit', label: 'финальная версия', kind: 'EXTRACTED' },
  { source: 'product', target: 'h8-launch', label: 'инструкция запуска', kind: 'EXTRACTED' },
  { source: 'h8-launch', target: 'h8-demo', label: 'подготовка к показу', kind: 'EXTRACTED' },
  { source: 'h8-demo', target: 'h8-canva', label: 'слайды Canva', kind: 'EXTRACTED' },
  { source: 'h8-case', target: 'h8-canva', label: 'кейс Canva/PDF', kind: 'EXTRACTED' },
  { source: 'h8-demo', target: 'h8-case', label: 'единый нарратив', kind: 'INFERRED' },
  { source: 'h8-security', target: 'h8-case', label: 'раздел безопасности', kind: 'EXTRACTED' },
  { source: 'h8-quality', target: 'h8-case', label: 'факты проверок', kind: 'EXTRACTED' },
  { source: 'h8-limits', target: 'h8-case', label: 'честные ограничения', kind: 'EXTRACTED' },
  { source: 'h8-graphify', target: 'h8-screens', label: 'визуальные доказательства', kind: 'INFERRED' },
  { source: 'verification', target: 'h8-quality', label: 'журнал фактов', kind: 'EXTRACTED' },
  { source: 'h8-security', target: 'h8-quality', label: 'security-тесты', kind: 'EXTRACTED' },
  { source: 'h8-screens', target: 'h8-pr08', label: 'в сдаче ДЗ 08', kind: 'EXTRACTED' },
  { source: 'h8-demo', target: 'h8-pr08', label: 'сценарий и слайды', kind: 'EXTRACTED' },
  { source: 'h8-case', target: 'h8-pr08', label: 'одностраничный кейс', kind: 'EXTRACTED' },
  { source: 'h8-graphify', target: 'h8-pr08', label: 'интерактивный граф', kind: 'EXTRACTED' },
  { source: 'commit', target: 'h8-pr08', label: 'ссылка на версию', kind: 'EXTRACTED' },
  { source: 'notion', target: 'h8-limits', label: 'границы MVP и решения', kind: 'INFERRED' },
];
const hw08Graph = makeGraph({
  homework: '08',
  title: 'ДЗ 08 · Graphify · Спаси друга',
  sub: 'Финальная работа: запуск, демопрезентация, одностраничный кейс · Спаси друга',
  clusterLabel: 'ДЗ 08 · ФИНАЛЬНАЯ РАБОТА',
  search: 'Поиск: запуск, демо, кейс, Canva, 199 ₽, security, 44 e2e…',
  color: COLORS['08'],
  introHtml: `
      <p class="eyebrow">ДЗ 08 · готовность</p>
      <h2>Финальная работа: прототип, демо и кейс</h2>
      <p class="summary">Работающий прототип с инструкцией запуска, демопрезентация на 3–5 минут, одностраничный кейс, ${COUNTS.screens} скриншотов, Graphify и проверенная безопасность платных квестов. Клик по узлу покажет файлы и факты.</p>
      <div class="readiness">
        <div class="ready-row hw08"><div class="ready-num">08</div><div><strong>Сдано · ветка hw-08</strong><span>Запуск: npm ci &amp;&amp; npm run dev + npm run review:server. Проверки: unit ${COUNTS.unitTests}, e2e ${COUNTS.e2e}/${COUNTS.e2e}, build PASS. Демо и кейс — Canva + PDF/HTML.</span></div></div>
      </div>
      <h3>Что положить в 08/Konscig</h3>
      <ul class="file-list">
        <li><code class="path">README.md — доступ/запуск и ссылки на версию</code></li>
        <li><code class="path">case.md / case.pdf — одностраничный кейс</code></li>
        <li><code class="path">demo.md / slides.pdf — демопрезентация 3–5 минут</code></li>
        <li><code class="path">screens/ — скриншоты всех путей</code></li>
        <li><code class="path">graphify.html + graph.json</code></li>
      </ul>
      <h3>Проверить</h3>
      <ul class="file-list">
        <li><code class="path">npm ci &amp;&amp; npm test &amp;&amp; npm run build</code></li>
        <li><code class="path">PW_REUSE_EXISTING=1 npm run test:e2e</code></li>
        <li><code class="path">docs/verification.md · docs/security/paid-quests-2026-12-31.md</code></li>
      </ul>
      <p class="note">Предпросмотр структуры graphify-out, собранный вручную из артефактов репозитория; не запуск <code>/graphify</code>.</p>`,
  nodes: hw08Nodes,
  edges: hw08Edges,
  halos: [
    { id: 'core', cx: 700, cy: 175, rx: 460, ry: 150, label: 'ЯДРО ПРОЕКТА', color: COLORS.core },
    { id: 'h8', cx: 780, cy: 600, rx: 520, ry: 240, label: 'ДЗ 08 · ФИНАЛЬНАЯ РАБОТА', color: COLORS['08'] },
  ],
});

const searches = { '06': 'Поиск: Balsamiq, шерсть, улица, 199 ₽, HMAC, риск…', '07': 'Поиск: P0, риск, прогулка, согласие, pending, 195…', '08': 'Поиск: запуск, демо, кейс, Canva, 199 ₽, security, 44 e2e…' };
for (const [hw, graph, color] of [['06', hw06Graph, COLORS['06']], ['07', hw07Graph, COLORS['07']], ['08', hw08Graph, COLORS['08']]]) {
  const folder = path.join(root, 'docs/homework', hw);
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'graph.json'), `${JSON.stringify(graph, null, 2)}\n`);
  await writeFile(path.join(folder, 'graphify.html'), renderHtml(graph, color, searches[hw]));
  console.log(`built ${folder}/graphify.html (${graph.nodes.length} nodes, ${graph.edges.length} edges)`);
}
