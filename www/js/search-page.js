/* =========================================================
 *  search-page.js —— 全网搜书页
 *  1) 公版书：维基文库 API 实时搜索，app 内在线阅读
 *  2) 站点导航：382 个找书站点，点击跳转外部
 * ========================================================= */
(function (global) {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const app = () => global.App;
  let currentBook = null;       // 当前详情页的书
  let navCategory = null;       // 当前导航分类
  let searchTimer = null;
  let lastKeyword = '';

  /* 经典公版书推荐（维基文库真实存在的页面名） */
  const CLASSICS = [
    { title: '西遊記', author: '吳承恩', sub: '神魔小說 · 一百回' },
    { title: '三國演義', author: '羅貫中', sub: '歷史演義 · 一百二十回' },
    { title: '水滸傳', author: '施耐庵', sub: '英雄傳奇 · 一百回' },
    { title: '紅樓夢', author: '曹雪芹', sub: '世情小說 · 一百二十回' },
    { title: '聊齋志異', author: '蒲松齡', sub: '文言短篇 · 志怪' },
    { title: '儒林外史', author: '吳敬梓', sub: '諷刺小說 · 五十五回' },
    { title: '史記', author: '司馬遷', sub: '紀傳體通史' },
    { title: '唐詩三百首', author: '孫洙 編', sub: '詩歌總集' }
  ];

  /* ---------- 渲染默认页 ---------- */
  function renderDefaults() {
    renderClassics();
    renderNavTabs();
    renderNavSites();
    const total = (global.NAV_GROUPS || []).reduce((n, g) => n + g.sites.length, 0);
    $('#nav-count').textContent = '共 ' + total + ' 个';
  }

  function renderClassics() {
    const grid = $('#classic-grid');
    if (!grid) return;
    grid.innerHTML = CLASSICS.map((c, i) => `
      <div class="classic-card" data-title="${c.title}" data-idx="${i}">
        <div class="classic-cover" style="background:${['#8b3a2f','#2f5d8b','#7a4a2b','#3f7a5a','#5a3f7a','#8a6a2f','#333','#9a5a3a'][i % 8]}">
          <span>${c.title.charAt(0)}</span>
        </div>
        <div class="classic-info">
          <div class="classic-name">${c.title}</div>
          <div class="classic-author">${c.author}</div>
          <div class="classic-sub">${c.sub}</div>
        </div>
      </div>`).join('');
    $$('.classic-card', grid).forEach(el => el.addEventListener('click', () => openClassic(el.dataset.title)));
  }

  async function openClassic(title) {
    app().toast('正在获取目录…');
    try {
      const result = {
        id: 'ws:' + title, source: 'wikisource', title: title,
        pageid: 0, desc: '维基文库公版典籍', snippet: '', author: '', wordcount: 0
      };
      const book = await global.WebNovel.buildBook(result);
      if (!book.chapterCount) { app().toast('暂未找到该书目录'); return; }
      showWebDetail(book);
    } catch (e) {
      app().toast('获取失败，请检查网络：' + (e.message || '').slice(0, 30));
    }
  }

  /* ---------- 站点导航 ---------- */
  function renderNavTabs() {
    const tabs = $('#nav-tabs');
    const groups = global.NAV_GROUPS || [];
    tabs.innerHTML = '<button class="nav-tab active" data-cat="all">全部</button>' +
      groups.map((g, i) => `<button class="nav-tab" data-cat="${i}">${g.name}</button>`).join('');
    $$('.nav-tab', tabs).forEach(btn => btn.addEventListener('click', () => {
      $$('.nav-tab', tabs).forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      navCategory = btn.dataset.cat === 'all' ? null : parseInt(btn.dataset.cat);
      renderNavSites();
    }));
  }

  function renderNavSites() {
    const box = $('#nav-sites');
    const groups = global.NAV_GROUPS || [];
    let list = [];
    if (navCategory === null) {
      list = groups.reduce((arr, g) => arr.concat(g.sites.map(s => Object.assign({ cat: g.name }, s))), []);
    } else {
      list = (groups[navCategory] || { sites: [] }).sites.map(s => Object.assign({ cat: groups[navCategory].name }, s));
    }
    box.innerHTML = list.map(s => `
      <div class="nav-site" data-url="${encodeURIComponent(s.u)}">
        <div class="nav-site-icon">${(s.n || '站').charAt(0)}</div>
        <div class="nav-site-info">
          <div class="nav-site-name">${escapeHtml(s.n)}</div>
          <div class="nav-site-desc">${escapeHtml(s.d || s.cat)}</div>
        </div>
        <svg class="nav-site-arrow" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>
      </div>`).join('') || '<div class="discover-tip">该分类暂无站点</div>';
    $$('.nav-site', box).forEach(el => el.addEventListener('click', () => {
      const url = decodeURIComponent(el.dataset.url);
      // Capacitor 原生环境用 _system 调起系统浏览器；网页版降级为 _blank
      try {
        if (global.Capacitor && global.Capacitor.isNativePlatform && global.Capacitor.isNativePlatform()) {
          global.open(url, '_system');
        } else {
          window.open(url, '_blank', 'noopener');
        }
      } catch (e) {
        window.open(url, '_blank', 'noopener');
      }
    }));
  }

  /* ---------- 搜索 ---------- */
  function doSearch(kw) {
    kw = (kw || '').trim();
    if (!kw) { showDefault(); return; }
    lastKeyword = kw;
    $('#discover-default').hidden = true;
    const box = $('#discover-results');
    box.hidden = false;
    box.innerHTML = '<div class="discover-loading"><div class="loading-spinner"></div><p>正在搜索公版书源…</p></div>';

    global.WebNovel.search(kw, 20).then(results => {
      if (lastKeyword !== kw) return;
      const localResults = (global.NOVEL_DATA ? global.NOVEL_DATA.search(kw) : []).map(b =>
        Object.assign({}, b, { online: false, local: true }));
      const all = localResults.concat(results);
      if (!all.length) {
        box.innerHTML = `
          <div class="discover-tip">
            <strong>没有找到可在线阅读的公版书</strong>
            <p>试试用「站点导航」到外部搜书网站查找《${escapeHtml(kw)}》。</p>
          </div>`;
        return;
      }
      const onlineCount = results.length;
      box.innerHTML = `
        <div class="result-heading">找到 ${all.length} 条结果${onlineCount ? '（其中 ' + onlineCount + ' 本可在线读）' : ''}</div>
        ${all.map((b, i) => resultItem(b, i)).join('')}`;
      $$('.result-item', box).forEach((el, i) => el.addEventListener('click', () => {
        const b = all[i];
        if (b.local || b.source !== 'wikisource') {
          app().openDetail(b.id);
        } else {
          openWebDetail(b);
        }
      }));
    }).catch(e => {
      box.innerHTML = `<div class="discover-tip"><strong>搜索失败</strong><p>${escapeHtml(e.message || '网络不可用')}</p></div>`;
    });
  }

  function resultItem(b, i) {
    const online = b.source === 'wikisource' && !b.local;
    return `<div class="result-item" data-i="${i}">
      <div class="result-cover" style="background:${online ? '#8b6b4a' : (b.color || '#555')}">${escapeHtml(b.title.charAt(0))}</div>
      <div class="result-info">
        <div class="result-title">${escapeHtml(b.title)}</div>
        <div class="result-meta">${escapeHtml(b.author || (b.source === 'wikisource' ? '维基文库' : '佚名'))}${b.chapterCount ? ' · ' + b.chapterCount + '章' : ''}</div>
        <div class="result-desc">${escapeHtml((b.desc || b.snippet || '').slice(0, 60))}</div>
        <span class="result-tag ${online ? 'online' : ''}">${online ? '● 可在线阅读' : '本地书库'}</span>
      </div>
    </div>`;
  }

  /* ---------- 在线书详情 ---------- */
  async function openWebDetail(result) {
    app().toast('正在获取目录…');
    try {
      const book = result.chapters ? result : await global.WebNovel.buildBook(result);
      if (!book.chapterCount) { app().toast('该书暂无可在线阅读的章节'); return; }
      showWebDetail(book);
    } catch (e) {
      app().toast('获取目录失败：' + (e.message || '').slice(0, 30));
    }
  }

  function showWebDetail(book) {
    currentBook = book;
    const inShelf = global.Store && global.Store.inShelf(book.id);
    $('#btn-webdetail-shelf').textContent = inShelf ? '✓ 已收藏' : '＋ 收藏';
    $('#webdetail-body').innerHTML = `
      <div class="webdetail-hero" style="background:${book.color || '#8b6b4a'}">
        <div class="webdetail-cover">${escapeHtml(book.title.charAt(0))}</div>
        <div class="webdetail-info">
          <h2>${escapeHtml(book.title)}</h2>
          <p class="webdetail-author">${escapeHtml(book.author || '佚名')}</p>
          <span class="webdetail-badge">公版 · 维基文库</span>
        </div>
      </div>
      <div class="webdetail-stats">
        <div><strong>${book.chapterCount}</strong><span>章节</span></div>
        <div><strong>公版</strong><span>可全文阅读</span></div>
        <div><strong>免费</strong><span>无需付费</span></div>
      </div>
      <div class="webdetail-desc">${escapeHtml(book.desc || '该作品已进入公有领域，可自由在线阅读。')}</div>
      <div class="webdetail-actions">
        <button class="primary-btn" id="btn-web-read">开始阅读</button>
        <button class="secondary-btn" id="btn-web-continue">继续阅读</button>
      </div>
      <div class="webdetail-catalog">
        <h3>目录 <span>（前 50 章）</span></h3>
        ${book.chapters.slice(0, 50).map((c, i) => `
          <div class="web-chapter" data-ch="${i}">${escapeHtml(c.title)}</div>`).join('')}
        ${book.chapterCount > 50 ? `<div class="web-catalog-more">仅显示前 50 章，全文请在阅读器目录中查看</div>` : ''}
      </div>`;

    $('#btn-web-read').addEventListener('click', () => global.Reader.open(null, 0, { book, returnPage: 'webdetail' }));
    const prog = global.Store.getProgress(book.id);
    $('#btn-web-continue').addEventListener('click', () =>
      global.Reader.open(null, prog.chapter || 0, { book, returnPage: 'webdetail' }));
    $$('.web-chapter').forEach(el => el.addEventListener('click', () =>
      global.Reader.open(null, parseInt(el.dataset.ch), { book, returnPage: 'webdetail' })));
    $('#btn-webdetail-shelf').addEventListener('click', () => {
      const added = global.Store.toggleShelf(book.id);
      $('#btn-webdetail-shelf').textContent = added ? '✓ 已收藏' : '＋ 收藏';
      app().toast(added ? '已加入书架' : '已移出书架');
    });
    app().go('webdetail');
  }

  /* ---------- 工具 ---------- */
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function showDefault() {
    $('#discover-results').hidden = true;
    $('#discover-default').hidden = false;
  }
  function refresh() { /* 阅读器返回时预留 */ }

  /* ---------- 初始化 ---------- */
  function init() {
    if (!$('#page-discover')) return;
    renderDefaults();

    $('#discover-search-btn').addEventListener('click', () => doSearch($('#discover-input').value));
    $('#discover-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') doSearch(e.target.value);
      $('#discover-clear').hidden = !e.target.value;
    });
    $('#discover-input').addEventListener('input', e => {
      $('#discover-clear').hidden = !e.target.value;
      clearTimeout(searchTimer);
      if (e.target.value.trim().length >= 2) {
        searchTimer = setTimeout(() => doSearch(e.target.value), 500);
      }
    });
    $('#discover-clear').addEventListener('click', () => {
      $('#discover-input').value = '';
      $('#discover-clear').hidden = true;
      showDefault();
    });
    $('#btn-webdetail-back').addEventListener('click', () => app().go('discover'));
  }

  global.SearchPage = { init, refresh, doSearch, showWebDetail, CLASSICS };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
