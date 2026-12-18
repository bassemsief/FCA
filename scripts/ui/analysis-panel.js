/**
 * Analysis Panel
 * Evaluation bar, best moves display, move classifications
 */

import { stockfish } from '../engine/stockfish.js';

export class AnalysisPanel {
    constructor() {
        this.stockfish = stockfish;
        this.boardManager = null;
        this.depth = 18;
        this.multipv = 3;
        this.currentFen = null;
        this.analysisCache = new Map(); // fen -> analysis result
        this.debounceTimer = null;
        this.isAnalyzing = false;
        this.lastAnalysis = null;
        this.moveEvaluations = new Map(); // moveIndex -> evaluation
        this.autoAnalyze = true;
        this.showEvalBar = true;
    }

    init(boardManager) {
        this.boardManager = boardManager;

        // Cache DOM elements
        this.evalBarFill = document.getElementById('eval-bar-fill');
        this.evalBarMarker = document.getElementById('eval-bar-marker');
        this.evalValue = document.getElementById('eval-value');
        this.evalBarContainer = document.getElementById('eval-bar-container');
        this.bestLinesContainer = document.getElementById('best-lines');
        this.depthSlider = document.getElementById('depth-slider');
        this.depthValue = document.getElementById('depth-value');
        this.multipvSelect = document.getElementById('multipv-select');
        this.depthBadge = document.getElementById('depth-badge');
        this.moveListContainer = document.getElementById('move-list');

        // Setup controls
        this.depthSlider.addEventListener('input', (e) => {
            this.depth = parseInt(e.target.value, 10);
            this.depthValue.textContent = this.depth;
            this.depthBadge.textContent = `Depth ${this.depth}`;
            this.reanalyzeCurrentPosition();
        });

        this.multipvSelect.addEventListener('change', (e) => {
            this.multipv = parseInt(e.target.value, 10);
            this.reanalyzeCurrentPosition();
        });

        // Listen for board position changes
        this.boardManager.onPositionChange((fen) => this.onPositionChange(fen));

        // Setup Stockfish callbacks
        this.stockfish.onAnalysis((data) => this.onAnalysisResult(data));
        this.stockfish.onError((msg) => this.onEngineError(msg));

        // Initialize Stockfish
        this.stockfish.init().catch(console.error);
    }

    setDepth(depth) {
        this.depth = depth;
        this.depthSlider.value = depth;
        this.depthValue.textContent = depth;
        this.depthBadge.textContent = `Depth ${depth}`;
    }

    setMultiPV(multipv) {
        this.multipv = multipv;
        this.multipvSelect.value = multipv;
    }

    setAutoAnalyze(enabled) {
        this.autoAnalyze = enabled;
    }

    setShowEvalBar(show) {
        this.showEvalBar = show;
        this.evalBarContainer.style.display = show ? 'flex' : 'none';
    }

    updateTheme() {
        // Theme changes are handled via CSS custom properties
        if (this.lastAnalysis) {
            this.renderEvalBar(this.lastAnalysis);
        }
    }

    onPositionChange(fen) {
        this.currentFen = fen;

        // Debounce rapid position changes
        clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(() => {
            if (this.autoAnalyze) {
                this.analyzePosition(fen);
            }
        }, 100);
    }

    async analyzePosition(fen) {
        if (this.isAnalyzing) {
            this.stockfish.stop();
        }

        // Check cache first
        const cacheKey = `${fen}:${this.depth}:${this.multipv}`;
        if (this.analysisCache.has(cacheKey)) {
            this.onAnalysisResult(this.analysisCache.get(cacheKey));
            return;
        }

        this.isAnalyzing = true;

        try {
            await this.stockfish.analyze(fen, this.depth, this.multipv);
        } catch (error) {
            console.error('Analysis error:', error);
            this.isAnalyzing = false;
        }
    }

    reanalyzeCurrentPosition() {
        this.analysisCache.clear(); // Clear cache when params change
        if (this.currentFen) {
            this.analyzePosition(this.currentFen);
        }
    }

    onAnalysisResult(data) {
        this.isAnalyzing = false;
        this.lastAnalysis = data;

        // Cache result
        const cacheKey = `${data.fen}:${this.depth}:${this.multipv}`;
        this.analysisCache.set(cacheKey, data);

        // Render
        this.renderEvalBar(data);
        this.renderBestLines(data);
        this.classifyCurrentMove(data);
    }

    onEngineError(message) {
        this.isAnalyzing = false;
        console.error('Engine error:', message);
    }

