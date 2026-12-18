# Free Chess Analyzer (FCA) Design Spec

> **Project:** Free Chess Analyzer (FCA)
> **Date:** 2026-12-18
> **Status:** Approved for Implementation

---

## Intent & Why

Build a free, client-side chess game analyzer that lets any player enter a chess.com or Lichess username, fetch their recent games, and analyze them with Stockfish (the same engine chess.com uses) — all running in the browser with zero server costs. Deployed to GitHub Pages for a permanent, free public URL.

---

## Goals

1. **Username → Games**: Enter chess.com or Lichess username → fetch last 20-50 rated games via public APIs
2. **Game Selection**: Clean list of games with result, time control, opponent, date — click to analyze
3. **Interactive Analysis Board**: Full move playback with arrow navigation, click moves to jump
4. **Real-time Stockfish Analysis**: 
   - Evaluation bar (white advantage ↔ black advantage)
   - Best move + principal variation (multi-PV = 3 lines)
   - Mistake/blunder/inaccuracy detection with classification
   - Configurable depth (default 18, user adjustable)
5. **Professional Chess Aesthetic**: Dark/light themes, wood board textures, quality piece sets (Merida/Alpha), responsive layout
6. **Zero-cost Deploy**: GitHub Pages, static files only, ~200KB total

---

## Non-Goals

- User accounts, saved analyses, cloud sync
- Opening explorer / database integration
- Engine vs engine tournaments
- Mobile app (responsive web covers it)
- PGN import/export (v1: username only)
- Authentication / private games (public API only)

---

## Anti-Goals (What Would Make This Fail)

- Bundle > 500KB (slow load, defeats "free/fast" promise)
- Analysis blocks UI (must use Web Worker)
- Stockfish WASM fails to load on mobile Safari/Chrome
- API rate limits break UX (graceful degradation, caching)
- Looks like a generic template (must feel chess-native)

---

## Constraints

| Constraint | Value |
|------------|-------|
| **Deploy Target** | GitHub Pages (static only) |
| **Engine** | Stockfish 16+ via `stockfish.js` WASM in Web Worker |
| **APIs** | chess.com Public API + Lichess Public API (no auth) |
| **Board/UI** | `chessboard.js` + `chess.js` (ESM builds) |
| **Bundle Target** | < 250KB gzipped (JS + WASM + CSS) |
| **Browser Support** | ES2020+, WASM, Web Workers, IndexedDB |
| **Theme** | System preference + manual toggle, persists in localStorage |

---

## Approaches Considered

| Approach | Trade-offs | Decision |
|----------|------------|----------|
| **Vanilla JS + ES Modules** | Tiny, no build, native GitHub Pages | ✅ **Chosen** |
| React + Vite + GitHub Pages | Larger bundle, build step, more config | ❌ Overkill |
| Next.js + Vercel | Serverless functions, but not GitHub Pages | ❌ Wrong deploy target |
| Server-side Stockfish (Node) | Deeper analysis, but needs paid hosting | ❌ Violates "free" constraint |
| Client-side only (WASM) | Limited depth on mobile, but truly free | ✅ Matches constraints |

---

## Architecture

```
index.html
├── styles/
│   ├── main.css          # Design tokens, layout, components
│   ├── board.css         # Board, pieces, evaluation bar
│   └── themes.css        # Dark/light theme variables
├── scripts/
│   ├── main.js           # App bootstrap, routing, state
│   ├── api/
│   │   ├── chesscom.js   # chess.com public API client
│   │   └── lichess.js    # Lichess public API client
│   ├── engine/
│   │   └── stockfish-worker.js  # Web Worker wrapper for Stockfish WASM
│   ├── ui/
│   │   ├── game-list.js  # Game list component
│   │   ├── analysis-panel.js   # Eval bar, best moves, classifications
│   │   └── controls.js   # Depth, theme, multi-PV toggles
│   └── board/
│       └── chessboard-manager.js  # chessboard.js + chess.js integration
└── assets/
    ├── pieces/           # Piece sets (Merida, Alpha) - SVG or PNG
    └── stockfish/        # stockfish.wasm + stockfish.js (downloaded at build)
```

**Data Flow:**
1. User enters username + selects platform → `fetchGames(username, platform)`
2. API returns normalized game list → render in `GameList` component
3. User clicks game → `loadGame(pgn)` → `ChessBoardManager` + `AnalysisPanel`
4. On position change → `StockfishWorker.postMessage({ fen, depth, multipv })`
5. Worker returns `{ eval, bestMoves, depth }` → update `AnalysisPanel`

---

## API Contracts

### chess.com Public API
- `GET https://api.chess.com/pub/player/{username}/games/archives` → list of monthly archive URLs
- `GET {archiveUrl}` → `{ games: [{ pgn, white, black, time_class, rules, end_time, ... }] }`
- Rate limit: ~1 req/sec (respect with caching)

### Lichess Public API
- `GET https://lichess.org/api/games/user/{username}?max=50&perfType=ultraBullet,bullet,blitz,rapid,classical&clocks=true&evals=false&opening=true` → NDJSON stream of games
- Rate limit: generous, but cache anyway

### Normalized Game Object
```typescript
interface Game {
  id: string;                    // platform + gameId
  platform: 'chess.com' | 'lichess';
  pgn: string;                   // Full PGN
  white: { username: string, rating: number, result: 'win'|'loss'|'draw' };
  black: { username: string, rating: number, result: 'win'|'loss'|'draw' };
  timeControl: string;           // e.g., "10+0", "3+2"
  timeClass: 'bullet'|'blitz'|'rapid'|'classical';
  date: string;                  // ISO 8601
  url: string;                   // Direct game URL
}
```

