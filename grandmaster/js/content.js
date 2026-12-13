/* GRANDMASTER content: AI opponents, openings, endgames, tactics motifs, puzzles,
   master games. All opening/game lines and puzzle solutions are validated at build
   time by replay through the engine (see scripts/validate.js). window.CONTENT. */
(function (root) {
'use strict';

/* ---- AI opponents (Stockfish at each rating; styles shape move choice) ---- */
const BOTS = [
  { id: 'pawnbot', name: 'Pawnbot', elo: 300, style: 'balanced', blurb: 'Just learning the moves. Hangs pieces and misses captures — a gentle first opponent.' },
  { id: 'sprout', name: 'Sprout', elo: 550, style: 'balanced', blurb: 'Casual beginner. Knows how the pieces move and little more.' },
  { id: 'dot', name: 'Dot', elo: 800, style: 'defensive', blurb: 'Improving newcomer. Punishes a free piece but drops plenty of its own.' },
  { id: 'rowan', name: 'Rowan', elo: 1050, style: 'balanced', blurb: 'Solid beginner. Develops pieces and spots one-move threats.' },
  { id: 'mira', name: 'Mira', elo: 1300, style: 'positional', blurb: 'Intermediate. Plays real openings and quiet, sensible chess.' },
  { id: 'blaze', name: 'Blaze', elo: 1550, style: 'aggressive', blurb: 'Attacking club player. Loves open lines, sacrifices and checks.' },
  { id: 'vex', name: 'Vex', elo: 1800, style: 'tactical', blurb: 'Tournament regular. Sharp calculation; punishes loose play.' },
  { id: 'sable', name: 'Sable', elo: 2050, style: 'positional', blurb: 'Expert. Grinds small edges with excellent technique.' },
  { id: 'onyx', name: 'Onyx', elo: 2350, style: 'balanced', blurb: 'Master strength. Rarely gives you anything for free.' },
  { id: 'titan', name: 'Titan', elo: 2700, style: 'tactical', blurb: 'Grandmaster strength. Deep search and near-flawless tactics.' },
];

/* ---- Opening repertoire ---- */
const OPENINGS = [
  { id: 'italian', name: 'Italian Game', eco: 'C50', family: 'King\'s Pawn', side: 'w',
    idea: 'A classical king-pawn opening. Both sides develop quickly toward the centre and target the weak f7/f2 squares.',
    line: ['e4','e5','Nf3','Nc6','Bc4','Bc5','c3','Nf6','d3','d6','O-O','O-O'],
    comments: { 0:'1.e4 — claim the centre, free the bishop and queen.', 2:'2.Nf3 attacks e5 and develops toward the centre.', 4:'3.Bc4 eyes f7, Black\'s most vulnerable point.', 5:'3...Bc5 mirrors the plan, aiming at f2.', 6:'4.c3 prepares d4 to build a big centre.', 10:'Both castle: king safe, rook activated — a healthy middlegame.' } },
  { id: 'ruylopez', name: 'Ruy López (Spanish)', eco: 'C60', family: 'King\'s Pawn', side: 'w',
    idea: 'The most respected 1.e4 e5 opening. White pressures the knight defending e5 and plays for a long positional squeeze.',
    line: ['e4','e5','Nf3','Nc6','Bb5','a6','Ba4','Nf6','O-O','Be7','Re1','b5','Bb3','d6','c3','O-O'],
    comments: { 4:'3.Bb5 — the Spanish bishop pressures the c6 knight that guards e5.', 5:'3...a6 (Morphy Defence) questions the bishop at once.', 11:'...b5 gains queenside space and nudges the bishop back.', 15:'A rich strategic position — the Ruy rewards long-term planning.' } },
  { id: 'scotch', name: 'Scotch Game', eco: 'C45', family: 'King\'s Pawn', side: 'w',
    idea: 'White strikes in the centre early with d4, opening the position for fast piece play.',
    line: ['e4','e5','Nf3','Nc6','d4','exd4','Nxd4','Nf6','Nc3','Bb4','Nxc6','bxc6','Bd3','d5'],
    comments: { 4:'3.d4 — the Scotch opens the centre immediately.', 5:'3...exd4 accepts; White recaptures with the knight.', 9:'...Bb4 pins and develops with tempo.', 13:'...d5 frees Black\'s game — a balanced, open middlegame.' } },
  { id: 'vienna', name: 'Vienna Game', eco: 'C25', family: 'King\'s Pawn', side: 'w',
    idea: 'A flexible king-pawn opening: White develops the queenside knight first and often follows with f4.',
    line: ['e4','e5','Nc3','Nf6','f4','d5','fxe5','Nxe4','Nf3','Be7'],
    comments: { 2:'2.Nc3 keeps options open and eyes d5.', 4:'3.f4 — the Vienna Gambit, hitting the centre.', 5:'3...d5! the correct freeing reply.', 9:'A lively, tactical position with chances for both.' } },
  { id: 'sicilian', name: 'Sicilian Defence (Najdorf)', eco: 'B90', family: 'Semi-Open', side: 'b',
    idea: 'Black\'s most combative answer to 1.e4. The Najdorf is flexible, sharp, and the choice of many world champions.',
    line: ['e4','c5','Nf3','d6','d4','cxd4','Nxd4','Nf6','Nc3','a6','Be2','e5','Nb3','Be7','O-O','O-O'],
    comments: { 1:'1...c5 — the Sicilian unbalances the game from move one.', 5:'...cxd4 opens the c-file for Black\'s pieces.', 9:'...a6 — the Najdorf, controlling b5 and keeping flexible.', 11:'...e5 grabs central space, the modern main line.' } },
  { id: 'french', name: 'French Defence', eco: 'C00', family: 'Semi-Open', side: 'b',
    idea: 'Black builds a solid pawn chain and strikes at White\'s centre with ...c5. Reliable and strategic.',
    line: ['e4','e6','d4','d5','Nc3','Nf6','Bg5','Be7','e5','Nfd7','Bxe7','Qxe7'],
    comments: { 1:'1...e6 prepares ...d5 to challenge the centre.', 3:'2...d5 strikes at e4.', 8:'5.e5 gains space and closes the centre; the bishop on c8 is the French problem child.', 11:'A classic French middlegame: White attacks the kingside, Black the queenside.' } },
  { id: 'carokann', name: 'Caro-Kann Defence', eco: 'B10', family: 'Semi-Open', side: 'b',
    idea: 'Solid and sound: Black challenges e4 with ...c6 and ...d5 without blocking the light-squared bishop.',
    line: ['e4','c6','d4','d5','Nc3','dxe4','Nxe4','Bf5','Ng3','Bg6','h4','h6','Nf3','Nd7'],
    comments: { 1:'1...c6 prepares ...d5 with a flexible structure.', 5:'...dxe4 — the Classical Caro.', 7:'...Bf5 develops the "good" bishop outside the chain, the point of the Caro.', 13:'A sturdy position; Black is solid and ready to complete development.' } },
  { id: 'scandinavian', name: 'Scandinavian Defence', eco: 'B01', family: 'Semi-Open', side: 'b',
    idea: 'Black challenges the centre at once with ...d5. Direct and easy to learn.',
    line: ['e4','d5','exd5','Qxd5','Nc3','Qa5','d4','Nf6','Nf3','c6','Bc4','Bf5'],
    comments: { 1:'1...d5 — immediate central confrontation.', 3:'2...Qxd5 recaptures; the queen will be chased but finds a home.', 5:'3...Qa5 keeps the queen active and pins nothing but stays safe.', 11:'...Bf5 develops smoothly — a solid, clear setup.' } },
  { id: 'queensgambit', name: 'Queen\'s Gambit Declined', eco: 'D30', family: 'Queen\'s Pawn', side: 'w',
    idea: 'White offers the c-pawn to deflect Black\'s d-pawn and dominate the centre. Declining keeps a rock-solid structure.',
    line: ['d4','d5','c4','e6','Nc3','Nf6','Bg5','Be7','e3','O-O','Nf3','h6','Bh4','b6'],
    comments: { 2:'2.c4 — the Queen\'s Gambit. Not a true sacrifice: White regains the pawn.', 3:'2...e6 (Declined) keeps a solid pawn chain.', 6:'4.Bg5 pins the knight and pressures d5.', 13:'...b6 prepares to develop the problem bishop via b7.' } },
  { id: 'qga', name: 'Queen\'s Gambit Accepted', eco: 'D20', family: 'Queen\'s Pawn', side: 'w',
    idea: 'Black takes the gambit pawn, conceding the centre for quick development and a later ...c5 break.',
    line: ['d4','d5','c4','dxc4','Nf3','Nf6','e3','e6','Bxc4','c5','O-O','a6'],
    comments: { 3:'2...dxc4 accepts the pawn — Black won\'t try to hold it.', 4:'3.Nf3 stops ...e5 and develops.', 8:'5.Bxc4 regains the pawn with a fine bishop.', 11:'...a6 prepares ...b5 and ...c5 — active, open play.' } },
  { id: 'london', name: 'London System', eco: 'D02', family: 'Queen\'s Pawn', side: 'w',
    idea: 'An easy-to-learn setup you can play against almost anything: the same solid development every game.',
    line: ['d4','d5','Nf3','Nf6','Bf4','e6','e3','Bd6','Bg3','O-O','Bd3','c5','c3'],
    comments: { 4:'3.Bf4 — the London\'s signature: the bishop gets outside the pawn chain before e3.', 8:'Bg3 keeps the good bishop. Reliable and low-theory.' } },
  { id: 'kid', name: 'King\'s Indian Defence', eco: 'E60', family: 'Indian', side: 'b',
    idea: 'A hypermodern defence: Black lets White build a big centre, then counterattacks it with pieces and ...e5 or ...c5.',
    line: ['d4','Nf6','c4','g6','Nc3','Bg7','e4','d6','Nf3','O-O','Be2','e5','O-O','Nc6','d5','Ne7'],
    comments: { 1:'1...Nf6 — flexible, hypermodern development.', 3:'...g6 prepares the fianchetto.', 5:'...Bg7 eyes the long diagonal and the centre.', 11:'...e5 strikes the centre; 15.d5 closes it and the famous KID attack begins.' } },
  { id: 'english', name: 'English Opening', eco: 'A20', family: 'Flank', side: 'w',
    idea: 'A flexible flank opening: White plays c4 and often fianchettoes, fighting for the centre from the side.',
    line: ['c4','e5','Nc3','Nf6','Nf3','Nc6','g3','d5','cxd5','Nxd5','Bg2','Nb6'],
    comments: { 0:'1.c4 — the English, controlling d5 from the flank.', 6:'3.g3 prepares the powerful fianchetto bishop.', 8:'...d5 hits back in the centre.', 11:'A flexible, strategic game — a reversed Sicilian in spirit.' } },
];

/* ---- Endgame trainers: play the position out against the engine ---- */
const ENDGAMES = [
  { id: 'kqk', name: 'King + Queen vs King', level: 'Essential',
    idea: 'The most important mate to know. Box the lone king toward an edge with your queen a knight\'s-move away (so you never stalemate it), then march your king up and mate on the edge. You play White.',
    fen: '4k3/8/8/8/8/8/8/3QK3 w - - 0 1', goal: 'White to mate the lone king' },
  { id: 'krk', name: 'King + Rook vs King', level: 'Essential',
    idea: 'Use the rook as a wall to cut the enemy king off, shrink its box rank by rank, and bring your king opposite to force mate on the edge. You play White.',
    fen: '4k3/8/8/8/8/8/8/3RK3 w - - 0 1', goal: 'White to mate the lone king' },
  { id: 'kpk', name: 'King + Pawn vs King', level: 'Key technique',
    idea: 'The foundation of pawn endings: get your king in front of its pawn and seize the opposition to escort it home. You play White.',
    fen: '8/8/8/4k3/8/4P3/4K3/8 w - - 0 1', goal: 'White to promote and win' },
  { id: 'luc', name: 'Lucena Position (R+P)', level: 'Advanced',
    idea: 'The most famous winning rook endgame. "Build a bridge" with your rook to shelter your king from checks and promote the pawn. You play White.',
    fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1', goal: 'White to win with the Lucena technique' },
];

/* ---- Tactics motifs (teaching text; link to puzzle themes) ---- */
const MOTIFS = [
  { id: 'fork', name: 'The Fork', theme: 'fork', text: 'One piece attacks two or more enemy pieces at once. Knights are the classic forkers because they hit pieces that can\'t defend each other. Always ask: can one of my pieces attack two targets in a single move?' },
  { id: 'pin', name: 'The Pin', theme: 'pin', text: 'A piece is pinned when moving it would expose a more valuable piece (or the king) behind it. An absolute pin is against the king — the pinned piece legally can\'t move. Pile attackers onto a pinned piece; it often can\'t run.' },
  { id: 'skewer', name: 'The Skewer', theme: 'skewer', text: 'A pin in reverse: the valuable piece is in front and must move, letting you capture the piece behind it. Bishops, rooks and queens skewer along lines.' },
  { id: 'discovered', name: 'Discovered Attack', theme: 'discovered', text: 'Move one piece to unveil an attack from another behind it. A discovered check is devastating: the moving piece grabs material "for free" while the king must answer the check.' },
  { id: 'backrank', name: 'Back-Rank Mate', theme: 'backrank', text: 'A king trapped on its back rank by its own pawns can be mated by a rook or queen arriving on that rank. Give your king luft (an escape square) — and hunt for it in your opponent\'s camp.' },
  { id: 'deflection', name: 'Deflection & Decoy', theme: 'deflection', text: 'Force a defending piece away from its job (deflection) or lure a piece to a bad square (decoy). Overworked defenders are prime targets.' },
];

/* ---- Curated puzzles (solver to move; solutions in SAN, verified) ---- */
const PUZZLES = [
  { id: 'c1', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', rating: 600, theme: 'backrank', hint: 'The back rank is open.', solution: ['Ra8#'] },
  { id: 'c2', fen: '8/8/8/8/8/5k2/q7/7K b - - 0 1', rating: 650, theme: 'mate', hint: 'Bring the queen next to the king — your own king guards it.', solution: ['Qg2#'] },
  { id: 'c3', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', rating: 900, theme: 'fork', hint: 'A knight can jump into the heart of Black\'s camp.', solution: ['Ng5'] },
  { id: 'c4', fen: '6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1', rating: 950, theme: 'backrank', hint: 'The 8th rank is undefended.', solution: ['Qd8#'] },
  { id: 'c5', fen: 'r3k2r/ppp2ppp/2n5/2bqp3/8/2P2N2/PP1P1PPP/RNBQ1RK1 w kq - 0 1', rating: 1200, theme: 'fork', hint: 'Can a knight hit queen and king together?', solution: ['Nxe5', 'Nxe5', 'd4'] },
  { id: 'c6', fen: '6k1/pp3ppp/8/8/8/8/PP1q1PPP/3R2K1 b - - 0 1', rating: 1000, theme: 'deflection', hint: 'The rook is loose.', solution: ['Qxd1+'] },
];

/* ---- Famous games (real, historical; moves are public fact) ---- */
const GAMES = [
  { id: 'opera', white: 'Paul Morphy', black: 'Duke of Brunswick & Count Isouard', event: 'Paris Opera', year: 1858, result: '1-0',
    summary: 'The most famous teaching game ever played. Morphy develops every piece with tempo and sacrifices material to open lines, finishing with a model back-rank mate.',
    line: ['e4','e5','Nf3','d6','d4','Bg4','dxe5','Bxf3','Qxf3','dxe5','Bc4','Nf6','Qb3','Qe7','Nc3','c6','Bg5','b5','Nxb5','cxb5','Bxb5+','Nbd7','O-O-O','Rd8','Rxd7','Rxd7','Rd1','Qe6','Bxd7+','Nxd7','Qb8+','Nxb8','Rd8#'],
    comments: { 5:'...Bg4 pins the knight but neglects development — Morphy punishes every slow move.', 16:'9.Bg5 piles pressure on the pinned knight.', 18:'10.Nxb5! Morphy sacrifices to rip the position open.', 24:'13.Rxd7! a second sacrifice to strip the defenders.', 30:'16.Qb8+!! a queen sacrifice to force the finish.', 32:'17.Rd8# — a textbook back-rank mate. Every white piece worked.' } },
  { id: 'immortal', white: 'Adolf Anderssen', black: 'Lionel Kieseritzky', event: 'London', year: 1851, result: '1-0',
    summary: 'The "Immortal Game." Anderssen gives up a bishop, both rooks and the queen, and mates with his three remaining minor pieces — the spirit of Romantic chess.',
    line: ['e4','e5','f4','exf4','Bc4','Qh4+','Kf1','b5','Bxb5','Nf6','Nf3','Qh6','d3','Nh5','Nh4','Qg5','Nf5','c6','g4','Nf6','Rg1','cxb5','h4','Qg6','h5','Qg5','Qf3','Ng8','Bxf4','Qf6','Nc3','Bc5','Nd5','Qxb2','Bd6','Bxg1','e5','Qxa1+','Ke2','Na6','Nxg7+','Kd8','Qf6+','Nxf6','Be7#'],
    comments: { 5:'...Qh4+ the Romantic era loved early queen raids.', 18:'10.g4!? Anderssen ignores threats and attacks.', 34:'18.Bd6!! offering a rook to deflect the defenders.', 42:'22.Qf6+!! a queen sacrifice to clear g7.', 44:'23.Be7# — mate with bishop and two knights after giving up almost everything.' } },
  { id: 'legall', white: 'De Légal', black: 'Saint Brie', event: 'Paris', year: 1750, result: '1-0',
    summary: "Légal's Mate — the original 'the knight is pinned, but is it really?' trap. A short, sharp lesson in greedy pinning.",
    line: ['e4','e5','Nf3','d6','Bc4','Bg4','Nc3','g6','Nxe5','Bxd1','Bxf7+','Ke7','Nd5#'],
    comments: { 5:'...Bg4 pins the f3 knight to the queen.', 8:'5.Nxe5!! White ignores the pin — mate is in the air.', 10:'6.Bxf7+! drags the king out.', 12:'7.Nd5# — Légal\'s Mate. The sacrificed queen forced mate.' } },
];

root.CONTENT = { BOTS, OPENINGS, ENDGAMES, MOTIFS, PUZZLES, GAMES };
})(window);
