

(function () {
  'use strict';

  // ==========================================================
  // ⚙️  CONFIG  —  tweak these numbers
  // ==========================================================
  const CONFIG = {
    // Pause between two downloads in BULK mode. Help --> 30 000 ms = 30 seconds.
    // Solo (single-tile ⬇) downloads ignore this and run instantly.
    DOWNLOAD_DELAY_MS: 70_000,

    // Pause between two post-page fetches (ms).
    FETCH_MIN_MS: 800,
    FETCH_MAX_MS: 1600,

    // Pause between scroll steps while scanning the grid (ms).
    SCROLL_MIN_MS: 1500,
    SCROLL_MAX_MS: 3000,

    MAX_SCROLL_ITERATIONS: 500,
  };

  const PANEL_ID  = 'igsd-panel';
  const STATUS_ID = 'igsd-status';
  const LOG = (...args) => console.log('[IG Saved]', ...args);

  const DOWNLOAD_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M12 3v12M6 11l6 6 6-6M4 21h16"/></svg>';

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand  = (min, max) => min + Math.random() * (max - min);
  const isOnSavedPage = () => /\/saved(\/|$|\?)/.test(location.pathname);

  // ----------------------------------------------------------
  // State
  // ----------------------------------------------------------
  const selected = new Set();   // normalized post URLs currently checked
  let selectionMode = true;     // are the checkboxes visible?
  let busy = false;             // a scan/download is in progress

  // ----------------------------------------------------------
  // URL helpers
  // ----------------------------------------------------------
  function normalizePostUrl(href) {
    if (!href) return null;
    try {
      const u = new URL(href, location.origin);
      const m = u.pathname.match(/^\/(p|reel|tv)\/([^/?#]+)/);
      if (!m) return null;
      return `${u.origin}/${m[1]}/${m[2]}/`;
    } catch (_) {
      return null;
    }
  }

  function extractShortcode(url) {
    const m = url.match(/\/(p|reel|tv)\/([^/?#]+)/);
    return m ? m[2] : 'unknown';
  }

  // ==========================================================
  // Styles
  // ==========================================================
  function injectStyles() {
    if (document.getElementById('igsd-style')) return;
    const style = document.createElement('style');
    style.id = 'igsd-style';
    style.textContent = `
      /* ---------- control panel ---------- */
      #${PANEL_ID} {
        position: fixed;
        top: 16px;
        right: 16px;
        z-index: 2147483647;
        display: flex;
        flex-direction: column;
        gap: 6px;
        width: 196px;
        padding: 10px;
        background: rgba(18,18,18,0.94);
        border-radius: 10px;
        box-shadow: 0 8px 24px rgba(0,0,0,0.45);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 12px;
        color: #fff;
        user-select: none;
      }
      #${PANEL_ID} .igsd-title {
        font-size: 13px;
        font-weight: 700;
        margin-bottom: 2px;
        background: linear-gradient(135deg, #e1306c, #f77737);
        -webkit-background-clip: text;
        background-clip: text;
        -webkit-text-fill-color: transparent;
        color: transparent;
      }
      #${PANEL_ID} button {
        padding: 7px 10px;
        border: 1px solid rgba(255,255,255,0.18);
        border-radius: 7px;
        background: rgba(255,255,255,0.08);
        color: #fff;
        font-size: 12px;
        font-weight: 600;
        font-family: inherit;
        cursor: pointer;
        transition: background 0.15s, opacity 0.15s;
      }
      #${PANEL_ID} button:hover:not(:disabled) { background: rgba(255,255,255,0.18); }
      #${PANEL_ID} button:disabled { opacity: 0.45; cursor: default; }
      #${PANEL_ID} .igsd-primary {
        background: linear-gradient(135deg, #e1306c, #f77737);
        border: none;
      }
      #${PANEL_ID} .igsd-primary:hover:not(:disabled) { filter: brightness(1.1); }
      #${PANEL_ID} .igsd-row { display: flex; gap: 6px; }
      #${PANEL_ID} .igsd-row button { flex: 1; }
      #${PANEL_ID} .igsd-hint {
        font-size: 10px;
        opacity: 0.6;
        text-align: center;
      }

      /* ---------- status box ---------- */
      #${STATUS_ID} {
        position: fixed;
        top: 16px;
        right: 226px;
        z-index: 2147483647;
        max-width: 320px;
        padding: 8px 12px;
        background: rgba(0,0,0,0.85);
        color: #fff;
        border-radius: 8px;
        font-size: 12px;
        line-height: 1.45;
        white-space: pre-line;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        opacity: 0;
        transition: opacity 0.25s;
        pointer-events: none;
      }
      #${STATUS_ID}.visible { opacity: 1; }

      /* ---------- per-tile selection circle ---------- */
      .igsd-check {
        position: absolute;
        top: 8px;
        right: 8px;
        width: 26px;
        height: 26px;
        box-sizing: border-box;
        border-radius: 50%;
        border: 2px solid rgba(255,255,255,0.95);
        background: rgba(0,0,0,0.35);
        box-shadow: 0 1px 5px rgba(0,0,0,0.45);
        z-index: 100;
        cursor: pointer;
        display: none;              /* hidden unless select mode is on */
        align-items: center;
        justify-content: center;
        transition: background 0.15s, transform 0.15s;
      }
      body.igsd-selecting .igsd-check { display: flex; }
      .igsd-check:hover { transform: scale(1.12); }
      .igsd-check.selected {
        background: #0095f6;
        border-color: #0095f6;
      }
      .igsd-check.selected::after {
        content: '';
        width: 6px;
        height: 11px;
        border: solid #fff;
        border-width: 0 2.5px 2.5px 0;
        transform: rotate(45deg) translate(-1px, -1px);
      }

      /* ---------- per-tile solo download button ---------- */
      .igsd-dl {
        position: absolute;
        top: 8px;
        right: 8px;
        width: 26px;
        height: 26px;
        box-sizing: border-box;
        border-radius: 50%;
        border: 2px solid rgba(255,255,255,0.95);
        background: rgba(0,0,0,0.55);
        box-shadow: 0 1px 5px rgba(0,0,0,0.45);
        z-index: 100;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #fff;
        transition: right 0.2s, background 0.15s, transform 0.15s;
      }
      /* shift left when the selection circle appears */
      body.igsd-selecting .igsd-dl { right: 42px; }
      .igsd-dl:hover { transform: scale(1.12); background: rgba(0,0,0,0.8); }
      .igsd-dl svg { width: 14px; height: 14px; display: block; }

      .igsd-dl.working {
        background: #0095f6;
        border-color: #0095f6;
      }
      .igsd-dl.working svg { display: none; }
      .igsd-dl.working::after {
        content: '';
        width: 11px;
        height: 11px;
        border: 2px solid rgba(255,255,255,0.35);
        border-top-color: #fff;
        border-radius: 50%;
        animation: igsd-spin 0.8s linear infinite;
      }
      .igsd-dl.done {
        background: #4caf50;
        border-color: #4caf50;
      }
      .igsd-dl.error {
        background: #e53935;
        border-color: #e53935;
      }
      @keyframes igsd-spin { to { transform: rotate(360deg); } }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  // ==========================================================
  // UI
  // ==========================================================
  function setStatus(text, visible = true) {
    const el = document.getElementById(STATUS_ID);
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('visible', visible && !!text);
  }

  function refreshUI() {
    const toggle = document.getElementById('igsd-toggle');
    if (toggle) {
      toggle.textContent = selectionMode ? '☑️ Select mode: ON' : '⬜ Select mode: OFF';
    }
    const dl = document.getElementById('igsd-download');
    if (dl) {
      dl.textContent = `⬇️ Download Selected (${selected.size})`;
      dl.disabled = busy || selected.size === 0;
    }
    document.body.classList.toggle('igsd-selecting', selectionMode);
  }

  function setBusy(v) {
    busy = v;
    const panel = document.getElementById(PANEL_ID);
    if (panel) panel.querySelectorAll('button').forEach((b) => (b.disabled = v));
    refreshUI();
  }

  function createUI() {
    if (document.getElementById(PANEL_ID)) return;
    injectStyles();

    const panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.innerHTML = `
      <div class="igsd-title">📦 IG Saved</div>
      <button id="igsd-toggle"></button>
      <div class="igsd-row">
        <button id="igsd-select-all">Select All</button>
        <button id="igsd-clear">Clear</button>
      </div>
      <button id="igsd-download" class="igsd-primary"></button>
      <div class="igsd-hint">Bulk: ${Math.round(CONFIG.DOWNLOAD_DELAY_MS / 1000)}s delay · Solo: instant</div>
    `;

    const status = document.createElement('div');
    status.id = STATUS_ID;

    (document.body || document.documentElement).appendChild(panel);
    (document.body || document.documentElement).appendChild(status);

    panel.querySelector('#igsd-toggle').addEventListener('click', () => {
      selectionMode = !selectionMode;
      refreshUI();
      if (selectionMode) scheduleScan();
    });
    panel.querySelector('#igsd-select-all').addEventListener('click', selectAllPosts);
    panel.querySelector('#igsd-clear').addEventListener('click', clearSelection);
    panel.querySelector('#igsd-download').addEventListener('click', downloadSelected);

    refreshUI();
    LOG('UI injected.');
  }

  // ==========================================================
  // Per-tile controls (selection circle + solo download button)
  // ==========================================================
  function syncTile(anchor) {
    const url = normalizePostUrl(anchor.getAttribute('href'));
    if (!url) return;

    if (getComputedStyle(anchor).position === 'static') {
      anchor.style.position = 'relative';
    }

    // ---------- selection circle ----------
    let box = anchor.querySelector(':scope > .igsd-check');
    if (!box) {
      box = document.createElement('div');
      box.className = 'igsd-check';
      box.title = 'Select this post';

      box.addEventListener('pointerdown', (e) => e.stopPropagation());
      box.addEventListener('mousedown', (e) => e.stopPropagation());
      box.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const u = box.dataset.url;
        if (!u) return;
        if (selected.has(u)) {
          selected.delete(u);
          box.classList.remove('selected');
        } else {
          selected.add(u);
          box.classList.add('selected');
        }
        refreshUI();
      });

      anchor.appendChild(box);
    }
    if (box.dataset.url !== url) {
      box.dataset.url = url;
      box.classList.toggle('selected', selected.has(url));
    }

    // ---------- solo download button ----------
    let dl = anchor.querySelector(':scope > .igsd-dl');
    if (!dl) {
      dl = document.createElement('div');
      dl.className = 'igsd-dl';
      dl.title = 'Download this post';
      dl.innerHTML = DOWNLOAD_ICON;

      dl.addEventListener('pointerdown', (e) => e.stopPropagation());
      dl.addEventListener('mousedown', (e) => e.stopPropagation());
      dl.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const u = dl.dataset.url;
        if (u) soloDownload(u, dl);
      });

      anchor.appendChild(dl);
    }
    if (dl.dataset.url !== url) {
      dl.dataset.url = url;
      dl.classList.remove('working', 'done', 'error');
      dl.title = 'Download this post';
    }
  }

  let scanTimer = null;
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scanTiles();
    }, 300);
  }

  function scanTiles() {
    if (!isOnSavedPage()) return;
    const anchors = document.querySelectorAll(
      'a[href*="/p/"], a[href*="/reel/"], a[href*="/tv/"]'
    );
    for (const a of anchors) syncTile(a);
  }

  // ==========================================================
  // MEDIA EXTRACTION
  // ==========================================================
  function extractJsonBlob(html, key) {
    const marker = `"${key}":`;
    const idx = html.indexOf(marker);
    if (idx === -1) return null;

    const start = html.indexOf('{', idx);
    if (start === -1) return null;

    let depth = 0, inString = false, escape = false;
    for (let i = start; i < html.length; i++) {
      const c = html[i];
      if (escape) { escape = false; continue; }
      if (c === '\\') { escape = true; continue; }
      if (c === '"') { inString = !inString; continue; }
      if (inString) continue;
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) return html.slice(start, i + 1);
      }
    }
    return null;
  }

  function unescapeUrl(u) {
    return u
      .replace(/\\\//g, '/')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u002F/gi, '/')
      .replace(/&amp;/g, '&');
  }

  function pickBestVersion(versions) {
    if (!Array.isArray(versions) || versions.length === 0) return null;
    let best = versions[0];
    for (const v of versions) {
      const w = v.width || 0;
      if (w > (best.width || 0)) best = v;
    }
    return best.url || null;
  }

  function pickBestImage(candidates) {
    if (!Array.isArray(candidates) || candidates.length === 0) return null;
    let best = candidates[0];
    for (const c of candidates) {
      const w = c.width || 0;
      if (w > (best.width || 0)) best = c;
    }
    return best.url || null;
  }

  function extractFromNode(node) {
    if (!node) return [];

    const isVideo =
      node.is_video === true ||
      node.media_type === 2 ||
      node.__typename === 'GraphVideo' ||
      node.__typename === 'XDTGraphVideo';

    const videos = node.video_versions || node.videoVersions;
    if (Array.isArray(videos) && videos.length) {
      const url = pickBestVersion(videos);
      if (url) return [{ url: unescapeUrl(url), ext: 'mp4' }];
    }

    if (node.video_url) {
      return [{ url: unescapeUrl(node.video_url), ext: 'mp4' }];
    }

    const candidates =
      node.image_versions2?.candidates ||
      node.image_versions?.candidates ||
      node.display_resources;
    if (Array.isArray(candidates) && candidates.length) {
      const url = pickBestImage(candidates);
      if (url) return [{ url: unescapeUrl(url), ext: 'jpg' }];
    }

    if (node.display_url) {
      if (isVideo) {
        return [{ url: unescapeUrl(node.display_url), ext: 'jpg', __thumbOnly: true }];
      }
      return [{ url: unescapeUrl(node.display_url), ext: 'jpg' }];
    }

    return [];
  }

  function extractFromMediaData(data) {
    if (!data) return [];

    if (Array.isArray(data.items) && data.items.length) {
      const results = [];
      for (const item of data.items) {
        if (item.media_type === 8 && Array.isArray(item.carousel_media)) {
          for (const sub of item.carousel_media) {
            results.push(...extractFromNode(sub));
          }
        } else {
          results.push(...extractFromNode(item));
        }
      }
      if (results.length) return results;
    }

    if (Array.isArray(data.carousel_media) && data.carousel_media.length) {
      const results = [];
      for (const item of data.carousel_media) {
        results.push(...extractFromNode(item));
      }
      if (results.length) return results;
    }

    const edges = data.edge_sidecar_to_children?.edges;
    if (Array.isArray(edges) && edges.length) {
      const results = [];
      for (const edge of edges) {
        if (edge?.node) results.push(...extractFromNode(edge.node));
      }
      if (results.length) return results;
    }

    return extractFromNode(data);
  }

  function extractMedia(html) {
    const isVideoPage =
      /"is_video"\s*:\s*true/.test(html) ||
      /"media_type"\s*:\s*2\b/.test(html) ||
      /<meta\s+property="og:type"\s+content="video/.test(html);

    const blob1 = extractJsonBlob(html, 'xdt_shortcode_media');
    if (blob1) {
      try {
        const urls = extractFromMediaData(JSON.parse(blob1));
        if (urls.length && !urls.every((u) => u.__thumbOnly)) return urls;
      } catch (e) { LOG('xdt_shortcode_media parse failed:', e.message); }
    }

    const blob2 = extractJsonBlob(html, 'xdt_api__v1__media__shortcode__web_info');
    if (blob2) {
      try {
        const urls = extractFromMediaData(JSON.parse(blob2));
        if (urls.length && !urls.every((u) => u.__thumbOnly)) return urls;
      } catch (e) { LOG('web_info parse failed:', e.message); }
    }

    if (isVideoPage) {
      const versionsBlock = html.match(/"video_versions"\s*:\s*(\[[^\]]*\])/);
      if (versionsBlock) {
        try {
          const arr = JSON.parse(unescapeUrl(versionsBlock[1]));
          const best = pickBestVersion(arr);
          if (best) return [{ url: unescapeUrl(best), ext: 'mp4' }];
        } catch (_) { /* fall through */ }
      }

      const vurl = html.match(/"video_url"\s*:\s*"(https?:\\?\/\\?\/[^"]+?)"/);
      if (vurl) return [{ url: unescapeUrl(vurl[1]), ext: 'mp4' }];

      const playable = html.match(
        /"playable_url(?:_quality_hd)?"\s*:\s*"(https?:\\?\/\\?\/[^"]+?)"/
      );
      if (playable) return [{ url: unescapeUrl(playable[1]), ext: 'mp4' }];

      const doc = new DOMParser().parseFromString(html, 'text/html');
      const ogVideo =
        doc.querySelector('meta[property="og:video:secure_url"]')?.content ||
        doc.querySelector('meta[property="og:video"]')?.content;
      if (ogVideo) return [{ url: unescapeUrl(ogVideo), ext: 'mp4' }];

      throw new Error('Video detected but no mp4 URL found');
    }

    const doc = new DOMParser().parseFromString(html, 'text/html');
    const ogImage = doc.querySelector('meta[property="og:image"]')?.content;
    if (ogImage) return [{ url: unescapeUrl(ogImage), ext: 'jpg' }];

    return [];
  }

  async function fetchPostMedia(postUrl) {
    const res = await fetch(postUrl, {
      credentials: 'include',
      headers: {
        'Accept':
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'same-origin',
        'Upgrade-Insecure-Requests': '1',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    return extractMedia(html);
  }

  // ==========================================================
  // SCROLL COLLECTOR (used by "Select All")
  // ==========================================================
  async function harvestAllPostUrls() {
    const found = new Set();
    let lastHeight = 0, unchanged = 0, iterations = 0;

    const harvest = () => {
      document
        .querySelectorAll('a[href*="/p/"], a[href*="/reel/"], a[href*="/tv/"]')
        .forEach((a) => {
          const u = normalizePostUrl(a.getAttribute('href'));
          if (u) found.add(u);
        });
    };

    while (iterations < CONFIG.MAX_SCROLL_ITERATIONS) {
      harvest();
      setStatus(`Scanning page…\n${found.size} posts found\nscroll #${iterations + 1}`);

      window.scrollTo(0, document.body.scrollHeight);
      await sleep(rand(CONFIG.SCROLL_MIN_MS, CONFIG.SCROLL_MAX_MS));

      const newHeight = document.body.scrollHeight;
      if (newHeight === lastHeight) {
        if (++unchanged >= 4) break;
      } else {
        unchanged = 0;
      }
      lastHeight = newHeight;
      iterations++;
    }
    harvest();
    return Array.from(found);
  }

  // ==========================================================
  // ACTIONS
  // ==========================================================
  async function selectAllPosts() {
    if (busy) return;
    setBusy(true);
    try {
      const urls = await harvestAllPostUrls();
      urls.forEach((u) => selected.add(u));

      document.querySelectorAll('.igsd-check').forEach((box) => {
        if (selected.has(box.dataset.url)) box.classList.add('selected');
      });

      setStatus(`✅ Selected ${selected.size} post(s)`, true);
      setTimeout(() => setStatus('', false), 4000);
    } catch (err) {
      LOG('Select All failed:', err);
      setStatus('❌ ' + err.message, true);
      setTimeout(() => setStatus('', false), 5000);
    } finally {
      setBusy(false);
    }
  }

  function clearSelection() {
    if (busy) return;
    selected.clear();
    document.querySelectorAll('.igsd-check.selected').forEach((b) => {
      b.classList.remove('selected');
    });
    setStatus('', false);
    refreshUI();
  }

  async function downloadSelected() {
    if (busy) return;
    const urls = Array.from(selected);
    if (!urls.length) {
      setStatus('Nothing selected.', true);
      setTimeout(() => setStatus('', false), 3000);
      return;
    }
    setBusy(true);
    try {
      await downloadPosts(urls);
    } catch (err) {
      LOG('Download flow failed:', err);
      setStatus('❌ ' + err.message, true);
    } finally {
      setBusy(false);
    }
  }

  // ----------------------------------------------------------
  // Solo download — one tile, triggered by its ⬇ button.
  // No delay between files: one click = one post, immediately.
  // ----------------------------------------------------------
  async function soloDownload(postUrl, btnEl) {
    if (busy) {
      setStatus('Another operation is running — please wait.', true);
      setTimeout(() => setStatus('', false), 3000);
      return;
    }

    setBusy(true);
    btnEl.classList.remove('done', 'error');
    btnEl.classList.add('working');
    btnEl.title = 'Downloading…';

    try {
      const result = await downloadPosts([postUrl], { skipDelay: true });
      btnEl.classList.remove('working');

      if (result && result.ok > 0) {
        btnEl.classList.add('done');
        btnEl.title = `Downloaded (${result.ok} file${result.ok > 1 ? 's' : ''})`;
        setTimeout(() => btnEl.classList.remove('done'), 3000);
      } else {
        btnEl.classList.add('error');
        btnEl.title = 'Failed — check console';
        setTimeout(() => btnEl.classList.remove('error'), 4000);
      }
    } catch (err) {
      LOG('Solo download failed:', err);
      btnEl.classList.remove('working');
      btnEl.classList.add('error');
      btnEl.title = 'Failed: ' + err.message;
      setTimeout(() => btnEl.classList.remove('error'), 4000);
    } finally {
      setBusy(false);
    }
  }

  // ----------------------------------------------------------
  // Shared pipeline used by both "Download Selected" and solo.
  // opts.skipDelay = true → no pause between carousel slides.
  // ----------------------------------------------------------
  async function downloadPosts(postUrls, opts = {}) {
    const skipDelay = opts.skipDelay === true;
    const queue = [];
    const failures = [];
    let ok = 0, fail = 0;

    // ---------- Phase 1: resolve real media URLs ----------
    for (let i = 0; i < postUrls.length; i++) {
      setStatus(
        `🔍 Extracting ${i + 1}/${postUrls.length}\n` +
        `${queue.length} file(s) ready · ${failures.length} skipped`
      );

      try {
        const media = await fetchPostMedia(postUrls[i]);
        if (!media.length) throw new Error('No media found');
        const code = extractShortcode(postUrls[i]);
        media.forEach((m, idx) => {
          queue.push({
            url: m.url,
            filename: `instagram/${code}${media.length > 1 ? '_' + (idx + 1) : ''}.${m.ext}`,
          });
        });
      } catch (err) {
        LOG('Skip', postUrls[i], '→', err.message);
        failures.push({ url: postUrls[i], reason: err.message });
      }

      if (i < postUrls.length - 1) {
        await sleep(rand(CONFIG.FETCH_MIN_MS, CONFIG.FETCH_MAX_MS));
      }
    }

    if (!queue.length) {
      setStatus(`❌ Nothing to download\n${failures.length} post(s) failed`, true);
      setTimeout(() => setStatus('', false), 8000);
      return { ok: 0, fail: 0, failures, queued: 0 };
    }

    // ---------- Phase 2: download one by one ----------
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      setStatus(
        `⬇️ Downloading ${i + 1}/${queue.length}\n${item.filename}\n✅ ${ok}   ❌ ${fail}`
      );

      try {
        const res = await chrome.runtime.sendMessage({
          type: 'DOWNLOAD_ONE',
          url: item.url,
          filename: item.filename,
        });
        if (res && res.ok) ok++;
        else { fail++; LOG('Download failed:', item.filename, res && res.error); }
      } catch (err) {
        fail++;
        LOG('Download exception:', item.filename, err.message);
      }

      // Delay before the next file — BULK ONLY.
      // Solo (manual) downloads skip this; one click = one post.
      if (!skipDelay && i < queue.length - 1) {
        let remaining = CONFIG.DOWNLOAD_DELAY_MS;
        while (remaining > 0) {
          setStatus(
            `⏳ Next download in ${Math.ceil(remaining / 1000)}s\n` +
            `${i + 1}/${queue.length} done · ✅ ${ok} ❌ ${fail}`
          );
          const step = Math.min(1000, remaining);
          await sleep(step);
          remaining -= step;
        }
      }
    }

    setStatus(
      `✅ Finished\nDownloaded: ${ok}\nFailed: ${fail}` +
      (failures.length ? `\nSkipped posts: ${failures.length}` : ''),
      true
    );
    setTimeout(() => setStatus('', false), 10000);

    return { ok, fail, failures, queued: queue.length };
  }

  // ==========================================================
  // SPA-AWARE INJECTION
  // ==========================================================
  function ensurePanel() {
    if (isOnSavedPage()) {
      if (!document.getElementById(PANEL_ID)) createUI();
      scheduleScan();
    } else {
      document.getElementById(PANEL_ID)?.remove();
      document.getElementById(STATUS_ID)?.remove();
      document.body?.classList.remove('igsd-selecting');
    }
  }

  let attempts = 0;
  const MAX_ATTEMPTS = 60;

  function retryInject() {
    ensurePanel();
    if (isOnSavedPage() && !document.getElementById(PANEL_ID) && attempts < MAX_ATTEMPTS) {
      attempts++;
      setTimeout(retryInject, 500);
    }
  }

  let lastUrl = location.href;
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      LOG('URL changed:', lastUrl);
      attempts = 0;
      retryInject();
    }
  }, 500);

  new MutationObserver(() => {
    ensurePanel();
    scheduleScan();
  }).observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
  });

  function start() {
    retryInject();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();