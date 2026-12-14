/* NEXUS — tactical motifs (teaching), endgame drills, and verified example boards.
   Example FENs/lines are checked by the validator. window.CONTENT */
(function (root) {
'use strict';

const MOTIFS = [
  { id: 'fork', name: 'Fork', icon: 'swords',
    what: 'One piece attacks two or more enemy targets at once. The opponent can only save one — you win the other.',
    spot: 'Look for knights near the enemy king and queen, and for pawns that can hit two pieces. Royal forks (king + queen) are the most common winning pattern.',
    tip: 'Knights are the great forkers because their attack can’t be blocked. Before every move, ask: “Can any of my pieces hit two things?”',
    example: { fen: '4k3/8/q7/3N4/8/8/8/4K3 w - - 0 1', line: ['Nc7+'], note: 'Nc7+ forks the king on e8 and the queen on a6. The king must move, then Nxa6 wins the queen.' } },
  { id: 'pin', name: 'Pin', icon: 'pin',
    what: 'A piece cannot move because doing so would expose a more valuable piece behind it (an absolute pin is against the king).',
    spot: 'Line up bishops, rooks and the queen against enemy pieces that shield the king or queen. Pinned pieces are weak — pile more attackers on them.',
    tip: 'A pinned piece is a frozen target. Attack it again with a pawn or another piece and win it.' },
  { id: 'skewer', name: 'Skewer', icon: 'target',
    what: 'Like a pin in reverse: a valuable piece is attacked and, when it moves, a lesser piece behind it is captured.',
    spot: 'Checks that put the king on the same line as the queen or a rook often win material by skewer.',
    tip: 'Give check along a rank, file or diagonal so that the king must step aside and expose the piece behind it.' },
  { id: 'discovered', name: 'Discovered Attack', icon: 'bolt',
    what: 'Moving one piece uncovers an attack from a piece behind it. A discovered check is especially powerful — the moving piece can grab material “for free”.',
    spot: 'Look for your own pieces standing in front of your rooks, bishops and queen, aimed at enemy targets.',
    tip: 'A discovered check with a capture or a double attack is often decisive — the opponent must answer the check first.' },
  { id: 'deflection', name: 'Deflection', icon: 'arrowRight',
    what: 'Force an enemy piece away from an important defensive duty, then exploit the square or piece it was guarding.',
    spot: 'Identify what each enemy piece is defending (the back rank, a key square, a mating net), then attack the defender.',
    tip: 'Ask “what is this piece guarding?” — then chase or capture it to collapse the defence.' },
  { id: 'attraction', name: 'Attraction (Decoy)', icon: 'bulb',
    what: 'Lure an enemy piece — often the king — onto a bad square with a sacrifice, then hit it with a fork, skewer or mate.',
    spot: 'Sacrifices that drag the king into the open or onto a forking square are classic decoys.',
    tip: 'A check or capture that forces the king onto a geometric line can set up a winning follow-up.' },
  { id: 'backrank', name: 'Back-Rank Mate', icon: 'check',
    what: 'A king trapped behind its own unmoved pawns is mated by a rook or queen arriving on the back rank.',
    spot: 'Whenever the enemy king has no luft (escape square) and the back rank is weak, look for a rook or queen infiltration.',
    tip: 'Always give your own king luft (a pawn move like h3) to avoid being on the receiving end.',
    example: { fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', line: ['Ra8#'], note: 'With the king boxed in by its own pawns, Ra8 is checkmate on the back rank.' } },
  { id: 'sacrifice', name: 'Sacrifice', icon: 'fire',
    what: 'Give up material to gain something greater: a mating attack, a decisive initiative, or a winning endgame.',
    spot: 'Sacrifices thrive when the enemy king is exposed or the defenders are overloaded. Calculate the forcing follow-up to the end.',
    tip: 'A sound sacrifice is backed by concrete calculation — count the forcing moves, not just the pretty idea.' },
];

/* Endgames to practise out against the engine. FENs are legal start positions. */
const ENDGAMES = [
  { id: 'kqk', name: 'King + Queen vs King', level: 'Essential', fen: '8/8/8/4k3/8/8/4Q3/4K3 w - - 0 1', side: 'w',
    idea: 'Box the lone king toward the edge with the queen a knight’s-move away, bring your king up, then deliver mate. Avoid stalemate!',
    steps: ['Drive the king to the edge using the queen (keep a knight’s-move distance to avoid stalemate).', 'March your own king to support.', 'Deliver checkmate on the edge.'] },
  { id: 'krk', name: 'King + Rook vs King', level: 'Essential', fen: '8/8/8/4k3/8/8/4R3/4K3 w - - 0 1', side: 'w',
    idea: 'Use the rook to cut the king off, then “box” it to the edge with king-and-rook coordination (the opposition matters).',
    steps: ['Cut the king off along a rank or file with the rook.', 'Use your king to take the opposition and shrink the box.', 'Mate on the edge.'] },
  { id: 'kpk', name: 'King + Pawn vs King', level: 'Essential', fen: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1', side: 'w',
    idea: 'The key is the opposition and the “key squares” in front of the pawn. If your king reaches a key square, the pawn promotes.',
    steps: ['Advance the king in front of the pawn, not the pawn first.', 'Seize the opposition to force the enemy king aside.', 'Escort the pawn to promotion.'] },
  { id: 'lucena', name: 'The Lucena Position', level: 'Rook endgame', fen: '2K5/2P1k3/8/8/8/8/5R2/6r1 w - - 0 1', side: 'w',
    idea: 'The most important winning rook endgame. Use the “building a bridge” technique to shelter your king from checks and promote the pawn.',
    steps: ['Get your king out in front of the pawn.', 'Build a bridge: place the rook on the fourth rank to block checks.', 'Promote the pawn behind the shield.'] },
  { id: 'philidor', name: 'The Philidor Position', level: 'Rook endgame (draw)', fen: '8/8/8/4k3/4P3/8/5r2/4K2R b - - 0 1', side: 'b',
    idea: 'The key drawing technique in rook endgames. Keep your rook on the third rank until the pawn advances, then check from behind.',
    steps: ['Defend passively with the rook on the third rank.', 'When the pawn reaches the sixth, swing the rook behind to give endless checks.', 'Hold the draw.'] },
];

root.CONTENT = { MOTIFS, ENDGAMES };
root.motifById = id => MOTIFS.find(m => m.id === id);
root.endgameById = id => ENDGAMES.find(e => e.id === id);
})(window);
