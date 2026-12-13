/* GRANDMASTER local-first state store. All data lives on-device (localStorage).
   Cloud sync is intentionally not wired yet. window.Store. */
(function (root) {
'use strict';
const KEY = 'grandmaster.v1';
const G = root.Glicko;
const TCS = ['bullet', 'blitz', 'rapid', 'classical'];
const todayStr = () => new Date().toISOString().slice(0, 10);

const DEFAULT = {
  profile: { username: 'Player', created: null, avatarColor: '#8b5cf6', title: '' },
  onboarded: false,
  ratings: { bullet: g(), blitz: g(), rapid: g(), classical: g() },
  puzzle: { ...g(1200), solved: 0, streak: 0, best: 0, attempts: 0, history: [], dayDate: '', daySolved: false },
  stats: { games: 0, w: 0, l: 0, d: 0 },
  games: [],            // recent games, newest first
  ratingHistory: {},    // tc -> [{d, r}]
  openings: { fav: [], acc: {}, studied: [] },  // acc: id -> {correct,total}
  achievements: [],
  goals: { date: '', play: false, puzzles: 0, study: false },
  settings: { theme: 'dark', board: 'charcoal', pieces: 'classic', coords: true, sound: true, anim: true, lang: 'en', confirmResign: true },
  dailyPuzzleId: null, dailyPuzzleDate: '',
};
function g(rating) { return { rating: rating || 1500, rd: 350, vol: 0.06 }; }

let S = load();
function load() {
  try { const j = JSON.parse(localStorage.getItem(KEY)); if (j) return merge(structuredClone(DEFAULT), j); } catch (e) {}
  return structuredClone(DEFAULT);
}
function merge(a, b) { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') merge(a[k], b[k]); else a[k] = b[k]; } return a; }
let t; function save() { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }, 120); }
function saveNow() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

/* ----- derived ----- */
function primaryRating() { return S.ratings.rapid.rating; }
function winRate() { const t = S.stats.w + S.stats.l + S.stats.d; return t ? Math.round(S.stats.w / t * 100) : 0; }
function tcOf(base) { return base <= 120 ? 'bullet' : base <= 480 ? 'blitz' : base <= 1500 ? 'rapid' : 'classical'; }

/* ----- goals (reset daily) ----- */
function ensureGoals() { const d = todayStr(); if (S.goals.date !== d) { S.goals = { date: d, play: false, puzzles: 0, study: false }; save(); } return S.goals; }
function goalProgress() { const gl = ensureGoals(); let done = 0; if (gl.play) done++; if (gl.puzzles >= 3) done++; if (gl.study) done++; return { done, total: 3, play: gl.play, puzzles: gl.puzzles, study: gl.study }; }

/* ----- record a finished game ----- */
function recordGame(game) {
  // game: {white, black, youColor, result('1-0'|'0-1'|'1/2-1/2'), reason, elo, moves:[san], tc:{base,inc}|null, accuracy?}
  ensureGoals();
  const youWon = (game.result === '1-0' && game.youColor === 'w') || (game.result === '0-1' && game.youColor === 'b');
  const draw = game.result === '1/2-1/2';
  S.stats.games++; if (draw) S.stats.d++; else if (youWon) S.stats.w++; else S.stats.l++;
  const tc = game.tc ? tcOf(game.tc.base) : 'rapid';
  const before = S.ratings[tc].rating;
  S.ratings[tc] = Object.assign(G.game(S.ratings[tc], game.elo, draw ? 0.5 : youWon ? 1 : 0, 55), {});
  (S.ratingHistory[tc] = S.ratingHistory[tc] || []).push({ d: Date.now(), r: S.ratings[tc].rating });
  if (S.ratingHistory[tc].length > 200) S.ratingHistory[tc].shift();
  S.goals.play = true;
  S.games.unshift({
    id: 'g' + Date.now(), date: Date.now(), opp: game.oppName || ('Bot ' + game.elo), elo: game.elo,
    youColor: game.youColor, result: game.result, reason: game.reason, tc, moves: game.moves,
    accuracy: game.accuracy == null ? null : game.accuracy, delta: S.ratings[tc].rating - before, opening: game.opening || '',
  });
  if (S.games.length > 50) S.games.pop();
  checkAchievements();
  saveNow();
  return S.games[0];
}

/* ----- record a puzzle attempt ----- */
function recordPuzzle(puzzleRating, solved) {
  ensureGoals();
  S.puzzle.attempts++;
  S.puzzle = Object.assign(S.puzzle, G.game({ rating: S.puzzle.rating, rd: S.puzzle.rd, vol: S.puzzle.vol }, puzzleRating, solved ? 1 : 0, 60));
  if (solved) { S.puzzle.solved++; S.puzzle.streak++; S.puzzle.best = Math.max(S.puzzle.best, S.puzzle.streak); S.goals.puzzles++; }
  else S.puzzle.streak = 0;
  S.puzzle.history.push({ d: Date.now(), r: S.puzzle.rating, solved });
  if (S.puzzle.history.length > 200) S.puzzle.history.shift();
  checkAchievements(); saveNow();
}

/* ----- opening study ----- */
function markStudied(id) { if (!S.openings.studied.includes(id)) { S.openings.studied.push(id); S.goals.study = true; ensureGoals(); S.goals.study = true; save(); } }
function toggleFav(id) { const i = S.openings.fav.indexOf(id); if (i > -1) S.openings.fav.splice(i, 1); else S.openings.fav.push(id); save(); return i < 0; }
function recordOpeningQuiz(id, correct) { const a = S.openings.acc[id] = S.openings.acc[id] || { correct: 0, total: 0 }; a.total++; if (correct) a.correct++; save(); }

/* ----- achievements ----- */
const ACH = [
  { id: 'first_game', name: 'First Blood', desc: 'Play your first game', icon: 'swords', test: s => s.stats.games >= 1 },
  { id: 'first_win', name: 'Winner', desc: 'Win a game', icon: 'trophy', test: s => s.stats.w >= 1 },
  { id: 'ten_games', name: 'Regular', desc: 'Play 10 games', icon: 'play', test: s => s.stats.games >= 10 },
  { id: 'puzzle_10', name: 'Tactician', desc: 'Solve 10 puzzles', icon: 'puzzle', test: s => s.puzzle.solved >= 10 },
  { id: 'streak_5', name: 'On Fire', desc: 'Puzzle streak of 5', icon: 'fire', test: s => s.puzzle.best >= 5 },
  { id: 'rating_1600', name: 'Club Player', desc: 'Reach 1600 in any format', icon: 'medal', test: s => Object.values(s.ratings).some(r => r.rating >= 1600) },
  { id: 'study_5', name: 'Scholar', desc: 'Study 5 openings', icon: 'book', test: s => s.openings.studied.length >= 5 },
  { id: 'accurate', name: 'Precise', desc: 'Finish a game at 90%+ accuracy', icon: 'target', test: s => s.games.some(g => g.accuracy >= 90) },
];
function checkAchievements() { const got = []; for (const a of ACH) if (!S.achievements.includes(a.id) && a.test(S)) { S.achievements.push(a.id); got.push(a); } return got; }
function achievementsList() { return ACH.map(a => ({ ...a, unlocked: S.achievements.includes(a.id) })); }

root.Store = {
  get data() { return S; },
  get settings() { return S.settings; },
  save, saveNow, TCS,
  primaryRating, winRate, tcOf,
  ensureGoals, goalProgress,
  recordGame, recordPuzzle,
  markStudied, toggleFav, recordOpeningQuiz,
  checkAchievements, achievementsList, ACH,
  reset() { S = structuredClone(DEFAULT); saveNow(); },
};
})(window);
