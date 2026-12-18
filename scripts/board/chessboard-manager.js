/**
 * Chessboard Manager
 * Integrates chessboard.js with chess.js for move playback and PGN loading
 */

import { Chess } from 'chess.js';
// chessboard.js will be loaded globally via script tag or we'll import it
// For now, assume it's available as Chessboard

let Chessboard = null;

async function loadChessboard() {
    if (typeof window.Chessboard !== 'undefined') {
        Chessboard = window.Chessboard;
        return;
    }
    // Load from CDN
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/@chrisoakman/chessboardjs@1.0.0/dist/chessboard-1.0.0.min.js';
    script.onload = () => {
        Chessboard = window.Chessboard;
    };
    document.head.appendChild(script);
    await new Promise(resolve => script.onload = resolve);
}

export class ChessboardManager {
    constructor() {
        this.chess = new Chess();
        this.board = null;
        this.container = null;
        this.moveHistory = []; // Array of { san, fen, moveNumber, turn }
        this.currentMoveIndex = -1;
        this.onPositionChangeCallback = null;
        this.pieceSet = 'merida';
        this.orientation = 'white';
    }

    async init(containerEl, config = {}) {
        this.container = containerEl;
        this.pieceSet = config.pieceSet || 'merida';
        this.orientation = config.orientation || 'white';

        await loadChessboard();

        // Clear container
        containerEl.innerHTML = '';

        // Create board element
        const boardEl = document.createElement('div');
        boardEl.id = 'chessboard';
        boardEl.className = 'chessboard';
        boardEl.setAttribute('data-piece-set', this.pieceSet);
        containerEl.appendChild(boardEl);

        // Initialize chessboard.js
        this.board = Chessboard('chessboard', {
            draggable: false,
            position: 'start',
            pieceTheme: `assets/pieces/${this.pieceSet}/{piece}.svg`,
            orientation: this.orientation,
            showNotation: true,
            onMouseoverSquare: (square, piece) => this.onSquareHover(square, piece),
            onMouseoutSquare: (square, piece) => this.onSquareOut(square, piece),
            onSnapEnd: () => {} // Disable drag
        });

        // Add click handler for move navigation
        boardEl.addEventListener('click', (e) => this.onBoardClick(e));

        return this;
    }

    loadPgn(pgn) {
        // Reset chess.js
        this.chess.reset();

        // Try to load PGN
        const success = this.chess.loadPgn(pgn);
        if (!success) {
            throw new Error('Failed to parse PGN');
        }

        // Build move history with FENs
        this.buildMoveHistory();

        // Set to start position
        this.currentMoveIndex = -1;
        this.updateBoard();

        // Notify position change
        if (this.onPositionChangeCallback) {
            this.onPositionChangeCallback(this.getFen());
        }
    }

    buildMoveHistory() {
        this.moveHistory = [];
        const tempChess = new Chess();
        const history = this.chess.history({ verbose: true });

        // Add initial position
        this.moveHistory.push({
            san: '',
            fen: tempChess.fen(),
            moveNumber: 1,
            turn: 'w',
            uci: null
        });

        for (let i = 0; i < history.length; i++) {
            const move = history[i];
            tempChess.move(move);

            this.moveHistory.push({
                san: move.san,
                fen: tempChess.fen(),
                moveNumber: Math.floor(i / 2) + 1,
                turn: tempChess.turn(),
                uci: move.from + move.to + (move.promotion || '')
            });
        }
    }

    updateBoard() {
        if (!this.board) return;

        const position = this.currentMoveIndex >= 0
            ? this.moveHistory[this.currentMoveIndex].fen
            : 'start';

        this.board.position(position, false);
        this.board.orientation(this.moveHistory[this.currentMoveIndex + 1]?.turn === 'b' ? 'black' : 'white');

        // Highlight last move
        this.clearHighlights();
        if (this.currentMoveIndex > 0) {
            const lastMove = this.chess.history({ verbose: true })[this.currentMoveIndex - 1];
            if (lastMove) {
                this.highlightSquare(lastMove.from, 'last-move');
                this.highlightSquare(lastMove.to, 'last-move');
            }
        }
    }

    highlightSquare(square, className) {
        if (!this.board) return;
        const el = document.querySelector(`#chessboard .square-${square}`);
        if (el) el.classList.add('highlight', className);
    }

    clearHighlights() {
        if (!this.board) return;
        document.querySelectorAll('#chessboard .highlight').forEach(el => {
            el.classList.remove('highlight', 'last-move', 'best-move', 'check');
        });
    }

    getFen() {
        return this.moveHistory[this.currentMoveIndex + 1]?.fen || this.chess.fen();
    }

    getMoveHistory() {
        return this.moveHistory.slice(1).map((m, i) => ({
            index: i,
            san: m.san,
            fen: m.fen,
            moveNumber: m.moveNumber,
            turn: m.turn
        }));
    }

    goToMove(index) {
        // index is 0-based for moves (not including initial position)
        const targetIndex = Math.max(-1, Math.min(index, this.moveHistory.length - 2));
        this.currentMoveIndex = targetIndex;
        this.updateBoard();

        if (this.onPositionChangeCallback) {
            this.onPositionChangeCallback(this.getFen());
        }
    }

    nextMove() {
        if (this.currentMoveIndex < this.moveHistory.length - 2) {
            this.goToMove(this.currentMoveIndex + 1);
        }
    }

    prevMove() {
        if (this.currentMoveIndex >= 0) {
            this.goToMove(this.currentMoveIndex - 1);
        }
    }

    goToStart() {
        this.goToMove(-1);
    }

    goToEnd() {
        this.goToMove(this.moveHistory.length - 2);
    }

    onPositionChange(callback) {
        this.onPositionChangeCallback = callback;
    }

    setPieceSet(pieceSet) {
        this.pieceSet = pieceSet;
        if (this.board) {
            this.board.destroy();
            this.init(this.container, { pieceSet });
        }
    }

    setOrientation(orientation) {
        this.orientation = orientation;
        if (this.board) {
            this.board.orientation(orientation);
        }
    }

    flip() {
        this.orientation = this.orientation === 'white' ? 'black' : 'white';
        if (this.board) {
            this.board.flip();
        }
    }

    // Arrow key navigation
    handleKeyDown(e) {
        switch (e.key) {
            case 'ArrowLeft':
                e.preventDefault();
                this.prevMove();
                break;
            case 'ArrowRight':
                e.preventDefault();
                this.nextMove();
                break;
            case 'Home':
                e.preventDefault();
                this.goToStart();
                break;
            case 'End':
                e.preventDefault();
                this.goToEnd();
                break;
            case ' ':
                e.preventDefault();
                // Space = show best move (handled by app)
                break;
        }
    }

    // For future: show best move arrow
    showBestMove(uci) {
        if (!this.board || !uci) return;
        // chessboard.js doesn't have built-in arrows, would need SVG overlay
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        this.highlightSquare(from, 'best-move');
        this.highlightSquare(to, 'best-move');
    }

    clearBestMove() {
        document.querySelectorAll('#chessboard .highlight.best-move').forEach(el => {
            el.classList.remove('best-move');
        });
    }

    destroy() {
        if (this.board) {
            this.board.destroy();
            this.board = null;
        }
    }
}