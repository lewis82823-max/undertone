// The art. zone: where a piece likes to sit; size: long side over sqrt(photo area);
// faces: which way it looks; turn: random tilt in degrees; crop: cut off at the bottom, so it sits on the edge.
const WM = 'Wikimedia Commons. Background removed.', MLN = `Photo by Marie-Lan Nguyen, ${WM}`;
const CUTOUTS = [
  {id: 'adam', name: 'Reaching hand', kind: 'sky', zone: 'sky', size: .6, credit: 'Michelangelo, The Creation of Adam, about 1512. Public domain.'},
  {id: 'god', name: 'Pointing hand', kind: 'sky', zone: 'sky', size: .55, credit: 'Michelangelo, The Creation of Adam, about 1512. Public domain.'},
  {id: 'sun', name: 'Sun of Helios', kind: 'sky', zone: 'sky', size: .3, turn: 12, credit: 'Made for this app.'},
  {id: 'moon', name: 'Moon of Selene', kind: 'sky', zone: 'sky', size: .28, credit: `Photo by Gregory H. Revera, CC BY-SA 3.0, ${WM}`},
  {id: 'icarus', name: 'Falling Icarus', kind: 'sky', zone: 'sky', size: .5, turn: 8, credit: 'Jacob Peter Gowy, The Fall of Icarus, about 1636. Public domain.'},
  {id: 'parthenon', name: 'Parthenon', kind: 'sky', zone: 'horizon', size: .55, credit: `Photo of the Parthenon, Athens, ${WM}`},
  {id: 'smyrna', name: 'Zeus', kind: 'god', zone: 'ground', size: .72, credit: `Zeus of Smyrna, Louvre. ${MLN}`},
  {id: 'zeus', name: 'Zeus, bust', kind: 'god', zone: 'ground', size: .5, crop: true, credit: `Zeus of Otricoli, Vatican. ${MLN}`},
  {id: 'athena', name: 'Athena', kind: 'god', zone: 'ground', size: .72, faces: 'left', credit: `Mattei Athena, Louvre. ${MLN}`},
  {id: 'artemis', name: 'Artemis', kind: 'god', zone: 'ground', size: .7, faces: 'right', credit: `Diana of Versailles, after Leochares, Louvre. Photo from ${WM}`},
  {id: 'hera', name: 'Hera', kind: 'god', zone: 'ground', size: .7, faces: 'right', credit: `Hera Campana, Louvre. ${MLN}`},
  {id: 'demeter', name: 'Demeter', kind: 'god', zone: 'ground', size: .7, credit: `Demeter, Palazzo Altemps. ${MLN}`},
  {id: 'nike', name: 'Nike', kind: 'god', zone: 'ground', size: .7, faces: 'left', credit: `Winged Victory of Samothrace, about 190 BC, Louvre. ${MLN}`},
  {id: 'hermes', name: 'Hermes', kind: 'god', zone: 'ground', size: .5, crop: true, credit: `Hermes Ingenui, Vatican. ${MLN}`},
  {id: 'dionysus', name: 'Dionysus', kind: 'god', zone: 'ground', size: .5, crop: true, credit: `Dionysus, Louvre. ${MLN}`},
  {id: 'lycian', name: 'Apollo', kind: 'god', zone: 'ground', size: .5, crop: true, credit: `Lycian Apollo, Louvre. Photo from ${WM}`},
  {id: 'heracles', name: 'Heracles', kind: 'hero', zone: 'ground', size: .5, crop: true, credit: `Farnese Hercules, Naples. ${MLN}`},
  {id: 'atlas', name: 'Atlas', kind: 'hero', zone: 'ground', size: .5, crop: true, credit: `Farnese Atlas, Naples. Photo from ${WM}`},
  {id: 'disco', name: 'Discus thrower', kind: 'hero', zone: 'ground', size: .66, faces: 'right', credit: `Discobolus, after Myron, Rome. Photo from ${WM}`},
  {id: 'ganymede', name: 'Ganymede', kind: 'hero', zone: 'ground', size: .45, crop: true, faces: 'right', credit: `Ganymede, Louvre. ${MLN}`},
  {id: 'pericles', name: 'Pericles', kind: 'hero', zone: 'ground', size: .48, crop: true, credit: `Pericles, Vatican. Photo from ${WM}`},
  {id: 'david', name: 'David', kind: 'hero', zone: 'ground', size: .5, crop: true, faces: 'right', credit: `Michelangelo, David, 1504. Photo by Commonists, ${WM}`},
  {id: 'philos', name: 'Plato and Aristotle', kind: 'mind', zone: 'ground', size: .7, credit: 'Raphael, The School of Athens, 1511. Public domain.'},
  {id: 'socratesb', name: 'Socrates', kind: 'mind', zone: 'ground', size: .42, crop: true, credit: `Socrates, Louvre. Photo from ${WM}`},
  {id: 'platob', name: 'Plato', kind: 'mind', zone: 'ground', size: .4, crop: true, credit: `Plato, after Silanion, Capitoline Museums. ${MLN}`},
  {id: 'aristotle', name: 'Aristotle', kind: 'mind', zone: 'ground', size: .48, crop: true, credit: `Aristotle, after Lysippos, Palazzo Altemps. ${MLN}`},
  {id: 'homer', name: 'Homer', kind: 'mind', zone: 'ground', size: .4, crop: true, credit: `Homer, British Museum. Photo from ${WM}`},
  {id: 'epicurus', name: 'Epicurus', kind: 'mind', zone: 'ground', size: .42, crop: true, credit: `Epicurus. Photo from ${WM}`},
].map(c => ({...c, src: `cutouts/${c.id}.webp`}));
const GROUPS = {Gods: 'god', Heroes: 'hero', Thinkers: 'mind', 'Sky and temple': 'sky'};
// Each recipe is one arrangement; any draws a random piece of that kind. tip = how far down each hand its fingertip is.
const HANDS = {pair: ['adam', 'god'], tip: [.697, .4]};
const RECIPES = [
  [HANDS, {id: 'david'}],
  [{id: 'sun'}, {id: 'icarus'}],
  [{id: 'parthenon'}, {id: 'sun', s: .24}, {any: 'god'}],
  [{id: 'moon'}, {any: 'hero'}],
  [HANDS, {any: 'god'}],
  [{id: 'sun'}, {id: 'nike'}],
  [{id: 'parthenon'}, {id: 'philos'}],
  [{id: 'moon'}, {id: 'atlas'}],
  [{id: 'icarus', s: .42}, {any: 'mind'}],
];
// Added in this order as the amount goes up.
const EXTRAS = [{any: 'god', k: .9}, {any: 'hero', k: .85}, {any: 'god', k: .85}, {any: 'god', k: .8}, {any: 'mind', k: .8}];
const SAMPLE = {src: 'sample.jpg', recipe: 0};
