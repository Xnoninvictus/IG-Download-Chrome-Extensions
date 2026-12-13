# IG Saved Downloader — Versioned Archive

Three generations of a Chrome extension (Manifest V3) that downloads posts
and reels from your Instagram **Saved** collection — full-resolution images,
every carousel slide, and the real `mp4` for reels.

Instead of scraping thumbnails, every version opens each post's page, parses
the embedded JSON that Instagram ships with the HTML, and extracts the *real*
media URLs.

This repository keeps all three iterations side-by-side so you can compare
them, roll back if a change breaks something, or study how the design
evolved.

---

## Which version should I use?

| Folder | Status | Best for |
|--------|--------|----------|
| **`IG-Saved-Downloader v3/`** | **Current / recommended** | Normal use. Manual selection, per-tile solo downloads, 30 s bulk delay, solo is instant. |
| `IG-Saved-Downloader v2/` | Archived (predecessor to v3) | Reference only. Same UI as v3, but solo downloads also take the 30 s delay. |
| `IG-Saved-Downloader/` | Archived (original) | Reference only. One-button "Select All & Download", no per-tile selection, no solo button, 2–4.5 s delay between files. |

> If you just want the extension to work, install **v3** and stop reading.
> The rest of this README explains how each version behaves.

---

## Repository structure

```
IG-Saved-Downloader-Archive/
│
├── IG-Saved-Downloader/              ← v1  (original, auto-only)
│   ├── manifest.json
│   ├── content.js
│   ├── background.js
│   ├── popup.html
│   └── styles.css                    ← legacy, not loaded by the extension
│
├── IG-Saved-Downloader v2/           ← v2  (manual selection + solo, but solo delayed)
│   ├── manifest.json
│   ├── content.js
│   ├── background.js
│   └── popup.html
│
├── IG-Saved-Downloader v3/           ← v3  (current: manual selection + instant solo)
│   ├── manifest.json
│   ├── content.js
│   ├── background.js
│   └── popup.html
│
├── README.md                         ← this file
└── LICENSE
```

Each folder is a complete, self-contained unpacked extension. `manifest.json`,
`background.js`, and `popup.html` are identical across all three except for
the popup copy. **Only `content.js` differs between versions** — all the
behavior changes live there.

### Loading more than one at a time

- **v1 + (v2 or v3)** — safe. v1 uses element IDs `#ig-all-btn` /
  `#ig-saved-status`; v2 and v3 use `#igsd-panel` / `#igsd-status`. No DOM
  collision.
- **v2 + v3** — **do not load simultaneously.** They share the same element
  IDs (`#igsd-panel`, `#igsd-status`, `.igsd-check`, `.igsd-dl`), so their
  styles and scripts will fight on the same page.
- Running two versions on the same Saved page at once can cause both to
  fetch and download — pick one as your active version.

---

## Shared architecture (all versions)

Every version follows the same three-phase pipeline, differing only in how
phase 1 (selection) works and how phase 3 (download pacing) is tuned.

```
┌──────────────────────────────────────────────────────────────┐
│  PHASE 1 — SELECT                                            │
│  Depends on version:                                         │
│    v1 → auto-harvests every tile (no selection UI).          │
│    v2/v3 → user ticks tiles, clicks a per-tile ⬇, or         │
│            presses "Select All" to auto-tick everything.     │
└──────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────────┐
│  PHASE 2 — FETCH & EXTRACT                                   │
│  For each post URL, content.js does a credentialed fetch()   │
│  of the post page, then parses the returned HTML:            │
│    1. xdt_shortcode_media           (classic posts)          │
│    2. xdt_api__v1__media__shortcode__web_info (modern reels) │
│    3. Regex sweep for video_versions / video_url /           │
│       playable_url / og:video                                │
│    4. og:image fallback for image-only posts                 │
│  Produces a flat queue of {url, filename} items.             │
└──────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────────┐
│  PHASE 3 — DOWNLOAD QUEUE                                    │
│  Sends DOWNLOAD_ONE messages one at a time to background.js, │
│  which calls chrome.downloads.download().                    │
│                                                              │
│  Pacing differs by version:                                  │
│    v1 → 2–4.5 s random delay between all files.              │
│    v2 → DOWNLOAD_DELAY_MS (30 s) between all files,          │
│         including carousel slides in solo downloads.         │
│    v3 → 30 s between bulk files; 0 s for solo downloads.     │
└──────────────────────────────────────────────────────────────┘
```