---

## Stockfish Worker Protocol

**Main → Worker:**
```js
{ type: 'init' }                           // Initialize engine
{ type: 'analyze', fen: string, depth: number, multipv: number }
{ type: 'stop' }                           // Stop current analysis
```

**Worker → Main:**
```js
{ type: 'ready' }
{ type: 'analysis', fen: string, depth: number, multipv: number, 
  lines: [{ score: { type: 'cp'|'mate', value: number }, pv: string[] }] }
{ type: 'error', message: string }
```

---

## UI/UX Specification

### Layout (Desktop ≥ 1024px)
```
┌─────────────────────────────────────────────────────────────┐
│  Header: Logo "FCA" | Platform Tabs | Username Input | Go   │
├──────────────┬──────────────────────────────────────────────┤
│              │                                              │
│  Game List   │            Analysis Panel                     │
│  (320px)     │  ┌────────────────────────────────────────┐  │
│              │  │         Chess Board (500-600px)        │  │
│  - Filter    │  └────────────────────────────────────────┘  │
│  - Search    │  ┌────────────────────────────────────────┐  │
│  - Sort      │  │  Evaluation Bar (full width)           │  │
│              │  └────────────────────────────────────────┘  │
│              │  ┌────────────────────────────────────────┐  │
│              │  │  Best Moves (3 lines) | Controls       │  │
│              │  └────────────────────────────────────────┘  │
│              │  ┌────────────────────────────────────────┐  │
│              │  │  Move List (clickable, with evals)     │  │
│              │  └────────────────────────────────────────┘  │
└──────────────┴──────────────────────────────────────────────┘
```

### Layout (Mobile < 768px)
- Stacked: Header → Game List (collapsible) → Board → Analysis → Move List
- Game List in slide-over drawer
- Touch-friendly controls

### Color Tokens (CSS Custom Properties)
```css
:root {
  /* Light Theme (Default) */
  --bg-primary: #f5f0e8;           /* Warm off-white */
  --bg-secondary: #ebe5db;         /* Slightly darker */
  --bg-board-light: #f0d9b5;       /* Light squares */
  --bg-board-dark: #b58863;        /* Dark squares */
  --text-primary: #2d2d2d;
  --text-secondary: #5a5a5a;
  --accent: #c0392b;               /* Chess red */
  --accent-hover: #a93226;
  --eval-white: #2ecc71;           /* Green advantage */
  --eval-black: #e74c3c;           /* Red advantage */
  --border: #d4c9bc;
  --shadow: rgba(45,45,45,0.1);
  
  /* Piece Sets */
  --piece-set: 'merida';           /* or 'alpha', 'chessnut' */
}

[data-theme="dark"] {
  --bg-primary: #1a1a2e;
  --bg-secondary: #16213e;
  --bg-board-light: #769656;
  --bg-board-dark: #4a6b3a;
  --text-primary: #eaeaea;
  --text-secondary: #aaa;
  --accent: #e74c3c;
  --eval-white: #27ae60;
  --eval-black: #c0392b;
  --border: #2a2a4a;
  --shadow: rgba(0,0,0,0.4);
}
```

### Typography
- **UI Font**: `Inter` (system fallback: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto`)
- **Move List**: `JetBrains Mono` or `Fira Code` (monospace for alignment)
- **Chess Symbols**: Custom font with Unicode chess pieces (♔♕♖♗♘♙♚♛♜♝♞♟)

### Piece Sets
- **Merida** (default): Classic Staunton, clean, professional
- **Alpha**: Modern, slightly stylized
- Loaded as SVG sprites for crisp scaling

---

## Error Handling & Edge Cases

| Scenario | Handling |
|----------|----------|
| Username not found | Show friendly error, suggest checking spelling |
| Private profile (chess.com) | Show "Profile is private" with link to public profile |
| No rated games | "No rated games found for this time period" |
| API rate limited | Cache in IndexedDB (24hr), show cached data with timestamp |
| Stockfish WASM fails to load | Fallback message: "Analysis unavailable — try refreshing" |
| Mobile memory pressure | Reduce default depth to 14, warn user |
| Invalid PGN | Skip game, show in list but disabled |

---

## Performance Budget

| Metric | Target |
|--------|--------|
| Initial load (HTML+CSS+JS) | < 100KB gzipped |
| Stockfish WASM | ~120KB gzipped (lazy loaded) |
| Time to Interactive | < 2s on 3G |
| Analysis start latency | < 200ms (worker warm) |
| Memory usage | < 100MB peak |

---

## What's Left to Builder

- Exact piece set SVG sourcing (Merida from lichess-assets or chessboardjs)
- Stockfish WASM build version pinning (16.1 or 17)
- IndexedDB cache schema and eviction policy
- Exact mistake classification thresholds (cp loss: inaccuracy 50, mistake 100, blunder 300)
- Keyboard shortcuts for board navigation (← →, space for best move)

---

## Review Focus (Uncovered Failure Modes)

1. **chess.com API returns 404 for archives** → Game list empty, no crash
2. **Lichess NDJSON stream truncates mid-game** → Partial game handled gracefully
3. **Stockfish worker crashes on invalid FEN** → Worker restarts, analysis resumes
4. **User switches theme mid-analysis** → Eval bar colors update without re-analysis
5. **Rapid username searches** → Debounced (300ms), previous requests cancelled