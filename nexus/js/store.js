/* NEXUS CHESS — local persistent state (localStorage, on-device only). window.Store */
(function (root) {
'use strict';
const KEY = 'nexus.v1';
const G = root.Glicko;
const TC = ['bullet', 'blitz', 'rapid', 'classical'];
const newRating = () => ({ ...G.DEFAULT });

const DEFAULT = () => ({
  onboarded: false,
  profile: { username: 'Player', avatarColor: '#d9b25f', created: Date.now(), title: '', bio: '' },
  role: 'user',                 // 'user' | 'owner'  (LOCAL ONLY — not a secure role)
  tier: 'free',                 // 'free' | 'pro' | 'elite' (LOCAL preview — no real billing)
  ratings: { bullet: newRating(), blitz: newRating(), rapid: newRating(), classical: newRating() },
  puzzle: { rating: 1200, rd: 300, vol: 0.06, solved: 0, streak: 0, best: 0, attempts: 0, history: [], dayDate: '', daySolved: 0 },
  stats: { games: 0, w: 0, l: 0, d: 0 },
  games: [],                    // {id,date,you,oppName,oppElo,tc,result,reason,moves:[san],accuracy,pgn}
  ratingHistory: { bullet: [], blitz: [], rapid: [], classical: [] },
  openings: { fav: [], studied: {}, repertoire: { w: [], b: [] } },
  flashcards: {},               // openingId -> {due, interval, ease, reps}
  achievements: [],
  goals: { date: '', play: 0, puzzles: 0, study: 0 },
  courses: {},                  // courseId -> {done:[lessonIdx]}
  settings: { theme: 'dark', board: 'obsidian', pieces: 'classic', coords: true, sound: true, anim: true,
              confirmResign: true, sfMovetime: 600, analysisDepth: 700 },
  admin: { branding: { name: 'Nexus Chess', tagline: 'The Grandmaster Platform' },
           announcements: [], promoCodes: [], auditLog: [],
           aiConfig: { coachLevel: 'adaptive', engineMovetime: 220, maxDepth: 18 },
           featureFlags: { tournaments: false, multiplayer: false, leaderboardGlobal: false } },
  dailyPuzzleId: null,
});

let S = load();
function load() {
  try { const raw = JSON.parse(localStorage.getItem(KEY)); if (raw && raw.profile) return migrate(raw); } catch (e) {}
  return DEFAULT();
}
function migrate(raw) { const d = DEFAULT(); return deep(d, raw); }
function deep(base, over) {
  if (Array.isArray(base)) return over != null ? over : base;
  if (base && typeof base === 'object') { const o = { ...base }; for (const k in base) if (over && k in over) o[k] = deep(base[k], over[k]); for (const k in over) if (!(k in o)) o[k] = over[k]; return o; }
  return over != null ? over : base;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

const today = () => new Date().toISOString().slice(0, 10);

/* ---- achievements ---- */
const ACH = [
  { id: 'first_game', icon: 'swords', name: 'First Blood', desc: 'Play your first game' },
  { id: 'first_win', icon: 'trophy', name: 'Winner', desc: 'Win a game' },
  { id: 'win5', icon: 'fire', name: 'On a Roll', desc: 'Win 5 games' },
  { id: 'puzzle10', icon: 'puzzle', name: 'Tactician', desc: 'Solve 10 puzzles' },
  { id: 'puzzle50', icon: 'target', name: 'Sharpshooter', desc: 'Solve 50 puzzles' },
  { id: 'streak5', icon: 'bolt', name: 'Hot Streak', desc: 'Reach a 5-puzzle streak' },
  { id: 'study3', icon: 'book', name: 'Student', desc: 'Study 3 openings' },
  { id: 'rating1500', icon: 'star', name: 'Class A', desc: 'Reach 1500 in any format' },
  { id: 'rating1800', icon: 'medal', name: 'Expert', desc: 'Reach 1800 in any format' },
  { id: 'analyse', icon: 'chart', name: 'Analyst', desc: 'Analyse a game in the studio' },
  { id: 'course1', icon: 'academy', name: 'Enrolled', desc: 'Complete a course lesson' },
  { id: 'brilliant', icon: 'sparkle', name: 'Brilliancy', desc: 'Play a brilliant move' },
];

const Store = {
  get state() { return S; },
  get s() { return S; },
  get settings() { return S.settings; },
  save,
  TC, ACH,
  reset() { S = DEFAULT(); save(); },
  set(patch) { Object.assign(S, patch); save(); },
  isOwner() { return S.role === 'owner'; },
  effectiveTier() { return S.role === 'owner' ? 'elite' : S.tier; },
  can(tier) { const order = { free: 0, pro: 1, elite: 2 }; return order[this.effectiveTier()] >= order[tier]; },
  tcOf(baseMin) { return baseMin <= 2 ? 'bullet' : baseMin <= 5 ? 'blitz' : baseMin <= 20 ? 'rapid' : 'classical'; },
  primaryRating() { return Math.round(S.ratings.rapid.rating); },
  winRate() { const g = S.stats; return g.games ? Math.round((g.w + g.d * 0.5) / g.games * 100) : 0; },

  seedRatings(elo) {
    TC.forEach(tc => { S.ratings[tc] = { rating: elo, rd: 200, vol: 0.06 }; S.ratingHistory[tc] = [{ d: today(), r: elo }]; });
    S.puzzle.rating = Math.max(800, elo - 100);
    save();
  },

  recordGame(g) {
    const tc = g.tc || 'rapid';
    const score = g.result === 'win' ? 1 : g.result === 'loss' ? 0 : 0.5;
    const before = Math.round(S.ratings[tc].rating);
    S.ratings[tc] = G.game(S.ratings[tc], g.oppElo || 1500, score, 55);
    const after = Math.round(S.ratings[tc].rating);
    g.id = 'g' + Date.now(); g.date = Date.now(); g.ratingBefore = before; g.ratingAfter = after; g.delta = after - before;
    S.games.unshift(g); if (S.games.length > 200) S.games.pop();
    S.stats.games++; if (score === 1) S.stats.w++; else if (score === 0) S.stats.l++; else S.stats.d++;
    (S.ratingHistory[tc] = S.ratingHistory[tc] || []).push({ d: today(), r: after });
    this.bumpGoal('play');
    this.checkAchievements();
    save(); return g;
  },

  recordPuzzle(solved, rating) {
    S.puzzle.attempts++;
    const score = solved ? 1 : 0;
    S.puzzle = Object.assign(S.puzzle, (function (p) { const r = G.game({ rating: p.rating, rd: p.rd, vol: p.vol }, rating || p.rating, score, 60); return { rating: r.rating, rd: r.rd, vol: r.vol }; })(S.puzzle));
    if (solved) { S.puzzle.solved++; S.puzzle.streak++; S.puzzle.best = Math.max(S.puzzle.best, S.puzzle.streak); this.bumpGoal('puzzles'); }
    else S.puzzle.streak = 0;
    const d = today(); if (S.puzzle.dayDate !== d) { S.puzzle.dayDate = d; S.puzzle.daySolved = 0; }
    if (solved) S.puzzle.daySolved++;
    S.puzzle.history.push({ d: Date.now(), r: Math.round(S.puzzle.rating), ok: solved });
    if (S.puzzle.history.length > 200) S.puzzle.history.shift();
    this.checkAchievements(); save();
  },

  markStudied(id) { S.openings.studied[id] = (S.openings.studied[id] || 0) + 1; this.bumpGoal('study'); this.checkAchievements(); save(); },
  toggleFav(id) { const i = S.openings.fav.indexOf(id); if (i >= 0) S.openings.fav.splice(i, 1); else S.openings.fav.push(id); save(); },
  isFav(id) { return S.openings.fav.includes(id); },
  addToRepertoire(id, color) { const arr = S.openings.repertoire[color]; if (!arr.includes(id)) arr.push(id); this.scheduleCard(id); save(); },
  removeFromRepertoire(id, color) { const arr = S.openings.repertoire[color]; const i = arr.indexOf(id); if (i >= 0) arr.splice(i, 1); save(); },

  /* spaced repetition (SM-2 lite) */
  scheduleCard(id) { if (!S.flashcards[id]) S.flashcards[id] = { due: Date.now(), interval: 0, ease: 2.5, reps: 0 }; },
  reviewCard(id, grade) { // grade 0..3 (again/hard/good/easy)
    const c = S.flashcards[id] || { due: Date.now(), interval: 0, ease: 2.5, reps: 0 };
    if (grade === 0) { c.reps = 0; c.interval = 0; }
    else { c.reps++; c.ease = Math.max(1.3, c.ease + (grade - 2) * 0.15);
      c.interval = c.reps === 1 ? 1 : c.reps === 2 ? 3 : Math.round(c.interval * c.ease); }
    c.due = Date.now() + c.interval * 86400000;
    S.flashcards[id] = c; save();
  },
  dueCards() { const now = Date.now(); return Object.entries(S.flashcards).filter(([, c]) => c.due <= now).map(([id]) => id); },

  completeLesson(courseId, idx) { const c = S.courses[courseId] = S.courses[courseId] || { done: [] }; if (!c.done.includes(idx)) c.done.push(idx); this.unlock('course1'); this.checkAchievements(); save(); },
  courseProgress(courseId, total) { const c = S.courses[courseId]; return c ? Math.round(c.done.length / total * 100) : 0; },

  ensureGoals() { const d = today(); if (S.goals.date !== d) S.goals = { date: d, play: 0, puzzles: 0, study: 0 }; },
  bumpGoal(k) { this.ensureGoals(); S.goals[k] = (S.goals[k] || 0) + 1; },

  unlock(id) { if (!S.achievements.includes(id)) { S.achievements.push(id); return true; } return false; },
  checkAchievements() {
    const g = S.stats, p = S.puzzle, newly = [];
    const u = id => { if (this.unlock(id)) newly.push(id); };
    if (g.games >= 1) u('first_game');
    if (g.w >= 1) u('first_win');
    if (g.w >= 5) u('win5');
    if (p.solved >= 10) u('puzzle10');
    if (p.solved >= 50) u('puzzle50');
    if (p.best >= 5) u('streak5');
    if (Object.keys(S.openings.studied).length >= 3) u('study3');
    const top = Math.max(...TC.map(t => S.ratings[t].rating));
    if (top >= 1500) u('rating1500');
    if (top >= 1800) u('rating1800');
    return newly;
  },

  logAudit(action, detail) { S.admin.auditLog.unshift({ t: Date.now(), action, detail: detail || '', by: S.profile.username }); if (S.admin.auditLog.length > 100) S.admin.auditLog.pop(); save(); },
};
root.Store = Store;
})(window);
