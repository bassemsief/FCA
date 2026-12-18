/**
 * Game List Component
 * Displays fetched games with filtering, sorting, selection
 */

export class GameList {
    constructor() {
        this.container = null;
        this.games = [];
        this.filteredGames = [];
        this.onGameSelectCallback = null;
        this.currentFilter = '';
        this.currentSort = 'date-desc';
        this.selectedGameId = null;
    }

    init(containerEl, onGameSelect) {
        this.container = containerEl;
        this.onGameSelectCallback = onGameSelect;

        this.listEl = document.getElementById('game-list');
        this.emptyState = document.getElementById('empty-state');
        this.loadingState = document.getElementById('loading-state');
        this.searchInput = document.getElementById('game-search');
        this.sortSelect = document.getElementById('game-sort');

        this.searchInput.addEventListener('input', (e) => this.setFilter(e.target.value));
        this.sortSelect.addEventListener('change', (e) => this.setSort(e.target.value));

        // Keyboard navigation
        this.listEl.addEventListener('keydown', (e) => this.handleKeydown(e));
    }

    setGames(games) {
        this.games = games;
        this.applyFilterAndSort();
        this.render();
        this.showEmptyState(games.length === 0);
    }

    setFilter(query) {
        this.currentFilter = query.toLowerCase().trim();
        this.applyFilterAndSort();
        this.render();
    }

    setSort(sortBy) {
        this.currentSort = sortBy;
        this.applyFilterAndSort();
        this.render();
    }

    applyFilterAndSort() {
        let filtered = [...this.games];

        // Filter
        if (this.currentFilter) {
            filtered = filtered.filter(game => {
                const opponent = game.opponent.toLowerCase();
                const timeControl = game.timeControl.toLowerCase();
                const timeClass = game.timeClass.toLowerCase();
                return opponent.includes(this.currentFilter) ||
                       timeControl.includes(this.currentFilter) ||
                       timeClass.includes(this.currentFilter);
            });
        }

        // Sort
        filtered.sort((a, b) => {
            switch (this.currentSort) {
                case 'date-desc':
                    return new Date(b.date) - new Date(a.date);
                case 'date-asc':
                    return new Date(a.date) - new Date(b.date);
                case 'rating-desc':
                    return (b.myRating || 0) - (a.myRating || 0);
                case 'time-class':
                    const order = { bullet: 0, blitz: 1, rapid: 2, classical: 3, unknown: 4 };
                    return (order[a.timeClass] || 4) - (order[b.timeClass] || 4);
                default:
                    return 0;
            }
        });

        this.filteredGames = filtered;
    }

    render() {
        if (this.filteredGames.length === 0) {
            this.listEl.innerHTML = '';
            return;
        }

        this.listEl.innerHTML = this.filteredGames.map(game => this.renderGameItem(game)).join('');

        // Add click listeners
        this.listEl.querySelectorAll('.game-item').forEach(item => {
            item.addEventListener('click', () => {
                const gameId = item.dataset.gameId;
                const game = this.filteredGames.find(g => g.id === gameId);
                if (game) this.selectGame(game);
            });

            // Keyboard support
            item.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    item.click();
                }
            });
        });
    }

    renderGameItem(game) {
        const isSelected = game.id === this.selectedGameId;
        const resultClass = game.white.username.toLowerCase() === game.opponent.toLowerCase() ?
            (game.white.result === 'win' ? 'win' : game.white.result === 'loss' ? 'loss' : 'draw') :
            (game.black.result === 'win' ? 'win' : game.black.result === 'loss' ? 'loss' : 'draw');

        const myColor = game.white.username.toLowerCase() === game.opponent.toLowerCase() ? 'white' : 'black';
        const myResult = myColor === 'white' ? game.white.result : game.black.result;
        const myRating = myColor === 'white' ? game.white.rating : game.black.rating;
        const oppRating = myColor === 'white' ? game.black.rating : game.white.rating;

        const date = new Date(game.date).toLocaleDateString(undefined, {
            month: 'short', day: 'numeric', year: 'numeric'
        });

        const timeClassLabel = game.timeClass.charAt(0).toUpperCase() + game.timeClass.slice(1);

        return `
            <li class="game-item ${isSelected ? 'selected' : ''}" data-game-id="${game.id}" role="option" tabindex="0" aria-selected="${isSelected}">
                <span class="platform-badge ${game.platform === 'chess.com' ? 'chesscom' : 'lichess'}">
                    ${game.platform === 'chess.com' ? 'CC' : 'LC'}
                </span>
                <div class="result">
                    <span class="result-dot ${myResult}"></span>
                    <span>${myResult === 'win' ? 'Win' : myResult === 'loss' ? 'Loss' : 'Draw'}</span>
                </div>
                <div class="opponent">${this.escapeHtml(game.opponent)} <span class="rating">(${oppRating})</span></div>
                <div class="meta">
                    <span class="time-control">${this.escapeHtml(game.timeControl)}</span>
                    <span class="time-class">${timeClassLabel}</span>
                    <span class="date">${date}</span>
                </div>
            </li>
        `;
    }

    selectGame(game) {
        this.selectedGameId = game.id;
        this.render(); // Re-render to update selection

        if (this.onGameSelectCallback) {
            this.onGameSelectCallback(game);
        }
    }

    showEmptyState(show) {
        this.emptyState.classList.toggle('hidden', !show);
        this.loadingState.classList.add('hidden');
    }

    showLoading(show) {
        this.loadingState.classList.toggle('hidden', !show);
        this.emptyState.classList.add('hidden');
    }

    showError(message) {
        this.loadingState.classList.add('hidden');
        this.emptyState.classList.remove('hidden');
        this.emptyState.innerHTML = `
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            <p>${this.escapeHtml(message)}</p>
            <button class="btn btn-secondary" onclick="this.closest('.sidebar').querySelector('#username-input').focus()">Try Again</button>
        `;
    }

    handleKeydown(e) {
        const items = this.listEl.querySelectorAll('.game-item');
        if (!items.length) return;

        const currentIndex = Array.from(items).findIndex(item => item.classList.contains('selected'));

        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                const nextIndex = Math.min(currentIndex + 1, items.length - 1);
                items[nextIndex].focus();
                items[nextIndex].click();
                break;
            case 'ArrowUp':
                e.preventDefault();
                const prevIndex = Math.max(currentIndex - 1, 0);
                items[prevIndex].focus();
                items[prevIndex].click();
                break;
            case 'Home':
                e.preventDefault();
                items[0].focus();
                items[0].click();
                break;
            case 'End':
                e.preventDefault();
                items[items.length - 1].focus();
                items[items.length - 1].click();
                break;
        }
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    destroy() {
        // Cleanup if needed
    }
}