/**
 * FCA - Main Application
 * Orchestrates all components
 */

import { ChessComAPI } from './api/chesscom.js';
import { LichessAPI } from './api/lichess.js';
import { ChessboardManager } from './board/chessboard-manager.js';
import { AnalysisPanel } from './ui/analysis-panel.js';
import { GameList } from './ui/game-list.js';
import { Controls } from './ui/controls.js';
import { stockfish } from './engine/stockfish.js';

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
        this.fetchBtn = null;
        this.platformTabs = null;
        this.toastContainer = null;
    }

    async init() {
        this.cacheDOM();
        this.bindEvents();
        await this.initComponents();
        this.applySavedState();
    }

    cacheDOM() {
        this.usernameInput = document.getElementById('username-input');
        this.fetchBtn = document.getElementById('fetch-btn');
        this.platformTabs = document.querySelectorAll('.platform-tabs .tab');
        this.toastContainer = document.getElementById('toast-container');
    }

    bindEvents() {
        // Platform tabs
        this.platformTabs.forEach(tab => {
            tab.addEventListener('click', () => this.setPlatform(tab.dataset.platform));
        });

        // Username input with debounce
        this.usernameInput.addEventListener('input', (e) => {
            this.username = e.target.value.trim();
            this.debouncedFetch();
        });

        this.usernameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.fetchGames();
            }
        });

        // Fetch button
        this.fetchBtn.addEventListener('click', () => this.fetchGames());

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this.handleGlobalKeydown(e));

        // Theme toggle shortcut (Ctrl+Shift+T)
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.shiftKey && e.key === 'T') {
                e.preventDefault();
                this.controls.cycleTheme();
            }
        });
    }

    async initComponents() {
        // Initialize board manager
        this.boardManager = new ChessboardManager();
        await this.boardManager.init(document.getElementById('chessboard'), {
            pieceSet: 'merida'
        });

        // Initialize analysis panel
        this.analysisPanel = new AnalysisPanel();
        this.analysisPanel.init(document.getElementById('analysis-panel'), this.boardManager);

        // Initialize game list
        this.gameList = new GameList();
        this.gameList.init(document.getElementById('game-list-sidebar'), (game) => this.selectGame(game));

        // Initialize controls
        this.controls = new Controls();
        this.controls.init(document.getElementById('controls'));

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

        // Mobile sidebar toggle (if needed)
        this.setupMobileSidebar();
    }

    setupMobileSidebar() {
        // Add hamburger menu for mobile
        if (window.innerWidth < 1024) {
            const header = document.querySelector('.header');
            const toggleBtn = document.createElement('button');
            toggleBtn.className = 'btn btn-icon mobile-menu-toggle';
            toggleBtn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>';
            toggleBtn.setAttribute('aria-label', 'Toggle game list');
            header.insertBefore(toggleBtn, header.firstChild);

            const sidebar = document.getElementById('game-list-sidebar');
            const overlay = document.createElement('div');
            overlay.className = 'sidebar-overlay';
            document.body.appendChild(overlay);

            toggleBtn.addEventListener('click', () => {
                sidebar.classList.toggle('open');
                overlay.classList.toggle('visible');
            });

            overlay.addEventListener('click', () => {
                sidebar.classList.remove('open');
                overlay.classList.remove('visible');
            });
        }
    }

    applySavedState() {
        // Restore last username from localStorage
        const lastUsername = localStorage.getItem('fca-last-username');
        const lastPlatform = localStorage.getItem('fca-last-platform');
        if (lastUsername) {
            this.usernameInput.value = lastUsername;
            this.username = lastUsername;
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

        this.fetchBtn.disabled = true;
        this.fetchBtn.textContent = 'Loading...';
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
                this.fetchBtn.disabled = false;
                this.fetchBtn.textContent = 'Analyze';
                this.gameList.showLoading(false);
            }
        }
    }

    async selectGame(game) {
        this.currentGame = game;

        try {
            // Load PGN into board
            this.boardManager.loadPgn(game.pgn);

            // Update page title
            document.title = `${game.white.username} vs ${game.black.username} - FCA`;

            // Show analysis panel (hide empty state)
            document.getElementById('analysis-panel').classList.add('has-game');

            // Start analysis of current position
            this.analysisPanel.analyzePosition(this.boardManager.getFen());

            // Close mobile sidebar
            const sidebar = document.getElementById('game-list-sidebar');
            sidebar.classList.remove('open');
            const overlay = document.querySelector('.sidebar-overlay');
            if (overlay) overlay.classList.remove('visible');
        } catch (error) {
            console.error('Game load error:', error);
            this.showToast('Failed to load game', 'error');
        }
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
                this.showBestMove();
                break;
        }
    }

    showBestMove() {
        // Trigger analysis if not already analyzing
        const fen = this.boardManager.getFen();
        this.analysisPanel.analyzePosition(fen);
    }

    showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        this.toastContainer.appendChild(toast);

        setTimeout(() => {
            toast.style.animation = 'slideIn 0.3s ease reverse';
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