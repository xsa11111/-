/* =========================================================
 *  app.js —— 应用主逻辑
 *  页面路由、书城/书架/分类/详情/搜索渲染
 * ========================================================= */
(function () {
  'use strict';

  const { CATEGORIES, BOOKS, getBook, getCategory, getChapter, search, byCategory } = NOVEL_DATA;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  let currentPage = 'home';
  let rankTab = 'hot';
  let listState = { catId: null, sort: 'hot', title: '' };
  let bannerIndex = 0;
  let bannerTimer = null;

  /* ---------- 工具 ---------- */
  function cover(book) {
    const chars = book.title.slice(0, 4);
    return `<div class="book-cover" style="background:linear-gradient(145deg, ${book.cover}, ${shade(book.cover, -25)})"><span>${chars}</span></div>`;
  }
  function shade(hex, percent) {
    const num = parseInt(hex.replace('#',''), 16);
    const r = Math.max(0, Math.min(255, (num >> 16) + percent));
    const g = Math.max(0, Math.min(255, ((num >> 8) & 0xff) + percent));
    const b = Math.max(0, Math.min(255, (num & 0xff) + percent));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
  }

  /* ---------- 页面切换 ---------- */
  function go(page) {
    $$('.page').forEach(p => p.classList.remove('active'));
    const target = $('#page-' + page);
    if (target) target.classList.add('active');
    currentPage = page;
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.page === page));
    const scroller = target && $('.scroll-area', target);
    if (scroller) scroller.scrollTop = 0;
    if (page === 'shelf') renderShelf();
    if (page === 'profile') renderProfile();
  }

  /* ---------- Banner ---------- */
  function renderBanner() {
    const picks = [BOOKS[0], BOOKS[9], BOOKS[30], BOOKS[15]]; // 三体/红楼梦/西游记/盗墓 等
    const track = $('#banner-track');
    const dots = $('#banner-dots');
    track.innerHTML = picks.map((b, i) => {
      const labels = ['编辑推荐', '口碑佳作', '限量免费', '本周热门'];
      return `<div class="banner-item" style="background:linear-gradient(120deg, ${b.cover}, ${shade(b.cover, 30)})">
        <span class="banner-tag">${labels[i]}</span>
        <div class="banner-title">${b.title}</div>
        <div class="banner-desc">${b.desc}</div>
      </div>`;
    }).join('');
    dots.innerHTML = picks.map((_, i) => `<i class="${i === 0 ? 'active' : ''}"></i>`).join('');
    track.addEventListener('click', () => openDetail(picks[bannerIndex].id));
    startBanner();
  }
  function startBanner() {
    clearInterval(bannerTimer);
    bannerTimer = setInterval(() => {
      bannerIndex = (bannerIndex + 1) % 4;
      $('#banner-track').style.transform = `translateX(-${bannerIndex * 100}%)`;
      $$('#banner-dots i').forEach((d, i) => d.classList.toggle('active', i === bannerIndex));
    }, 3500);
  }

  /* ---------- 分类格子 ---------- */
  function renderCategoryGrid() {
    $('#category-grid').innerHTML = CATEGORIES.map(c => `
      <button class="category-item" data-cat="${c.id}">
        <div class="cat-icon" style="background:${c.color}">${c.icon}</div>
        <span class="cat-name">${c.name}</span>
      </button>`).join('');
    $$('#category-grid .category-item').forEach(el =>
      el.addEventListener('click', () => openList(el.dataset.cat)));
  }

  /* ---------- 排行榜 ---------- */
  function sortedBooks(tab) {
    const arr = BOOKS.slice();
    if (tab === 'score') return arr.sort((a,b) => b.rating - a.rating);
    if (tab === 'new') return arr.sort((a,b) => b.chapterCount - a.chapterCount);
    return arr.sort((a,b) => parseInt(b.readers) - parseInt(a.readers));
  }
  function renderRank() {
    const books = sortedBooks(rankTab).slice(0, 6);
    $('#rank-list').innerHTML = books.map((b, i) => `
      <div class="rank-item" data-id="${b.id}">
        <span class="rank-num">${i + 1}</span>
        <div class="rank-info">
          <strong>${b.title}</strong>
          <span>${b.author} · ${getCategory(b.category).name}</span>
          <span class="rank-desc">${b.desc}</span>
        </div>
        <span class="rank-score">${b.rating}</span>
      </div>`).join('');
    $$('#rank-list .rank-item').forEach(el => el.addEventListener('click', () => openDetail(el.dataset.id)));
  }

  /* ---------- 推荐 ---------- */
  function renderRecommend() {
    const picks = [BOOKS[19], BOOKS[20], BOOKS[25], BOOKS[32], BOOKS[35], BOOKS[10]];
    $('#recommend-grid').innerHTML = picks.map(b => `
      <div class="book-card" data-id="${b.id}">
        ${cover(b)}
        <div class="book-card-title">${b.title}</div>
        <div class="book-card-author">${b.author}</div>
      </div>`).join('');
    $$('#recommend-grid .book-card').forEach(el => el.addEventListener('click', () => openDetail(el.dataset.id)));
  }

  /* ---------- 详情页 ---------- */
  function openDetail(id) {
    const b = getBook(id);
    if (!b) return;
    const inShelf = Store.inShelf(id);
    const prog = Store.getProgress(id);
    const chapters = [];
    for (let i = 0; i < Math.min(6, b.chapterCount); i++) chapters.push(getChapter(b, i));
    $('#detail-scroll').innerHTML = `
      <div class="detail-hero">
        ${cover(b)}
        <div class="detail-meta">
          <h1>${b.title}</h1>
          <div class="author">${b.author} · ${getCategory(b.category).name}</div>
          <div class="detail-tags">${b.tags.map(t => `<span>${t}</span>`).join('')}</div>
          <div class="detail-stats">
            <span>评分 <b>${b.rating}</b></span>
            <span>${b.readers}人在读</span>
            <span>${b.chapterCount}章</span>
          </div>
        </div>
      </div>
      <div class="detail-actions">
        <button class="btn-read" id="btn-start-read">${prog.chapter > 0 || prog.scroll ? '继续阅读' : '开始阅读'}</button>
        <button class="btn-shelf ${inShelf ? 'in-shelf' : ''}" id="btn-toggle-shelf">${inShelf ? '已在书架' : '加入书架'}</button>
      </div>
      <div class="detail-desc">
        <h3>简介</h3>
        <p>${b.desc} 本书由作者精心创作，情节跌宕起伏，人物鲜活生动，是${getCategory(b.category).name}领域的诚意之作。</p>
      </div>
      <div class="catalog-preview">
        <h3>目录 <span>共 ${b.chapterCount} 章 · 免费阅读</span></h3>
        ${chapters.map((c, i) => `<div class="chapter-row" data-ch="${i}"><span>${c.title}</span>${Store.getProgress(id).chapter === i ? '<span class="read-mark">读到这</span>' : ''}</div>`).join('')}
      </div>`;

    $('#btn-start-read').addEventListener('click', () => Reader.open(id, Store.getProgress(id).chapter));
    $('#btn-toggle-shelf').addEventListener('click', () => {
      const added = Store.toggleShelf(id);
      toast(added ? '已加入书架' : '已从书架移除');
      openDetail(id);
    });
    $$('.chapter-row', $('#detail-scroll')).forEach(el =>
      el.addEventListener('click', () => Reader.open(id, parseInt(el.dataset.ch))));
    go('detail');
  }

  /* ---------- 书架 ---------- */
  function renderShelf() {
    const items = Store.getShelf();
    $('#shelf-empty').hidden = items.length > 0;
    const stats = Store.getStats();
    $('#shelf-summary').innerHTML = `<div><strong>${items.length} 本</strong><span>藏书 · 累计阅读 ${stats.readChapters} 章</span></div><div class="book-icon">📖</div>`;
    $('#shelf-list').innerHTML = items.map(item => {
      const b = getBook(item.id);
      if (!b) return '';
      const p = Store.getProgress(item.id);
      const pct = Math.round((p.chapter / b.chapterCount) * 100);
      return `<div class="shelf-item" data-id="${b.id}">
        ${cover(b)}
        <div class="shelf-info">
          <h3>${b.title}</h3>
          <span class="author">${b.author}</span>
          <span class="progress-text">${p.chapter > 0 ? `读到第 ${p.chapter + 1} 章 · ${pct}%` : '尚未开始阅读'}</span>
          <div class="shelf-progress-bar"><i style="width:${pct}%"></i></div>
        </div>
        <button class="shelf-read-btn">续读</button>
        <button class="shelf-remove" data-remove="${b.id}">×</button>
      </div>`;
    }).join('');
    $$('#shelf-list .shelf-item').forEach(el =>
      el.addEventListener('click', e => {
        if (e.target.dataset.remove) {
          Store.removeFromShelf(el.dataset.id);
          toast('已移出书架');
          renderShelf();
          return;
        }
        Reader.open(el.dataset.id, Store.getProgress(el.dataset.id).chapter);
      }));
  }

  /* ---------- 分类页/列表页 ---------- */
  function renderCategoriesPage() {
    $('#category-list').innerHTML = CATEGORIES.map(c => {
      const books = byCategory(c.id).slice(0, 6);
      return `<div class="category-block">
        <h3><span class="dot" style="background:${c.color}"></span>${c.icon} ${c.name}
          <button class="more-btn" data-more="${c.id}" style="margin-left:auto;font-size:11px">全部 ›</button>
        </h3>
        <div class="category-books">
          ${books.map(b => `<div class="book-card" data-id="${b.id}">${cover(b)}<div class="book-card-title">${b.title}</div></div>`).join('')}
        </div>
      </div>`;
    }).join('');
    $$('#category-list .book-card').forEach(el => el.addEventListener('click', () => openDetail(el.dataset.id)));
    $$('#category-list [data-more]').forEach(el => el.addEventListener('click', () => openList(el.dataset.more)));
  }
  function openList(catId, title) {
    listState = { catId, sort: 'hot', title: title || getCategory(catId).name };
    $('#list-title').textContent = listState.title;
    renderBookList();
    go('list');
  }
  function renderBookList() {
    let books = byCategory(listState.catId).slice();
    if (listState.sort === 'score') books.sort((a,b) => b.rating - a.rating);
    else if (listState.sort === 'new') books.sort((a,b) => a.title.localeCompare(b.title, 'zh'));
    $('#book-list').innerHTML = books.map(b => `
      <div class="book-list-item" data-id="${b.id}">
        ${cover(b)}
        <div class="book-list-info">
          <h3>${b.title}</h3>
          <span class="author">${b.author}</span>
          <span class="desc">${b.desc}</span>
          <span class="score">★ ${b.rating} · ${b.readers}人在读</span>
        </div>
      </div>`).join('');
    $$('#book-list .book-list-item').forEach(el => el.addEventListener('click', () => openDetail(el.dataset.id)));
  }

  /* ---------- 搜索 ---------- */
  function openSearch() { go('search'); $('#search-input').focus(); }
  function renderSearchResults(kw) {
    const results = search(kw);
    $('#search-hot').hidden = !!kw;
    $('#search-empty').hidden = results.length > 0;
    $('#search-results').innerHTML = results.length ? `<div class="book-list">${results.map(b => `
      <div class="book-list-item" data-id="${b.id}">
        ${cover(b)}
        <div class="book-list-info">
          <h3>${b.title}</h3>
          <span class="author">${b.author} · ${getCategory(b.category).name}</span>
          <span class="desc">${b.desc}</span>
          <span class="score">★ ${b.rating}</span>
        </div>
      </div>`).join('')}</div>` : '';
    $$('#search-results .book-list-item').forEach(el => el.addEventListener('click', () => openDetail(el.dataset.id)));
  }

  /* ---------- 我的 ---------- */
  function renderProfile() {
    const stats = Store.getStats();
    const s = Store.getSettings();
    $('#profile-days').textContent = stats.days;
    $('#stat-books').textContent = Store.getShelf().length;
    $('#stat-read').textContent = stats.readChapters;
    $('#stat-time').textContent = stats.minutes >= 60 ? (stats.minutes/60).toFixed(1) + 'h' : stats.minutes + 'm';
    const fontLabels = { small:'小', medium:'标准', large:'大' };
    $('#profile-font-value').textContent = `${s.fontSize}px · ${fontLabels[s.padding] || '标准'}`;
    const themeLabels = { paper:'米黄', white:'纯白', green:'护眼', dark:'夜间' };
    $('#profile-theme-value').textContent = themeLabels[s.theme] || '米黄';
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    $$('.tab').forEach(t => t.addEventListener('click', () => go(t.dataset.page)));
    $('#btn-search-home').addEventListener('click', openSearch);
    $('#search-bar-home').addEventListener('click', openSearch);
    $('#btn-detail-search').addEventListener('click', openSearch);
    $('#btn-detail-back').addEventListener('click', () => go('home'));
    $('#btn-list-back').addEventListener('click', () => go(currentPage === 'list' ? 'categories' : 'home'));
    $('#btn-search-back').addEventListener('click', () => go('home'));
    $('#btn-go-home').addEventListener('click', () => go('home'));
    $('#btn-more-rank').addEventListener('click', () => openList('jingdian', '热门榜单'));

    $$('#rank-tabs button').forEach(btn => btn.addEventListener('click', () => {
      $$('#rank-tabs button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      rankTab = btn.dataset.tab;
      renderRank();
    }));

    $$('#list-sort button').forEach(btn => btn.addEventListener('click', () => {
      $$('#list-sort button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      listState.sort = btn.dataset.sort;
      renderBookList();
    }));

    const input = $('#search-input');
    input.addEventListener('input', () => {
      const v = input.value.trim();
      $('#btn-clear-search').hidden = !v;
      renderSearchResults(v);
    });
    $('#btn-clear-search').addEventListener('click', () => { input.value = ''; $('#btn-clear-search').hidden = true; renderSearchResults(''); });

    $('#hot-tags').innerHTML = ['三体','红楼梦','玄幻','鬼吹灯','言情','科幻','金庸','悬疑'].map(t => `<button data-kw="${t}">${t}</button>`).join('');
    $$('#hot-tags button').forEach(b => b.addEventListener('click', () => { input.value = b.dataset.kw; $('#btn-clear-search').hidden = false; renderSearchResults(b.dataset.kw); }));

    // 我的页面设置入口
    $('#btn-setting-font').addEventListener('click', () => { go('profile'); Reader.openSettings(); });
    $('#btn-setting-theme').addEventListener('click', () => { go('profile'); Reader.openSettings(); });
    $('#btn-clear-data').addEventListener('click', () => {
      if (confirm('确定清空所有阅读记录与书架吗？此操作不可恢复。')) {
        Store.clearAll(); renderProfile(); toast('已清空');
      }
    });
    $('#btn-shelf-manage').addEventListener('click', () => toast('长按书籍可移除，或点击 × 移除'));
  }

  /* ---------- 初始化 ---------- */
  function init() {
    renderBanner();
    renderCategoryGrid();
    renderRank();
    renderRecommend();
    renderCategoriesPage();
    bindEvents();
    go('home');
  }

  // 暴露给 reader.js
  window.App = { go, toast, openDetail, renderProfile, renderShelf, currentPage: () => currentPage };
  document.addEventListener('DOMContentLoaded', init);
})();
