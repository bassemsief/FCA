# Free Chess Analyzer (FCA) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a client-side chess game analyzer (FCA) that fetches games from chess.com/Lichess usernames and analyzes them with Stockfish WASM in the browser, deployed to GitHub Pages.

**Architecture:** Vanilla ES Modules, Web Worker for Stockfish, chessboard.js + chess.js for board/logic, IndexedDB for API caching. Static files only.

**Tech Stack:** HTML/CSS/JS (ES2020), stockfish.js (WASM), chessboard.js, chess.js, Inter font, Merida piece set (SVG).

**Spec:** `docs/superpowers/specs/2026-12-18-free-chess-analyzer-design.md`

---

## Global Constraints

- **Deploy Target:** GitHub Pages (static only, `gh-pages` branch or `/docs` folder)
- **Bundle Target:** < 250KB gzipped (JS + WASM + CSS)
- **Browser Support:** ES2020+, WASM, Web Workers, IndexedDB
- **Theme:** System preference + manual toggle, persists in localStorage
- **APIs:** chess.com Public API + Lichess Public API (no auth, respect rate limits)
- **Engine:** Stockfish 16+ via `stockfish.js` WASM in dedicated Web Worker

---

## Review Focus

1. **chess.com API returns 404 for archives** → Game list empty, no crash
2. **Lichess NDJSON stream truncates mid-game** → Partial game handled gracefully
3. **Stockfish worker crashes on invalid FEN** → Worker restarts, analysis resumes
4. **User switches theme mid-analysis** → Eval bar colors update without re-analysis
5. **Rapid username searches** → Debounced (300ms), previous requests cancelled

---

## File Structure

```
index.html
styles/
  main.css          # Design tokens, layout, components
  board.css         # Board, pieces, evaluation bar
  themes.css        # Dark/light theme variables
scripts/
  main.js           # App bootstrap, routing, state
  api/
    chesscom.js     # chess.com public API client
    lichess.js      # Lichess public API client
    cache.js        # IndexedDB cache layer
  engine/
    stockfish-worker.js   # Web Worker wrapper for Stockfish WASM
  ui/
    game-list.js    # Game list component
    analysis-panel.js     # Eval bar, best moves, classifications
    controls.js     # Depth, theme, multi-PV toggles
  board/
    chessboard-manager.js # chessboard.js + chess.js integration
assets/
  pieces/merida/    # Merida piece set SVGs
  stockfish/        # stockfish.wasm + stockfish.js (vendored)
```

---

## Task Breakdown

### Task 1: Project Scaffold & Vendored Assets

**Files:**
- Create: `index.html`
- Create: `styles/main.css`, `styles/board.css`, `styles/themes.css`
- Create: `scripts/main.js`, `scripts/api/chesscom.js`, `scripts/api/lichess.js`, `scripts/api/cache.js`
- Create: `scripts/engine/stockfish-worker.js`
- Create: `scripts/ui/game-list.js`, `scripts/ui/analysis-panel.js`, `scripts/ui/controls.js`
- Create: `scripts/board/chessboard-manager.js`
- Download: `assets/stockfish/stockfish.wasm`, `assets/stockfish/stockfish.js` (from stockfish.js npm)
- Download: `assets/pieces/merida/*.svg` (from lichess-assets or chessboardjs)

**Interfaces:**
- Consumes: None (foundation)
- Produces: File structure, asset paths, module entry points

- [ ] **Step 1.1: Create directory structure**
```bash
mkdir -p styles scripts/api scripts/engine scripts/ui scripts/board assets/stockfish assets/pieces/merida
```

- [ ] **Step 1.2: Download Stockfish WASM assets**
```bash
# From stockfish.js npm package or CDN
# stockfish.js (loader) + stockfish.wasm (engine)
# Pin to Stockfish 16.1 or 17
```

- [ ] **Step 1.3: Download Merida piece set SVGs**
```bash
# 12 files: wK.svg wQ.svg wR.svg wB.svg wN.svg wP.svg bK.svg bQ.svg bR.svg bB.svg bN.svg bP.svg
# Source: https://github.com/lichess-org/lila/tree/master/public/piece/merida
```

