/* NEXUS — Grandmaster Knowledge Centre.
   Facts are limited to well-established public record. Quotations are only ones
   widely documented in the public domain and are labelled as attributed.
   Replayable games live in CLASSICS and are verified move-by-move by the engine
   validator; a player only links a game here if its moves are confirmed legal.
   window.MASTERS = { PLAYERS:[...], CLASSICS:[...] } */
(function (root) {
'use strict';

const PLAYERS = [
  {
    id: 'carlsen', name: 'Magnus Carlsen', country: '🇳🇴', years: 'b. 1990', color: '#c9a04a',
    tagline: 'World Champion 2013–2023 · peak rating 2882',
    bio: 'Norwegian grandmaster, World Champion from 2013 to 2023 after defeating Viswanathan Anand. He reached the highest classical rating in history (2882) and has dominated across classical, rapid and blitz, holding all three world titles simultaneously. He voluntarily relinquished the classical title in 2023.',
    style: 'Universal and pragmatic, famous for extracting wins from tiny advantages and seemingly dry positions — the “Carlsen squeeze”. Exceptional endgame technique, deep opening preparation he is happy to sidestep, and relentless practical pressure.',
    openings: ['A huge, flexible repertoire', 'Ruy López and Italian with White', 'Avoids heavy theory to reach playable middlegames', 'Sicilian and solid 1.d4 defences with Black'],
    lessons: ['Small advantages compound — keep posing problems.', 'Endgame mastery turns half-points into wins.', 'Playability over theoretical novelty: outplay, don’t out-memorise.'],
    famous: ['World Championship 2013 vs Anand (Chennai)', 'World Championship 2016 vs Karjakin (rapid tiebreak)', 'Record unbeaten streak of 125 classical games (2018–2020)'],
  },
  {
    id: 'kasparov', name: 'Garry Kasparov', country: '🇷🇺', years: 'b. 1963', color: '#b5503a',
    tagline: 'World Champion 1985–2000 · dominant for two decades',
    bio: 'Became the youngest undisputed World Champion in 1985 at age 22 by defeating Anatoly Karpov. He held the title until 2000 and was the world’s top-rated player for most of the period until his 2005 retirement from professional play. His matches with Karpov and with the computer Deep Blue (1996–1997) are landmarks of chess history.',
    style: 'Dynamic, aggressive and deeply prepared. A pioneer of professional opening preparation, he combined ferocious calculation with the initiative and powerful attacking play.',
    openings: ['Sicilian Najdorf and Scheveningen with Black', 'King’s Indian Defence', '1.e4 and the Ruy López with White', 'Deeply prepared sharp lines'],
    lessons: ['Seize and keep the initiative.', 'Preparation is a weapon — know your lines deeply.', 'Convert dynamic advantages before they fade.'],
    quote: { text: 'Chess is mental torture.', note: 'Widely attributed to Kasparov.' },
    famous: ['Kasparov vs Topalov, Wijk aan Zee 1999 (an immortal attacking game)', 'The Kasparov–Karpov title matches (1984–1990)', 'Kasparov vs Deep Blue (1996 win, 1997 loss)'],
  },
  {
    id: 'fischer', name: 'Bobby Fischer', country: '🇺🇸', years: '1943–2008', color: '#5a7fb5',
    tagline: 'World Champion 1972 · American chess legend',
    bio: 'American grandmaster who became World Champion in 1972 by defeating Boris Spassky in Reykjavík, ending decades of Soviet dominance. A prodigy, he won the US Championship at 14 and famously scored a perfect 11–0 in the 1963–64 event. His uncompromising, precise play reshaped chess.',
    style: 'Crystal-clear, classical and precise, with relentless pressure and superb technique. He played principled openings deeply and punished the smallest inaccuracy.',
    openings: ['1.e4 almost exclusively with White', 'Ruy López', 'Sicilian Najdorf with Black', 'King’s Indian Defence'],
    lessons: ['Clarity and precision beat complications.', 'Deeply understand a few openings rather than many.', 'Technique converts advantages cleanly.'],
    quote: { text: 'I don’t believe in psychology. I believe in good moves.', note: 'Widely attributed to Fischer.' },
    famous: ['“The Game of the Century”, Donald Byrne vs Fischer, New York 1956', 'World Championship 1972 vs Spassky, Reykjavík', 'Perfect 11–0 at the 1963–64 US Championship'],
    games: ['byrne_fischer_1956'],
  },
  {
    id: 'nakamura', name: 'Hikaru Nakamura', country: '🇺🇸', years: 'b. 1987', color: '#4a9a8a',
    tagline: 'Five-time US Champion · elite blitz/bullet specialist',
    bio: 'American grandmaster and five-time US Champion, long regarded as one of the strongest rapid and blitz players in the world. A Candidates-level classical player, he is also a prominent content creator who has helped popularise online chess to a mass audience.',
    style: 'Sharp, resourceful and supremely fast. Dangerous in tactical skirmishes and time-scrambles, with vast practical experience from millions of online games.',
    openings: ['Wide, adaptable repertoire', '1.e4 and the Ruy López', 'Sicilian and King’s Indian with Black', 'Willing to enter offbeat lines for a fight'],
    lessons: ['Practical speed and resourcefulness win games.', 'Volume of practice sharpens pattern recognition.', 'Fight for complications when they favour you.'],
    famous: ['Multiple US Championship titles', 'Numerous online blitz/bullet titles', 'Candidates Tournament participant'],
  },
  {
    id: 'caruana', name: 'Fabiano Caruana', country: '🇺🇸', years: 'b. 1992', color: '#8a6fb5',
    tagline: 'World Championship challenger 2018 · peak 2844',
    bio: 'American grandmaster who challenged Magnus Carlsen for the World Championship in 2018, drawing all twelve classical games before losing the rapid tiebreak. In 2014 he began the Sinquefield Cup with a historic seven straight wins against the world’s elite. His peak rating of 2844 is among the highest ever.',
    style: 'Extraordinarily well prepared and precise, with deep calculation and a classical positional foundation. Known for exceptional opening work and consistency.',
    openings: ['Ruy López and Italian with White', 'Petroff and Sicilian with Black', 'Deep, modern theoretical lines'],
    lessons: ['World-class preparation creates lasting edges.', 'Precision and consistency outlast flashy play.', 'Deep calculation underpins positional judgement.'],
    famous: ['World Championship match 2018 vs Carlsen', 'Sinquefield Cup 2014 (7/0 start)', 'Multiple Candidates Tournaments'],
  },
  {
    id: 'ding', name: 'Ding Liren', country: '🇨🇳', years: 'b. 1992', color: '#c08a4a',
    tagline: 'World Champion 2023 · first Chinese male champion',
    bio: 'Chinese grandmaster who became World Champion in 2023, defeating Ian Nepomniachtchi in a dramatic rapid tiebreak — the first Chinese man to hold the title. He previously set a record unbeaten streak of 100 classical games and has been a mainstay of China’s dominant team results.',
    style: 'Deep, resilient and creative, strong in complex strategic positions and resourceful under pressure. Capable of both solid defence and imaginative attacking ideas.',
    openings: ['Flexible classical repertoire', '1.d4 and the Catalan with White', 'Solid defences with Black'],
    lessons: ['Resilience and composure win long matches.', 'Creative resources appear in the toughest positions.', 'Balance solidity with imagination.'],
    famous: ['World Championship 2023 vs Nepomniachtchi', 'Record 100-game unbeaten classical streak (2017–2018)', 'Key wins in Chinese Olympiad team golds'],
  },
  {
    id: 'polgar', name: 'Judit Polgár', country: '🇭🇺', years: 'b. 1976', color: '#b54a7f',
    tagline: 'Strongest female player in history · peak #8 in the world',
    bio: 'Hungarian grandmaster, universally regarded as the strongest female chess player of all time. She broke Bobby Fischer’s record as the youngest grandmaster at the time (age 15), reached a peak world ranking of No. 8 and a rating above 2735, and defeated numerous world champions in her career. She always competed in open events rather than women’s tournaments.',
    style: 'Fearless, tactical and attacking, in the romantic sacrificial tradition. A brilliant calculator who sought the initiative and the kingside attack.',
    openings: ['1.e4 with White', 'Sicilian and King’s Indian with Black', 'Sharp, attacking systems'],
    lessons: ['Fearless attacking play rewards calculation.', 'Compete at the highest level you can find.', 'The initiative is worth fighting for.'],
    famous: ['Victories over multiple reigning or former world champions', 'Youngest grandmaster record (1991, age 15)', 'Peak world ranking of No. 8'],
  },
  {
    id: 'karpov', name: 'Anatoly Karpov', country: '🇷🇺', years: 'b. 1951', color: '#6a8fb5',
    tagline: 'World Champion 1975–1985 · the positional master',
    bio: 'Soviet and Russian grandmaster, World Champion from 1975 to 1985 and again as FIDE champion in the 1990s. One of the most successful tournament players ever, with a record number of top-level event victories and a legendary series of matches against Garry Kasparov.',
    style: 'Supreme positional player — the “boa constrictor”. He restricted the opponent’s pieces, accumulated small advantages and converted with flawless technique, rarely needing sharp tactics.',
    openings: ['Ruy López and the Caro-Kann', 'Queen’s Gambit Declined', 'Solid, strategically rich systems'],
    lessons: ['Restrict the opponent before attacking.', 'Prophylaxis: prevent the opponent’s plans.', 'Accumulate small advantages patiently.'],
    quote: { text: 'Chess is everything: art, science and sport.', note: 'Widely attributed to Karpov.' },
    famous: ['The Karpov–Kasparov World Championship matches (1984–1990)', 'Record tournament victories (Linares and beyond)', 'World Champion 1975–1985'],
  },
  {
    id: 'tal', name: 'Mikhail Tal', country: '🇱🇻', years: '1936–1992', color: '#c05a4a',
    tagline: 'World Champion 1960 · “The Magician from Riga”',
    bio: 'Latvian-Soviet grandmaster, World Champion in 1960 after defeating Mikhail Botvinnik — at the time the youngest champion ever. He is celebrated as the greatest attacking and sacrificial genius in chess history, famous for intuitive sacrifices that confounded opponents.',
    style: 'Intuitive, sacrificial and daring. Tal created chaos and complications, trusting calculation and instinct to overwhelm defenders in the resulting storms.',
    openings: ['1.e4 and sharp open games', 'Sicilian and Modern defences', 'Anything leading to dynamic complications'],
    lessons: ['Complications favour the better calculator.', 'Initiative and attack can outweigh material.', 'Trust well-calculated intuition.'],
    quote: { text: 'You must take your opponent into a deep dark forest where 2+2=5, and the path leading out is only wide enough for one.', note: 'Widely attributed to Tal.' },
    famous: ['World Championship 1960 vs Botvinnik', 'Countless celebrated sacrificial attacking games', 'A record unbeaten streak of 95 games (1973–1974)'],
  },
  {
    id: 'capablanca', name: 'José Raúl Capablanca', country: '🇨🇺', years: '1888–1942', color: '#b59a4a',
    tagline: 'World Champion 1921–1927 · the “Chess Machine”',
    bio: 'Cuban grandmaster, World Champion from 1921 to 1927, renowned for an almost flawless natural style and an extraordinarily low number of losses across his career. His clarity and endgame mastery made him seem nearly invincible in his prime.',
    style: 'Effortless clarity, positional purity and peerless endgame technique. He simplified into winning endings and avoided unnecessary complications, playing with astonishing efficiency.',
    openings: ['Queen’s Gambit and classical 1.d4/1.e4 systems', 'Solid, clear structures', 'A preference for clarity over chaos'],
    lessons: ['Study the endgame first — it underpins everything.', 'Simplicity and clarity are strengths.', 'Technique converts small edges reliably.'],
    quote: { text: 'In order to improve your game, you must study the endgame before everything else.', note: 'Widely attributed to Capablanca.' },
    famous: ['World Championship 1921 vs Lasker', 'Famously few career losses', 'Model positional and endgame masterpieces'],
  },
  {
    id: 'anand', name: 'Viswanathan Anand', country: '🇮🇳', years: 'b. 1969', color: '#c0884a',
    tagline: 'World Champion 2007–2013 · the “Lightning Kid”',
    bio: 'Indian grandmaster, World Champion from 2007 to 2013 and India’s first grandmaster. A five-time world champion across formats, he was renowned for his speed and became a global ambassador who inspired a generation of Indian players.',
    style: 'Fast, versatile and intuitive, equally at home in sharp tactics and classical positions. Celebrated for his rapid play and smooth, natural handling of a wide range of structures.',
    openings: ['1.e4 with White', 'Sicilian and Semi-Slav with Black', 'A broad, adaptable repertoire'],
    lessons: ['Versatility lets you meet any opponent.', 'Speed and intuition are trainable skills.', 'Adapt your style to the position.'],
    famous: ['World Championship title 2007 and defences through 2012', 'World Rapid Championship titles', 'First grandmaster from India'],
  },
  {
    id: 'kramnik', name: 'Vladimir Kramnik', country: '🇷🇺', years: 'b. 1975', color: '#7a8a9a',
    tagline: 'World Champion 2000–2007 · defeated Kasparov',
    bio: 'Russian grandmaster who defeated Garry Kasparov in their 2000 match to become Classical World Champion, famously neutralising Kasparov with the solid Berlin Defence. He unified the world title in 2006 and was a leading positional strategist for two decades.',
    style: 'Deep positional understanding and rock-solid preparation. He excelled at strategic manoeuvring, prophylaxis and squeezing endgames, with a scientific approach to the opening.',
    openings: ['Catalan and 1.d4 systems with White', 'Berlin Defence and Petroff with Black', 'Solid, deeply analysed lines'],
    lessons: ['Solidity can defeat aggression.', 'Strategic depth and preparation win matches.', 'Neutralise the opponent’s strengths.'],
    famous: ['World Championship match 2000 vs Kasparov (Berlin Defence)', 'Title unification match 2006 vs Topalov', 'Classical World Champion 2000–2007'],
  },
];

/* ---- Replayable classics (verified by the engine validator before shipping) ---- */
const CLASSICS = [
  {
    id: 'byrne_fischer_1956', title: 'The Game of the Century',
    white: 'Donald Byrne', black: 'Bobby Fischer', event: 'New York, 1956', result: '0–1',
    note: 'A 13-year-old Fischer unleashes 17...Be6!!, sacrificing his queen for a storm of pieces that overwhelms a strong master. A timeless masterpiece of coordination.',
    moves: ['Nf3','Nf6','c4','g6','Nc3','Bg7','d4','O-O','Bf4','d5','Qb3','dxc4','Qxc4','c6','e4','Nbd7','Rd1','Nb6','Qc5','Bg4','Bg5','Na4','Qa3','Nxc3','bxc3','Nxe4','Bxe7','Qb6','Bc4','Nxc3','Bc5','Rfe8+','Kf1','Be6','Bxb6','Bxc4+','Kg1','Ne2+','Kf1','Nxd4+','Kg1','Ne2+','Kf1','Nc3+','Kg1','axb6','Qb4','Ra4','Qxb6','Nxd1','h3','Rxa2','Kh2','Nxf2','Re1','Rxe1','Qd8+','Bf8','Nxe1','Bd5','Nf3','Ne4','Qb8','b5','h4','h5','Ne5','Kg7','Kg1','Bc5+','Kf1','Ng3+','Ke1','Bb4+','Kd1','Bb3+','Kc1','Ne2+','Kb1','Nc3+','Kc1','Rc2#'],
  },
  {
    id: 'morphy_opera_1858', title: 'The Opera Game',
    white: 'Paul Morphy', black: 'Duke of Brunswick & Count Isouard', event: 'Paris Opera, 1858', result: '1–0',
    note: 'Played in a theatre box during an opera, Morphy’s model of rapid development and open-line attack ends in a famous queen sacrifice and mate. The clearest lesson in development ever played.',
    moves: ['e4','e5','Nf3','d6','d4','Bg4','dxe5','Bxf3','Qxf3','dxe5','Bc4','Nf6','Qb3','Qe7','Nc3','c6','Bg5','b5','Nxb5','cxb5','Bxb5+','Nbd7','O-O-O','Rd8','Rxd7','Rxd7','Rd1','Qe6','Bxd7+','Nxd7','Qb8+','Nxb8','Rd8#'],
  },
  {
    id: 'anderssen_immortal_1851', title: 'The Immortal Game',
    white: 'Adolf Anderssen', black: 'Lionel Kieseritzky', event: 'London, 1851', result: '1–0',
    note: 'The most famous attacking game of the romantic era: Anderssen sacrifices a bishop, both rooks and the queen to deliver checkmate with his three remaining minor pieces.',
    moves: ['e4','e5','f4','exf4','Bc4','Qh4+','Kf1','b5','Bxb5','Nf6','Nf3','Qh6','d3','Nh5','Nh4','Qg5','Nf5','c6','g4','Nf6','Rg1','cxb5','h4','Qg6','h5','Qg5','Qf3','Ng8','Bxf4','Qf6','Nc3','Bc5','Nd5','Qxb2','Bd6','Bxg1','e5','Qxa1+','Ke2','Na6','Nxg7+','Kd8','Qf6+','Nxf6','Be7#'],
  },
  {
    id: 'anderssen_evergreen_1852', title: 'The Evergreen Game',
    white: 'Adolf Anderssen', black: 'Jean Dufresne', event: 'Berlin, 1852', result: '1–0',
    note: 'A dazzling Evans Gambit attack crowned by the combination 19.Rad1! and a queen sacrifice leading to a picturesque mate — dubbed “evergreen” for its enduring beauty.',
    moves: ['e4','e5','Nf3','Nc6','Bc4','Bc5','b4','Bxb4','c3','Ba5','d4','exd4','O-O','d3','Qb3','Qf6','e5','Qg6','Re1','Nge7','Ba3','b5','Qxb5','Rb8','Qa4','Bb6','Nbd2','Bb7','Ne4','Qf5','Bxd3','Qh5','Nf6+','gxf6','exf6','Rg8','Rad1','Qxf3','Rxe7+','Nxe7','Qxd7+','Kxd7','Bf5+','Ke8','Bd7+','Kf8','Bxe7#'],
  },
];

root.MASTERS = { PLAYERS, CLASSICS };
root.masterById = id => PLAYERS.find(p => p.id === id);
root.classicById = id => CLASSICS.find(c => c.id === id);
})(window);
