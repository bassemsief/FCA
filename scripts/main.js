/**
 * FCA - Main Application
 * Clean, chess.com-style analysis board
 */

import { ChessComAPI } from './api/chesscom.js';
import { LichessAPI } from './api/lichess.js';
import { ChessboardManager } from './board/chessboard-manager.js';
import { AnalysisPanel } from './ui/analysis-panel.js';
import { GameList } from './ui/game-list.js';
import { Controls } from './ui/controls.js';
import { stockfish } from './engine/stockfish.js';

// Load chessboard.js globally
const chessboardScript = document.createElement('script');
chessboardScript.src = 'scripts/vendor/chessboard.js';
document.head.appendChild(chessboardScript);

class App {
    constructor() {
        this.platform = 'chesscom';
        this.username = '';
        this.currentGame = null;
        this.debounceTimer = null;
        this.abortController = null;

        // Components
        this.boardManager = null;
        this.analysisPanel = null;
        this.gameList = null;
        this.controls = null;

        // DOM elements
        this.usernameInput = null;
        this.clearInputBtn = null;
        this.platformTabs = null;
        this.toastContainer = null;
        this.sidebar = null;
        this.gameHeader = null;
    }

    async init() {
        this.cacheDOM();
        this.bindEvents();
        await this.initComponents();
        this.applySavedState();
    }

    cacheDOM() {
        this.usernameInput = document.getElementById('username-input');
        this.clearInputBtn = document.getElementById('clear-input');
        this.platformTabs = document.querySelectorAll('.platform-tabs .tab');
        this.toastContainer = document.getElementById('toast-container');
        this.sidebar = document.getElementById('sidebar');
        this.gameHeader = document.getElementById('game-header');
    }

