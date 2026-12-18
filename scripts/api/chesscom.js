/**
 * chess.com Public API Client
 * Fetches archives and games, normalizes to common format
 */

import { Cache } from './cache.js';

const BASE_URL = 'https://api.chess.com/pub';
const RATE_LIMIT_MS = 1000; // 1 request per second

let lastRequestTime = 0;
const requestQueue = [];

function rateLimitedFetch(url) {
    return new Promise((resolve, reject) => {
        const execute = async () => {
            const now = Date.now();
            const wait = Math.max(0, RATE_LIMIT_MS - (now - lastRequestTime));
            if (wait > 0) await new Promise(r => setTimeout(r, wait));
            lastRequestTime = Date.now();

            try {
                const response = await fetch(url);
                if (!response.ok) {
                    if (response.status === 404) {
                        resolve(null); // Not found is not an error for us
                        return;
                    }
                    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
                }
                const data = await response.json();
                resolve(data);
            } catch (error) {
                reject(error);
            }
        };
        requestQueue.push(execute);
        processQueue();
    });
}

async function processQueue() {
    if (requestQueue.length === 0) return;
    const execute = requestQueue.shift();
    try {
        await execute();
    } finally {
        if (requestQueue.length > 0) processQueue();
    }
}

function normalizeResult(result, username) {
    if (!result) return 'draw';
    const lower = result.toLowerCase();
    if (lower.includes('win') || lower === '1-0' || lower === '0-1') {
        // Need to check if user was white or black
        return 'win'; // Will be overridden by caller with proper context
    }
    if (lower.includes('loss') || lower === '0-1' || lower === '1-0') {
        return 'loss';
    }
    return 'draw';
}

function parsePGNHeaders(pgn) {
    const headers = {};
    const headerRegex = /\[(\w+)\s+"([^"]*)"\]/g;
    let match;
    while ((match = headerRegex.exec(pgn)) !== null) {
        headers[match[1]] = match[2];
    }
    return headers;
}

function extractGameId(url) {
    const match = url.match(/\/game\/(\d+)/);
    return match ? match[1] : url.split('/').pop();
}

function normalizeGame(rawGame, username) {
    const headers = parsePGNHeaders(rawGame.pgn);
    const white = headers.White || '';
    const black = headers.Black || '';
    const isWhite = white.toLowerCase() === username.toLowerCase();
    const myRating = isWhite ? parseInt(headers.WhiteElo || '0', 10) : parseInt(headers.BlackElo || '0', 10);
    const oppRating = isWhite ? parseInt(headers.BlackElo || '0', 10) : parseInt(headers.WhiteElo || '0', 10);
    const opponent = isWhite ? black : white;

    // Determine result from user's perspective
    let result = 'draw';
    const resultHeader = headers.Result || '';
    const termination = headers.Termination || '';

    if (resultHeader === '1-0') {
        result = isWhite ? 'win' : 'loss';
    } else if (resultHeader === '0-1') {
        result = isWhite ? 'loss' : 'win';
    } else if (termination.toLowerCase().includes('abandoned')) {
        // Handle abandoned games
        result = isWhite ? 'loss' : 'win'; // Simplified
    }

    const timeControl = headers.TimeControl || '';
    const timeClass = classifyTimeControl(timeControl);

    return {
        id: `chesscom:${extractGameId(rawGame.url || '')}`,
        platform: 'chess.com',
        pgn: rawGame.pgn,
        white: {
            username: white,
            rating: parseInt(headers.WhiteElo || '0', 10),
            result: isWhite ? result : (result === 'win' ? 'loss' : result === 'loss' ? 'win' : 'draw')
        },
        black: {
            username: black,
            rating: parseInt(headers.BlackElo || '0', 10),
            result: isWhite ? (result === 'win' ? 'loss' : result === 'loss' ? 'win' : 'draw') : result
        },
        timeControl,
        timeClass,
        date: headers.UTCDate ? `${headers.UTCDate}T${headers.UTCTime || '00:00:00'}Z` : new Date().toISOString(),
        url: rawGame.url || `https://www.chess.com/game/${extractGameId(rawGame.url || '')}`,
        myRating,
        oppRating,
        opponent
    };
}

function classifyTimeControl(tc) {
    if (!tc) return 'unknown';
    const [base, inc] = tc.split('+').map(Number);
    const totalSeconds = base + (inc || 0) * 40; // Estimate 40 moves
    if (totalSeconds < 180) return 'bullet';
    if (totalSeconds < 480) return 'blitz';
    if (totalSeconds < 1500) return 'rapid';
    return 'classical';
}

export const ChessComAPI = {
    async fetchArchives(username) {
        const cacheKey = `chesscom:archives:${username.toLowerCase()}`;
        const cached = await Cache.get(cacheKey);
        if (cached) return cached;

        const url = `${BASE_URL}/player/${encodeURIComponent(username)}/games/archives`;
        const data = await rateLimitedFetch(url);
        if (!data || !data.archives) return [];

        await Cache.set(cacheKey, data.archives);
        return data.archives;
    },

    async fetchArchiveGames(archiveUrl) {
        const cacheKey = `chesscom:archive:${archiveUrl}`;
        const cached = await Cache.get(cacheKey);
        if (cached) return cached;

        const data = await rateLimitedFetch(archiveUrl);
        if (!data || !data.games) return [];

        await Cache.set(cacheKey, data.games);
        return data.games;
    },

    async fetchGames(username, maxGames = 50) {
        const archives = await this.fetchArchives(username);
        if (!archives.length) return [];

        // Fetch from most recent archives first
        const recentArchives = archives.slice(-6); // Last 6 months
        const allGames = [];

        for (const archiveUrl of recentArchives.reverse()) {
            const games = await this.fetchArchiveGames(archiveUrl);
            const normalized = games
                .filter(g => g.rules === 'chess' && g.pgn) // Standard chess only
                .map(g => normalizeGame(g, username));

            allGames.push(...normalized);
            if (allGames.length >= maxGames) break;
        }

        // Sort by date descending (newest first)
        allGames.sort((a, b) => new Date(b.date) - new Date(a.date));
        return allGames.slice(0, maxGames);
    }
};