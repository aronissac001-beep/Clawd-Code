// ===== icons.js : the Exodus icon set (inline SVG line icons) and painted scene art for headers =====
// Every icon is drawn on a 24x24 grid with round strokes, so they read as one family next to each other.
const SVGNS = 'http://www.w3.org/2000/svg';
const ICON_PATHS = {
  // yields
  food: 'M12 21V9 M12 13c-3.5 0-5.5-2-6-5 3.3-.2 5.6 1.3 6 5z M12 10c3-.2 5-2 5.6-5-3.2 0-5.3 1.6-5.6 5z M12 17c3 0 5-1.6 5.6-4.2-2.8-.2-5 1.2-5.6 4.2z',
  prod: 'M10.3 3.5h3.4l.5 2.3 1.6.9 2.2-.8 1.7 2.9-1.7 1.6v1.9l1.7 1.6-1.7 2.9-2.2-.8-1.6.9-.5 2.3h-3.4l-.5-2.3-1.6-.9-2.2.8-1.7-2.9 1.7-1.6v-1.9L4.3 8.8 6 5.9l2.2.8 1.6-.9z M12 9.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2z',
  credits: 'M12 2.8l6.4 6.4L12 21.2 5.6 9.2z M5.6 9.2h12.8 M9.2 9.2L12 21.2l2.8-12 M9.2 9.2L12 2.8l2.8 6.4',
  science: 'M9.5 3.5h5 M10.5 3.5v5.2L5.2 18.2a1.6 1.6 0 0 0 1.4 2.3h10.8a1.6 1.6 0 0 0 1.4-2.3L13.5 8.7V3.5 M7.4 14.5h9.2 M10.4 17.4h.01 M13.6 16.6h.01',
  culture: 'M12 3.5c4.7 0 8.5 3.8 8.5 8.5s-3.8 8.5-8.5 8.5c-2.6 0-4.3-1.6-4.3-3.6 0-1.6 1.3-2.6 1.3-4 0-1.2-1-2-2.3-2H5.4C4.4 10.9 3.5 10 3.5 9 4.8 5.8 8.1 3.5 12 3.5z M15.6 8.4h.01 M11.4 7.4h.01 M17 12.6h.01',
  morale: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M8.4 14.2c1.8 2.2 5.4 2.2 7.2 0 M9 9.6h.01 M15 9.6h.01',
  unhappy: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M8.4 16c1.8-2.2 5.4-2.2 7.2 0 M9 9.6h.01 M15 9.6h.01',
  // affinities
  communion: 'M5 19c0-8 5-13 14-14-.4 9-5.6 14-14 14z M5 19l8-8 M9.6 14.4h3.6 M12 12v-3',
  lattice: 'M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z M12 7.6l3.8 2.2v4.4L12 16.4l-3.8-2.2V9.8z M12 2.8v4.8 M20 7.4l-4.2 2.4 M20 16.6l-4.2-2.4 M12 21.2v-4.8 M4 16.6l4.2-2.4 M4 7.4l4.2 2.4',
  lineage: 'M8 3c0 5 8 6 8 9s-8 4-8 9 M16 3c0 5-8 6-8 9s8 4 8 9 M9.5 6.5h5 M9.5 17.5h5',
  // map buttons and HUD
  menu: 'M4.5 7h15 M4.5 12h15 M4.5 17h15',
  world: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M3.5 12h17 M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z',
  lens: 'M2.5 12c2.4-4.2 5.6-6.3 9.5-6.3s7.1 2.1 9.5 6.3c-2.4 4.2-5.6 6.3-9.5 6.3S4.9 16.2 2.5 12z M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z',
  virtues: 'M6.5 4.5h8l3 3v12h-11z M14.5 4.5v3h3 M9.5 12.5l1.8 1.8 3.4-3.6',
  affinity: 'M12 3l2.2 4.5 4.8.7-3.5 3.4.8 4.8L12 14.2l-4.3 2.2.8-4.8L5 8.2l4.8-.7z M12 17.5v3.5 M8 21h8',
  diplomacy: 'M3.5 12.5l3.5-3.5 3 1.5 2.5-2 2.5 2 3-1.5 3.5 3.5 M7 9l-3.5 4 5 5 2-1.5 M17 9l3.5 4-5 5-2-1.5 M10.5 16.5l1.5 1.2 1.5-1.2',
  victory: 'M8 4h8v4.5a4 4 0 0 1-8 0z M8 5.5H5c0 2.6 1.4 4 3.2 4.2 M16 5.5h3c0 2.6-1.4 4-3.2 4.2 M12 12.5v3.5 M8.5 20h7 M9.5 16h5v4h-5z',
  goals: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z M12 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z M17.5 6.5l3-3',
  turn: 'M7 3.5h10 M7 20.5h10 M8 3.5c0 4 8 5 8 8.5s-8 4.5-8 8.5 M16 3.5c0 4-8 5-8 8.5s8 4.5 8 8.5',
  // planet
  veil: 'M4 14.5c1.6-1.6 3.4-1.6 5 0s3.4 1.6 5 0 3.4-1.6 5 0 M4 18.5c1.6-1.6 3.4-1.6 5 0s3.4 1.6 5 0 3.4-1.6 5 0 M8 10a4 4 0 0 1 8 0 M12 4.5v1.5 M7 6.5l1 1 M17 6.5l-1 1',
  storm: 'M5 11a5 5 0 0 1 9.6-2 4 4 0 1 1 1.4 7.7H7.5A3.5 3.5 0 0 1 5 11z M12.5 14l-2 4h3l-2 4',
  colony: 'M3.5 19.5h17 M5.5 19.5a6.5 6.5 0 0 1 13 0 M12 6.5v6.5 M9 9.5h6 M12 4.2v2.3',
  citizens: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3.8 19.5c.5-3.2 2.6-5 5.2-5s4.7 1.8 5.2 5 M16.5 10.5a2.5 2.5 0 1 0 0-5 M17 14.5c2 .3 3.3 1.9 3.7 4.5',
  sat: 'M9.2 9.2l5.6 5.6 M7.8 10.6l-4-4 2.8-2.8 4 4 M16.2 13.4l4 4-2.8 2.8-4-4 M10.5 13.5a2 2 0 1 0 2.9-2.9 M18.5 4.5a3.5 3.5 0 0 1 1 4 M15.8 5.2a1.6 1.6 0 0 1 3 1.2',
  shield: 'M12 3l7.5 2.8v5.4c0 4.6-3.2 8-7.5 9.8-4.3-1.8-7.5-5.2-7.5-9.8V5.8z',
  sword: 'M14.5 4.5h5v5L10 19l-2.5.2L5 16.7l.2-2.5z M13 11l-6.5 6.5 M4.5 15.5l4 4 M3.5 20.5l2-2',
  fire: 'M12 3.5c1 3 4.5 4.8 4.5 9a4.5 4.5 0 0 1-9 0c0-1.8.8-3 2-4 .2 1.6 1 2.6 2 3 0-3-.8-5.6.5-8z',
  laurel: 'M12 20c-4.2-1.4-7-5-7-9.5 M12 20c4.2-1.4 7-5 7-9.5 M5.3 14.2l3.2-.6 M5 10.2l3 .4 M6.4 6.6l2.3 1.4 M18.7 14.2l-3.2-.6 M19 10.2l-3 .4 M17.6 6.6l-2.3 1.4 M12 4.2l1 2.1 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3z',
  // resources, improvements and map marks (also drawn onto the map as cached canvas sprites)
  root: 'M12 21c-2.2-4-3-9-2.2-12.5h4.4C15 12 14.2 17 12 21z M12 8.5C11 6.2 9 5 6.5 5c.9 2.3 2.9 3.4 5.5 3.5z M12 8.5c1-2.3 3-3.5 5.5-3.5-.9 2.3-2.9 3.4-5.5 3.5z',
  beast: 'M4.5 15.5c0-3.6 3-6 7.5-6 3.2 0 5.3 1 6.5 2.6h2l-.6 2.6h-1.6l-1 4.3h-2l-.4-3.2h-5.6l-.4 3.2h-2l-1-4.3z M5.5 12c-1-1.6-1-3.4-.2-5',
  lizard: 'M3.5 18.5c3 .2 4.6-1.6 6.3-3.6 1.6-1.9 3.8-3.2 6-3.1 2.2.1 3.2-1.2 4.4-3.3 M9.5 15l-2.4 2.8 M13.6 12.2l1.2 3.2 M16 11.8l2-2.6 M20.2 8.5l.8-2',
  fish: 'M3 12c3.2-4 8.2-4.8 12-3 1.8.9 3 1.9 4 3-1 1.1-2.2 2.1-4 3-3.8 1.8-8.8 1-12-3z M19 12l2.5-3v6z M8 11.2h.01',
  rock: 'M4 17.5l2.8-8 5.2-3.5 6 3 2 7.5-6.4 3z M6.8 9.5l5.2 3 6-3 M12 12.5v7',
  shell: 'M12 20c-5 0-8-3-8-7.2C4 7.8 7.6 4 12 4s8 3.8 8 8.8c0 4.2-3 7.2-8 7.2z M12 20V5 M12 20L7.2 8 M12 20l4.8-12',
  ore: 'M4 18.5l2.6-8.5h10.8l2.6 8.5z M6.6 10l1.8-4h7.2l1.8 4 M9 14h6 M10.4 18.5l.6-4.5 M13.6 18.5l-.6-4.5',
  crystal: 'M12 2.5l5.2 6.3L12 21.5 6.8 8.8z M6.8 8.8h10.4 M12 2.5v19 M9.3 8.8L12 21.5l2.7-12.7',
  web: 'M12 3v18 M3 12h18 M5.6 5.6l12.8 12.8 M18.4 5.6L5.6 18.4 M12 7.6a4.4 4.4 0 1 1 0 8.8 4.4 4.4 0 0 1 0-8.8z',
  mushroom: 'M4 12c0-4.4 3.6-7.5 8-7.5s8 3.1 8 7.5z M10 12v6.2a2 2 0 0 0 4 0V12 M8.4 9h.01 M15.2 8.4h.01 M12 7h.01',
  flower: 'M12 9.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z M12 9.6C10.6 6.6 12 3.8 12 3.8s1.4 2.8 0 5.8z M14.4 12c3-1.4 5.8 0 5.8 0s-2.8 1.4-5.8 0z M12 14.4c1.4 3 0 5.8 0 5.8s-1.4-2.8 0-5.8z M9.6 12c-3 1.4-5.8 0-5.8 0s2.8-1.4 5.8 0z',
  fern: 'M12 21V4 M12 7.5L8 5.5 M12 7.5l4-2 M12 11.5L7 9.5 M12 11.5l5-2 M12 15.5L7 13.5 M12 15.5l5-2',
  pearl: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z M9.6 9.8a2.6 2.6 0 0 1 2.4-1.4',
  drill: 'M8.5 3.5h7v4L12 11.5 8.5 7.5z M12 11.5V20 M7.5 20.5h9 M6 7.5h12',
  tent: 'M3 20.5l9-15.5 9 15.5z M12 5v15.5 M9 20.5l3-5 3 5',
  fence: 'M5 7.5v13 M12 7.5v13 M19 7.5v13 M2.5 11.5h19 M2.5 16.5h19 M5 7.5l-1 1.5 M12 7.5l-1 1.5 M19 7.5l-1 1.5',
  net: 'M3.5 9c2.8-2 5.7-2 8.5 0s5.7 2 8.5 0 M3.5 15c2.8-2 5.7-2 8.5 0s5.7 2 8.5 0 M7 7v10 M12 7.8v8.4 M17 7v10',
  steps: 'M3 20.5h18 M5 20.5v-4h4v-4h4v-4h4v-4h3',
  bubble: 'M9.5 9a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z M17 4.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M7.6 12.6a2 2 0 0 1 1.9-1.1',
  convoy: 'M2.5 7h11v9h-11z M13.5 10h4l3 3v3h-7z M6.5 18.2a1.8 1.8 0 1 0 0 .01z M16.5 18.2a1.8 1.8 0 1 0 0 .01z',
  pin: 'M12 21v-7 M7 14h10 M9 14l1-9h4l1 9 M9.5 5h5',
  alert: 'M12 3.5L21 19.5H3z M12 9.5v4.5 M12 17h.01',
  build: 'M4 20.5h16 M6 20.5V10l6-4.5 6 4.5v10.5 M10 20.5v-5h4v5 M12 5.5V3',
  drop: 'M12 3.5c3 4 6 7 6 10.5a6 6 0 0 1-12 0c0-3.5 3-6.5 6-10.5z M9.5 14.5a2.6 2.6 0 0 0 2 2.3',
  wave: 'M2.5 9c2.4-2 4.8-2 7.2 0s4.8 2 7.2 0 3.5-1.5 4.6-.8 M2.5 15c2.4-2 4.8-2 7.2 0s4.8 2 7.2 0 3.5-1.5 4.6-.8',
  landing: 'M12 2.5l4 7.5h-8z M8 10h8v3H8z M9.5 13l-2.5 6 M14.5 13l2.5 6 M5 21h14',
  // unit panels, orders and buttons
  heart: 'M12 20C7.2 16.6 3.6 13.6 3.6 9.6a4.4 4.4 0 0 1 8.4-1.9 4.4 4.4 0 0 1 8.4 1.9c0 4-3.6 7-8.4 10.4z',
  swords: 'M4.5 4.5l11 11 M19.5 4.5l-11 11 M13.2 17.8l4.6-4.6 M6.2 13.2l4.6 4.6 M16.4 16.4l3.4 3.4 M7.6 16.4l-3.4 3.4',
  bow: 'M7 3.5c7.5.5 13 6 13.5 13.5 M7 3.5L20.5 17 M3.5 20.5L18.5 5.5 M14.8 5.5h3.7v3.7 M3.5 17v3.5H7',
  moon: 'M19.8 14.2A8.2 8.2 0 0 1 9.8 4.2a8.2 8.2 0 1 0 10 10z',
  skip: 'M5 5.5l7 6.5-7 6.5z M12.5 5.5l7 6.5-7 6.5z',
  orders: 'M10.5 6.5h10 M10.5 12h10 M10.5 17.5h10 M3.5 6.5L5 8l2.7-3 M3.5 12L5 13.5l2.7-3 M3.5 17.5L5 19l2.7-3',
  grid: 'M4.5 4.5h6v6h-6z M13.5 4.5h6v6h-6z M4.5 13.5h6v6h-6z M13.5 13.5h6v6h-6z',
  undo: 'M8 5L4 9l4 4 M4 9h10a5.5 5.5 0 0 1 0 11H9',
  trash: 'M4.5 7h15 M9.5 7V4.5h5V7 M6.5 7l1 13h9l1-13 M10.3 10.5v6 M13.7 10.5v6',
  star: 'M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M15.3 15.3l5.2 5.2',
  question: 'M8.5 8.8a3.5 3.5 0 1 1 5 3.1c-1 .6-1.5 1.2-1.5 2.6 M12 18.5h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  pencil: 'M4.5 19.5l1-4L16 5l3 3L8.5 18.5z M14 7l3 3',
  flag: 'M6 21V4 M6 4.5h11.5l-2.5 4 2.5 4H6',
  dice: 'M5 5h14v14H5z M9 9h.01 M15 9h.01 M12 12h.01 M9 15h.01 M15 15h.01',
  // diplomacy: moods of the other leaders, peace, borders
  peace: 'M3.5 13.5c4 .5 6-1 7.3-3.6C9.5 7 10 4.5 10 4.5c3 .5 5 2.5 5.5 5 1-1.5 2.5-2 4-1.5l1 1.5-2 .8c0 5-3.5 8.2-8.5 8.2-2.5 0-4.5-1-6.5-5z M17.5 9.7h.01',
  door: 'M6 20.5v-16h8.5v16 M3.5 20.5h17 M14.5 6.5l4 1.5v12.5 M11.5 12.5h.01',
  person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6',
  glad: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M7.6 13.3h8.8c-.5 2.7-2.3 4-4.4 4s-3.9-1.3-4.4-4z M7.9 9.9c.5-.9 1.7-.9 2.2 0 M13.9 9.9c.5-.9 1.7-.9 2.2 0',
  flat: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M8.5 15h7 M9 10h.01 M15 10h.01',
  wary: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M8.5 16l7-1.7 M9 10.7h.01 M15 10.7h.01 M13.5 8.4l3-.8',
  angry: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M8.5 16.4c1.6-2 5.4-2 7 0 M7.6 8.4l3.2 1.5 M16.4 8.4l-3.2 1.5 M9.5 11.8h.01 M14.5 11.8h.01',
  // knowledge, artifacts, colony kinds and story choices
  scroll: 'M7 4.5h10.5a2 2 0 0 1 2 2V8h-4 M7 4.5a2 2 0 0 0-2 2V17 M15.5 6.5v12a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V17h8v1.5a2 2 0 0 0 2 2 M8 8.5h4.5 M8 12h4.5',
  bulb: 'M9.3 17.5h5.4 M10 20.5h4 M12 3.5a6 6 0 0 0-3.6 10.8c.6.6.9 1.5.9 3.2h5.4c0-1.7.3-2.6.9-3.2A6 6 0 0 0 12 3.5z',
  bolt: 'M13 3L5.5 13.5h5.2L10 21l7.8-10.8h-5.4z',
  book: 'M12 6.5C10 5 7 4.5 4 5v13.5c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z M12 6.5V20',
  robot: 'M6 9h12v9.5H6z M12 9V5.5 M12 4.5h.01 M9.5 12.7h.01 M14.5 12.7h.01 M9.5 16h5 M3.5 12v4 M20.5 12v4',
  tower: 'M6 20.5V10.5l-1.5-1.5V4.5h3v2h3v-2h3v2h3v-2h3V9L18 10.5v10z M10 20.5v-4.5a2 2 0 0 1 4 0v4.5',
  skull: 'M12 3.5c-4.7 0-7.8 3.2-7.8 7.3 0 2.7 1.3 4.4 3 5.5v3.2h9.6v-3.2c1.7-1.1 3-2.8 3-5.5 0-4.1-3.1-7.3-7.8-7.3z M9 10.4a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z M15 10.4a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z M10.5 19.5v-2 M13.5 19.5v-2',
  key: 'M8 8.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M11.2 10.2L20.5 4.5 M17 6.7l2.3 3.2 M14 8.5l1.7 2.5',
  crown: 'M5 19h14 M5 16L3.5 7.5l5 4L12 5l3.5 6.5 5-4L19 16z',
  lock: 'M6 10.5h12v10H6z M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5 M12 14.5v2.5',
  box: 'M4 8l8-4 8 4v8.5l-8 4-8-4z M4 8l8 4 8-4 M12 12v8.5',
  compass: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M15.8 8.2l-2.3 5.3-5.3 2.3 2.3-5.3z',
  anchor: 'M12 7.5V20 M12 3.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z M8.5 10.5h7 M4.5 13.5c.5 4 3.5 6.5 7.5 6.5s7-2.5 7.5-6.5 M3.5 15.5l1-2 2.3 1 M20.5 15.5l-1-2-2.3 1',
  ship: 'M3.5 14h17l-2.5 5.5H6z M7 14V9.5h8V14 M11 9.5V4.5l4.5 2.5',
  sun: 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z M12 2.5v2 M12 19.5v2 M2.5 12h2 M19.5 12h2 M5.3 5.3l1.4 1.4 M17.3 17.3l1.4 1.4 M18.7 5.3l-1.4 1.4 M6.7 17.3l-1.4 1.4',
  tree: 'M12 21v-9 M12 3.5c-3.7 0-6.5 2.4-6.5 5.5s2.8 5.5 6.5 5.5 6.5-2.4 6.5-5.5-2.8-5.5-6.5-5.5z M12 12l2.5-2.5 M8.5 21h7',
  wrench: 'M14.5 4.2a4.8 4.8 0 0 0-5 6.6L4 16.3 7.7 20l5.5-5.5a4.8 4.8 0 0 0 6.6-5l-3 2.6-3.2-1.7.1-3.4z',
  rocket: 'M12 3c3 2.2 4.3 5.4 4.3 9v4H7.7v-4C7.7 8.4 9 5.2 12 3z M7.7 12L5 15.5v3L7.7 16 M16.3 12l2.7 3.5v3L16.3 16 M10.5 19l1.5 2.5 1.5-2.5 M12 9.5h.01',
  lander: 'M3.5 13.5c0-2 3.8-3.5 8.5-3.5s8.5 1.5 8.5 3.5S16.7 17 12 17s-8.5-1.5-8.5-3.5z M8 10.3c0-2.8 1.6-4.8 4-4.8s4 2 4 4.8 M8 19l-1 1.5 M12 19.5V21 M16 19l1 1.5',
  nest: 'M12 8c-3 0-4.5 2.5-4.5 6s1.8 6 4.5 6 4.5-2.5 4.5-6-1.5-6-4.5-6z M9.5 8.4a2.6 2.6 0 0 1 5 0 M8 4l2 2.5 M16 4l-2 2.5 M3.5 10.5l4 1.5 M20.5 10.5l-4 1.5 M3.5 18.5L7.7 17 M20.5 18.5L16.3 17 M12 8v12',
  disk: 'M5 4.5h11l3 3v12H5z M8 4.5v5h7v-5 M8 19.5v-6h8v6',
  relic: 'M9 3.5h6 M10 3.5v3c-3 1.2-4.5 3.5-4.5 6.5 0 4 2.5 7.5 6.5 7.5s6.5-3.5 6.5-7.5c0-3-1.5-5.3-4.5-6.5v-3 M5.8 11.5h12.4 M6 15h12',
  medal: 'M12 10a5 5 0 1 0 0 10 5 5 0 0 0 0-10z M8.5 3.5l3.5 6.5 3.5-6.5 M12 13.5v3',
  orb: 'M12 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M7 20.5h10 M8.5 9a4 4 0 0 1 3-2.5',
  scales: 'M12 4v16.5 M8 20.5h8 M5 7h14 M5 7l-2.5 6h5z M19 7l-2.5 6h5z',
  bank: 'M4 9.5L12 4l8 5.5z M5.5 9.5v8 M10 9.5v8 M14 9.5v8 M18.5 9.5v8 M3.5 20.5h17 M4.5 17.5h15',
  med: 'M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5z',
  atom: 'M12 12h.01 M12 3.5c2.2 0 4 3.8 4 8.5s-1.8 8.5-4 8.5-4-3.8-4-8.5 1.8-8.5 4-8.5z M4.6 7.8c1.1-1.9 5.3-1.5 9.4.9s6.5 5.7 5.4 7.6-5.3 1.5-9.4-.9-6.5-5.7-5.4-7.6z M19.4 7.8c-1.1-1.9-5.3-1.5-9.4.9s-6.5 5.7-5.4 7.6 5.3 1.5 9.4-.9 6.5-5.7 5.4-7.6z',
  bell: 'M12 4a5 5 0 0 0-5 5c0 4-1.5 6-2.5 7.5h15C18.5 15 17 13 17 9a5 5 0 0 0-5-5z M10 19.5a2 2 0 0 0 4 0',
  bag: 'M6 10a6 6 0 0 1 12 0v10.5H6z M9.5 4.5a2.5 2.5 0 0 1 5 0 M9 20.5V14h6v6.5 M9.5 10.5h5',
  magnet: 'M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4z M6 7.5h4 M14 7.5h4',
  link: 'M10.2 14a4 4 0 0 1 0-5.6l2.3-2.3a4 4 0 0 1 5.6 5.6l-1.3 1.3 M13.8 10a4 4 0 0 1 0 5.6l-2.3 2.3a4 4 0 0 1-5.6-5.6L7.2 11',
  factory: 'M4 20.5V10l5 3.5V10l5 3.5v-8h5.5v15z M8 17h.01 M12 17h.01 M16 17h.01',
  dish: 'M5 8.5C5 14.5 9.5 19 15.5 19z M10.2 13.8L15 9 M14 5a5 5 0 0 1 5 5 M9 21h5',
  spark: 'M11 3.5l1.9 5.6 5.6 1.9-5.6 1.9L11 18.5l-1.9-5.6L3.5 11l5.6-1.9z M18.5 16v4.5 M16.2 18.2h4.6',
  ring: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z M12 4v4.5 M12 15.5V20 M4 12h4.5 M15.5 12H20',
  ice: 'M12 3v18 M4.2 7.5l15.6 9 M19.8 7.5l-15.6 9 M9.5 4.5L12 7l2.5-2.5 M9.5 19.5L12 17l2.5 2.5',
};
// Colors per icon, from the design tokens (see style.css :root).
const ICON_COLOR = { food: 'var(--y-food)', prod: 'var(--y-prod)', credits: 'var(--y-gold)', science: 'var(--y-sci)', culture: 'var(--y-cul)', morale: 'var(--y-hap)', unhappy: 'var(--bad)',
  root: '#ffb06a', beast: '#a6e36f', lizard: '#7fe0a0', fish: '#5fd8ff', rock: '#c8bfe6', shell: '#ffa07a', ore: '#ff9f6a', crystal: '#9fd0ff', web: '#e9e3ff', mushroom: '#ff8ad8', flower: '#ff7ec0', fern: '#9ff0e0', pearl: '#d8f6ff',
  drill: 'var(--y-prod)', tent: 'var(--y-gold)', fence: 'var(--y-prod)', net: 'var(--y-food)', steps: 'var(--y-cul)', bubble: 'var(--aff-communion)', convoy: 'var(--y-gold)', pin: 'var(--acc)', alert: 'var(--warn)', build: 'var(--y-prod)', drop: '#5fd8ff', wave: '#5fd8ff', landing: 'var(--acc)',
  communion: 'var(--aff-communion)', lattice: 'var(--aff-lattice)', lineage: 'var(--aff-lineage)', veil: 'var(--veil)', storm: 'var(--veil)', fire: '#ff8a5c', laurel: 'var(--acc)',
  heart: '#ff8f9c', swords: '#ffc48a', bow: '#ffe08a', shield: '#9fd0ff', star: '#ffe08a', spark: '#ffe08a', glad: 'var(--good)', flat: 'var(--mut)', wary: 'var(--warn)', angry: 'var(--bad)', peace: '#a8f0d0',
  nest: '#ff8ad8', scroll: 'var(--acc)', bulb: '#ffe08a', check: 'var(--good)', crown: '#ffe08a', skull: '#ffb0a8', sun: '#ffd76a', tree: '#8ee86b', ice: '#9fd0ff', med: '#ff9fb0', relic: '#ffc48a', box: '#ffc48a', orb: '#d0b0ff', medal: '#ffe08a' };
