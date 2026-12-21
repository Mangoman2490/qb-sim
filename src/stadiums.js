// Stadium styles, loosely based on what each team's real home is known for (roof type, deck shape,
// an open end, what you see past the stands). Inspired by, not copies of, the real buildings.
//
// roof:     'open' | 'dome' (closed roof) | 'oculus' (roof with an opening) | 'canopy' (see-through roof)
//           | 'ring' (roof over the seats only) | 'wings' (roofs over the sideline seats only)
// decks:    deck heights: 1 = normal, bigger = taller and deeper
// sides:    per-side size of the stands: { L, R, F, N } (left/right sideline, far/near end; F is the end you face)
// tower:    'L' | 'R' — a tall suite tower along one sideline
// columns:  true — a row of columns along the top of the sideline stands
// board:    'far' (big end-zone video board) | 'ends' | 'center' (center-hung over midfield)
// backdrop: 'mountains' | 'skyline' | 'lake' | 'palms' | 'river' — scenery past the far end
// roofColor: for dome/canopy roofs
export const STADIUMS = {
  BUF: { roof: 'ring', decks: [1, 0.8], board: 'far', note: 'cold-weather bowl with a canopy over the seats' },
  MIA: { roof: 'ring', decks: [1, 1], backdrop: 'palms', board: 'ends', note: 'open bowl with a sun canopy over the seats' },
  NE:  { roof: 'open', decks: [1, 1], sides: { F: 0.55 }, board: 'far', backdrop: 'skyline', note: 'lower end zone with a giant video board' },
  NYK: { roof: 'open', decks: [1.15, 1.2], board: 'ends', backdrop: 'skyline', note: 'huge plain three-tier bowl' },
  NYE: { roof: 'open', decks: [1.15, 1.2], board: 'ends', backdrop: 'skyline', note: 'huge plain three-tier bowl' },
  BAL: { roof: 'open', decks: [1, 1.05], board: 'ends', backdrop: 'skyline', note: 'downtown open-air bowl' },
  CIN: { roof: 'open', decks: [1, 1], sides: { F: 0.6, N: 0.6 }, board: 'ends', backdrop: 'river', note: 'tall sidelines, low ends, riverfront' },
  CLE: { roof: 'open', decks: [1, 0.9], board: 'ends', backdrop: 'lake', note: 'lakefront bowl' },
  PIT: { roof: 'open', decks: [1, 1], sides: { F: 0.15 }, board: 'far', backdrop: 'skyline', note: 'horseshoe, open end facing the city' },
  HOU: { roof: 'oculus', decks: [1, 1.1], board: 'ends', roofColor: '#cfd6de', note: 'retractable roof (cracked open)' },
  IND: { roof: 'dome', decks: [1, 1.1], board: 'ends', roofColor: '#d9dde3', note: 'closed retractable roof' },
  JAX: { roof: 'open', decks: [1, 0.9], board: 'ends', backdrop: 'river', note: 'enormous end-zone video boards' },
  TEN: { roof: 'open', decks: [1, 1], board: 'ends', backdrop: 'river', note: 'riverside bowl' },
  DEN: { roof: 'open', decks: [1.1, 1.15], board: 'far', backdrop: 'mountains', note: 'big bowl, mountains in the distance' },
  KC:  { roof: 'open', decks: [1.1, 1.25], board: 'ends', note: 'steep, loud, no roof at all' },
  LV:  { roof: 'dome', decks: [1, 1.1], board: 'ends', roofColor: '#20242b', note: 'sleek dark dome' },
  LAS: { roof: 'canopy', decks: [1.05, 1.15], board: 'center', roofColor: '#eef3f8', note: 'see-through canopy, center-hung board' },
  LAR: { roof: 'canopy', decks: [1.05, 1.15], board: 'center', roofColor: '#eef3f8', note: 'see-through canopy, center-hung board' },
  DAL: { roof: 'oculus', decks: [1.15, 1.25], board: 'center', roofColor: '#c9cfd8', note: 'massive dome, roof open, giant center board' },
  PHI: { roof: 'wings', decks: [1, 1], board: 'ends', backdrop: 'skyline', note: 'open bowl with roof wings over the sidelines' },
  WAS: { roof: 'open', decks: [1, 1.1], board: 'ends', note: 'older three-tier bowl' },
  CHI: { roof: 'open', decks: [0.85, 0.85], columns: true, board: 'far', backdrop: 'lake', note: 'compact lakefront bowl with columns' },
  DET: { roof: 'dome', decks: [1, 1], board: 'ends', roofColor: '#d6dbe1', note: 'downtown dome' },
  GB:  { roof: 'open', decks: [1.15, 0.95], board: 'ends', note: 'classic continuous bowl, end-zone towers' },
  MIN: { roof: 'canopy', decks: [1, 1.1], board: 'ends', roofColor: '#dfe8ef', note: 'clear-panel roof' },
  ATL: { roof: 'oculus', decks: [1, 1.15], board: 'center', roofColor: '#d0d5dc', note: 'dome with an opening and a halo board' },
  CAR: { roof: 'open', decks: [1, 1], board: 'ends', backdrop: 'skyline', note: 'downtown open bowl' },
  NO:  { roof: 'dome', decks: [1.05, 1.15], board: 'ends', roofColor: '#e3e5e8', note: 'classic dome' },
  TB:  { roof: 'open', decks: [1, 0.9], board: 'ends', backdrop: 'palms', note: 'sunny open bowl' },
  ARI: { roof: 'dome', decks: [1, 1.05], board: 'ends', roofColor: '#e4ddd2', note: 'desert dome, roof closed' },
  SF:  { roof: 'open', decks: [1, 0.7], sides: { L: 1.5, R: 0.75 }, tower: 'L', board: 'ends', note: 'tall suite tower on one side, low on the other' },
  SEA: { roof: 'wings', decks: [1, 1.05], sides: { F: 0.4 }, board: 'far', note: 'roof wings over the sidelines, open low end' },
};
export const stadiumFor = (id) => STADIUMS[id] || { roof: 'open', decks: [1, 1], board: 'ends' };
