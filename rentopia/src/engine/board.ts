import type { ColorGroup, TileDef } from './types';

// The city of Port Lumen. Prices and rents follow the classic property-trading
// game's economy; every name here is original.
const s = (i: number, name: string, group: ColorGroup, price: number, rent: number[], houseCost: number): TileDef =>
  ({ i, kind: 'street', name, group, price, rent, houseCost });

export const TILES: TileDef[] = [
  { i: 0, kind: 'go', name: 'Payday' },
  s(1, 'Cobbler Lane', 'brown', 60, [2, 10, 30, 90, 160, 250], 50),
  { i: 2, kind: 'townhall', name: 'Town Hall' },
  s(3, 'Tinker Row', 'brown', 60, [4, 20, 60, 180, 320, 450], 50),
  { i: 4, kind: 'tax', name: 'City Levy', tax: 200 },
  { i: 5, kind: 'station', name: 'North Pier Depot', price: 200 },
  s(6, 'Willow Walk', 'lightblue', 100, [6, 30, 90, 270, 400, 550], 50),
  { i: 7, kind: 'fortune', name: 'Fortune' },
  s(8, 'Juniper Court', 'lightblue', 100, [6, 30, 90, 270, 400, 550], 50),
  s(9, 'Maple Mews', 'lightblue', 120, [8, 40, 100, 300, 450, 600], 50),
  { i: 10, kind: 'jail', name: 'Lockup' },
  s(11, 'Rosewood Avenue', 'pink', 140, [10, 50, 150, 450, 625, 750], 100),
  { i: 12, kind: 'utility', name: 'Glow Works', price: 150 },
  s(13, 'Lilac Terrace', 'pink', 140, [10, 50, 150, 450, 625, 750], 100),
  s(14, 'Peony Plaza', 'pink', 160, [12, 60, 180, 500, 700, 900], 100),
  { i: 15, kind: 'station', name: 'Lantern Line', price: 200 },
  s(16, 'Copper Street', 'orange', 180, [14, 70, 200, 550, 750, 950], 100),
  { i: 17, kind: 'townhall', name: 'Town Hall' },
  s(18, 'Amber Way', 'orange', 180, [14, 70, 200, 550, 750, 950], 100),
  s(19, 'Marigold Square', 'orange', 200, [16, 80, 220, 600, 800, 1000], 100),
  { i: 20, kind: 'parking', name: 'Picnic Park' },
  s(21, 'Ember Boulevard', 'red', 220, [18, 90, 250, 700, 875, 1050], 150),
  { i: 22, kind: 'fortune', name: 'Fortune' },
  s(23, 'Cinder Row', 'red', 220, [18, 90, 250, 700, 875, 1050], 150),
  s(24, 'Scarlet Heights', 'red', 240, [20, 100, 300, 750, 925, 1100], 150),
  { i: 25, kind: 'station', name: 'Harbor Junction', price: 200 },
  s(26, 'Sunflower Drive', 'yellow', 260, [22, 110, 330, 800, 975, 1150], 150),
  s(27, 'Honeycomb Hill', 'yellow', 260, [22, 110, 330, 800, 975, 1150], 150),
  { i: 28, kind: 'utility', name: 'Rain Works', price: 150 },
  s(29, 'Goldfinch Gardens', 'yellow', 280, [24, 120, 360, 850, 1025, 1200], 150),
  { i: 30, kind: 'gotojail', name: 'Busted!' },
  s(31, 'Fern Parkway', 'green', 300, [26, 130, 390, 900, 1100, 1275], 200),
  s(32, 'Mossy Bank', 'green', 300, [26, 130, 390, 900, 1100, 1275], 200),
  { i: 33, kind: 'townhall', name: 'Town Hall' },
  s(34, 'Evergreen Estate', 'green', 320, [28, 150, 450, 1000, 1200, 1400], 200),
  { i: 35, kind: 'station', name: 'Skyway Terminal', price: 200 },
  { i: 36, kind: 'fortune', name: 'Fortune' },
  s(37, 'Sapphire Bay', 'darkblue', 350, [35, 175, 500, 1100, 1300, 1500], 200),
  { i: 38, kind: 'tax', name: 'Yacht Fee', tax: 100 },
  s(39, 'Midnight Crest', 'darkblue', 400, [50, 200, 600, 1400, 1700, 2000], 200),
];

export const JAIL = 10;
export const GO_TO_JAIL = 30;
export const GO_SALARY = 200;
export const JAIL_FINE = 50;
export const STATION_RENT = [0, 25, 50, 100, 200];

export const GROUP_COLORS: Record<ColorGroup, string> = {
  brown: '#8a5a3b',
  lightblue: '#8fd0ee',
  pink: '#e0569b',
  orange: '#f29530',
  red: '#e23d3d',
  yellow: '#f6d13b',
  green: '#2fa866',
  darkblue: '#2b4fb8',
};

export const GROUP_LABEL: Record<ColorGroup, string> = {
  brown: 'Brown', lightblue: 'Sky', pink: 'Rose', orange: 'Orange',
  red: 'Red', yellow: 'Gold', green: 'Green', darkblue: 'Navy',
};

export const BUYABLE = TILES.filter((t) => t.price != null).map((t) => t.i);
export const STATIONS = TILES.filter((t) => t.kind === 'station').map((t) => t.i);
export const UTILITIES = TILES.filter((t) => t.kind === 'utility').map((t) => t.i);

export const GROUPS: Record<ColorGroup, number[]> = (() => {
  const g = {} as Record<ColorGroup, number[]>;
  for (const t of TILES) if (t.group) (g[t.group] ??= []).push(t.i);
  return g;
})();

export const isBuyable = (i: number) => TILES[i].price != null;