    renderEvalBar(data) {
        if (!data.lines || !data.lines.length) return;

        const bestLine = data.lines[0];
        if (!bestLine || !bestLine.score) return;

        const score = this.scoreToCp(bestLine.score);
        const percentage = this.cpToPercentage(score);

        // Update bar fill (white advantage from left)
        this.evalBarFill.style.width = `${percentage}%`;

        // Update marker position
        this.evalBarMarker.style.left = `${percentage}%`;

        // Update value text
        this.evalValue.textContent = this.formatScore(bestLine.score);
        this.evalValue.style.color = score > 20 ? 'var(--eval-white)' :
                                     score < -20 ? 'var(--eval-black)' : 'var(--text)';
    }

    scoreToCp(score) {
        if (score.type === 'cp') return score.value;
        if (score.type === 'mate') {
            // Mate in N: huge advantage
            return score.value > 0 ? 10000 - score.value * 100 : -10000 - score.value * 100;
        }
        return 0;
    }

    cpToPercentage(cp) {
        // Sigmoid-like mapping: 0cp = 50%, +300cp = ~85%, -300cp = ~15%
        const normalized = Math.tanh(cp / 300);
        return Math.round((normalized + 1) * 50);
    }

    formatScore(score) {
        if (score.type === 'cp') {
            const cp = score.value;
            const sign = cp >= 0 ? '+' : '';
            return `${sign}${cp / 100}`.replace(/\.0$/, '');
        }
        if (score.type === 'mate') {
            return score.value > 0 ? `M${score.value}` : `M${score.value}`;
        }
        return '0.00';
    }

    renderBestLines(data) {
        if (!data.lines || !data.lines.length) {
            this.bestLinesContainer.innerHTML = '<div class="no-lines">Analyzing…</div>';
            return;
        }

        this.bestLinesContainer.innerHTML = data.lines.map((line, i) => {
            const moves = line.pv.slice(0, 8).join(' '); // Show first 8 moves
            const score = this.formatScore(line.score);
            const isPrimary = i === 0;
            const scoreClass = line.score.type === 'cp' ?
                (line.score.value > 20 ? 'white' : line.score.value < -20 ? 'black' : 'equal') :
                (line.score.value > 0 ? 'white' : 'black');

            return `
                <div class="best-line ${isPrimary ? 'primary' : ''}" role="listitem">
                    <div class="best-line-header">
                        <span class="line-number">${i + 1}.</span>
                        <span class="line-eval ${scoreClass}">${score}</span>
                        <span class="line-depth">d${data.depth}</span>
                    </div>
                    <div class="line-moves">${moves || '—'}</div>
                </div>
            `;
        }).join('');
    }

    classifyCurrentMove(data) {
        if (!this.boardManager) return;

        const history = this.boardManager.getMoveHistory();
        const currentIndex = this.boardManager.currentMoveIndex;

        if (currentIndex < 0 || currentIndex >= history.length) return;

        // We'll do move classification when we have before/after evaluations
        // For now, just update the move list highlighting
        this.updateMoveListHighlight(currentIndex);
    }

    updateMoveListHighlight(currentIndex) {
        const moveRows = this.moveListContainer?.querySelectorAll('.move-row');
        if (!moveRows) return;

        moveRows.forEach((row, i) => {
            row.classList.toggle('current', i === currentIndex);
        });
    }

    // Called when a move is classified (after analysis of before/after)
    classifyMove(moveIndex, evalBefore, evalAfter) {
        const cpLoss = evalBefore - evalAfter; // From white's perspective
        const absLoss = Math.abs(cpLoss);

        let classification = null;
        if (absLoss >= 300) classification = 'blunder';
        else if (absLoss >= 100) classification = 'mistake';
        else if (absLoss >= 50) classification = 'inaccuracy';

        if (classification) {
            this.moveEvaluations.set(moveIndex, { classification, cpLoss });
            this.renderMoveClassification(moveIndex, classification);
        }
    }

    renderMoveClassification(moveIndex, classification) {
        const moveRows = this.moveListContainer?.querySelectorAll('.move-row');
        if (!moveRows || !moveRows[moveIndex]) return;

        const row = moveRows[moveIndex];
        let classEl = row.querySelector('.move-classification');
        if (!classEl) {
            classEl = document.createElement('span');
            classEl.className = 'move-classification';
            row.appendChild(classEl);
        }

        const symbols = {
            inaccuracy: '?!',
            mistake: '?',
            blunder: '??'
        };

        classEl.textContent = symbols[classification] || '';
        classEl.className = `move-classification ${classification}`;
    }

    destroy() {
        this.stockfish.stop();
        clearTimeout(this.debounceTimer);
    }
}