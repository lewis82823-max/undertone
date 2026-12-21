// The art. zone: where a piece likes to sit; size: long side over sqrt(photo area);
// faces: which way it looks; turn: random tilt in degrees; crop: cut off at the bottom, so it sits on the edge.
const CUTOUTS = [
  {id: 'adam', name: "Adam's hand", zone: 'sky', size: .6, credit: 'Michelangelo, The Creation of Adam, about 1512. Public domain.'},
  {id: 'god', name: "God's hand", zone: 'sky', size: .55, credit: 'Michelangelo, The Creation of Adam, about 1512. Public domain.'},
  {id: 'sun', name: 'Gilded sun', zone: 'sky', size: .3, turn: 12, credit: 'Made for this app.'},
  {id: 'moon', name: 'Full moon', zone: 'sky', size: .3, credit: 'Photo by Gregory H. Revera, Wikimedia Commons, CC BY-SA 3.0. Background removed.'},
  {id: 'angel', name: 'Falling angel', zone: 'float', size: .42, turn: 10, credit: 'Gustave Doré, engraving for Paradise Lost, 1866. Public domain.'},
  {id: 'david', name: 'David', zone: 'ground', size: .5, crop: true, faces: 'right', credit: 'Sculpture by Michelangelo, 1504. Photo by Commonists, Wikimedia Commons. Background removed.'},
  {id: 'nike', name: 'Winged Victory', zone: 'ground', size: .6, faces: 'left', credit: 'Greek marble, about 190 BC, Louvre. Photo by Marie-Lan Nguyen, public domain.'},
  {id: 'rider', name: 'Rearing rider', zone: 'ground', size: .55, faces: 'left', credit: 'Jacques-Louis David, Napoleon Crossing the Alps, 1801. Public domain.'},
  {id: 'horse', name: 'Whistlejacket', zone: 'ground', size: .55, faces: 'right', credit: 'George Stubbs, Whistlejacket, about 1762. Public domain.'},
  {id: 'pearl', name: 'Pearl earring', zone: 'ground', size: .55, crop: true, faces: 'left', credit: 'Johannes Vermeer, Girl with a Pearl Earring, about 1665. Public domain.'},
  {id: 'wanderer', name: 'Wanderer', zone: 'ground', size: .5, crop: true, credit: 'Caspar David Friedrich, Wanderer above the Sea of Fog, about 1818. Public domain.'},
  {id: 'cherubs', name: 'Two cherubs', zone: 'ground', size: .5, crop: true, credit: 'Raphael, Sistine Madonna, 1512. Public domain.'},
  {id: 'hare', name: 'Young hare', zone: 'ground', size: .32, faces: 'right', credit: 'Albrecht Dürer, Young Hare, 1502. Public domain.'},
].map(c => ({...c, src: `cutouts/${c.id}.webp`}));
// Each recipe is one arrangement. tip = how far down each hand its fingertip is.
const HANDS = {pair: ['adam', 'god'], tip: [.697, .4]};
const RECIPES = [
  [HANDS, {id: 'david', s: .5}],
  [{id: 'sun', s: .32}, {id: 'angel', s: .42}],
  [{id: 'sun', s: .28}, {id: 'horse', s: .55}, {id: 'hare', s: .2}],
  [{id: 'moon', s: .34}, {id: 'wanderer', s: .5}],
  [HANDS, {id: 'cherubs', s: .5}],
  [{id: 'moon', s: .24}, {id: 'rider', s: .58}],
  [{id: 'sun', s: .3}, {id: 'nike', s: .62}],
  [{id: 'moon', s: .3}, {id: 'pearl', s: .55}, {id: 'angel', s: .26}],
];
const SAMPLE = {src: 'sample.jpg', recipe: 0};
