/* =========================================================
 *  store.js —— 本地数据存储（localStorage）
 *  书架、阅读进度、阅读设置、统计
 * ========================================================= */
(function (global) {
  'use strict';

  const KEY = 'yuejian_novel_v1';

  const DEFAULT = {
    shelf: [],            // [{ id, addedAt }]
    progress: {},         // { bookId: { chapter, scroll, updatedAt } }
    settings: {
      fontSize: 20,
      lineHeight: 1.8,
      padding: 'medium',
      fontFamily: 'serif',
      theme: 'paper'
    },
    stats: { readChapters: 0, minutes: 0, firstDay: null }
  };

  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT));
      const parsed = JSON.parse(raw);
      return Object.assign(JSON.parse(JSON.stringify(DEFAULT)), parsed, {
        settings: Object.assign({}, DEFAULT.settings, parsed.settings || {}),
        stats: Object.assign({}, DEFAULT.stats, parsed.stats || {})
      });
    } catch (e) {
      return JSON.parse(JSON.stringify(DEFAULT));
    }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  /* ---- 书架 ---- */
  function inShelf(id) { return state.shelf.some(b => b.id === id); }
  function addToShelf(id) {
    if (inShelf(id)) return false;
    state.shelf.unshift({ id, addedAt: Date.now() });
    save(); return true;
  }
  function removeFromShelf(id) {
    state.shelf = state.shelf.filter(b => b.id !== id);
    delete state.progress[id];
    save();
  }
  function toggleShelf(id) {
    if (inShelf(id)) { removeFromShelf(id); return false; }
    addToShelf(id); return true;
  }
  function getShelf() { return state.shelf.slice(); }

  /* ---- 阅读进度 ---- */
  function getProgress(id) {
    return state.progress[id] || { chapter: 0, scroll: 0, updatedAt: 0 };
  }
  function setProgress(id, chapter, scroll) {
    const prev = state.progress[id];
    if (!prev || prev.chapter !== chapter) {
      state.stats.readChapters += 1;
    }
    state.progress[id] = { chapter, scroll: scroll || 0, updatedAt: Date.now() };
    if (!state.stats.firstDay) state.stats.firstDay = Date.now();
    save();
  }

  /* ---- 设置 ---- */
  function getSettings() { return Object.assign({}, state.settings); }
  function setSetting(key, value) { state.settings[key] = value; save(); }

  /* ---- 统计 ---- */
  function getStats() {
    const s = state.stats;
    let days = 0;
    if (s.firstDay) days = Math.max(1, Math.ceil((Date.now() - s.firstDay) / 86400000));
    return { readChapters: s.readChapters, minutes: s.minutes, days };
  }
  function addMinutes(m) { state.stats.minutes += m; save(); }
  function clearAll() {
    state = JSON.parse(JSON.stringify(DEFAULT));
    save();
  }

  global.Store = {
    inShelf, addToShelf, removeFromShelf, toggleShelf, getShelf,
    getProgress, setProgress,
    getSettings, setSetting,
    getStats, addMinutes, clearAll
  };
})(window);