function icon(name, size, color) {
  const d = ICON_PATHS[name]; if (!d) return document.createTextNode('');
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'ico ico-' + name);
  if (size) { svg.style.width = size + 'px'; svg.style.height = size + 'px'; }
  const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d);
  svg.style.color = color || ICON_COLOR[name] || 'currentColor';
  svg.appendChild(p);
  return svg;
}
// Emoji in the game's text that have a drawn icon. Text across the UI is scanned and these are swapped for icons,
// so yields and affinities look the same everywhere without rewriting every string.
const EMOJI_ICON = {
  '🎴': 'virtues', '🛰️': 'sat', '⛏️': 'drill', '💧': 'drop', '🚰': 'drop', '🌊': 'wave', '🛬': 'landing', '🎯': 'goals', '🥕': 'root',
  '🦕': 'beast', '🦌': 'beast', '🦏': 'beast', '🐗': 'beast', '🦣': 'beast', '🐾': 'beast', '🦔': 'beast', '🦎': 'lizard', '🐠': 'fish', '🦈': 'fish', '🐡': 'fish', '🐙': 'fish', '🧜': 'fish',
  '🪨': 'rock', '🧱': 'rock', '🗿': 'rock', '🦴': 'rock', '🐚': 'shell', '🔷': 'crystal', '💎': 'crystal', '🕸️': 'web', '🌺': 'flower', '🌸': 'flower', '🫧': 'pearl',
  '🚚': 'convoy', '🚙': 'convoy', '🏍️': 'convoy', '👥': 'citizens', '🌾': 'food', '🌱': 'food', '🪴': 'food', '🫛': 'food', '⚙️': 'prod', '⚒️': 'prod', '🛠️': 'prod', '🏗️': 'prod', '🏗': 'prod',
  '💠': 'credits', '💰': 'credits', '💱': 'credits', '🪙': 'credits', '🔬': 'science', '🧪': 'science', '🧫': 'science', '🎭': 'culture', '🎨': 'culture', '🌿': 'communion', '⬢': 'lattice',
  '🧬': 'lineage', '🌫️': 'veil', '🌧️': 'veil', '⛈️': 'storm', '🔥': 'fire', '💥': 'fire', '🧨': 'fire', '💣': 'fire', '♨️': 'fire', '🩸': 'fire', '🤝': 'diplomacy', '❤️': 'heart', '⚔️': 'swords',
  '🗡️': 'sword', '🦾': 'sword', '🏹': 'bow', '🔫': 'bow', '🛡️': 'shield', '🪖': 'shield', '🔰': 'shield', '🕊️': 'peace', '🚪': 'door', '👤': 'person', '🕵️': 'person', '😊': 'glad', '🙂': 'morale',
  '😐': 'flat', '😒': 'wary', '😠': 'angry', '📜': 'scroll', '📒': 'scroll', '🗳️': 'scroll', '💡': 'bulb', '🧠': 'bulb', '⚡': 'bolt', '🔌': 'bolt', '📚': 'book', '🎓': 'book', '🤖': 'robot',
  '🏰': 'tower', '🏯': 'tower', '🗼': 'tower', '💀': 'skull', '🕳️': 'skull', '🔑': 'key', '👑': 'crown', '🔒': 'lock', '🗃️': 'lock', '🗄️': 'lock', '🏦': 'lock', '📦': 'box', '🧺': 'box', '🫙': 'box',
  '🧭': 'compass', '⚓': 'anchor', '🚤': 'ship', '⛴️': 'ship', '🚢': 'ship', '🛥️': 'ship', '🛳️': 'ship', '⛵': 'ship', '☀️': 'sun', '🔆': 'sun', '🌗': 'moon', '🕯️': 'moon',
  '🌳': 'tree', '🌲': 'tree', '🌵': 'tree', '🔧': 'wrench', '🚀': 'rocket', '🛩️': 'rocket', '🛸': 'lander', '🦗': 'nest', '🪲': 'nest', '🐛': 'nest', '🪱': 'nest', '🦂': 'nest', '🐉': 'nest',
  '💾': 'disk', '💽': 'disk', '🏺': 'relic', '🎖️': 'medal', '🔮': 'orb', '⚖️': 'scales', '☯️': 'scales', '🏛️': 'bank', '🏛': 'bank', '🏟️': 'bank', '🎪': 'bank', '🏥': 'med', '⚕️': 'med',
  '⚛️': 'atom', '☢️': 'atom', '📯': 'bell', '🎶': 'bell', '🎼': 'bell', '🏀': 'bell', '🎒': 'bag', '🧲': 'magnet', '⛓️': 'link', '🧶': 'link', '🚡': 'link', '🏭': 'factory', '📡': 'dish', '📶': 'dish',
  '✨': 'spark', '💫': 'spark', '🌠': 'spark', '🌌': 'spark', '🎉': 'spark', '⭕': 'ring', '🧊': 'ice', '🌍': 'world', '🗺️': 'world', '👁️': 'lens', '👁': 'lens', '🔭': 'lens', '🔍': 'search',
  '🗑': 'trash', '🧹': 'fire', '⭐': 'star', '🎲': 'dice', '🏳️': 'flag', '❔': 'question', '❓': 'question', '❗': 'alert', '⏳': 'turn',
  '🏠': 'colony', '🏡': 'colony', '🏙️': 'colony', '🏕️': 'colony', '📌': 'pin', '🍄': 'mushroom', '🐑': 'fence', '🏆': 'victory', '📈': 'steps', '↶': 'undo', '✎': 'pencil', '✓': 'check',
};
for (const k of Object.keys(EMOJI_ICON)) if (k.endsWith('\uFE0F')) EMOJI_ICON[k.slice(0, -1)] = EMOJI_ICON[k]; // the same symbol without its emoji variation mark
// Log and toast text: emoji that have no drawn icon are dropped (they render as a different font on every phone), and so are
// the brackets and spaces they leave behind. Emoji with an icon stay and become that icon when the text is shown.
const STRAY_EMOJI = /(?:[\u{1F000}-\u{1FAFF}]|[\u2600-\u27BF\u2B00-\u2BFF\u2300-\u23FF](?=\uFE0F)|[\u26A0-\u26FF\u2728\u2753-\u2757\u2B50\u23F3])\uFE0F?(?:\u200D(?:[\u{1F000}-\u{1FAFF}]|[\u2600-\u27BF])\uFE0F?)*/gu;
function plainMsg(s) {
  if (typeof s !== 'string' || Settings.get('emojiIcons') === true) return s;
  return s.replace(STRAY_EMOJI, m => EMOJI_ICON[m] || EMOJI_ICON[m.replace(/\uFE0F/g, '')] ? m : '').replace(/\(\s*\)/g, '').replace(/^[\s:·]+/, '').replace(/ {2,}/g, ' ').replace(/ ([.,:;])/g, '$1');
}
const EMOJI_RE = new RegExp('(' + Object.keys(EMOJI_ICON).sort((a, b) => b.length - a.length).join('|') + ')');
function iconizeNode(root) {
  if (!root || Settings.get('emojiIcons') === true) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => /[^\x00-\u218F]/.test(n.nodeValue) && EMOJI_RE.test(n.nodeValue) && !(n.parentElement && n.parentElement.closest('textarea,input,svg,.noicon')) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
  const list = []; let n; while ((n = walker.nextNode())) list.push(n);
  for (const t of list) {
    const parts = t.nodeValue.split(EMOJI_RE), frag = document.createDocumentFragment();
    for (const part of parts) { if (!part) continue; const k = EMOJI_ICON[part]; frag.appendChild(k ? icon(k) : document.createTextNode(part)); }
    t.parentNode.replaceChild(frag, t);
  }
}
let _iconQ = new Set(), _iconT = 0;
function watchIcons() {
  const roots = ['hud', 'screens', 'toasts', 'modal', 'sel'].map(id => document.getElementById(id)).filter(Boolean);
  const mo = new MutationObserver(muts => {
    for (const m of muts) for (const nd of m.addedNodes) if (nd.nodeType === 1 || nd.nodeType === 3) _iconQ.add(nd.nodeType === 3 ? nd.parentNode : nd);
    if (!_iconT) _iconT = requestAnimationFrame(() => { _iconT = 0; const q = Array.from(_iconQ); _iconQ.clear(); for (const r of q) if (r && r.isConnected) iconizeNode(r); });
  });
  for (const r of roots) { mo.observe(r, { childList: true, subtree: true, characterData: false }); iconizeNode(r); }
}

