/**
 * Stockfish Web Worker Wrapper
 * Loads Stockfish WASM, handles UCI protocol, multipv analysis
 */

// Import Stockfish loader (will be bundled with worker)
// We use a self-contained approach

let Stockfish = null;
let engine = null;
let pendingAnalysis = null;
let analysisQueue = [];
let isReady = false;
let isAnalyzing = false;

// Load Stockfish WASM
async function loadStockfish() {
    // The stockfish.js from unpkg exposes a global Stockfish function
    // We need to load it via importScripts or dynamic import
    try {
        // Use the stockfish.js loader from our assets - use absolute path with base href
        const base = '/FCA/';
        const response = await fetch(`${base}assets/stockfish/stockfish.js`);
        const code = await response.text();
        eval(code); // This defines global Stockfish
        // stockfish.js creates a global Stockfish factory function
        if (typeof Stockfish === 'undefined' && typeof self.Stockfish !== 'undefined') {
            Stockfish = self.Stockfish;
        }
    } catch (e) {
        console.error('Failed to load stockfish.js:', e);
        throw e;
    }
}

function createEngine() {
    if (!Stockfish) throw new Error('Stockfish not loaded');
    engine = Stockfish();
    engine.onmessage = handleEngineMessage;
    return engine;
}

function handleEngineMessage(event) {
    const line = event.data;
    if (typeof line !== 'string') return;

    // console.log('SF:', line);

    if (line === 'uciok') {
        isReady = true;
        postMessage({ type: 'ready' });
        processQueue();
        return;
    }

    if (line.startsWith('readyok')) {
        isAnalyzing = false;
        processQueue();
        return;
    }

    if (line.startsWith('bestmove')) {
        // Analysis complete
        return;
    }

    // Parse info lines for multipv analysis
    if (line.startsWith('info depth')) {
        parseInfoLine(line);
    }
}

let currentAnalysis = {
    fen: '',
    depth: 0,
    multipv: 1,
    lines: new Map() // multipv -> { score, pv }
};

function parseInfoLine(line) {
    // info depth 18 seldepth 27 multipv 1 score cp 34 nodes 12345 nps 123456 tbhits 0 time 123 pv e2e4 e7e5 g1f3 b8c6 f1b5
    const depthMatch = line.match(/depth\s+(\d+)/);
    const multipvMatch = line.match(/multipv\s+(\d+)/);
    const scoreMatch = line.match(/score\s+(cp|mate)\s+(-?\d+)/);
    const pvMatch = line.match(/pv\s+(.+)$/);

    if (!depthMatch || !scoreMatch) return;

    const depth = parseInt(depthMatch[1], 10);
    const multipv = multipvMatch ? parseInt(multipvMatch[1], 10) : 1;
    const scoreType = scoreMatch[1]; // 'cp' or 'mate'
    const scoreValue = parseInt(scoreMatch[2], 10);
    const pv = pvMatch ? pvMatch[1].split(' ') : [];

    currentAnalysis.depth = depth;
    currentAnalysis.lines.set(multipv, {
        score: { type: scoreType, value: scoreValue },
        pv: pv
    });

    // Send partial updates for the best line (multipv 1)
    if (multipv === 1) {
        postMessage({
            type: 'analysis',
            fen: currentAnalysis.fen,
            depth: depth,
            multipv: currentAnalysis.multipv,
            lines: Array.from(currentAnalysis.lines.entries())
                .sort((a, b) => a[0] - b[0])
                .map(([_, line]) => line)
        });
    }
}

function processQueue() {
    if (isAnalyzing || analysisQueue.length === 0 || !isReady) return;

    const next = analysisQueue.shift();
    if (!next) return;

    isAnalyzing = true;
    pendingAnalysis = next;
    currentAnalysis = {
        fen: next.fen,
        depth: next.depth,
        multipv: next.multipv,
        lines: new Map()
    };

    // Set MultiPV
    engine.postMessage(`setoption name MultiPV value ${next.multipv}`);
    // Set position
    engine.postMessage(`position fen ${next.fen}`);
    // Start analysis
    engine.postMessage(`go depth ${next.depth}`);
}

function analyze(fen, depth, multipv) {
    return new Promise((resolve, reject) => {
        analysisQueue.push({ fen, depth, multipv, resolve, reject });
        processQueue();
    });
}

function stop() {
    if (engine && isAnalyzing) {
        engine.postMessage('stop');
        isAnalyzing = false;
    }
    // Clear queue
    analysisQueue.forEach(({ reject }) => reject(new Error('Stopped')));
    analysisQueue = [];
}

// Initialize
async function init() {
    try {
        await loadStockfish();
        createEngine();
        // UCI initialization
        engine.postMessage('uci');
        engine.postMessage('setoption name Threads value 1');
        engine.postMessage('setoption name Hash value 64');
    } catch (error) {
        postMessage({ type: 'error', message: error.message });
    }
}

// Message handler
self.onmessage = async (event) => {
    const { type, fen, depth, multipv } = event.data;

    switch (type) {
        case 'init':
            await init();
            break;
        case 'analyze':
            try {
                const result = await analyze(fen, depth, multipv);
                event.ports[0]?.postMessage?.({ type: 'result', result });
            } catch (error) {
                event.ports[0]?.postMessage?.({ type: 'error', message: error.message });
            }
            break;
        case 'stop':
            stop();
            break;
        case 'terminate':
            if (engine) engine.terminate();
            self.close();
            break;
    }
};

// Handle errors
self.onerror = (error) => {
    postMessage({ type: 'error', message: error.message });
    // Attempt restart
    setTimeout(() => {
        init().catch(console.error);
    }, 1000);
};

// Export for testing (not used in worker)
self.StockfishWorker = { init, analyze, stop };