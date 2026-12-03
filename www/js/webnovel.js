/* =========================================================
 *  webnovel.js —— 公版书在线阅读（维基文库 Wikisource）
 *  通过 MediaWiki API 前端直连（支持 CORS），搜索书目、
 *  解析目录、获取章节正文。所有内容均为已进入公有领域的作品。
 * ========================================================= */
(function (global) {
  'use strict';

  const API = 'https://zh.wikisource.org/w/api.php';
  const cache = { chapters: {}, toc: {}, search: {} };

  function buildUrl(params) {
    const p = new URLSearchParams(Object.assign({ format: 'json', origin: '*' }, params));
    return API + '?' + p.toString();
  }

  function fetchJSON(params, timeout) {
    const url = buildUrl(params);
    return new Promise((resolve, reject) => {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeout || 15000);
      fetch(url, { signal: ctl.signal, credentials: 'omit' })
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(d => { clearTimeout(timer); resolve(d); })
        .catch(e => { clearTimeout(timer); reject(e); });
    });
  }

  /* ---------- 搜索书目 ---------- */
  async function search(keyword, limit) {
    const kw = (keyword || '').trim();
    if (!kw) return [];
    const key = kw + '|' + (limit || 20);
    if (cache.search[key]) return cache.search[key];
    const data = await fetchJSON({
      action: 'query', list: 'search', srsearch: kw,
      srnamespace: 0, srlimit: limit || 20, srprop: 'snippet|wordcount'
    });
    const results = (data.query && data.query.search || []).map(r => ({
      id: 'ws:' + r.title,
      source: 'wikisource',
      title: r.title.replace(/_/g, ' '),
      pageid: r.pageid,
      snippet: stripTags(r.snippet || ''),
      wordcount: r.wordcount || 0,
      chapterCount: 0,
      desc: stripTags(r.snippet || ''),
      author: '',
      category: 'public',
      rating: 0,
      cover: ''
    }));
    cache.search[key] = results;
    return results;
  }

  function stripTags(s) {
    return s.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
      .replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ').trim();
  }

  /* ---------- 解析目录 ---------- */
  /* 维基文库的长篇作品通常以「书名/第XXX回」形式分章，主页面为目录页。
   * 返回 [{ title, subpage }]；若主页面自身含正文，也作为一个章节。 */
  async function getToc(pageTitle) {
    if (cache.toc[pageTitle]) return cache.toc[pageTitle];
    const data = await fetchJSON({ action: 'parse', page: pageTitle, prop: 'wikitext' });
    const wt = (data.parse && data.parse.wikitext && data.parse.wikitext['*']) || '';

    // 匹配目录链接：[[/第001回|第一回 标题]] 或 [[书名/第001回|...]]
    const re = /\[\[\/?(?:[^|\]\n]*\/)?([^|\]\n]+)(?:\|([^\]\n]+))?\]\]/g;
    const chapters = [];
    const seen = new Set();
    let m;
    while ((m = re.exec(wt)) !== null) {
      const sub = m[1].trim();
      const label = (m[2] || sub).trim();
      if (!/^(第|卷|回|章|篇|部|節|节|集)/.test(label) && !/^\d/.test(label)) continue;
      const full = pageTitle + '/' + sub;
      if (seen.has(full)) continue;
      seen.add(full);
      chapters.push({ title: label, subpage: full });
    }

    // 没有分章链接：把主页面自身当一章
    if (!chapters.length) {
      chapters.push({ title: '全文', subpage: pageTitle });
    }
    const result = { chapters, wikitext: wt };
    cache.toc[pageTitle] = result;
    return result;
  }

  /* ---------- 提取元信息（作者等） ---------- */
  function parseAuthor(wikitext) {
    const m = wikitext.match(/\|\s*author\s*=\s*([^\n|}]+)/i);
    return m ? m[1].trim() : '';
  }
  function parseTitle(wikitext) {
    const m = wikitext.match(/\|\s*title\s*=\s*([^\n|}]+)/i);
    return m ? m[1].trim() : '';
  }

  /* ---------- 获取章节正文 ---------- */
  async function getChapter(subpage, index) {
    if (cache.chapters[subpage]) return cache.chapters[subpage];
    const data = await fetchJSON({ action: 'query', prop: 'extracts', explaintext: 1, titles: subpage });
    const pages = (data.query && data.query.pages) || {};
    let text = '';
    for (const k in pages) { text = pages[k].extract || ''; break; }
    // 清理维基文库常见模板残留
    text = text.replace(/^\s*=+\s*[^\n]+\s*=+\s*$/gm, '')
      .replace(/\n{3,}/g, '\n\n');
    const paragraphs = text.split(/\n+/).map(s => s.trim()).filter(s => s.length > 0 && !/^\{\{/.test(s));
    const result = { title: subpage.split('/').pop() || '正文', paragraphs };
    cache.chapters[subpage] = result;
    return result;
  }

  /* ---------- 组装成 app 可用的 book 对象 ---------- */
  async function buildBook(result) {
    const toc = await getToc(result.title);
    const author = parseAuthor(toc.wikitext) || result.author || '佚名';
    const chapters = toc.chapters;
    const book = {
      id: result.id,
      source: 'wikisource',
      title: result.title,
      author: author,
      desc: result.desc || '维基文库公版典籍',
      category: 'public',
      tags: ['公版', '经典'],
      rating: 0,
      readers: '',
      status: '公版',
      chapterCount: chapters.length,
      chapters: chapters,
      cover: '',
      color: '#8b6b4a',
      online: true
    };
    return book;
  }

  /* 阅读器 getChapter 兼容层：在线 book 走这里 */
  async function loadChapter(book, index) {
    const ch = book.chapters[index];
    if (!ch) return { title: '章节不存在', paragraphs: [] };
    const content = await getChapter(ch.subpage, index);
    return { title: ch.title, paragraphs: content.paragraphs, subpage: ch.subpage };
  }

  global.WebNovel = { search, getToc, getChapter, buildBook, loadChapter, API };
})(window);
