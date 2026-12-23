// League reference data: real cities, team names, colors, divisions and playoff format.
// Players, coaches and personalities are original. Players can rename anything in the Team Editor.
// Keep the ids as they are (saves and stadiums use them); abbr is what the game shows.

// conf: 'AFC'/'NFC' are generic conference labels; we show them as "American"/"National"
export const TEAMS = [
  // American East
  { id: 'BUF', city: 'Buffalo', name: 'Bills', c1: '#00338D', c2: '#C60C30', conf: 'AFC', div: 'East', roof: 'open', climate: 'cold' },
  { id: 'MIA', city: 'Miami', name: 'Dolphins', c1: '#008E97', c2: '#FC4C02', conf: 'AFC', div: 'East', roof: 'open', climate: 'hot' },
  { id: 'NE', city: 'New England', name: 'Patriots', c1: '#002244', c2: '#C60C30', conf: 'AFC', div: 'East', roof: 'open', climate: 'cold' },
  { id: 'NYK', city: 'New York', name: 'Jets', abbr: 'NYJ', c1: '#125740', c2: '#FFFFFF', conf: 'AFC', div: 'East', roof: 'open', climate: 'cold' },
  // American North
  { id: 'BAL', city: 'Baltimore', name: 'Ravens', c1: '#241773', c2: '#9E7C0C', conf: 'AFC', div: 'North', roof: 'open', climate: 'mild' },
  { id: 'CIN', city: 'Cincinnati', name: 'Bengals', c1: '#FB4F14', c2: '#101820', conf: 'AFC', div: 'North', roof: 'open', climate: 'cold' },
  { id: 'CLE', city: 'Cleveland', name: 'Browns', c1: '#311D00', c2: '#FF3C00', conf: 'AFC', div: 'North', roof: 'open', climate: 'cold' },
  { id: 'PIT', city: 'Pittsburgh', name: 'Steelers', c1: '#FFB612', c2: '#101820', conf: 'AFC', div: 'North', roof: 'open', climate: 'cold' },
  // American South
  { id: 'HOU', city: 'Houston', name: 'Texans', c1: '#03202F', c2: '#A71930', conf: 'AFC', div: 'South', roof: 'dome', climate: 'hot' },
  { id: 'IND', city: 'Indianapolis', name: 'Colts', c1: '#002C5F', c2: '#A2AAAD', conf: 'AFC', div: 'South', roof: 'dome', climate: 'mild' },
  { id: 'JAX', city: 'Jacksonville', name: 'Jaguars', c1: '#006778', c2: '#D7A22A', conf: 'AFC', div: 'South', roof: 'open', climate: 'hot' },
  { id: 'TEN', city: 'Tennessee', name: 'Titans', c1: '#0C2340', c2: '#4B92DB', conf: 'AFC', div: 'South', roof: 'open', climate: 'mild' },
  // American West
  { id: 'DEN', city: 'Denver', name: 'Broncos', c1: '#FB4F14', c2: '#002244', conf: 'AFC', div: 'West', roof: 'open', climate: 'snow' },
  { id: 'KC', city: 'Kansas City', name: 'Chiefs', c1: '#E31837', c2: '#FFB81C', conf: 'AFC', div: 'West', roof: 'open', climate: 'cold' },
  { id: 'LV', city: 'Las Vegas', name: 'Raiders', c1: '#000000', c2: '#A5ACAF', conf: 'AFC', div: 'West', roof: 'dome', climate: 'hot' },
  { id: 'LAS', city: 'Los Angeles', name: 'Chargers', abbr: 'LAC', c1: '#0080C6', c2: '#FFC20E', conf: 'AFC', div: 'West', roof: 'dome', climate: 'mild' },
  // National East
  { id: 'DAL', city: 'Dallas', name: 'Cowboys', c1: '#041E42', c2: '#869397', conf: 'NFC', div: 'East', roof: 'dome', climate: 'hot' },
  { id: 'NYE', city: 'New York', name: 'Giants', abbr: 'NYG', c1: '#0B2265', c2: '#A71930', conf: 'NFC', div: 'East', roof: 'open', climate: 'cold' },
  { id: 'PHI', city: 'Philadelphia', name: 'Eagles', c1: '#004C54', c2: '#A5ACAF', conf: 'NFC', div: 'East', roof: 'open', climate: 'cold' },
  { id: 'WAS', city: 'Washington', name: 'Commanders', c1: '#5A1414', c2: '#FFB612', conf: 'NFC', div: 'East', roof: 'open', climate: 'mild' },
  // National North
  { id: 'CHI', city: 'Chicago', name: 'Bears', c1: '#0B162A', c2: '#C83803', conf: 'NFC', div: 'North', roof: 'open', climate: 'wind' },
  { id: 'DET', city: 'Detroit', name: 'Lions', c1: '#0076B6', c2: '#B0B7BC', conf: 'NFC', div: 'North', roof: 'dome', climate: 'cold' },
  { id: 'GB', city: 'Green Bay', name: 'Packers', c1: '#203731', c2: '#FFB612', conf: 'NFC', div: 'North', roof: 'open', climate: 'snow' },
  { id: 'MIN', city: 'Minnesota', name: 'Vikings', c1: '#4F2683', c2: '#FFC62F', conf: 'NFC', div: 'North', roof: 'dome', climate: 'snow' },
  // National South
  { id: 'ATL', city: 'Atlanta', name: 'Falcons', c1: '#A71930', c2: '#101820', conf: 'NFC', div: 'South', roof: 'dome', climate: 'mild' },
  { id: 'CAR', city: 'Carolina', name: 'Panthers', c1: '#0085CA', c2: '#101820', conf: 'NFC', div: 'South', roof: 'open', climate: 'mild' },
  { id: 'NO', city: 'New Orleans', name: 'Saints', c1: '#D3BC8D', c2: '#101820', conf: 'NFC', div: 'South', roof: 'dome', climate: 'hot' },
  { id: 'TB', city: 'Tampa Bay', name: 'Buccaneers', c1: '#D50A0A', c2: '#34302B', conf: 'NFC', div: 'South', roof: 'open', climate: 'hot' },
  // National West
  { id: 'ARI', city: 'Arizona', name: 'Cardinals', c1: '#97233F', c2: '#101820', conf: 'NFC', div: 'West', roof: 'dome', climate: 'hot' },
  { id: 'LAR', city: 'Los Angeles', name: 'Rams', c1: '#003594', c2: '#FFA300', conf: 'NFC', div: 'West', roof: 'dome', climate: 'mild' },
  { id: 'SF', city: 'San Francisco', name: '49ers', c1: '#AA0000', c2: '#B3995D', conf: 'NFC', div: 'West', roof: 'open', climate: 'mild' },
  { id: 'SEA', city: 'Seattle', name: 'Seahawks', c1: '#002244', c2: '#69BE28', conf: 'NFC', div: 'West', roof: 'open', climate: 'rain' },
];
export const CONF_NAME = { AFC: 'AFC', NFC: 'NFC' };

