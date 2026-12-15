import type { Deck } from './types';

export type CardEffect =
  | { k: 'advance'; to: number }
  | { k: 'nearest'; kind: 'station' | 'utility' }
  | { k: 'back'; n: number }
  | { k: 'jail' }
  | { k: 'pass' }
  | { k: 'collect'; amount: number }
  | { k: 'pay'; amount: number }
  | { k: 'repairs'; house: number; hotel: number }
  | { k: 'payEach'; amount: number }
  | { k: 'collectEach'; amount: number };

export interface Card { text: string; fx: CardEffect }

export const FORTUNE: Card[] = [
  { text: 'A tailwind carries you home. Advance to Payday and collect $200.', fx: { k: 'advance', to: 0 } },
  { text: 'You win a night at Midnight Crest. Advance there.', fx: { k: 'advance', to: 39 } },
  { text: 'Lantern festival on Ember Boulevard! Advance there. Collect $200 if you pass Payday.', fx: { k: 'advance', to: 21 } },
  { text: 'Rose season. Advance to Rosewood Avenue. Collect $200 if you pass Payday.', fx: { k: 'advance', to: 11 } },
  { text: 'Hop the next train. Advance to the nearest station; if owned, pay double fare.', fx: { k: 'nearest', kind: 'station' } },
  { text: 'Express service! Advance to the nearest station; if owned, pay double fare.', fx: { k: 'nearest', kind: 'station' } },
  { text: 'Meter check. Advance to the nearest Works; if owned, pay 10x your roll.', fx: { k: 'nearest', kind: 'utility' } },
  { text: 'Your lemonade stand turns a profit. Collect $50.', fx: { k: 'collect', amount: 50 } },
  { text: 'Bail Pass. Keep this card to walk out of the Lockup for free.', fx: { k: 'pass' } },
  { text: 'You forgot your umbrella. Go back 3 spaces.', fx: { k: 'back', n: 3 } },
  { text: 'Caught jaywalking in a parade. Go straight to the Lockup.', fx: { k: 'jail' } },
  { text: 'Spring cleaning: pay $25 per house and $100 per hotel.', fx: { k: 'repairs', house: 25, hotel: 100 } },
  { text: 'Parking ticket on the pier. Pay $15.', fx: { k: 'pay', amount: 15 } },
  { text: 'Sightseeing tour. Take a ride to North Pier Depot. Collect $200 if you pass Payday.', fx: { k: 'advance', to: 5 } },
  { text: 'You were voted Mayor for a day. Pay each player $50.', fx: { k: 'payEach', amount: 50 } },
  { text: 'Your startup gets acquired. Collect $150.', fx: { k: 'collect', amount: 150 } },
];

export const TOWNHALL: Card[] = [
  { text: 'Town parade passes Payday. Advance there and collect $200.', fx: { k: 'advance', to: 0 } },
  { text: 'Clerical error at Town Hall in your favour. Collect $200.', fx: { k: 'collect', amount: 200 } },
  { text: 'Vet bill for your goldfish. Pay $50.', fx: { k: 'pay', amount: 50 } },
  { text: 'You sell a painting at the street fair. Collect $50.', fx: { k: 'collect', amount: 50 } },
  { text: 'Bail Pass. Keep this card to walk out of the Lockup for free.', fx: { k: 'pass' } },
  { text: 'Your parking karma ran out. Go straight to the Lockup.', fx: { k: 'jail' } },
  { text: 'Your savings jar is full. Collect $100.', fx: { k: 'collect', amount: 100 } },
  { text: 'Overpaid your water bill. Collect $20.', fx: { k: 'collect', amount: 20 } },
  { text: "It's your birthday! Collect $10 from each player.", fx: { k: 'collectEach', amount: 10 } },
  { text: 'Your old bond matures. Collect $100.', fx: { k: 'collect', amount: 100 } },
  { text: 'Sprained ankle at the dance. Pay $100 in clinic fees.', fx: { k: 'pay', amount: 100 } },
  { text: 'Pottery class tuition. Pay $50.', fx: { k: 'pay', amount: 50 } },
  { text: 'You consult on the new harbour bridge. Collect $25.', fx: { k: 'collect', amount: 25 } },
  { text: 'Pothole season: pay $40 per house and $115 per hotel.', fx: { k: 'repairs', house: 40, hotel: 115 } },
  { text: 'Second place in the pie contest. Collect $10.', fx: { k: 'collect', amount: 10 } },
  { text: 'A long-lost aunt leaves you a teapot full of coins. Collect $100.', fx: { k: 'collect', amount: 100 } },
];

export const DECKS: Record<Deck, Card[]> = { fortune: FORTUNE, townhall: TOWNHALL };
