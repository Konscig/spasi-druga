// Standalone design fixtures. No persistence, engine, analytics or review requests.
(() => {
const icon = name => `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const art = (name, cl = '') => `<svg class="art ${cl}" aria-hidden="true"><use href="#art-${name}"/></svg>`;
const link = (to, text, cl = '', glyph = '') => `<a class="btn ${cl}" href="#${to}">${glyph ? icon(glyph) : ''}${text}</a>`;
const kicker = text => `<p class="kicker">${text}</p>`;
const pill = (text, cl = '', glyph = '') => `<span class="pill ${cl}">${glyph ? icon(glyph) : ''}${text}</span>`;
const note = text => `<p class="quiet">${text}</p>`;
const fixture = file => `../../../fixtures/test-photos/${file}.jpg`;
const vetNote = 'Если сомневаетесь, остановитесь и свяжитесь с ветеринарной клиникой.';
const sources = `<div class="sources"><strong>Источники:</strong><br>
<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11148882/">AAFP/ISFM 2014</a>
<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11383066/">AAFP/ISFM 2013</a>
<a href="https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/feline-behavior-problems-house-soiling">Cornell Feline Health Center</a>
<p>Учебные рекомендации по открытым источникам; не диагноз и не лечение.</p></div>`;
const mockSources = `<details><summary>Источники</summary>${sources}</details>`;
const stageDesc = `<dl class="panel flush"><div><dt>Сейчас</dt><dd>Этап 1 из 4 · «Уютный уголок»</dd></div><div><dt>Что сделать</dt><dd>Осмотрите место лотка и сфотографируйте его. Затем отметьте 4 условия и ответьте на мини-вопрос.</dd></div><div><dt>Результат</dt><dd>Фото места, отметка по условиям и ответ на вопрос — затем проверка шага.</dd></div></dl>`;
const brief = `<details><summary>Справка этапа</summary>${stageDesc}${mockSources}</details>`;
const page = (heading, content = '', eyebrow = '') => `<section class="stack enter">${eyebrow ? kicker(eyebrow) : ''}<h1 id="screen-title" tabindex="-1">${heading}</h1>${content}</section>`;
const cover = (title, line, mark = 'Живой альбом') => `<section class="cover enter"><div>${kicker(mark)}<h1 id="screen-title" tabindex="-1">${title}</h1><p>${line}</p></div>${art('cover','cover-art')}</section>`;
const top = (profile = '') => `<header class="top"><a href="#${profile ? 'map-active' : 'map-new'}" class="brand"><span class="seal">${icon('paw')}</span>спаси друга</a>${link('profile', profile || 'Профиль')}</header>`;
const toolbar = (back, label, stop = false) => `<header class="top">${link(back,'Назад','','back')}<span class="top-label">${label}</span>${stop ? `<button type="button" class="btn stop" id="stop" aria-label="Остановить маршрут">Стоп</button>` : ''}</header>`;
const nav = (current, mapRoute = 'map-active') => `<nav class="nav" aria-label="Разделы">${[[mapRoute,'map','Карта'],['review','review','Разбор'],['journal','book','Дневник']].map(([to,i,label]) => `<a href="#${to}" ${current === i ? 'aria-current="page"' : ''}>${icon(i)}${label}</a>`).join('')}</nav>`;
const footer = content => `<footer class="footer">${content}</footer>`;
const stepFooter = content => footer(`${content}${link('stopped','Нужна помощь — остановить маршрут','help')}`);
const dialog = `<dialog id="stop-dialog" aria-labelledby="stop-title" aria-describedby="stop-copy"><div class="stack">
<h2 id="stop-title">Остановить маршрут?</h2><p id="stop-copy">Продолжить будет нельзя. Прогресс сохранится в дневнике.</p>
${link('stopped-user','Остановить маршрут','help')}
<form method="dialog" class="stack"><button class="btn" autofocus>Продолжить этап</button></form></div></dialog>`;
const layout = (header, content, bottom = '', extra = '') => `${header}<main id="content" tabindex="-1">${content}</main>${bottom}${extra}`;
const step = (title, content, cta, number = 1, eyebrow = '') => layout(toolbar('stages', `Этап ${number} из 4`, true), page(title, content, eyebrow), stepFooter(cta), dialog);
const choice = (text, type = 'radio', name = 'choice') => `<label class="choice"><input type="${type}" name="${name}"><span>${text}</span></label>`;
const choices = (legend, labels, type = 'radio', name = 'choice') => `<fieldset class="choices"><legend>${legend}</legend>${labels.map(text => choice(text,type,name)).join('')}</fieldset>`;
const cta = (to, name) => link(to,name,'primary');
const backMap = link('map-active','К карте');
const chapter = (theme, n, title, status, desc, glyph, to = '') => `<li><${to ? `a href="#${to}"` : 'article'} class="chapter swatch-${theme}">
<div><div class="row"><span class="serial" aria-hidden="true">${n}</span><span class="state row">${icon(glyph)}${status}</span></div><h3>${title}</h3><p class="quiet">${desc}</p></div>${art(theme,'chapter-art')}
</${to ? 'a' : 'article'}></li>`;
function map(mode) {
  const isNew = mode === 'new';
  return layout(top(isNew ? '' : 'Мята'), `<div class="stack">
    ${isNew ? cover('Карта заботы','Маленькие дела для вашей кошки.') : cover('Привет, Мята!','Куда сегодня?','Карта заботы')}
    ${isNew ? `<div class="q-ribbon"><div><h2>Знакомство</h2>${note('Первый шаг перед заданиями.')}</div>${cta('q0','Начать')}</div>` : ''}
    <div class="section-title"><h2>Ваши тропы</h2>${note('3 главы')}</div><ol class="chapters">
    ${chapter('home','01','Дружба с лотком',isNew ? 'После знакомства' : mode === 'done' ? 'Маршрут завершён' : 'В пути · 1 из 4',isNew ? 'Уголок для важных дел.' : mode === 'done' ? '4 этапа из 4 · навык не оценён' : 'Продолжить со 2-го этапа',isNew ? 'lock' : mode === 'done' ? 'check' : 'arrow',isNew ? '' : mode === 'done' ? 'outcome' : 'stages')}
    ${chapter('fur','02','Шерсть вокруг!','Скоро','Глава про уход за шерстью.','lock')}
    ${chapter('outside','03','На улице','Скоро','Глава про безопасный выход на улицу.','lock')}
    </ol></div>`,nav('map',isNew ? 'map-new' : 'map-active'));
}
function trail(mode = 'active') {
  const wait = mode === 'waiting';
  const retry = mode === 'retry';
  const initial = mode === 'start';
  const locked = i => `<li data-locked><span class="node">${icon('lock')}</span><div class="trail-text"><h3>Этап ${i}</h3>${note('Закрыт')}</div></li>`;
  const node = `<li><span class="node now">${icon(wait ? 'clock' : retry ? 'alert' : 'paw')}</span><div class="current-card"><div><p class="quiet">Этап ${initial ? 1 : 2} · ${wait ? 'Ждём наблюдения' : retry ? 'Нужен повтор' : 'Сейчас'}</p><h3>${initial ? 'Уютный уголок' : 'Подходящий лоток'}</h3></div>${cta(wait ? 'waiting' : retry ? 'retry' : initial ? 'brief' : 'brief-2',wait ? 'К наблюдению' : retry ? 'К этапу' : 'Продолжить')}</div></li>`;
  return layout(toolbar('map-active','Тропа'), page('Дружба с лотком',`<div class="row between">${pill(initial ? '0 из 4 этапов' : '1 из 4 этапов')}${link('story','История')}</div>
  <ol class="trail">${initial ? `${node}${locked(2)}` : `<li><span class="node">${icon('check')}</span><div class="trail-text"><h3>Уютный уголок</h3>${note('Этап 1 · пройден')}</div></li>${node}`}${locked(3)}${locked(4)}</ol>`,'Глава 01'));
}
const previewPhoto = `<figure class="photo annotated"><img src="${fixture('litter-next-to-food')}" alt="В рамке на тестовом фото видны лоток и две миски рядом"></figure>`;
const report = sample => layout(top('Мята'), page(sample ? 'Пример разбора' : 'Разбор готов',`
${sample ? pill('Пример на тестовых данных · без запроса к сервису','sample') : pill('Автоматический разбор · GigaChat','info')}
<div class="panel flush review-rows">
<section><h2>Что получилось</h2><p>На фото виден свободный подход к лотку.</p></section>
<section><h2>Что можно улучшить</h2><p>Лоток стоит рядом с мисками. Миски лучше вынести в отдельную зону, подальше от лотка.</p></section>
<section><h2>Чего пока не знаем</h2><p>По фото нельзя сказать, тихо ли в этом месте.</p></section></div>
${note('Разбор не меняет прогресс и не заменяет ветеринарную помощь.')}
${mockSources}
${sample ? '' : `<details><summary>Стоимость и сведения о запросе</summary><p>Подставляются стоимость, модель и объём запроса из готового отчёта.</p></details>`}
${link('review-quiz','Вопрос про уборку')}`),nav('review'));
const journal = (mode = 'photo') => layout(top('Мята'), page('Дневник',`
${note('Только на этом устройстве')}
${mode === 'empty' ? `<div class="panel stack"><div class="display-stamp">${art('cover','large-art')}</div><h2>Пока без записей</h2><p>Здесь появятся важные моменты вашего пути.</p>${cta('map-new','К карте')}</div>` : `
<article class="album-page">
<div class="row between"><span class="serial">ГЛАВА 01</span><time class="quiet small" datetime="2026-12-23">23 декабря</time></div>
${pill(mode === 'photo' ? 'Этап пройден' : 'Знакомство пройдено','', 'check')}
<h2>${mode === 'photo' ? 'Уютный уголок' : 'Первые страницы'}</h2>
<p>${mode === 'photo' ? 'Место для лотка проверено.' : 'Знакомство завершено. Можно перейти к первой главе.'}</p>
${mode === 'photo' ? `${note('1 попытка')}<figure class="photo fit"><img src="../../../fixtures/litter-corner-clear.png" alt="Угол комнаты с лотком"><figcaption class="hand">Наш уголок</figcaption></figure>` : ''}</article>
<div class="row between" aria-label="Страницы дневника">
${mode === 'photo' ? link('journal-no-photo','<span class="visually-hidden">Предыдущая страница</span>','','back') : '<button class="btn" disabled aria-label="Предыдущая страница">←</button>'}
<span class="quiet">Страница ${mode === 'photo' ? 2 : 1} из 2</span>
${mode === 'photo' ? '<button class="btn" disabled aria-label="Следующая страница">→</button>' : link('journal','<span class="visually-hidden">Следующая страница</span>','','arrow')}</div>`}`,'Альбом заботы'),nav('book'));
const routes = {
  start: () => layout(top(), `<div class="stack">${cover('Спаси друга','Живой альбом заботы о вашей кошке.','Первая страница')}
    <div class="panel stack"><h2>Начнём с малого</h2><p>Выберите первое дело на карте. Ваш путь и дневник сохранятся на этом устройстве.</p></div></div>`,footer(cta('map-new','Открыть карту'))),
  'map-new': () => map('new'),
  'map-active': () => map('active'),
  'map-done': () => map('done'),
  profile: () => layout(toolbar('map-active',''),page('Профиль',`${note('Хранится на этом устройстве. Аккаунт не нужен.')}<div class="panel stack"><label>Кличка кошки <input type="text" value="Мята"></label></div>${link('q0','Открыть знакомство')}`),footer(backMap)),
  q0: () => layout(toolbar('map-new','Знакомство · 1 из 2'),page('Перед началом',`${choices('Подходит ли маршрут вашей ситуации?',[
    'Профилактическое знакомство или ситуацию уже оценил ветеринар','Есть проблема, которую ещё не оценил ветеринар','Не уверен(а)'])}
    <details><summary>Добавить имя и кличку · необязательно</summary><div class="stack"><label>Ваше имя<input type="text"></label><label>Кличка кошки<input type="text"></label></div></details>
    ${note('Учебный прототип. Не ветеринарный протокол.')}`),footer(`<button class="btn primary" data-q0="fit">Подтвердить ответ</button>`)),
  'q0-safety': () => layout(toolbar('q0','Знакомство · 2 из 2'),page('Перед началом',`
    ${choices('Нет ли сейчас причины срочно обратиться за помощью?',['Сейчас нет такой причины','Есть причина или я сомневаюсь','Не знаю'])}
    <p class="notice">${vetNote}</p>${note('Учебный прототип. Не ветеринарный протокол.')}`),footer(`<button class="btn primary" data-q0="safety">Подтвердить ответ</button>`)),
  stages: () => trail(),
  'stages-start': () => trail('start'),
  'stages-waiting': () => trail('waiting'),
  'stages-retry': () => trail('retry'),
  story: () => layout(toolbar('stages','История'),page('Тёплый путь к уютному уголку',`<div class="display-stamp">${art('cover','large-art')}</div><p>В доме зажигается мягкий свет, и кошка с любимым человеком делают первый бережный шаг. Впереди — тихий путь к уютному уголку, знакомство с лотком и маленькие открытия 🏡. Всё идёт спокойно, без спешки.</p>`),footer(cta('stages','К этапам'))),
  brief: () => step('Уютный уголок',`${stageDesc}${mockSources}`,`<a class="btn primary brief-go" href="#action" hidden>Приступить</a>` ,1,'Справка'),
  'brief-2': () => step('Подходящий лоток',`<dl class="panel flush"><div><dt>Сейчас</dt><dd>Этап 2 из 4 · «Подходящий лоток»</dd></div><div><dt>Что сделать</dt><dd>Проверьте лоток, измерьте его, сфотографируйте и опишите наполнитель. Затем ответьте на мини-вопрос.</dd></div><div><dt>Результат</dt><dd>Фото лотка, размеры, описание условий и ответ на вопрос — затем проверка шага.</dd></div></dl>${mockSources}`,`<a class="btn primary brief-go" href="#text" hidden>Приступить</a>`,2,'Справка'),
  action: () => step('Осмотрите место',`<div class="display-stamp">${art('home')}</div><p>Осмотрите место для лотка: там тихо, к нему легко подойти, миски еды и воды стоят в другой зоне. Если лоток рядом с едой или водой — переставьте его.</p>${brief}`,cta('photo','Отметить действие')),
  photo: () => step('Фото места',`<div class="display-stamp">${art('camera')}</div><p>Сфотографируйте место с лотком так, чтобы были видны место, свободный подход и где стоят миски еды и воды.</p>${note('JPG, PNG или WebP · до 10 МБ')}<a class="link" href="#check-missing">Пока неизвестно</a>${brief}`,`<label class="btn primary file">Добавить фото<input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Добавить фото места"></label>`),
  'photo-error': () => step('Фото места',`<div class="display-stamp">${art('camera')}</div><p class="notice" role="alert">Не удалось сохранить фото. Попробуйте ещё раз.</p>${note('JPG, PNG или WebP · до 10 МБ')}`,`<label class="btn primary file">Добавить фото<input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Добавить фото места"></label>`),
  checklist: () => step('Условия для лотка',`${choices('Отметьте то, что проверили',[
    'Тихое место, доступное 24 часа','Свободный подход к лотку','Отдельно от еды и воды','Для одной кошки — два лотка в разных местах (ориентир)'],'checkbox')}
    <a class="link" href="#check-missing-conditions">Пока неизвестно</a>${brief}`,`<button class="btn primary" data-next="theory" data-check="all" disabled>Сохранить отметки</button>`),
  text: () => step('Размеры лотка',`<label>Запишите длину и ширину<textarea maxlength="500" placeholder="Например: длина … см, ширина … см"></textarea></label><a class="link" href="#stages">Пока неизвестно</a>`, `<button class="btn primary" data-next="stages" data-check="text" disabled>Сохранить и продолжить</button>`,2),
  theory: () => step('Мини-вопрос',`${choices('Где лучше поставить лоток?',[
    'Вплотную к мискам с едой и водой','В тихом доступном месте отдельно от еды и воды','В шкафу, куда котик заходит редко'])}<div id="feedback" aria-live="polite"></div>${mockSources}`,`<button class="btn primary" data-theory="l1" data-check="radio" disabled>Ответить</button>`),
  check: () => step('Проверка этапа',`<div class="panel stack"><p>Фото места, отметки и ответ записаны.</p>${note('На этом экране проверьте свои записи перед завершением этапа.')}</div>`,cta('stage-result','Проверить этап')),
  'check-missing': () => step('Проверка этапа',`<div class="panel stack"><h2>Пока нет фото места</h2><p>Добавьте фото или остановите маршрут.</p></div>`,cta('photo','Добавить фото места')),
  'check-missing-conditions': () => step('Проверка этапа',`<div class="panel stack"><h2>Не все условия известны</h2><p>Уточните отметки или остановите маршрут.</p></div>`,cta('checklist','Уточнить условия')),
  'stage-result': () => step('Этап пройден',`<div class="display-stamp">${icon('check')}</div><h2>Уютный уголок</h2><p>Запись добавлена в дневник.</p><a class="link" href="#journal">Открыть дневник</a>`,cta('stages','К этапам')),
  waiting: () => step('Время наблюдения',`<div class="display-stamp">${icon('clock')}</div>${note('Когда вернуться: время берётся из сохранённого маршрута. Это макет состояния, не новый интервал.')}`,cta('stages-waiting','К этапам'),2),
  retry: () => step('Попробуйте ещё раз',`<p>Нужно уточнить записи на этом этапе.</p>`,cta('brief-2','Вернуться к этапу'),2),
  stopped: () => layout(toolbar('map-active','Итог'),page('Маршрут остановлен',`<p class="notice">Не ждите фото, таймер или итоговое ревью. При срочной необходимости обратитесь в ветеринарную клинику.</p>
    <dl class="panel flush"><div><dt>Маршрут</dt><dd>Остановлен</dd></div><div><dt>Навык</dt><dd>Не оценён</dd></div></dl>${note('Прогресс сохранён в дневнике.')}`),footer(`${cta('review-ready','Открыть разбор')}${backMap}`)),
  'stopped-user': () => layout(toolbar('map-active','Итог'),page('Маршрут остановлен',`<p class="notice">Если питомцу плохо — не ждите ревью, обратитесь в ветеринарную клинику.</p><dl class="panel flush"><div><dt>Маршрут</dt><dd>Остановлен по вашему выбору</dd></div><div><dt>Навык</dt><dd>Не оценён</dd></div></dl>`),footer(`${cta('review-ready','Открыть разбор')}${backMap}`)),
  outcome: () => layout(toolbar('map-done','Итог'),page('Маршрут завершён',`<dl class="panel flush"><div><dt>Маршрут</dt><dd>Все 4 этапа пройдены</dd></div><div><dt>Навык</dt><dd>Не оценён</dd></div></dl>${note('Разбор не меняет прогресс и статус навыка.')}`),footer(`${cta('review-ready','Открыть разбор')}${link('map-done','К карте')}`)),
  review: () => layout(top('Мята'),page('Разбор',`${pill('Откроется после завершения или остановки','info')}<p>Посмотрите, что получилось, что можно улучшить и чего пока не знаем.</p>
    <article class="panel stack">${pill('Пример на тестовом фото','sample')}${previewPhoto}<h2>Лоток рядом с мисками</h2>${link('review-example','Посмотреть пример')}</article>
    <details><summary>Что проверяет разбор</summary><ul class="public-criteria"><li>Что видно на фото и что известно из записей.</li><li>Где данных не хватает и нельзя сделать вывод.</li></ul></details>${mockSources}`),nav('review')),
  'review-ready': () => layout(top('Мята'),page('Разбор вашего пути',`<p>Для автоматического разбора можно отправить выбранные фото и записи. Сначала покажем, что передаётся.</p>${cta('consent','Посмотреть, что отправится')}${link('review-example','Открыть пример без отправки')}`),nav('review')),
  consent: () => layout(toolbar('review-ready','Разбор'),page('Перед отправкой',`${pill('GigaChat через Cloud.ru','info')}
    <details><summary>2 фото и 3 записи в примере</summary><p>Фото: litter-next-to-food.jpg, litter-used-urine.jpg</p></details>
    <dl class="panel flush"><div><dt>Что отправим</dt><dd>Выбранные записи, фото без метаданных (до 4), критерии, версию и итог маршрута.</dd></div><div><dt>Что не отправим</dt><dd>Имя, кличку, профиль и полный дневник.</dd></div></dl>
    <details class="cost"><summary>Оценка стоимости: 0 ₽ в примере</summary><p>Макет для бесплатной модели. В продукте здесь актуальная оценка, модель и условия для выбранных файлов. Сервис: GigaChat через Cloud.ru.</p></details>
    ${note('Путь и дневник сохранятся, даже если вы ничего не отправите.')}`),footer(`${cta('review-pending','Разрешить отправку')}${link('review-declined','Не отправлять')}`)),
  'review-declined': () => layout(top('Мята'),page('Без отправки',`<p>Ничего не отправлено. Прогресс и дневник сохранены.</p>${link('review-example','Посмотреть пример')}`),nav('review')),
  'review-pending': () => layout(toolbar('review-ready','Разбор'),page('Готовим разбор…',`${pill('Данные отправлены','info')}<p>Можно вернуться к карте. Разбор появится здесь, когда будет готов.</p>`),footer(backMap)),
  'review-error': () => layout(toolbar('review-ready','Разбор'),page('Не удалось получить разбор',`<div class="notice row" role="alert">${icon('alert')}Сервис не ответил вовремя.</div><p>Прогресс и дневник сохранены. Можно отправить запрос ещё раз или отдельно открыть пример.</p>${link('review-example','Открыть пример без отправки')}`),footer(`${cta('consent','Повторить запрос')}${link('review-ready','Не повторять')}`)),
  'review-report': () => report(false),
  'review-example': () => report(true),
  'review-quiz': () => layout(toolbar('review-report','Разбор'),page('Вопрос про уборку',`${choices('Как часто вы будете убирать наполнитель?',['Минимум раз в день — убирать комки и отходы','Раз в неделю, если появится запах','Только когда котик перестанет ходить в лоток'])}<div id="feedback" aria-live="polite"></div>${mockSources}`),footer('<button class="btn primary" data-theory="cleaning" data-check="radio" disabled>Ответить</button>')),
  journal: () => journal(),
  'journal-no-photo': () => journal('no-photo'),
  'journal-empty': () => journal('empty'),
};

const app = document.querySelector('#app');
function go(to) { location.hash = to; }
function render(focus = false) {
  const key = location.hash.slice(1);
  app.innerHTML = (Object.hasOwn(routes,key) ? routes[key] : routes['map-new'])();
  const title = app.querySelector('h1');
  document.title = `${title.textContent} — Спаси друга`;
  if (focus) title.focus({ preventScroll: true });
  const delayed = app.querySelector('.brief-go');
  if (delayed) setTimeout(() => { delayed.hidden = false; },1500);
}
app.addEventListener('input', () => {
  const btn = app.querySelector('[data-check]');
  if (!btn) return;
  const kind = btn.dataset.check;
  const checked = app.querySelectorAll('fieldset input:checked').length;
  btn.disabled = !(kind === 'all' ? checked === 4 : kind === 'radio' ? checked === 1 : app.querySelector('textarea').value.trim());
});
app.addEventListener('change', event => {
  if (event.target.type === 'file' && event.target.files.length) {
    go(/\.(jpe?g|png|webp)$/i.test(event.target.files[0].name) ? 'checklist' : 'photo-error');
  }
});
app.addEventListener('click', event => {
  const btn = event.target.closest('button');
  if (!btn) return;
  if (btn.id === 'stop') app.querySelector('dialog').showModal();
  if (btn.dataset.next) go(btn.dataset.next);
  const radios = [...app.querySelectorAll('input[type=radio]')];
  const picked = radios.findIndex(radio => radio.checked);
  if (btn.dataset.theory) {
    const isL1 = btn.dataset.theory === 'l1';
    const correct = picked === (isL1 ? 1 : 0);
    app.querySelector('#feedback').innerHTML = correct
      ? `<div class="panel stack"><strong>Верно.</strong>${isL1 ? cta('check','К проверке этапа') : link('review-report','К разбору')}</div>`
      : '<p class="notice">Пока нет. Выберите другой ответ.</p>';
  }
  if (btn.dataset.q0) {
    if (btn.dataset.q0 === 'fit' && picked === 0) return go('q0-safety');
    if (btn.dataset.q0 === 'safety' && picked === 0) return go('stages-start');
    if (btn.dataset.q0 === 'safety' && picked === 1) return go('stopped');
    const copy = btn.dataset.q0 === 'safety'
      ? 'Выберите «Есть причина или я сомневаюсь» и нажмите «Подтвердить ответ», чтобы остановить маршрут и получить памятку, или «Сейчас нет такой причины», чтобы продолжить. При сомнениях обратитесь в ветеринарную клинику.'
      : picked === 1 ? 'По выбранному ответу этот учебный маршрут не подходит. Задание не запускалось.'
        : 'Нужен более определённый ответ, чтобы начать маршрут. Если сомневаетесь, выберите «Есть проблема, которую ещё не оценил ветеринар»: маршрут не запустится, пока проблему не оценит ветеринар.';
    app.querySelector('.form-feedback')?.remove();
    const feedback = document.createElement('p');
    feedback.className = 'notice form-feedback';
    feedback.setAttribute('role','alert');
    feedback.textContent = copy;
    app.querySelector('fieldset').after(feedback);
    feedback.scrollIntoView({block:'nearest'});
  }
});
window.addEventListener('hashchange', () => render(true));
render();
})();
