/**
 * Chessboard Manager
 * Integrates chessboard.js (local) with chess.js (local) for move playback and PGN loading
 */

import { Chess } from '../vendor/chess.js';

// chessboard.js is loaded globally via script tag in index.html
// We access it via window.Chessboard

export class ChessboardManager {
    constructor() {
        this.chess = new Chess();
        this.board = null;
        this.container = null;
        this.moveHistory = []; // Array of { san, fen, moveNumber, turn, uci }
        this.currentMoveIndex = -1;
        this.onPositionChangeCallback = null;
        this.pieceSet = 'merida';
        this.orientation = 'white';
    }

    async init(containerEl, config = {}) {
        this.container = containerEl;
        this.pieceSet = config.pieceSet || 'merida';
        this.orientation = config.orientation || 'white';

        // Wait for chessboard.js to be available
        await this.waitForChessboard();

        // Clear container
        containerEl.innerHTML = '';

        // Create board element
        const boardEl = document.createElement('div');
        boardEl.id = 'chessboard';
        boardEl.className = 'chessboard';
        boardEl.setAttribute('data-piece-set', this.pieceSet);
        containerEl.appendChild(boardEl);

        // Initialize chessboard.js
        this.board = window.Chessboard('chessboard', {
            draggable: false,
            position: 'start',
            pieceTheme: `assets/pieces/${this.pieceSet}/{piece}.svg`,
            orientation: this.orientation,
            showNotation: true,
            onMouseoverSquare: (square, piece) => this.onSquareHover(square, piece),
            onMouseoutSquare: (square, piece) => this.onSquareOut(square, piece),
            onSnapEnd: () => {} // Disable drag
        });

        return this;
    }

    waitForChessboard() {
        return new Promise(resolve => {
            if (window.Chessboard) {
                resolve();
                return;
            }
            const check = setInterval(() => {
                if (window.Chessboard) {
                    clearInterval(check);
                    resolve();
                }
            }, 50);
        });
    }

    loadPgn(pgn) {
        // Reset chess.js
        this.chess.reset();

        // Try to load PGN
        const success = this.chess.load_pgn(pgn);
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

        // Update orientation based on side to move
        const nextMove = this.moveHistory[this.currentMoveIndex + 1];
        if (nextMove) {
            this.board.orientation(nextMove.turn === 'b' ? 'black' : 'white');
        }

        // Highlight last move
        this.clearHighlights();
        if (this.currentMoveIndex > 0) {
            const history = this.chess.history({ verbose: true });
            const lastMove = history[this.currentMoveIndex - 1];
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