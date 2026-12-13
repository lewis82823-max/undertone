/* Kingside content: bots, lessons, puzzles and famous games.
   Games/puzzles/lesson lines are stored in SAN and validated against the engine. */
(function (root) {
'use strict';

/* ---- Bots: play opponents across the whole Elo range ---- */
const BOTS = [
  { id: 'pip', name: 'Pip', elo: 300, emoji: '🐣', tier: 'free', style: 'Just learning. Hangs pieces and misses captures — a gentle first opponent.' },
  { id: 'nova', name: 'Nova', elo: 550, emoji: '🌱', tier: 'free', style: 'Casual beginner. Knows how the pieces move and not much more.' },
  { id: 'dot', name: 'Dot', elo: 750, emoji: '🙂', tier: 'free', style: 'Improving club newcomer. Will punish a free piece but drops plenty of its own.' },
  { id: 'rook', name: 'Rookie Rowan', elo: 1000, emoji: '😎', tier: 'free', style: 'Solid beginner. Develops pieces and spots one-move threats.' },
  { id: 'mira', name: 'Mira', elo: 1250, emoji: '🧠', tier: 'pro', style: 'Intermediate. Plays real openings and basic tactics.' },
  { id: 'kemp', name: 'Kemp', elo: 1500, emoji: '⚔️', tier: 'pro', style: 'Strong club player. Calculates short tactics and avoids blunders.' },
  { id: 'vex', name: 'Vex', elo: 1750, emoji: '🔥', tier: 'pro', style: 'Tournament regular. Punishes loose play and converts an edge.' },
  { id: 'sable', name: 'Sable', elo: 2000, emoji: '🦅', tier: 'pro', style: 'Expert. Sharp calculation and good positional sense.' },
  { id: 'onyx', name: 'Onyx', elo: 2300, emoji: '🛡️', tier: 'pro', style: 'Master strength. Rarely gives you anything for free.' },
  { id: 'titan', name: 'Titan', elo: 2600, emoji: '👑', tier: 'pro', style: 'Grandmaster strength. Deep search and near-flawless tactics.' },
];

/* ---- Opening lessons ---- */
const OPENINGS = [
  { id: 'italian', name: 'The Italian Game', eco: 'C50', tier: 'free',
    idea: 'A classical king-pawn opening. Both sides develop quickly toward the centre and aim at the f7/f2 weak squares.',
    line: ['e4','e5','Nf3','Nc6','Bc4','Bc5','c3','Nf6','d3','d6','O-O','O-O'],
    comments: { 0:'1.e4 — claim the centre and free the bishop and queen.', 2:'2.Nf3 attacks e5 and develops a knight toward the centre.', 4:'3.Bc4 eyes the weak f7 square, Black\'s most vulnerable point.', 5:'3...Bc5 mirrors the plan, aiming at f2.', 6:'4.c3 prepares d4 to build a big centre.', 10:'Both sides castle: king safe, rook activated. A healthy, balanced middlegame.' } },
  { id: 'ruylopez', name: 'The Ruy López (Spanish)', eco: 'C60', tier: 'pro',
    idea: 'The most respected 1.e4 e5 opening. White pressures the knight defending e5 and plays for a long positional squeeze.',
    line: ['e4','e5','Nf3','Nc6','Bb5','a6','Ba4','Nf6','O-O','Be7','Re1','b5','Bb3','d6','c3','O-O'],
    comments: { 4:'3.Bb5 — the Spanish bishop pins pressure on the c6 knight that guards e5.', 5:'3...a6 (the Morphy Defence) questions the bishop at once.', 11:'...b5 gains space on the queenside and nudges the bishop back.', 15:'A rich, strategic position — the Ruy rewards long-term planning.' } },
  { id: 'sicilian', name: 'The Sicilian Defence', eco: 'B20', tier: 'pro',
    idea: 'Black\'s most combative answer to 1.e4. Instead of symmetry, Black fights for the centre from the side and plays for the win.',
    line: ['e4','c5','Nf3','d6','d4','cxd4','Nxd4','Nf6','Nc3','a6'],
    comments: { 1:'1...c5 — the Sicilian. Black trades a wing pawn for a centre pawn and unbalances the game.', 5:'...cxd4 opens the c-file for Black\'s rooks and queen.', 9:'...a6 is the Najdorf, the most famous Sicilian — flexible and razor-sharp.' } },
  { id: 'queensgambit', name: "The Queen's Gambit", eco: 'D06', tier: 'pro',
    idea: 'A d-pawn opening where White offers a pawn to pull Black\'s c-pawn away and dominate the centre. The gambit is not a true sacrifice.',
    line: ['d4','d5','c4','e6','Nc3','Nf6','Bg5','Be7','e3','O-O'],
    comments: { 2:'2.c4 — the Queen\'s Gambit. If Black takes, White regains the pawn with a strong centre.', 3:'2...e6 (Declined) keeps a solid pawn chain.', 6:'4.Bg5 pins the knight and increases pressure on d5.' } },
  { id: 'london', name: 'The London System', eco: 'D02', tier: 'free',
    idea: 'An easy-to-learn setup you can play against almost anything: the same solid development every game.',
    line: ['d4','d5','Nf3','Nf6','Bf4','e6','e3','Bd6','Bg3','O-O','Bd3','c5','c3'],
    comments: { 4:'3.Bf4 — the London\'s signature move: the bishop gets outside the pawn chain before playing e3.', 8:'Bg3 keeps the good bishop. The London is a reliable, low-theory system.' } },
];

/* ---- Endgame lessons: practice positions you play out against the engine ---- */
const ENDGAMES = [
  { id: 'kqk', name: 'King + Queen vs King', tier: 'free',
    idea: 'The most important mate to know. Box the lone king toward an edge with your queen a knight\'s-move away (so you never stalemate it), then march your own king up and deliver mate on the edge. You play White — checkmate the black king.',
    fen: '4k3/8/8/8/8/8/8/3QK3 w - - 0 1', goal: 'White to mate' },
  { id: 'krk', name: 'King + Rook vs King', tier: 'pro',
    idea: 'Use the rook as a wall to cut the enemy king off, shrink its box rank by rank, and bring your king opposite to force mate on the edge. You play White — checkmate the black king.',
    fen: '4k3/8/8/8/8/8/8/3RK3 w - - 0 1', goal: 'White to mate' },
  { id: 'kpk', name: 'King + Pawn vs King', tier: 'pro',
    idea: 'The key to pawn endings: get your king in front of its pawn and seize the "opposition" to escort the pawn to promotion. If the defending king takes the opposition in front, it can sometimes draw. You play White — promote and win.',
    fen: '8/8/8/4k3/8/4P3/4K3/8 w - - 0 1', goal: 'White to promote and win' },
];

/* ---- Tactics motifs (teaching text; each links to puzzle themes) ---- */
const MOTIFS = [
  { id: 'fork', name: 'The Fork', tier: 'free', text: 'One piece attacks two or more enemy pieces at once. Knights are the classic forkers because they can hit pieces that cannot defend each other. Always check: can any of my pieces attack two targets in one move?' },
  { id: 'pin', name: 'The Pin', tier: 'free', text: 'A piece is "pinned" when moving it would expose a more valuable piece (or the king) behind it. An absolute pin is against the king — the pinned piece legally cannot move. Pile more attackers onto a pinned piece; it often cannot run.' },
  { id: 'skewer', name: 'The Skewer', tier: 'pro', text: 'A pin in reverse: the more valuable piece is in front and is forced to move, letting you capture the piece behind it. Bishops, rooks and queens skewer along lines.' },
  { id: 'discovered', name: 'Discovered Attack', tier: 'pro', text: 'Move one piece to unveil an attack from another piece behind it. A discovered check is devastating because the moving piece can grab material "for free" while the king must respond to the check.' },
  { id: 'backrank', name: 'Back-Rank Mate', tier: 'pro', text: 'A king trapped on its back rank by its own pawns can be mated by a rook or queen arriving on that rank. Give your king "luft" (an escape square) to avoid it — and hunt for it in your opponent\'s camp.' },
];

/* ---- Puzzles (solver to move; solution in SAN) ---- */
const PUZZLES = [
  { id: 'p1', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', rating: 600, theme: 'backrank', tier: 'free', hint: 'The back rank is open.', solution: ['Ra8#'] },
  { id: 'p2', fen: '8/8/8/8/8/5k2/q7/7K b - - 0 1', rating: 650, theme: 'mate', tier: 'free', hint: 'Bring the queen next to the king — your own king guards it.', solution: ['Qg2#'] },
  { id: 'p3', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', rating: 900, theme: 'fork', tier: 'free', hint: 'A knight can jump into the heart of Black\'s camp.', solution: ['Ng5'] },
  { id: 'p4', fen: '6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1', rating: 950, theme: 'backrank', tier: 'pro', hint: 'The 8th rank is undefended.', solution: ['Qd8#'] },
  { id: 'p5', fen: 'r3k2r/ppp2ppp/2n5/2bqp3/8/2P2N2/PP1P1PPP/RNBQ1RK1 w kq - 0 1', rating: 1200, theme: 'fork', tier: 'pro', hint: 'Can a knight hit queen and king together?', solution: ['Nxe5', 'Nxe5', 'd4'] },
  { id: 'p6', fen: '6k1/pp3ppp/8/8/8/8/PP1q1PPP/3R2K1 b - - 0 1', rating: 1000, theme: 'win material', tier: 'pro', hint: 'The rook is loose.', solution: ['Qxd1+'] },
];

/* ---- Famous games (real, historical; moves are public fact) ---- */
const GAMES = [
  { id: 'opera', white: 'Paul Morphy', black: 'Duke of Brunswick & Count Isouard', event: 'Paris Opera', year: 1858, result: '1-0', tier: 'free',
    summary: 'The most famous teaching game ever played. Morphy develops every piece with tempo and sacrifices material to open lines, finishing with a model back-rank mate.',
    line: ['e4','e5','Nf3','d6','d4','Bg4','dxe5','Bxf3','Qxf3','dxe5','Bc4','Nf6','Qb3','Qe7','Nc3','c6','Bg5','b5','Nxb5','cxb5','Bxb5+','Nbd7','O-O-O','Rd8','Rxd7','Rxd7','Rd1','Qe6','Bxd7+','Nxd7','Qb8+','Nxb8','Rd8#'],
    comments: { 5:'...Bg4 pins the knight but neglects development — Morphy will punish every slow move.', 16:'9.Bg5 piles pressure on the pinned knight.', 18:'10.Nxb5! Morphy sacrifices a knight to rip open the position.', 20:'11.Bxb5+ — the attack flows with check, Black can never catch up.', 24:'13.Rxd7! a second sacrifice to strip the defenders.', 28:'15.Bxd7+ clears the last obstacle.', 30:'16.Qb8+!! a queen sacrifice to force the finish.', 32:'17.Rd8# — a textbook back-rank mate. Every white piece worked; Black\'s never did.' } },
  { id: 'immortal', white: 'Adolf Anderssen', black: 'Lionel Kieseritzky', event: 'London', year: 1851, result: '1-0', tier: 'pro',
    summary: 'The "Immortal Game." Anderssen gives up a bishop, both rooks and the queen, and mates with his three remaining minor pieces — the spirit of Romantic-era chess.',
    line: ['e4','e5','f4','exf4','Bc4','Qh4+','Kf1','b5','Bxb5','Nf6','Nf3','Qh6','d3','Nh5','Nh4','Qg5','Nf5','c6','g4','Nf6','Rg1','cxb5','h4','Qg6','h5','Qg5','Qf3','Ng8','Bxf4','Qf6','Nc3','Bc5','Nd5','Qxb2','Bd6','Bxg1','e5','Qxa1+','Ke2','Na6','Nxg7+','Kd8','Qf6+','Nxf6','Be7#'],
    comments: { 5:'...Qh4+ the Romantic era loved early queen raids.', 18:'10.g4!? Anderssen ignores threats and plays for attack.', 34:'18.Bd6!! offering a rook to deflect the defenders.', 36:'19.e5! shutting the queen out of the defence.', 42:'22.Qf6+!! a queen sacrifice to clear g7.', 44:'23.Be7# — mate with bishop and two knights after giving up almost everything.' } },
  { id: 'legall', white: 'De Légal', black: 'Saint Brie', event: 'Paris', year: 1750, result: '1-0', tier: 'free',
    summary: "Légal's Mate — the original 'knight is pinned, but is it really?' trap. A short, sharp lesson in the cost of greedily pinning.",
    line: ['e4','e5','Nf3','d6','Bc4','Bg4','Nc3','g6','Nxe5','Bxd1','Bxf7+','Ke7','Nd5#'],
    comments: { 5:'...Bg4 pins the f3 knight to the queen.', 8:'5.Nxe5!! White ignores the pin — the queen is "hanging," but there is mate in the air.', 9:'5...Bxd1 grabs the queen...', 10:'6.Bxf7+! ...but now the king is dragged out.', 12:'7.Nd5# — Légal\'s Mate. The sacrificed queen led to a forced mate.' } },
];

root.CONTENT = { BOTS, OPENINGS, ENDGAMES, MOTIFS, PUZZLES, GAMES };
})(window);