- [ ] **Step 1.4: Create index.html with module imports and asset paths**
```html
<!-- Module structure, CSP headers, preload hints for WASM -->
```

- [ ] **Step 1.5: Create base CSS files with design tokens from spec**
```css
/* main.css: :root tokens, layout grid, typography */
/* themes.css: [data-theme] overrides */
/* board.css: board sizing, piece positioning, eval bar */
```

- [ ] **Step 1.6: Create empty module files with exports**
```js
// Each script/* file: export const name = {}; // placeholder
```

- [ ] **Step 1.7: Verify structure loads in browser**
```bash
# Open index.html via http.server, check console for module errors
```

---

### Task 2: API Clients (chess.com + Lichess) with Cache

**Files:**
- Modify: `scripts/api/chesscom.js`
- Modify: `scripts/api/lichess.js`
- Modify: `scripts/api/cache.js`

**Interfaces:**
- Consumes: `cache.js` → `Cache.set(key, value, ttl)`, `Cache.get(key)`
- Produces: 
  - `chesscom.fetchGames(username) → Promise<Game[]>`
  - `lichess.fetchGames(username) → Promise<Game[]>`
  - Both return normalized `Game[]` per spec

- [ ] **Step 2.1: Implement IndexedDB cache in `cache.js`**
```js
// Cache.open() → DB
// Cache.get(key) → Promise<value | null>
// Cache.set(key, value, ttlMs = 24h) → Promise<void>
// Cache.clear() → Promise<void>
// Key format: "chesscom:archives:username", "lichess:games:username"
```

- [ ] **Step 2.2: Implement chess.com client in `chesscom.js`**
```js
// fetchArchives(username) → Promise<string[]> (archive URLs)
// fetchArchiveGames(url) → Promise<RawGame[]>
// normalizeGame(raw, username) → Game (spec format)
// fetchGames(username) → Promise<Game[]> (orchestrates above, uses cache)
// Rate limit: 1 req/sec via queue
```

- [ ] **Step 2.3: Implement Lichess client in `lichess.js`**
```js
// fetchGames(username, max=50) → Promise<Game[]>
// Parses NDJSON stream, normalizes each game
// Uses cache with key "lichess:games:username"
```

- [ ] **Step 2.4: Write integration test (manual)**
```bash
# Test: node test-api.js (or browser console)
# chesscom.fetchGames("hikaru") → 20+ games
# lichess.fetchGames("DrNykterstein") → 20+ games
# Second call uses cache (instant)
```

---

### Task 3: Stockfish Web Worker

**Files:**
- Modify: `scripts/engine/stockfish-worker.js`

**Interfaces:**
- Consumes: `assets/stockfish/stockfish.js`, `assets/stockfish/stockfish.wasm`
- Produces: `StockfishWorker` class with:
  - `init() → Promise<void>`
  - `analyze(fen: string, depth: number, multipv: number) → Promise<AnalysisResult>`
  - `stop() → void`
  - `terminate() → void`
  - Events: `onanalysis`, `onerror`, `onready`

**AnalysisResult:**
```js
{
  fen: string,
  depth: number,
  multipv: number,
  lines: [{
    score: { type: 'cp' | 'mate', value: number },
    pv: string[]  // UCI moves
  }]
}
```

- [ ] **Step 3.1: Implement worker wrapper using stockfish.js loader**
```js
// new Worker('stockfish-worker.js') 
// stockfish.js loads WASM, exposes Stockfish()
// Worker: onmessage handles {type: 'init'|'analyze'|'stop'}
// PostMessage protocol per spec
```

- [ ] **Step 3.2: Handle multipv analysis with UCI protocol**
```js
// 'setoption name MultiPV value 3'
// 'position fen <fen>'
// 'go depth <depth>'
// Parse 'info depth X multipv N score cp/mate ... pv ...'
```