export const COLLEGES = [
  { id: 'ALA', name: 'Alabama', tier: 'Blue blood', stock: 4 },
  { id: 'UGA', name: 'Georgia', tier: 'Blue blood', stock: 4 },
  { id: 'MICH', name: 'Michigan', tier: 'Blue blood', stock: 4 },
  { id: 'TEX', name: 'Texas', tier: 'Blue blood', stock: 4 },
  { id: 'OSU', name: 'Ohio State', tier: 'Blue blood', stock: 4 },
  { id: 'ORE', name: 'Oregon', tier: 'Powerhouse', stock: 3 },
  { id: 'LSU', name: 'LSU', tier: 'Powerhouse', stock: 3 },
  { id: 'UCLA', name: 'UCLA', tier: 'Solid program', stock: 2 },
  { id: 'VT', name: 'Virginia Tech', tier: 'Solid program', stock: 2 },
  { id: 'SJSU', name: 'San Jose State', tier: 'Mid-major', stock: 1 },
];

export const ARCHETYPES = [
  { id: 'scrambler', name: 'Scrambler', blurb: 'Extends plays with his legs and gets the ball out fast.', bonus: { mobility: 1, release: 1 } },
  { id: 'gunslinger', name: 'Gunslinger', blurb: 'Huge arm. Every window is open if the ball gets there fast enough.', bonus: { arm: 2 } },
  { id: 'general', name: 'Field General', blurb: 'Sees everything. Starts with an extra audible and a wider view.', bonus: { knowledge: 1, vision: 1 } },
];

