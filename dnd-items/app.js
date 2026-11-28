(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const data = globalThis.CATALOG_DATA;
  if (!data?.entries?.length) {
    $('results').textContent = 'Не удалось загрузить каталог. Проверь наличие файла data.js рядом с index.html.';
    return;
  }
  const C = CatalogCore, items = data.kind === 'items', entries = data.entries;
  const byId = new Map(entries.map(e => [e.id, e]));
  const allGroups = C.groups(entries);
  const totalCards = allGroups.size;
  let comparisonEntries = [], preferredEdition = '2024';
  const key = 'dnd-catalog:' + data.kind + ':v1';
  const pageSize = 40;
  let state = C.emptyState(), selectedId = null, page = 1, descending = false, toastTimer;
  let filters = defaults();
  function defaults() { return { query: '', edition: '', paired: false, favorites: false, category: [], source: '', school: '', className: '', itemClass: '', itemRace: '', itemCaster: '', requirementMode: '', levels: [], rarities: [], magic: items ? [true] : undefined, concentration: '', ritual: '', attunement: '', minPrice: '', maxPrice: '', maxWeight: '', tags: [], tagMode: 'all' }; }
  function warning(message) { $('storage-warning').textContent = message; $('storage-warning').hidden = false; }
  try {
    const saved = localStorage.getItem(key);
    if (saved) state = C.validateBackup(JSON.parse(saved), data.kind, new Set(byId.keys())).state;
    document.documentElement.dataset.theme = localStorage.getItem('dnd-catalog:theme') || 'dark';
    preferredEdition = localStorage.getItem('dnd-catalog:edition') || '2024';
  } catch (error) { warning('Не удалось прочитать сохранённые данные. Они не удалены. Перед изменениями сохрани прежнюю резервную копию, если она есть.'); }
  function save() {
    try { localStorage.setItem(key, JSON.stringify(backup())); }
    catch (error) { warning('Браузер не сохранил изменения. Скачай резервную копию через «Мои данные», прежде чем закрывать страницу.'); }
  }
  function backup() { return { version: 1, kind: data.kind, exportedAt: new Date().toISOString(), favorites: state.favorites, tags: state.tags }; }
  function toast(message) { clearTimeout(toastTimer); $('toast').textContent = message; $('toast').hidden = false; toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000); }
  function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; }
  function descriptionNode(entry) {
    const node = el('div', 'description');
    if (entry.descriptionHtml) { node.classList.add('rich-description'); node.innerHTML = CatalogRichText.sanitize(entry.descriptionHtml, entry.url); }
    else node.textContent = entry.description || '';
    return node;
  }
  function button(text, className, action) { const node = el('button', className, text); node.type = 'button'; node.onclick = action; return node; }
  function unique(field) { return [...new Set(entries.flatMap(e => Array.isArray(e[field]) ? e[field] : e[field] ? [e[field]] : []))].sort(C.compare); }
  function section(title) { const node = el('section', 'filter-section'); node.append(el('h3', '', title)); $('filters').append(node); return node; }
  function selectField(parent, label, field, options, empty = 'Все') {
    const wrapper = el('label', 'field'); wrapper.append(el('span', '', label));
    const select = el('select'); select.dataset.filter = field;
    for (const [value, text] of [...(empty === null ? [] : [['', empty]]), ...options.map(v => Array.isArray(v) ? v : [v, v])]) { const option = el('option', '', text); option.value = value; select.append(option); }
    select.value = filters[field]; select.onchange = () => { filters[field] = select.value; changed(); };
    wrapper.append(select); parent.append(wrapper);
  }
  function chips(parent, field, options, small = false) {
    const row = el('div', 'chips');
    for (const [value, label] of options) {
      const node = button(label, 'chip' + (small ? ' level-chip' : ''), () => {
        filters[field] = filters[field].includes(value) ? filters[field].filter(v => v !== value) : [...filters[field], value];
        node.setAttribute('aria-pressed', String(filters[field].includes(value))); changed();
      });
      node.setAttribute('aria-pressed', String(filters[field].includes(value))); row.append(node);
      if (field === 'rarities') { node.classList.add('rarity-filter'); node.dataset.rarity = String(entries.find(entry => entry.rarity === value)?.rarityRank ?? 8); }
    }
    parent.append(row); return row;
  }
  function check(parent, label, field) {
    const wrapper = el('label', 'check'), input = el('input'); input.type = 'checkbox'; input.checked = filters[field];
    input.onchange = () => { filters[field] = input.checked; changed(); }; wrapper.append(input, document.createTextNode(label)); parent.append(wrapper);
  }
  function numberField(parent, label, field) {
    const wrapper = el('label', 'field'); wrapper.append(el('span', '', label)); const input = el('input'); input.type = 'number'; input.min = '0'; input.step = 'any'; input.placeholder = 'Без ограничения'; input.value = filters[field];
    input.oninput = () => { if (input.validity.valid) { filters[field] = input.value; changed(); } }; wrapper.append(input); parent.append(wrapper);
  }
  function drawFilters() {
    $('filters').replaceChildren();
    const editions = section('Редакция'); selectField(editions, 'Правила', 'edition', [['2014', 'D&D 2014'], ['2024', 'D&D 2024']], 'Обе редакции'); check(editions, 'Есть версия в обеих', 'paired');
    const mine = section('Моя коллекция'); check(mine, 'Только избранное', 'favorites');
    if (items) {
      chips(section('Природа предмета'), 'magic', [[true, 'Магические'], [false, 'Немагические']]);
      chips(section('Редкость'), 'rarities', unique('rarity').sort((a, b) => (entries.find(e => e.rarity === a)?.rarityRank ?? 99) - (entries.find(e => e.rarity === b)?.rarityRank ?? 99)).map(v => [v, v]));
      const categories = section('Категории'); categories.id = 'category-filters';
      chips(categories, 'category', unique('category').map(value => [value, value]));
      categories.append(el('p', 'small', 'Можно выбрать несколько. Если ничего не выбрано — показаны все категории.'));
      const type = section('Свойства'); selectField(type, 'Настройка', 'attunement', [['yes', 'Требуется'], ['no', 'Не требуется']]);
      const access = section('Требования к персонажу');
      selectField(access, 'Класс персонажа', 'itemClass', C.itemClassNames, 'Любой / не выбран');
      selectField(access, 'Раса / происхождение', 'itemRace', [...new Set([...C.itemRaceNames,...entries.flatMap(e=>e.requirements?.races||[])])].sort(C.compare).map(value=>[value,value]).concat([['Другая раса','Другая раса']]), 'Любая / не выбрана');
      selectField(access, 'Умеет накладывать заклинания', 'itemCaster', [['yes','Да'],['no','Нет']], 'По выбранному классу');
      selectField(access, 'Ограничения', 'requirementMode', [['none','Без особых требований'],['class','Только с требованием к классу'],['race','Только с требованием к расе'],['caster','Только для заклинателей'],['other','Есть прочие условия'],['noOther','Без прочих условий']], 'Любые');
      access.append(el('p','small','Класс и раса включают предметы без таких ограничений. Для подклассов и расовых заклинаний укажи умение накладывать заклинания отдельно. Мировоззрение и другие особые условия смотри в карточке.'));
      const price = section('Цена и вес'); numberField(price, 'Цена от, зм', 'minPrice'); numberField(price, 'Цена до, зм', 'maxPrice'); numberField(price, 'Вес до, фунты', 'maxWeight'); price.append(el('p', 'small', 'При ограничении записи без указанного значения скрываются.'));
    } else {
      chips(section('Уровень заклинания'), 'levels', Array.from({ length: 10 }, (_, i) => [i, String(i)]), true);
      const school = section('Магия'); selectField(school, 'Школа', 'school', unique('school')); selectField(school, 'Класс', 'className', unique('classes'));
      selectField(school, 'Концентрация', 'concentration', [['yes', 'С концентрацией'], ['no', 'Без концентрации']]); selectField(school, 'Ритуал', 'ritual', [['yes', 'Можно ритуалом'], ['no', 'Без ритуала']]);
    }
    selectField(section('Происхождение'), 'Источник', 'source', unique('source'));
    const tags = section('Теги'); tags.id = 'tag-filters'; drawTagFilters();
  }
  function drawTagFilters() {
    const section = $('tag-filters'); section.replaceChildren(el('h3', '', 'Теги'));
    const tags = [...new Set(entries.flatMap(e => C.tagsFor(e, state)))].sort(C.compare);
    if (!tags.length) { section.append(el('p', 'tag-empty', 'Добавь свой первый тег в карточке. Здесь появится фильтр.')); return; }
    selectField(section, 'Совпадение', 'tagMode', [['all', 'Все выбранные'], ['any', 'Любой выбранный']], null);
    const bonusNames = ['бонус к КД', 'бонус к атаке', 'бонус к атаке заклинанием', 'бонус к урону', 'бонус к Сл спасбросков', 'бонус к своим спасброскам', 'преимущество на атаки', 'преимущество на атаки заклинаниями', 'преимущество на спасброски'];
    const special = new Set(bonusNames);
    const bonuses = tags.filter(t => bonusNames.includes(t));
    if (bonuses.length) { const group = el('div', 'tag-filter-group'); group.append(el('h4', '', 'Бонусы и преимущества')); chips(group, 'tags', bonuses.map(t => [t, t])); group.append(el('p', 'small', '«Бонус к атаке» — оружием и безоружными ударами. Для атак заклинаниями — отдельный тег.')); section.append(group); }
    for (const [parent, prefix, label, anyLabel, typeLabel] of [
      ['сопротивление урону', 'сопротивление: ', 'Сопротивление урону', 'Любое сопротивление', 'Типы урона'],
      ['иммунитет к урону', 'иммунитет: ', 'Иммунитет к урону', 'Любой иммунитет', 'Типы урона'],
      ['защита от состояний', 'защита: ', 'Защита от состояний', 'Любая защита', 'Состояния']
    ]) {
      const specific = tags.filter(t => t.startsWith(prefix));
      special.add(parent); specific.forEach(t => special.add(t));
      if (!tags.includes(parent) && !specific.length) continue;
      const group = el('div', 'tag-filter-group'); group.append(el('h4', '', label));
      if (tags.includes(parent)) chips(group, 'tags', [[parent, anyLabel]]);
      if (specific.length) {
        const details = el('details', 'tag-type-details'); details.open = specific.some(t => filters.tags.includes(t));
        details.append(el('summary', '', typeLabel)); chips(details, 'tags', specific.map(t => [t, t.slice(prefix.length)])); group.append(details);
      }
      section.append(group);
    }
    const other = tags.filter(t => !special.has(t));
    if (other.length) { const group = el('div', 'tag-filter-group'); group.append(el('h4', '', 'Другие свойства и свои теги')); chips(group, 'tags', other.map(t => [t, t])); section.append(group); }
  }
  function changed() { page = 1; renderList(); }
  function list() { return C.sort(C.catalogView(entries, filters, state, preferredEdition), $('sort').value, descending); }
  function rarityBadge(entry) {
    const badge = el('span', 'rarity-badge', entry.rarity);
    badge.dataset.rarity = String(entry.rarityRank ?? 8);
    return badge;
  }
  function itemPrice(entry) { return entry.price == null ? entry.priceText || price(entry.price) : price(entry.price); }
  function price(value) { return value == null ? 'Цена не указана' : new Intl.NumberFormat('ru', { maximumFractionDigits: 2 }).format(value) + ' зм'; }
  function meta(entry) { return items ? [entry.category, entry.rarity, price(entry.price)].filter(Boolean).join(' · ') : [entry.level === 0 ? 'Заговор' : `${entry.level} ур.`, entry.school, entry.castTime, entry.concentration ? 'Концентрация' : '', entry.ritual ? 'Ритуал' : ''].filter(Boolean).join(' · '); }
  function favorite(entry, compact) {
    const versions = C.variants(entries, entry), ids = new Set(versions.map(e => e.id));
    const selected = state.favorites.some(id => ids.has(id));
    const node = button(compact ? selected ? '★' : '☆' : selected ? '★ В избранном' : '☆ В избранное', compact ? 'favorite' : 'primary', () => {
      state.favorites = selected ? state.favorites.filter(id => !ids.has(id)) : [...state.favorites, versions[0].id];
      const scrollTop = $('detail').scrollTop;
      save(); renderList(); if (selectedId) { drawDetail(); $('detail').scrollTop = scrollTop; }
      const focus = compact ? [...document.querySelectorAll('.catalog-row')].find(row => row.dataset.group === C.groupKey(entry))?.querySelector('.favorite') : $('detail').querySelector('.primary');
      (focus || $('search')).focus({ preventScroll: true });
    });
    node.setAttribute('aria-pressed', String(selected)); node.setAttribute('aria-label', (selected ? 'Убрать из избранного: ' : 'В избранное: ') + entry.name); return node;
  }
  function renderList() {
    const visible = list(); const pages = Math.max(1, Math.ceil(visible.length / pageSize)); page = Math.min(page, pages);
    $('result-count').textContent = `${visible.length.toLocaleString('ru')} из ${totalCards.toLocaleString('ru')}`;
    $('results').replaceChildren();
    if (!visible.length) { const empty = el('div', 'empty'); empty.append(el('h2', '', 'Ничего не нашлось'), el('p', '', 'Попробуй другой запрос или сбрось фильтры.'), button('Сбросить фильтры', 'quiet', reset)); $('results').append(empty); }
    const fragment = document.createDocumentFragment();
    const effectiveState = C.sharedState(entries, state);
    for (const entry of visible.slice((page - 1) * pageSize, page * pageSize)) {
      const row = el('div', 'catalog-row' + (selectedId && C.groupKey(byId.get(selectedId)) === C.groupKey(entry) ? ' selected' : '')); row.dataset.id = entry.id; row.dataset.group = C.groupKey(entry);
      if (items) row.dataset.rarity = String(entry.rarityRank ?? 8);
      const open = button('', 'entry-button', () => openEntry(entry.id));
      const name = el('span', 'entry-name', entry.name); if (entry.nameEn) name.append(el('span', 'entry-en', entry.nameEn));
      const metadata = el('span', 'entry-meta'); metadata.append(el('span', 'entry-badge', entry.edition));
      if (items) metadata.append(document.createTextNode(entry.category + (entry.equipmentType && entry.equipmentType !== entry.category ? ' (' + entry.equipmentType + ')' : '') + ' · '), rarityBadge(entry));
      else metadata.append(document.createTextNode(meta(entry)));
      open.append(name);
      if (items) open.append(el('span', 'entry-price', itemPrice(entry)));
      open.append(metadata);
        for (const requirement of C.editionRequirementRows(entries,entry,filters)) {
          const line=el('span','entry-meta requirement-row'+(requirement.matched?'':' unmatched'));
          const text=requirement.text+(requirement.matched?'':' — не подходит под фильтры');
          line.title=text;line.append(el('span','tag-year',requirement.edition),el('span','requirement-text',text));open.append(line);
        }
      const editionTags = el('span', 'edition-tag-list');
      for (const version of C.editionTagRows(entries, entry, filters)) {
        const line = el('span', 'edition-tag-row' + (version.matched ? '' : ' unmatched'));
        line.dataset.edition = version.edition;
        line.append(el('span', 'tag-year', version.edition));
        if (version.tags.length) version.tags.forEach(tag => line.append(el('span', 'tiny-tag', tag)));
        else line.append(el('span', 'no-version-tags', 'Теги пока не добавлены'));
        if (!version.matched) line.append(el('span', 'version-filter-note', 'Не подходит под фильтры'));
        else if (version.matchingEditions?.length === 1) line.append(el('span', 'version-filter-note', 'Под фильтры подходит: ' + version.matchingEditions[0]));
        editionTags.append(line);
      }
      open.append(editionTags);
      const ownTags = effectiveState.tags[entry.id] || [];
      if (ownTags.length) {
        const holder = el('span', 'entry-tags own-list-tags'); holder.append(el('span', 'tag-year', 'Мои'));
        ownTags.forEach(tag => holder.append(el('span', 'tiny-tag', tag))); open.append(holder);
      }
      row.append(open, favorite(entry, true)); fragment.append(row);
    }
    $('results').append(fragment); $('page-info').textContent = `${page} / ${pages}`; $('previous').disabled = page === 1; $('next').disabled = page === pages;
    drawActive();
  }
  function drawActive() {
    $('active-filters').replaceChildren();
      const labels = { edition: 'Редакция', paired: 'Обе версии', favorites: 'Избранное', category: 'Категория', source: 'Источник', school: 'Школа', className: 'Класс', itemClass: 'Класс персонажа', itemRace: 'Раса', itemCaster: 'Заклинатель', requirementMode: 'Требования', concentration: 'Концентрация', ritual: 'Ритуал', attunement: 'Настройка', minPrice: 'Цена от', maxPrice: 'Цена до', maxWeight: 'Вес до' };
    for (const [key, value] of Object.entries(filters)) {
      if (key === 'query' || key === 'tagMode' || value == null || value === '' || value === false || key === 'magic' && value.length === 2) continue;
      const values = Array.isArray(value) ? value : [value];
      if (key === 'magic' && !values.length) $('active-filters').append(button('Предметы скрыты ×', 'active-filter', () => { filters.magic = [true, false]; drawFilters(); changed(); }));
      for (const v of values) {
          const readable = key==='requirementMode'?({none:'без особых требований',class:'по классу',race:'по расе',caster:'заклинатель',other:'прочие условия',noOther:'без прочих условий'}[v]||v):v;
          let text = key === 'magic' ? v ? 'Магические' : 'Немагические' : key === 'levels' ? `${v} ур.` : key === 'tags' ? `#${v}` : key === 'rarities' ? v : `${labels[key] || key}${v === true ? '' : ': ' + (readable === 'yes' ? 'да' : readable === 'no' ? 'нет' : readable)}`;
        $('active-filters').append(button(text + ' ×', 'active-filter', () => { filters[key] = Array.isArray(value) ? filters[key].filter(x => x !== v) : typeof value === 'boolean' ? false : ''; drawFilters(); changed(); }));
      }
    }
  }
  let returnFocus = null, detailModal = false;
  const detailBackdrop = el('div', 'detail-backdrop'); detailBackdrop.hidden = true;
  detailBackdrop.setAttribute('aria-hidden', 'true'); document.body.append(detailBackdrop);
  detailBackdrop.onclick = () => { if (detailModal) toggleDetailModal(); else closeDetail(); };
  function updateDetailMode() {
    const modal = !!selectedId && (window.innerWidth <= 1000 || detailModal);
    $('detail').classList.toggle('is-modal', !!selectedId && detailModal);
    detailBackdrop.hidden = !modal;
    if (modal) { $('detail').setAttribute('role', 'dialog'); $('detail').setAttribute('aria-modal', 'true'); }
    else { $('detail').removeAttribute('role'); $('detail').removeAttribute('aria-modal'); }
    document.body.style.overflow = modal ? 'hidden' : '';
    for (const node of [document.querySelector('.masthead'), document.querySelector('.intro'), document.querySelector('.filters'), $('catalog'), document.querySelector('footer')]) node.inert = modal;
  }
  function toggleDetailModal() {
    detailModal = !detailModal;
    const scrollTop = $('detail').scrollTop;
    drawDetail(); updateDetailMode(); $('detail').scrollTop = scrollTop;
    $('detail').focus({ preventScroll: true });
  }
  function openEntry(id, navigating = false) { if (!navigating) returnFocus = document.activeElement; selectedId = id; drawDetail(); renderList(); $('detail').classList.add('is-open'); updateDetailMode(); $('detail').scrollTop = 0; $('detail').tabIndex = -1; $('detail').focus({ preventScroll: true }); }
  function navigateEntry(direction) {
    const visible = list(), current = byId.get(selectedId);
    const index = visible.findIndex(entry => C.groupKey(entry) === C.groupKey(current));
    if (index < 0 || !visible[index + direction]) return;
    page = Math.floor((index + direction) / pageSize) + 1;
    openEntry(visible[index + direction].id, true);
  }
  let swipe = null;
  const swipeEnabled = () => items && selectedId && (detailModal || window.innerWidth <= 1000) && !$('data-dialog').open && !$('compare-dialog').open;
  $('detail').addEventListener('touchstart', event => {
    swipe = null;
    if (!swipeEnabled() || event.touches.length !== 1 || event.target.closest('button, a, input, textarea, select, [contenteditable], .description-table')) return;
    const touch = event.touches[0];
    if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) return;
    swipe = { id: selectedId, x: touch.clientX, y: touch.clientY, time: Date.now(), horizontal: false };
  }, { passive: true });
  $('detail').addEventListener('touchmove', event => {
    if (!swipe) return;
    if (event.touches.length !== 1 || !swipeEnabled()) { swipe = null; return; }
    const dx = event.touches[0].clientX - swipe.x, dy = event.touches[0].clientY - swipe.y;
    if (!swipe.horizontal && Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) { swipe = null; return; }
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) swipe.horizontal = true;
    if (swipe.horizontal && event.cancelable) event.preventDefault();
  }, { passive: false });
  $('detail').addEventListener('touchend', event => {
    const gesture = swipe; swipe = null;
    if (!gesture || !gesture.horizontal || !swipeEnabled() || gesture.id !== selectedId || event.touches.length || Date.now() - gesture.time > 900 || !window.getSelection()?.isCollapsed) return;
    const touch = event.changedTouches[0]; if (!touch) return;
    const dx = touch.clientX - gesture.x, dy = touch.clientY - gesture.y;
    if (Math.abs(dx) >= 60 && Math.abs(dx) > Math.abs(dy) * 1.5) navigateEntry(dx < 0 ? 1 : -1);
  }, { passive: true });
  $('detail').addEventListener('touchcancel', () => { swipe = null; }, { passive: true });
  function closeDetail() { selectedId = null; detailModal = false; $('detail').classList.remove('is-open'); updateDetailMode(); $('detail').replaceChildren(); const holder = el('div', 'detail-placeholder'); holder.append(el('span', '', '✧'), el('h2', '', 'Открой страницу'), el('p', '', 'Выбери запись в каталоге.')); $('detail').append(holder); renderList(); const target = returnFocus?.isConnected ? returnFocus : $('search'); target.focus({ preventScroll: true }); }
  function drawDetail() {
    const original = byId.get(selectedId); if (!original) return;
    const entry = original;
    const detail = $('detail'); detail.replaceChildren(); const content = el('div', 'detail-content');
    const head = el('div', 'detail-head'); const close = button('×', 'detail-close', closeDetail); close.setAttribute('aria-label', 'Закрыть карточку');
    head.append(el('span', 'detail-category', items ? entry.magic ? 'Магический предмет' : 'Снаряжение' : entry.level === 0 ? 'Заговор' : `Заклинание · ${entry.level} уровень`));
    const controls = el('div', 'detail-controls');
    if (items) {
      const visible = list(), index = visible.findIndex(e => C.groupKey(e) === C.groupKey(entry));
      for (const [direction, label, text] of [[-1, 'Предыдущий предмет (←)', '←'], [1, 'Следующий предмет (→)', '→']]) {
        const node = button(text, 'quiet detail-navigate', () => navigateEntry(direction)); node.setAttribute('aria-label', label); node.title = label;
        node.disabled = index < 0 || !visible[index + direction]; controls.append(node);
      }
      const expand = button(detailModal ? 'Свернуть' : 'Открыть в окне', 'quiet detail-expand', toggleDetailModal);
      expand.setAttribute('aria-pressed', String(detailModal)); expand.title = 'Просмотр в окне (F)'; controls.append(expand);
    }
    controls.append(close); head.append(controls);
    content.append(head, el('h2', '', entry.name));
    if (items) { const summary = el('div', 'detail-summary'); summary.append(rarityBadge(entry), el('p', 'detail-price', 'Цена: ' + itemPrice(entry))); content.append(summary); }
    if (items && entry.equipmentType && entry.equipmentType !== entry.category) content.append(el('p', 'detail-equipment-type', entry.category + ': ' + entry.equipmentType));
    if (entry.nameEn) content.append(el('p', 'name-en', entry.nameEn));
    if (items) content.append(el('p', 'small keyboard-hint', '← / → — предметы · ↑ / ↓ — прокрутка · Пробел / Enter — избранное · F — окно · Esc — назад'));
    if (items) content.append(el('p', 'small swipe-hint', 'Свайп влево — следующий предмет, вправо — предыдущий.'));
    const versions = C.variants(entries, original);
    const switcher = el('div', 'version-switcher');
    for (const version of versions) {
      const node = button(version.edition, 'chip', () => { selectedId = version.id; preferredEdition = version.edition; try { localStorage.setItem('dnd-catalog:edition', preferredEdition); } catch {} drawDetail(); renderList(); $('detail').scrollTop = 0; $('detail').querySelector('.version-switcher .chip[aria-pressed=true]').focus({ preventScroll: true }); });
      node.setAttribute('aria-pressed', String(version.id === original.id)); switcher.append(node);
    }
    if (versions.length > 1) switcher.append(button('Сравнить 2014 и 2024', 'quiet compare-trigger', () => openComparison(original)));
    else switcher.append(el('span', 'small', `Связанная версия ${entry.edition === '2014' ? '2024' : '2014'} в каталоге не найдена.`));
    content.append(switcher);
    const stats = el('dl', 'detail-dl');
    const fields = items ? [['Категория', entry.category], ['Редкость', entry.rarity], ['Настройка', entry.attunement ? 'Требуется' : 'Не требуется'], ['Требования', C.requirementText(entry)], ['Цена', entry.priceText || price(entry.price)], ['Вес', entry.weight == null ? 'Не указан' : `${entry.weight} фнт.`]] : [['Школа', entry.school], ['Время', entry.castTime], ['Дистанция', entry.range], ['Компоненты', entry.components], ['Длительность', entry.duration], ['Концентрация', entry.concentration ? 'Да' : 'Нет'], ['Ритуал', entry.ritual ? 'Да' : 'Нет'], ['Классы', (entry.classes || []).join(', ')]];
    for (const [label, value] of fields) if (value && !(items && ['Цена', 'Редкость'].includes(label))) { const dd = el('dd', '', value); stats.append(el('dt', '', label), dd); }
    content.append(stats);
    if (entry.description || entry.descriptionHtml) content.append(descriptionNode(entry));
    if (!entry.description) content.append(el('p', 'small', 'Описание отсутствует в локальной копии. Ссылка на источник — ниже.'));
    const actions = el('div', 'detail-actions'); actions.append(favorite(entry, false));
    if (entry.url && /^https:\/\/(?:next\.)?dnd\.su\//.test(entry.url)) { const link = el('a', '', 'Читать на dnd.su ↗'); link.href = entry.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; actions.append(link); }
    content.append(actions);
    const editor = el('section', 'tag-editor'); editor.append(el('h3', '', 'Свои теги'), el('p', 'small', 'Твои метки для поиска и фильтрации.'));
    const tags = el('div', 'chips');
    for (const tag of C.sharedState(entries, state).tags[entry.id] || []) {
      const node = button('#' + tag + ' ×', 'own-tag', () => {
        for (const version of versions) if (state.tags[version.id]) { state.tags[version.id] = state.tags[version.id].filter(t => t !== tag); if (!state.tags[version.id].length) delete state.tags[version.id]; }
        save(); drawTagFilters(); renderList(); drawDetail();
      }); node.setAttribute('aria-label', 'Удалить тег ' + tag); tags.append(node);
    }
    if ((entry.tags || []).length) { const base = el('p', 'small', 'Из каталога: ' + entry.tags.join(' · ')); editor.append(base); }
    editor.append(tags);
    const form = el('form', 'tag-form'), input = el('input'); input.maxLength = 60; input.placeholder = 'Например, для моей кампании'; input.setAttribute('aria-label', 'Новый тег'); const add = el('button', '', '+'); add.type = 'submit'; add.setAttribute('aria-label', 'Добавить тег');
    form.append(input, add); form.onsubmit = event => { event.preventDefault(); const tag = input.value.trim().replace(/\s+/g, ' '); if (!tag) return; const shared = C.sharedState(entries, state).tags[entry.id] || [], canonical = versions[0].id; if (shared.length >= 100) return toast('Не более 100 тегов на запись.'); if (!shared.some(t => C.norm(t) === C.norm(tag))) state.tags[canonical] = [...(state.tags[canonical] || []), tag]; save(); drawTagFilters(); renderList(); drawDetail(); $('detail').querySelector('.tag-form input').focus(); };
    editor.append(form); content.append(editor, el('p', 'detail-source', `${entry.source || 'dnd.su'} · Редакция ${entry.edition || data.edition}`)); detail.append(content);
  }
  function comparisonFields(entry) {
    return items ? [['Категория', entry.category], ['Тип', entry.equipmentType], ['Редкость', entry.rarity], ['Настройка', entry.attunement ? 'Требуется' : 'Не требуется'], ['Требования', C.requirementText(entry)||'Без особых требований'], ['Цена', entry.priceText || price(entry.price)]] : [['Уровень', String(entry.level)], ['Школа', entry.school], ['Время', entry.castTime], ['Дистанция', entry.range], ['Компоненты', entry.components], ['Длительность', entry.duration], ['Концентрация', entry.concentration ? 'Да' : 'Нет'], ['Ритуал', entry.ritual ? 'Да' : 'Нет'], ['Классы', (entry.classes || []).join(', ')]];
  }
  function drawComparison() {
    const versions = comparisonEntries;
    if (versions.length !== 2) return;
    $('comparison').replaceChildren();
    versions.forEach(entry => {
      const column = el('section', 'comparison-column');
      column.append(el('span', 'comparison-edition', `D&D ${entry.edition}`), el('h3', '', entry.name));
      const fields = comparisonFields(entry);
      const dl = el('dl', 'detail-dl');
      fields.forEach(([label, value]) => { const dd = el('dd'); dd.append(items && label === 'Редкость' ? rarityBadge(entry) : document.createTextNode(value || 'Не указано')); dl.append(el('dt', '', label), dd); });
      column.append(dl);
      if (entry.description) {
        const desc = el('div', 'comparison-description');
        desc.append(descriptionNode(entry));
        column.append(desc);
      }
      const link = el('a', 'small', `Источник ${entry.edition} ↗`); link.href = entry.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; column.append(link); $('comparison').append(column);
    });
  }
  function openComparison(entry) {
    comparisonEntries = C.variants(entries, entry); if (comparisonEntries.length !== 2) return;
    $('compare-title').textContent = entry.name + ' · 2014 / 2024'; drawComparison(); $('compare-dialog').showModal();
  }
  function reset() { filters = defaults(); $('search').value = ''; drawFilters(); changed(); }
  document.documentElement.dataset.kind = data.kind;
  $('title').textContent = items ? 'Сокровищница' : 'Гримуар'; document.title = items ? 'Сокровищница · Каталог предметов' : 'Гримуар · Каталог заклинаний';
  $('subtitle').textContent = items ? 'От походного рюкзака до древнего артефакта. Всё в одном месте.' : 'Любая школа. Любой класс. Магия, которую легко найти.';
  $('collection-info').textContent = `${totalCards.toLocaleString('ru')} ${items ? 'предметов' : 'заклинаний'} · dnd.su · 5e ${data.edition}`;
  document.querySelector('.edition').textContent = '2014 + 2024';
  $('source-note').append(document.createTextNode('Основа: ')); const sourceLink = el('a', '', 'dnd.su'); sourceLink.href = items ? 'https://dnd.su/items/' : 'https://dnd.su/spells/'; sourceLink.target = '_blank'; sourceLink.rel = 'noopener noreferrer'; $('source-note').append(sourceLink, document.createTextNode(` · Снимок ${data.updatedAt}`));
  const sorts = items ? [['name', 'Название'], ['edition', 'Редакция'], ['rarityRank', 'Редкость'], ['price', 'Цена'], ['weight', 'Вес'], ['category', 'Категория'], ['source', 'Источник']] : [['name', 'Название'], ['edition', 'Редакция'], ['level', 'Уровень'], ['school', 'Школа'], ['castTime', 'Время (текст)'], ['range', 'Дистанция (текст)'], ['duration', 'Длительность (текст)'], ['source', 'Источник']];
  for (const [value, label] of sorts) { const option = el('option', '', label); option.value = value; $('sort').append(option); }
  $('sort').value = items ? 'name' : 'level'; $('sort').onchange = changed;
  $('direction').onclick = () => { descending = !descending; $('direction').setAttribute('aria-pressed', String(descending)); $('direction').textContent = descending ? '↓' : '↑'; changed(); };
  let searchTimer; $('search').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { filters.query = $('search').value; changed(); }, 120); };
  $('reset').onclick = reset;
  $('previous').onclick = () => { page--; renderList(); $('catalog').scrollIntoView({ block: 'start' }); };
  $('next').onclick = () => { page++; renderList(); $('catalog').scrollIntoView({ block: 'start' }); };
  $('filter-toggle').onclick = () => { const open = document.querySelector('.filters').classList.toggle('is-open'); $('filter-toggle').setAttribute('aria-expanded', String(open)); };
  $('theme').onclick = () => { const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = theme; try { localStorage.setItem('dnd-catalog:theme', theme); } catch (error) { toast('Тема изменена только для этой вкладки.'); } };
  $('backup').onclick = () => { $('import-status').textContent = ''; $('data-dialog').showModal(); };
  $('close-dialog').onclick = () => $('data-dialog').close();
  $('close-compare').onclick = () => $('compare-dialog').close();
  
  $('export').onclick = () => { const url = URL.createObjectURL(new Blob([JSON.stringify(backup(), null, 2)], { type: 'application/json' })); const a = el('a'); a.href = url; a.download = `${data.kind}-backup-${new Date().toISOString().slice(0, 10)}.json`; document.body.append(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000); };
  $('import').onchange = async event => {
    const file = event.target.files[0]; if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Файл слишком большой. Максимум 5 МБ.');
      const result = C.validateBackup(JSON.parse(await file.text()), data.kind, new Set(byId.keys()));
      if (!window.confirm(`Восстановить избранное (${result.state.favorites.length}) и теги? Текущие отметки будут заменены.`)) return;
      state = result.state; save(); drawFilters(); renderList(); if (selectedId) drawDetail();
      $('import-status').textContent = 'Данные восстановлены.' + (result.unknown ? ` Не найдены в каталоге: ${result.unknown}.` : '');
    } catch (error) { $('import-status').textContent = 'Импорт не выполнен: ' + error.message; }
    finally { event.target.value = ''; }
  };
  document.addEventListener('keydown', event => {
    if (event.key === 'Tab' && selectedId && (window.innerWidth <= 1000 || detailModal) && !$('data-dialog').open && !$('compare-dialog').open) {
      const focusable = [...$('detail').querySelectorAll('button, a[href], input')].filter(node => !node.disabled);
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      else if (document.activeElement === $('detail')) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
    }
    const typing = /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || event.target.isContentEditable;
    if (event.key === 'Escape' && !$('data-dialog').open && !$('compare-dialog').open && selectedId) { event.preventDefault(); if (detailModal) toggleDetailModal(); else closeDetail(); return; }
    if (typing || event.ctrlKey || event.altKey || event.metaKey || $('data-dialog').open || $('compare-dialog').open) return;
    if (items && selectedId && !event.shiftKey && (event.target === document.body || $('detail').contains(event.target))) {
      if (event.code === 'KeyF' || event.key.toLowerCase() === 'f') { event.preventDefault(); if (!event.repeat) toggleDetailModal(); return; }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); navigateEntry(event.key === 'ArrowLeft' ? -1 : 1); return; }
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); $('detail').scrollBy({ top: event.key === 'ArrowUp' ? -80 : 80, behavior: 'instant' }); return; }
      if ((event.key === ' ' || event.key === 'Enter') && !event.target.closest('a, button:not(.primary), .tag-form, [contenteditable]')) {
        event.preventDefault(); if (!event.repeat) $('detail').querySelector('.detail-actions .primary').click(); return;
      }
    }
    if (event.key === '/') { event.preventDefault(); $('search').focus(); }
  });
  window.addEventListener('resize', updateDetailMode);
  drawFilters(); renderList();
})();
