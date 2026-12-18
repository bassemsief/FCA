/**
 * Stockfish Worker Client (Main Thread)
 * Communicates with stockfish-worker.js via MessageChannel
 */

export class StockfishWorker {
    constructor() {
        this.worker = null;
        this.port = null;
        this.ready = false;
        this.pendingRequests = new Map();
        this.requestId = 0;
        this.onAnalysisCallback = null;
        this.onErrorCallback = null;
        this.onReadyCallback = null;
    }

    async init() {
        if (this.worker) return;

        return new Promise((resolve, reject) => {
            try {
                this.worker = new Worker('./engine/stockfish-worker.js', { type: 'module' });

                // Create MessageChannel for request/response
                const channel = new MessageChannel();
                this.port = channel.port1;

                this.worker.onmessage = (event) => this.handleMessage(event);
                this.worker.onerror = (error) => this.handleError(error);

                // Send init with port for responses
                this.worker.postMessage({ type: 'init' }, [channel.port2]);

                // Wait for ready
                this.onReadyCallback = () => {
                    this.ready = true;
                    resolve();
                };

                // Timeout after 10 seconds
                setTimeout(() => {
                    if (!this.ready) {
                        reject(new Error('Stockfish worker initialization timeout'));
                    }
                }, 10000);
            } catch (error) {
                reject(error);
            }
        });
    }

    handleMessage(event) {
        const { type, ...data } = event.data;

        switch (type) {
            case 'ready':
                if (this.onReadyCallback) {
                    this.onReadyCallback();
                    this.onReadyCallback = null;
                }
                break;

            case 'analysis':
                if (this.onAnalysisCallback) {
                    this.onAnalysisCallback(data);
                }
                break;

            case 'error':
                console.error('Stockfish worker error:', data.message);
                if (this.onErrorCallback) {
                    this.onErrorCallback(data.message);
                }
                // Reject pending request if any
                for (const [, { reject }] of this.pendingRequests) {
                    reject(new Error(data.message));
                }
                this.pendingRequests.clear();
                // Attempt to restart
                this.restart();
                break;

            case 'result':
                // For port-based responses (not used currently)
                break;
        }
    }

    handleError(error) {
        console.error('Worker error:', error);
        if (this.onErrorCallback) {
            this.onErrorCallback(error.message);
        }
    }

    async restart() {
        console.log('Restarting Stockfish worker...');
        this.terminate();
        await this.init();
    }

    onAnalysis(callback) {
        this.onAnalysisCallback = callback;
    }

    onError(callback) {
        this.onErrorCallback = callback;
    }

    async analyze(fen, depth = 18, multipv = 3) {
        if (!this.ready) {
            await this.init();
        }

        return new Promise((resolve, reject) => {
            const id = ++this.requestId;
            this.pendingRequests.set(id, { resolve, reject });

            this.worker.postMessage({
                type: 'analyze',
                fen,
                depth,
                multipv
            });

            // Set timeout for analysis
            setTimeout(() => {
                if (this.pendingRequests.has(id)) {
                    this.pendingRequests.delete(id);
                    reject(new Error('Analysis timeout'));
                }
            }, 30000); // 30 second timeout

            // Store the resolve to be called by onAnalysis
            const originalCallback = this.onAnalysisCallback;
            this.onAnalysisCallback = (data) => {
                if (data.fen === fen) {
                    this.pendingRequests.delete(id);
                    this.onAnalysisCallback = originalCallback;
                    resolve(data);
                } else if (originalCallback) {
                    originalCallback(data);
                }
            };
        });
    }

    stop() {
        if (this.worker) {
            this.worker.postMessage({ type: 'stop' });
        }
        // Reject all pending
        for (const [, { reject }] of this.pendingRequests) {
            reject(new Error('Analysis stopped'));
        }
        this.pendingRequests.clear();
    }

    terminate() {
        this.stop();
        if (this.worker) {
            this.worker.postMessage({ type: 'terminate' });
            this.worker.terminate();
            this.worker = null;
            this.port = null;
            this.ready = false;
        }
    }
}

// Singleton instance
export const stockfish = new StockfishWorker();