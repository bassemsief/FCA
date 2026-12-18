/**
 * Lichess Public API Client
 * Fetches games via NDJSON stream, normalizes to common format
 */

import { Cache } from './cache.js';

const BASE_URL = 'https://lichess.org/api';
const DEFAULT_MAX = 50;

function parseNDJSON(text) {
    const lines = text.trim().split('\n');
    const games = [];
    for (const line of lines) {
        if (line.trim()) {
            try {
                games.push(JSON.parse(line));
            } catch (e) {
                console.warn('Failed to parse NDJSON line:', line.slice(0, 100));
            }
        }
    }
    return games;
}

function normalizeResult(result, username, white, black) {
    if (!result) return 'draw';
    const isWhite = white.toLowerCase() === username.toLowerCase();
    if (result === '1-0') return isWhite ? 'win' : 'loss';
    if (result === '0-1') return isWhite ? 'loss' : 'win';
    return 'draw';
}

function classifyTimeControl(clock) {
    if (!clock) return 'unknown';
    const { initial, increment } = clock;
    const totalSeconds = initial + increment * 40;
    if (totalSeconds < 180) return 'bullet';
    if (totalSeconds < 480) return 'blitz';
    if (totalSeconds < 1500) return 'rapid';
    return 'classical';
}

function formatTimeControl(clock) {
    if (!clock) return '';
    const { initial, increment } = clock;
    return `${Math.round(initial / 60)}+${increment}`;
}

function extractMoves(movesString) {
    if (!movesString) return '';
    // Lichess moves are space-separated UCI moves
    // Convert to SAN would require a chess library, keep as-is for PGN reconstruction
    return movesString;
}

function buildPGN(game, username) {
    const isWhite = game.players.white.user?.name?.toLowerCase() === username.toLowerCase();
    const white = game.players.white.user?.name || 'Anonymous';
    const black = game.players.black.user?.name || 'Anonymous';
    const whiteRating = game.players.white.rating || 0;
    const blackRating = game.players.black.rating || 0;
    const result = game.winner === 'white' ? '1-0' : game.winner === 'black' ? '0-1' : '1/2-1/2';
    const date = new Date(game.createdAt).toISOString().split('T')[0].replace(/-/g, '.');
    const timeControl = formatTimeControl(game.clock);
    const eco = game.opening?.eco || '';
    const openingName = game.opening?.name || '';

    let pgn = `[Event "${game.perf?.toUpperCase() || 'Rated'}"]\n`;
    pgn += `[Site "https://lichess.org/${game.id}"]\n`;
    pgn += `[Date "${date}"]\n`;
    pgn += `[Round "-"]\n`;
    pgn += `[White "${white}"]\n`;
    pgn += `[Black "${black}"]\n`;
    pgn += `[Result "${result}"]\n`;
    pgn += `[WhiteElo "${whiteRating}"]\n`;
    pgn += `[BlackElo "${blackRating}"]\n`;
    pgn += `[TimeControl "${timeControl}"]\n`;
    if (eco) pgn += `[ECO "${eco}"]\n`;
    if (openingName) pgn += `[Opening "${openingName}"]\n`;
    pgn += `\n`;

    // Add moves - Lichess provides UCI, we'd need chess.js to convert to SAN
    // For now, include the raw moves as a comment and reconstruct minimally
    if (game.moves) {
        pgn += `{ ${game.moves} } `; // UCI moves as comment
        // A proper PGN would need SAN - we'll handle this in chessboard-manager
    }
    pgn += result;

    return pgn;
}

function normalizeGame(rawGame, username) {
    const isWhite = rawGame.players.white.user?.name?.toLowerCase() === username.toLowerCase();
    const white = rawGame.players.white.user?.name || 'Anonymous';
    const black = rawGame.players.black.user?.name || 'Anonymous';
    const whiteRating = rawGame.players.white.rating || 0;
    const blackRating = rawGame.players.black.rating || 0;
    const opponent = isWhite ? black : white;
    const myRating = isWhite ? whiteRating : blackRating;
    const oppRating = isWhite ? blackRating : whiteRating;

    const result = normalizeResult(
        rawGame.winner,
        username,
        white,
        black
    );

    const timeControl = formatTimeControl(rawGame.clock);
    const timeClass = classifyTimeControl(rawGame.clock);

    return {
        id: `lichess:${rawGame.id}`,
        platform: 'lichess',
        pgn: buildPGN(rawGame, username),
        rawMoves: rawGame.moves, // UCI moves for chess.js
        white: {
            username: white,
            rating: whiteRating,
            result: isWhite ? result : (result === 'win' ? 'loss' : result === 'loss' ? 'win' : 'draw')
        },
        black: {
            username: black,
            rating: blackRating,
            result: isWhite ? (result === 'win' ? 'loss' : result === 'loss' ? 'win' : 'draw') : result
        },
        timeControl,
        timeClass,
        date: new Date(rawGame.createdAt).toISOString(),
        url: `https://lichess.org/${rawGame.id}`,
        myRating,
        oppRating,
        opponent
    };
}

export const LichessAPI = {
    async fetchGames(username, maxGames = DEFAULT_MAX) {
        const cacheKey = `lichess:games:${username.toLowerCase()}:${maxGames}`;
        const cached = await Cache.get(cacheKey);
        if (cached) return cached;

        const perfTypes = 'ultraBullet,bullet,blitz,rapid,classical';
        const url = `${BASE_URL}/games/user/${encodeURIComponent(username)}?max=${maxGames}&perfType=${perfTypes}&clocks=true&evals=false&opening=true`;

        try {
            const response = await fetch(url, {
                headers: { 'Accept': 'application/x-ndjson' }
            });

            if (!response.ok) {
                if (response.status === 404) return [];
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

            const text = await response.text();
            const rawGames = parseNDJSON(text);
            const games = rawGames
                .filter(g => g.variant === 'standard' && g.players.white.user && g.players.black.user)
                .map(g => normalizeGame(g, username))
                .slice(0, maxGames);

            await Cache.set(cacheKey, games);
            return games;
        } catch (error) {
            console.error('Lichess API error:', error);
            throw error;
        }
    }
};