    bindEvents() {
        // Platform tabs
        this.platformTabs.forEach(tab => {
            tab.addEventListener('click', () => this.setPlatform(tab.dataset.platform));
        });

        // Username input with debounce
        this.usernameInput.addEventListener('input', (e) => {
            this.username = e.target.value.trim();
            this.clearInputBtn.hidden = !this.username;
            this.debouncedFetch();
        });

        this.clearInputBtn.addEventListener('click', () => {
            this.usernameInput.value = '';
            this.username = '';
            this.clearInputBtn.hidden = true;
            this.usernameInput.focus();
        });

        this.usernameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.fetchGames();
            }
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this.handleGlobalKeydown(e));

        // Theme toggle shortcut (Ctrl+Shift+T)
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.shiftKey && e.key === 'T') {
                e.preventDefault();
                this.controls.cycleTheme();
            }
        });

        // Mobile sidebar toggle
        this.setupMobileSidebar();

        // Board controls
        document.getElementById('flip-board')?.addEventListener('click', () => this.boardManager.flip());
        document.getElementById('download-pgn')?.addEventListener('click', () => this.downloadPGN());
    }

    setupMobileSidebar() {
        if (window.innerWidth < 900) {
            const header = document.querySelector('.topbar');
            const toggleBtn = document.createElement('button');
            toggleBtn.className = 'icon-btn mobile-menu-btn';
            toggleBtn.setAttribute('aria-label', 'Toggle game list');
            toggleBtn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>';
            header.insertBefore(toggleBtn, header.firstChild);

            const overlay = document.createElement('div');
            overlay.className = 'sidebar-overlay';
            document.body.appendChild(overlay);

            toggleBtn.addEventListener('click', () => {
                this.sidebar.classList.toggle('open');
                overlay.classList.toggle('visible');
            });

            overlay.addEventListener('click', () => {
                this.sidebar.classList.remove('open');
                overlay.classList.remove('visible');
            });

            // Close sidebar when game selected on mobile
            const originalSelectGame = this.selectGame.bind(this);
            this.selectGame = (game) => {
                originalSelectGame(game);
                if (window.innerWidth < 900) {
                    this.sidebar.classList.remove('open');
                    overlay.classList.remove('visible');
                }
            };
        }
    }

    async initComponents() {
        // Initialize board manager
        this.boardManager = new ChessboardManager();
        await this.boardManager.init(document.getElementById('chessboard'), {
            pieceSet: 'merida'
        });

        // Initialize analysis panel
        this.analysisPanel = new AnalysisPanel();
        this.analysisPanel.init(this.boardManager);

        // Initialize game list
        this.gameList = new GameList();
        this.gameList.init(document.getElementById('sidebar'), (game) => this.selectGame(game));

        // Initialize controls
        this.controls = new Controls();
        this.controls.init();

        // Wire controls to components
        this.controls.onDepthChange((depth) => this.analysisPanel.setDepth(depth));
        this.controls.onMultiPVChange((multipv) => this.analysisPanel.setMultiPV(multipv));
        this.controls.onPieceSetChange((pieceSet) => this.boardManager.setPieceSet(pieceSet));
        this.controls.onThemeChange(() => this.analysisPanel.updateTheme());

        // Move navigation buttons
        document.getElementById('go-start').addEventListener('click', () => this.boardManager.goToStart());
        document.getElementById('go-prev').addEventListener('click', () => this.boardManager.prevMove());
        document.getElementById('go-next').addEventListener('click', () => this.boardManager.nextMove());
        document.getElementById('go-end').addEventListener('click', () => this.boardManager.goToEnd());

        // Keyboard navigation on board
        document.addEventListener('keydown', (e) => this.boardManager.handleKeyDown(e));
    }

    applySavedState() {
        // Restore last username from localStorage
        const lastUsername = localStorage.getItem('fca-last-username');
        const lastPlatform = localStorage.getItem('fca-last-platform');
        if (lastUsername) {
            this.usernameInput.value = lastUsername;
            this.username = lastUsername;
            this.clearInputBtn.hidden = !this.username;
        }
        if (lastPlatform) {
            this.setPlatform(lastPlatform);
        }
    }

    setPlatform(platform) {
        this.platform = platform;
        this.platformTabs.forEach(tab => {
            tab.classList.toggle('active', tab.dataset.platform === platform);
            tab.setAttribute('aria-selected', tab.dataset.platform === platform);
        });
        localStorage.setItem('fca-last-platform', platform);

        // Re-fetch if username exists
        if (this.username) {
            this.fetchGames();
        }
    }

    debouncedFetch() {
        clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(() => {
            if (this.username.length >= 2) {
                this.fetchGames();
            }
        }, 300);
    }

    async fetchGames() {
        if (!this.username || this.username.length < 2) {
            this.showToast('Please enter a username', 'error');
            return;
        }

        // Cancel previous fetch
        if (this.abortController) {
            this.abortController.abort();
        }
        this.abortController = new AbortController();

        this.gameList.showLoading(true);

        try {
            let games;
            if (this.platform === 'chesscom') {
                games = await ChessComAPI.fetchGames(this.username, 50);
            } else {
                games = await LichessAPI.fetchGames(this.username, 50);
            }

            if (this.abortController.signal.aborted) return;

            if (games.length === 0) {
                this.gameList.showError(`No rated games found for "${this.username}" on ${this.platform === 'chesscom' ? 'chess.com' : 'Lichess'}.`);
            } else {
                this.gameList.setGames(games);
                this.showToast(`Loaded ${games.length} games`, 'success');
            }

            // Save username
            localStorage.setItem('fca-last-username', this.username);
        } catch (error) {
            if (this.abortController.signal.aborted) return;
            console.error('Fetch error:', error);
            this.gameList.showError(`Failed to fetch games: ${error.message}`);
            this.showToast('Failed to fetch games', 'error');
        } finally {
            if (!this.abortController.signal.aborted) {
                this.gameList.showLoading(false);
            }
        }
    }

    async selectGame(game) {
        this.currentGame = game;

        try {
            // Load PGN into board
            this.boardManager.loadPgn(game.pgn);

            // Update game header
            this.updateGameHeader(game);

            // Show analysis panel (hide empty state)
            this.gameHeader.hidden = false;

            // Start analysis of current position
            this.analysisPanel.analyzePosition(this.boardManager.getFen());

            // Build move list
            this.renderMoveList(game);
        } catch (error) {
            console.error('Game load error:', error);
            this.showToast('Failed to load game', 'error');
        }
    }

    updateGameHeader(game) {
        const myColor = game.white.username.toLowerCase() === game.opponent.toLowerCase() ? 'white' : 'black';
        const myResult = myColor === 'white' ? game.white.result : game.black.result;
        const resultClass = myResult === 'win' ? 'win' : myResult === 'loss' ? 'loss' : 'draw';

        document.getElementById('white-name').textContent = game.white.username;
        document.getElementById('white-rating').textContent = game.white.rating;
        document.getElementById('black-name').textContent = game.black.username;
        document.getElementById('black-rating').textContent = game.black.rating;
        document.getElementById('game-time').textContent = game.timeControl;
        document.getElementById('game-date').textContent = new Date(game.date).toLocaleDateString(undefined, {
            month: 'short', day: 'numeric', year: 'numeric'
        });
        document.getElementById('game-platform').textContent = game.platform === 'chess.com' ? 'chess.com' : 'Lichess';
    }

    renderMoveList(game) {
        const moveList = document.getElementById('move-list');
        const history = this.boardManager.getMoveHistory();

        if (!history.length) {
            moveList.innerHTML = '<div style="color:var(--text-muted);padding:16px;text-align:center;">No moves</div>';
            return;
        }

        moveList.innerHTML = history.map((move, i) => {
            const isCurrent = i === this.boardManager.currentMoveIndex;
            const moveClass = move.turn === 'w' ? 'move-white' : 'move-black';
            const evalData = this.analysisPanel.moveEvaluations.get(i);
            const classification = evalData ? `<span class="move-classification ${evalData.classification}">${evalData.classification === 'inaccuracy' ? '?!' : evalData.classification === 'mistake' ? '?' : '??'}</span>` : '';

            return `
                <div class="move-row ${isCurrent ? 'current' : ''}" data-move-index="${i}" role="option" tabindex="0">
                    <span class="move-number">${move.moveNumber}.</span>
                    <span class="move-white">${move.turn === 'w' ? move.san : ''}</span>
                    <span class="move-black">${move.turn === 'b' ? move.san : ''}</span>
                    <span class="move-eval"></span>
                    ${classification}
                </div>
            `;
        }).join('');

        // Add click listeners
        moveList.querySelectorAll('.move-row').forEach(row => {
            row.addEventListener('click', () => {
                const index = parseInt(row.dataset.moveIndex, 10);
                this.boardManager.goToMove(index);
            });
        });
    }

    downloadPGN() {
        if (!this.currentGame) return;
        const blob = new Blob([this.currentGame.pgn], { type: 'application/x-chess-pgn' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${this.currentGame.white.username}_vs_${this.currentGame.black.username}.pgn`;
        a.click();
        URL.revokeObjectURL(url);
    }

    handleGlobalKeydown(e) {
        // Don't interfere with input fields
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

        switch (e.key) {
            case 'ArrowLeft':
                e.preventDefault();
                this.boardManager.prevMove();
                break;
            case 'ArrowRight':
                e.preventDefault();
                this.boardManager.nextMove();
                break;
            case 'Home':
                e.preventDefault();
                this.boardManager.goToStart();
                break;
            case 'End':
                e.preventDefault();
                this.boardManager.goToEnd();
                break;
            case ' ':
                e.preventDefault();
                // Show best move
                this.analysisPanel.analyzePosition(this.boardManager.getFen());
                break;
            case 'f':
            case 'F':
                e.preventDefault();
                this.boardManager.flip();
                break;
        }
    }

    showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        this.toastContainer.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('removing');
            setTimeout(() => toast.remove(), 300);
        }, 4000);
    }

    destroy() {
        clearTimeout(this.debounceTimer);
        if (this.abortController) this.abortController.abort();
        this.boardManager?.destroy();
        this.analysisPanel?.destroy();
        this.gameList?.destroy();
        this.controls?.destroy();
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', async () => {
    const app = new App();
    await app.init();

    // Expose for debugging
    window.FCA = app;
});

// Handle page unload
window.addEventListener('beforeunload', () => {
    if (window.FCA) {
        window.FCA.destroy();
    }
});