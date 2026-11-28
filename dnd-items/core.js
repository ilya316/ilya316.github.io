/* Pure catalog operations. IDs, rather than names, identify saved entries. */
(function (root) {
  'use strict';
  const norm = value => String(value ?? '').toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
  const compare = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'ru', { numeric: true });
  const emptyState = () => ({ favorites: [], tags: {} });
  const tagsFor = (entry, state) => [...new Set([...(entry.tags || []), ...(state.tags[entry.id] || [])])];
  const searchIndex = new WeakMap();
  const itemClassNames = ['Варвар','Бард','Воин','Волшебник','Жрец','Друид','Монах','Паладин','Следопыт','Плут','Колдун','Чародей','Изобретатель'];
  const casterClasses = new Set(['Бард','Волшебник','Жрец','Друид','Паладин','Следопыт','Колдун','Чародей','Изобретатель']);
  const itemRaceNames = ['Человек','Дварф','Эльф','Полуэльф','Гном','Полурослик','Орк','Полуорк','Драконорождённый','Тифлинг','Аасимар','Голиаф','Кованый','Фея','Дроу','Гитьянки','Гитзерай'];
  const raceName = value => { const n=norm(value); return /^(дроу|эладрин|шадар-кай|лесной эльф|высший эльф|астральный эльф)$/.test(n)?'эльф':/^(горный дварф|холмовой дварф|двергар)$/.test(n)?'дварф':/^(warforged|военный конструкт)$/.test(n)?'кованый':n; };
  function matchesRequirements(entry, filters) {
    const r=entry.requirements || {}, mode=filters.requirementMode;
    if (mode==='none'&&r.restricted || mode==='class'&&!r.classes?.length || mode==='race'&&!r.races?.length || mode==='caster'&&!r.spellcaster || mode==='other'&&!r.other) return false;
    const characterClass=filters.itemClass, race=filters.itemRace;
    const caster=filters.itemCaster==='yes'?true:filters.itemCaster==='no'?false:characterClass?casterClasses.has(characterClass):null;
    return (r.alternatives || [{}]).some(branch => {
      if(mode==='noOther'&&branch.other)return false;
      if(characterClass&&branch.classes?.length&&!branch.classes.includes(characterClass))return false;
      if(race&&branch.races?.length&&!branch.races.some(value=>raceName(value)===raceName(race)))return false;
      if(branch.spellcaster&&caster===false)return false;
      return true;
    });
  }
  function requirementText(entry) { const r=entry.requirements;if(!r)return '';const heading=r.text&&r.notes?.length&&!/[.!?]$/.test(r.text)?r.text+'.':r.text;return [heading,...(r.notes||[])].filter(Boolean).join(' '); }
  function select(entries, filters, state) {
    const words = norm(filters.query).split(/\s+/).filter(Boolean);
    const favorites = new Set(state.favorites);
    return entries.filter(entry => {
      if (words.length) {
        if (!searchIndex.has(entry)) searchIndex.set(entry, norm([entry.name, entry.nameEn, entry.description, entry.source, entry.category, entry.equipmentType, entry.school, ...(entry.classes || [])].join(' ')));
        const text = searchIndex.get(entry) + ' ' + norm(tagsFor(entry, state).join(' '));
        if (!words.every(word => text.includes(word))) return false;
      }
      if (filters.favorites && !favorites.has(entry.id)) return false;
      if (filters.edition && entry.edition !== filters.edition) return false;
      if (filters.paired && !entry.familyId) return false;
      if (Array.isArray(filters.category) ? filters.category.length && !filters.category.includes(entry.category) : filters.category && entry.category !== filters.category) return false;
      if (filters.source && entry.source !== filters.source) return false;
      if (filters.school && entry.school !== filters.school) return false;
      if (filters.className && !(entry.classes || []).includes(filters.className)) return false;
      if (!matchesRequirements(entry, filters)) return false;
      if (filters.levels?.length && !filters.levels.includes(entry.level)) return false;
      if (filters.rarities?.length && !filters.rarities.includes(entry.rarity)) return false;
      if (filters.magic?.length === 0 || (filters.magic && !filters.magic.includes(entry.magic))) return false;
      for (const key of ['concentration', 'ritual', 'attunement']) {
        if (filters[key] === 'yes' && !entry[key]) return false;
        if (filters[key] === 'no' && entry[key]) return false;
      }
      for (const [key, bound, op] of [['price', 'minPrice', 'min'], ['price', 'maxPrice', 'max'], ['weight', 'maxWeight', 'max']]) {
        const value = filters[bound];
        if (value !== '' && value != null && (entry[key] == null || (op === 'min' ? entry[key] < Number(value) : entry[key] > Number(value)))) return false;
      }
      if (filters.tags?.length) {
        const actual = tagsFor(entry, state);
        if (filters.tagMode === 'any' ? !filters.tags.some(t => actual.includes(t)) : !filters.tags.every(t => actual.includes(t))) return false;
      }
      return true;
    });
  }
  function sort(entries, field = 'name', descending = false) {
    return entries.slice().sort((a, b) => {
      let x = a[field], y = b[field];
      // Unknown prices and weights always belong at the end, in either direction.
      if (x == null || x === '') return y == null || y === '' ? compare(a.name, b.name) : 1;
      if (y == null || y === '') return -1;
      const result = typeof x === 'number' && typeof y === 'number' ? x - y : compare(x, y);
      return (descending ? -result : result) || compare(a.name, b.name) || compare(a.id, b.id);
    });
  }
  function validateBackup(input, kind, knownIds) {
    if (!input || input.version !== 1 || input.kind !== kind || !Array.isArray(input.favorites) || !input.tags || Array.isArray(input.tags) || typeof input.tags !== 'object') throw new Error('Нужна резервная копия этого каталога, версия 1.');
    if (input.favorites.some(id => typeof id !== 'string')) throw new Error('Повреждён список избранного.');
    const tags = {};
    for (const [id, values] of Object.entries(input.tags)) {
      if (!Array.isArray(values) || values.length > 100 || values.some(t => typeof t !== 'string' || !t.trim() || t.length > 60)) throw new Error('Повреждены пользовательские теги.');
      if (knownIds.has(id)) Object.defineProperty(tags, id, { value: [...new Set(values.map(t => t.trim()))], enumerable: true, writable: true, configurable: true });
    }
    const unknown = new Set([...input.favorites, ...Object.keys(input.tags)].filter(id => !knownIds.has(id))).size;
    return { state: { favorites: [...new Set(input.favorites.filter(id => knownIds.has(id)))], tags }, unknown };
  }
  function variants(entries, entry) {
    if (!entry) return [];
    return (entry.familyId ? entries.filter(e => e.familyId === entry.familyId) : [entry]).slice().sort((a, b) => compare(a.edition, b.edition));
  }
  const groupKey = entry => entry.familyId || entry.id;
  function groups(entries) {
    const result = new Map();
    for (const entry of entries) { const key = groupKey(entry); if (!result.has(key)) result.set(key, []); result.get(key).push(entry); }
    return result;
  }
  function sharedState(entries, state) {
    const favorites = new Set(state.favorites), expanded = new Set(state.favorites), tags = { ...state.tags };
    for (const versions of groups(entries).values()) {
      const shared = [...new Set(versions.flatMap(e => state.tags[e.id] || []))];
      if (versions.some(e => favorites.has(e.id))) versions.forEach(e => expanded.add(e.id));
      versions.forEach(e => { tags[e.id] = shared; });
    }
    return { favorites: [...expanded], tags };
  }
  function catalogView(entries, filters, state, preferredEdition = '2024') {
    const matched = select(entries, filters, sharedState(entries, state));
    return [...groups(matched).values()].map(versions => {
      const selected = versions.find(e => e.edition === preferredEdition) || versions[0];
      return { ...selected, groupKey: groupKey(selected), matchedVersionIds: versions.map(e => e.id) };
    });
  }
  function editionTagRows(entries, entry, filters = {}) {
    const matching = new Set(entry.matchedVersionIds || [entry.id]);
    const rows = variants(entries, entry).filter(version => !filters.edition || version.edition === filters.edition).map(version => ({
      edition: version.edition, tags: [...(version.tags || [])], matched: matching.has(version.id)
    }));
    if (rows.length === 2) {
      const left = new Set(rows[0].tags), right = new Set(rows[1].tags);
      if (left.size === right.size && [...left].every(tag => right.has(tag))) {
        return [{ edition: rows.map(row => row.edition).join(' / '), tags: [...left], matched: rows.some(row => row.matched), matchingEditions: rows.filter(row => row.matched).map(row => row.edition) }];
      }
    }
    return rows;
  }
  function editionRequirementRows(entries, entry, filters = {}) {
    const versions=variants(entries,entry).filter(version=>!filters.edition||version.edition===filters.edition);
    if(!versions.some(version=>version.requirements?.restricted))return [];
    const matching=entry.matchedVersionIds?new Set(entry.matchedVersionIds):null;
    const rows=versions.map(version=>({edition:version.edition,text:requirementText(version)||'Без особых требований',matched:!matching||matching.has(version.id)}));
    if(rows.length===2&&norm(rows[0].text)===norm(rows[1].text))return[{edition:'2014 / 2024',text:rows[0].text,matched:rows.some(row=>row.matched)}];
    return rows;
  }
  const api = { norm, compare, emptyState, tagsFor, select, sort, validateBackup, variants, groupKey, groups, sharedState, catalogView, editionTagRows, itemClassNames, itemRaceNames, matchesRequirements, requirementText, editionRequirementRows };
  root.CatalogCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
