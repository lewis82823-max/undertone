/* NEXUS — opening encyclopedia. Move lines are standard, well-known theory.
   window.OPENINGS : [{ id,name,eco,family,side,pop, idea, line:[san],
     plans:{white,black}, mistakes:[], traps:[{name,line,note}], concepts:[],
     levels:{beginner,intermediate,advanced}, responses:[], variations:[{name,eco,line,note}],
     quiz:[{fen?,line,q,options,answer,explain}] }] */
(function (root) {
'use strict';
const O = [
  {
    id: 'italian', name: 'Italian Game', eco: 'C50–C54', family: '1.e4 e5', side: 'white', pop: 5,
    idea: 'Develop the bishop to c4, eyeing f7, and fight for the centre with a classical, principled setup. One of the oldest and most instructive openings.',
    line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'],
    plans: { white: 'Play c3 and d4 to build a big centre; castle early; aim pieces at f7 and the kingside. In the quiet Giuoco Pianissimo, manoeuvre with d3, Nbd2, Nf1–g3.', black: 'Mirror development, strike with ...d5 or ...d6 and ...Nf6, and contest the centre. Watch the f7 square and the b1–h7 diagonal.' },
    mistakes: ['Grabbing the e4 pawn too early and falling behind in development.', 'Allowing a quick d4 break without preparing ...d6 or ...exd4.', 'Leaving f7 under-defended after castling short.'],
    traps: [{ name: 'Blackburne–Shilling trap', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4', 'Nxe5', 'Qg5', 'Nxf7', 'Qxg2', 'Rf1', 'Qxe4+', 'Be2', 'Nf3#'], note: 'A famous swindle — White grabs on e5/f7 and gets mated. Instead of 5.Nxe5, 5.Nxd4 or 5.O-O keeps a clear edge.' }],
    concepts: ['Rapid development', 'Central pawn breaks (c3–d4)', 'The weak f7 square', 'Piece coordination toward the king'],
    levels: {
      beginner: 'Get your pieces out fast: knights before bishops, bishop to c4, then castle. The whole opening is about healthy development and eyeing f7.',
      intermediate: 'Choose a structure: the aggressive c3–d4 Italian or the slow Giuoco Pianissimo with d3. Both are sound; pick the one that suits your style.',
      advanced: 'Modern practice favours d3 lines with a later d4 once pieces are ideally placed. Understand the Nf1–g3 regrouping and the typical kingside expansion with h3, a4.',
    },
    responses: ['After 3...Bc5, the main try is 4.c3 preparing d4.', 'The Two Knights (3...Nf6) leads to sharper play with 4.Ng5.'],
    variations: [
      { name: 'Giuoco Piano (main)', eco: 'C53', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4', 'cxd4', 'Bb4+'], note: 'The classical centre battle.' },
      { name: 'Giuoco Pianissimo', eco: 'C50', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'Nf6', 'O-O', 'd6', 'c3', 'O-O'], note: 'Slow manoeuvring; very popular at elite level.' },
      { name: 'Two Knights Defence', eco: 'C55', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Na5'], note: 'Black invites complications for active piece play.' },
      { name: 'Evans Gambit', eco: 'C52', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4', 'Bxb4', 'c3', 'Ba5', 'd4'], note: 'A romantic gambit: sacrifice a pawn for a huge centre and initiative.' },
    ],
    quiz: [
      { line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], q: 'White just played Bc4. What square is this bishop targeting?', options: ['f7', 'h7', 'd5', 'a6'], answer: 0, explain: 'The bishop on c4 bears down on f7 — Black’s most vulnerable point early on.' },
      { line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'], q: 'Which pawn break is central to White’s main plan?', options: ['f4', 'c3 then d4', 'g4', 'b4 only'], answer: 1, explain: 'c3 supports the d4 break, challenging Black’s centre and opening lines.' },
    ],
  },
  {
    id: 'ruylopez', name: 'Ruy López (Spanish)', eco: 'C60–C99', family: '1.e4 e5', side: 'white', pop: 5,
    idea: 'Pressure the knight that defends e5 with Bb5. A deep, strategic battle for the centre that has been analysed for centuries.',
    line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O'],
    plans: { white: 'Build the big centre with c3 and d4, reroute the knight via Nbd2–f1–g3, and press on the kingside. The bishop on b3 eyes f7.', black: 'Solidify with ...d6 and ...Na5 hitting the bishop, or counter in the centre with ...d5 (Marshall). The ...c5 break fights for space.' },
    mistakes: ['Playing ...b5 and ...Na5 without a follow-up, leaving the knight offside.', 'Releasing central tension too early with ...exd4.', 'Forgetting the Noah’s Ark trap pattern that can trap the b3 bishop.'],
    traps: [{ name: 'Noah’s Ark trap', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'd6', 'd4', 'b5', 'Bb3', 'Nxd4', 'Nxd4', 'exd4', 'Qxd4', 'c5', 'Qd5', 'Be6', 'Qc6+', 'Bd7', 'Qd5', 'c4'], note: 'Black’s queenside pawns roll forward and trap the light-squared bishop. White must avoid grabbing the d4 pawn carelessly.' }],
    concepts: ['Pawn-chain play', 'Knight manoeuvres (Nbd2–f1–g3)', 'Central tension', 'Long-term kingside pressure'],
    levels: {
      beginner: 'Bb5 pins pressure on the knight defending e5. After ...a6 you usually retreat to a4, keeping the tension. Castle and develop naturally.',
      intermediate: 'Learn the Closed main line (the Chigorin/Breyer setups). The key idea is the slow Nbd2–f1–g3 regrouping and a timely d4.',
      advanced: 'Understand the Marshall Attack (...d5 gambit) and the anti-Marshall tries (a4, d3, h3). Deep theory, but the strategic themes repeat.',
    },
    responses: ['The Berlin Defence (3...Nf6) is a rock-solid equaliser popular at the top.', 'The Open Spanish (5...Nxe4) gives Black active piece play.'],
    variations: [
      { name: 'Closed (Chigorin)', eco: 'C98', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O', 'h3', 'Na5', 'Bc2', 'c5', 'd4'], note: 'The classical main line.' },
      { name: 'Berlin Defence', eco: 'C65', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6', 'O-O', 'Nxe4', 'd4', 'Nd6', 'Bxc6', 'dxc6', 'dxe5', 'Nf5', 'Qxd8+', 'Kxd8'], note: 'The famous “Berlin Wall” endgame.' },
      { name: 'Marshall Attack', eco: 'C89', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'O-O', 'c3', 'd5'], note: 'A sharp pawn sacrifice for a dangerous attack.' },
      { name: 'Exchange Variation', eco: 'C68', line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'O-O', 'f6', 'd4'], note: 'White trades into a structure with a healthier pawn majority.' },
    ],
    quiz: [
      { line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'], q: 'Why is 3.Bb5 strong?', options: ['It attacks e5 directly', 'It pressures the knight defending e5', 'It threatens mate', 'It wins a pawn'], answer: 1, explain: 'The bishop pins pressure on the c6-knight, which defends the e5 pawn — a slow but lasting squeeze.' },
    ],
  },
  {
    id: 'sicilian', name: 'Sicilian Defence', eco: 'B20–B99', family: '1.e4 c5', side: 'black', pop: 5,
    idea: 'Black’s most ambitious answer to 1.e4. The ...c5 pawn fights for d4 asymmetrically, creating imbalanced, double-edged positions where Black plays for a win.',
    line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'],
    plans: { white: 'Open Sicilian: seize space, often castle queenside and launch a pawn storm (f3, g4, h4). Or choose quieter Anti-Sicilians (c3, Closed).', black: 'Use the half-open c-file for counterplay, expand on the queenside with ...b5/...a6, and exploit the d5 and c4 squares. In the Najdorf, keep maximum flexibility.' },
    mistakes: ['Playing slowly and letting White’s attack arrive first in opposite-castling lines.', 'Neglecting the d5 square.', 'Opening the position while behind in development.'],
    traps: [{ name: 'Magnus Smith trap', line: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6', 'Nxc6', 'bxc6', 'e5'], note: 'Premature ...g6 setups can run into a quick e5 breaking Black’s structure — accuracy in move order matters.' }],
    concepts: ['Asymmetry and imbalance', 'The half-open c-file', 'Opposite-side castling attacks', 'Control of d5'],
    levels: {
      beginner: '1...c5 avoids symmetrical e-pawn play and fights for the win. If it feels sharp, start with a simpler setup like the Kan (...a6, ...e6).',
      intermediate: 'Pick one main system — Najdorf, Taimanov, or Accelerated Dragon — and learn its plans deeply rather than memorising every sideline.',
      advanced: 'Master the typical pawn storms and piece sacrifices in opposite-castling positions; understand when ...d5 or ...b5 breaks are timely.',
    },
    responses: ['The Najdorf (5...a6) is the most celebrated variation.', 'The Dragon (...g6, ...Bg7) leads to razor-sharp opposite-castling battles.'],
    variations: [
      { name: 'Najdorf', eco: 'B90', line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'], note: 'The flexible main line, favoured by Fischer and Kasparov.' },
      { name: 'Dragon', eco: 'B70', line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'], note: 'Black fianchettoes and races on the queenside.' },
      { name: 'Taimanov', eco: 'B46', line: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6', 'Nc3', 'a6'], note: 'Flexible, low-theory piece play.' },
      { name: 'Closed Sicilian', eco: 'B23', line: ['e4', 'c5', 'Nc3', 'Nc6', 'g3', 'g6', 'Bg2', 'Bg7', 'd3', 'd6'], note: 'White avoids the open lines and plays a King’s-Indian-style attack.' },
      { name: 'Alapin (c3)', eco: 'B22', line: ['e4', 'c5', 'c3', 'Nf6', 'e5', 'Nd5', 'd4', 'cxd4', 'Nf3'], note: 'A solid anti-Sicilian building a big centre.' },
    ],
    quiz: [
      { line: ['e4', 'c5'], q: 'What is the main point of 1...c5?', options: ['Quick kingside attack', 'Fight for d4 asymmetrically and play for a win', 'Trade queens', 'Defend passively'], answer: 1, explain: 'The Sicilian fights the centre from the side, creating imbalance and winning chances for Black.' },
    ],
  },
  {
    id: 'french', name: 'French Defence', eco: 'C00–C19', family: '1.e4 e6', side: 'black', pop: 4,
    idea: 'Solid and strategic: Black challenges the centre with ...d5 behind ...e6, accepting a slightly passive light-squared bishop in return for a rock-solid structure and counterplay.',
    line: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4'],
    plans: { white: 'Gain space with e5 (Advance) or keep tension; attack on the kingside. In the Winawer, use the bishop pair and central majority.', black: 'Undermine the pawn chain with ...c5 and ...f6; activate the problem light-squared bishop; exploit the c-file.' },
    mistakes: ['Leaving the c8-bishop permanently boxed in.', 'Allowing White a free kingside attack without ...c5 counterplay.', 'Mis-timing the ...f6 break and opening lines toward your own king.'],
    traps: [{ name: 'La Bourdonnais / f6 pitfalls', line: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6', 'Nf3', 'Qb6', 'Bd3', 'cxd4', 'cxd4', 'Bd7'], note: 'In the Advance, grabbing the d4 pawn with 7...Nxd4 can run into tactics on the long diagonal; develop first.' }],
    concepts: ['Pawn chains and their bases', 'The “bad” bishop problem', 'Break moves ...c5 and ...f6', 'Space vs solidity'],
    levels: {
      beginner: 'Answer 1.e4 with ...e6 then ...d5. It’s very solid. Your main job is to free the light-squared bishop and break with ...c5.',
      intermediate: 'Know the four main structures: Advance, Tarrasch, Classical, and Winawer. Each has a different plan for the bishop and the breaks.',
      advanced: 'In the Winawer, balance the doubled c-pawns and bishop pair against dynamic kingside play; precise move orders decide the fight.',
    },
    responses: ['The Advance (3.e5) grabs space.', 'The Tarrasch (3.Nd2) sidesteps the pin and keeps flexibility.'],
    variations: [
      { name: 'Winawer', eco: 'C18', line: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4', 'e5', 'c5', 'a3', 'Bxc3+', 'bxc3', 'Ne7'], note: 'Sharp, imbalanced main line.' },
      { name: 'Advance', eco: 'C02', line: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6', 'Nf3', 'Qb6'], note: 'White grabs space; Black hits the base with ...c5.' },
      { name: 'Tarrasch', eco: 'C03', line: ['e4', 'e6', 'd4', 'd5', 'Nd2', 'c5', 'exd5', 'exd5', 'Ngf3'], note: 'Flexible and popular.' },
      { name: 'Classical', eco: 'C11', line: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6', 'e5', 'Nfd7', 'f4', 'c5'], note: 'Rich strategic middlegames.' },
    ],
    quiz: [
      { line: ['e4', 'e6', 'd4', 'd5', 'e5'], q: 'Which break challenges White’s pawn chain base?', options: ['...f6 only', '...c5', '...g5', '...b5'], answer: 1, explain: 'The chain d4–e5 has its base on d4; ...c5 attacks that base and is the French’s thematic break.' },
    ],
  },
  {
    id: 'carokann', name: 'Caro-Kann Defence', eco: 'B10–B19', family: '1.e4 c6', side: 'black', pop: 4,
    idea: 'Solid like the French but without boxing in the light-squared bishop. Black plays ...c6 and ...d5, developing the c8-bishop actively before ...e6.',
    line: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'],
    plans: { white: 'Choose between the space-grabbing Advance, the solid Exchange, or the main Classical lines; aim for a lasting space edge and kingside play.', black: 'Develop the bishop to f5 or g4 before ...e6, reach a sound structure, and aim for the ...c5 break and good endgames.' },
    mistakes: ['Playing ...Bf5 into h4–h5 nets that harass the bishop (in some lines).', 'Being too passive and never achieving ...c5.', 'Trading the good bishop without compensation.'],
    traps: [{ name: 'Classical h-pawn hunt', line: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5', 'Ng3', 'Bg6', 'h4', 'h6', 'Nf3', 'Nd7', 'h5', 'Bh7', 'Bd3', 'Bxd3', 'Qxd3'], note: 'White gains space kicking the bishop; Black must insert ...h6 so the bishop keeps the h7 retreat.' }],
    concepts: ['Active development of the c8-bishop', 'Solid pawn structure', 'Endgame soundness', 'The ...c5 freeing break'],
    levels: {
      beginner: 'Play 1...c6 and 2...d5. Unlike the French, you get your light-squared bishop out to f5 before ...e6 — no bad bishop problems.',
      intermediate: 'Learn the Classical (3.Nc3 dxe4 4.Nxe4 Bf5) and how to meet the Advance (3.e5 Bf5). Remember ...h6 to keep the bishop safe.',
      advanced: 'Understand the Caruana/Carlsen-era ...Nd7 and ...Ngf6 structures and the quiet positional battles with minority attacks.',
    },
    responses: ['The Advance (3.e5 Bf5) is the critical test today.', 'The Exchange (3.exd5 cxd5) keeps things simple and symmetrical.'],
    variations: [
      { name: 'Classical', eco: 'B18', line: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5', 'Ng3', 'Bg6', 'h4', 'h6'], note: 'The main, trusted line.' },
      { name: 'Advance', eco: 'B12', line: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'Nf3', 'e6', 'Be2', 'c5'], note: 'Black gets the bishop out before ...e6.' },
      { name: 'Exchange', eco: 'B13', line: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'Bd3', 'Nc6', 'c3', 'Nf6'], note: 'Simple Carlsbad-type structure.' },
      { name: 'Panov–Botvinnik Attack', eco: 'B14', line: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'c4', 'Nf6', 'Nc3', 'e6'], note: 'White gets an IQP with active pieces.' },
    ],
    quiz: [
      { line: ['e4', 'c6', 'd4', 'd5'], q: 'What is the Caro-Kann’s advantage over the French?', options: ['It wins a pawn', 'The light-squared bishop is not blocked in', 'It attacks f2', 'It avoids all theory'], answer: 1, explain: 'By delaying ...e6, Black develops the c8-bishop actively, avoiding the French’s “bad bishop”.' },
    ],
  },
  {
    id: 'queensgambit', name: "Queen's Gambit", eco: 'D06–D69', family: '1.d4 d5', side: 'white', pop: 5,
    idea: 'Offer the c-pawn to deflect Black’s d5 pawn and dominate the centre. Not a true gambit — the pawn is usually regained. The backbone of classical 1.d4 play.',
    line: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3'],
    plans: { white: 'Pressure d5, play for the minority attack (b4–b5) on the queenside, or the central e4 break; use the open c-file.', black: 'Choose the solid Declined (QGD) or the active Accepted (QGA); aim for the freeing ...c5 or ...dxc4 and ...c5 breaks.' },
    mistakes: ['Trying to hold the c4 pawn in the QGA — it usually can’t be kept.', 'Neglecting development to grab material.', 'Letting White execute the minority attack unopposed.'],
    traps: [{ name: 'Elephant / early ...dxc4 greed', line: ['d4', 'd5', 'c4', 'dxc4', 'e3', 'b5', 'a4', 'c6', 'axb5', 'cxb5', 'Qf3'], note: 'Trying to cling to the extra pawn with ...b5 loses material to a4 and Qf3 hitting the rook/pawns. Give the pawn back and develop.' }],
    concepts: ['Central control', 'The minority attack', 'Isolated queen’s pawn (IQP) play', 'The open c-file'],
    levels: {
      beginner: '1.d4 d5 2.c4 offers a pawn to win the centre. If Black takes (QGA), just develop — you’ll get the pawn back and a strong centre.',
      intermediate: 'In the QGD, learn the minority attack: push b4–b5 to create a weak c6 pawn. It’s one of chess’s most instructive plans.',
      advanced: 'Master IQP positions from both sides and the Carlsbad structure; the choice between e3 and the exchange on d5 shapes the whole game.',
    },
    responses: ['The QGD (2...e6) is the classical, super-solid choice.', 'The Slav (2...c6) keeps the bishop’s diagonal open.'],
    variations: [
      { name: 'QGD Orthodox', eco: 'D63', line: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3', 'Nbd7'], note: 'The classical main line.' },
      { name: 'QG Accepted', eco: 'D20', line: ['d4', 'd5', 'c4', 'dxc4', 'e4', 'e5', 'Nf3', 'exd4', 'Bxc4'], note: 'Black concedes the centre for piece activity.' },
      { name: 'Slav Defence', eco: 'D10', line: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4', 'a4', 'Bf5'], note: 'Solid and resilient.' },
      { name: 'Tarrasch Defence', eco: 'D32', line: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'c5', 'cxd5', 'exd5', 'Nf3', 'Nc6'], note: 'Black accepts an IQP for active pieces.' },
    ],
    quiz: [
      { line: ['d4', 'd5', 'c4'], q: 'Is the Queen’s Gambit a real pawn sacrifice?', options: ['Yes, permanently', 'No — the pawn is normally regained', 'Only against 1800+', 'It sacrifices a piece'], answer: 1, explain: 'White almost always regains the c4 pawn; the “gambit” deflects d5 to dominate the centre.' },
    ],
  },
  {
    id: 'kid', name: "King's Indian Defence", eco: 'E60–E99', family: '1.d4 Nf6', side: 'black', pop: 4,
    idea: 'Let White build a big pawn centre, then demolish it with a kingside pawn storm. A fighting, uncompromising defence that produces spectacular attacking games.',
    line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O', 'Be2', 'e5'],
    plans: { white: 'Expand on the queenside with c5 and b4; attack where you have space. In the Classical, play d5 and push the a/b pawns.', black: 'Close the centre with ...e5 against d5, then storm the kingside: ...f5–f4, ...g5–g4, piece lift via ...Nf6–h5 or rook lift. Race for the white king.' },
    mistakes: ['Opening the centre while planning a kingside attack (it helps White).', 'Being too slow with the ...f5 break.', 'Allowing White’s queenside break to crash through first.'],
    traps: [{ name: 'Classical pawn-storm race', line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O', 'Be2', 'e5', 'O-O', 'Nc6', 'd5', 'Ne7'], note: 'Both sides attack on opposite wings. Black must not delay ...Ne7 and ...f5, or White’s queenside play arrives first.' }],
    concepts: ['Opposite-wing attacks', 'Closed centres', 'Pawn storms (...f5–f4, ...g5–g4)', 'Piece sacrifices to open the king'],
    levels: {
      beginner: 'A great “one setup fits all” opening: ...Nf6, ...g6, ...Bg7, ...d6, ...O-O, ...e5. You let White have the centre and then attack.',
      intermediate: 'Learn the Classical main line and the ...f5 plan. Know when to close with ...e5xd4 or keep the centre locked.',
      advanced: 'It’s a race: calculate your kingside storm against White’s queenside break precisely. Understand the Bayonet (9.b4) and Sämisch setups.',
    },
    responses: ['The Classical (Be2, Nf3) is the principled main line.', 'The Sämisch (f3) builds a rock-solid centre.'],
    variations: [
      { name: 'Classical Mar del Plata', eco: 'E97', line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O', 'Be2', 'e5', 'O-O', 'Nc6', 'd5', 'Ne7'], note: 'The thematic opposite-wing race.' },
      { name: 'Sämisch', eco: 'E80', line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'f3', 'O-O', 'Be3', 'e5'], note: 'White over-protects e4 and castles long.' },
      { name: 'Fianchetto', eco: 'E69', line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'Nf3', 'd6', 'g3', 'O-O', 'Bg2', 'Nbd7'], note: 'White plays positionally with g3.' },
    ],
    quiz: [
      { line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O', 'Be2', 'e5', 'O-O', 'Nc6', 'd5'], q: 'White closed the centre with d5. Where should Black attack?', options: ['Queenside', 'Kingside with ...f5', 'The centre again', 'Trade everything'], answer: 1, explain: 'With the centre closed, Black storms the kingside — ...Ne7, ...f5, ...g5 — toward White’s king.' },
    ],
  },
  {
    id: 'nimzo', name: 'Nimzo-Indian Defence', eco: 'E20–E59', family: '1.d4 Nf6', side: 'black', pop: 5,
    idea: 'Pin the c3-knight with ...Bb4 to fight for e4 and inflict doubled pawns. One of the most respected, strategically rich defences to 1.d4.',
    line: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'],
    plans: { white: 'Use the bishop pair after ...Bxc3; build a big centre with e3, Bd3, Ne2, f3–e4; or play Qc2 to avoid the doubled pawns.', black: 'Trade the bishop for the knight to double White’s c-pawns, then blockade on the light squares (...c5, ...b6, ...Ba6, ...Ne4).' },
    mistakes: ['Giving up the bishop for the knight without a structural reason.', 'Letting White achieve a clean e4 without a fight.', 'Ignoring the key c4/d5 light squares.'],
    traps: [{ name: 'Doubled-pawn blockade mis-step', line: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'e3', 'c5', 'Bd3', 'Nc6', 'Nf3', 'Bxc3+', 'bxc3', 'd6'], note: 'Black trades on c3 and blockades; playing ...d5 instead of ...d6 here can free White’s doubled pawns with cxd5.' }],
    concepts: ['The pin on c3', 'Doubled pawns: weakness vs the bishop pair', 'Control of e4', 'Light-square blockade'],
    levels: {
      beginner: 'Pin the knight with 3...Bb4. If White allows, trade on c3 to double the pawns. A very logical, principled opening.',
      intermediate: 'Learn the Rubinstein (4.e3) and Classical (4.Qc2). The battle is bishop pair vs doubled pawns — a model strategic theme.',
      advanced: 'Understand when to keep or release the tension on c3, and the typical ...c5/...d5 and ...b6/...Ba6 structures against White’s centre.',
    },
    responses: ['4.e3 (Rubinstein) is the most flexible main line.', '4.Qc2 (Classical) avoids doubled pawns and keeps the bishop pair.'],
    variations: [
      { name: 'Rubinstein', eco: 'E46', line: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'e3', 'O-O', 'Bd3', 'd5', 'Nf3', 'c5'], note: 'The most popular modern main line.' },
      { name: 'Classical (Qc2)', eco: 'E32', line: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'Qc2', 'O-O', 'a3', 'Bxc3+', 'Qxc3'], note: 'White keeps a clean structure and the bishop pair.' },
      { name: 'Sämisch', eco: 'E25', line: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'a3', 'Bxc3+', 'bxc3', 'c5'], note: 'White grabs the bishop pair at the cost of structure.' },
    ],
    quiz: [
      { line: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'], q: 'What is the main strategic trade-off after ...Bxc3?', options: ['Black wins a pawn', 'Bishop pair for White vs doubled c-pawns', 'Black gets a free attack', 'Nothing changes'], answer: 1, explain: 'Black gives up a bishop to double White’s c-pawns — structure versus the bishop pair is the central debate.' },
    ],
  },
  {
    id: 'london', name: 'London System', eco: 'D02/A48', family: '1.d4', side: 'white', pop: 4,
    idea: 'A reliable, low-maintenance system: Bf4, e3, Bd3, c3, Nbd2. You develop the same way against almost anything and aim for a solid, flexible middlegame.',
    line: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nf3', 'c5', 'c3', 'Nc6', 'Nbd2', 'Bd6'],
    plans: { white: 'Complete the setup, trade off Black’s good bishop, then consider the e4 break or a kingside attack with Ne5, f4, Qf3–h3.', black: 'Challenge the dark-squared bishop with ...Bd6 or ...Qb6 hitting b2; break with ...c5 and ...cxd4; aim for ...e5.' },
    mistakes: ['Playing on autopilot and missing ...Qb6 hitting b2 and d4.', 'Allowing ...Bxf4 trade on Black’s terms.', 'Never finding an active plan (Ne5, e4).'],
    traps: [{ name: '...Qb6 double attack', line: ['d4', 'd5', 'Bf4', 'c5', 'e3', 'Qb6', 'Nc3', 'Qxb2', 'Nb5', 'Na6', 'Rb1', 'Qxa2', 'Ra1'], note: 'If White is careless, ...Qb6 hits b2 and d4 at once. Meet it with Qc1/Nc3 and don’t hang material.' }],
    concepts: ['System play (same setup vs many defences)', 'Trading the problem bishop', 'The e5 outpost and Ne5', 'The e4 break'],
    levels: {
      beginner: 'A perfect first 1.d4 opening: develop Bf4, e3, Bd3, Nf3, c3, Nbd2, O-O. Easy to learn, hard to beat.',
      intermediate: 'Don’t just shuffle — find a plan: Ne5 and a kingside build-up, or the central e4 break once you’re developed.',
      advanced: 'Learn the critical ...c5/...Qb6 and ...Bf5 setups and when to deviate with an early c4 to transpose to mainstream positions.',
    },
    responses: ['Against ...Bf5 systems, consider Nh4 or c4.', 'Against KID setups, the London’s Bf4/h3 structure is very solid.'],
    variations: [
      { name: 'Main setup', eco: 'D02', line: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nf3', 'Bd6', 'Bg3', 'O-O', 'Bd3'], note: 'The classic London structure.' },
      { name: 'vs King’s Indian', eco: 'A48', line: ['d4', 'Nf6', 'Bf4', 'g6', 'e3', 'Bg7', 'h3', 'O-O', 'Nf3', 'd6', 'Be2'], note: 'Solid against fianchetto setups.' },
    ],
    quiz: [
      { line: ['d4', 'd5', 'Bf4'], q: 'What makes the London System popular for club players?', options: ['It forces mate', 'A reliable setup that works against most defences', 'It wins a pawn', 'It needs no development'], answer: 1, explain: 'The London is a system — you play nearly the same healthy setup against almost anything, minimising memorisation.' },
    ],
  },
  {
    id: 'english', name: 'English Opening', eco: 'A10–A39', family: '1.c4', side: 'white', pop: 4,
    idea: 'A flexible flank opening. White stakes a claim on d5 from the side, often fianchettoes the king’s bishop, and keeps many transpositional options open.',
    line: ['c4', 'e5', 'Nc3', 'Nf6', 'Nf3', 'Nc6', 'g3', 'd5', 'cxd5', 'Nxd5', 'Bg2'],
    plans: { white: 'Pressure d5 and the long diagonal with Bg2; expand on the queenside with b4/Rb1; or transpose to Queen’s Gambit / Catalan structures.', black: 'Treat it like a reversed Sicilian (...e5), or play ...c5 symmetrical lines; contest the long diagonal and the d4/d5 squares.' },
    mistakes: ['Committing the centre too early and losing flexibility.', 'Ignoring the long diagonal pressure from Bg2.', 'Allowing a favourable transposition for the opponent.'],
    traps: [{ name: 'Reversed Dragon tempo', line: ['c4', 'e5', 'Nc3', 'Nf6', 'g3', 'd5', 'cxd5', 'Nxd5', 'Bg2', 'Nb6', 'Nf3', 'Nc6', 'O-O', 'Be7'], note: 'This is a Sicilian Dragon with colours reversed and an extra tempo for White — understand the plans rather than memorising.' }],
    concepts: ['Flank strategy', 'The long light-squared diagonal', 'Transpositions', 'Queenside expansion (b4)'],
    levels: {
      beginner: '1.c4 fights for d5 from the side. A simple plan: g3, Bg2, Nc3, Nf3, O-O, then expand with b4 — flexible and safe.',
      intermediate: 'Recognise transpositions into the QGD, Catalan, and reversed Sicilians; the English rewards good general understanding.',
      advanced: 'Master the symmetrical structures and the subtle move-order fights; the English is a favourite of positional world champions.',
    },
    responses: ['1...e5 leads to reversed Sicilian play.', '1...c5 (Symmetrical) keeps the balance and tests understanding.'],
    variations: [
      { name: 'Reversed Sicilian', eco: 'A20', line: ['c4', 'e5', 'Nc3', 'Nf6', 'Nf3', 'Nc6', 'g3', 'd5', 'cxd5', 'Nxd5'], note: 'A Sicilian a tempo up for White.' },
      { name: 'Symmetrical', eco: 'A30', line: ['c4', 'c5', 'Nf3', 'Nf6', 'g3', 'b6', 'Bg2', 'Bb7', 'O-O', 'e6'], note: 'Hypermodern manoeuvring.' },
    ],
    quiz: [
      { line: ['c4'], q: 'Which square does 1.c4 fight for?', options: ['e5', 'd5', 'f5', 'b5'], answer: 1, explain: 'The English stakes an early claim on the d5 square from the flank.' },
    ],
  },
  {
    id: 'scandinavian', name: 'Scandinavian Defence', eco: 'B01', family: '1.e4 d5', side: 'black', pop: 3,
    idea: 'Challenge e4 immediately with ...d5. After exd5, Black recaptures with the queen (and ...Qa5/...Qd6) or gambits with ...Nf6. Easy to learn, few sidelines.',
    line: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6', 'Nf3', 'c6'],
    plans: { white: 'Gain time harassing the black queen, build a classical centre with d4, develop smoothly and aim for a space edge.', black: 'Reach a Caro-Kann-like structure with ...c6, ...Bf5/...Bg4, ...e6; keep the queen safe and complete development.' },
    mistakes: ['Leaving the queen exposed to tempo-gaining moves.', 'Developing the bishop to f5 into a quick Ne5/Bd3.', 'Neglecting ...c6 to give the queen a retreat square.'],
    traps: [{ name: 'Tennison / queen chase', line: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qd8', 'd4', 'Nf6', 'Nf3', 'Bg4', 'h3', 'Bxf3', 'Qxf3', 'c6'], note: 'The 3...Qd8 retreat is passive but solid; just be ready for White’s fast development and extra space.' }],
    concepts: ['Early central challenge', 'Queen safety', 'Caro-Kann-like structures', 'Simple, repeatable development'],
    levels: {
      beginner: 'One of the easiest defences to learn: 1...d5, recapture with the queen, play ...Qa5, ...c6, ...Nf6, ...Bf5. Few variations to memorise.',
      intermediate: 'Choose ...Qa5 or the modern ...Qd6; both aim for a sound Caro-Kann-type position. Keep the queen out of tempo-loss trouble.',
      advanced: 'The ...Nf6 gambit lines (2...Nf6) give sharper, dynamic play; know the Portuguese/Icelandic gambit ideas.',
    },
    responses: ['2.exd5 Qxd5 3.Nc3 is the main line, gaining time.', 'Against 2...Nf6, 3.d4 or 3.c4 are principled.'],
    variations: [
      { name: 'Main (...Qa5)', eco: 'B01', line: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6', 'Nf3', 'c6', 'Bc4', 'Bf5'], note: 'Solid Caro-Kann-like play.' },
      { name: 'Modern (...Qd6)', eco: 'B01', line: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qd6', 'd4', 'Nf6', 'Nf3', 'a6'], note: 'Flexible queen placement.' },
    ],
    quiz: [
      { line: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3'], q: 'Why does White play 3.Nc3?', options: ['To win the queen', 'To gain a tempo by attacking the queen', 'To defend d5', 'To castle'], answer: 1, explain: 'Developing with tempo on the exposed black queen is White’s main plus in the Scandinavian.' },
    ],
  },
  {
    id: 'pirc', name: 'Pirc Defence', eco: 'B07–B09', family: '1.e4 d6', side: 'black', pop: 3,
    idea: 'A hypermodern defence: let White build the centre, fianchetto with ...g6/...Bg7, and counterattack it later with ...e5 or ...c5. Flexible but requires accuracy.',
    line: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Nf3', 'Bg7', 'Be2', 'O-O'],
    plans: { white: 'Grab space; the Austrian Attack (f4) aims for a direct kingside assault with e5. Or play solidly with Be2/Be3 and Qd2.', black: 'Strike the centre with ...e5 or ...c5 at the right moment; use the fianchettoed bishop’s pressure on the long diagonal.' },
    mistakes: ['Delaying the central counter-break too long and getting steamrolled.', 'Allowing the Austrian Attack’s e5 push under good conditions.', 'Passive piece placement without a clear break.'],
    traps: [{ name: 'Austrian Attack e5 break', line: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'f4', 'Bg7', 'Nf3', 'c5', 'dxc5', 'Qa5', 'Bd3', 'Qxc5'], note: 'Against 4.f4, counter immediately with ...c5; passivity invites a crushing e5 and f5 pawn storm.' }],
    concepts: ['Hypermodern counterattack', 'Fianchetto pressure', 'Timely central breaks (...e5/...c5)', 'Flexible move orders'],
    levels: {
      beginner: 'Fianchetto setup: ...d6, ...Nf6, ...g6, ...Bg7, ...O-O. You invite White’s centre and then hit back — but don’t wait too long.',
      intermediate: 'The critical test is the Austrian Attack (f4). Learn to counter with ...c5 and know the ...e5 timing.',
      advanced: 'Master the subtle move orders and the Modern/Pirc hybrids; precise counterplay is essential against aggressive White setups.',
    },
    responses: ['The Austrian Attack (4.f4) is the most aggressive try.', 'The Classical (Nf3, Be2) is solid and positional.'],
    variations: [
      { name: 'Austrian Attack', eco: 'B09', line: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'f4', 'Bg7', 'Nf3', 'O-O', 'Bd3', 'Nc6'], note: 'White throws pawns at the king.' },
      { name: 'Classical', eco: 'B08', line: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Nf3', 'Bg7', 'Be2', 'O-O', 'O-O', 'c6'], note: 'Calm, strategic lines.' },
    ],
    quiz: [
      { line: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6'], q: 'What is the Pirc’s core idea?', options: ['Occupy the centre with pawns', 'Let White build the centre, then counterattack it', 'Trade queens early', 'Attack f2 at once'], answer: 1, explain: 'It’s a hypermodern defence: concede the centre temporarily, then undermine it with piece pressure and ...e5/...c5.' },
    ],
  },
  {
    id: 'dutch', name: 'Dutch Defence', eco: 'A80–A99', family: '1.d4 f5', side: 'black', pop: 3,
    idea: 'Fight for e4 and the kingside from move one with ...f5. An aggressive, imbalanced defence that aims for attacking chances, especially in the Leningrad and Stonewall setups.',
    line: ['d4', 'f5', 'g3', 'Nf6', 'Bg2', 'e6', 'Nf3', 'Be7', 'O-O', 'O-O', 'c4', 'd6'],
    plans: { white: 'Fianchetto with g3/Bg2 to blunt the Dutch and pressure the long diagonal and e6/d5; probe the weakened light squares and the e5 hole.', black: 'Leningrad: fianchetto and play ...e5. Stonewall: ...d5, ...e6, ...f5, ...c6 with a kingside attack and the e4 outpost. Classical: ...e6, ...Be7, ...d6, ...e5.' },
    mistakes: ['Weakening the king with ...f5 and then neglecting development.', 'Allowing Qb3/Nh4 hitting the light-square weaknesses.', 'Never achieving the ...e5 or ...e4 breaks.'],
    traps: [{ name: 'Early Qh5+ / g4 tries', line: ['d4', 'f5', 'g3', 'Nf6', 'Bg2', 'g6', 'Nf3', 'Bg7', 'O-O', 'O-O', 'c4', 'd6', 'Nc3', 'Qe8'], note: 'The Leningrad’s ...Qe8–h5 re-route supports the ...e5 break and a kingside attack; mishandling the move order costs the initiative.' }],
    concepts: ['Kingside attacking chances', 'The e4 outpost (Stonewall)', 'Light-square weaknesses', 'Imbalanced pawn structures'],
    levels: {
      beginner: 'An aggressive answer to 1.d4: ...f5 grabs kingside space. The Leningrad (...g6, ...Bg7) is a natural, attacking way to start.',
      intermediate: 'Pick a system: Leningrad (fianchetto + ...e5), Stonewall (...d5, ...f5, outpost on e4), or Classical. Each has a clear plan.',
      advanced: 'Understand the light-square concessions and how to meet the g3 setups and the anti-Dutch gambits precisely.',
    },
    responses: ['The fianchetto g3 is White’s main, testing reply.', 'Anti-Dutch tries like 2.Bg5 or 2.Nc3 aim to exploit ...f5 quickly.'],
    variations: [
      { name: 'Leningrad', eco: 'A87', line: ['d4', 'f5', 'g3', 'Nf6', 'Bg2', 'g6', 'Nf3', 'Bg7', 'O-O', 'O-O', 'c4', 'd6'], note: 'King’s-Indian-style attacking setup.' },
      { name: 'Stonewall', eco: 'A90', line: ['d4', 'f5', 'g3', 'Nf6', 'Bg2', 'e6', 'Nf3', 'd5', 'O-O', 'Bd6', 'c4', 'c6'], note: 'The e4 outpost and kingside attack.' },
    ],
    quiz: [
      { line: ['d4', 'f5'], q: 'What does ...f5 immediately fight for?', options: ['The d4 square', 'Control of e4 and kingside space', 'A quick queen trade', 'The c-file'], answer: 1, explain: 'The Dutch stakes a claim on e4 and gains kingside space, aiming for attacking play.' },
    ],
  },
  {
    id: 'grunfeld', name: 'Grünfeld Defence', eco: 'D70–D99', family: '1.d4 Nf6', side: 'black', pop: 4,
    idea: 'A hypermodern masterpiece: invite White to build a big pawn centre with ...d5 and ...Nxd5, then blast it apart with ...c5, ...Bg7 pressure and piece activity.',
    line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5', 'e4', 'Nxc3', 'bxc3', 'Bg7'],
    plans: { white: 'Build and defend the big centre (d4/e4), aim for d5 or a kingside attack; use the bishop pair and space.', black: 'Attack the centre relentlessly with ...c5, ...Qa5, ...Bg4/...Nc6, and the long-diagonal bishop; provoke weaknesses and win the centre pawns.' },
    mistakes: ['Letting White consolidate the centre unchallenged.', 'Mis-timing ...c5 so it loses its punch.', 'Trading the g7-bishop, the Grünfeld’s best piece, without reason.'],
    traps: [{ name: 'Exchange centre-break', line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5', 'e4', 'Nxc3', 'bxc3', 'Bg7', 'Bc4', 'c5', 'Ne2', 'Nc6'], note: 'The thematic ...c5 and ...Nc6 hit d4; failing to pressure the centre immediately lets White’s pawns dominate.' }],
    concepts: ['Hypermodern centre destruction', 'The long-diagonal bishop', 'Dynamic piece activity', 'Central pawn majorities'],
    levels: {
      beginner: 'A bold defence: you let White build a huge centre and then tear it down with ...c5 and your fianchettoed bishop. Sharp but logical.',
      intermediate: 'Learn the Exchange Variation main lines and the ...c5/...Qa5 pressure. Keep the g7-bishop — it’s the soul of the opening.',
      advanced: 'Master the Russian System (Qb3) and the modern e4/Be3 setups; concrete calculation around the centre is essential.',
    },
    responses: ['The Exchange (cxd5 Nxd5 e4) is the critical main line.', 'The Russian System (Qb3) pressures Black’s centre pawn capture.'],
    variations: [
      { name: 'Exchange', eco: 'D85', line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5', 'e4', 'Nxc3', 'bxc3', 'Bg7', 'Nf3', 'c5'], note: 'The main battleground.' },
      { name: 'Russian System', eco: 'D97', line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'Nf3', 'Bg7', 'Qb3', 'dxc4', 'Qxc4', 'O-O'], note: 'White pressures the centre and recaptures on c4.' },
    ],
    quiz: [
      { line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5', 'e4', 'Nxc3', 'bxc3'], q: 'What is Black’s plan against White’s big centre?', options: ['Blockade and wait', 'Attack it with ...c5 and ...Bg7', 'Trade queens', 'Push ...e5 only'], answer: 1, explain: 'The Grünfeld destroys the centre with ...c5, piece pressure and the long-diagonal bishop.' },
    ],
  },
  {
    id: 'catalan', name: 'Catalan Opening', eco: 'E00–E09', family: '1.d4 + g3', side: 'white', pop: 4,
    idea: 'Combine the Queen’s Gambit with a kingside fianchetto. The g2-bishop exerts long-term pressure down the long diagonal, giving White a durable positional bind.',
    line: ['d4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2', 'Be7', 'Nf3', 'O-O', 'O-O', 'dxc4'],
    plans: { white: 'Regain the c4 pawn with Qc2/a4/Ne5, keep the long-diagonal bishop, and press on the queenside and centre with a lasting edge.', black: 'Either hold the extra pawn temporarily (Open Catalan) and return it for development, or stay solid (Closed) with ...c6 and ...b6 to free the bishop.' },
    mistakes: ['Trying to hold the c4 pawn too greedily and falling behind.', 'Leaving the c8-bishop passive in the Closed lines.', 'Allowing Ne5 and the bishop pressure to dominate the light squares.'],
    traps: [{ name: 'Open Catalan pawn-grab', line: ['d4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2', 'dxc4', 'Nf3', 'a6', 'O-O', 'b5', 'Ne5', 'Nd5', 'a4'], note: 'Clinging to the c4/b5 pawns runs into a4 and Ne5 hitting the loose queenside — return the pawn and develop.' }],
    concepts: ['The long-diagonal bishop', 'Queenside pressure', 'Pawn-for-development trade-offs', 'Positional bind'],
    levels: {
      beginner: 'Play the Queen’s Gambit but add g3 and Bg2. That bishop gives you pressure for the whole game with very little risk.',
      intermediate: 'Learn the Open (...dxc4) and Closed setups and how to recover the pawn with Qc2/a4/Ne5 while keeping the bind.',
      advanced: 'A favourite of Kramnik and Carlsen — master the subtle manoeuvring and the endgames where the g2-bishop shines.',
    },
    responses: ['The Open Catalan (...dxc4) is the critical test.', 'The Closed Catalan (...Be7, ...c6) is super-solid.'],
    variations: [
      { name: 'Open Catalan', eco: 'E04', line: ['d4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2', 'dxc4', 'Nf3', 'a6', 'O-O', 'Nc6'], note: 'Black grabs c4 and plans to return it.' },
      { name: 'Closed Catalan', eco: 'E08', line: ['d4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2', 'Be7', 'Nf3', 'O-O', 'O-O', 'c6'], note: 'Rock-solid, slow manoeuvring.' },
    ],
    quiz: [
      { line: ['d4', 'Nf6', 'c4', 'e6', 'g3'], q: 'Which piece defines the Catalan?', options: ['The knight on c3', 'The g2-bishop on the long diagonal', 'The queen on d1', 'The a1-rook'], answer: 1, explain: 'The fianchettoed g2-bishop gives White long-term pressure down the a8–h1 diagonal — the soul of the Catalan.' },
    ],
  },
  {
    id: 'kingsgambit', name: "King's Gambit", eco: 'C30–C39', family: '1.e4 e5', side: 'white', pop: 2,
    idea: 'A romantic attacking gambit: sacrifice the f-pawn to rip open the f-file and build a big centre for a direct assault on the black king. Risky but exhilarating.',
    line: ['e4', 'e5', 'f4', 'exf4', 'Nf3', 'g5', 'h4', 'g4', 'Ne5'],
    plans: { white: 'Open the f-file, grab the centre with d4, and attack rapidly before Black consolidates the extra pawn.', black: 'Return the pawn at the right moment for development and safety, or hold it with ...g5 and accept sharp defence; aim to blunt the attack and convert the material.' },
    mistakes: ['Over-extending the attack without development.', 'As Black, getting greedy and leaving the king in the centre.', 'Ignoring the weakened e1–h4 diagonal and g1–a7 lines.'],
    traps: [{ name: 'Muzio Gambit', line: ['e4', 'e5', 'f4', 'exf4', 'Nf3', 'g5', 'Bc4', 'g4', 'O-O', 'gxf3', 'Qxf3'], note: 'White sacrifices a whole knight for a raging attack on f7 — thrilling and dangerous if Black is unprepared.' }],
    concepts: ['Gambit play for initiative', 'The open f-file', 'Rapid development', 'King safety under fire'],
    levels: {
      beginner: 'A great way to learn attacking chess: give up a pawn to open lines and chase the king. Don’t worry about perfect play — learn the ideas.',
      intermediate: 'Understand when Black should return the pawn and how to keep your initiative with d4 and quick development.',
      advanced: 'Objectively Black can equalise with precise defence, so study the critical ...d5 and ...Be7 returns and the Fischer Defence.',
    },
    responses: ['The classical 3...g5 tries to hold the pawn.', 'The Falkbeer Counter-Gambit (2...d5) hits back in the centre.'],
    variations: [
      { name: 'King’s Gambit Accepted', eco: 'C37', line: ['e4', 'e5', 'f4', 'exf4', 'Nf3', 'g5', 'Bc4', 'Bg7', 'd4', 'd6'], note: 'Black holds f4 and develops.' },
      { name: 'Falkbeer Counter-Gambit', eco: 'C31', line: ['e4', 'e5', 'f4', 'd5', 'exd5', 'e4', 'd3', 'Nf6'], note: 'Black counters in the centre instead of grabbing f4.' },
    ],
    quiz: [
      { line: ['e4', 'e5', 'f4'], q: 'What does White gain for the f-pawn?', options: ['A queen', 'Open f-file and a big centre for attack', 'A free rook', 'Nothing'], answer: 1, explain: 'The King’s Gambit trades a pawn for the open f-file, central space and fast development to attack the king.' },
    ],
  },
];

/* helpers */
O.forEach(o => { o.search = (o.name + ' ' + o.eco + ' ' + o.family + ' ' + o.line.join(' ')).toLowerCase(); });
root.OPENINGS = O;
root.openingById = id => O.find(o => o.id === id);
})(window);
