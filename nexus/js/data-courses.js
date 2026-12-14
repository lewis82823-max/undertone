/* NEXUS — Chess Academy structured courses. window.COURSES */
(function (root) {
'use strict';
const COURSES = [
  {
    id: 'fundamentals', title: 'Chess Fundamentals', level: 'Beginner', icon: 'academy', color: '#7fc08a',
    desc: 'Everything a new player needs: how the pieces work together, opening principles and basic checkmates.',
    lessons: [
      { title: 'The three opening principles', body: 'Good openings follow three simple rules: (1) control the centre with pawns and pieces; (2) develop your knights and bishops quickly toward the centre; (3) castle early to tuck your king away. Don’t move the same piece twice without reason, and don’t bring the queen out too early — it just gets chased around, losing you time.' },
      { title: 'Piece values and good trades', body: 'Remember the rough values: pawn = 1, knight = 3, bishop = 3, rook = 5, queen = 9. The king is priceless. Use these to judge trades: giving a bishop (3) for a rook (5) “wins the exchange”. But values are only a guide — an active piece can be worth far more than a passive one.' },
      { title: 'Checkmate with queen and king', body: 'Drive the lone king to the edge of the board. Keep your queen a knight’s-move away from the enemy king to shrink its box without stalemating it. Bring your own king up to support, then deliver mate on the edge. Always check for stalemate before every queen move!' },
      { title: 'Checkmate with rook and king', body: 'The rook cuts the enemy king off along a rank or file. Use your king to take the “opposition” (standing directly opposite, one square apart) and push the enemy king back row by row until it reaches the edge, then mate.' },
      { title: 'Don’t hang your pieces', body: 'A “hanging” piece is one that’s undefended and can be captured for free. Before every move, do a one-second safety check: does my move leave anything undefended? What are my opponent’s checks, captures and threats? This single habit prevents most beginner losses.' },
    ],
  },
  {
    id: 'tactics101', title: 'Tactical Vision', level: 'Beginner', icon: 'bolt', color: '#e0b35f',
    desc: 'Train your eye to spot the patterns that win material and games: forks, pins, skewers and more.',
    lessons: [
      { title: 'Forks — hitting two at once', body: 'A fork attacks two targets simultaneously. Knights are the best forkers because their attack cannot be blocked. The deadliest is the “royal fork” — knight attacks king and queen at the same time. Scan for enemy pieces a knight’s-move apart from each other.' },
      { title: 'Pins and skewers', body: 'A pin freezes a piece because moving it would expose something more valuable behind it. A skewer is the reverse: the valuable piece is in front and must move, losing the piece behind. Bishops, rooks and queens create both along lines.' },
      { title: 'Discovered attacks', body: 'Move one piece to unleash an attack from a piece behind it. A discovered check is brutal: the opponent must deal with the check while your moving piece grabs material for free.' },
      { title: 'Removing the defender', body: 'If an enemy piece is held up by a single defender, capture or chase that defender away (deflection). Always ask: “What is this piece defending?” — then attack the defender.' },
    ],
  },
  {
    id: 'middlegame', title: 'Middlegame Strategy', level: 'Intermediate', icon: 'compass', color: '#7aa7e0',
    desc: 'Make plans, not just moves. Learn pawn structures, piece activity and how to find the right plan.',
    lessons: [
      { title: 'Make a plan from the pawn structure', body: 'The pawns are the skeleton of the position — they tell you where to play. Attack where you have more space; aim pawn breaks at the base of enemy pawn chains; put pieces on squares your pawns can’t be kicked from (outposts).' },
      { title: 'Good pieces vs bad pieces', body: 'A knight on a protected central outpost is a monster; a bishop blocked by its own pawns is a dud. Improve your worst-placed piece — that single idea is behind countless strong moves. Trade your bad pieces for the opponent’s good ones.' },
      { title: 'Open files and the seventh rank', body: 'Rooks belong on open files. Doubling rooks on an open file and invading the seventh rank (where enemy pawns and the king live) often wins material or forces concessions.' },
      { title: 'The minority attack', body: 'With fewer pawns on a wing, advance them anyway (e.g. b4–b5 against three black queenside pawns) to create a weakness in the enemy camp. A model plan from the Queen’s Gambit.' },
      { title: 'Prophylaxis — stop their plan', body: 'Before you carry out your own idea, ask what your opponent wants to do, and prevent it. This “prophylactic thinking”, championed by Karpov and Petrosian, is the hallmark of mature strategy.' },
    ],
  },
  {
    id: 'endgames', title: 'Essential Endgames', level: 'Intermediate', icon: 'dumbbell', color: '#5fc0b0',
    desc: 'Win won positions and save lost ones. The theoretical endings every player must know.',
    lessons: [
      { title: 'King and pawn vs king', body: 'The foundation of all endgames. The key ideas are the opposition (kings facing off one square apart — whoever doesn’t have to move is better) and “key squares” in front of the pawn. Push the king first, not the pawn.' },
      { title: 'The Lucena position', body: 'The most important winning rook endgame. With your king in front of the pawn and the enemy rook checking, “build a bridge”: use your rook on the fourth rank to block the checks so your king can shelter and the pawn queens.' },
      { title: 'The Philidor position', body: 'The key drawing method in rook endings. Keep your rook on the third rank to stop the enemy king advancing; once the pawn reaches the sixth rank, swing your rook behind to deliver endless checks from the rear.' },
      { title: 'Rook endgame principles', body: '“Rooks belong behind passed pawns” — your own, to push them, and the enemy’s, to stop them. Keep rooks active even at the cost of a pawn; passive rook defence usually loses.' },
    ],
  },
  {
    id: 'calculation', title: 'Calculation & Visualisation', level: 'Advanced', icon: 'brain', color: '#8a6fb5',
    desc: 'Calculate deeper and more accurately. Candidate moves, forcing sequences and the art of seeing ahead.',
    lessons: [
      { title: 'Candidate moves', body: 'Before calculating, list the reasonable candidate moves (Kotov’s method). Don’t fixate on the first idea — consider every check, capture and threat, then calculate each candidate like a tree of variations, one branch at a time.' },
      { title: 'Forcing moves first', body: 'Checks, captures and threats force the opponent’s replies, which makes them easier to calculate. Always look at the most forcing options first — they often decide the game and keep the variation tree small.' },
      { title: 'Visualisation and the blindfold habit', body: 'Train yourself to “see” positions a few moves ahead without moving the pieces. Picture the board after a sequence and ask whether pieces are hanging. Blindfold practice and solving puzzles in your head build this muscle.' },
      { title: 'The quiescence check', body: 'Don’t stop calculating in the middle of a tactical storm. Calculate until the position is “quiet” — no more captures or checks — then evaluate. Many blunders come from stopping a move too early.' },
    ],
  },
  {
    id: 'attack', title: 'Attack & Defence', level: 'Advanced', icon: 'fire', color: '#e07a6b',
    desc: 'Launch winning attacks on the king — and defend resourcefully when you’re under fire.',
    lessons: [
      { title: 'Attacking the castled king', body: 'Open lines toward the king with pawn storms and piece sacrifices. The classic bishop sacrifice on h7 (“Greek gift”), rook lifts and the h-file assault are recurring patterns. Bring more attackers than there are defenders.' },
      { title: 'Opposite-side castling races', body: 'When kings castle on opposite wings, it’s a race: storm the enemy king with your pawns while keeping your own king safe. Don’t move the pawns in front of your own king, and calculate whose attack arrives first.' },
      { title: 'Defence and the counterattack', body: 'When attacked, stay calm: identify the key attacking piece and trade or block it, bring defenders to the king, and look for simplifying exchanges. The best defence is often a well-timed counterattack in the centre.' },
      { title: 'Sacrifice soundly', body: 'A real attacking sacrifice is backed by calculation, not hope. Count the forcing follow-up to a concrete conclusion — mate, regained material, or an unstoppable initiative — before you commit.' },
    ],
  },
  {
    id: 'tournament', title: 'Tournament Preparation', level: 'Expert', icon: 'trophy', color: '#d9b25f',
    desc: 'Practical skills for competitive play: openings, clock management, psychology and stamina.',
    lessons: [
      { title: 'Build an opening repertoire', body: 'Choose one reliable opening for White and one defence against 1.e4 and 1.d4 each. Learn the plans and typical structures, not just the moves. Depth over breadth — know your systems to the middlegame and the ideas behind them.' },
      { title: 'Manage the clock', body: 'Time is a resource. Spend it on critical, complex positions and move quickly in familiar or simple ones. Never drift into time trouble in a quiet position — and always keep a buffer for the end of the game.' },
      { title: 'Practical decision-making', body: 'In a real game you won’t find the perfect move every time. Pick good, safe, active moves; avoid unnecessary risks when ahead; and complicate when you need to play for a win. Play the position in front of you, not the one you wish you had.' },
      { title: 'Mindset and stamina', body: 'After a loss, reset — the next game is a fresh start. Eat, hydrate and rest between rounds; long games are physical. Review your games honestly afterwards to turn every result into a lesson.' },
    ],
  },
];
root.COURSES = COURSES;
root.courseById = id => COURSES.find(c => c.id === id);
})(window);
