export interface Effect {
  food?: number;
  wood?: number;
}

export interface EventContext {
  season: string;
  riversideField: boolean;
  hasWell: boolean;
  hasLoggingSite: boolean;
  food: number;
}

export interface EventCard {
  id: string;
  name: string;
  favorable: boolean;
  severe?: boolean;
  eligible?: (context: EventContext) => boolean;
  effect: Effect | ((context: EventContext) => Effect);
  response?: { label: string; effect: Effect };
}

export const DROUGHT_FOOD_LOSS = { withWell: 1, withoutWell: 3 } as const;

export const EVENTS: readonly EventCard[] = [
  { id: "peddler", name: "Passing peddler", favorable: true, effect: { food: 1 }, response: { label: "Help unload for 3 food", effect: { food: 3 } } },
  { id: "neighbors", name: "Gift from neighbors", favorable: true, effect: { food: 1 } },
  { id: "timber", name: "Seasoned timber", favorable: true, effect: { wood: 1 }, response: { label: "Stack a spare load for 3 wood", effect: { wood: 3 } } },
  { id: "preserved", name: "Well-preserved stores", favorable: true, effect: { food: 1 } },
  { id: "boughs", name: "Fallen boughs", favorable: true, effect: { wood: 2 }, eligible: c => c.hasLoggingSite },
  { id: "fish", name: "Good fishing", favorable: true, effect: { food: 2 }, eligible: c => c.season !== "winter" },
  { id: "mice", name: "Mice in the stores", favorable: false, effect: { food: -1 }, eligible: c => c.food > 0 },
  { id: "damp", name: "Damp firewood", favorable: false, effect: { wood: -1 }, response: { label: "Dry the usable timber for 2 wood", effect: { wood: 2 } } },
  { id: "rations", name: "Rations spoil", favorable: false, effect: { food: -1 } },
  { id: "repairs", name: "Routine repairs", favorable: false, effect: { wood: -1 } },
  { id: "supplies", name: "Extra provisions used", favorable: false, effect: { food: -1 } },
  { id: "flood", name: "River floods the fields", favorable: false, severe: true, effect: { food: -3 }, eligible: c => c.riversideField && c.season !== "winter", response: { label: "Recover exposed sacks for 2 food", effect: { food: 2 } } },
  { id: "drought", name: "Summer drought", favorable: false, severe: true, effect: c => ({ food: -(c.hasWell ? DROUGHT_FOOD_LOSS.withWell : DROUGHT_FOOD_LOSS.withoutWell) }), eligible: c => c.season === "summer" },
];