// ---- painted scene art: an alien horizon used for dialog and screen headers ----
// opts: { seed, tint (hex), ark (bool), storm (bool), h }
const _sceneCache = new Map();
function sceneArt(w, h, opts) {
  opts = opts || {};
  const dpr = Math.min(2, window.devicePixelRatio || 1), key = [w, h, dpr, opts.seed, opts.tint, opts.ark, opts.storm, opts.night, opts.arkX, opts.arkY, opts.arkScale].join('|');
  if (_sceneCache.has(key)) { const c0 = _sceneCache.get(key), c = document.createElement('canvas'); c.width = c0.width; c.height = c0.height; c.getContext('2d').drawImage(c0, 0, 0); c.className = 'scene'; return c; }
  const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.className = 'scene';
  const x = c.getContext('2d'); x.scale(dpr, dpr);
  let s = 0; for (const ch of String(opts.seed || 'veyra')) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const tint = opts.tint || '#4fe3c1';
  // sky
  const sky = x.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#120634'); sky.addColorStop(0.55, '#2a1157'); sky.addColorStop(1, '#0d3a44');
  x.fillStyle = sky; x.fillRect(0, 0, w, h);
  // stars
  for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.6})`; x.fillRect(rnd() * w, rnd() * h * 0.6, rnd() < 0.15 ? 1.6 : 1, rnd() < 0.15 ? 1.6 : 1); }
  // aurora in the affinity tint
  x.globalCompositeOperation = 'lighter';
  for (let b = 0; b < 3; b++) {
    const y0 = h * (0.18 + b * 0.11), g = x.createLinearGradient(0, y0 - 20, 0, y0 + 30); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, hexA(tint, 0.22 - b * 0.05)); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, y0);
    for (let i = 0; i <= 12; i++) x.lineTo(w * i / 12, y0 + Math.sin(i * 0.9 + rnd() * 2) * 12);
    x.lineTo(w, y0 + 40); x.lineTo(0, y0 + 40); x.closePath(); x.fill();
  }
  x.globalCompositeOperation = 'source-over';
  // twin moons
  const moon = (mx, my, r, col) => { const g = x.createRadialGradient(mx - r * 0.3, my - r * 0.3, r * 0.1, mx, my, r); g.addColorStop(0, col); g.addColorStop(1, '#3a2a63'); x.fillStyle = g; x.beginPath(); x.arc(mx, my, r, 0, 6.283); x.fill(); x.fillStyle = 'rgba(255,255,255,.08)'; x.beginPath(); x.arc(mx, my, r * 1.6, 0, 6.283); x.fill(); };
  moon(w * (0.72 + rnd() * 0.15), h * 0.22, Math.min(w, h) * 0.13, '#efe4ff'); moon(w * (0.55 + rnd() * 0.1), h * 0.12, Math.min(w, h) * 0.05, '#bfe9ff');
  // storm vortex
  if (opts.storm) { x.save(); x.translate(w * 0.3, h * 0.35); for (let a = 0; a < 3; a++) { x.beginPath(); for (let k = 0; k <= 30; k++) { const f = k / 30, an = a * 2.09 + f * 4, rr = h * 0.4 * f; x.lineTo(Math.cos(an) * rr, Math.sin(an) * rr * 0.45); } x.strokeStyle = 'rgba(255,140,230,.35)'; x.lineWidth = 3; x.stroke(); } x.restore(); }
  // far ridges with crystal spires
  const ridge = (yb, amp, col, spires) => {
    x.fillStyle = col; x.beginPath(); x.moveTo(0, h);
    for (let i = 0; i <= 20; i++) { const px = w * i / 20, py = yb - Math.abs(Math.sin(i * 0.7 + rnd() * 3)) * amp; x.lineTo(px, py); if (spires && rnd() < 0.35) { x.lineTo(px + 3, py - amp * (0.6 + rnd())); x.lineTo(px + 6, py); } }
    x.lineTo(w, h); x.closePath(); x.fill();
  };
  ridge(h * 0.7, h * 0.12, '#1d1145', true); ridge(h * 0.8, h * 0.09, '#140b33', false);
  // glowing fungal forest in the foreground
  for (let i = 0; i < 14; i++) {
    const fx = rnd() * w, fy = h * (0.86 + rnd() * 0.12), r = 6 + rnd() * 14;
    x.strokeStyle = '#0b0620'; x.lineWidth = Math.max(2, r * 0.2); x.beginPath(); x.moveTo(fx, h); x.lineTo(fx, fy); x.stroke();
    x.fillStyle = '#160c34'; x.beginPath(); x.ellipse(fx, fy, r, r * 0.45, 0, Math.PI, 0); x.fill();
    const g = x.createRadialGradient(fx, fy, 0, fx, fy, r * 1.6); g.addColorStop(0, hexA(i % 3 ? tint : '#ff8adf', 0.55)); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.globalCompositeOperation = 'lighter'; x.fillStyle = g; x.beginPath(); x.arc(fx, fy, r * 1.6, 0, 6.283); x.fill(); x.globalCompositeOperation = 'source-over';
  }
  // the ark coming down
  if (opts.ark) {
    const ax = w * (opts.arkX || 0.38), ay = h * (opts.arkY || 0.4), sc = h / 140 * (opts.arkScale || 1);
    const g = x.createLinearGradient(ax, ay, ax, ay + 50 * sc); g.addColorStop(0, hexA(tint, 0.7)); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(ax - 6 * sc, ay + 6 * sc); x.lineTo(ax + 6 * sc, ay + 6 * sc); x.lineTo(ax + 16 * sc, ay + 60 * sc); x.lineTo(ax - 16 * sc, ay + 60 * sc); x.closePath(); x.fill();
    x.fillStyle = '#d9d3ef'; x.strokeStyle = '#0b0620'; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(ax, ay - 16 * sc); x.lineTo(ax + 9 * sc, ay + 6 * sc); x.lineTo(ax - 9 * sc, ay + 6 * sc); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = tint; x.fillRect(ax - 9 * sc, ay + 2 * sc, 18 * sc, 3 * sc);
  }
  // fade into the panel below
  const fade = x.createLinearGradient(0, h * 0.6, 0, h); fade.addColorStop(0, 'rgba(14,9,32,0)'); fade.addColorStop(1, 'rgba(14,9,32,.95)');
  x.fillStyle = fade; x.fillRect(0, 0, w, h);
  _sceneCache.set(key, c);
  if (_sceneCache.size > 24) _sceneCache.delete(_sceneCache.keys().next().value);
  const out = document.createElement('canvas'); out.width = c.width; out.height = c.height; out.getContext('2d').drawImage(c, 0, 0); out.className = 'scene'; return out;
}
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function affColor(key) { const A = AFFINITIES.find(x => x.key === key); return A ? A.color : '#4fe3c1'; }
// Motion: a short pulse when a number changes (skipped when the player prefers reduced motion).
function reduceMotion() { return (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || Settings.get('anim') === 'off'; }
// The animation setting also stills screens, dialogs and pulses (the system-wide preference is handled in the style sheet).
function stillness() { document.documentElement.classList.toggle('still', Settings.get('anim') === 'off'); }
function tickNum(el, v) {
  if (el._last !== undefined && el._last !== v && !reduceMotion()) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  el._last = v;
}
// A dialog header: painted scene, the kind label and a badge icon.
function dlgArt(kind, opts, ic) {
  return h('div', { class: 'art' }, sceneArt(358, 112, opts), h('div', { class: 'evk' }, kind), ic ? h('div', { class: 'badge-ic' }, icon(ic, 22, opts && opts.tint)) : null);
}

// ---- the same icons as canvas sprites for the map (cached per name, size and color) ----
// Emoji drawn on the map go through here first, so resources, improvements and marks share the icon family.
const CANVAS_GLYPH = { '🥕': 'root', '🦕': 'beast', '🦎': 'lizard', '🐠': 'fish', '🪨': 'rock', '🐚': 'shell', '⚙️': 'ore', '🔷': 'crystal', '🕸️': 'web', '🍄': 'mushroom', '💎': 'crystal', '🌺': 'flower', '🌿': 'fern', '🫧': 'pearl',
  '⛏️': 'drill', '🧱': 'rock', '🏕️': 'tent', '🐑': 'fence', '🌱': 'food', '⛵': 'net', '📡': 'sat', '🏡': 'steps', '🚚': 'convoy', '📌': 'pin', '🔥': 'fire', '❗': 'alert', '🏗': 'build' };
const CANVAS_COLOR = { food: '#8ee86b', sat: '#8fb8ff', fire: '#ff8a5c' };
const _p2d = new Map();
function iconSprite(name, px, dpr, color) {
  const d = ICON_PATHS[name]; if (!d) return null;
  let path = _p2d.get(name); if (!path) { path = new Path2D(d); _p2d.set(name, path); }
  const s = Math.ceil(px * dpr * 1.25), c = document.createElement('canvas'); c.width = s; c.height = s;
  const x = c.getContext('2d'), k = px * dpr / 24, off = (s - px * dpr) / 2;
  let col = color || CANVAS_COLOR[name] || ICON_COLOR[name] || '#f1edff';
  if (col.startsWith('var(')) col = getComputedStyle(document.documentElement).getPropertyValue(col.slice(4, -1)).trim() || '#f1edff';
  x.translate(off, off); x.scale(k, k); x.lineCap = 'round'; x.lineJoin = 'round';
  x.strokeStyle = 'rgba(8,4,20,.85)'; x.lineWidth = 4.2; x.stroke(path); // dark halo keeps it readable on any ground
  x.strokeStyle = col; x.lineWidth = 2.1; x.stroke(path);
  return c;
}
