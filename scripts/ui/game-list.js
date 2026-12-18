/**
 * Game List Component
 * Displays fetched games with filtering, sorting, selection
 */

export class GameList {
    constructor() {
        this.listEl = null;
        this.emptyState = null;
        this.loadingState = null;
        this.errorState = null;
        this.errorMessage = null;
        this.searchInput = null;
        this.games = [];
        this.filteredGames = [];
        this.onGameSelectCallback = null;
        this.currentFilter = '';
        this.selectedGameId = null;
    }

    init(containerEl, onGameSelect) {
        this.listEl = document.getElementById('game-list');
        this.emptyState = document.getElementById('empty-state');
        this.loadingState = document.getElementById('loading-state');
        this.errorState = document.getElementById('error-state');
        this.errorMessage = document.getElementById('error-message');
        this.searchInput = document.getElementById('game-search');

        this.onGameSelectCallback = onGameSelect;

        // Search input
        this.searchInput.addEventListener('input', (e) => this.setFilter(e.target.value));

        // Example user buttons
        containerEl.querySelectorAll('.example-user').forEach(btn => {
            btn.addEventListener('click', () => {
                const username = btn.dataset.user;
                const platform = btn.dataset.platform;
                const input = document.getElementById('username-input');
                const platformTabs = document.querySelectorAll('.platform-tabs .tab');
                input.value = username;
                input.dispatchEvent(new Event('input'));
                platformTabs.forEach(tab => {
                    if (tab.dataset.platform === platform) tab.click();
                });
            });
        });

        // Retry button
        document.getElementById('retry-btn')?.addEventListener('click', () => {
            const input = document.getElementById('username-input');
            if (input.value.trim()) {
                input.dispatchEvent(new Event('input'));
            }
        });

        // Keyboard navigation
        this.listEl.addEventListener('keydown', (e) => this.handleKeydown(e));
    }

    setGames(games) {
        this.games = games;
        this.applyFilter();
        this.render();
        this.showEmptyState(games.length === 0);
    }

    setFilter(query) {
        this.currentFilter = query.toLowerCase().trim();
        this.applyFilter();
        this.render();
    }

    applyFilter() {
        let filtered = [...this.games];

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

        // Sort by date descending (newest first)
        filtered.sort((a, b) => new Date(b.date) - new Date(a.date));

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
        const myColor = game.white.username.toLowerCase() === game.opponent.toLowerCase() ? 'white' : 'black';
        const myResult = myColor === 'white' ? game.white.result : game.black.result;
        const oppRating = myColor === 'white' ? game.black.rating : game.white.rating;

        const date = new Date(game.date).toLocaleDateString(undefined, {
            month: 'short', day: 'numeric', year: 'numeric'
        });

        const timeClassLabel = game.timeClass.charAt(0).toUpperCase() + game.timeClass.slice(1);

        return `
            <li class="game-item ${isSelected ? 'selected' : ''}" data-game-id="${game.id}" role="option" tabindex="0" aria-selected="${isSelected}">
                <span class="game-platform ${game.platform === 'chess.com' ? 'chesscom' : 'lichess'}">
                    ${game.platform === 'chess.com' ? 'CC' : 'LC'}
                </span>
                <div class="game-info">
                    <div class="game-result">
                        <span class="result-dot ${myResult}"></span>
                        <span>${myResult === 'win' ? 'Win' : myResult === 'loss' ? 'Loss' : 'Draw'}</span>
                    </div>
                    <div class="opponent">${this.escapeHtml(game.opponent)} <span class="player-rating">(${oppRating})</span></div>
                    <div class="game-meta">
                        <span class="time-control">${this.escapeHtml(game.timeControl)}</span>
                        <span class="time-class">${timeClassLabel}</span>
                        <span class="date">${date}</span>
                    </div>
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
        this.errorState.classList.add('hidden');
    }

    showLoading(show) {
        this.loadingState.classList.toggle('hidden', !show);
        this.emptyState.classList.add('hidden');
        this.errorState.classList.add('hidden');
    }

    showError(message) {
        this.loadingState.classList.add('hidden');
        this.emptyState.classList.add('hidden');
        this.errorState.classList.remove('hidden');
        this.errorMessage.textContent = message;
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
}