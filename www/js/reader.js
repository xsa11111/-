/* =========================================================
 *  reader.js —— 在线阅读器
 *  章节阅读、字体/行距/边距调节、主题切换、目录、进度保存
 * ========================================================= */
(function () {
  'use strict';

  const { getBook, getChapter } = NOVEL_DATA;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  let book = null;
  let chapter = 0;
  let settings = Store.getSettings();
  let chromeVisible = false;
  let chromeTimer = null;
  let readStartAt = 0;
  let onlineLoading = false;   // 在线章节加载中
  let returnPage = 'detail';   // 关闭阅读器后返回的页面

  /* ---------- 主题定义 ---------- */
  const THEMES = {
    paper: { bg: '#f5efdc', text: '#5b4b33', sub: '#93815f' },
    white: { bg: '#ffffff', text: '#333333', sub: '#999999' },
    green: { bg: '#dcead9', text: '#2f4f2f', sub: '#6c8c6c' },
    dark:  { bg: '#262622', text: '#b8b3a6', sub: '#7a7568' }
  };
  const FONT_FAMILIES = {
    serif: '"STSong","SimSun","Songti SC",serif',
    sans:  '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif',
    kai:   '"STKaiti","KaiTi","Kaiti SC",serif'
  };
  const PADDINGS = { small: '16px', medium: '24px', large: '34px' };

  /* ---------- 应用设置到阅读器 ---------- */
  function applySettings() {
    const t = THEMES[settings.theme] || THEMES.paper;
    const reader = $('#page-reader');
    reader.style.background = t.bg;
    reader.style.color = t.text;

    const content = $('#reader-content');
    content.style.fontSize = settings.fontSize + 'px';
    content.style.lineHeight = settings.lineHeight;
    content.style.paddingLeft = content.style.paddingRight = PADDINGS[settings.padding];
    content.style.fontFamily = FONT_FAMILIES[settings.fontFamily] || FONT_FAMILIES.serif;

    const topbar = $('#reader-topbar');
    const bottombar = $('#reader-bottombar');
    [topbar, bottombar].forEach(bar => {
      bar.style.background = t.bg;
      bar.style.color = t.text;
      bar.style.borderColor = t.sub + '33';
    });
    $('#reader-progress').style.color = t.sub;

    // 面板
    $$('.reader-panel, .catalog-panel').forEach(p => {
      p.style.background = t.bg;
      p.style.color = t.text;
    });
    document.querySelector('meta[name="theme-color"]').setAttribute('content', t.bg);

    // 同步控件
    $('#fontsize-range').value = settings.fontSize;
    $('#fontsize-val').textContent = settings.fontSize + 'px';
    $('#lineheight-range').value = Math.round(settings.lineHeight * 10);
    $('#lineheight-val').textContent = settings.lineHeight.toFixed(1);
    $$('#padding-seg button').forEach(b => b.classList.toggle('active', b.dataset.val === settings.padding));
    $$('#fontfamily-seg button').forEach(b => b.classList.toggle('active', b.dataset.val === settings.fontFamily));
    $$('#theme-options .theme-option').forEach(b => b.classList.toggle('active', b.dataset.theme === settings.theme));
    if (window.App) window.App.renderProfile();
  }

  /* ---------- 渲染章节 ---------- */
  function renderChapter(scrollTop) {
    if (!book) return;
    if (book.online) { renderOnlineChapter(scrollTop); return; }
    const ch = getChapter(book, chapter);
    paintChapter(ch, scrollTop);
  }

  function paintChapter(ch, scrollTop) {
    const t = THEMES[settings.theme];
    $('#reader-book-title').textContent = `${book.title} · ${ch.title}`;
    const paras = ch.paragraphs.map(p => `<p>${p}</p>`).join('');
    $('#reader-content').innerHTML = `
      <div class="chapter-head">
        <h1>${ch.title}</h1>
        <div class="chapter-sub">${book.title}　/　${book.author}</div>
      </div>
      <div class="chapter-body">${paras}</div>
      <div class="chapter-nav">
        ${chapter > 0 ? '<button data-nav="prev">← 上一章</button>' : '<span></span>'}
        ${chapter < book.chapterCount - 1 ? '<button data-nav="next">下一章 →</button>' : '<span class="chapter-end">（已到最新章节）</span>'}
      </div>`;
    $$('#reader-content [data-nav]').forEach(b =>
      b.addEventListener('click', e => { e.stopPropagation(); gotoChapter(chapter + (b.dataset.nav === 'next' ? 1 : -1)); }));

    updateProgressUI();
    applySettings();
    const content = $('#reader-content');
    content.scrollTop = scrollTop || 0;

    // 保存进度
    Store.setProgress(book.id, chapter, content.scrollTop);
    hideChrome();
  }

  /* ---------- 在线章节（维基文库）异步渲染 ---------- */
  async function renderOnlineChapter(scrollTop) {
    if (onlineLoading) return;
    onlineLoading = true;
    const t = THEMES[settings.theme];
    $('#reader-book-title').textContent = book.title + ' · 加载中…';
    $('#reader-content').innerHTML = `
      <div class="chapter-head"><h1>${book.chapters[chapter] ? book.chapters[chapter].title : '加载中'}</h1>
      <div class="chapter-sub">${book.title}　/　${book.author}</div></div>
      <div class="chapter-body" style="text-align:center;opacity:.6;padding:40px 0">
        <div class="loading-spinner"></div><p style="text-indent:0;margin-top:16px">正在从维基文库获取正文…</p>
      </div>`;
    applySettings();
    try {
      const ch = await WebNovel.loadChapter(book, chapter);
      if (book.online && chapter >= 0) paintChapter(ch, scrollTop);
    } catch (e) {
      $('#reader-content').innerHTML = `
        <div class="chapter-head"><h1>加载失败</h1></div>
        <div class="chapter-body" style="text-align:center;opacity:.7;padding:40px 0">
          <p style="text-indent:0">网络连接失败，请检查网络后重试。</p>
          <p style="text-indent:0;font-size:.85em">${(e && e.message || '').replace(/[<>&]/g, '')}</p>
          <button id="btn-retry-chapter" style="border:1px solid currentColor;border-radius:18px;padding:8px 20px;margin-top:16px">重新加载</button>
        </div>`;
      $('#btn-retry-chapter').addEventListener('click', ev => {
        ev.stopPropagation();
        onlineLoading = false;
        renderOnlineChapter(0);
      });
      updateProgressUI();
      applySettings();
    } finally {
      onlineLoading = false;
    }
  }

  function updateProgressUI() {
    const pct = book ? Math.round(((chapter + 1) / book.chapterCount) * 100) : 0;
    $('#reader-progress').textContent = pct + '%';
    $('#btn-reader-prev').disabled = chapter <= 0;
    $('#btn-reader-next').disabled = chapter >= book.chapterCount - 1;
    $('#btn-reader-prev').style.opacity = chapter <= 0 ? .35 : 1;
    $('#btn-reader-next').style.opacity = chapter >= book.chapterCount - 1 ? .35 : 1;
  }

  /* ---------- 翻章 ---------- */
  function gotoChapter(index) {
    if (!book || index < 0 || index >= book.chapterCount) return;
    chapter = index;
    renderChapter(0);
  }

  /* ---------- 打开/关闭阅读器 ---------- */
  /* open(bookId, chIndex, options)
   * options: { book: <在线book对象>, returnPage: 'search' } */
  function open(bookId, chIndex, options) {
    const opt = options || {};
    if (opt.book) {
      book = opt.book;              // 在线书：直接传入完整 book 对象
    } else {
      book = getBook(bookId);       // 内置书：按 id 查找
    }
    if (!book) return;
    returnPage = opt.returnPage || (book.online ? 'search' : 'detail');
    chapter = typeof chIndex === 'number' ? chIndex : 0;
    settings = Store.getSettings();
    const p = Store.getProgress(book.id);
    readStartAt = Date.now();
    onlineLoading = false;
    window.App.go('reader');
    renderChapter(p.chapter === chapter ? p.scroll : 0);
  }

  function close() {
    const mins = Math.max(1, Math.round((Date.now() - readStartAt) / 60000));
    Store.addMinutes(mins);
    // 保存滚动位置
    if (book) Store.setProgress(book.id, chapter, $('#reader-content').scrollTop);
    hideAllPanels();
    window.App.go(returnPage);
    if (returnPage === 'search' && window.SearchPage) window.SearchPage.refresh();
  }

  /* ---------- 工具栏显隐 ---------- */
  function showChrome() {
    chromeVisible = true;
    $('#reader-topbar').classList.add('show');
    $('#reader-bottombar').classList.add('show');
    clearTimeout(chromeTimer);
  }
  function hideChrome() {
    chromeVisible = false;
    $('#reader-topbar').classList.remove('show');
    $('#reader-bottombar').classList.remove('show');
  }
  function toggleChrome() { chromeVisible ? hideChrome() : showChrome(); }

  /* ---------- 面板 ---------- */
  function hideAllPanels() {
    $('#reader-panel').hidden = true;
    $('#catalog-panel').hidden = true;
  }
  function openSettings() {
    hideAllPanels();
    settings = Store.getSettings();
    applySettings();
    $('#reader-panel').hidden = false;
    showChrome();
  }
  function openCatalog() {
    hideAllPanels();
    if (!book) return;
    $('#catalog-count').textContent = book.chapterCount;
    const p = Store.getProgress(book.id);
    let items = '';
    for (let i = 0; i < book.chapterCount; i++) {
      const title = book.online ? book.chapters[i].title : getChapter(book, i).title;
      items += `<div class="catalog-item ${i === chapter ? 'active' : ''}" data-ch="${i}">
        <span>${title}</span>${i <= p.chapter ? '<i class="read-dot"></i>' : ''}
      </div>`;
    }
    $('#catalog-list').innerHTML = items;
    $$('#catalog-list .catalog-item').forEach(el => el.addEventListener('click', () => {
      gotoChapter(parseInt(el.dataset.ch));
      $('#catalog-panel').hidden = true;
    }));
    $('#catalog-panel').hidden = false;
    showChrome();
    // 滚动到当前章
    setTimeout(() => {
      const active = $('.catalog-item.active', $('#catalog-list'));
      if (active) active.scrollIntoView({ block: 'center' });
    }, 50);
  }

  /* ---------- 事件绑定 ---------- */
  function bind() {
    $('#btn-reader-back').addEventListener('click', close);
    $('#btn-reader-catalog').addEventListener('click', openCatalog);
    $('#btn-reader-chapter').addEventListener('click', openCatalog);
    $('#btn-reader-prev').addEventListener('click', () => gotoChapter(chapter - 1));
    $('#btn-reader-next').addEventListener('click', () => gotoChapter(chapter + 1));

    // 点击区域：左翻上章、右翻下章、中间呼出工具栏
    $('#reader-tap-left').addEventListener('click', () => {
      if (chromeVisible) return hideChrome();
      chapter > 0 ? gotoChapter(chapter - 1) : showToast('已是第一章');
    });
    $('#reader-tap-right').addEventListener('click', () => {
      if (chromeVisible) return hideChrome();
      chapter < book.chapterCount - 1 ? gotoChapter(chapter + 1) : showToast('已是最后一章');
    });
    $('#reader-tap-center').addEventListener('click', () => {
      if (!$('#reader-panel').hidden || !$('#catalog-panel').hidden) return hideAllPanels();
      toggleChrome();
    });

    // 滚动保存进度
    $('#reader-content').addEventListener('scroll', () => {
      if (book) Store.setProgress(book.id, chapter, $('#reader-content').scrollTop);
    }, { passive: true });

    // 设置面板
    $('#btn-close-panel').addEventListener('click', () => { $('#reader-panel').hidden = true; });
    $('#btn-panel-done').addEventListener('click', () => { $('#reader-panel').hidden = true; });
    $('#fontsize-range').addEventListener('input', e => changeSetting('fontSize', parseInt(e.target.value)));
    $('#font-minus').addEventListener('click', () => changeSetting('fontSize', Math.max(14, settings.fontSize - 1)));
    $('#font-plus').addEventListener('click', () => changeSetting('fontSize', Math.min(34, settings.fontSize + 1)));
    $('#lineheight-range').addEventListener('input', e => changeSetting('lineHeight', parseInt(e.target.value) / 10));
    $('#lh-minus').addEventListener('click', () => changeSetting('lineHeight', Math.max(1.2, +(settings.lineHeight - .1).toFixed(1))));
    $('#lh-plus').addEventListener('click', () => changeSetting('lineHeight', Math.min(3.0, +(settings.lineHeight + .1).toFixed(1))));
    $$('#padding-seg button').forEach(b => b.addEventListener('click', () => changeSetting('padding', b.dataset.val)));
    $$('#fontfamily-seg button').forEach(b => b.addEventListener('click', () => changeSetting('fontFamily', b.dataset.val)));
    $$('#theme-options .theme-option').forEach(b => b.addEventListener('click', () => changeSetting('theme', b.dataset.theme)));
    $('#btn-close-catalog').addEventListener('click', () => { $('#catalog-panel').hidden = true; });
  }

  function changeSetting(key, value) {
    settings[key] = value;
    Store.setSetting(key, value);
    applySettings();
  }
  function showToast(msg) { if (window.App) window.App.toast(msg); }

  /* ---------- 阅读器样式注入 ---------- */
  function injectStyles() {
    const css = `
      #page-reader { bottom: 0; z-index: 30; }
      .reader-content {
        position: absolute; inset: 0; overflow-y: auto; -webkit-overflow-scrolling: touch;
        padding-top: calc(var(--safe-top) + 52px); padding-bottom: 80px;
        transition: filter .2s;
      }
      .reader-content::-webkit-scrollbar { display: none; }
      .chapter-head { text-align: center; margin: 10px 0 30px; }
      .chapter-head h1 { font-size: 1.25em; font-weight: 600; margin-bottom: 10px; }
      .chapter-sub { font-size: .68em; opacity: .6; letter-spacing: 1px; }
      .chapter-body p { margin: 0 0 1em; text-indent: 2em; text-align: justify; word-break: break-all; }
      .chapter-nav { display: flex; justify-content: space-between; align-items: center; margin-top: 40px; padding: 20px 0; font-size: .8em; border-top: 1px solid currentColor; border-color: rgba(128,128,128,.2); }
      .chapter-nav button { border: 1px solid currentColor; border-radius: 18px; padding: 8px 16px; opacity: .8; }
      .chapter-end { opacity: .6; width: 100%; text-align: center; }
      .reader-topbar, .reader-bottombar {
        position: absolute; left: 0; right: 0; z-index: 12;
        display: flex; align-items: center;
        transition: transform .25s ease, opacity .25s ease;
        border-bottom: 1px solid rgba(128,128,128,.15);
      }
      .reader-topbar {
        top: 0; height: calc(var(--safe-top) + 52px); padding: var(--safe-top) 12px 0;
        transform: translateY(-105%); opacity: 0;
      }
      .reader-topbar.show, .reader-bottombar.show { transform: none; opacity: 1; }
      .reader-bottombar {
        bottom: 0; height: calc(var(--safe-bottom) + 54px); padding-bottom: var(--safe-bottom);
        border-bottom: none; border-top: 1px solid rgba(128,128,128,.15);
        transform: translateY(105%); opacity: 0;
        justify-content: space-around; font-size: 13px;
      }
      .reader-back { width: 40px; height: 40px; display: grid; place-items: center; }
      .reader-back svg { width: 26px; height: 26px; }
      .reader-book-title { flex: 1; text-align: center; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .reader-catalog-btn { width: 40px; height: 40px; display: grid; place-items: center; }
      .reader-tapzone { position: absolute; top: 0; bottom: 0; z-index: 5; }
      #reader-tap-left { left: 0; width: 25%; }
      #reader-tap-center { left: 25%; width: 50%; }
      #reader-tap-right { right: 0; width: 25%; }
      .reader-panel, .catalog-panel {
        position: absolute; left: 0; right: 0; bottom: 0; z-index: 20;
        max-height: 78%; display: flex; flex-direction: column;
        border-radius: 18px 18px 0 0;
        box-shadow: 0 -6px 30px rgba(0,0,0,.18);
        padding-bottom: var(--safe-bottom);
      }
      .panel-header {
        display: flex; align-items: center; justify-content: space-between;
        padding: 18px 20px 12px; border-bottom: 1px solid rgba(128,128,128,.15); flex-shrink: 0;
      }
      .panel-header h3 { font-size: 16px; font-weight: 600; }
      .panel-header button { font-size: 26px; line-height: 1; opacity: .6; }
      .panel-body { padding: 8px 20px 20px; overflow-y: auto; }
      .setting-group { padding: 14px 0; border-bottom: 1px solid rgba(128,128,128,.12); }
      .setting-group:last-child { border: none; }
      .setting-group label { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 12px; opacity: .85; }
      .setting-group label span { opacity: .7; }
      .stepper { display: flex; align-items: center; gap: 12px; }
      .stepper button {
        width: 42px; height: 32px; border: 1px solid currentColor; border-radius: 8px;
        font-size: 13px; opacity: .8; flex-shrink: 0;
      }
      .stepper input[type=range] { flex: 1; accent-color: #c1453a; }
      .seg { display: flex; gap: 8px; }
      .seg button {
        flex: 1; padding: 9px 0; border: 1px solid currentColor; border-radius: 8px;
        font-size: 13px; opacity: .6;
      }
      .seg button.active { opacity: 1; background: #c1453a; color: #fff; border-color: #c1453a; }
      .theme-options { display: flex; gap: 10px; }
      .theme-option {
        flex: 1; padding: 14px 0; border-radius: 10px; font-size: 13px;
        border: 2px solid transparent;
      }
      .theme-option.active { border-color: #c1453a; position: relative; }
      .theme-option.active::after { content: '✓'; position: absolute; top: 2px; right: 6px; color: #c1453a; font-size: 12px; }
      .panel-actions { padding-top: 18px; }
      .panel-actions .primary-btn { width: 100%; }
      .catalog-list { overflow-y: auto; padding: 8px 0 20px; }
      .catalog-item {
        padding: 13px 20px; font-size: 14px; display: flex; justify-content: space-between; align-items: center;
        border-bottom: 1px solid rgba(128,128,128,.1);
      }
      .catalog-item.active { color: #c1453a; font-weight: 600; }
      .read-dot { width: 7px; height: 7px; border-radius: 50%; background: #c1453a; opacity: .5; }
      .loading-spinner {
        width: 32px; height: 32px; margin: 0 auto;
        border: 3px solid currentColor; border-right-color: transparent;
        border-radius: 50%; animation: ws-spin .8s linear infinite; opacity: .5;
      }
      @keyframes ws-spin { to { transform: rotate(360deg); } }
    `;
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
  }

  /* ---------- 初始化 ---------- */
  function init() {
    injectStyles();
    bind();
    applySettings();
  }

  window.Reader = { open, close, openSettings, gotoChapter };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