- [ ] **Step 3.3: Add error recovery (restart worker on crash)**
```js
// Worker.onerror → terminate, spawn new, re-init
// Queue pending analyses, replay after ready
```

- [ ] **Step 3.4: Test in browser console**
```js
const worker = new StockfishWorker();
await worker.init();
const result = await worker.analyze(startFen, 18, 3);
// Verify lines[0].score.type === 'cp', pv array present
```

---

### Task 4: Chessboard Manager (Board + Move Playback)

**Files:**
- Modify: `scripts/board/chessboard-manager.js`

**Interfaces:**
- Consumes: `chess.js` (Chess), `chessboard.js` (Chessboard), piece assets
- Produces: `ChessboardManager` class with:
  - `init(containerEl, config) → Promise<void>`
  - `loadPgn(pgn: string) → void`
  - `goToMove(index: number) → void`
  - `nextMove() / prevMove() / goToStart() / goToEnd() → void`
  - `getFen() → string`
  - `getMoveHistory() → { san: string, fen: string, eval?: AnalysisResult }[]`
  - `onPositionChange(callback) → void` (fires after each move)

- [ ] **Step 4.1: Integrate chessboard.js with Merida pieces**
```js
// Chessboard config: pieceTheme: 'assets/pieces/merida/{piece}.svg'
// Board orientation follows side to move
// Disable drag/drop (analysis only), enable click navigation
```

- [ ] **Step 4.2: Implement PGN loading with chess.js**
```js
// Chess.load_pgn(pgn) → validates
// Extract mainline moves, build move history array with FENs
// Render initial position
```

- [ ] **Step 4.3: Implement move navigation**
```js
// goToMove(i): Chessboard.position(fen), update move list highlight
// Keyboard: ← → arrows, Home/End
// Click move in list → goToMove
```

- [ ] **Step 4.4: Test with sample PGN**
```js
// Load known PGN, verify move count, FEN sequence, board updates
```

---

### Task 5: Analysis Panel (Eval Bar + Best Moves + Classifications)

**Files:**
- Modify: `scripts/ui/analysis-panel.js`

**Interfaces:**
- Consumes: `StockfishWorker` (from Task 3), `ChessboardManager` (from Task 4)
- Produces: `AnalysisPanel` class with:
  - `init(containerEl, stockfishWorker, boardManager) → void`
  - `setDepth(depth: number) → void`
  - `setMultiPV(n: number) → void`
  - `updateTheme() → void` (re-renders eval bar colors)
  - Renders: Eval bar, Best moves (3 lines), Move classifications

- [ ] **Step 5.1: Build eval bar component**
```js
// SVG or CSS gradient bar: 0% = black winning, 50% = equal, 100% = white winning
// Map cp score → position: sigmoid(cp/300) * 100%
// Mate scores: clamp to ±100%
// Theme-aware colors (--eval-white, --eval-black)
```

- [ ] **Step 5.2: Build best moves display (3 lines)**
```js
// Each line: move (SAN) + eval (cp/mate) + depth
// Format: "1. e4 e5 2. Nf3 Nc6 3. Bb5  (+0.34, d=18)"
// Highlight best line (multipv=1)
```

- [ ] **Step 5.3: Implement mistake classification**
```js
// Compare eval before/after move:
// cpLoss = evalBefore - evalAfter (from white's perspective)
// Classify: inaccuracy (50-100), mistake (100-300), blunder (300+)
// Mate score changes: separate logic
// Annotate move list with icons: ? ! ?? 
```

- [ ] **Step 5.4: Wire to board manager position changes**
```js
// boardManager.onPositionChange(fen) → worker.analyze(fen)
// On result: update eval bar, best moves, re-classify current move
// Debounce rapid position changes (100ms)
```

---

### Task 6: Game List Component

**Files:**
- Modify: `scripts/ui/game-list.js`

**Interfaces:**
- Consumes: Normalized `Game[]` from API clients
- Produces: `GameList` class with:
  - `init(containerEl, games, onGameSelect) → void`
  - `setGames(games) → void`
  - `filter(query: string) → void`
  - `sort(by: 'date'|'rating'|'timeClass') → void`
  - Renders: Platform badge, opponent, result, rating, time control, date

