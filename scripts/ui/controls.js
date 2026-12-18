/**
 * Controls & Settings
 * Depth, MultiPV, Theme, Piece Set - persisted to localStorage
 */

const STORAGE_KEY = 'fca-settings';
const DEFAULT_SETTINGS = {
    depth: 18,
    multipv: 3,
    theme: 'system', // 'light', 'dark', 'system'
    pieceSet: 'merida',
    autoAnalyze: true,
    showEvalBar: true
};

export class Controls {
    constructor() {
        this.settings = { ...DEFAULT_SETTINGS };
        this.callbacks = {
            depth: [],
            multipv: [],
            theme: [],
            pieceSet: [],
            autoAnalyze: [],
            showEvalBar: []
        };
    }

    init() {
        this.loadSettings();

        // Cache DOM elements
        this.depthSlider = document.getElementById('depth-slider');
        this.depthValue = document.getElementById('depth-value');
        this.multipvSelect = document.getElementById('multipv-select');
        this.pieceSetSelect = document.getElementById('piece-set-select');
        this.themeToggle = document.getElementById('theme-toggle');
        this.autoAnalyzeCheckbox = document.getElementById('auto-analyze');
        this.showEvalCheckbox = document.getElementById('show-eval');

        // Apply saved settings to UI
        this.applySettingsToUI();

        // Event listeners
        this.depthSlider.addEventListener('input', (e) => {
            const value = parseInt(e.target.value, 10);
            this.depthValue.textContent = value;
            this.setSetting('depth', value);
        });

        this.multipvSelect.addEventListener('change', (e) => {
            const value = parseInt(e.target.value, 10);
            this.setSetting('multipv', value);
        });

        this.pieceSetSelect.addEventListener('change', (e) => {
            this.setSetting('pieceSet', e.target.value);
        });

        this.themeToggle.addEventListener('click', () => this.cycleTheme());

        // Listen for system theme changes
        if (window.matchMedia) {
            window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
                if (this.settings.theme === 'system') {
                    this.applyTheme();
                }
            });
        }

        // Apply initial theme
        this.applyTheme();
    }

    loadSettings() {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored) {
                this.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(stored) };
            }
        } catch (e) {
            console.warn('Failed to load settings:', e);
        }
    }

    saveSettings() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
        } catch (e) {
            console.warn('Failed to save settings:', e);
        }
    }

    applySettingsToUI() {
        this.depthSlider.value = this.settings.depth;
        this.depthValue.textContent = this.settings.depth;
        this.multipvSelect.value = this.settings.multipv;
        this.pieceSetSelect.value = this.settings.pieceSet;
    }

    applyTheme() {
        let theme = this.settings.theme;

        if (theme === 'system') {
            theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }

        document.documentElement.setAttribute('data-theme', theme);
    }

    cycleTheme() {
        const themes = ['light', 'dark', 'system'];
        const currentIndex = themes.indexOf(this.settings.theme);
        const nextIndex = (currentIndex + 1) % themes.length;
        this.setSetting('theme', themes[nextIndex]);
    }

    setSetting(key, value) {
        this.settings[key] = value;
        this.saveSettings();

        switch (key) {
            case 'theme':
                this.applyTheme();
                break;
            case 'pieceSet':
                // Piece set change handled by app
                break;
        }

        this.notifyCallbacks(key, value);
    }

    getSetting(key) {
        return this.settings[key];
    }

    getAllSettings() {
        return { ...this.settings };
    }

    onDepthChange(callback) { this.callbacks.depth.push(callback); }
    onMultiPVChange(callback) { this.callbacks.multipv.push(callback); }
    onThemeChange(callback) { this.callbacks.theme.push(callback); }
    onPieceSetChange(callback) { this.callbacks.pieceSet.push(callback); }
    onAutoAnalyzeChange(callback) { this.callbacks.autoAnalyze.push(callback); }
    onShowEvalBarChange(callback) { this.callbacks.showEvalBar.push(callback); }

    notifyCallbacks(key, value) {
        this.callbacks[key]?.forEach(cb => cb(value));
    }

    destroy() {
        this.callbacks = { depth: [], multipv: [], theme: [], pieceSet: [], autoAnalyze: [], showEvalBar: [] };
    }
}