export const QB_ATTRS = [
  { id: 'arm', name: 'Arm', desc: 'How far and how fast you can throw.' },
  { id: 'accuracy', name: 'Accuracy', desc: 'How close throws land to where you aimed.' },
  { id: 'release', name: 'Release', desc: 'Time from tap to the ball leaving your hand.' },
  { id: 'vision', name: 'Vision', desc: 'Widens your field of view.' },
  { id: 'mobility', name: 'Mobility', desc: 'RUN button shows up sooner, faster scrambles, more jukes.' },
  { id: 'knowledge', name: 'Knowledge', desc: 'More audibles; at 6, motion every play; at 8, sack alerts and coverage reads.' },
  { id: 'stamina', name: 'Stamina', desc: 'Keeps your release quick and throws accurate late in games.' },
];
export const ATTR_MAX = 10;

export const FIRST = ['Jalen', 'Marcus', 'Tyler', 'Devin', 'Caleb', 'Brandon', 'Isaiah', 'Trey', 'Andre', 'Cole', 'Darius', 'Mason', 'Jaylen', 'Nick', 'Malik', 'Derek', 'Austin', 'Xavier', 'Logan', 'Terrell', 'Kendall', 'Bryce', 'Jordan', 'Cam', 'Quentin', 'Reggie', 'Elijah', 'Tre', 'Zach', 'Dante', 'Chase', 'Brady', 'Keon', 'Omar', 'Luke', 'Rashad', 'Grant', 'Miles', 'Jamal', 'Wyatt', 'Kyler', 'Damon', 'Evan', 'Josh', 'Ty', 'Hunter', 'Corey', 'Desmond', 'Avery', 'Shane'];
export const LAST = ['Carter', 'Brooks', 'Hollis', 'Mercer', 'Banks', 'Whitfield', 'Okafor', 'Delgado', 'Pruitt', 'Langford', 'Sutton', 'Rowe', 'McBride', 'Fontaine', 'Gaines', 'Holloway', 'Vance', 'Ellison', 'Tatum', 'Ashby', 'Crenshaw', 'Duvall', 'Pierce', 'Kingsley', 'Odom', 'Barlow', 'Sinclair', 'Hargrove', 'Mbeki', 'Lowery', 'Strickland', 'Bishop', 'Garrison', 'Nwosu', 'Calloway', 'Redd', 'Thornton', 'Wilder', 'Abernathy', 'Castillo', 'Haynes', 'Merritt', 'Quarles', 'Rhodes', 'Talley', 'Underwood', 'Winslow', 'Yates', 'Zeller', 'Bledsoe'];

// fictional TV hot-take personality
export const ANALYST = { name: 'Rex Blarney', show: 'Hot Take Tonight' };

export const STAR_POS = ['QB', 'RB', 'WR', 'WR', 'TE', 'EDGE', 'LB', 'CB', 'S'];

// RB committee: share of snaps for the RB2, from the rating gap. A much better RB1 is the bell cow (RB2 gets a handful of snaps);
// a close pair splits it about evenly.
export function rb2Share(r1, r2) { const gap = (r1 || 0) - (r2 || 0); return gap >= 8 ? 0.06 : gap >= 4 ? 0.3 : 0.5; }