All downloaded files land in a folder named `instagram/` inside your Chrome
downloads directory.

The media-extraction logic (phase 2) is byte-for-byte identical across all
three versions — see [Media Extraction Deep Dive](#media-extraction-deep-dive).

---

## Version 1 — `IG-Saved-Downloader/` (original)

The original, simplest build. One button, one behavior.

### What it does

- Injects a single floating button in the top-right corner:
  **`📦 Select All & Download`**.
- When clicked, it:
  1. Auto-scrolls the Saved grid until the page height stops growing
     (max 500 iterations, 4 consecutive unchanged heights = done).
  2. Harvests every `a[href*="/p/"]` and `a[href*="/reel/"]` it sees.
  3. Fetches each post page and extracts the media.
  4. Downloads the resulting files with a **2–4.5 s random delay** between
     each one.

### UI

- No per-tile controls.
- No panel — just one button + a status box below it.
- Button is semi-transparent (opacity 0.85) and hovers to full opacity.

### Configuration

Constants live at the top of `content.js` (not in a `CONFIG` object):

```js
const SCROLL_MIN = 1500;          // ms — min delay between scrolls
const SCROLL_MAX = 3000;          // ms — max delay between scrolls
const FETCH_MIN  = 800;           // ms — min delay between post fetches
const FETCH_MAX  = 1600;          // ms — max delay between post fetches
const DOWNLOAD_MIN = 2000;        // ms — min delay between downloads
const DOWNLOAD_MAX = 4500;        // ms — max delay between downloads
const MAX_SCROLL_ITERATIONS = 500; // hard cap on scroll loop
```

### When to use it

- You want every single saved post, unconditionally.
- You're okay with a slower per-file pace (2–4.5 s) and don't need
  per-post control.
- You're testing whether the extraction pipeline still works on the current
  Instagram HTML — v1 is the minimal repro.

### Downsides (fixed in v2)

- No way to skip a post you've already saved.
- No way to grab just one reel.
- The button does the same thing no matter what — no selection state.

---

## Version 2 — `IG-Saved-Downloader v2/` (manual selection)

The first big UX overhaul. Adds selection circles, a control panel, and
per-tile solo download buttons — **but** the 30 s delay applies to solo
downloads too.

### What it does

- Injects a floating **control panel** in the top-right corner with:
  - **☑️ Select mode: ON / OFF** toggle
  - **Select All** button (auto-scrolls and ticks every tile)
  - **Clear** button
  - **⬇️ Download Selected (N)** primary button
- Decorates every Saved tile with:
  - A **selection circle** in the top-right corner (visible only when
    Select mode is ON).
  - A **⬇ solo download button** in the top-right corner (always visible).
    It slides left to `right: 42px` when Select mode is ON so the circle and
    button don't overlap.
- Selection state is keyed by normalized post URL, not DOM element — so
  scrolling away and back, or Instagram recycling tiles, preserves ticks.
- Solo download shows a spinner while working, turns green on success for
  3 s, turns red on failure for 4 s.

### Download pacing

```js
const CONFIG = {
  DOWNLOAD_DELAY_MS: 30_000,   // ← 30 s between EVERY pair of files
  FETCH_MIN_MS: 800,
  FETCH_MAX_MS: 1600,
  SCROLL_MIN_MS: 1500,
  SCROLL_MAX_MS: 3000,
  MAX_SCROLL_ITERATIONS: 500,
};
```

**Important:** in v2, a solo download of a 5-slide carousel waits 30 s
between each slide, because solo calls `downloadPosts([postUrl])` with the
same delay config as bulk. This is the behavior v3 changes.

### When to use it

- You want manual selection + solo buttons but don't mind that a solo
  carousel takes a couple of minutes.
- You're comparing against v3 to see exactly what the `skipDelay` change
  affects.

### Downsides (fixed in v3)

- Solo downloads are not actually "instant" — a 10-slide carousel takes
  ~5 minutes because of the 30 s inter-file delay.
- The per-tile ⬇ feels slow relative to the click.

---

## Version 3 — `IG-Saved-Downloader v3/` (current)

Identical UI to v2. The **only** behavioral change is that solo downloads
skip the inter-file delay entirely. One click = one post, immediately.

### What it does

- Everything v2 does, plus:
- **Bulk downloads** (`⬇️ Download Selected`, `Select All → Download
  Selected`) still pace files at `CONFIG.DOWNLOAD_DELAY_MS` (default 30 s)
  with a live countdown in the status box.
- **Solo downloads** (per-tile ⬇ button) download every carousel slide
  back-to-back with **no delay**, since the user explicitly asked for that
  one post.

### Download pacing

```js
const CONFIG = {
  // Pause between two downloads in BULK mode. 30 000 ms = 30 seconds.
  // Solo (single-tile ⬇) downloads ignore this and run instantly.
  DOWNLOAD_DELAY_MS: 30_000,

  FETCH_MIN_MS: 800,
  FETCH_MAX_MS: 1600,
  SCROLL_MIN_MS: 1500,
  SCROLL_MAX_MS: 3000,
  MAX_SCROLL_ITERATIONS: 500,
};
```

The pipeline signature changed to support this:

```js
// Bulk
await downloadPosts(urls);

// Solo
await downloadPosts([postUrl], { skipDelay: true });
```

The delay block inside `downloadPosts()` is now guarded:

```js
if (!skipDelay && i < queue.length - 1) {
  // …30 s countdown…
}
```

### When to use it

- **Always**, for normal use. v3 is the current release.
- Bulk actions stay safely paced; manual clicks feel instant.

---

## Comparison matrix

| Feature | v1 | v2 | v3 |
|--------|:--:|:--:|:--:|
| Floating button | ✅ | panel | panel |
| Per-tile selection circle | ❌ | ✅ | ✅ |
| Per-tile solo download | ❌ | ✅ | ✅ |
| "Select All" | ✅ (only option) | ✅ | ✅ |
| "Clear selection" | ❌ | ✅ | ✅ |
| Selection keyed by URL | ❌ | ✅ | ✅ |
| Solo / bulk distinction | ❌ | ❌ | ✅ |
| Bulk delay (per file) | 2–4.5 s random | 30 s | 30 s |
| Solo delay (per carousel slide) | 2–4.5 s random | 30 s | **0 s** |
| Delay configurable in one variable | ❌ (4 constants) | ✅ (`DOWNLOAD_DELAY_MS`) | ✅ (`DOWNLOAD_DELAY_MS`) |
| Live countdown between downloads | ❌ | ✅ | ✅ |
| Solo button state (spinner/green/red) | ❌ | ✅ | ✅ |
| "Busy — please wait" guard | ❌ | ✅ | ✅ |
| Changelog | — | — | **this file** |

---

## Installation

Load any version as an unpacked extension. Each folder is independent.

1. **Open the Extensions page** in Chrome:
   ```
   chrome://extensions/
   ```

2. **Enable Developer Mode** (toggle in the top-right).

3. **Click "Load unpacked."**

4. **Select the version folder you want** — e.g.:
   ```
   IG-Saved-Downloader v3/
   ```
   Do **not** select the repository root; each version folder is a
   self-contained extension.

5. **Verify.** Chrome will list the extension by its `manifest.json` name
   (`IG Saved Downloader` in all versions). Pin it to the toolbar.

To load a second version, repeat steps 3–5 and pick a different folder.
Remember: v2 and v3 cannot coexist (same element IDs).

> Works on any Chromium-based browser that supports Manifest V3
> (Chrome 88+, Edge, Brave, Opera, Vivaldi).

---

## Usage

> Instructions below assume **v3** (current). For v1, skip the selection
> step — there is no per-tile UI, just the one button.

1. **Log in to Instagram** in the same browser. The extension relies on your
   existing session cookies — it does not ask for credentials.

2. **Navigate to your Saved page:**
   ```
   https://www.instagram.com/your_username/saved/
   ```

3. **Wait for the grid to load.** The panel appears in the top-right corner
   once the extension detects a Saved page.

4. **Pick what to download** — three ways:

   | Method | Steps |
   |--------|-------|
   | **Solo (fastest, v2/v3)** | Hover a tile → click its **⬇ button** → that post downloads immediately. |
   | **Manual selection (v2/v3)** | With **Select mode: ON**, click the **selection circle** on each wanted tile. Press **⬇️ Download Selected (N)**. |
   | **Everything** | Press **Select All** (auto-scrolls and ticks every tile), then **⬇️ Download Selected (N)**. |

5. **Watch the status box** as it progresses:
   - `Scanning page…` — during Select All
   - `Extracting X/Y` — fetching and parsing each post
   - `Downloading X/Y` — sending files to Chrome
   - `⏳ Next download in Ns` — bulk-mode countdown

6. **Find your files** in `Downloads/instagram/`.

7. **Keep the tab open** while a run is in progress. Closing the tab cancels
   the run.

### Panel controls (v2 / v3)

| Control | Effect |
|---------|--------|
| **☑️ Select mode: ON/OFF** | Toggles per-tile selection circles. The ⬇ buttons are always visible. |
| **Select All** | Auto-scrolls and ticks every tile. |
| **Clear** | Un-ticks everything. |
| **⬇️ Download Selected (N)** | Downloads every ticked tile. Disabled while busy or when empty. |

All panel buttons are disabled while a scan or download is running. A solo
⬇ click during a run shows a polite "another operation is running" message.

---

## Permissions Explained

All three versions request the same permissions.

| Permission | Why it's needed |
|------------|-----------------|
| `downloads` | Save files to disk via `chrome.downloads.download()`. |
| `host_permissions: https://www.instagram.com/*` | Read the Saved page, fetch post pages with your cookies, inject the UI. |
| `host_permissions: https://*.cdninstagram.com/*` | Instagram's CDN — where media files are hosted. |
| `host_permissions: https://*.fbcdn.net/*` | Facebook/Meta CDN — used for some Reels and video assets. |

The extension requests **no** permissions to read browsing history, tabs,
clipboard, or any site other than Instagram and its CDNs.

---

## Media Extraction Deep Dive

Identical across all three versions.

### 1. JSON blob finder — `extractJsonBlob(html, key)`

Instagram doesn't emit valid top-level JSON, so `JSON.parse` on the raw page
fails. The extractor scans for `"key":` and walks the string with a
brace-depth counter (respecting string escapes) until the matching closing
`}`. That yields a parseable object.

### 2. Handled shapes

The extractor normalizes across several generations of payload shapes:

- **`items[]`** (newest) — each item may be a single photo/video or a
  `media_type: 8` carousel.
- **`carousel_media[]`** (v1 API) — direct array of media nodes.
- **`edge_sidecar_to_children.edges[].node`** (GraphQL) — legacy carousel.
- **Single node** — a bare photo or video.

### 3. Per-node extraction — `extractFromNode(node)`

Order of preference:

1. `video_versions` / `videoVersions` → best by `width` → `.mp4`
2. `video_url` → `.mp4`
3. `image_versions2.candidates` / `image_versions.candidates` /
   `display_resources` → best by `width` → `.jpg`
4. `display_url` → `.jpg` (flagged `__thumbOnly` if the node should have
   been a video)

### 4. Video-page fallbacks

If the page is detected as a video (`"is_video": true`,
`"media_type": 2`, or `og:type=video`) but the JSON blobs failed, the
extractor falls back to regex sweeps for:

- `"video_versions": [...]`
- `"video_url": "..."`
- `"playable_url(_quality_hd)": "..."`
- `og:video:secure_url` / `og:video`

If a video page yields only a thumbnail, the extractor **throws** rather
than silently saving a JPEG — the failure is logged and the post is skipped.

---

## Changelog

### v3 — Solo downloads are instant *(current)*

**Behavior**
- Solo (per-tile ⬇) downloads now skip `DOWNLOAD_DELAY_MS` entirely.
  Carousel slides download back-to-back, so a 10-slide post finishes in
  seconds instead of minutes.
- Bulk downloads (`⬇️ Download Selected` / `Select All → Download
  Selected`) still pace at 30 s per file.

**Code**
- `downloadPosts(postUrls, opts = {})` gained an `opts.skipDelay` flag.
- Delay block wrapped in `if (!skipDelay && i < queue.length - 1)`.
- Solo call site changed from `downloadPosts([postUrl])` to
  `downloadPosts([postUrl], { skipDelay: true })`.
- Panel hint updated to `Bulk: 30s delay · Solo: instant`.

**Unchanged from v2**
- UI, extraction pipeline, permissions, manifest.

### v2 — Manual selection + solo button

**UI**
- Removed the single "📦 Select All & Download" button.
- Added a floating control panel with Select mode, Select All, Clear, and
  Download Selected.
- Added a **selection circle** to every post/reel tile.
- Added a **⬇ solo download button** to every tile (slides left when
  Select mode is ON).
- Selection state keyed by normalized post URL (survives scroll and tile
  recycling).
- Solo button shows spinner → green (success) → red (failure).

**Download behavior**
- Consolidated all pacing constants into a `CONFIG` object.
- Introduced `DOWNLOAD_DELAY_MS` (default **30 000 ms** = 30 s).
- Bulk `Download Selected` shows a live countdown between files.
- Solo downloads use the same 30 s delay as bulk (this is what v3 changes).
- `downloadPosts()` now returns `{ ok, fail, failures, queued }` so the solo
  button can report success/failure.
- If another operation is already running, solo clicks show "another
  operation is running" instead of stacking.

**Housekeeping**
- Status box moved next to the panel.
- Popup text rewritten to match the new selection flow.

### v1 — Direct media downloads *(original)*

- Replaced a `.txt`-export flow with direct media downloads.
- Added JSON extraction for `xdt_shortcode_media`,
  `xdt_api__v1__media__shortcode__web_info`, and regex fallbacks.
- Added carousel support.
- Added the "📦 Select All & Download" floating button and SPA-aware
  injection.
- 2–4.5 s random delay between downloads.

---

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| **Panel / button doesn't appear** | Confirm the URL is `instagram.com/<user>/saved/`. Reload the page. Check `chrome://extensions/` for errors. |
| **Selection circles don't show (v2/v3)** | **Select mode** is OFF. Click the toggle. The ⬇ buttons work regardless. |
| **"No posts found" during Select All** | The grid hadn't loaded yet. Scroll manually for a moment, then retry. |
| **Many posts skipped** | Likely rate-limited, or the post uses a JSON shape the extractor doesn't recognize. Check the DevTools console (`[IG Saved]` logs). |
| **Videos save as `.jpg`** | The extractor detected a video but only found a thumbnail. Post is logged as a failure. |
| **`instagram/` subfolder appears in Downloads** | Intentional — filename template in `content.js`. |
| **`HTTP 429` errors** | Rate limit. Increase `FETCH_MIN_MS` / `FETCH_MAX_MS` and `DOWNLOAD_DELAY_MS`, wait a few minutes, retry. |
| **`chrome.runtime.lastError` in background** | Bad filename or expired CDN URL. Re-run the download. |
| **Extension stops mid-run** | Chrome suspended the service worker, or you navigated away from Saved. Keep the tab open and active. |
| **"Another operation is running" when clicking ⬇ (v2/v3)** | A bulk run is in progress. Wait, or close the tab to cancel. |
| **v2 and v3 both loaded** | Unload one — they share element IDs. |

To see detailed logs, open DevTools (`F12`) on the Instagram tab and filter
for `[IG Saved]`.

---

## Known Limitations

- **Relies on Instagram's internal JSON format.** Meta changes these payload
  shapes periodically. When they do, extraction will need updating.
- **Uses your session cookies.** Only run this on your own account.
- **Rate limits are real.** Bulk-downloading hundreds of posts may trigger
  throttling. Randomized delays mitigate but don't eliminate it.
- **No resume support.** If a bulk run is interrupted, restarting begins
  from scratch. (Solo downloads are unaffected — click the ones you still
  need.)
- **SPA navigation.** The panel appears/disappears based on URL; navigating
  away mid-run fails the process.
- **CDN URLs expire.** Signed and time-limited. Re-running gets fresh URLs.
- **Selection not persisted across reloads** (v2 / v3). Ticks live in memory
  for the current page session only.

---

## Privacy & Disclaimer

- **No data leaves your machine.** The extension talks only to
  `instagram.com` and Meta's CDNs, using your existing browser session. No
  analytics, telemetry, or third-party server.
- **No credentials are stored.** Login is handled entirely by Instagram's
  own cookies.
- **Use responsibly.** Download only content you have the right to save.
  Respect Instagram's ToS and the copyright of content creators.
- **Provided as-is.** Unofficial tool, not affiliated with or endorsed by
  Instagram or Meta.

---

## License

MIT License. See `LICENSE`.

---

## Contributing

Pull requests welcome for:

- Additional JSON shape handlers (Instagram changes these often).
- A proper `options.html` for pacing configuration (instead of editing
  `CONFIG` in source).
- Resume / skip-existing support.
- Persisting selection across reloads (e.g. via `sessionStorage`).
- Removing the unused `styles.css` from v1 or wiring it in.
- Merging v1's regex-fallback extraction into a shared module if you fork
  the versions apart further.

Please test against a live Saved page before opening a PR.
