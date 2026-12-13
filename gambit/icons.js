/* Gambit icon set: crisp 24px stroke icons, used everywhere instead of emoji. */
(function (root) {
'use strict';
const P = {
  play: '<polygon points="7 4 20 12 7 20" fill="currentColor" stroke="none"/>',
  bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 1 2-2h12"/>',
  puzzle: '<path d="M10 4a2 2 0 1 1 4 0v1h3a1 1 0 0 1 1 1v3h1a2 2 0 1 1 0 4h-1v3a1 1 0 0 1-1 1h-3v-1a2 2 0 1 0-4 0v1H7a1 1 0 0 1-1-1v-3H5a2 2 0 1 1 0-4h1V6a1 1 0 0 1 1-1h3z"/>',
  trophy: '<path d="M6 4h12v3a6 6 0 0 1-12 0z"/><path d="M6 5H3v2a3 3 0 0 0 3 3M18 5h3v2a3 3 0 0 1-3 3"/><path d="M12 13v4M8 21h8M9 21a3 3 0 0 1 6 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  crown: '<path d="M3 7l4 4 5-7 5 7 4-4-2 12H5z"/><path d="M5 20h14"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  bulb: '<path d="M9 18h6M10 21h4M8.5 14a5 5 0 1 1 7 0c-.7.7-1 1.3-1 2h-5c0-.7-.3-1.3-1-2z"/>',
  undo: '<path d="M4 9h11a5 5 0 0 1 0 10H9"/><path d="M4 9l4-4M4 9l4 4"/>',
  flip: '<path d="M7 4L3 8l4 4"/><path d="M3 8h13a4 4 0 0 1 4 4"/><path d="M17 20l4-4-4-4"/><path d="M21 16H8a4 4 0 0 1-4-4"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-1 5"/><path d="M20 4v5h-5"/>',
  flag: '<path d="M5 3v18"/><path d="M5 4h12l-2 4 2 4H5z"/>',
  first: '<path d="M18 5l-7 7 7 7"/><path d="M7 5v14"/>',
  prev: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  last: '<path d="M6 5l7 7-7 7"/><path d="M17 5v14"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  star: '<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
  install: '<path d="M12 3v11"/><path d="M8 11l4 4 4-4"/><path d="M5 19h14"/>',
  swords: '<path d="M4 4l8 8M3 7l4-3M14 16l5 5M19 16l1 4-4-1"/><path d="M20 4l-8 8M21 7l-4-3M10 16l-5 5M5 16l-1 4 4-1"/>',
  chart: '<path d="M4 20V4M4 20h16"/><rect x="7" y="12" width="3" height="5"/><rect x="12" y="8" width="3" height="9"/><rect x="17" y="5" width="3" height="12"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
};
function ic(name, cls) {
  const d = P[name] || '';
  return `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}
root.IC = ic;
})(window);