- [ ] **Step 6.1: Render game list with spec format**
```js
// Each row: [Platform] [Result] [Opponent (rating)] [Time] [Date]
// Result: colored dot (green=win, red=loss, gray=draw)
// Click → onGameSelect(game)
```

- [ ] **Step 6.2: Add filter/search and sort**
```js
// Filter: opponent name, time control
// Sort: date (newest first), rating diff, time class
```

- [ ] **Step 6.3: Loading/empty/error states**
```js
// Skeleton loader while fetching
// "No games found" with platform-specific guidance
// Error toast with retry
```

---

### Task 7: Controls & Settings

**Files:**
- Modify: `scripts/ui/controls.js`

**Interfaces:**
- Produces: `Controls` class with:
  - `init(containerEl, config) → void`
  - `onDepthChange(callback) → void`
  - `onMultiPVChange(callback) → void`
  - `onThemeChange(callback) → void`
  - Persists to localStorage

- [ ] **Step 7.1: Depth slider (10-25, default 18)**
- [ ] **Step 7.2: MultiPV selector (1-4, default 3)**
- [ ] **Step 7.3: Theme toggle (light/dark/system)**
- [ ] **Step 7.4: Piece set selector (Merida/Alpha)**
- [ ] **Step 7.5: Persist all to localStorage, apply on load**

---

### Task 8: Main App Orchestration

**Files:**
- Modify: `scripts/main.js`

**Interfaces:**
- Consumes: All UI components, API clients, StockfishWorker
- Produces: `App` class bootstrapping everything

- [ ] **Step 8.1: Wire username input → platform tabs → fetch games**
```js
// Debounce 300ms, cancel previous fetch
// Show loading in game list
// On success: gameList.setGames(games)
// On error: toast with message
```

- [ ] **Step 8.2: Wire game selection → load PGN → start analysis**
```js
// gameList.onGameSelect = (game) => {
//   boardManager.loadPgn(game.pgn)
//   analysisPanel.start() // begins analyzing current position
// }
```

- [ ] **Step 8.3: Initialize theme from localStorage/system**
- [ ] **Step 8.4: Handle Stockfish worker lifecycle (init on first analysis)**
- [ ] **Step 8.5: Keyboard shortcuts (← → moves, space = best move)**

---

### Task 9: Polish, Test & Deploy

**Files:**
- Modify: `index.html`, all CSS/JS (final tweaks)
- Create: `.github/workflows/deploy.yml` (GitHub Pages deploy)

**Interfaces:**
- Produces: Working deployed site

- [ ] **Step 9.1: Cross-browser test (Chrome, Firefox, Safari)**
- [ ] **Step 9.2: Mobile responsive test (Chrome DevTools device toolbar)**
- [ ] **Step 9.3: Performance audit (Lighthouse: perf > 90, bundle < 250KB)**
- [ ] **Step 9.4: Test edge cases from Review Focus**
- [ ] **Step 9.5: Create GitHub Pages deploy workflow**
```yaml
# .github/workflows/deploy.yml
# Trigger: push to main
# Build: none (static)
# Deploy: upload artifact → GitHub Pages
```
- [ ] **Step 9.6: Push to GitHub, enable Pages, verify live URL**

---

## Execution Order

Tasks 1-3 can run in parallel (independent). Tasks 4-7 depend on 1-3. Task 8 depends on 4-7. Task 9 depends on 8.

**Recommended sequence:** 1 → (2,3 parallel) → (4,5,6,7 parallel) → 8 → 9

---

## Self-Review Notes

- Spec coverage: All major features (API, engine, board, analysis, UI, deploy) have tasks
- Step granularity: Each step produces a verifiable artifact
- Type consistency: Interfaces use exact signatures from spec
- Review Focus: Each failure mode mapped to owning task (Task 2, 3, 4, 5, 8)
- Proportion: Plan ~400 lines for ~2000 lines of implementation code (5:1 ratio)