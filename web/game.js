'use strict';
// Peg Drop: an original peg-board chip game. Logical canvas is 1920x1080, scaled to fit.

const W = 1920, H = 1080;
const cv = document.getElementById('c');
const mainCtx = cv.getContext('2d');
let ctx = mainCtx;   // swapped briefly while the still layers are drawn (see buildLayers)
let scale = 1, offX = 0, offY = 0, dpr = 1;

// Phones and tablets (a touch screen): a lighter way of drawing, so the game runs smoothly
// (user found it sluggish on a phone, 2026-12-10). Blurred glows are switched off, and the
// canvas is never sharper than a 1080p screen. The PC look is unchanged.
const LITE = matchMedia('(pointer: coarse)').matches;
if (LITE) Object.defineProperty(mainCtx, 'shadowBlur', { get: () => 0, set: () => {} });
const portrait = () => LITE && innerHeight > innerWidth;   // an upright phone: ask to turn it sideways

// Christmas (user, 2026-12-23): from midnight on December 24 to the end of December 26, by the player's own clock, the
// game gets a snowy board, Christmas sounds, Christmas cards and a present to open at the start of every game. Then it goes back by itself.
// To see it on any other day: index.html?xmas, or PegDrop.exe --christmas
const xmasDay = () => { const d = new Date(); return d.getMonth() === 11 && d.getDate() >= 24 && d.getDate() <= 26; };
const XMAS_FORCED = !!window.PEGDROP_XMAS || new URLSearchParams(location.search).has('xmas');
const XMAS = XMAS_FORCED || xmasDay();

function resize() {
  dpr = window.devicePixelRatio || 1;
  if (LITE) dpr = Math.min(dpr, 2, Math.sqrt(W * H / (innerWidth * innerHeight)));
  cv.width = Math.round(innerWidth * dpr);
  cv.height = Math.round(innerHeight * dpr);
  dpr = cv.width / innerWidth;
  scale = Math.min(cv.width / W, cv.height / H);
  offX = (cv.width - W * scale) / 2;
  offY = (cv.height - H * scale) / 2;
}
addEventListener('resize', resize);
resize();

// ---------- Board layout ----------
const SLOT_W = 120, NSLOT = 9, CX = W / 2;
const L = CX - SLOT_W * NSLOT / 2, R = CX + SLOT_W * NSLOT / 2;
const ROWS = 12, PEG_TOP = 225, ROW_H = 52, PR = 8, BR = 17, SR = 4, STICK_HALF = 24;
const DIV_TOP = 842, FLOOR = 930, FLOOR3D = 1040, FLARE = 1.1, DROP_Y = 172, BOARD_TOP = 96;
const G = 1900, REST = 0.38, JIT = 40, MAXV = 1300;
const START_CHIPS = 5, GOLD_START = 4, RING_COUNT = 3, RING_PTS = 1000, BOUNCE_PTS = 100,   /* x10 with every amount (user, 2026-12-13) */ BOUNCY_X = 5, MAX_LIVE = 40;   // was 24 (user, 2026-12-13: clones stopped appearing with many chips falling)
const DROP_GAP = 0.25;   // seconds between drops: chips can be dropped one after another
const BOUNCY_SECONDS = 12;   // after this long in play, bouncy pieces stop flinging (and paying for) a chip
const WARPS_PER_LEVEL = 5, MULT_CHIPS = 10;
const BASE_VALUES = [1000, 5000, 10000, 0, 100000, 0, 10000, 5000, 1000];   // all amounts went x10 (user, 2026-12-13): same game, bigger numbers

const C = {
  teal: '#2ee6d6', gold: '#ffc53d', pink: '#ff4fae', ring: '#9fe8ff', ink: '#06121f',
  violet: '#b07dff', green: '#5dff8f', midas: '#ff7a1a', bezelA: '#0f5361', bezelB: '#062a35',
  // Doubled rows (both side lights hit): x2, x4, x8 and up (user, 2026-12-12: one colour scheme for the whole game)
  row: ['#ff2e2e', '#4f6bff', '#ffffff'],
};
// The peg colour scheme (user, 2026-12-12: Midas, gold pegs and lit rows all looked the same yellow):
//   plain pegs ice white · gold peg (x2 the chip) GOLD, the only yellow on the board · Midas peg ORANGE star
//   clone pink · bonus ring light cyan · bouncy violet · magnet green
//   side lights and doubled rows RED (x2), BLUE (x4), WHITE-HOT (x8 and up); a plain peg flashes white when hit
const rowCol = m => m >= 8 ? C.row[2] : m >= 4 ? C.row[1] : m >= 2 ? C.row[0] : null;
const CHIP_COLORS = ['#c3ccd6'];   // plain chips are all silver; golden and charging chips keep their own colors
const RARITY = {
  1: { stars: '★', name: 'COMMON', color: C.teal, weight: 10, bg: '#103a4d' },
  2: { stars: '★★', name: 'RARE', color: C.violet, weight: 4, bg: '#241a44' },
  3: { stars: '★★★', name: 'VERY RARE', color: C.gold, weight: 1.5, bg: '#3a2f10' },
  4: { stars: '★★★★', name: 'ULTRA RARE', color: C.pink, weight: 0.6, bg: '#45102e' },
  5: { stars: '★★★★★', name: 'LEGENDARY', color: '#ff8a3d', weight: 0.25, bg: '#4a2108' },
};

// Pocket colors (user, 2026-12-10, so only the Point Stealer is red): $100,000 green, $10,000 blue,
// $5,000 gold, $1,000 slate, $0 black
function slotColor(base) {
  if (base >= 100000) return '#2fd47f';
  if (base >= 10000) return '#3f8cff';
  if (base >= 5000) return '#ffc53d';
  if (base >= 1000) return '#5b6f8f';
  return '#22262e';
}
// Up to $999 billion in full; from a trillion up, in words with 3 figures ("$8.30 quintillion"),
// since past about 9 quadrillion the game can't hold every digit anyway
// Money from $1 million up is written in words (user, 2026-12-10; was from $1 trillion): $1.5 million, $201.55 billion.
// Up to 2 decimals, trailing zeros dropped.
const BIG_NAMES = ['million', 'billion', 'trillion', 'quadrillion', 'quintillion', 'sextillion', 'septillion', 'octillion', 'nonillion', 'decillion',
  'undecillion', 'duodecillion', 'tredecillion', 'quattuordecillion', 'quindecillion', 'sexdecillion', 'septendecillion', 'octodecillion', 'novemdecillion', 'vigintillion'];
function money(n) {
  if (n < 0) return '-' + money(-n);
  const a = Math.abs(n);
  if (a < 1e6) return '$' + Math.round(n).toLocaleString();
  const k = Math.floor(Math.log10(a) / 3) - 2;
  if (k >= BIG_NAMES.length) return '$' + n.toExponential(2);
  const v = +(n / Math.pow(10, 6 + 3 * k)).toFixed(2);
  if (Math.abs(v) >= 1000 && k + 1 < BIG_NAMES.length) return money(Math.sign(n) * Math.pow(10, 9 + 3 * k));   // 999.999 rounds up
  return `$${v} ${BIG_NAMES[k]}`;
}
// A multiplier, in words once it is big (user, 2026-12-15: 'pockets x17179869184' ran out of its box): x512, x1,024, x17.18 billion
const times = n => 'x' + (Math.abs(n) < 1e6 ? (Math.round(n * 10) / 10).toLocaleString() : money(n).slice(1));

// Pegs
const pegs = [];
for (let r = 0; r < ROWS; r++) {
  const y = PEG_TOP + r * ROW_H;
  // odd rows line up with the pocket dividers (so the last row, row 11, sits right above them: user asked 2026-12-08)
  if (r % 2 === 1) for (let i = 0; i <= NSLOT; i++) pegs.push(mkPeg(L + i * SLOT_W, y, r, i === 0 || i === NSLOT));
  else for (let i = 0; i < NSLOT; i++) pegs.push(mkPeg(L + (i + 0.5) * SLOT_W, y, r, false));
}
function mkPeg(x, y, row, wall) {
  return { x, y, row, r: PR, base: 'normal', type: 'normal', flash: 0, used: false, cap: false, wall, removed: false };
}
for (let i = 1; i < NSLOT; i++) pegs.push({ x: L + i * SLOT_W, y: DIV_TOP, row: ROWS, r: 6, base: 'normal', type: 'normal', flash: 0, used: false, cap: true, wall: false, removed: false });
const playPegs = pegs.filter(p => !p.cap && !p.wall);

// Jagged side walls: a triangular tooth sticks out from each side wall at every odd peg row (where that
// row's end peg would sit against the wall), so the walls zigzag. Each tooth is also a light: a chip
// touching it lights it, and when the teeth on both sides of the same row are lit, the pegs in that row
// pay double bounce points for the rest of the round (x2, x4... as it repeats). Reset every round.
// How far a tooth sticks into the board. Was 36: then a straight-down wall on the outermost pegs left only
// 20 px between it and a tooth tip, and a 34 px chip sat stuck on the tooth (user, 2026-12-12). At 18 a chip
// fits through (38 px), so it falls past instead.
const TOOTH = 18;
const teeth = [];
for (const side of [-1, 1]) for (let r = 1; r < ROWS; r += 2) {
  const wx = side < 0 ? L : R, y = PEG_TOP + r * ROW_H;
  teeth.push({ side, row: r, wx, ax: wx - side * TOOTH, y, y0: Math.max(BOARD_TOP + 96, y - ROW_H), y1: y + ROW_H, lit: false, litFlash: 0 });
}
const rowMult = Array(ROWS + 1).fill(1);
function resetTeeth() { for (const t of teeth) { t.lit = false; t.litFlash = 0; } rowMult.fill(1); }
function lightTooth(t) {
  if (state !== 'play' || t.lit) return;
  t.lit = true; t.litFlash = 1;
  const o = teeth.find(x => x.row === t.row && x !== t);
  if (!o.lit) return;
  rowMult[t.row] *= 2; t.lit = o.lit = false;
  for (const p of playPegs) if (p.row === t.row) p.flash = 1;
  popups.push({ x: CX, y: t.y - 28, text: `ROW ${times(rowMult[t.row])}`, color: rowCol(rowMult[t.row]), size: 40, t: 0 });
  sfx.goal();
}
function toothCollide(b, t) {
  if (Math.abs(b.y - t.y) > ROW_H + BR) return;
  if (t.side < 0 ? b.x > t.ax + BR : b.x < t.ax - BR) return;
  for (const [x1, y1, x2, y2] of [[t.wx, t.y0, t.ax, t.y], [t.ax, t.y, t.wx, t.y1]]) {
    const dx = x2 - x1, dy = y2 - y1;
    let k = ((b.x - x1) * dx + (b.y - y1) * dy) / (dx * dx + dy * dy);
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    const vn = collide(b, x1 + dx * k, y1 + dy * k, 2);
    if (vn > 0 && !b.landed) { bounced(b, vn); lightTooth(t); if (vn > 70) tick(t.row, vn); }
  }
}

// Links: a wall always joins two neighbouring pegs, a peg and the one just below it
// to the left or right, or the one straight below it. (Called "holes" in the code: the places a wall can go.)
const holes = [];
// A wall can also run straight down, from a peg to the one two rows below it.
for (const a of playPegs) for (const b of playPegs) {
  const diag = b.row === a.row + 1 && Math.abs(b.x - a.x) === SLOT_W / 2;
  const vert = b.row === a.row + 2 && b.x === a.x;
  if (!(diag || vert)) continue;   // the top row of pegs counts too
  holes.push({ a, b, vert, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, x1: a.x, y1: a.y, x2: b.x, y2: b.y, stick: null });
}
let sticks = [];
// kind: 'guide' (low bounce), 'clone' (pink), 'bouncy' (violet)
function makeStick(hole, kind) {
  const s = { hole, kind, x: hole.x, y: hole.y, x1: hole.x1, y1: hole.y1, x2: hole.x2, y2: hole.y2,
    half: Math.hypot(hole.x2 - hole.x1, hole.y2 - hole.y1) / 2, used: false, flash: 0 };
  hole.stick = s;
  return s;
}
const stickColor = k => k === 'clone' ? C.pink : k === 'bouncy' ? C.violet : XMAS ? '#1fc45a' : C.teal;   // at Christmas: pink, purple and green candy canes (user, 2026-12-23)
// Two walls may not meet at the same lower peg: that V would trap chips.
function linkOk(h) {
  if (h.a.removed || h.b.removed) return false;
  return !!h.stick || !holes.some(o => o !== h && o.stick && o.b === h.b);
}
// For icons and the key: a short wall at an angle
function demoStick(x, y, a, kind, half = STICK_HALF) {
  const dx = Math.cos(a) * half, dy = Math.sin(a) * half;
  return { kind, x, y, x1: x - dx, y1: y - dy, x2: x + dx, y2: y + dy, used: false, flash: 0 };
}

// ---------- Upgrades (r = rarity in stars) ----------
const UPGRADES = [
  // chip stack
  { id: 'extraChip', r: 1, name: 'Extra Chip', desc: 'One more chip in your stack, every round.' },
  { id: 'extraChips2', r: 2, name: '+2 Chips', desc: 'Two more chips in your stack, every round.' },
  { id: 'extraChips3', r: 3, name: '+3 Chips', desc: 'Three more chips in your stack, every round.' },
  { id: 'goldenChip', r: 2, name: 'Golden Chip', desc: 'A gold chip at the bottom of your stack. x3 on its bounces and its pocket.' },
  { id: 'chargingChip', r: 2, name: 'Charging Chip', desc: 'A chip at the bottom of your stack that gains value with every peg bounce.' },
  // pegs
  { id: 'bouncyPegs', r: 1, name: 'Bouncy Pegs', desc: 'Two violet pegs that launch chips faster and pay 5x bounce points.', place: 'peg', count: 2 },
  { id: 'magnet', r: 2, name: 'Magnet Peg', desc: 'A green peg that pulls falling chips toward it.', place: 'peg' },
  { id: 'midasPeg', r: 3, name: 'Midas Peg', desc: 'Pays $1,000 a hit, and any chip that touches it goes x10 on everything.', place: 'peg' },
  { id: 'clonePeg', r: 4, name: 'Clone Peg', desc: 'Turn any peg pink so it clones chips.', place: 'peg' },
  { id: 'clonePegs3', r: 5, name: '3 Clone Pegs', desc: 'Turn three pegs pink so they clone chips.', place: 'peg', count: 3 },   // user asked, 2026-12-10
  { id: 'goldPeg', r: 2, name: 'Golden Peg', desc: 'A peg that doubles a chip on every drop, for good.', place: 'peg' },
  { id: 'ringPeg', r: 1, name: 'Bonus Ring', desc: 'A ring peg worth $1,000 on every drop, for good.', place: 'peg' },
  { id: 'removePeg', r: 1, name: 'Remove Peg', desc: 'Take a peg off the board to open up a path.', place: 'peg' },
  { id: 'removePegs', r: 3, name: 'Remove 3 Pegs', desc: 'Take three pegs off the board.', place: 'peg', count: 3 },
  // walls
  { id: 'guideWall', r: 1, name: 'Wall', desc: 'Add a guide wall between two pegs, or take any wall off the board.', place: 'hole' },
  { id: 'wallPack', r: 3, name: 'Wall Pack', desc: 'Place or swap three guide walls.', place: 'hole', count: 3 },
  { id: 'bouncyWalls', r: 3, name: 'Bouncy Walls', desc: 'Place or swap three violet walls: ricochet traps that pay 5x bounce points.', place: 'hole', count: 3 },
  { id: 'cloneWall', r: 3, name: 'Clone Wall', desc: 'A pink wall that clones each chip that hits it.', place: 'hole' },
  // pockets
  // Pocket + cards (user, 2026-12-14; they used to double every round, far faster than the goals): the printed
  // amount, or a share (5% / 10% / 20%) of upgradeBase() for the round once that's bigger. Pocket +$30,000 and Pocket Boost went from 1 star to 2.
  { id: 'pocket3', r: 2, name: 'Pocket +$30,000', desc: 'A pocket pays $30,000 more, and the amount grows every round.', place: 'slot', bonus: 30000, share: 0.05 },
  { id: 'pocket6', r: 2, name: 'Pocket +$60,000', desc: 'A pocket pays $60,000 more, and the amount grows every round.', place: 'slot', bonus: 60000, share: 0.10 },
  { id: 'pocket10', r: 3, name: 'Pocket +$100,000', desc: 'A pocket pays $100,000 more, and the amount grows every round.', place: 'slot', bonus: 100000, share: 0.20 },
  { id: 'slotBoost', r: 2, name: 'Pocket Boost', desc: 'All a pocket pays goes x1.5. A $0 pocket becomes $5,000. Once per pocket.', place: 'slot' },
  { id: 'doubleSlot', r: 2, name: 'Double Pocket', desc: 'Doubles all a pocket pays. A $0 pocket becomes $10,000. Stacks on the same pocket.', place: 'slot' },
  { id: 'bonanza', r: 3, name: 'Bonanza', desc: 'Every pocket pays $25K to $100K more, and the amount grows every round.' },
  { id: 'warpPocket', r: 3, w: 0.5, name: 'Warp Pocket', desc: '5 chips a round warp up top, +1 multiplier each. Stack it: +5 warps, +1 more.', place: 'slot' },   // w: half as likely in the draft (user, 2026-12-17)
  { id: 'multPocket', r: 3, name: 'Multiplier Pocket', desc: 'The first 10 chips a round that land here add +2 to the round multiplier.', place: 'slot' },
  // other
  { id: 'goldRush', r: 2, name: 'Gold Rush', desc: 'Place three gold pegs that stay for good. Each one doubles a chip.', place: 'peg', count: 3 },   // you pick the pegs (user, 2026-12-17; was 3 more random gold pegs every drop)
  // Mega Multiplier (a gold peg made a chip x16 at once) was taken out for good (user, 2026-12-24)
];
// Christmas cards (user, 2026-12-23): only in the draft while XMAS is on, and twice as likely as other cards of their
// rarity, since they are only here for three days
const XMAS_CARDS = [
  { id: 'presentPeg', r: 2, w: 2, xmas: true, name: 'Present Peg', desc: 'The first chip to hit it each round unwraps cash, an extra chip, a clone or x2.', place: 'peg' },
  { id: 'starPeg', r: 2, w: 2, xmas: true, name: 'Star Peg', desc: 'A chip that touches this tree pays double in the pocket it lands in.', place: 'peg' },
  { id: 'santaSleigh', r: 4, w: 2, xmas: true, name: "Santa's Sleigh", desc: 'Once a round, Santa drops 3 free balls, each with a random power.' },
  // Replaces the three Pocket + cards at Christmas (user, 2026-12-23): 20% of upgradeBase() for the round, never less than $25,000
  { id: 'pocketPresent', r: 2, xmas: true, name: 'Pocket Present', desc: 'A pocket pays more for good. The amount is sized to the round.', place: 'slot', bonus: 25000, share: 0.20 },
];
// A shorter card list at Christmas (user, 2026-12-23): cards that were the same idea in another size sit out of the draft.
// They stay in UPGRADES because the wheels still use some of them (3 Clone Pegs).
const RESTING = new Set(XMAS ? ['extraChips2', 'pocket3', 'pocket6', 'pocket10', 'slotBoost', 'goldPeg', 'removePegs', 'guideWall', 'clonePegs3'] : []);
if (XMAS) {
  UPGRADES.push(...XMAS_CARDS);
  const card = id => UPGRADES.find(u => u.id === id);
  // Bonanza and Mega Bonanza at Christmas (user, 2026-12-23): new names, and $25K to $125K a pocket (12/25)
  Object.assign(card('bonanza'), { name: 'Stocking Stuffer', desc: 'Every pocket pays $25K to $125K more, and the amount grows every round.' });
  card('wallPack').r = 1;       // takes over from Wall: a common card that can also take walls off
  // Presents are picked blind, which cut the balance bot's runs by 40%, so what's inside is luckier: fewer common cards
  RARITY[1].weight = 3; RARITY[3].weight = 3; RARITY[4].weight = 1.2;
  card('warpPocket').w = 0.3;   // keeps winning a Warp about as rare as it was (user, 2026-12-17)
}
const wallsOff = id => id === 'guideWall' || (XMAS && id === 'wallPack');   // cards that can take a wall off the board
// Wall Pack at Christmas: a green wall comes off, any other wall is swapped for a green one
const takesOff = (id, h) => !!h.stick && (id === 'guideWall' || (wallsOff(id) && h.stick.kind === 'guide'));
// Death Match wheel prizes: all legendary, only won on the wheel, never in the card draft
const WHEEL = [
  { id: 'megaBonanza', r: 5, wheel: 'MEGA|BONANZA', name: 'Mega Bonanza', desc: 'A double Bonanza: every pocket pays twice what a Bonanza adds.' },
  { id: 'jackpotPocket', r: 5, wheel: 'JACKPOT|POCKET', name: 'Jackpot Pocket', desc: 'Once per run. A pocket pays x5, bonuses included. A $0 one pays $50,000.', place: 'slot' },
  { id: 'cloneStorm', r: 5, wheel: 'CLONE|STORM', name: 'Clone Storm', desc: 'Place or swap three pink clone walls.', place: 'hole', count: 3 },
  { id: 'goldenStack', r: 5, wheel: 'GOLDEN|STACK', name: 'Golden Stack', desc: 'Two more golden chips at the bottom of your stack, every round.' },
  { id: 'midasTrio', r: 5, wheel: 'MIDAS|TRIO', name: 'Midas Trio', desc: 'Three Midas pegs: $1,000 a hit, and any chip that touches one goes x10.', place: 'peg', count: 3 },
  // Gold Fever (+4 gold pegs) was taken out for Big Board (user, 2026-12-12: bigger prizes on the board)
  { id: 'bigBoard', r: 5, wheel: 'BIG BOARD|x10', name: 'Big Board', desc: 'Once per run. Every pocket pays x10 for good, bonuses included.' },
  { id: 'secondLife', r: 5, wheel: 'SECOND|CHANCE', name: 'Second Chance', desc: 'A free full stack the next time you come up short in the Death Match.' },
  { id: 'gemRefill', r: 5, wheel: 'GEM|REFILL', name: 'Gem Refill', desc: 'Adds 250 gems to whatever you have left.' },
  // 3 Warp Pockets (user, 2026-12-12): took Golden Stack's wedge on the Perk Wheel's level 3, in the same purple
  { id: 'warpPockets3', r: 5, wheel: '3 WARP|POCKETS', name: '3 Warp Pockets', desc: 'Place three Warp Pockets. Each warps 5 chips a round, +1 multiplier each.', place: 'slot', count: 3 },
  { id: 'chips5', r: 5, wheel: '+5|CHIPS', name: '+5 Chips', desc: 'Five more chips in your stack, every round.' },   // back on the Death Match wheel (user, 2026-12-17)
  { id: 'multSurge', r: 5, wheel: 'MULTIPLIER|SURGE', name: 'Multiplier Surge', desc: 'Once per run. Every round\'s starting multiplier is x5 for the rest of the game.' },
];
if (XMAS) Object.assign(WHEEL.find(u => u.id === 'megaBonanza'), { wheel: "SANTA'S|SACK", name: "Santa's Sack", desc: 'A double Stocking Stuffer: every pocket pays twice what one adds.' });
const BONANZA_WEDGE = XMAS ? 'STOCKING|STUFFER' : 'BONANZA|', MEGA_WEDGE = XMAS ? "SANTA'S|SACK" : 'MEGA|BONANZA';
const upgradeById = Object.fromEntries(UPGRADES.concat(WHEEL).map(u => [u.id, u]));
// The Death Match wheel: +5 Chips was swapped for a second Clone Storm (user, 2026-12-11); Gold Fever became Big Board,
// Golden Stack became Second Life (renamed Second Chance, user 2026-12-12), and Gem Refill was added as a 9th wedge (user, 2026-12-12). Golden Stack stays on the Perk Wheel.
// One Clone Storm wedge, not two (user, 2026-12-14: clone walls came up too often), so the wheel has 8 wedges.
// +5 Chips took the Mega Bonanza wedge (user, 2026-12-17); a once-per-run prize that's been won still turns into a Mega Bonanza.
// A new wheel every day at midnight, by the player's own clock (user, 2026-12-24: more prizes, fewer Second Chances). Seven prizes
// drawn from DAILY, none of them on yesterday's wheel, plus a half wedge for Second Chance. Everyone gets the same wheel on the
// same date. A once-per-run prize already won, or a Second Chance still unused, gives its wedge to one of the day's spares.
const DAILY = Object.fromEntries([
  ...['chips5', 'cloneStorm', 'jackpotPocket', 'gemRefill', 'midasTrio', 'bigBoard', 'multSurge', 'megaBonanza', 'goldenStack', 'warpPockets3'].map(id => upgradeById[id]),
  { ...upgradeById.clonePegs3, wheel: '3 CLONE|PEGS' },
  { ...upgradeById.goldRush, r: 5, wheel: 'GOLD|RUSH' },
  { ...upgradeById.bouncyWalls, r: 5, wheel: 'BOUNCY|WALLS' },
  { ...upgradeById.doubleSlot, r: 5, wheel: '3 DOUBLE|POCKETS', name: '3 Double Pockets', desc: 'Three Double Pockets to place. Each one doubles all a pocket pays.', count: 3 },
  { ...upgradeById.multPocket, r: 5, wheel: '2 MULTIPLIER|POCKETS', name: '2 Multiplier Pockets', desc: 'Place two. The first 10 chips a round in each add +2 to the round multiplier.', count: 2 },
  { ...upgradeById.chargingChip, r: 5, wheel: '2 CHARGING|CHIPS', name: '2 Charging Chips', desc: 'Two chips at the bottom of your stack that gain value with every peg bounce.', twice: true },
  ...(XMAS ? [{ ...upgradeById.santaSleigh, r: 5, wheel: "SANTA'S|SLEIGH" },
    { ...upgradeById.starPeg, r: 5, wheel: '3 STAR|PEGS', name: '3 Star Pegs', desc: 'Three trees to place. A chip that touches one pays double in its pocket.', count: 3 },
    { ...upgradeById.presentPeg, r: 5, wheel: '3 PRESENT|PEGS', name: '3 Present Pegs', desc: 'Three presents to place. Each unwraps cash, a chip, a clone or x2 every round.', count: 3 }] : []),
].map(u => [u.id, u]));
const DAILY_IDS = ['chips5', 'cloneStorm', 'jackpotPocket', 'gemRefill', 'midasTrio', 'bigBoard', 'multSurge', 'megaBonanza', 'goldenStack', 'warpPockets3',
  'clonePegs3', 'goldRush', 'bouncyWalls', 'doubleSlot', 'multPocket', 'chargingChip'], DAILY_XMAS = ['santaSleigh', 'starPeg', 'presentPeg'];
const dayNum = (d = new Date()) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const DAY_ONE = Math.round(Date.UTC(2026, 11, 23) / 864e5);
function dailyIds(n) {   // every prize that isn't on the day before's wheel, shuffled by the date: the first 7 go on, the rest are spares
  let list = [];
  for (let d = Math.min(n, DAY_ONE); d <= n; d++) {
    const x = new Date(d * 864e5), prev = list.slice(0, 7), xmas = x.getUTCMonth() === 11 && x.getUTCDate() >= 24 && x.getUTCDate() <= 26;
    list = DAILY_IDS.concat(xmas ? DAILY_XMAS : []).filter(id => !prev.includes(id));
    let seed = d * 2654435761 >>> 0;
    const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  }
  return list;
}
const ONCE = ['jackpotPocket', 'bigBoard', 'multSurge'];
function dmWheel() {
  const ok = id => DAILY[id] && !(ONCE.includes(id) && taken[id]), all = dailyIds(dayNum()), spare = all.slice(7).filter(ok);
  const next = () => DAILY[spare.shift()] || upgradeById.megaBonanza;
  const list = all.slice(0, 7).map(id => ok(id) ? DAILY[id] : next());
  list.splice(4, 0, secondLives > 0 ? next() : upgradeById.secondLife);
  return list;
}
// Perk Wheel (user, 2026-12-10): after a cleared round you can spin this instead of picking a card.
// Good prizes, but one wedge is the Point Stealer: a random pocket turns red for the next round and
// takes its amount away from your score instead of paying it.
const STEALER = { id: 'stealer', r: 0, name: 'Point Stealer', desc: 'A pocket turns red for a round. Each chip there takes 20% to 60% of the goal.' };
// The Point Stealer was taken off all three levels (user, 2026-12-12: "I can incorporate something later");
// its code (slot.steal, stealAmt...) is left in, unused, for whatever comes next.
const PERK_WHEEL = [['bonanza', BONANZA_WEDGE], ['doubleSlot', 'DOUBLE|POCKET'], ['extraChips3', '+3|CHIPS'],
  ['goldenChip', 'GOLDEN|CHIP'], ['warpPocket', 'WARP|POCKET'], ['clonePegs3', '3 CLONE|PEGS'], ['multPocket', 'MULTIPLIER|POCKET']]
  .map(([id, w]) => ({ ...(id === 'stealer' ? STEALER : upgradeById[id]), wheel: w }));
const PERK_COLORS = ['#0f8f86', '#3d4fd6', '#d9a400', '#7a2bd6', '#ff8a3d', '#2f9f4f', '#b0206a'];
// Perk Wheel levels (user, 2026-12-10): pay gems on each spin (25 / 50 / 75) for a better wheel. Level 1 has the
// Point Stealer; the Stealer is on all three levels and takes x1, x2, x3 (user, 2026-12-10: it replaced +3 Chips
// on level 2 and +5 Chips on level 3); level 3 has the Jackpot Slots.
const JACKPOT_DROP = { id: 'jackpotDrop', r: 5, name: 'Jackpot Slots', desc: 'Once per run. Pull the slot machine for a head start on your next goal.' };
const perkWedges = list => list.map(([id, w]) => ({ ...(id === 'stealer' ? STEALER : id === 'jackpotDrop' ? JACKPOT_DROP : upgradeById[id]), wheel: w }));
const PERK_LEVELS = [PERK_WHEEL,
  perkWedges([['bonanza', BONANZA_WEDGE], ['clonePegs3', '3 CLONE|PEGS'], ['cloneStorm', 'CLONE|STORM'], ['doubleSlot', 'DOUBLE|POCKET'],
    ['goldenStack', 'GOLDEN|STACK'], ['warpPocket', 'WARP|POCKET'], ['multPocket', 'MULTIPLIER|POCKET']]),
  perkWedges([['megaBonanza', MEGA_WEDGE], ['clonePegs3', '3 CLONE|PEGS'], ['jackpotDrop', 'JACKPOT|SLOTS'], ['cloneStorm', 'CLONE|STORM'],
    ['warpPockets3', '3 WARP|POCKETS'], ['midasTrio', 'MIDAS|TRIO'], ['multSurge', 'MULTIPLIER|SURGE']])];
const PERK_LEVEL_COLORS = [PERK_COLORS,
  ['#0f8f86', '#c2187a', '#d9a400', '#3d4fd6', '#7a2bd6', '#2f9f4f', '#b0206a'],
  ['#ff8a3d', '#c2187a', '#e0a800', '#0f8f86', '#7a2bd6', '#d97a00', '#b0206a']];
const PERK_COST = [25, 50, 75];   // gems a spin, per level (user, 2026-12-10; was free / 10 / 25)
// Jackpot Slots is once per run (user, 2026-12-12): after it, its wedge is a second Mega Bonanza, so a Jackpot can save
// one round, never carry a run forever
const perkList = i => PERK_LEVELS[i].map(u => u.id === 'jackpotDrop' && jpUsed ? PERK_LEVELS[2][0] : oncePerRun(u));
// Jackpot Pocket, Big Board and Multiplier Surge are once per run (Big Board and Surge since 2026-12-14: won again and
// again they made Death Match scores run away); once taken, their wedge is a Mega Bonanza
const oncePerRun = u => (u.id === 'jackpotPocket' || u.id === 'bigBoard' || u.id === 'multSurge') && taken[u.id] ? upgradeById.megaBonanza : u;
// All three Perk Wheel levels are open from level 1 (user, 2026-12-17; from 2026-12-14 they opened at levels 1, 3 and 6)
const perkOpen = i => true;
const PERK_LEVEL_INFO = ['Good prizes', 'Bigger prizes', 'Legendary · JACKPOT'];
const STEAL_RED = '#ff2d4a';
// What one chip in the red pocket takes: a share of this round's goal, 20% / 40% / 60% for a level 1 / 2 / 3 wheel
// (user, 2026-12-10: the old "what the pocket pays" rule could take $30,000 a chip on a $1,000 goal).
// The pocket's value, Bonanzas, golden chips and multipliers don't change it; the Stealer Shield halves it.
const STEAL_SHARE = [0.2, 0.4, 0.6];
const stealAmt = s => Math.round(goal * STEAL_SHARE[Math.min(3, s.steal) - 1] * (perk('shield') ? 0.5 : 1));

// ---------- State ----------
let state = 'title';   // title | upgrade | wheel | place | play | over | news

// What's New box: opened from the WHAT'S NEW button in Settings (user, 2026-12-23; from 2026-12-12 it popped up by itself
// the first time a returning player opened a new version). For the next update: new NEWS_ID and new NEWS lines at the top,
// each tagged with that NEWS_ID.
// Only what's new to this player (user, 2026-12-15): the box shows just the lines from updates after the last one
// they saw (pegdrop.news), never the whole history. No 'earlier updates' part. Ids compare as text, so keep the
// 'YYYY-MM-DD' + letter form. With no saved id, or nothing newer than it, the newest update shows, so the box is never empty.
// The box scrolls (user, 2026-12-12): mouse wheel, the scroll bar on the right (drag it or click the track), arrow keys.
// What goes in it (user, 2026-12-12): new features and bug fixes only, never looks-only (cosmetic) changes.
const NEWS_ID = '2026-12-25c';   // an update with only Christmas lines needs a second id for normal days, or What's New is empty then; the Christmas lines only show while Christmas is on
const NEWS_ALL = [
  ['DROP WITH EITHER MOUSE BUTTON', 'The right mouse button now drops balls on the board, just like the left one.', '2026-12-25c'],
  ...(XMAS ? [['MORE GRINCH IN THE FIRST 10 ROUNDS', 'From round 2 to round 10 he comes out every round and plays a dirty trick on your board.', '2026-12-25b']] : []),
  ...(XMAS ? [['THE GRINCH TRAP PAYS OFF', 'Catch the Grinch and his present turns into a good card, 3 stars or better, instead of three new presents.', '2026-12-25b']] : []),
  ...(XMAS ? [['THREE PRESENTS A ROUND', 'Extra Present has one level now: open all three, keep the last. A second one is refunded.', '2026-12-25b']] : []),
  ['CLONE WALLS SIDE BY SIDE FIXED', 'When two clone walls shared a peg, only one of them worked there. Now both do.', '2026-12-25'],
  ...(XMAS ? [['NEW GRINCH CARDS', 'Six more in All the Cards. Watch out: Soot Wall can hide in your presents too!', '2026-12-24i']] : []),
  ...(XMAS ? [["THE GRINCH'S SLEIGH", 'He follows Santa in the Death Match and drops coal, soot, ice and thief balls from the other side.', '2026-12-24h']] : []),
  ...(XMAS ? [['CHRISTMAS DAY SONGS', 'From midnight the pegs play O Holy Night, and We Wish You a Merry Christmas in the Death Match.', '2026-12-24g']] : []),
  ...(XMAS ? [['THE GRINCH WALKS THE DEATH MATCH', 'Every round he steals a pocket, or turns your pegs and walls into coal and soot until the round ends.', '2026-12-24g']] : []),
  ...(XMAS ? [["SANTA'S WARP BALLS", 'A Warp Ball now turns the pocket it lands in into a Warp Pocket until the round ends.', '2026-12-24f']] : []),
  ['DEATH MATCH CONTINUES COST MORE', 'The first one is still 50 gems, then each one costs 50 more: 100, 150 and so on. It starts over in every new game.', '2026-12-24f'],
  ['A NEW PRIZE WHEEL EVERY DAY', 'The Death Match wheel gets all new prizes at midnight, and Second Chance comes up less often.', '2026-12-24f'],
  ['TRAFFIC JAMS FIXED', 'Chips that pile up between walls now slip free by themselves instead of getting stuck.', '2026-12-24f'],
  ['CLONE WALL ENDS FIXED', 'A chip that hits the peg at either end of a clone wall is now cloned too, not just knocked away.', '2026-12-24f'],
  ...(XMAS ? [
    ['GRINCH TRAP', 'New in the Gem Shop: it catches the first dirty trick you open each game.', '2026-12-24e'],
    ['THE GRINCH STOLE YOUR SCORES', 'His name is on your leaderboard! Every new level you clear wins a score back, and the rest return on December 27.', '2026-12-24d'],
    ['THE GRINCH HAS NEW TRICKS', 'He can rob a pocket, hide one of your chips or freeze your pegs. Each one can be beaten.', '2026-12-24c'],
    ['A CHANGE OF HEART', 'Once in a while the Grinch turns nice: he gives back what he took and still gives you a present.', '2026-12-24c'],
    ['A PRESENT TO START EVERY GAME', 'Open it for a power-up card, rare to legendary, or 25 gems. It takes the place of the starting kit.', '2026-12-24b'],
    ["SANTA'S GIFT BALLS", 'His balls have powers now: clone, gold, star, warp, cracker or Midas. Pegs he changes last all level, and he smashes coal.', '2026-12-24b'],
    ['CHRISTMAS IS HERE', 'Four Christmas cards join the game until the end of December 26. They count on the leaderboard too.', '2026-12-24'],
    ['THREE PRESENTS', 'After each round, open one of three presents to see your card, or spin the Perk Wheel instead.', '2026-12-24'],
    ["STOCKING STUFFER AND SANTA'S SACK", 'These replace Bonanza and Mega Bonanza, and they pay more: a Stocking Stuffer starts at $25K to $125K a pocket.', '2026-12-24'],
    ['THE GRINCH', 'Once a level he hides coal in a present. Open it and a coal peg turns chips black: their pocket is taken away.', '2026-12-24'],
    ['PRESENT PEG', 'Place a present on any peg. The first chip to hit it each round unwraps cash, an extra chip, a clone or x2.', '2026-12-24'],
    ['STAR PEG', 'Place a Christmas tree on any peg. A chip that touches it pays double in the pocket it lands in.', '2026-12-24'],
    ["SANTA'S SLEIGH", 'Once a round, Santa flies over the board and drops 3 free balls.', '2026-12-24'],
    ['POCKET PRESENT', 'One card in place of the three Pocket + cards. A pocket pays more for good, sized to the round.', '2026-12-24'],
    ['WALL PACK', 'Now a common card. Add up to three walls, swap a wall or take one off, and press DONE to stop early.', '2026-12-24'],
    ['CAROL PEGS', 'Every bounce plays the next note of a Christmas carol.', '2026-12-24'],
  ] : []),
  ['DOUBLE POCKET STACKS', 'Double Pocket works on any pocket again, even one you already doubled. Each one doubles it again.', '2026-12-17c'],
  ['SETTINGS', 'A new Settings screen lets you turn the sound volume up or down. Open it with the gear button or press O.', '2026-12-17b'],
  ['ALL CARDS ANY TIME', 'Press C at any point in a game to look through all the cards, then go right back to where you were.', '2026-12-17b'],
  ['+5 CHIPS ON THE DEATH MATCH WHEEL', '+5 Chips is back on the Death Match wheel, in place of Mega Bonanza.', '2026-12-17'],
  ['PERK WHEEL ANY TIME', 'All three Perk Wheel levels are open from level 1, and you can spin it in the Death Match too.', '2026-12-17'],
  ['MIDAS TRIO RARER', 'Midas Trio has a smaller wedge on the wheels, so it comes up less often.', '2026-12-17'],
  ['GOLD RUSH: YOU PICK THE PEGS', 'Gold Rush now lets you choose three pegs to turn gold, and they stay gold for good.', '2026-12-17'],
  ['PLACE YOUR STARTING KIT', 'Every run starts with a kit of 1 or 2 clone walls and 1 to 3 clone pegs, and you choose where they go.', '2026-12-17'],
  ['WARPS CROSS THE BOARD', 'A warp on the left drops its chip back in on the right side, and a warp on the right drops it on the left. The middle pocket still drops anywhere.', '2026-12-17'],
  ['UPGRADES LIST FIXED', 'With lots of pieces on the board, On the Board no longer covers your Upgrades list.', '2026-12-15c'],
  ['BIG MULTIPLIERS IN WORDS', 'Huge multipliers now read like x17.18 billion and stay inside their box.', '2026-12-15c'],
  ['ONLY WHAT\'S NEW', 'This box now shows only what changed since you last played, not every update ever.', '2026-12-15b'],
  ['POCKET PICKING FIXED', 'With Pocket Boost or Double Pocket, you can click every pocket that can still take it again.', '2026-12-15'],
  ['EVEN GOALS', 'Goals grow evenly every round, with no jump between levels. From level 5 they grow faster.', '2026-12-14b'],
  ['POCKET CARDS', 'Pocket + cards no longer double every round. They still grow, but more slowly.', '2026-12-14b'],
  ['BONANZA', 'Bonanza now starts at $25K to $100K a pocket and grows more slowly. Mega Bonanza adds double.', '2026-12-14b'],
  ['DEATH MATCH GOALS', 'In the Death Match, beat your last round by a quarter to go on (it was by half).', '2026-12-14b'],
  ['ONCE PER POCKET', 'Pocket Boost can go on a pocket only once.', '2026-12-14b'],
  ['MULTIPLIER POCKET', 'Only the first 10 chips a round that land in it raise the multiplier.', '2026-12-14b'],
  ['DEATH MATCH WHEEL', 'Big Board and Multiplier Surge can be won once per run. Clone Storm has one wedge now, not two.', '2026-12-14b'],
  ['RARER POCKET CARDS', 'Pocket +$30,000 and Pocket Boost are now rare (2 stars).', '2026-12-14b'],
  ['BIGGER NUMBER NAMES', 'Money past decillion now shows in words too, all the way to vigintillion.', '2026-12-14b'],
  ['GEM SHOP RESETS', 'When a game ends and you can\'t pay for a continue, your Gem Shop perks reset. Your gems are kept.', '2026-12-13g'],
  ['FIRST GOAL: $25,000', 'Level 1 round 1 now has a $25,000 goal, up from $10,000.', '2026-12-13f'],
  ['MIDAS PEG: x10', 'A Midas peg now pays $1,000 a hit, and any chip that touches it goes x10 on everything.', '2026-12-13f'],
  ['BIGGER MONEY', 'Every amount is now x10: pockets, goals, bounces, rings and pocket cards. Same game, bigger wins!', '2026-12-13d'],
  ['CLONE WALLS FIXED', 'Clone walls now clone a chip every time one lands on them, even with lots of chips falling.', '2026-12-13c'],
  ['SOUND KEY IS NOW S', 'Press S to turn the sound on or off.', '2026-12-13c'],
  ['BIGGER DEATH MATCH BONANZAS', 'In the Death Match, Bonanza and Mega Bonanza now grow with each round\'s goal.', '2026-12-13a'],
  ['BIG BOARD FIXED', 'Big Board in the Death Match now makes every pocket pay x10, bonuses and all.', '2026-12-12e'],
  ['GEM REFILL: +250 GEMS', 'Gem Refill in the Death Match now adds 250 gems to whatever you have left.', '2026-12-12d'],
  ['GOLD RUSH: 3 GOLD PEGS', 'Gold Rush now adds three gold pegs, like its picture shows, instead of two.', '2026-12-12d'],
  ['3 WARP POCKETS', 'A new prize on level 3 of the Perk Wheel, in place of Golden Stack: place three Warp Pockets at once.', '2026-12-12c'],
  ['JACKPOT SLOTS', 'The Jackpot Drop is now a Vegas slot machine. Pull the lever for a head start on your next goal.', '2026-12-12b'],
  ['THREE JACKPOTS', 'Three JACKPOTs meet your next goal before your first chip. You get one pull per run.', '2026-12-12b'],
  ['CLICK ON THE BOARD', 'Clicking outside the board no longer drops a chip. Space still drops one from anywhere.', '2026-12-12b'],
  ['GEMS OPEN THE SHOP', 'Click your gems at the top right to open the Gem Shop any time, even in the middle of a game.', '2026-12-12b'],
  ['LEADERBOARD ANY TIME', 'Press L or click the Leaderboard button, even in the middle of a game. The game waits while it is open.', '2026-12-12'],
  ['NEW DEATH MATCH PRIZES', 'Big Board x10 (every pocket pays x10), Second Chance (a free continue) and Gem Refill (250 more gems).', '2026-12-12'],
  ['DEATH MATCH RULES', 'You can now continue in the Death Match for 50 gems. Death Match rounds no longer pay gems.', '2026-12-12'],
  ['PRIZES TAKEN OUT', 'Gold Fever is gone. Golden Stack is only on the Perk Wheel now.', '2026-12-12'],
  ['POINT STEALER REMOVED', 'The red Point Stealer is off the Perk Wheel. Bought the Stealer Shield? You got your 30 gems back.', '2026-12-12'],
  ['NO MORE STUCK CHIPS', 'The side walls\' teeth are smaller, so chips no longer get stuck next to a wall on the edge.', '2026-12-12'],
];
const newsSeen = localStorage.getItem('pegdrop.news') || '';
const isNewToPlayer = id => newsSeen && NEWS_ID > newsSeen ? id > newsSeen : XMAS ? id >= '2026-12-24' : id === NEWS_ID;   // at Christmas, all its lines
const NEWS = NEWS_ALL.filter(n => isNewToPlayer(n[2]));
// Page 2 of the box (user, 2026-12-12): the newest cards, as they look on the All Cards screen. NEXT on page 1
// leads here, CLOSE here ends it. Each card is tagged with the update it came in; only the ones new to this
// player show, each with a NEW badge. No new cards: no page 2, and page 1 has CLOSE.
const NEWS_CARDS = [...(XMAS ? ['sootWall', 'stolenPocket', 'coalBall', 'iceBall', 'thiefBall'].map(id => ({ id, upd: '2026-12-24i' })) : []), ...(XMAS ? XMAS_CARDS.map(u => u.id).concat('lumpCoal').map(id => ({ id, upd: '2026-12-24' })).concat(['pickpocket', 'chipnap', 'grinchSleigh', 'bigHeart'].map(id => ({ id, upd: '2026-12-24c' }))) : []), { id: 'warpPockets3', upd: '2026-12-12c' }, { id: 'jackpotDrop', upd: '2026-12-12b' }, { id: 'bigBoard', upd: '2026-12-12' },
  { id: 'secondLife', upd: '2026-12-12' }, { id: 'gemRefill', upd: '2026-12-12' }].filter(c => isNewToPlayer(c.upd)).slice(0, 5).map(c => ({ id: c.id, isNew: true }));   // 5 fit in the box
let newsPage = 0;
function newsAdvance() { if (newsPage === 0 && NEWS_CARDS.length) newsPage = 1; else closeNews(); }
function openNews() { newsPage = 0; newsScroll = 0; state = 'news'; }   // from Settings, and back to Settings
function closeNews() {
  if (NEWS_ID > newsSeen) localStorage.setItem('pegdrop.news', NEWS_ID);   // never back to an older id (after Christmas)
  state = 'settings'; newsPage = 0; newsDrag = null;
}
const NEWS_BOX = { bw: 1300, bh: 900, by: 80, top: 200, bottom: 790, row: 92 };   // top/bottom: the scrolling part, from the box's top
let newsScroll = 0, newsDrag = null;
const newsHeight = () => NEWS.length * NEWS_BOX.row + 10;
const newsMax = () => Math.max(0, newsHeight() - (NEWS_BOX.bottom - NEWS_BOX.top));
function newsScrollBy(d) { newsScroll = Math.max(0, Math.min(newsMax(), newsScroll + d)); }
function newsBar() {   // the scroll bar's track and thumb, in screen units
  const bx = CX - NEWS_BOX.bw / 2, x = bx + NEWS_BOX.bw - 46, y = NEWS_BOX.by + NEWS_BOX.top, h = NEWS_BOX.bottom - NEWS_BOX.top;
  const view = h / (h + newsMax()), th = Math.max(70, h * view), ty = y + (h - th) * (newsMax() ? newsScroll / newsMax() : 0);
  return { x, y, w: 18, h, ty, th };
}
let level = 1, goal = 0, roundScore = 0, total = 0, chipsLeft = 0, chipsPerLevel = START_CHIPS;
let stack = [], specials = [], roundMult = 1, lastScore = 0, lastGoal = 0;
let goldCount = GOLD_START, rerolls = 0, hoverReroll = false, goalHit = false, bestDrop = 0, runBestDrop = 0;
let jpUsed = false;   // Jackpot Slots played this run (once per run); its own flag, as 'taken' only holds board upgrades
let slots = [], taken = {}, offers = [], placing = null, hoverCard = -1, hoverTarget = null;
let chips = [], popups = [], parts = [], ripples = [], banner = null;
let chipNo = 0, overAt = 0, time = 0, newBest = false, freePlay = false, chipsDropped = 0, lastDrop = -9, continues = 0, gemsEarned = 0;
let gems = +(localStorage.getItem('pegdrop.gems') || 0);
// One-time gem reset (user, 2026-12-11): every copy of the game, website or desktop, sets its gems to 250 the first
// time it opens this version. New players start with 250 the same way. Shop perks and the leaderboard are kept.
// To reset everyone again later, change the version in the key.
if (localStorage.getItem('pegdrop.gemReset') !== '2026-12-11') {
  gems = 250; localStorage.setItem('pegdrop.gems', '250'); localStorage.setItem('pegdrop.gemReset', '2026-12-11');
}
let multBonus = 1, wheel = null, secondLives = 0;   // Multiplier Surge (x5 each, user 2026-12-11; was +5); the Death Match wheel
let gemFlash = 0;   // the gem counter at the top lights up when gems change
// Santa's Sleigh: how many of the card you have, and this round's flight (it waits for your first chip)
let sleighs = 0, sleigh = null;
const SLEIGH_WAIT = 1, SLEIGH_SPEED = 430;
function addGems(n) { gems += n; localStorage.setItem('pegdrop.gems', String(gems)); gemFlash = 1; }
const loadJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };

// Gem shop (user, 2026-12-10): perks bought with gems, kept between games until a game ends with no continue
// possible (user, 2026-12-13: then every perk is taken away, gems kept; see endLevel). Bought at a game over, they
// also count for that run if you continue (user, 2026-12-11: Extra Chip seemed to do nothing after a continue).
const TRAP_COST = 35;
const SHOP = [
  { id: 'chip', name: 'Extra Chip', desc: 'One more chip in your stack, every round.', costs: [30, 60, 120] },
  { id: 'reroll', name: XMAS ? 'Extra Present' : 'Extra Reroll', desc: XMAS ? 'Open all three presents if you like, and keep the last one.' : 'One more free NEW CARDS on every upgrade pick.', costs: XMAS ? [20] : [20, 50] },
  { id: 'golden', name: 'Golden Start', desc: 'A golden chip in your stack from round 1.', costs: [40] },
  { id: 'gold', name: 'Gold Start', desc: 'One more gold peg on the board on every drop.', costs: [25, 60] },
  { id: 'lucky', name: 'Lucky Cards', desc: XMAS ? 'Better cards in the presents after each round, not the opening one.' : 'Very rare and better cards turn up more often.', costs: [40, 100] },
  // Grinch Trap (user, 2026-12-24), Christmas only: catches the first dirty trick you open in a game (never his Change of Heart) and
  // turns his present into a good card (user, 2026-12-25: never more than three presents a round). One still owned after Christmas is refunded (see refundTrap).
  ...(XMAS ? [{ id: 'trap', name: 'Grinch Trap', desc: 'Catches the first dirty trick you open each game, and his present becomes a good card.', costs: [TRAP_COST] }] : []),
];
let owned = loadJSON('pegdrop.shop', {});
// The Stealer Shield went with the Point Stealer (2026-12-12): its 30 gems are given back, once
if (owned.shield) { delete owned.shield; localStorage.setItem('pegdrop.shop', JSON.stringify(owned)); addGems(30); }
// Three presents a round is the most there is (user, 2026-12-25), so a second Extra Present does nothing at Christmas: its 50 gems are given back
if (XMAS && owned.reroll > 1) { owned.reroll = 1; localStorage.setItem('pegdrop.shop', JSON.stringify(owned)); addGems(50); }
const perk = id => owned[id] || 0;
let shopFlashI = -1, shopFlashT = -9, shopWiped = false;   // shopWiped: this game over took the perks away
let trapUsed = false;   // one catch a game
const trapSet = () => XMAS && perk('trap') > 0 && !trapUsed;
function refundTrap() { if (XMAS || !owned.trap) return; delete owned.trap; localStorage.setItem('pegdrop.shop', JSON.stringify(owned)); addGems(TRAP_COST); }
function resetShop() { owned = {}; localStorage.setItem('pegdrop.shop', '{}'); shopWiped = true; }
function buyPerk(i) {
  const it = SHOP[i]; if (!it) return;
  const lvl = perk(it.id);
  if (lvl >= it.costs.length || gems < it.costs[lvl]) return;
  addGems(-it.costs[lvl]);
  owned[it.id] = lvl + 1; localStorage.setItem('pegdrop.shop', JSON.stringify(owned));
  if (RUN_STATES.includes(shopFrom)) {   // bought during a game: it counts in that game too (a new game reads perk() itself)
    if (it.id === 'chip') chipsPerLevel++;
    else if (it.id === 'gold') goldCount++;
    else if (it.id === 'golden' && !specials.includes('golden')) specials.push('golden');
  }
  shopFlashI = i; shopFlashT = time; sfx.place();
}

// Leaderboard (user chose this device only, 2026-12-10): the 10 best runs, saved at game over.
// A run that continues after a game over keeps its one entry, which is updated at the next game over.
let board = loadJSON('pegdrop.board', []);
let playerName = localStorage.getItem('pegdrop.name') || '';
let runId = 0, runName = '', runEntry = null, usedFree = false, overRank = -1;
const reachedName = r => inDeathMatch(r) ? `Death Match round ${r - LAST_ROUND}` : `Level ${lvlOf(r)}, round ${rndOf(r)}`;
function saveBoard() { localStorage.setItem('pegdrop.board', JSON.stringify(board)); }
function recordRun() {
  if (usedFree || freePlay || total <= 0) return -1;   // free play runs don't count
  if (!runEntry) runEntry = { id: runId, name: runName || 'Player', total: 0, reached: 1, date: '' };
  Object.assign(runEntry, { total, reached: level, date: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) });
  board = board.filter(e => e.id !== runId).concat(runEntry).sort((a, b) => b.total - a.total).slice(0, 10);
  saveBoard();
  return board.indexOf(runEntry);
}
// The Grinch steals the leaderboard at Christmas (user, 2026-12-24). Only what's SHOWN changes: pegdrop.board is never touched.
// robbed.ids: the games on the board when he came, lowest score first; they show THE GRINCH as the name. Clearing level N in
// any Christmas game wins back the N lowest (robbed.won), so a full board needs level 10. Christmas games keep the player's name.
// After December 26 everything shows again, with a banner the first time (drawScoresBack). Outside Christmas (?xmas) nothing is saved.
let robbed = loadJSON('pegdrop.grinch', null), wonNote = null;
function saveRobbed() { if (xmasDay()) localStorage.setItem('pegdrop.grinch', JSON.stringify(robbed)); }
if (XMAS) {
  const yr = new Date().getFullYear();
  if (!robbed || robbed.year !== yr || !Array.isArray(robbed.ids)) { robbed = { year: yr, ids: board.slice().sort((a, b) => a.total - b.total).map(e => e.id), won: 0 }; saveRobbed(); }
}
const stolenIds = () => XMAS && robbed ? robbed.ids.slice(robbed.won).filter(id => board.some(e => e.id === id)) : [];
const scoresBack = () => !XMAS && !!robbed && !robbed.told && Array.isArray(robbed.ids) && robbed.ids.length > 0;   // Christmas is over: tell them once
function winScoreBack(lv) {   // a level is cleared
  if (!XMAS || !robbed || usedFree || freePlay || lv <= robbed.won) return;
  const had = stolenIds(); robbed.won = lv; saveRobbed();
  const got = had.filter(id => !stolenIds().includes(id)); if (!got.length) return;
  const left = stolenIds().length, e = board.find(q => q.id === got[got.length - 1]);
  wonNote = { level, text: left ? `YOU WON BACK A SCORE FROM THE GRINCH: ${money(e.total)}!  ${left} TO GO` : 'YOU WON BACK ALL YOUR SCORES FROM THE GRINCH!' };
}
function drawWonNote(y) { if (wonNote && wonNote.level === level - 1) fitText(wonNote.text, CX, y, 30, 1060, '#b9e87c', 'center', '900', 14); }
// The name box: a real text box laid over the game-over screen, so phones get their keyboard
const nameBox = document.createElement('input');
nameBox.maxLength = 16; nameBox.placeholder = 'Type your name'; nameBox.spellcheck = false; nameBox.autocomplete = 'off';
Object.assign(nameBox.style, { position: 'fixed', display: 'none', boxSizing: 'border-box', textAlign: 'center', fontWeight: '800',
  fontFamily: '"Segoe UI", Arial, sans-serif', color: '#ffffff', background: '#06202c', border: '3px solid #ffc53d', borderRadius: '999px', outline: 'none' });
document.body.appendChild(nameBox);
// The player types their name after pressing PLAY (user, 2026-12-10); it goes on the leaderboard
nameBox.addEventListener('input', () => { playerName = nameBox.value.trim(); localStorage.setItem('pegdrop.name', playerName); });
for (const ev of ['keydown', 'keyup']) nameBox.addEventListener(ev, e => {   // typing a name never presses game keys
  e.stopPropagation();
  if (ev !== 'keydown') return;
  if (e.key === 'Enter') { audioOn(); confirmName(); }
  else if (e.key === 'Escape') { nameBox.blur(); state = 'title'; }
});
function confirmName() {
  if (state !== 'name' || !playerName) return;
  nameBox.blur();
  newRun();   // straight into the game, never the tutorial first (user, 2026-12-24)
}
function placeNameBox() {
  const show = state === 'name' && !portrait();
  if (!show) { if (nameBox.style.display !== 'none') { nameBox.style.display = 'none'; nameBox.blur(); } return; }
  const x = CX - 320, y = 470, w = 640, h = 76, k = scale / dpr;
  Object.assign(nameBox.style, { left: (x * scale + offX) / dpr + 'px', top: (y * scale + offY) / dpr + 'px', width: w * k + 'px', height: h * k + 'px',
    fontSize: 38 * k + 'px', borderWidth: Math.max(2, 3 * k) + 'px' });
  if (nameBox.style.display === 'none') {
    nameBox.style.display = '';
    nameBox.value = playerName;
    nameBox.focus(); nameBox.select();   // ready to type straight away (the last name is filled in)
  }
}
function drawNameScreen() {
  dim(0.9); if (XMAS) xmasBackdrop();
  text("WHO'S PLAYING?", CX, 300, 90, C.gold, 'center', '900', 30);
  text('Type your name. It goes on the leaderboard when the game ends.', CX, 400, 30, 'rgba(255,255,255,0.75)', 'center', '600');
  button('nameBack', 'BACK', CX - 320, 600, 300, 72, C.teal, true, 30);
  button('nameGo', 'START  →', CX + 20, 600, 300, 72, C.gold, !!playerName, 32);
  if (!LITE) text(playerName ? 'press Enter to start' : 'type a name to start', CX, 720, 24, 'rgba(255,255,255,0.5)', 'center', '600');
}

// How to play (user, 2026-12-10): opened from Settings only (user, 2026-12-24; it was on the title screen and before the very first game)
let tutPage = 0, tutClock = 0, screenFrom = 'title';
let best = +(localStorage.getItem('pegdrop.best2') || 0);
let bestLevel = +(localStorage.getItem('pegdrop.bestLevel') || 0);
let muted = localStorage.getItem('pegdrop.muted') === '1';
// Sound volume 0-100 (user, 2026-12-17: Settings screen); 100 is the old full volume
let volume = (() => { const v = localStorage.getItem('pegdrop.volume'); return v === null || isNaN(+v) ? 100 : Math.max(0, Math.min(100, +v)); })();
let aimX = CX, mx = CX, my = H / 2;
const keys = {};

// The game is 10 levels of 4 rounds. `level` in the code counts rounds: 1 to 40, then the Death Match.
// Level 1: $25,000, $50,000, $100,000, $200,000. After that the goal grows by the same step every round, so there is
// no big jump between levels (user, 2026-12-14; it used to go 1x, 1.25x, 1.5x, 2x inside a level, then 3x into the next):
// GOAL_UP[0] a round through level 4, then GOAL_UP[1] a round from level 5 on, so the later levels stay a challenge.
// Rounded to 3 figures.
// After level 10 comes the Death Match: endless rounds (goals keep going the same way, as levels 11, 12...),
// a legendary prize wheel after every cleared round, no gems, and 50-gem continues (2026-12-12; there were none before).
const LEVELS = 10, ROUNDS_PER = 4, LAST_ROUND = LEVELS * ROUNDS_PER;
const lvlOf = r => Math.ceil(r / ROUNDS_PER), rndOf = r => (r - 1) % ROUNDS_PER + 1;
const inDeathMatch = r => r > LAST_ROUND;
const lvlName = r => inDeathMatch(r) ? `DEATH MATCH · ROUND ${r - LAST_ROUND}` : `LEVEL ${lvlOf(r)} · ROUND ${rndOf(r)}`;
// The goal you actually face: in the Death Match it's the table goal or 1.25x your last round's score
// (was 1.5x until 2026-12-14: the Death Match ended within a few rounds), whichever is bigger (rounded up to 3 figures),
// so a lucky round raises the bar for the next one
const DM_BEAT = 1.25;
function goalNow(r) {
  const g = goalFor(r);
  if (!inDeathMatch(r) || !lastScore) return g;
  const want = lastScore * DM_BEAT, mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(want)) - 2));
  return Math.max(g, Math.ceil(want / mag) * mag);
}
const GOAL_UP = [1.565, 2];   // tuned with the balance bot (build/sim/bot.js), 2026-12-14: most runs now end between level 5 and the Death Match
const tidy3 = g => { const mag = Math.pow(10, Math.floor(Math.log10(g)) - 2); return Math.round(g / mag) * mag; };
function goalFor(r) {
  if (r <= 4) return [25000, 50000, 100000, 200000][r - 1];   // round 1 was $10,000: too easy with the $100,000 middle pocket (user, 2026-12-13)
  return tidy3(200000 * Math.pow(GOAL_UP[0], Math.min(r, 16) - 4) * Math.pow(GOAL_UP[1], Math.max(0, r - 16)));
}
// What Pocket + cards and Bonanzas are sized by: the goal as if it kept growing at the early pace (GOAL_UP[0]) all game.
// It's the real goal up to level 4; from level 5 the real goals pull ahead, so the upgrades stop keeping up and the
// later levels get harder (user, 2026-12-14: sizing them by the real goal made faster goals pointless).
const upgradeBase = r => r <= 4 ? goalFor(r) : tidy3(200000 * Math.pow(GOAL_UP[0], r - 4));
// Death Match continues: 50 gems, then 50 more every time you pay in the same game (user, 2026-12-24: a flat 50 was far too
// cheap, a run could go on forever), or free with a Second Chance from the wheel, which doesn't raise the price
const DM_CONTINUE = 50;
let dmPaid = 0;
const continueCost = () => inDeathMatch(level) ? (secondLives > 0 ? 0 : DM_CONTINUE * (dmPaid + 1)) : 5 * Math.pow(2, continues);
function makeSlots() { return BASE_VALUES.map(v => ({ base: v, v, boost: 0, bonus: 0, dbl: 0, warp: 0, warpUsed: 0, multP: 0, multUsed: 0, flash: 0, lit: false, litFlash: 0 })); }
// Pocket lights: a chip landing in a pocket lights it; once all 9 are lit, every pocket pays double for the
// rest of the round and the lights go out to be lit again (x2, x4, x8...). Back to x1 at the next round.
let litMult = 1;
const pays = s => s.v * (state === 'play' ? litMult : 1);   // between rounds pockets show their own value
function lightPocket(s) {
  if (s.lit) return;
  s.lit = true;   // (nothing flashes or bursts when a chip lands in a pocket: user, 2026-12-24)
  if (!slots.every(o => o.lit)) return;
  litMult *= 2;
  for (const o of slots) o.lit = false;
  banner = { text: 'ALL POCKETS LIT!', sub: `Every pocket pays ${times(litMult)} for the rest of this round`, t: 0, color: C.gold };
  confetti(); sfx.big();
}
// What a pocket pays once its upgrades are counted
// Pocket Boost: x1.5 of everything (user's choice 2026-12-08: the old +50% of the printed prize was too small), $500 on a $0.
// Double Pocket: x2, or $1,000 if the pocket pays $0. Bonuses added later are boosted too, since this is worked out fresh.
function slotValue(s) {
  let v = s.base + s.bonus;
  for (let k = 0; k < s.boost; k++) v = v > 0 ? Math.round(v * 1.5) : 5000;
  for (let k = 0; k < s.dbl; k++) v = v > 0 ? v * 2 : 10000;
  for (let k = 0; k < (s.jack || 0); k++) v = v > 0 ? v * 5 : 50000;
  for (let k = 0; k < (s.big || 0); k++) v *= 10;   // Big Board: the whole pocket, bonuses and all (user, 2026-12-12)
  return v;
}

function newRun() {
  for (const p of pegs) { p.base = 'normal'; p.type = 'normal'; p.used = false; p.removed = false; p.opened = false; p.santa = null; }
  sleighs = 0; sleigh = null; trickNext = null; heartCash = grinTook = 0; lastTrick = null; clearTricks(); coalAt = {}; grin = null; wonNote = null; trapUsed = false;
  for (const h of holes) h.stick = null;
  sticks = [];
  slots = makeSlots();
  level = 1; total = 0; chipsPerLevel = START_CHIPS + perk('chip'); goldCount = GOLD_START + perk('gold');
  runId = Date.now(); runName = playerName; runEntry = null; usedFree = freePlay; overRank = -1;
  taken = {}; jpUsed = false; specials = perk('golden') ? ['golden'] : []; lastPick = null; multBonus = 1; wheel = null; runBestDrop = 0; newBest = false; lastScore = 0; lastGoal = 0; continues = 0; dmPaid = 0; gemsEarned = 0; secondLives = 0; dmWheelNext = false;
  // Starting kit (user, 2026-12-17; guide walls taken out the same day): every run rolls 1 or 2 clone walls and 1 or 2 clone pegs
  // (3 clone pegs about 1 run in 10), and the player places each one before round 1 (see START_KIT, applyUpgrade).
  const two = () => Math.random() < 0.5 ? 1 : 2;
  kit = { clone: two(), pegs: Math.random() < 0.1 ? 3 : two() };
  rearm();
  if (XMAS) { kit = { clone: 0, pegs: 0 }; kitLeft = []; startLevel(); newStart(); return; }   // no kit at Christmas: a present instead (user, 2026-12-24)
  startLevel();   // round 1 is set up now, and starts once the kit is on the board; upgrades come after each cleared round
  kitLeft = START_KIT.filter(k => kit[k.n]).map(k => ({ ...k, count: kit[k.n] }));
  nextKit();
}
// The starting kit, placed with the same tools as a placed upgrade card. Never in the card draft (not in UPGRADES).
const START_KIT = [
  { id: 'startClone', n: 'clone', name: 'Clone Wall', place: 'hole', start: true },
  { id: 'startPegs', n: 'pegs', name: 'Clone Peg', place: 'peg', start: true },
];
let kit = { clone: 2, pegs: 1 }, kitLeft = [];
// put the next kit piece in your hand; false once the kit is all placed
function nextKit() {
  while (kitLeft.length) {
    const k = kitLeft.shift();
    placing = { ...k, left: k.count };
    if (placeTargets().length) { state = 'place'; return true; }
  }
  placing = null; return false;
}

// rearm() first, so permanent special pegs used up in the last round show what they really are
// The cards can't be clicked for a moment after they appear, so a click meant for dropping chips
// doesn't pick one by accident (user asked 2026-12-08). Keys 1-3 work straight away.
const CARD_LOCK = 0.9;
const MAX_MULT = 8;   // the most gold pegs can make a chip worth
let upgradeAt = -9, lastPick = null;
function openUpgrades() { rearm(); state = 'upgrade'; offers = pickOffers(); rerolls = 1 + perk('reroll'); upgradeAt = time; if (XMAS) { hideCoal(); newPresents(); } }
function openPerkWheel() {
  state = 'wheel'; sfx.card();
  wheel = { rot: Math.random() * Math.PI * 2, spinning: false, result: -1, lastSeg: 0, perk: true, lvl: 0, list: PERK_LEVELS[0], dm: inDeathMatch(level) };
  dmWheelNext = wheel.dm;   // in the Death Match, the free prize wheel still comes after the Perk Wheel's prize
}
// The Perk Wheel in the Death Match (user, 2026-12-17): before the free prize wheel spins, you can pay for a Perk
// Wheel spin as well. After its prize (placed or applied), the prize wheel comes back instead of the round starting.
let dmWheelNext = false;
function nextRound() {
  if (dmWheelNext) { dmWheelNext = false; openWheel(); return true; }
  startLevel(); return false;
}
function startGame() { state = 'name'; }   // name first, then the game
function openTut() { if (state !== 'settings') return; tutPage = 0; tutClock = time; state = 'tut'; }   // a game underneath waits: its clock is put back in tutDone
function tutNext() { if (tutPage < TUT.length - 1) tutPage++; else tutDone(); }
function tutDone() { time = tutClock; state = 'settings'; }
function openScreen(s) { screenFrom = state; state = s; }
// All Cards opens any time with C (user, 2026-12-17; C is Continue on game over) and Settings with O or the gear button; both pause the game
// and go back to exactly where you were.
let cardsFrom = 'title', settingsFrom = 'title', volDrag = false;
function openCards() {
  if (state === 'cards') { closeScreen(); return; }
  if (state === 'name' || state === 'settings' || state === 'news') return;
  cardsFrom = state; catPage = 0; state = 'cards';
}
function openSettings() {
  if (state === 'settings') { closeSettings(); return; }
  if (state === 'tut') { tutDone(); return; }
  if (state === 'news') { closeNews(); return; }
  if (state === 'name') return;
  settingsFrom = state; state = 'settings';
}
function closeSettings() { volDrag = false; state = settingsFrom; }
const SET_TX = CX - 330, SET_TW = 660, SET_TY = 460;   // the volume slider's track
// The leaderboard opens from anywhere with L or its button (user, 2026-12-12) and goes back to exactly where you
// were; the game waits underneath (chips, wheels and the jackpot board only move in their own state).
let boardFrom = 'title';
function openBoard() { if (state === 'board' || state === 'name' || state === 'news') return; boardFrom = state; state = 'board'; }
function closeBoard() { state = boardFrom; }
function closeScreen() { state = state === 'shop' ? shopFrom : state === 'cards' ? cardsFrom : screenFrom === 'over' ? 'over' : 'title'; }
// The Gem Shop opens from the gem counter at the top right too (user, 2026-12-12), mid-game included: it keeps
// its own way back (shopFrom), and the game waits underneath while it is open.
const RUN_STATES = ['play', 'place', 'upgrade', 'wheel', 'over', 'gift'];
let shopFrom = 'title';
function canOpenShop() {
  if (['shop', 'name', 'tut', 'news', 'jackpot', 'cards', 'hello'].includes(state)) return false;
  if (state === 'wheel' && wheel && (wheel.spinning || wheel.result >= 0)) return false;   // not while a wheel turns or shows its prize
  return true;
}
function openShop() {
  if (!canOpenShop()) return;
  if (state === 'board') state = boardFrom;   // the shop takes the leaderboard's place
  shopFrom = state; state = 'shop';
}

function startLevel() {
  clearSantaWarps();
  goal = goalNow(level);
  roundScore = 0; goalHit = false; chipsDropped = 0; roundMult = lvlOf(level) * multBonus;   // the base multiplier is the level number (x5 for each Multiplier Surge)
  stack = Array(chipsPerLevel).fill('normal').concat(specials);
  chipsLeft = stack.length;
  for (const s of slots) { s.warpUsed = 0; s.multUsed = 0; s.lit = false; s.litFlash = 0; }
  litMult = 1; resetTeeth();
  chips = []; popups = [];
  for (const p of pegs) if (p.base === 'normal') p.type = 'normal';
  for (const p of pegs) p.opened = false;   // new presents every round
  dmSays = null; if (XMAS) {
    const came = dropIn(); layTrick(); if (inDeathMatch(level)) dmGrinch();
    if (came && trick) { dmSays = { text: 'THE GRINCH IS HERE!', sub: TRICK_SAYS[trick.id], color: '#8fd14a' }; grin = { x: CX, y: 300, t: -0.9, k: 1.1, amt: 0 }; sfx.grinch(7); }
  }
  gFly = XMAS && inDeathMatch(level) && trick ? newFly() : null;   // not in the round his trap caught him
  sleigh = sleighs ? { t: 0, sung: false, drops: Array.from({ length: 3 * sleighs }, () => L + BR + Math.random() * (R - L - 2 * BR)).sort((a, b) => a - b) } : null;
  rearm();
  state = 'play';
  banner = { text: lvlName(level), sub: `Goal: ${money(goal)}  ·  points ${times(roundMult)}`, t: 0, color: inDeathMatch(level) ? C.pink : C.teal };
  if (headStart) {   // from the Jackpot Slots: counts toward this round's goal and the run total, like any points
    roundScore += headStart.amt; total += headStart.amt;
    if (roundScore >= goal) goalHit = true;
    banner = headStart.jack ? { text: 'JACKPOT!', sub: 'Goal met before your first chip. Every chip is a bonus!', t: 0, color: C.gold }
      : { text: 'HEAD START', sub: `${money(headStart.amt)} of your ${money(goal)} goal is already in`, t: 0, color: C.gold };
    headNote = `  ·  ${money(headStart.amt)} head start`; headStart = null;
  }
  if (heartCash) {   // the Grinch gave it back: it counts like any points
    roundScore += heartCash; total += heartCash; if (roundScore >= goal) goalHit = true;
    banner = { text: 'THANK YOU, GRINCH!', sub: `${money(heartCash)} is already in`, t: 0, color: HEART_RAR.color }; heartCash = 0;
  }
  if (dmSays) banner = { ...dmSays, t: 0 };
  sfx.level();
}

// On every drop: special pegs come back and gold and ring pegs are topped up
function rearm() {
  for (const p of pegs) {
    p.used = false;
    if (p.santa && (p.santaKey !== santaKey() || p.base !== 'normal' || p.removed)) { if (p.base === 'normal' && !p.removed) p.type = 'normal'; p.santa = null; }   // a new level: Santa's pegs are plain again
    if (p.base !== 'normal') p.type = p.base; else if (p.santa) p.type = p.santa;
  }
  for (const s of sticks) s.used = false;
  topUp('gold', goldCount);
  topUp('ring', RING_COUNT);
}
function topUp(type, want) {
  let have = playPegs.filter(p => p.type === type && !p.santa).length;   // Santa's gold pegs are extra
  const pool = playPegs.filter(p => p.type === 'normal' && p.row >= 1 && !p.coal && !p.nap);
  shuffle(pool);
  for (const p of pool) { if (have >= want) break; p.type = type; p.flash = 1; have++; }
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

const liveChips = () => chips.filter(c => !c.landed);
// Chips can be dropped one after another, without waiting for the last one to land.
// Reaching the goal doesn't stop the round: the rest of the stack can still be dropped.
function dropReady() { return state === 'play' && (chipsLeft > 0 || freePlay); }
function canDrop() { return dropReady() && !strolling() && time - lastDrop >= DROP_GAP && liveChips().length < MAX_LIVE; }

function makeChip(x, y, kind) {
  const color = kind === 'golden' ? C.gold : kind === 'charging' ? C.violet : CHIP_COLORS[chipNo % CHIP_COLORS.length];
  return { x, y, vx: 0, vy: 0, kind, golden: kind === 'golden', charging: kind === 'charging', charge: 1, mult: 1, age: 0, bouncyHits: 0,
    landed: false, lane: -1, fade: 1, still: 0, chkY: y, ghost: 0, spin: 0, trail: [], color, clonedBy: new Set(), wallSeen: new Map() };
}
// Midas peg (user, 2026-12-13; was "turns the chip golden, x3"): pays $1,000 a hit and makes the chip x10
// on everything. A golden chip (Golden Chip, Golden Stack, Golden Start) is still x3; Midas on one makes it x10.
const MIDAS_X = 10, MIDAS_PTS = 1000;
const goldX = c => c.midas ? MIDAS_X : c.golden ? 3 : 1;
// Everything a chip scores is multiplied by this (gold pegs, golden x3 / Midas x10, charge), then by the level's score multiplier
function chipFactor(b) { return b.mult * goldX(b) * b.charge; }

function drop() {
  if (!canDrop()) return;
  rearm();
  lastDrop = time;
  const kind = freePlay ? 'normal' : stack.shift();
  chipsLeft = stack.length;
  chipsDropped++;
  const c = makeChip(aimX, DROP_Y, kind);
  chipNo++;
  c.vx = (Math.random() - 0.5) * 30;
  chips.push(c);
  sfx.drop();
}

// ---------- Physics ----------
let lastTick = 0;
function collide(b, px, py, rad, rest = REST, fling = 0) {
  const min = BR + rad, dx = b.x - px, dy = b.y - py;
  if (dx > min || dx < -min || dy > min || dy < -min) return -1;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return -1;
  const d = Math.sqrt(d2);
  let nx, ny;
  if (d < 0.001) { nx = Math.random() < 0.5 ? -1 : 1; ny = 0; } else { nx = dx / d; ny = dy / d; }
  b.x = px + nx * min; b.y = py + ny * min;
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return 0;
  b.vx -= (1 + rest) * vn * nx; b.vy -= (1 + rest) * vn * ny;
  if (fling) { const out = b.vx * nx + b.vy * ny; if (out < fling) { b.vx += (fling - out) * nx; b.vy += (fling - out) * ny; } }
  // a little friction along the surface, which also sets the chip spinning
  const tx = -ny, ty = nx, vt = b.vx * tx + b.vy * ty;
  b.vx -= vt * 0.05 * tx; b.vy -= vt * 0.05 * ty;
  b.spin += vt * 0.004;
  b.vx += (Math.random() - 0.5) * JIT;
  return -vn;
}

function bounced(b, vn) {
  if (b.charging && vn > 70 && b.charge < 5) b.charge = Math.min(5, Math.round((b.charge + 0.1) * 10) / 10);
}
// Every peg bounce scores; bouncy pegs and walls pay 5x
function bouncePay(b, x, y, k = 1, color = 'rgba(255,255,255,0.8)', size = 18) {
  const pts = Math.round(BOUNCE_PTS * k * chipFactor(b) * roundMult);
  if (pts <= 0) return;
  addScore(pts);   // no pop-up: with lots of chips they slowed the game down (user, 2026-12-12)
}
function bouncyPay(b, x, y) {
  if (b.age > BOUNCY_SECONDS || b.bouncyHits >= 40) return;
  b.bouncyHits++;
  bouncePay(b, x, y, BOUNCY_X, C.violet, 26);
}

function onPegHit(p, b, vn) {
  p.flash = 1;
  bounced(b, vn);
  if (b.grinch) { badPeg(p, b); if (vn > 70) tick(p.row, vn); return; }
  if (p.ice && iceHit(p, b, vn)) return;
  if (p.nap) winBack(p);
  const plain = p.type === 'normal' && p.base === 'normal' && !p.santa && !p.cap;
  if (b.gift) giftHit(b, p); else if (p.coal) { hitCoal(p, b); if (p.base !== 'normal') { if (vn > 70) tick(p.row, vn); return; } }   // coal over one of your pieces: its power is off
  const rm = rowMult[p.row] || 1;
  if (p.type !== 'bouncy' && vn > 60) bouncePay(b, p.x, p.y, rm * (p.type === 'midas' ? MIDAS_PTS / BOUNCE_PTS : 1), rm > 1 ? C.gold : undefined);
  if (vn > 90) ripples.push({ x: p.x, y: p.y, t: 0, color: p.type === 'star' ? '#fff3a8' : p.type === 'pink' ? C.pink : p.type === 'gold' ? C.gold : p.type === 'bouncy' ? C.violet : '#bff6ff' });
  switch (p.type) {
    case 'gold':
      p.type = 'normal';
      b.mult = Math.min(b.mult * 2, MAX_MULT);
      burst(p.x, p.y, C.gold, 24, 380);
      popups.push({ x: p.x, y: p.y - 24, text: 'x' + b.mult, color: C.gold, size: 40, t: 0 });
      sfx.gold(b.mult);
      break;
    case 'ring': {
      p.type = 'normal';
      const pts = Math.round(RING_PTS * chipFactor(b) * roundMult * rm);
      addScore(pts);
      burst(p.x, p.y, C.ring, 14, 260);   // (no money pop-up, same as bounces)
      sfx.ring();
      break;
    }
    case 'pink':
      if (!cloneFrom(b, p) && vn > 70) tick(p.row, vn);
      break;
    case 'present':
      if (!p.opened) openPresent(b, p); else if (vn > 70) tick(p.row, vn);
      break;
    case 'star':
      if (!b.star) {
        b.star = true;
        burst(p.x, p.y - 12, '#fff3a8', 22, 340);
        popups.push({ x: p.x, y: p.y - 34, text: 'POCKET x2', color: '#fff3a8', size: 32, t: 0 });
        sfx.star();
      } else if (vn > 70) tick(p.row, vn);
      break;
    case 'bouncy':
      bouncyPay(b, p.x, p.y); sfx.boing();
      break;
    case 'midas':
      if (!b.midas) {
        b.midas = b.golden = true; b.color = C.midas;
        burst(p.x, p.y, C.midas, 30, 420);
        // (no MIDAS pop-ups: user, 2026-12-24)
        sfx.gold(4);
      } else if (vn > 70) tick(p.row, vn);
      break;
    default:
      if (vn > 70) tick(p.row, vn);
  }
  if (plain && b.gift === 'gold' && b.power > 0) giftGold(b, p);
}
// What's in a present: cash (a fifth of the goal table, like a Pocket + card, not multiplied), an extra chip, a clone,
// or x2 on the chip. One that would do nothing right now (a full board, a chip already at the top multiplier) becomes cash.
function openPresent(b, p) {
  p.opened = true;
  let what = ['cash', 'chip', 'clone', 'x2'][(Math.random() * 4) | 0], msg;
  if (what === 'x2' && b.mult >= MAX_MULT || what === 'chip' && freePlay) what = 'cash';
  if (what === 'clone' && !cloneFrom(b, p)) what = 'cash';
  if (what === 'chip') { stack.unshift('normal'); chipsLeft = stack.length; msg = '+1 CHIP'; }
  else if (what === 'clone') msg = 'CLONE!';
  else if (what === 'x2') { b.mult = Math.min(b.mult * 2, MAX_MULT); msg = 'CHIP x' + b.mult; }
  else { const amt = tidy3(upgradeBase(level) * 0.2); addScore(amt); msg = '+' + money(amt); }
  burst(p.x, p.y, XC.red, 18, 400); burst(p.x, p.y, '#ffffff', 18, 400);
  popups.push({ x: Math.max(L + 150, Math.min(R - 150, p.x)), y: p.y - 34, text: msg, color: '#ffffff', size: 36, t: 0 });
  sfx.present();
}
// Santa's Sleigh flies left to right and lets a free chip go over each of its spots. If the board is full (MAX_LIVE),
// the chips wait for room, and the round waits for them.
// Santa's gift balls (user, 2026-12-24): each ball the sleigh drops has one random power.
// Clone and gold balls turn plain pegs into Santa's pegs (p.santa), marked with a snowflake. Those last the whole level, all
// 4 rounds (in the Death Match, one round), then turn plain again. At most SANTA_PINK of his clone pegs at once. The other
// powers belong to the ball. A gift ball never turns black: it smashes the Grinch's coal. Clones of a gift ball are plain,
// but keep x10 and the star, like any clone.
const SANTA_PINK = 3;
const GIFT_BALLS = { clone: { w: 25, name: 'CLONE BALL', color: C.pink }, gold: { w: 20, name: 'GOLD BALL', color: C.gold }, star: { w: 20, name: 'STAR BALL', color: '#4aa8ff' },
  warp: { w: 15, name: 'WARP BALL', color: C.violet }, cracker: { w: 15, name: 'CRACKER BALL', color: '#3ddc84' }, midas: { w: 5, name: 'MIDAS BALL', color: C.midas } };
const santaKey = () => inDeathMatch(level) ? 'dm' + level : lvlOf(level);
function rollBall() {
  const list = Object.keys(GIFT_BALLS); let x = Math.random() * list.reduce((a, k) => a + GIFT_BALLS[k].w, 0);
  return list.find(k => (x -= GIFT_BALLS[k].w) < 0) || 'clone';
}
function giftBall(x, y, kind) {
  const b = makeChip(x, y, 'normal'), g = GIFT_BALLS[kind];
  b.gift = kind; b.color = g.color; b.power = kind === 'gold' ? 2 : 1;   // power: how many times it still works
  if (kind === 'star') b.star = true;
  if (kind === 'midas') b.midas = b.golden = true;
  if (kind !== 'midas') popups.push({ x: Math.max(L + 90, Math.min(R - 90, x)), y: y + 44, text: g.name, color: g.color, size: 24, t: 0 });
  return b;
}
function santaPeg(p, type) { p.santa = type; p.santaKey = santaKey(); p.type = type; p.flash = 1; burst(p.x, p.y, '#ffffff', 16, 300); burst(p.x, p.y, GIFT_BALLS[type === 'pink' ? 'clone' : 'gold'].color, 16, 300); }
const giftPop = (p, t, color) => popups.push({ x: Math.max(L + 110, Math.min(R - 110, p.x)), y: p.y - 30, text: t, color, size: 30, t: 0 });
function giftHit(b, p) {   // a gift ball hits a peg, before the peg does its own thing
  if (p.coal) { p.coal = false; burst(p.x, p.y, '#2a2d36', 40, 520); giftPop(p, 'COAL SMASHED!', '#b9e87c'); sfx.star(); }
  if (!b.power) return;
  const plain = p.type === 'normal' && p.base === 'normal' && !p.santa && !p.cap;
  if (b.gift === 'clone' && plain) {
    b.power = 0;
    if (pegs.filter(q => q.santa === 'pink').length < SANTA_PINK) { santaPeg(p, 'pink'); giftPop(p, 'CLONE PEG!', C.pink); }   // and it clones the ball straight away
    else cloneFrom(b, p);   // Santa has his three already: the ball just clones itself
  } else if (b.gift === 'cracker') {
    b.power = 0; giftPop(p, 'POP!', '#3ddc84'); sfx.present();
    for (const d of [-1, 1]) {
      if (liveChips().length >= MAX_LIVE) break;
      const c = makeChip(Math.max(L + BR, Math.min(R - BR, b.x + d * 6)), b.y - 6, 'normal');
      Object.assign(c, { mult: b.mult, vx: d * (170 + Math.random() * 80), vy: -170, spin: d * 4 }); chips.push(c);
    }
    burst(p.x, p.y, XC.red, 18, 420); burst(p.x, p.y, '#3ddc84', 18, 420);
  }
}
function giftGold(b, p) { b.power--; santaPeg(p, 'gold'); giftPop(p, 'GOLD PEG!', C.gold); sfx.star(); }   // after the hit, so the peg stays gold for the next ball
// Its pocket has paid, then turns into a Warp Pocket until the round ends (user, 2026-12-24), three of Santa's at most. The ball
// takes the first of its 5 warps: back to the top, with +1 on the round multiplier
const SANTA_WARPS = 3;
function clearSantaWarps() { for (const s of slots) if (s.santaWarp) { s.santaWarp = false; s.warp = Math.max(0, s.warp - 1); } }
function giftWarp(b) {
  const s = slots[b.lane], opens = !s.warp && !s.steal && !s.robbed && !s.stolen && slots.filter(q => q.santaWarp).length < SANTA_WARPS;
  if (opens) { s.santaWarp = true; s.warp = 1; s.warpUsed = 1; }
  b.power = 0; roundMult += 1;
  const c = makeChip(L + BR + Math.random() * (R - L - 2 * BR), DROP_Y, 'normal');
  Object.assign(c, { mult: b.mult, star: b.star, midas: b.midas, golden: b.golden, gift: 'warp', power: 0, color: b.color }); chips.push(c);
  burst(c.x, c.y, C.violet, 20, 300);
  popups.push({ x: L + (b.lane + 0.5) * SLOT_W, y: DIV_TOP - 30, text: opens ? 'WARP POCKET THIS ROUND!' : `WARP BALL!  ROUND ${times(roundMult)}`, color: C.violet, size: 34, t: 0 }); sfx.warp();
}
function drawFlake(x, y, r) {
  ctx.lineCap = 'round'; for (const [w, col] of [[4.5, 'rgba(6,18,31,0.85)'], [2, '#ffffff']]) { ctx.lineWidth = w; ctx.strokeStyle = col; ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + 0.5; ctx.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.stroke(); } ctx.lineCap = 'butt';
}
function drawGiftBadge(c) {   // a small picture of the power, while the ball still has it
  const x = c.x + 14, y = c.y - 14, dot = (a, b, r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + a, y + b, r, 0, Math.PI * 2); ctx.fill(); };
  dot(0, 0, 11, '#06121f'); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.stroke();
  if (c.gift === 'clone') { dot(-3.5, 0, 4, C.pink); dot(3.5, 0, 4, C.pink); }
  else if (c.gift === 'gold') dot(0, 0, 5.5, C.gold);
  else if (c.gift === 'star') { ctx.fillStyle = '#fff3a8'; starPath(x, y, 8, 3.6); ctx.fill(); }
  else if (c.gift === 'midas') { ctx.fillStyle = C.midas; starPath(x, y, 8, 3.6); ctx.fill(); }
  else if (c.gift === 'cracker') { dot(0, -4, 3, XC.red); dot(-4, 3, 3, '#ffffff'); dot(4, 3, 3, '#3ddc84'); }
  else { ctx.fillStyle = C.violet; ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 6, y); ctx.lineTo(x + 2.2, y); ctx.lineTo(x + 2.2, y + 6); ctx.lineTo(x - 2.2, y + 6); ctx.lineTo(x - 2.2, y); ctx.lineTo(x - 6, y); ctx.closePath(); ctx.fill(); }
}
function stepSleigh(dt) {
  if (!sleigh || state !== 'play' || !chipsDropped) return;
  sleigh.t += dt;
  if (sleigh.t < SLEIGH_WAIT) return;
  if (!sleigh.sung) { sleigh.sung = true; sfx.sleigh(); }
  while (sleigh.drops.length && sleighX() >= sleigh.drops[0] && liveChips().length < MAX_LIVE) {
    const c = giftBall(sleigh.drops.shift(), DROP_Y + 20, rollBall());
    chips.push(c); burst(c.x, c.y, '#ffffff', 14, 240);
  }
}
function tick(row, vn) { if (time - lastTick > 0.03) { lastTick = time; sfx.peg(row, vn); } }

// Each pink peg clones a given chip once (its clones can't use it again either).
// A pink wall clones every time a chip lands on it (user, 2026-12-13: some landings made no clone): a chip that
// comes back to the wall after leaving it is cloned again, and so are the wall's own clones if they come back.
// (Still waits while the chip rolls along it, so one landing is one clone.)
const WALL_AGAIN = 0.3;   // seconds off the wall before it clones that chip again
// The pegs at its two ends count as part of the wall (user's friend, 2026-12-24: about half the balls only touched an end
// peg, so they were knocked away with no clone). A pink peg there already clones by itself, and a frozen peg does nothing.
function wallEndHit(b, p) {
  if (p.type === 'pink' || p.ice || p.coal || b.grinch) return;
  // two clone walls can share this peg: the next one gets its turn when the first has already cloned this chip (user, 2026-12-25)
  for (const w of sticks) if (w.kind === 'clone' && !w.soot && (w.hole.a === p || w.hole.b === p) && cloneFrom(b, w, true)) return;
}
function cloneFrom(b, src, end = false) {   // end: it hit an end peg of the wall, so the clone goes the other way round the peg
  const wall = src.x1 !== undefined;
  // a wall's end pegs clone a chip once per wall, like a pink peg: every time made rounds five times longer (2026-12-24)
  if (end && b.clonedBy.has(src)) return false;
  if (wall) {
    const last = b.wallSeen.get(src); b.wallSeen.set(src, time);
    if (last !== undefined && time - last < WALL_AGAIN) return false;
  } else if (b.clonedBy.has(src)) return false;
  if (liveChips().length >= MAX_LIVE) return false;
  if (!wall || end) b.clonedBy.add(src);
  src.flash = 1;
  const c = makeChip(b.x, b.y, b.kind);
  Object.assign(c, { color: b.gift && !b.midas ? CHIP_COLORS[0] : b.color, golden: b.golden, midas: b.midas, star: b.star, charging: b.charging, charge: b.charge, mult: b.mult, age: b.age, clonedBy: new Set(b.clonedBy), wallSeen: new Map(b.wallSeen) });
  if (wall) c.wallSeen.set(src, time);   // the clone starts off the wall, so it isn't cloned again straight away
  if (wall && !end) {
    // A pink wall: the clone appears on the far side of the wall, moving away from it
    const dx = src.x2 - src.x1, dy = src.y2 - src.y1, len = Math.hypot(dx, dy);
    let t = ((b.x - src.x1) * dx + (b.y - src.y1) * dy) / (len * len);
    t = t < 0.15 ? 0.15 : t > 0.85 ? 0.85 : t;
    const px = src.x1 + dx * t, py = src.y1 + dy * t;
    let nx = -dy / len, ny = dx / len;
    if ((b.x - px) * nx + (b.y - py) * ny < 0) { nx = -nx; ny = -ny; }   // n points to the chip's side
    const gap = BR + SR + 2;
    c.x = px - nx * gap; c.y = py - ny * gap;
    let vn = b.vx * nx + b.vy * ny;
    c.vx = b.vx - 2 * vn * nx; c.vy = b.vy - 2 * vn * ny;   // mirrored through the wall
    vn = c.vx * -nx + c.vy * -ny;
    if (vn < 120) { c.vx += (120 - vn) * -nx; c.vy += (120 - vn) * -ny; }   // always heading away from it
    c.vx += (Math.random() - 0.5) * 40; c.spin = -b.spin;
    c.x = Math.max(L + BR, Math.min(R - BR, c.x));
    c.chkY = c.y;
  } else {
    c.vx = -b.vx + (Math.random() - 0.5) * 140; c.vy = b.vy - 40; c.spin = -b.spin;
  }
  chips.push(c);
  burst(b.x, b.y, C.pink, 22, 340);
  sfx.clone();
  return true;
}

const JAM_SECONDS = 1.2;
function stepChip(b, dt) {
  b.age += dt;
  // A landed chip that reaches the pocket floor rolls down the pocket's front and off the bottom of the board
  if (b.landed && b.y > FLOOR - BR) {
    if (b.faceX0 == null) { b.faceX0 = b.x; b.spin = b.x < CX ? -2 : 2; }
    b.vy = Math.max(260, Math.min(700, b.vy + G * dt)); b.vx = 0;
    b.y += b.vy * dt;
    b.x = CX + (b.faceX0 - CX) * (1 + (FLARE - 1) * (b.y - (FLOOR - BR)) / (FLOOR3D - FLOOR));   // follows the flare
    if (b.y > H + BR) b.fade = 0;
    return;
  }
  b.vy += G * dt;
  // Magnet pegs pull falling chips sideways toward them (only from a row or more above,
  // so a chip is never held on top of the magnet itself)
  if (!b.landed) for (const p of playPegs) {
    if (p.type !== 'magnet' || p.ice || p.coal) continue;
    const dx = p.x - b.x, dy = p.y - b.y;
    if (dy > 60 && dy < 230 && Math.abs(dx) < 160) b.vx += Math.sign(dx) * 1300 * dt * (1 - Math.abs(dx) / 160);
  }
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > MAXV) { b.vx *= MAXV / sp; b.vy *= MAXV / sp; }
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.spin *= 0.995;
  const lively = b.age < BOUNCY_SECONDS && !(b.slip > 0);

  for (const t of teeth) toothCollide(b, t);
  for (const p of pegs) {
    if (p.removed || p.wall) continue;
    const bouncy = p.type === 'bouncy' && lively && !p.ice && !p.coal;
    const vn = collide(b, p.x, p.y, p.r, bouncy ? 1.05 : REST, bouncy ? 650 : 0);
    if (vn > 0 && !b.landed) { const iced = p.ice; onPegHit(p, b, vn); if (!iced) wallEndHit(b, p); }
  }
  if (!(b.ghost > 0)) for (const s of sticks) {
    const reach = s.half + BR + SR;
    if (Math.abs(b.x - s.x) > reach || Math.abs(b.y - s.y) > reach) continue;
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
    let t = ((b.x - s.x1) * dx + (b.y - s.y1) * dy) / (dx * dx + dy * dy);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const bouncy = s.kind === 'bouncy' && lively && !s.soot;
    const rest = bouncy ? 1.05 : s.kind === 'guide' && !s.soot ? 0.15 : REST;
    const vn = collide(b, s.x1 + dx * t, s.y1 + dy * t, SR, rest, bouncy ? 650 : 0);
    if (vn > 0 && !b.landed) {
      s.flash = 1;
      bounced(b, vn);
      if (b.grinch) { badWall(s, b); if (vn > 70) tick(4, vn); }
      else if (s.soot) { hitSoot(s, b); if (vn > 70) tick(4, vn); }
      else if (s.kind === 'clone') { if (!cloneFrom(b, s) && vn > 70) tick(4, vn); }
      else if (bouncy) { bouncyPay(b, s.x, s.y); sfx.boing(); }
      else if (vn > 70) tick(4, vn);
      if (vn > 90) ripples.push({ x: s.x, y: s.y, t: 0, color: s.soot ? '#8fd14a' : stickColor(s.kind) });
    }
  }

  if (b.x < L + BR) { b.x = L + BR; if (b.vx < 0) b.vx = -b.vx * 0.5; }
  if (b.x > R - BR) { b.x = R - BR; if (b.vx > 0) b.vx = -b.vx * 0.5; }

  if (b.y > DIV_TOP) {
    if (b.lane < 0) b.lane = Math.max(0, Math.min(NSLOT - 1, Math.floor((b.x - L) / SLOT_W)));
    const lo = L + b.lane * SLOT_W + (b.lane > 0 ? BR + 3 : BR);
    const hi = L + (b.lane + 1) * SLOT_W - (b.lane < NSLOT - 1 ? BR + 3 : BR);
    if (b.x < lo) { b.x = lo; if (b.vx < 0) b.vx = -b.vx * 0.4; }
    if (b.x > hi) { b.x = hi; if (b.vx > 0) b.vx = -b.vx * 0.4; }
    if (!b.landed && b.y > DIV_TOP + 22) land(b);
  } else if (!b.landed) b.lane = -1;

  if (!b.landed && b.y > FLOOR - BR) {
    b.y = FLOOR - BR;
    if (b.vy > 0) b.vy = -b.vy * 0.3;
    b.vx *= 0.85;
  }

  // A chip that stops making progress down the board (balanced on a peg, or wedged
  // between a peg and a wall) gets kicked; if it is still stuck, it slips through walls briefly.
  if (b.ghost > 0) b.ghost -= dt;
  if (b.slip > 0) b.slip -= dt;
  // Traffic jams (user, 2026-12-24: balls piled up between tall walls in the Death Match): a chip that hasn't got a row
  // further down the board for a while slips through the walls and the other chips for a moment
  if (!b.landed) {
    if (b.deep === undefined || b.y > b.deep + ROW_H) { b.deep = b.y; b.deepAt = b.age; }
    else if (b.age - b.deepAt > JAM_SECONDS) { b.slip = b.ghost = 0.5; b.deepAt = b.age; b.vy = Math.max(b.vy, 120); }
  }
  if (!b.landed) {
    b.still += dt;
    if (b.still >= 0.7) {
      if (b.y - b.chkY < 10 && b.age > 1) {
        b.stalls = (b.stalls || 0) + 1;
        b.vx = (Math.random() < 0.5 ? -1 : 1) * (160 + 60 * b.stalls); b.vy = -120;
        if (b.stalls >= 2) b.ghost = 0.35;
      }
      b.still = 0; b.chkY = b.y;
    }
  }
}

function chipCollisions() {
  for (let i = 0; i < chips.length; i++) for (let j = i + 1; j < chips.length; j++) {
    const a = chips[i], b = chips[j];
    if (a.slip > 0 || b.slip > 0) continue;   // slipping out of a jam
    if (a.faceX0 != null || b.faceX0 != null) continue;   // chips rolling off the board don't push the others
    const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, min = BR * 2;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2) || 0.01, nx = d2 ? dx / d : 1, ny = d2 ? dy / d : 0, push = (min - d) / 2;
    a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
    const vr = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vr < 0) { const j2 = -(1.6) * vr / 2; a.vx -= j2 * nx; a.vy -= j2 * ny; b.vx += j2 * nx; b.vy += j2 * ny; }
  }
}

function addScore(pts) {
  roundScore += pts; total += pts;
  if (!goalHit && roundScore >= goal) {
    goalHit = true;
    banner = { text: 'GOAL REACHED!', sub: chipsLeft > 0 ? 'Drop the rest of your chips for more' : 'Chips on the board still score', t: 0, color: C.gold };
    sfx.goal();
  }
}

function land(b) {
  if (b.grinch) { badLand(b, slots[b.lane]); return; }
  landPay(b);
  if (b.landed && b.gift === 'warp' && b.power) giftWarp(b);
}
function landPay(b) {
  const s = slots[b.lane], cx = L + (b.lane + 0.5) * SLOT_W;
  // Warp pocket: send the chip back to the top and raise the score multiplier
  if (s.warp && s.warpUsed < WARPS_PER_LEVEL * s.warp) {
    s.warpUsed++; roundMult += s.warp; lightPocket(s);
    // where it comes back in (user, 2026-12-17): a warp left of the middle pocket drops on the right side, right of the
    // middle pocket, and the other way round; the middle pocket drops anywhere
    const mid = (NSLOT - 1) / 2, midL = L + mid * SLOT_W, midR = midL + SLOT_W;
    const [x0, x1] = b.lane < mid ? [midR, R - BR] : b.lane > mid ? [L + BR, midL] : [L + BR, R - BR];
    b.x = x0 + Math.random() * (x1 - x0); b.y = DROP_Y; b.vx = (Math.random() - 0.5) * 60; b.vy = 0;
    b.lane = -1; b.trail = []; b.still = 0; b.chkY = b.y; b.deep = undefined;
    burst(b.x, b.y, C.violet, 20, 300);
    popups.push({ x: cx, y: DIV_TOP - 30, text: `WARP${s.warp > 1 ? ' +' + s.warp : '!'}  ROUND ${times(roundMult)}`, color: C.violet, size: 38, t: 0 });
    sfx.warp();
    return;
  }
  b.landed = true;
  const factor = chipFactor(b);
  if (s.steal) {   // Point Stealer: takes a share of the round's goal (see stealAmt); never below $0
    const take = Math.min(roundScore, stealAmt(s));
    roundScore -= take; total = Math.max(0, total - take);
    sfx.bust(); lightPocket(s);
    return;
  }
  const loot = s.robbed ? robberHit(b, s, cx, Math.round(pays(s) * factor * roundMult * (b.star ? 2 : 1))) : 1;
  if (!loot) return;   // the Pickpocket still has it
  const pts = Math.round(pays(s) * factor * roundMult * (b.star ? 2 : 1) * loot);   // Star Peg (Christmas): the pocket pays double
  if (s.stolen && b.gift) {   // Santa's ball throws him out of the pocket
    s.stolen = false; burst(cx, FLOOR - 50, C.gold, 40, 520); popups.push({ x: Math.max(L + 110, Math.min(R - 110, cx)), y: DIV_TOP - 30, text: 'POCKET WON BACK!', color: C.gold, size: 32, t: 0 }); sfx.star();
  }
  if (b.coal || s.stolen) { landCoal(b, s, cx, pts); return; }   // the Grinch takes it instead
  if (pts === 0) {
    sfx.bust();
  } else {
    addScore(pts);
    bestDrop = Math.max(bestDrop, pts); runBestDrop = Math.max(runBestDrop, pts);
    // (no +$ / STOLEN / BUST / CLONE pop-ups, 2026-12-13: unreadable with many chips falling, user had them removed)
    if (s.base >= 100000 || pts >= 200000) {
      sfx.big();   // (no screen shake, 2026-12-10; no MEGA WIN / JACKPOT banner, 2026-12-12: user had them removed)
    } else sfx.land(s.base);
  }
  lightPocket(s);
  if (s.multP && (s.multUsed || 0) < MULT_CHIPS * s.multP) {   // the first 10 chips a round, per card (user, 2026-12-14; had no limit)
    s.multUsed = (s.multUsed || 0) + 1;
    roundMult += 2 * s.multP;
    popups.push({ x: cx, y: DIV_TOP - 80, text: `ROUND ${times(roundMult)}`, color: C.gold, size: 36, t: 0 });
    sfx.goal();
  }
}

// ---------- Effects ----------
function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.6 + Math.random() * 0.5, t: 0, color, size: 2 + Math.random() * 4, g: 900 });
  }
}
// Falling confetti is gone (user, 2026-12-10). Kept as a no-op so the places that celebrate still read clearly.
function confetti() {}

// ---------- Sound (generated, no files) ----------
let ac = null, master = null;
function audioOn() {
  if (!ac) {
    ac = new AudioContext();
    master = ac.createGain(); master.connect(ac.destination); applyVolume();
  }
  if (ac.state === 'suspended') ac.resume();
}
// louder steps near the top feel even, so the slider works on the square of the setting
function applyVolume() { if (master) master.gain.value = muted ? 0 : 0.5 * Math.pow(volume / 100, 2); }
function toggleMute() { muted = !muted; localStorage.setItem('pegdrop.muted', muted ? '1' : '0'); applyVolume(); }
function setVolume(v) {
  v = Math.max(0, Math.min(100, Math.round(v / 5) * 5));
  if (v === volume && !(muted && v > 0)) return;
  volume = v; localStorage.setItem('pegdrop.volume', String(v));
  if (muted && v > 0) { muted = false; localStorage.setItem('pegdrop.muted', '0'); }   // moving the slider turns the sound back on
  applyVolume(); sfx.card();   // a click at the new volume
}
function tone(freq, dur, type = 'sine', vol = 0.2, when = 0, slide = 0) {
  if (!ac) return;
  const t = ac.currentTime + when;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.03);
}
// filtered noise, for clicks, clunks and ratchets (the slot machine's lever and reels)
let noiseBuf = null;
function noise(dur, vol = 0.2, when = 0, freq = 2000, q = 1, kind = 'bandpass') {
  if (!ac) return;
  if (!noiseBuf) { noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = ac.currentTime + when, src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = noiseBuf; f.type = kind; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(master); src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
}
// a bell: a struck tone with the off-pitch overtones a real bell has
function bell(freq, vol = 0.12, when = 0, dur = 0.9) { tone(freq, dur, 'sine', vol, when); tone(freq * 2.76, dur * 0.5, 'sine', vol * 0.35, when); tone(freq * 5.4, dur * 0.25, 'sine', vol * 0.15, when); }
// a coin hitting the tray
function coin(when = 0) { const f = 2600 + Math.random() * 1400; tone(f, 0.12, 'sine', 0.05, when); tone(f * 1.5, 0.08, 'sine', 0.03, when + 0.01); noise(0.03, 0.06, when, 6000, 2); }
const PENTA = [0, 3, 5, 7, 10];
const nf = n => 440 * Math.pow(2, n / 12);
let lastBoing = 0;
const sfx = {
  peg(row, vn) { const i = ROWS - row; tone(nf(PENTA[i % 5] + 12 * Math.floor(i / 5) - 9), 0.14, 'triangle', Math.min(0.16, 0.04 + vn / 4000)); },
  drop() { tone(nf(-5), 0.18, 'sine', 0.18, 0, 0.5); },
  gold(m) { const b = Math.log2(m) * 3; [0, 4, 7, 12].forEach((s, i) => tone(nf(s + b), 0.25, 'square', 0.06, i * 0.05)); },
  ring() { tone(nf(19), 0.2, 'sine', 0.12); tone(nf(24), 0.25, 'sine', 0.08, 0.05); },
  boing() { if (time - lastBoing < 0.05) return; lastBoing = time; tone(nf(-7), 0.22, 'sine', 0.16, 0, 2.2); },
  clone() { tone(nf(5), 0.22, 'sawtooth', 0.05, 0, 2); tone(nf(17), 0.22, 'sine', 0.12, 0.08); },
  warp() { tone(nf(-12), 0.5, 'sawtooth', 0.06, 0, 4); tone(nf(12), 0.3, 'sine', 0.1, 0.25); },
  land(v) { const n = v >= 10000 ? 7 : v >= 5000 ? 3 : -2; tone(nf(n), 0.35, 'sine', 0.22); tone(nf(n + 7), 0.3, 'triangle', 0.08, 0.06); },
  bust() { tone(nf(-24), 0.45, 'sawtooth', 0.1, 0, 0.7); },
  big() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(nf(s), 0.35, i % 2 ? 'triangle' : 'square', 0.08, i * 0.07)); },
  goal() { [7, 12, 16, 19].forEach((s, i) => tone(nf(s), 0.3, 'triangle', 0.12, i * 0.09)); },
  level() { tone(nf(0), 0.2, 'triangle', 0.1); tone(nf(7), 0.25, 'triangle', 0.1, 0.1); },
  card() { tone(nf(12), 0.12, 'square', 0.05); },
  place() { tone(nf(-5), 0.15, 'square', 0.08); tone(nf(7), 0.3, 'triangle', 0.12, 0.08); },
  over() { [12, 7, 4, 0].forEach((s, i) => tone(nf(s), 0.4, 'triangle', 0.12, i * 0.12)); },
  // ---- Jackpot Slots (user, 2026-12-12: Vegas slot machine sounds) ----
  lever() {   // the handle ratchets down, clunks at the bottom, springs back
    for (let i = 0; i < 7; i++) noise(0.025, 0.22, i * 0.032, 1800 - i * 120, 6);
    tone(95, 0.22, 'sine', 0.35, 0.24, 0.5); noise(0.08, 0.3, 0.24, 300, 1, 'lowpass');
    for (let i = 0; i < 4; i++) noise(0.02, 0.1, 0.42 + i * 0.03, 2600, 6);
    tone(nf(-17), 0.25, 'sine', 0.06, 0.45, 1.6);
  },
  reelTick() { noise(0.018, 0.09, 0, 3200, 4); },   // the reel strip clicking past
  reelNote(i, hot) {   // the bright little tune machines play while the reels spin; it climbs while the last reel teases
    const pat = [0, 4, 7, 12, 7, 4], b = hot ? 12 + Math.min(12, i >> 2) : 12;
    tone(nf(pat[i % pat.length] + b), 0.08, 'square', 0.035);
  },
  reelStop() { tone(130, 0.14, 'sine', 0.3, 0, 0.55); noise(0.06, 0.25, 0, 900, 2); noise(0.02, 0.12, 0.005, 4000, 3); },
  slotWin() {   // ding ding ding, then a handful of coins
    [0, 4, 7, 12].forEach((s, i) => bell(nf(s + 7), 0.1, i * 0.12));
    for (let i = 0; i < 12; i++) coin(0.5 + i * 0.07 + Math.random() * 0.04);
  },
  slotJackpot() {   // the jackpot bell rings and rings, a fanfare, and a long shower of coins
    for (let i = 0; i < 22; i++) bell(nf(i % 2 ? 19 : 24), 0.08, i * 0.09, 0.3);
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(nf(s), 0.4, i % 2 ? 'triangle' : 'square', 0.07, 0.2 + i * 0.08));
    [12, 16, 19, 24].forEach(s => tone(nf(s), 1.2, 'triangle', 0.06, 0.9));
    for (let i = 0; i < 45; i++) coin(0.6 + i * 0.055 + Math.random() * 0.04);
  },
  slotMiss() { tone(nf(-2), 0.3, 'triangle', 0.12, 0, 0.94); tone(nf(-7), 0.5, 'triangle', 0.12, 0.28, 0.9); },
};

// ---------- Christmas sounds (user, 2026-12-23) ----------
// Sleigh bells and a music box, made by the game like every other sound. The pegs play old carols (all public domain):
// every bounce is the next note, so the chips play Jingle Bells, Deck the Halls and We Wish You a Merry Christmas.
const jingle = (n = 3, vol = 0.07, when = 0, gap = 0.09) => { vol *= 2.6; for (let i = 0; i < n; i++) { noise(0.07, vol, when + i * gap, 8200, 5); noise(0.05, vol * 0.6, when + i * gap + 0.012, 11000, 7); tone(5200 + (i % 2) * 500, 0.06, 'sine', vol * 0.14, when + i * gap); } };
const cn = n => nf(n + 3);   // notes counted from C
const musicBox = (n, vol = 0.12, when = 0, dur = 0.6) => bell(cn(n), vol, when, dur);
const CAROLS = [
  [4, 4, 4, 4, 4, 4, 4, 7, 0, 2, 4, 5, 5, 5, 5, 5, 4, 4, 4, 4, 2, 2, 4, 2, 7, 4, 4, 4, 4, 4, 4, 4, 7, 0, 2, 4, 5, 5, 5, 5, 5, 4, 4, 4, 7, 7, 5, 2, 0],
  [7, 5, 4, 2, 0, 2, 4, 0, 2, 4, 5, 2, 4, 2, 0, -1, 0, 7, 5, 4, 2, 0, 2, 4, 0, 2, 4, 5, 2, 4, 2, 0, -1, 0],
  [-5, 0, 0, 2, 0, -1, -3, -3, -3, 2, 2, 4, 2, 0, -1, -5, -5, 4, 4, 5, 4, 2, 0, -3, -5, -5, -3, 2, -1, 0],
];
// From midnight on Christmas Day (user, 2026-12-24) the board plays O Holy Night (1847, public domain; the notes were checked against two
// scores) and the Death Match plays We Wish You a Merry Christmas, verse and "good tidings". A new song starts from its first note.
const HOLY_1 = [4, 4, 4, 7, 7, 9, 9, 5, 9, 12, 7], HOLY_NIGHT = [...HOLY_1, 7, 4, 2, 0, 4, 5, 7, 5, 2, 0, ...HOLY_1, 7, 6, 4, 11, 7, 9, 11, 12, 11, 4,
  7, 7, 9, 2, 7, 9, 7, 12, 4, 9, 7, 7, 7, 9, 2, 7, 9, 7, 12, 4, 7,
  12, 11, 9, 11, 11, 14, 9, 9, 9, 12, 12, 12, 16, 14, 7, 12, 9, 11, 9, 7, 7, 9, 7, 7, 12, 14, 7, 16, 16, 14, 12, 11, 11, 12, 14, 12];
const WE_WISH = [...CAROLS[2], -5, 0, 0, 0, -1, -1, 0, -1, -3, -5, 2, 4, 2, 0, 7, -5, -5, -5, -3, 2, -1, 0];
const songNow = () => { const d = new Date(); return d.getMonth() !== 11 || d.getDate() < 25 || d.getDate() > 26 ? null : inDeathMatch(level) ? WE_WISH : HOLY_NIGHT; };
let carol = 0, carolNote = 0, lastCarol = -9, song = null;
const XMAS_SFX = {
  peg(row, vn) {
    const now = songNow();
    if (now !== song) { song = now; carol = carolNote = 0; }
    if (time - lastCarol < (song === HOLY_NIGHT ? 0.17 : 0.11)) return;   // many chips at once: keep it a tune, not a rattle (O Holy Night is slower)
    lastCarol = time; const notes = song || CAROLS[carol];
    musicBox(notes[carolNote] + (song === HOLY_NIGHT ? 7 : 12), Math.min(0.13, 0.05 + vn / 5000), 0, 0.5);
    if (++carolNote >= notes.length) { carolNote = 0; carol = (carol + 1) % CAROLS.length; }
  },
  drop() { noise(0.16, 0.12, 0, 1400, 0.8); jingle(2, 0.05, 0, 0.07); },
  gold(m) { const b = Math.log2(m) * 2; [0, 4, 7, 12].forEach((s, i) => musicBox(s + b + 12, 0.09, i * 0.06, 0.5)); },
  ring() { musicBox(19, 0.1, 0, 0.5); musicBox(24, 0.08, 0.06, 0.6); },
  boing() { if (time - lastBoing < 0.05) return; lastBoing = time; tone(cn(-8), 0.2, 'sine', 0.13, 0, 2.2); jingle(1, 0.05, 0.05); },
  clone() { musicBox(12, 0.09, 0, 0.4); musicBox(16, 0.09, 0.07, 0.4); jingle(1, 0.04, 0.07); },
  warp() { [0, 2, 4, 7, 9, 12, 14, 16, 19].forEach((s, i) => musicBox(s + 12, 0.05, i * 0.035, 0.5)); },
  land(v) { const n = v >= 10000 ? 7 : v >= 5000 ? 4 : 0; musicBox(n, 0.15, 0, 0.8); musicBox(n + 12, 0.06, 0.05, 0.6); },
  bust() { noise(0.2, 0.22, 0, 260, 0.7, 'lowpass'); tone(cn(-15), 0.35, 'sine', 0.12, 0, 0.7); },   // a snowball landing
  big() { [4, 4, 4].forEach((s, i) => musicBox(s + 12, 0.1, i * 0.13, 0.5)); [4, 7, 12].forEach(s => musicBox(s + 12, 0.07, 0.42, 1.2)); jingle(6, 0.07, 0, 0.09); },
  goal() { [7, 5, 4, 2, 0].forEach((s, i) => musicBox(s + 12, 0.1, i * 0.1 + (i ? 0.05 : 0), 0.6)); jingle(5, 0.06, 0, 0.11); },
  level() { jingle(8, 0.07, 0, 0.1); musicBox(7, 0.1, 0.1); musicBox(12, 0.1, 0.3); },
  card() { musicBox(19, 0.05, 0, 0.2); },
  place() { noise(0.09, 0.2, 0, 380, 0.8, 'lowpass'); musicBox(12, 0.1, 0.05, 0.5); jingle(1, 0.05, 0.05); },
  over() { [[7, 0], [9, 0.36], [7, 0.48], [4, 0.72]].forEach(([s, t]) => { musicBox(s, 0.13, t, 1.2); musicBox(s - 12, 0.05, t, 1.2); }); },   // the start of Silent Night
  present() { for (let i = 0; i < 4; i++) noise(0.05, 0.13, i * 0.045, 3000 + i * 700, 1.5); [0, 4, 7, 12, 16].forEach((s, i) => musicBox(s + 12, 0.09, 0.2 + i * 0.06, 0.6)); },
  star() { [12, 19, 24].forEach((s, i) => musicBox(s, 0.08, i * 0.05, 0.7)); },
  sleigh() { jingle(22, 0.075, 0, 0.14); [4, 4, 4, 4, 4, 4, 4, 7, 0, 2, 4].forEach((s, i) => musicBox(s + 12, 0.06, [0, .22, .44, .88, 1.1, 1.32, 1.76, 1.98, 2.2, 2.53, 2.64][i], 0.6)); },
};
// The prize wheels tick with sleigh bells; the slot machine keeps its casino sounds with bells and Jingle Bells mixed in
if (XMAS) {
  const { lever, reelStop, slotWin, slotJackpot } = sfx;
  Object.assign(sfx, XMAS_SFX, {
    giftShake() { for (let i = 0; i < 7; i++) noise(0.05, 0.05 + i * 0.012, i * 0.1, 900 + i * 120, 1.2); jingle(6, 0.06, 0.05, 0.1); },
    grinch(n) { for (let i = 0; i < n; i++) { tone(cn(-17 - i * 0.7), 0.11, 'sawtooth', 0.075, i * 0.14, 0.72); noise(0.07, 0.05, i * 0.14, 700, 1.4); } },   // ha ha ha
    trap() { noise(0.05, 0.35, 0, 1400, 3); tone(140, 0.2, 'sine', 0.3, 0, 0.5); [7, 12, 16, 19].forEach((n, i) => bell(nf(n), 0.08, 0.35 + i * 0.09)); },
    ice() { noise(0.06, 0.12, 0, 5200, 3); tone(nf(26), 0.12, 'triangle', 0.06); tone(nf(31), 0.14, 'sine', 0.05, 0.03); },
    coal() { noise(0.12, 0.16, 0, 420, 0.8, 'lowpass'); tone(cn(-22), 0.2, 'sine', 0.14, 0, 0.6); },
    wheelTick() { jingle(1, 0.06); musicBox(24, 0.035, 0, 0.15); },
    lever() { lever(); jingle(4, 0.06, 0.05); },
    reelNote(i, hot) { musicBox(CAROLS[0][i % CAROLS[0].length] + (hot ? 19 : 12), 0.05, 0, 0.3); },
    reelStop() { reelStop(); jingle(2, 0.07); },
    slotWin() { slotWin(); jingle(10, 0.06, 0, 0.1); },
    slotJackpot() { slotJackpot(); jingle(26, 0.06, 0, 0.11); },
  });
}

// ---------- Upgrade flow ----------
function offerable(u) {
  if (RESTING.has(u.id)) return false;
  if (u.id === 'slotBoost') return slots.some(s => !s.boost);   // once per pocket (user, 2026-12-14)
  return true;
}
const cardWeight = u => RARITY[u.r].weight * (u.w || 1) * (u.r >= 3 ? [1, 1.6, 2.2][perk('lucky')] : 1);   // Lucky Cards (gem shop)
function weightedPick(pool, n) {
  pool = pool.slice(); const out = [];
  while (out.length < n && pool.length) {
    const sum = pool.reduce((a, u) => a + cardWeight(u), 0);
    let x = Math.random() * sum, i = 0;
    while ((x -= cardWeight(pool[i])) > 0) i++;
    out.push(pool.splice(Math.min(i, pool.length - 1), 1)[0]);
  }
  return out;
}
function pickOffers() { return weightedPick(UPGRADES.filter(offerable), 3); }
function reroll() {
  if (XMAS) { openAnother(); return; }
  if (rerolls <= 0) return;
  rerolls--;
  const old = offers.map(u => u.id);
  offers = weightedPick(UPGRADES.filter(u => offerable(u) && !old.includes(u.id)), 3);
  sfx.card();
}
function chooseOffer(i) { if (XMAS) pickPresent(i); else takeUpgrade(offers[i]); }
function takeUpgrade(u) {
  if (!u) return;
  sfx.card();
  if (u.id === 'jackpotDrop') { openJackpot(); return; }
  if (u.place) {
    placing = { ...u, left: u.count || 1 };
    if (!placeTargets().length) { placing = null; applyUpgrade(u, null); return; }   // nowhere left to put it
    state = 'place'; return;
  }
  applyUpgrade(u, null);
}
function putWall(hole, kind) {
  if (hole.stick) sticks = sticks.filter(s => s !== hole.stick);   // replacing a wall
  sticks.push(makeStick(hole, kind));
}
const wallKind = id => id === 'cloneWall' || id === 'cloneStorm' || id === 'startClone' ? 'clone' : id === 'bouncyWalls' ? 'bouncy' : 'guide';
function slotEffect(id, s) {
  const u = upgradeById[id];
  if (u && u.bonus) s.bonus += pocketAmt(u);
  else if (id === 'jackpotPocket') s.jack = (s.jack || 0) + 1;
  else if (id === 'slotBoost') s.boost++;
  else if (id === 'doubleSlot') s.dbl++;
  else if (id === 'warpPocket' || id === 'warpPockets3') s.warp++;
  else if (id === 'multPocket') s.multP++;
  s.v = slotValue(s);
}
let bonanzaWon = 0, bonanzaName = '';
// Bonanza (user, 2026-12-14; was a table that started at 4 to 20 times the level 1 goal): every pocket gets 2% to 8%
// of upgradeBase() for the round you're about to play (the goal up to level 4, slower than the goal after that), never
// less than $25,000 to $100,000, drawn in 9 even steps. Mega Bonanza pays double. The Death Match uses the same
// table, not your last score, so a big round no longer makes the next Bonanza bigger.
const BONANZA_SHARE = XMAS ? [0.025, 0.125] : [0.02, 0.08];
// Never less than $25,000 to $100,000 (user, 2026-12-14: 2% to 8% of a $25,000 goal was next to nothing)
const BONANZA_MIN = XMAS ? [25000, 125000] : [25000, 100000];
function bonanzaRange(r) {
  const g = upgradeBase(r);
  return [Math.max(g * BONANZA_SHARE[0], BONANZA_MIN[0]), Math.max(g * BONANZA_SHARE[1], BONANZA_MIN[1])];
}
// Pocket + cards (user, 2026-12-14; they doubled every round): the printed amount, or their share of the goal table
// for the round you're about to play once that's bigger. All Cards shows the printed amount.
const pocketAmt = u => state === 'cards' ? u.bonus : Math.max(u.bonus, tidy3(upgradeBase(level) * u.share));
const cardName = u => u.bonus && u.id !== 'pocketPresent' ? `Pocket +${money(pocketAmt(u))}` : u.name;
// a short amount for small labels: $3K, $1.5M, $2.6B, $1.6T...
function shortMoney(n) {
  const units = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'Ud', 'Dd', 'Td', 'Qad', 'Qid', 'Sxd', 'Spd', 'Ocd', 'Nod', 'Vg'];
  let k = 0; while (n >= 1000 && k < units.length - 1) { n /= 1000; k++; }
  return '$' + (+n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2)) + units[k];
}
// The card text: during a game it names this round's amounts; on the All Cards screen it explains the climb
function cardDesc(u) {
  if (u.bonus && state !== 'cards' && state !== 'news') return `Pick any pocket, even a $0 one. It pays ${money(pocketAmt(u))} more.`;
  if (u.id === 'bonanza' && !u.amt && state !== 'cards') {
    const [lo, hi] = bonanzaRange(level);
    return `Every pocket pays ${money(lo)} to ${money(hi)} more.`;
  }
  return XMAS && XMAS_WALL_DESC[u.id] || u.desc;
}
// At Christmas the walls are candy canes, so their cards say so
const XMAS_WALL_DESC = {
  guideWall: 'Add a green candy cane between two pegs, or take any wall off the board.',
  wallPack: 'Up to three green candy canes. Add them, swap a wall, or take one off.',
  bouncyWalls: 'Place or swap three purple candy canes: ricochet traps that pay 5x bounce points.',
  cloneWall: 'A pink candy cane that clones each chip that hits it.',
  cloneStorm: 'Place or swap three pink candy cane clone walls.',
};
function bonanzaAmt(r) {   // rounded to a tidy figure: the nearest 1% of the top of the range
  const [lo, hi] = bonanzaRange(r), step = hi / 100;
  return Math.round((lo + (hi - lo) * ((Math.random() * 9) | 0) / 8) / step) * step;
}
// Wall Pack can stop after one or two walls (user, 2026-12-23: players don't always want all three)
const canStop = () => state === 'place' && !!placing && !placing.start && XMAS && placing.id === 'wallPack' && placing.left < placing.count;
function stopPlacing() { if (canStop()) { placing.left = 1; applyUpgrade(placing, null); } }
function applyUpgrade(u, target) {
  if (!u.start) lastPick = cardName(u);
  if (u.id !== 'stealer' && !u.start && (!placing || placing.left === (placing.count || 1))) taken[u.id] = (taken[u.id] || 0) + 1;
  let stolen = null;
  if (target) switch (u.place) {
    case 'hole':
      if (takesOff(u.id, target)) { sticks = sticks.filter(s => s !== target.stick); target.stick = null; }   // Wall on a wall: remove it
      else putWall(target, wallKind(u.id));
      break;
    case 'peg': {
      const type = PEG_TYPE_FOR[u.id];
      target.santa = null;
      if (type) target.base = target.type = type;
      else { target.removed = true; target.base = target.type = 'removed'; }
      break;
    }
    case 'slot': slotEffect(u.id, target); target.flash = 1; break;
  }
  switch (u.id) {
    case 'extraChip': chipsPerLevel += 1; break;
    case 'extraChips2': chipsPerLevel += 2; break;
    case 'extraChips3': chipsPerLevel += 3; break;
    case 'goldenChip': specials.push('golden'); break;
    case 'chargingChip': specials.push('charging'); if (u.twice) specials.push('charging'); break;
    case 'santaSleigh': sleighs++; break;
    case 'chips5': chipsPerLevel += 5; break;
    case 'goldenStack': specials.push('golden', 'golden'); break;
    case 'bigBoard': for (const sl of slots) { sl.big = (sl.big || 0) + 1; sl.v = slotValue(sl); sl.flash = 1; } break;   // x10 on everything a pocket pays, for good, including later bonuses
    case 'secondLife': secondLives++; break;
    case 'gemRefill': addGems(250); break;   // adds 250 on top, never takes any away (user, 2026-12-12)
    case 'multSurge': multBonus *= 5; break;
    case 'stealer': {   // a random paying pocket (not a warp or multiplier pocket) steals for one round
      const pool = slots.filter(sl => sl.v > 0 && !sl.warp && !sl.multP);
      stolen = pool.length ? pool[(Math.random() * pool.length) | 0] : null;
      if (stolen) { stolen.steal = Math.max(stolen.steal || 0, wheel && wheel.perk ? wheel.lvl + 1 : 1); stolen.flash = 1; }   // the wheel level it came from (sets its share of the goal)
      break;
    }
    case 'megaBonanza': {   // drawn when the wheel stops: see spinResult()
      for (const sl of slots) { sl.bonus += u.amt; sl.v = slotValue(sl); sl.flash = 1; }
      bonanzaWon = u.amt; bonanzaName = XMAS ? "SANTA'S SACK!" : 'MEGA BONANZA!';
      break;
    }
    case 'bonanza': {   // on every pocket, sized to the round (see bonanzaRange); a wheel Bonanza was already drawn
      const amt = u.amt || bonanzaAmt(level);
      for (const sl of slots) { sl.bonus += amt; sl.v = slotValue(sl); sl.flash = 1; }
      bonanzaWon = amt; bonanzaName = XMAS ? 'STOCKING STUFFER!' : 'BONANZA!';
      break;
    }
  }
  if (target) { burst(target.x ?? (L + (slots.indexOf(target) + 0.5) * SLOT_W), target.y ?? FLOOR, C.gold, 30, 400); sfx.place(); }
  if (placing && --placing.left > 0 && placeTargets().length) return;   // more to place
  placing = null;
  if (u.start) { if (!nextKit()) { state = 'play'; banner.t = 0; } return; }   // the starting kit: next piece, or round 1 begins
  headNote = '';
  if (nextRound()) { bonanzaWon = 0; return; }   // back to the Death Match prize wheel: the Bonanza is on the pockets already
  if (bonanzaWon) {
    banner = { text: bonanzaName, sub: `+${money(bonanzaWon)} on every pocket${headNote}`, t: 0, color: C.gold };
    confetti(); sfx.big(); bonanzaWon = 0;
  }
  if (stolen) {
    banner = { text: 'POINT STEALER!', sub: `Each chip in the red pocket takes ${money(stealAmt(stolen))} this round (${STEAL_SHARE[Math.min(3, stolen.steal) - 1] * 100}% of the goal${perk('shield') ? ', halved by your shield' : ''})`, t: 0, color: STEAL_RED };
    sfx.bust();
  } else if (banner) { if (dmSays) banner = { ...dmSays }; banner.pick = cardName(u); banner.won = !!u.fromWheel; banner.t = 0; }
}
function removable(p) { return p.base === 'normal' && !p.removed && !sticks.some(s => s.hole.a === p || s.hole.b === p); }
function placeTargets() {
  if (!placing) return [];
  if (wallsOff(placing.id)) return holes.filter(h => h.stick || linkOk(h));   // a gap to fill or a wall to remove
  if (placing.place === 'hole') return holes.filter(linkOk);
  if (placing.place === 'peg') {
    if (placing.id === 'removePeg' || placing.id === 'removePegs') return playPegs.filter(removable);
    // any peg, including one already upgraded (it gets swapped), except one of the same kind
    return playPegs.filter(p => !p.removed && p.base !== PEG_TYPE_FOR[placing.id]);
  }
  return slots.filter(s => !(placing.id === 'slotBoost' && s.boost))   // Pocket Boost once per pocket; Double Pocket stacks (user, 2026-12-17)
    .map(s => Object.assign(s, { x: L + (slots.indexOf(s) + 0.5) * SLOT_W, y: (DIV_TOP + FLOOR) / 2 }));
}
function segDist(px, py, h) {
  const dx = h.x2 - h.x1, dy = h.y2 - h.y1;
  let t = ((px - h.x1) * dx + (py - h.y1) * dy) / (dx * dx + dy * dy);
  t = t < 0.15 ? 0.15 : t > 0.85 ? 0.85 : t;   // the middle of the link, not the pegs at its ends
  return Math.hypot(px - (h.x1 + dx * t), py - (h.y1 + dy * t));
}
function findTarget() {
  if (placing && placing.place === 'hole') {
    let bestH = null, bd = 20;
    for (const h of placeTargets()) { const d = segDist(mx, my, h); if (d < bd) { bd = d; bestH = h; } }
    return bestH;
  }
  if (placing && placing.place === 'slot') {   // anywhere in a pocket's column, its money label included
    if (my < DIV_TOP - 20 || my > FLOOR3D + 10) return null;
    const i = Math.floor((mx - L) / SLOT_W);
    const s = i >= 0 && i < NSLOT ? slots[i] : null;   // the pocket under the mouse, if it can still take this upgrade
    return s && placeTargets().includes(s) ? s : null;
  }
  let bestT = null, bd = 30;
  for (const t of placeTargets()) { const d = Math.hypot(t.x - mx, t.y - my); if (d < bd) { bd = d; bestT = t; } }
  return bestT;
}

// ---------- Input ----------
function toLogical(e) { return { x: (e.clientX * dpr - offX) / scale, y: (e.clientY * dpr - offY) / scale }; }
// Pointer events: the mouse, and taps on a phone or tablet when the game runs as a website
cv.addEventListener('wheel', e => {
  if (state !== 'news' || newsPage) return;
  e.preventDefault(); newsScrollBy(e.deltaY * (e.deltaMode === 1 ? 30 : 1));
}, { passive: false });
cv.addEventListener('pointerup', () => { newsDrag = null; volDrag = false; });
cv.addEventListener('pointermove', e => {
  // A second mouse button pressed while the first is still down comes as a move, not as a pointerdown
  if (e.pointerType === 'mouse' && (e.button === 0 || e.button === 2) && (e.buttons & (e.button ? 2 : 1))) { press(e); return; }
  const p = toLogical(e); mx = p.x; my = p.y; aimX = clampAim(p.x);
  if (volDrag && state === 'settings') setVolume((p.x - SET_TX) / SET_TW * 100);
  if (newsDrag && state === 'news') {   // the thumb moves with the pointer; dragging the list itself (a finger) moves it the other way
    const sb = newsBar(), d = p.y - newsDrag.y0;
    newsScroll = Math.max(0, Math.min(newsMax(), newsDrag.s0 + (newsDrag.list ? -d : d / Math.max(1, sb.h - sb.th) * newsMax())));
  }
});
// On a phone, the first tap goes full screen and locks it sideways (Android allows this; iPhones
// don't, and the turn-sideways screen covers them).
function phoneFullscreen() {
  if (!LITE || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    .then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'))
    .catch(() => {});
}
cv.addEventListener('pointerdown', press);
function press(e) {
  phoneFullscreen();
  if (portrait()) return;
  audioOn();
  const p = toLogical(e); mx = p.x; my = p.y;
  if (e.button === 2) {   // the right button drops balls too, but presses nothing else (user, 2026-12-25)
    if (state === 'play' && p.x >= CAB.l && p.x <= CAB.r && p.y >= CAB.t && p.y <= CAB.b && !btnAt(p.x, p.y)) { aimX = clampAim(p.x); drop(); }
    return;
  }
  if (e.button !== 0) return;
  if (state === 'news' && !newsPage && newsMax() > 0) {   // the scroll bar: drag the thumb, or click the track to jump
    const sb = newsBar();
    if (p.x >= sb.x - 14 && p.x <= sb.x + sb.w + 14 && p.y >= sb.y && p.y <= sb.y + sb.h) {
      if (p.y < sb.ty || p.y > sb.ty + sb.th) newsScroll = Math.max(0, Math.min(newsMax(), (p.y - sb.y - sb.th / 2) / (sb.h - sb.th) * newsMax()));
      newsDrag = { y0: p.y, s0: newsScroll }; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); return;
    }
    const bx = CX - NEWS_BOX.bw / 2;
    if (LITE && p.x > bx && p.x < bx + NEWS_BOX.bw && p.y > NEWS_BOX.by + NEWS_BOX.top && p.y < NEWS_BOX.by + NEWS_BOX.bottom) { newsDrag = { y0: p.y, s0: newsScroll, list: true }; return; }
  }
  aimX = clampAim(p.x);
  refreshHover();   // a tap has no hover before it: work out what is under the finger now
  const bt = btnAt(p.x, p.y);
  if (bt) { pressBtn(bt); return; }
  if (state === 'title' || state === 'hello' || state === 'shop' || state === 'cards' || state === 'settings' || state === 'name' || state === 'news') return;   // only the buttons do something there
  if (state === 'board') { closeBoard(); return; }
  if (state === 'tut') { tutNext(); return; }
  // with a continue on offer, a stray click doesn't throw the run away: Space starts a new one
  // (on a phone there is no Space key: a tap away from the continue button starts a new run after 2 s)
  if (state === 'over' && canContinue() && !overContinueHover() && !(LITE && time - overAt > 2)) return;
  // a click outside the board's frame never drops a chip (user, 2026-12-12), on the main board or the Jackpot board
  if (state === 'play' && !(p.x >= CAB.l && p.x <= CAB.r && p.y >= CAB.t && p.y <= CAB.b)) return;
  if (state === 'jackpot' && jp && jp.phase === 'aim' && !(p.x >= SLOT_BOX.l && p.x <= SLOT_BOX.r && p.y >= SLOT_BOX.t && p.y <= SLOT_BOX.b)) return;
  primaryAction();
}
function clampAim(x) { return Math.max(L + BR, Math.min(R - BR, x)); }
function pressBtn(id) {
  sfx.card();
  if (id === 'play') startGame();
  else if (id === 'tut') openTut();
  else if (id === 'shop' || id === 'gems') openShop();
  else if (id === 'board') openBoard();
  else if (id === 'back') closeScreen();
  else if (id === 'boardClose') closeBoard();
  else if (id === 'newsClose') closeNews();
  else if (id === 'news') openNews();
  else if (id === 'newsNext') newsPage = 1;
  else if (id === 'newsBack') newsPage = 0;   // the leaderboard's X and CLOSE go back to where you were, mid-game included
  else if (id === 'giftTake') takePresent();
  else if (id === 'giftSwap') openAnother();
  else if (id === 'spin') { if (XMAS && !giftSpin()) return; if (time - upgradeAt >= CARD_LOCK && gems >= PERK_COST[0]) openPerkWheel(); }
  else if (id.startsWith('plvl')) { if (wheel && wheel.perk && !wheel.spinning && wheel.result < 0) { const i = +id.slice(4); if (gems >= PERK_COST[i] && perkOpen(i)) { wheel.lvl = i; wheel.list = perkList(i); } } }
  else if (id === 'wheelBack') { if (wheel && wheel.dm) { dmWheelNext = false; openWheel(); } else { state = 'upgrade'; wheel = null; } }
  else if (id === 'dmPerk') { if (wheel && !wheel.perk && !wheel.spinning && wheel.result < 0 && gems >= PERK_COST[0]) openPerkWheel(); }
  else if (id === 'tutBack') tutPage = Math.max(0, tutPage - 1);
  else if (id === 'tutNext') tutNext();
  else if (id === 'tutSkip') tutDone();
  else if (id === 'nameGo') confirmName();
  else if (id === 'nameBack') state = 'title';
  else if (id === 'cards') openCards();
  else if (id === 'settings') openSettings();
  else if (id === 'startOpen') openStart();
  else if (id === 'startTake') takeStart();
  else if (id === 'helloGo') closeHello();
  else if (id === 'placeDone') stopPlacing();
  else if (id === 'setClose') closeSettings();
  else if (id === 'volDown') setVolume(volume - 10);
  else if (id === 'volUp') setVolume(volume + 10);
  else if (id === 'volMute') toggleMute();
  else if (id === 'volTrack') { volDrag = true; setVolume((mx - SET_TX) / SET_TW * 100); }
  else if (id === 'catPrev') catPage = Math.max(0, catPage - 1);
  else if (id === 'catNext') catPage = Math.min(catPages() - 1, catPage + 1);
  else if (id.startsWith('buy')) buyPerk(+id.slice(3));
}
function primaryAction() {
  if (state === 'news') newsAdvance();
  else if (state === 'hello') { if (time > 0.5) closeHello(); }
  else if (state === 'title') startGame();
  else if (state === 'gift') { if (startGift.at < 0) openStart(); else takeStart(); }
  else if (state === 'tut') tutNext();
  else if (state === 'name') confirmName();
  else if (state === 'shop' || state === 'cards') closeScreen();
  else if (state === 'settings') closeSettings();
  else if (state === 'board') closeBoard();
  else if (state === 'wheel') wheelAction();
  else if (state === 'jackpot') jackpotAction();
  else if (state === 'over') { if (overContinueHover()) continueRun(); else if (time - overAt > 1.0) newRun(); }
  else if (state === 'upgrade') { if (time - upgradeAt < CARD_LOCK) return; if (XMAS) { if (pres.open >= 0) { if (hoverCard === 1) takePresent(); } else if (hoverCard >= 0) pickPresent(hoverCard); return; } if (hoverCard >= 0) chooseOffer(hoverCard); else if (hoverReroll) reroll(); }
  else if (state === 'place') { const t = findTarget(); if (t) applyUpgrade(placing, t); }
  else drop();
}
function host(msg) {
  if (window.chrome && chrome.webview) chrome.webview.postMessage(msg);
  else if (msg === 'fullscreen') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
}
let spaceInPlay = false;
addEventListener('keydown', e => {
  if (state === 'hello' && !['Space', 'Enter', 'F11'].includes(e.code)) { if (e.code === 'Escape') closeHello(); return; }
  keys[e.code] = true;
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    // Holding Space keeps dropping, but only if the press started during play: the press that
    // starts a new run or round must not go on to drop a chip once the key repeats
    if (!e.repeat) spaceInPlay = state === 'play';
    if ((!e.repeat || (spaceInPlay && state === 'play')) && state !== 'upgrade' && state !== 'place') { audioOn(); primaryAction(); }
    else if (!e.repeat && giftShown()) { audioOn(); takePresent(); }
  } else if (state === 'upgrade' && /^Digit[123]$/.test(e.code)) { audioOn(); chooseOffer(+e.code.slice(5) - 1); }
  else if (state === 'place' && e.code === 'KeyD') { if (canStop()) { audioOn(); pressBtn('placeDone'); } }
  else if (state === 'upgrade' && e.code === 'KeyR') { audioOn(); reroll(); }
  else if (state === 'over' && e.code === 'KeyC') { audioOn(); continueRun(); }
  else if ((state === 'title' || state === 'over') && e.code === 'KeyG') { audioOn(); openShop(); }
  else if (state === 'settings' && (e.code === 'KeyB' || e.code === 'Escape' || e.code === 'Backspace')) closeSettings();
  else if (state === 'settings' && e.code === 'KeyN') { audioOn(); pressBtn('news'); }
  else if (state === 'settings' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { audioOn(); setVolume(volume + (e.code === 'ArrowRight' ? 10 : -10)); }
  else if (e.code === 'KeyO' && state !== 'name') { audioOn(); openSettings(); }
  else if (e.code === 'KeyC' && state !== 'name') { audioOn(); openCards(); }   // any time (user, 2026-12-17); on game over C is Continue (above)
  else if (state === 'cards' && e.code === 'Escape') closeScreen();
  else if (e.code === 'KeyL') { audioOn(); state === 'board' ? closeBoard() : openBoard(); }
  else if (state === 'settings' && e.code === 'KeyH') { audioOn(); openTut(); }
  else if (state === 'tut' && (e.code === 'Escape' || e.code === 'KeyB')) tutDone();
  else if (state === 'shop' && /^Digit[1-6]$/.test(e.code)) { audioOn(); buyPerk(+e.code.slice(5) - 1); }
  else if ((state === 'shop' || state === 'cards') && (e.code === 'KeyB' || e.code === 'Backspace')) closeScreen();
  else if (state === 'board' && (e.code === 'KeyB' || e.code === 'Backspace')) closeBoard();
  else if (state === 'cards' && e.code === 'ArrowLeft') catPage = Math.max(0, catPage - 1);
  else if (state === 'cards' && e.code === 'ArrowRight') catPage = Math.min(catPages() - 1, catPage + 1);
  else if (state === 'tut' && e.code === 'ArrowLeft') tutPage = Math.max(0, tutPage - 1);
  else if (state === 'tut' && e.code === 'ArrowRight') tutNext();
  else if (state === 'upgrade' && e.code === 'KeyW') { audioOn(); pressBtn('spin'); }
  else if (state === 'wheel' && wheel && wheel.perk && !wheel.spinning && wheel.result < 0 && e.code === 'KeyB') pressBtn('wheelBack');
  else if (state === 'wheel' && wheel && !wheel.perk && e.code === 'KeyW') { audioOn(); pressBtn('dmPerk'); }
  else if (state === 'wheel' && wheel && wheel.perk && /^Digit[123]$/.test(e.code)) pressBtn('plvl' + (+e.code.slice(5) - 1));
  else if (e.code === 'F11') { e.preventDefault(); host('fullscreen'); }
  else if (state === 'news' && (e.code === 'Escape' || e.code === 'KeyB')) closeNews();
  else if (state === 'news' && newsPage && e.code === 'ArrowLeft') newsPage = 0;
  else if (state === 'news' && !newsPage && e.code === 'ArrowRight') newsAdvance();
  else if (state === 'news' && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) newsScrollBy(e.code === 'ArrowDown' ? 60 : -60);
  else if (state === 'news' && (e.code === 'PageDown' || e.code === 'PageUp')) newsScrollBy(e.code === 'PageDown' ? 400 : -400);
  else if (e.code === 'Escape') host('exitfull');
  else if (e.code === 'KeyS') {   // S for sound (user, 2026-12-13; was M)
    toggleMute();
  } else if (e.code === 'KeyF') { freePlay = !freePlay; if (freePlay) usedFree = true; }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('contextmenu', e => e.preventDefault());

// ---------- Update ----------
let acc = 0, prev = performance.now();
const STEP = 1 / 240;
function update(dt) {
  // left open past midnight: the title screen starts or ends Christmas by itself
  if (state === 'title' && !XMAS_FORCED && xmasDay() !== XMAS) { location.reload(); return; }
  if (state === 'board' || state === 'settings' || state === 'cards' || state === 'news') return;   // the leaderboard, Settings, What's New and All Cards pause everything, the game clock included, so nothing moves on underneath
  if (state === 'tut') { time += dt; return; }   // only its own pictures move
  if (state === 'shop' && RUN_STATES.includes(shopFrom)) {   // the shop pauses the game too; only its own glow keeps moving
    time += dt; gemFlash = Math.max(0, gemFlash - dt * 1.5); return;
  }
  time += dt;
  if (grin) grin.t += dt;
  if (keys.ArrowLeft || keys.KeyA) aimX = clampAim(aimX - 650 * dt);
  if (keys.ArrowRight || keys.KeyD) aimX = clampAim(aimX + 650 * dt);

  acc += dt;
  while (acc >= STEP) {
    for (let i = 0; i < chips.length; i++) stepChip(chips[i], STEP);
    chipCollisions();
    acc -= STEP;
  }
  for (const c of chips) {
    c.trail.push({ x: c.x, y: c.y });
    if (c.trail.length > 12) c.trail.shift();
    c.rot = (c.rot || 0) + (c.spin + c.vx / 400) * dt * 6;
    if (c.landed) { c.landT = (c.landT || 0) + dt; if (c.landT > 3) c.fade -= dt / 0.5; }   // failsafe: never sits there for good
  }
  chips = chips.filter(c => c.fade > 0);

  stepSleigh(dt); stepFly(dt); stepTrick(dt); xmasGlow = Math.max(0, xmasGlow - dt * 0.8);
  // The round ends when the whole stack has been dropped and the board is clear
  if (state === 'play' && chipsDropped > 0 && liveChips().length === 0 && chipsLeft === 0 && !freePlay && !(sleigh && sleigh.drops.length)) endLevel();

  for (const p of pegs) p.flash = Math.max(0, p.flash - dt * 3);
  for (const s of sticks) s.flash = Math.max(0, s.flash - dt * 3);
  for (const s of slots) { s.flash = Math.max(0, s.flash - dt * 1.5); s.litFlash = Math.max(0, (s.litFlash || 0) - dt * 2); }
  for (const t of teeth) t.litFlash = Math.max(0, t.litFlash - dt * 2);
  gemFlash = Math.max(0, gemFlash - dt * 1.5);
  for (const p of popups) p.t += dt;
  popups = popups.filter(p => p.t < 1.4);
  for (const r of ripples) r.t += dt;
  ripples = ripples.filter(r => r.t < 0.5);
  for (const p of parts) { p.t += dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.99; }
  parts = parts.filter(p => p.t < p.life);
  if (banner) { banner.t += dt * (banner.pick ? 0.6 : 1); if (banner.t > 2) banner = null; }

  if (state === 'jackpot' && jp && jp.phase === 'spin') slotStep();
  if (state === 'wheel' && wheel && wheel.spinning) {
    const k = Math.min(1, (time - wheel.start) / wheel.dur), e = 1 - Math.pow(1 - k, 4);
    wheel.rot = wheel.from + (wheel.to - wheel.from) * e;
    const seg = wedgeAt(wheel.rot);
    if (seg !== wheel.lastSeg) { wheel.lastSeg = seg; (sfx.wheelTick || sfx.card)(); }
    if (k >= 1) { wheel.spinning = false; wheel.doneAt = time; spinResult(); }
  }
  if (XMAS && state === 'upgrade') giftStep();
  if (state === 'gift') startStep();
  refreshHover();
}
function refreshHover() {
  hoverCard = state === 'upgrade' && time - upgradeAt >= CARD_LOCK ? cardAt(mx, my) : -1;
  hoverReroll = state === 'upgrade' && Math.abs(mx - RR_X) < RR_W / 2 && Math.abs(my - RR_Y) < RR_H / 2;
  hoverTarget = state === 'place' ? findTarget() : null;
}

function endLevel() {
  lastScore = roundScore; lastGoal = goal;
  if (goalHit || roundScore >= goal) {   // a goal once reached stays reached, even if the Point Stealer takes some back
    for (const sl of slots) sl.steal = false; clearSantaWarps(); clearTricks();
    gemsEarned = inDeathMatch(level) ? 0 : lvlOf(level); if (gemsEarned) addGems(gemsEarned);   // gems: the level number for every cleared round, kept between runs; none in the Death Match (user, 2026-12-12)
    if (rndOf(level) === 4 && !inDeathMatch(level)) winScoreBack(lvlOf(level));
    level++;
    if (level > bestLevel) { bestLevel = level; localStorage.setItem('pegdrop.bestLevel', String(level)); }
    if (total > best) { best = total; localStorage.setItem('pegdrop.best2', String(best)); }
    // after level 10, and after every Death Match round: the prize wheel instead of the cards
    if (inDeathMatch(level)) { openWheel(); confetti(); sfx.big(); return; }
    openUpgrades();
    sfx.goal();
  } else {
    state = 'over'; overAt = time;
    newBest = false;
    overRank = recordRun();
    if (total > best) { best = total; newBest = true; localStorage.setItem('pegdrop.best2', String(best)); confetti(); }
    if (level > bestLevel) { bestLevel = level; localStorage.setItem('pegdrop.bestLevel', String(level)); }
    shopWiped = false;
    if (!canContinue() && Object.keys(owned).length) resetShop();   // no Second Chance and too few gems: the game is truly over
    sfx.over();
  }
}

// Game Over: spend gems on a full stack of chips (with your special chips) and carry on with the same round
const fullStack = () => Array(chipsPerLevel).fill('normal').concat(specials);
const CONT_W = 780, CONT_H = 74, CONT_Y = 790;
const canContinue = () => gems >= continueCost();
function overContinueHover() { return state === 'over' && canContinue() && Math.abs(mx - CX) < CONT_W / 2 && Math.abs(my - CONT_Y) < CONT_H / 2; }
function continueRun() {
  if (state !== 'over' || !canContinue()) return;
  const cost = continueCost();
  if (inDeathMatch(level) && secondLives > 0) secondLives--;
  else if (cost) { addGems(-cost); if (inDeathMatch(level)) dmPaid++; }
  continues++;
  stack = fullStack(); chipsLeft = stack.length; for (const p of pegs) p.nap = null;   // a chip the Grinch stole is in the full stack again
  chips = []; state = 'play'; lastDrop = time;
  banner = { text: `+${stack.length} CHIPS`, sub: `${money(goal - roundScore)} to go`, t: 0, color: C.teal };
  sfx.level();
}

// ---------- Jackpot Slots (user, 2026-12-12) ----------
// Was the Jackpot Drop board, a big Plinko board of its own. The user swapped it for a slot machine (the board's odds
// moved with every physics change; a slot's are set exactly). Once per run (jpUsed), never in the Death Match (no Perk
// Wheel there). Every result is a head start on the NEXT round's goal, banked into the round score when it starts,
// and most add an upgrade. The result is drawn first, then the reels are made to stop on it.
const SLOT_SYMS = { jackpot: 'JACKPOT', megaBonanza: XMAS ? "SANTA'S SACK" : 'MEGA BONANZA', cloneStorm: 'CLONE STORM', midasTrio: 'MIDAS TRIO', goldenStack: 'GOLDEN STACK' };
const SLOT_UPS = ['megaBonanza', 'cloneStorm', 'midasTrio', 'goldenStack'];
// what each reel shows going round (JACKPOT only once, so it looks rare)
const SLOT_STRIP = ['jackpot', 'megaBonanza', 'cloneStorm', 'midasTrio', 'goldenStack', 'cloneStorm', 'megaBonanza', 'goldenStack', 'midasTrio', 'cloneStorm', 'megaBonanza', 'midasTrio'];
// odds: three JACKPOTs 10%, three of an upgrade 16%, two of a kind 44% (a quarter of those two JACKPOTs), nothing 30%
let SLOT_ODDS = { jackpot: 0.10, triple: 0.16, pair: 0.44 };
const SLOT_SHARE = { jackpot: 1, triple: 0.25, jpair: 0.5, pair: 0.25, miss: 0.1 };   // head start, as a share of the goal
const slotRound = v => v >= 1000 ? Math.round(v / 100) * 100 : Math.round(v);
const SLOT_Y = 420, SLOT_SH = 150, SLOT_RW = 230, SLOT_GAP = 260;   // payline height, symbol height, reel width, reel spacing
const SLOT_BOX = { l: CX - 470, r: CX + 590, t: 150, b: 1010 };   // the machine and its lever: a click here pulls
function slotDraw() {
  const r = Math.random(), pick = a => a[(Math.random() * a.length) | 0], all = Object.keys(SLOT_SYMS);
  if (r < SLOT_ODDS.jackpot) return ['jackpot', 'jackpot', 'jackpot'];
  if (r < SLOT_ODDS.jackpot + SLOT_ODDS.triple) { const s = pick(SLOT_UPS); return [s, s, s]; }
  if (r < SLOT_ODDS.jackpot + SLOT_ODDS.triple + SLOT_ODDS.pair) {
    const s = Math.random() < 0.25 ? 'jackpot' : pick(SLOT_UPS), out = [s, s, s];
    out[(Math.random() * 3) | 0] = pick(all.filter(x => x !== s));
    return out;
  }
  return all.sort(() => Math.random() - 0.5).slice(0, 3);   // three different
}
function slotPrize(syms) {
  const c = {}; for (const s of syms) c[s] = (c[s] || 0) + 1;
  const top = Object.keys(c).sort((a, b) => c[b] - c[a])[0], n = c[top];
  const kind = n === 3 ? (top === 'jackpot' ? 'jackpot' : 'triple') : n === 2 ? (top === 'jackpot' ? 'jpair' : 'pair') : 'miss';
  return { kind, share: SLOT_SHARE[kind], up: kind === 'triple' || kind === 'pair' ? top : null, times: kind === 'triple' ? 2 : 1 };
}
let jp = null, headStart = null, headNote = '';   // headNote: added to a Bonanza banner that covers the head start one
function openJackpot() {
  jpUsed = true;
  // level has already moved on to the round you are about to play
  const base = goalNow(level);
  jp = { phase: 'aim', base, reels: [0, 1, 2].map(i => ({ pos: i * 4, from: 0, to: 0, t0: 0, t1: 1, stopped: true })), syms: null, prize: null,
    doneAt: 0, pullAt: -9, tickAt: 0, sparks: [] };
  state = 'jackpot'; bell(nf(12), 0.1); bell(nf(19), 0.1, 0.15);
}
function jackpotAction() {
  if (!jp) return;
  if (jp.phase === 'aim') {
    jp.syms = slotDraw(); jp.prize = slotPrize(jp.syms); jp.phase = 'spin'; jp.pullAt = time;
    jp.tease = jp.syms[0] === jp.syms[1];   // first two match: the last reel takes its time
    const stops = [1.5, 2.1, jp.tease ? 4 : 2.7], N = SLOT_STRIP.length;
    jp.reels.forEach((r, i) => {
      const spots = SLOT_STRIP.map((s, j) => s === jp.syms[i] ? j : -1).filter(j => j >= 0), k = spots[(Math.random() * spots.length) | 0];
      const turns = 5 + i * 2 + (i === 2 && jp.tease ? 4 : 0);
      Object.assign(r, { from: r.pos, to: Math.floor(r.pos / N) * N + k + N * turns, t0: time + 0.25, t1: time + 0.25 + stops[i], stopped: false });
    });
    sfx.lever(); jp.noteAt = time + 0.25; jp.note = 0;
  } else if (jp.phase === 'done' && time - jp.doneAt > 1) finishJackpot();
}
function slotStep() {   // worked out from the clock, so the reels turn the same at any frame rate
  let all = true;
  for (const r of jp.reels) {
    if (r.stopped) continue;
    const u = Math.max(0, Math.min(1, (time - r.t0) / (r.t1 - r.t0))), old = Math.floor(r.pos);
    r.pos = r.from + (r.to - r.from) * (1 - Math.pow(1 - u, 3));
    if (Math.floor(r.pos) !== old && time - jp.tickAt > 0.045) { jp.tickAt = time; sfx.reelTick(); }
    if (u >= 1) { r.stopped = true; r.pos = r.to; sfx.reelStop(); }
    else all = false;
  }
  const hot = jp.tease && jp.reels[0].stopped && jp.reels[1].stopped;
  if (!all && time >= jp.noteAt) { sfx.reelNote(jp.note++, hot); jp.noteAt = time + (hot ? 0.075 : 0.11); }
  if (all) slotDone();
}
function slotDone() {
  jp.phase = 'done'; jp.doneAt = time;
  const p = jp.prize;
  p.amt = slotRound(jp.base * p.share);
  const big = p.kind === 'jackpot', n = big ? 140 : p.kind === 'miss' ? 0 : 50;
  jp.sparks = Array.from({ length: n }, () => { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = 300 + Math.random() * (big ? 900 : 500);
    return { x: CX + (Math.random() - 0.5) * 600, y: SLOT_Y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1 + Math.random() * 0.8, col: big ? [C.gold, '#ffffff', C.gold][(Math.random() * 3) | 0] : ['#ffffff', C.teal, C.gold][(Math.random() * 3) | 0] }; });
  if (p.kind === 'miss') sfx.slotMiss(); else if (big) sfx.slotJackpot(); else sfx.slotWin();
}
function finishJackpot() {
  const p = jp.prize; jp = null; placing = null;
  headStart = p.amt ? { amt: p.amt, jack: p.kind === 'jackpot' } : null;   // banked by startLevel
  lastPick = 'Jackpot Slots';
  if (!p.up) { nextRound(); return; }
  const u = { ...upgradeById[p.up], fromWheel: true };
  if (p.times > 1 && u.count) u.count *= p.times;   // three of a kind: twice the walls or pegs
  if (u.id === 'megaBonanza') u.amt = 2 * bonanzaAmt(level) * p.times;
  if (u.id === 'goldenStack' && p.times > 1) specials.push('golden', 'golden');
  takeUpgrade(u);   // places or applies it, then starts the round
}
function drawSlotSym(id, x, y) {
  if (id === 'jackpot') {
    rrect(x - 95, y - 62, 190, 124, 18); ctx.fillStyle = C.gold; ctx.fill();
    text('★', x, y - 22, 40, '#06121f', 'center', '900');
    fitText('JACKPOT', x, y + 32, 34, 170, '#06121f', 'center', '900');
    return;
  }
  rrect(x - 95, y - 62, 190, 124, 18); ctx.fillStyle = '#16223a'; ctx.fill();
  ctx.save(); ctx.translate(x, y - 18); ctx.scale(0.55, 0.55); ctx.translate(-x, -(y - 18)); drawIcon(upgradeById[id], x, y - 18); ctx.restore();
  fitText(SLOT_SYMS[id], x, y + 42, 22, 176, '#ffffff', 'center', '900');
}
function drawJackpot() {
  dim(0.96); if (XMAS) xmasBackdrop();
  // the lit sign on top, ringed with chasing bulbs (they race while the reels spin and after a win)
  const sl = CX - 400, st = 8, sw = 800, sh2 = 104, fast = jp.phase !== 'aim' && !(jp.phase === 'done' && jp.prize.kind === 'miss');
  rrect(sl, st, sw, sh2, 26); const sg = ctx.createLinearGradient(0, st, 0, st + sh2); sg.addColorStop(0, '#b3121f'); sg.addColorStop(1, '#5a0710'); ctx.fillStyle = sg; ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = '#e8eef6'; ctx.stroke(); if (XMAS) candyStroke(9, '#1f9d55', 20);
  const bulbs = [], nb = 24;
  for (let i = 0; i <= nb; i++) bulbs.push([sl + 18 + i * (sw - 36) / nb, st + 14], [sl + sw - 18 - i * (sw - 36) / nb, st + sh2 - 14]);
  bulbs.forEach(([bx, by], i) => { const on = (Math.floor(time * (fast ? 14 : 5)) + i) % 3 === 0;
    ctx.beginPath(); ctx.arc(bx, by, 5, 0, Math.PI * 2); ctx.fillStyle = XMAS ? XMAS_LIGHTS[i % 5] : on ? '#fff8d0' : 'rgba(255,200,80,0.35)'; if (XMAS) ctx.globalAlpha = on ? 1 : 0.4; if (on) { ctx.shadowColor = XMAS ? XMAS_LIGHTS[i % 5] : '#ffd76a'; ctx.shadowBlur = 12; } ctx.fill(); ctx.shadowBlur = 0; ctx.globalAlpha = 1; });
  if (XMAS) { drawSantaHat(sl + 62, st + 70, 0.8, -0.2); drawLitTree(240, 720, 430); drawLitTree(1712, 720, 430); }
  text('JACKPOT SLOTS', CX, st + sh2 / 2 + 2, 62, C.gold, 'center', '900', 26);
  const lastSpinning = jp.phase === 'spin' && jp.reels[0].stopped && jp.reels[1].stopped && !jp.reels[2].stopped;
  fitText(jp.phase === 'aim' ? `Next goal: ${money(jp.base)}. Pull the lever! Three JACKPOTs meet the whole goal.` : jp.phase === 'spin' ? (lastSpinning && jp.tease ? 'Come on...' : 'Spinning...') : '',
    CX, XMAS ? 133 : 136, 24, W - 200, '#ffffff', 'center', '600');
  // the cabinet
  const cl = CX - 440, ct = 160, cw = 880, ch = 540;
  rrect(cl, ct, cw, ch, 44); const g = ctx.createLinearGradient(0, ct, 0, ct + ch); g.addColorStop(0, '#9c1020'); g.addColorStop(0.5, '#6a0914'); g.addColorStop(1, '#2a0307'); ctx.fillStyle = g; ctx.fill();
  const chrome = ctx.createLinearGradient(0, ct, 0, ct + ch); chrome.addColorStop(0, '#ffffff'); chrome.addColorStop(0.3, '#9aa6b5'); chrome.addColorStop(0.55, '#f2f5f9'); chrome.addColorStop(1, '#6f7b8a');
  ctx.lineWidth = 10; ctx.strokeStyle = chrome; ctx.shadowColor = 'rgba(255,215,106,0.5)'; ctx.shadowBlur = 24; ctx.stroke(); ctx.shadowBlur = 0;
  if (XMAS) { candyStroke(13, '#1f9d55', 26); snowCap(cl + 36, ct - 3, cw - 72, 7); drawHolly(cl + 34, ct + 40, 1.4); drawHolly(cl + cw - 34, ct + 40, 1.4, -1); drawBow(CX, ct + 24, 0.6); }
  rrect(CX - SLOT_GAP - SLOT_RW / 2 - 26, SLOT_Y - 196, 2 * SLOT_GAP + SLOT_RW + 52, 392, 22); ctx.fillStyle = '#14060a'; ctx.fill();   // the reel bay
  ctx.lineWidth = 5; ctx.strokeStyle = C.gold; ctx.stroke();
  // the reels
  const N = SLOT_STRIP.length, wt = SLOT_Y - 170, wb = SLOT_Y + 170;
  jp.reels.forEach((r, i) => {
    const x = CX + (i - 1) * SLOT_GAP;
    ctx.save(); rrect(x - SLOT_RW / 2, wt, SLOT_RW, wb - wt, 16); const rg = ctx.createLinearGradient(x - SLOT_RW / 2, 0, x + SLOT_RW / 2, 0); rg.addColorStop(0, '#cfc6b0'); rg.addColorStop(0.5, '#fbf7ec'); rg.addColorStop(1, '#cfc6b0');
    ctx.fillStyle = rg; ctx.fill(); ctx.clip();
    const settle = r.stopped && jp.phase !== 'aim' ? Math.max(0, 1 - (time - r.t1) / 0.3) : 0;
    const pos = r.pos - 0.12 * Math.sin(Math.PI * (1 - settle)) * settle * 2;   // a small kick back as it stops
    for (let j = Math.floor(pos) - 2; j <= Math.ceil(pos) + 2; j++) {
      const y = SLOT_Y + (pos - j) * SLOT_SH; if (y < wt - 80 || y > wb + 80) continue;
      drawSlotSym(SLOT_STRIP[((j % N) + N) % N], x, y);
    }
    const sh = ctx.createLinearGradient(0, wt, 0, wb);   // shade the top and bottom so the reel looks round
    sh.addColorStop(0, 'rgba(0,0,0,0.8)'); sh.addColorStop(0.28, 'rgba(0,0,0,0)'); sh.addColorStop(0.72, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.8)');
    ctx.fillStyle = sh; ctx.fillRect(x - SLOT_RW / 2, wt, SLOT_RW, wb - wt);
    ctx.restore();
    // a winning symbol glows
    const win = jp.phase === 'done' && jp.prize.kind !== 'miss' && (jp.syms.filter(s => s === jp.syms[i]).length >= 2);
    rrect(x - SLOT_RW / 2, wt, SLOT_RW, wb - wt, 16); ctx.lineWidth = win ? 6 : 3;
    ctx.strokeStyle = win ? '#ffffff' : 'rgba(255,197,61,0.6)'; ctx.shadowColor = C.gold; ctx.shadowBlur = win ? 20 + 14 * Math.sin(time * 6) : 0; ctx.stroke(); ctx.shadowBlur = 0;
  });
  // the pay line
  ctx.fillStyle = 'rgba(224,48,58,0.8)';   // only in the gaps, so it never crosses a symbol's name
  for (let i = 0; i < 2; i++) { const gx = CX + (i - 0.5) * SLOT_GAP; ctx.fillRect(gx - (SLOT_GAP - SLOT_RW) / 2, SLOT_Y - 2, SLOT_GAP - SLOT_RW, 4); }
  ctx.fillStyle = 'rgba(255,197,61,0.9)';
  for (const sx of [-1, 1]) { const x = CX + sx * (SLOT_GAP + SLOT_RW / 2 + 18); ctx.beginPath(); ctx.moveTo(x + sx * 18, SLOT_Y - 18); ctx.lineTo(x - sx * 4, SLOT_Y); ctx.lineTo(x + sx * 18, SLOT_Y + 18); ctx.fill(); }
  rrect(CX - 210, 612, 420, 40, 10); ctx.fillStyle = '#050308'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#9aa6b5'; ctx.stroke();   // the lit word plate
  const word = jp.phase === 'aim' ? 'PULL THE LEVER' : jp.phase === 'spin' ? 'GOOD LUCK!' : jp.prize.kind === 'miss' ? 'NO MATCH' : jp.prize.kind === 'jackpot' ? '*** JACKPOT ***' : 'WINNER!';
  text(word, CX, 633, 26, jp.phase === 'done' && jp.prize.kind !== 'miss' && Math.sin(time * 10) < 0 ? '#ffffff' : '#ff4d5a', 'center', '900', 14);
  const tl = CX - 300, tt = 664, tw = 600, th = 30;   // the coin tray, filling up after a win
  rrect(tl, tt, tw, th, 12); ctx.fillStyle = '#0a0a0e'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = chrome; ctx.stroke();
  if (jp.phase === 'done' && jp.prize.kind !== 'miss') {
    const nc = jp.prize.kind === 'jackpot' ? 46 : 14, shown = Math.min(nc, Math.floor((time - jp.doneAt - 0.5) / (jp.prize.kind === 'jackpot' ? 0.055 : 0.07)));
    for (let i = 0; i < shown; i++) { const cx = tl + 24 + ((i * 97) % (tw - 48)), cy = tt + th - 10 - (Math.floor(i / 12) % 2) * 6;
      ctx.beginPath(); ctx.ellipse(cx, cy, 13, 7, 0, 0, Math.PI * 2); ctx.fillStyle = i % 3 ? C.gold : '#ffe58a'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#a8741a'; ctx.stroke(); }
  }
  // the lever: pulled down for a moment when you pull
  const lx = cl + cw + 70, pivot = 520, k = jp.phase === 'aim' ? 0 : Math.max(0, 1 - Math.abs((time - jp.pullAt) - 0.2) / 0.2);
  const ky = 250 + 300 * k;
  const lc = ctx.createLinearGradient(lx - 30, 0, lx + 30, 0); lc.addColorStop(0, '#6f7b8a'); lc.addColorStop(0.45, '#ffffff'); lc.addColorStop(1, '#5b6675');
  rrect(cl + cw - 4, pivot - 20, lx - (cl + cw) - 20, 40, 8); ctx.fillStyle = lc; ctx.fill();
  rrect(lx - 30, pivot - 40, 60, 80, 14); ctx.fillStyle = lc; ctx.fill();
  ctx.lineWidth = 16; ctx.lineCap = 'round'; ctx.strokeStyle = lc; ctx.beginPath(); ctx.moveTo(lx, pivot); ctx.lineTo(lx, ky); ctx.stroke(); ctx.lineCap = 'butt'; if (XMAS) candyStroke(16, XC.red, 18);
  ctx.beginPath(); ctx.arc(lx, ky, 34, 0, Math.PI * 2); ctx.fillStyle = '#e0303a'; ctx.shadowColor = '#ff5a5a'; ctx.shadowBlur = jp.phase === 'aim' ? 18 + 12 * Math.sin(time * 5) : 0; ctx.fill(); ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.arc(lx - 10, ky - 10, 10, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fill();
  // below: the pay table, or what you won
  const pl = CX - 520, pt = 735, pw = 1040, ph = 260;
  rrect(pl, pt, pw, ph, 26); ctx.fillStyle = 'rgba(4,13,23,0.92)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,197,61,0.6)'; ctx.stroke();
  if (XMAS) { candyStroke(8, XC.red, 18); snowCap(pl + 24, pt - 2, pw - 48, 11); }
  if (jp.phase !== 'done') {
    const rows = [['3 x JACKPOT', `The whole goal: ${money(jp.base)}`, C.gold],
      ['3 of a prize', `That prize twice + ${money(slotRound(jp.base * SLOT_SHARE.triple))}`, '#ffffff'],
      ['2 of a kind', `That prize + ${money(slotRound(jp.base * SLOT_SHARE.pair))}  (2 JACKPOTs: ${money(slotRound(jp.base * SLOT_SHARE.jpair))})`, '#ffffff'],
      ['No match', `${money(slotRound(jp.base * SLOT_SHARE.miss))}`, 'rgba(255,255,255,0.7)']];
    text('PAYS A HEAD START ON YOUR NEXT GOAL', CX, pt + 38, 22, C.gold, 'center', '900');
    rows.forEach(([a, b, col], i) => { const y = pt + 88 + i * 48; text(a, pl + 60, y, 26, col, 'left', '900'); fitText(b, pl + pw - 60, y, 26, 640, col, 'right', '700'); });
  } else {
    const p = jp.prize, kk = Math.min(1, (time - jp.doneAt) / 1.2), shown = p.amt * (1 - Math.pow(1 - kk, 3));   // the prize counts up
    text(p.kind === 'jackpot' ? 'JACKPOT!' : p.kind === 'miss' ? 'HEAD START' : 'YOU WON', CX, pt + 70, p.kind === 'jackpot' ? 76 : 56, C.gold, 'center', '900', 26);
    const upTxt = p.up ? `${p.times > 1 ? '2 x ' : ''}${upgradeById[p.up].name}  +  ` : '';
    fitText(`${upTxt}${money(kk < 1 ? Math.round(shown) : p.amt)} head start${p.kind === 'jackpot' && kk >= 1 ? ': goal met!' : ''}`, CX, pt + 146, 40, pw - 60, '#ffffff', 'center', '900');
    if (time - jp.doneAt > 1 && Math.sin(time * 4) > -0.3) text('Click or press Space to play on', CX, pt + 210, 22, C.gold, 'center', '800');
    const t = time - jp.doneAt;   // sparks, worked out from the clock
    for (const s of jp.sparks) { if (t >= s.life) continue; ctx.globalAlpha = 1 - t / s.life; ctx.fillStyle = s.col; ctx.fillRect(s.x + s.vx * t - 4, s.y + s.vy * t + 450 * t * t - 4, 8, 8); }
    ctx.globalAlpha = 1;
  }
  if (jp.phase === 'aim' && Math.sin(time * 4) > -0.3) text('Click the machine or press Space to pull the lever', CX, 1046, 24, C.gold, 'center', '800');
}

// ---------- Death Match prize wheel ----------
// 8 wedges, wedge i centred at angle rot + i*WSEG from the pointer at the top
const WSEG = Math.PI * 2 / 8;
// Wedge sizes: on the Perk Wheel the clone and Warp wedges are half as wide, so half as likely
// (user, 2026-12-10: they came up too often). The Death Match wheel keeps equal wedges, apart from Midas Trio.
const HALF_WEDGES = ['clonePegs3', 'cloneStorm', 'warpPocket'];
// Midas Trio is a half wedge on both wheels (user, 2026-12-17: it came up too often)
function wheelGeo() {
  // Mega Bonanza is a half wedge on the Perk Wheel too (user, 2026-12-17: it came up too often; not in the update box)
  const ws = wheel.list.map(u => u.id === 'midasTrio' || u.id === 'secondLife' || (wheel.perk && (HALF_WEDGES.includes(u.id) || u.id === 'megaBonanza')) ? 0.5 : 1);
  const sum = ws.reduce((a, b) => a + b, 0), out = [];
  let a = 0;
  for (const w of ws) { const size = Math.PI * 2 * w / sum; out.push({ c: a + size / 2, size, w: w / sum }); a += size; }
  return out;   // c = the wedge's centre angle, measured from wedge 0's start
}
// the wedge under the pointer for a given rotation
function wedgeAt(rot) {
  const g = wheelGeo(), a = ((-rot + g[0].c) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  for (let i = 0; i < g.length; i++) if (a < g[i].c + g[i].size / 2) return i;
  return g.length - 1;
}
function openWheel() {
  rearm(); state = 'wheel';
  wheel = { rot: Math.random() * Math.PI * 2, spinning: false, result: -1, lastSeg: 0, first: level === LAST_ROUND + 1,
    list: dmWheel() };
}
function wheelAction() {
  if (!wheel) return;
  if (wheel.result >= 0) { if (time - wheel.doneAt > 0.8) takeUpgrade(wheel.prize); return; }
  if (wheel.spinning) return;
  if (wheel.perk) {   // the level's price is paid as the wheel starts
    const cost = PERK_COST[wheel.lvl];
    if (gems < cost) return;
    if (cost) addGems(-cost);
  }
  const g = wheelGeo();
  let x = Math.random(), k = 0;
  while (k < g.length - 1 && (x -= g[k].w) > 0) k++;
  const jitter = (Math.random() - 0.5) * g[k].size * 0.7;
  let to = -(g[k].c - g[0].c) + jitter;
  while (to < wheel.rot + Math.PI * 2 * 5) to += Math.PI * 2;   // at least 5 full turns
  Object.assign(wheel, { spinning: true, start: time, dur: 5, from: wheel.rot, to, pick: k });
}
function spinResult() {
  const u = { ...wheel.list[wheel.pick] };
  if (u.id === 'bonanza' || u.id === 'megaBonanza') {   // drawn as the wheel stops, so the prize names it; Mega is double (user, 2026-12-11)
    u.amt = (u.id === 'megaBonanza' ? 2 : 1) * bonanzaAmt(level);
    u.desc = `Every pocket pays ${money(u.amt)} more.`;
  }
  if (u.id === 'stealer') u.desc = `A random pocket turns red for a round. Each chip landing there takes ${[20, 40, 60][wheel.perk ? wheel.lvl : 0]}% of the round's goal.`;
  u.fromWheel = true;
  wheel.result = wheel.pick; wheel.prize = u;
  if (u.id === 'stealer') sfx.bust(); else { confetti(); sfx.big(); }
}

// ---------- Drawing helpers ----------
const FONT = '"Segoe UI", Arial, sans-serif';
// On a touch screen there is no mouse or keyboard: say "tap", and drop the key hints
const TOUCH_WORDS = [
  [/Click or press Space to /g, 'Tap to '], [/ \(press [0-9A-Z]\)/g, ''],
  ['or press Space to start a new run', 'or tap anywhere else for a new run'],
  ['Aim with the mouse or arrow keys  ·  click or Space drops a chip, keep clicking for more', 'Tap where you want a chip to drop  ·  keep tapping for more'],
  [/CLICKING/g, 'TAPPING'], [/CLICK/g, 'TAP'],
];
function touchWords(str) { for (const [a, b] of TOUCH_WORDS) str = str.replace(a, b); return str; }
function text(str, x, y, size, color, align = 'center', weight = '700', glow = 0) {
  if (LITE) str = touchWords(String(str));
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  // no glow on any text (user, 2026-12-24): not needed, and slow on older devices. The glow number callers pass does nothing now.
  ctx.fillStyle = color; ctx.fillText(str, x, y);
  ctx.shadowBlur = 0;
}
function fitText(str, x, y, size, maxW, color, align = 'center', weight = '800', glow = 0) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  while (size > 12 && ctx.measureText(str).width > maxW) { size -= 2; ctx.font = `${weight} ${size}px ${FONT}`; }
  text(str, x, y, size, color, align, weight, glow);
}
function wrap(str, x, y, size, maxW, color, lineH) {
  ctx.font = `500 ${size}px ${FONT}`;
  const words = str.split(' '); let line = '', yy = y;
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { text(line, x, yy, size, color, 'center', '500'); line = w; yy += lineH; }
    else line = t;
  }
  if (line) text(line, x, yy, size, color, 'center', '500');
}
function rrect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function box(x, y, w, h, title, titleColor) {
  rrect(x, y, w, h, 18);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#0c2a3a'); g.addColorStop(1, '#06141f');
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,197,61,0.75)'; ctx.stroke();
  rrect(x + 5, y + 5, w - 10, h - 10, 14); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(46,230,214,0.35)'; ctx.stroke();
  if (XMAS && w > 600) xmasFrame(x, y, w, h, 18);
  else if (XMAS && title !== 'UPGRADES') snowCap(x + 8, y, w - 16, 10);   // no snow on the Upgrades box or on any wall (user, 2026-12-23)
  if (title) fitText(title, x + w / 2, y + 28, 22, w - 24, titleColor || C.teal, 'center', '800');
}

// ---------- Christmas (user, 2026-12-23) ----------
// All of the Christmas looks. Nothing here runs unless XMAS is on (see the top of the file).
const XC = { red: '#d3202f', green: '#1f9d55', snow: '#f4faff', ice: '#cdeaff', frost: '#9fe3ff' };   // frost: the dates, and the level and round names (user, 2026-12-23: not gold at Christmas)
const XMAS_LIGHTS = ['#ff4b4b', '#3ddc84', '#ffd24d', '#4aa8ff', '#ff7ad9'];
let xmasGlow = 0;   // the fairy lights all light up for a moment on a big pocket
const flakes = Array.from({ length: LITE ? 45 : 150 }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 28 + Math.random() * 60, r: 1 + Math.random() * 2.8, p: Math.random() * 6.3, a: 0.35 + Math.random() * 0.5 }));
function drawSnowfall() {
  ctx.fillStyle = '#ffffff';
  for (const f of flakes) {
    ctx.globalAlpha = f.a;
    const y = (f.y + time * f.v) % (H + 20) - 10, x = f.x + Math.sin(time * 0.7 + f.p) * 22;
    ctx.beginPath(); ctx.arc(x, y, f.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
// a lumpy line of snow lying on a flat top edge; the lumps come from the place, so they never flicker
function snowCap(x, y, w, h = 12) {
  const n = Math.max(3, Math.round(w / 34)), sw = w / n;
  ctx.beginPath(); ctx.moveTo(x, y + 3);
  for (let i = 0; i < n; i++) {
    const k = 0.65 + 0.35 * Math.abs(Math.sin((x + i * 47) * 1.7));
    ctx.quadraticCurveTo(x + (i + 0.5) * sw, y - h * 1.7 * k, x + (i + 1) * sw, y - (i < n - 1 ? h * 0.25 : -3));
  }
  for (let i = n; i > 0; i--) {   // the soft drips under it
    const k = Math.abs(Math.sin((x + i * 31) * 2.3));
    ctx.quadraticCurveTo(x + (i - 0.5) * sw, y + 4 + h * 0.8 * k, x + (i - 1) * sw, y + 3);
  }
  ctx.closePath(); ctx.fillStyle = XC.snow; ctx.fill();
}
function pine(x, base, h, dark = '#0d3a33', snow = true) {
  const w = h * 0.42;
  ctx.fillStyle = '#2a1a14'; ctx.fillRect(x - h * 0.035, base - h * 0.1, h * 0.07, h * 0.12);
  for (let k = 0; k < 3; k++) {
    const top = base - h + k * h * 0.24, bot = top + h * 0.42, hw = w * (0.5 + k * 0.25);
    ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + hw, bot); ctx.lineTo(x - hw, bot); ctx.closePath(); ctx.fill();
    if (!snow) continue;
    ctx.fillStyle = 'rgba(235,246,255,0.85)'; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + hw * 0.45, top + (bot - top) * 0.45);
    ctx.lineTo(x + hw * 0.15, top + (bot - top) * 0.36); ctx.lineTo(x - hw * 0.12, top + (bot - top) * 0.5); ctx.lineTo(x - hw * 0.45, top + (bot - top) * 0.45); ctx.closePath(); ctx.fill();
  }
}
function hill(y, amp, k, color) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, y + Math.sin(x * 0.0042 + k) * amp + Math.sin(x * 0.011 + k * 2) * amp * 0.35);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
}
function drawXmasBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#071233'); g.addColorStop(0.6, '#14356b'); g.addColorStop(1, '#3a6aa3');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  hill(770, 46, 1, '#5d8fc4');
  for (let i = 0; i < 26; i++) pine(20 + i * 76, 860 + Math.sin(i * 2.1) * 26, 150 + 70 * Math.abs(Math.sin(i * 1.7)), '#123f4a');
  hill(880, 34, 3, '#a9cdec');
  for (const [x, b, h] of [[340, 960, 300], [1590, 955, 310], [15, 1000, 260], [1908, 1000, 270]]) pine(x, b, h, '#0e4a35');
  hill(985, 22, 5, '#eef7ff');
}
// inside the cabinet: a frosty night with far hills, dark enough that every piece still stands out
function drawXmasInside() {
  ctx.save(); cabinetPath(0); ctx.clip();
  const g = ctx.createLinearGradient(0, 64, 0, 1062);
  g.addColorStop(0, '#0a1a44'); g.addColorStop(0.6, '#0e2b5c'); g.addColorStop(1, '#1b4a80');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  hill(660, 40, 2, 'rgba(70,120,180,0.22)');
  ctx.globalAlpha = 0.3; for (let i = 0; i < 13; i++) pine(L + 30 + i * 86, 840 + Math.sin(i * 1.9) * 16, 150 + 60 * Math.abs(Math.sin(i * 2.3)), '#0a2f46'); ctx.globalAlpha = 1;
  hill(815, 18, 4, 'rgba(150,195,235,0.22)');
  ctx.restore();
}
function drawXmasCabinetTop() {   // snow and icicles that never move, on the cabinet layer
  const top = CAB.t - 28;
  // candy cane edge
  cabinetPath(28); ctx.lineWidth = 9; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  ctx.setLineDash([20, 20]); ctx.strokeStyle = XC.red; ctx.stroke(); ctx.setLineDash([]);
  // icicles under the top edge
  for (let i = 0; i < 44; i++) {
    const x = CAB.l + 46 + i * ((CAB.r - CAB.l - 92) / 43), h = 9 + 15 * Math.abs(Math.sin(i * 2.7));
    if (Math.abs(x - CX) < 236) continue;   // not over the sign
    const g = ctx.createLinearGradient(0, CAB.t, 0, CAB.t + h); g.addColorStop(0, '#ffffff'); g.addColorStop(1, 'rgba(160,215,255,0.35)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 6, CAB.t + 1); ctx.lineTo(x + 6, CAB.t + 1); ctx.lineTo(x, CAB.t + h); ctx.closePath(); ctx.fill();
  }
  snowCap(CAB.l + 6, top + 2, CX - 236 - CAB.l - 6, 15);
  snowCap(CX + 236, top + 2, CAB.r - 6 - CX - 236, 15);
}
function drawSantaHat(x, y, k = 1, tilt = -0.25) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(k, k);
  ctx.fillStyle = XC.red; ctx.beginPath(); ctx.moveTo(-30, 0); ctx.quadraticCurveTo(-18, -46, 22, -44); ctx.quadraticCurveTo(48, -40, 50, -12); ctx.quadraticCurveTo(38, -26, 24, -24); ctx.lineTo(30, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = XC.snow; rrect(-36, -6, 72, 16, 8); ctx.fill();
  ctx.beginPath(); ctx.arc(50, -8, 10, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
// Plain pegs are peppermints and frosted baubles in turn. Each is painted once and then copied, so a full board costs nothing extra.
let pegArt = null;
function buildPegArt() {
  const old = ctx, S = 80, mk = paint => { const c = document.createElement('canvas'); c.width = c.height = S; ctx = c.getContext('2d'); ctx.translate(S / 2, S / 2); ctx.scale(3, 3); paint(); return c; };
  try {
    const mint = mk(() => {
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e2394a';
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(Math.cos(a) * 6, Math.sin(a) * 6, Math.cos(a + 0.45) * 9, Math.sin(a + 0.45) * 9); ctx.arc(0, 0, 9, a + 0.45, a + 0.97); ctx.quadraticCurveTo(Math.cos(a + 0.52) * 6, Math.sin(a + 0.52) * 6, 0, 0); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.beginPath(); ctx.arc(-3, -3.4, 2.4, 0, Math.PI * 2); ctx.fill();
    });
    const ball = mk(() => {
      ctx.fillStyle = '#b9c6d4'; ctx.fillRect(-2.5, -11.5, 5, 4);
      const g = ctx.createRadialGradient(-3, -3, 1, 0, 0, 9.5); g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#d3e9fb'); g.addColorStop(1, '#86aed2');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 1; for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; ctx.beginPath(); ctx.moveTo(-Math.cos(a) * 5, -Math.sin(a) * 5); ctx.lineTo(Math.cos(a) * 5, Math.sin(a) * 5); ctx.stroke(); }
    });
    pegArt = [mint, ball];
  } finally { ctx = old; }
}
function drawXmasPeg(p) {
  if (!pegArt) buildPegArt();
  const s = 80 / 3 * (p.r / 8.6);
  ctx.drawImage(pegArt[(p.row || 0) % 2], p.x - s / 2, p.y - s / 2, s, s);
}
// A wall at Christmas: a straight candy cane, white with slanted stripes in the wall's own colour
function drawSootWall(s) {   // charred black with ash on it and a sick green edge
  const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
  ctx.save(); ctx.translate(s.x1, s.y1); ctx.rotate(Math.atan2(s.y2 - s.y1, s.x2 - s.x1)); ctx.lineCap = 'round';
  ctx.shadowColor = '#8fd14a'; ctx.shadowBlur = 10 + 14 * (s.flash || 0);
  for (const [w, c] of [[15, '#8fd14a'], [11.5, '#15161c']]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, 0); ctx.stroke(); ctx.shadowBlur = 0; }
  for (let i = 0, a = 3; a < len; i++, a += 9) { ctx.fillStyle = i % 2 ? '#4a4e5c' : '#30333f'; ctx.beginPath(); ctx.arc(a, i % 3 - 1, 2 + i % 3 * 0.7, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
function drawCandyWall(s, col, spent) {
  const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1), w = s.kind === 'bouncy' ? 6 : 5.2;
  ctx.save(); ctx.translate(s.x1, s.y1); ctx.rotate(Math.atan2(s.y2 - s.y1, s.x2 - s.x1)); ctx.lineCap = 'round';
  const line = (y, lw, c) => { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(len, y); ctx.stroke(); };
  ctx.shadowColor = col; ctx.shadowBlur = (spent ? 6 : 14) + 14 * (s.flash || 0);
  line(0, w * 2 + 2.5, col); ctx.shadowBlur = 0;
  line(0, w * 2 - 0.5, '#ffffff');
  const n = Math.max(2, Math.round(len / 13)), step = len / n, h = w - 0.2;
  ctx.fillStyle = col; ctx.beginPath();
  for (let i = 0; i < n; i++) { const a = i * step + step * 0.12; ctx.moveTo(a, h); ctx.lineTo(a + step * 0.52, h); ctx.lineTo(a + step * 0.52 + 4, -h); ctx.lineTo(a + 4, -h); ctx.closePath(); }
  ctx.fill();
  line(-w * 0.4, 1.6, 'rgba(255,255,255,0.6)');
  ctx.restore();
}
function drawHolly(x, y, k, flip = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k * flip, k);
  for (const a of [-0.35, 1.2]) {
    ctx.save(); ctx.rotate(a); ctx.fillStyle = '#23a455'; ctx.strokeStyle = '#0c4d28'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(5, -10, 10, -6); ctx.quadraticCurveTo(15, -13, 19, -6); ctx.quadraticCurveTo(24, -8, 32, 0); ctx.quadraticCurveTo(24, 8, 19, 6); ctx.quadraticCurveTo(15, 13, 10, 6); ctx.quadraticCurveTo(5, 10, 0, 0);
    ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(28, 0); ctx.stroke(); ctx.restore();
  }
  for (const [bx, by] of [[0, -3], [6, 4], [-3, 5]]) { ctx.fillStyle = '#e02636'; ctx.beginPath(); ctx.arc(bx, by, 5, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(bx - 1.5, by - 1.5, 1.4, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
// Every card at Christmas (user, 2026-12-23): a candy cane border in its rarity colour, snow on top, holly in the
// corners and faint snowflakes. The background keeps the rarity colour; the three Christmas cards are red to green.
function dressCard(x, y, rar, hov) {
  ctx.save(); rrect(x, y, CARD_W, CARD_H, 26); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.13)'; ctx.lineWidth = 2;
  for (const [fx, fy, r] of [[42, 215, 17], [292, 228, 13], [36, 432, 14], [288, 418, 20], [52, 112, 10], [284, 112, 13]]) {
    ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, c = Math.cos(a), q = Math.sin(a), px = x + fx, py = y + fy;
      ctx.moveTo(px, py); ctx.lineTo(px + c * r, py + q * r);
      for (const d of [-0.5, 0.5]) { ctx.moveTo(px + c * r * 0.6, py + q * r * 0.6); ctx.lineTo(px + Math.cos(a + d) * r * 0.95, py + Math.sin(a + d) * r * 0.95); } } ctx.stroke();
  }
  ctx.restore();
  rrect(x, y, CARD_W, CARD_H, 26);
  ctx.lineWidth = hov ? 12 : 9; ctx.strokeStyle = '#ffffff'; ctx.shadowColor = rar.color; ctx.shadowBlur = hov ? 34 : 14; ctx.stroke(); ctx.shadowBlur = 0;
  ctx.setLineDash([18, 16]); ctx.strokeStyle = rar.color; ctx.stroke(); ctx.setLineDash([]);
  snowCap(x + 20, y - 2, CARD_W - 40, 14);
  drawHolly(x + 24, y + 26, 0.95); drawHolly(x + CARD_W - 24, y + 26, 0.95, -1);
}
// the wrapped present; open: the lid is off and the box is empty until the next round
function drawPresent(x, y, k = 1, open = false) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  if (open) {
    ctx.globalAlpha *= 0.5;
    ctx.fillStyle = '#7d1420'; ctx.fillRect(-10, -4, 20, 14); ctx.fillStyle = '#e8f3ff'; ctx.fillRect(-2, -4, 4, 14);
    ctx.save(); ctx.translate(11, -9); ctx.rotate(0.6); ctx.fillStyle = XC.red; ctx.fillRect(-11, -2.5, 22, 5); ctx.restore();
  } else {
    ctx.fillStyle = XC.red; ctx.fillRect(-11, -5, 22, 16); ctx.fillStyle = '#ef3b4b'; ctx.fillRect(-13, -9, 26, 6);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-2.5, -9, 5, 20); ctx.fillRect(-11, 1, 22, 3.5);
    ctx.lineWidth = 2.6; ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(-5, -12.5, 5, 3, 0.5, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.ellipse(5, -12.5, 5, 3, -0.5, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}
// a little Christmas tree with a star on top, so it can't be mistaken for the round gold peg or the orange Midas star
function drawTreePeg(x, y, k = 1, f = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  ctx.fillStyle = '#7a4a24'; ctx.fillRect(-2, 9, 4, 5);
  ctx.fillStyle = XC.green; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1;
  for (const [t, b, w] of [[-9, 0, 7], [-4, 5, 9.5], [1, 11, 12]]) { ctx.beginPath(); ctx.moveTo(0, t); ctx.lineTo(w, b); ctx.lineTo(-w, b); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  for (const [dx, dy, c] of [[-4, 3, '#ff4b4b'], [4, 8, '#4aa8ff'], [-6, 9, '#ffd24d'], [2, -1, '#ff7ad9']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(dx, dy, 1.6, 0, Math.PI * 2); ctx.fill(); }
  ctx.shadowColor = '#fff3a8'; ctx.shadowBlur = 10 + 6 * Math.sin(time * 5 + x) + 16 * f;
  ctx.fillStyle = '#fff3a8'; starPath(0, -12, 7 + 2 * f, 3); ctx.fill(); ctx.shadowBlur = 0;
  ctx.restore();
}
function drawSleighBody(x, y, k = 1) {   // Santa in his sleigh, facing right
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  // sack of presents behind
  ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.ellipse(-24, -20, 19, 20, -0.2, 0, Math.PI * 2); ctx.fill();
  drawPresent(-30, -40, 0.7); drawPresent(-15, -39, 0.55);
  // Santa
  ctx.fillStyle = XC.red; ctx.beginPath(); ctx.ellipse(10, -16, 15, 19, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd9bd'; ctx.beginPath(); ctx.arc(13, -40, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(15, -33, 10, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1c1c22'; ctx.beginPath(); ctx.arc(17, -42, 1.5, 0, Math.PI * 2); ctx.fill();
  drawSantaHat(11, -46, 0.36, -0.1);
  ctx.strokeStyle = XC.red; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(14, -22); ctx.lineTo(32, -24); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(35, -24, 5, 0, Math.PI * 2); ctx.fill();
  // the sleigh
  ctx.fillStyle = '#a3131f'; ctx.beginPath(); ctx.moveTo(-50, -30); ctx.quadraticCurveTo(-46, 12, -24, 12); ctx.lineTo(30, 12); ctx.quadraticCurveTo(52, 8, 48, -20); ctx.quadraticCurveTo(38, -6, 22, -8); ctx.lineTo(-20, -8); ctx.quadraticCurveTo(-38, -10, -50, -30); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = C.gold; ctx.lineWidth = 3; ctx.stroke();
  ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-46, 24); ctx.lineTo(44, 24); ctx.quadraticCurveTo(62, 22, 58, 6); ctx.moveTo(-26, 12); ctx.lineTo(-26, 24); ctx.moveTo(26, 12); ctx.lineTo(26, 24); ctx.stroke();
  ctx.lineCap = 'butt'; ctx.restore();
}
function drawReindeer(x, y, k, ph, nose) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  ctx.strokeStyle = '#7a4a2a'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath();
  for (const [lx, d] of [[-13, 0], [-9, 1.6], [11, 0.8], [15, 2.4]]) { const s = Math.sin(time * 11 + ph + d) * 9; ctx.moveTo(lx, 6); ctx.lineTo(lx + s, 25); } ctx.stroke();
  ctx.fillStyle = '#96603a'; ctx.beginPath(); ctx.ellipse(0, 0, 21, 10.5, -0.08, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 9; ctx.strokeStyle = '#96603a'; ctx.beginPath(); ctx.moveTo(15, -3); ctx.lineTo(25, -19); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(30, -22, 9.5, 6, 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 2.2; ctx.strokeStyle = '#d8b88c'; ctx.beginPath(); ctx.moveTo(25, -27); ctx.lineTo(19, -41); ctx.moveTo(22, -34); ctx.lineTo(28, -40); ctx.moveTo(28, -27); ctx.lineTo(29, -42); ctx.moveTo(29, -35); ctx.lineTo(36, -40); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-21, -4, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1c1c22'; ctx.beginPath(); ctx.arc(30, -24, 1.4, 0, Math.PI * 2); ctx.fill();
  if (nose) glowDot(39, -21, 3.6, '#ff3b3b', 16); else { ctx.beginPath(); ctx.arc(39, -21, 2.4, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = XC.red; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(10, -9); ctx.lineTo(12, 9); ctx.stroke();
  ctx.lineCap = 'butt'; ctx.restore();
}
const sleighX = () => L - 330 + (sleigh.t - SLEIGH_WAIT) * SLEIGH_SPEED;
function drawSleigh() {
  if (!sleigh || state !== 'play' || sleigh.t < SLEIGH_WAIT) return;
  const x = sleighX(); if (x > R + 330) return;
  const y = 176 + Math.sin(time * 3) * 7;
  ctx.save(); cabinetPath(0); ctx.clip();
  ctx.strokeStyle = 'rgba(255,220,140,0.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 36, y - 22); ctx.lineTo(x + 235, y - 6); ctx.stroke();
  drawReindeer(x + 100, y + 2 + Math.sin(time * 5) * 3, 0.95, 0, false);
  drawReindeer(x + 165, y - 2 + Math.sin(time * 5 + 1) * 3, 0.95, 2, false);
  drawReindeer(x + 230, y - 5 + Math.sin(time * 5 + 2) * 3, 0.95, 4, true);
  drawSleighBody(x, y, 1);
  for (let i = 0; i < 12; i++) {   // the sparkling trail behind it
    const q = (i / 12 + time * 0.6) % 1; ctx.globalAlpha = (1 - q) * 0.9; ctx.fillStyle = i % 2 ? '#fff3a8' : '#ffffff';
    starPath(x - 55 - q * 190, y + 10 + Math.sin(i * 4 + time * 2) * 16, 5, 2); ctx.fill();
  }
  ctx.restore(); ctx.globalAlpha = 1;
}
function drawChipSnow() {   // the powder each falling chip leaves behind
  if (LITE) return;
  ctx.fillStyle = '#ffffff';
  for (const c of chips) if (!c.landed) for (let i = 0; i < c.trail.length - 3; i += 3) {
    const t = c.trail[i]; ctx.globalAlpha = 0.12 + 0.05 * i;
    ctx.beginPath(); ctx.arc(t.x + Math.sin(i * 9 + t.y) * 7, t.y, 1.6 + i * 0.16, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawXmasTitle() {
  text('CHRISTMAS EDITION', CX, 116, 44, '#ffffff', 'center', '900', 18);
}

// ---- The rest of the game at Christmas (user, 2026-12-23: "every aspect of the game") ----
// strokes the path that's already there as a candy cane: white with stripes in one colour
function candyStroke(lw, col, dash = 16) {
  ctx.lineWidth = lw; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  ctx.setLineDash([dash, dash * 0.9]); ctx.strokeStyle = col; ctx.stroke(); ctx.setLineDash([]);
}
// what every full screen gets behind its words: falling snow, and a lit garland across the top
let garlandArt = null;
const garlandY = x => 4 + 32 * Math.sin(Math.PI * ((x % 240) / 240));
function xmasBackdrop() {
  drawSnowfall();
  if (!garlandArt) {
    const old = ctx; garlandArt = document.createElement('canvas'); garlandArt.width = W; garlandArt.height = 70;
    try { ctx = garlandArt.getContext('2d'); needles(i => { const x = i / 2600 * W; return [x, garlandY(x), Math.random() * Math.PI * 2]; }, 2600, 15); } finally { ctx = old; }
  }
  ctx.drawImage(garlandArt, 0, 0);
  for (let i = 0; i < 40; i++) {
    const x = 24 + i * 48, k = 0.5 + 0.5 * Math.sin(time * 3 + i * 2.1);
    ctx.globalAlpha = 0.5 + 0.5 * k; glowDot(x, garlandY(x) + 9, 5 + k, XMAS_LIGHTS[i % 5], k > 0.6 ? 12 : 0);
  }
  ctx.globalAlpha = 1;
}
function needles(at, n, len) {   // pine needles, for the garland and the wreath
  const greens = ['#0d4a2a', '#13663a', '#1c8249', '#0f5631', '#27965a']; ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const [x, y, a] = at(i), l = len * (0.6 + Math.random() * 0.5);
    ctx.strokeStyle = greens[(Math.random() * greens.length) | 0]; ctx.lineWidth = 2 + Math.random() * 1.4;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  ctx.lineCap = 'butt';
}
function xmasPill(x, y, w, h, color, on, hov) {   // buttons: red for the main one, green for the rest
  rrect(x, y, w, h, h / 2);
  const main = color === C.gold;
  ctx.fillStyle = !on ? 'rgba(255,255,255,0.05)' : main ? (hov ? '#c22a38' : '#8f1522') : (hov ? '#1a7a4a' : '#0d4429'); ctx.fill();
  if (!on) { ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.stroke(); return; }
  candyStroke(hov ? 6 : 4.5, color, 14);
  if (w > 150) snowCap(x + h * 0.42, y - 1, w - h * 0.84, 7);
}
function xmasFrame(x, y, w, h, r, col = XC.red) {   // the big boxes: candy cane edge, snow, holly
  rrect(x, y, w, h, r); candyStroke(9, col, 20);
  snowCap(x + 24, y - 2, w - 48, 13);
  drawHolly(x + 30, y + 34, 1.15); drawHolly(x + w - 24, y + 66, 0.9, -1);
}
// ---- the wreath round the prize wheels ----
const WREATH_COLORS = ['#c32232', '#17814a', '#c98d10', '#2f86c9', '#7d2f95', '#d4472f', '#0f6b58', '#3f5fb5'];
let wreathArt = null;
function drawWreath(r) {
  if (!wreathArt) {
    const old = ctx, S = 2 * (r + 80); wreathArt = document.createElement('canvas'); wreathArt.width = wreathArt.height = S;
    try {
      ctx = wreathArt.getContext('2d'); ctx.translate(S / 2, S / 2);
      ctx.beginPath(); ctx.arc(0, 0, r + 23, 0, Math.PI * 2); ctx.lineWidth = 36; ctx.strokeStyle = '#0a3a21'; ctx.stroke();
      needles(() => { const a = Math.random() * Math.PI * 2, q = r + 8 + Math.random() * 30; return [Math.cos(a) * q, Math.sin(a) * q, a + Math.PI / 2 + (Math.random() - 0.5) * 2.4]; }, 3600, 17);
      // (no snow on it: user, 2026-12-24, it looked like white specks)
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx.save(); ctx.translate(Math.cos(a) * (r + 24), Math.sin(a) * (r + 24)); ctx.rotate(a + 0.9); drawHolly(0, 0, 0.95); ctx.restore(); }
    } finally { ctx = old; }
  }
  const s = wreathArt.width; ctx.drawImage(wreathArt, -s / 2, -s / 2);
}
function drawWreathLights(r) {   // twinkle, chase while it spins, and all flash when it stops
  const flash = wheel.result >= 0 && time - wheel.doneAt < 2;
  for (let i = 0; i < 30; i++) {
    const a = i * Math.PI / 15 + 0.1, on = flash ? Math.sin(time * 16) > 0 : wheel.spinning ? (i + Math.floor(time * 14)) % 3 === 0 : Math.sin(time * 3 + i * 2.1) > -0.2;
    ctx.globalAlpha = on ? 1 : 0.45; glowDot(Math.cos(a) * (r + 25), Math.sin(a) * (r + 25), on ? 7 : 5.5, XMAS_LIGHTS[i % 5], on ? 16 : 0);
  }
  ctx.globalAlpha = 1;
}
function drawBow(x, y, k) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.strokeStyle = '#7d0f1a'; ctx.lineWidth = 2.5;
  for (const f of [-1, 1]) {
    ctx.save(); ctx.scale(f, 1);
    ctx.fillStyle = '#b51a29'; ctx.beginPath(); ctx.moveTo(4, 4); ctx.lineTo(34, 40); ctx.lineTo(24, 38); ctx.lineTo(18, 46); ctx.lineTo(-2, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#dc2a3a'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(18, -34, 58, -34, 56, -2); ctx.bezierCurveTo(56, 26, 18, 22, 0, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.ellipse(32, -14, 14, 5, -0.2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  ctx.fillStyle = '#e8394a'; rrect(-11, -11, 22, 22, 7); ctx.fill(); ctx.stroke(); ctx.restore();
}
function drawBaubleHub(r) {   // the red ornament in the middle of the wheel
  ctx.fillStyle = '#e5b43c'; rrect(-13, -r - 12, 26, 16, 4); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#e5b43c'; ctx.beginPath(); ctx.arc(0, -r - 17, 7, 0, Math.PI * 2); ctx.stroke();
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, 4, 0, 0, r); g.addColorStop(0, '#ff8c93'); g.addColorStop(0.35, '#d3202f'); g.addColorStop(1, '#6a0812');
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#ffe2b0'; ctx.stroke();
}
function drawStarPointer(x, tip) {
  ctx.beginPath(); ctx.moveTo(x - 20, tip - 52); ctx.lineTo(x + 20, tip - 52); ctx.lineTo(x, tip); ctx.closePath();
  ctx.fillStyle = '#ffe58a'; ctx.shadowColor = '#fff3a8'; ctx.shadowBlur = 22; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#a8741a'; ctx.stroke();
  starPath(x, tip - 62, 34, 15); ctx.fillStyle = C.gold; ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
  starPath(x - 3, tip - 65, 15, 7); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
}
// ---- chips are tree ornaments, in the chip's own colour. Painted once per colour and size, then copied. ----
const ballArt = new Map();
function xmasBall(color, r) {
  const key = color + r; let c = ballArt.get(key); if (c) return c;
  const old = ctx, K = 3, S = Math.ceil((2 * r + 24) * K); c = document.createElement('canvas'); c.width = c.height = S;
  try {
    ctx = c.getContext('2d'); ctx.translate(S / 2, S / 2); ctx.scale(K, K);
    ctx.fillStyle = '#e5b43c'; ctx.fillRect(-r * 0.24, -r - r * 0.2, r * 0.48, r * 0.34); ctx.strokeStyle = '#e5b43c'; ctx.lineWidth = r * 0.09; ctx.beginPath(); ctx.arc(0, -r - r * 0.32, r * 0.16, 0, Math.PI * 2); ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r); g.addColorStop(0, lite(color, 0.75)); g.addColorStop(0.5, color); g.addColorStop(1, shade(color, 0.4)); ctx.fillStyle = g; ctx.fillRect(-r, -r, 2 * r, 2 * r);
    ctx.strokeStyle = color === CHIP_COLORS[0] ? '#d3202f' : 'rgba(255,255,255,0.85)'; ctx.lineWidth = r * 0.13;   // two bands and a zigzag
    for (const q of [-0.36, 0.36]) { ctx.beginPath(); ctx.moveTo(-r, q * r); ctx.quadraticCurveTo(0, (q + 0.16) * r, r, q * r); ctx.stroke(); }
    ctx.lineWidth = r * 0.09; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); for (let i = 0; i <= 8; i++) ctx.lineTo(-r + i * r / 4, (i % 2 ? -0.12 : 0.24) * r); ctx.stroke();
    const h = ctx.createRadialGradient(-r * 0.36, -r * 0.45, 0, -r * 0.36, -r * 0.45, r * 0.42); h.addColorStop(0, 'rgba(255,255,255,0.95)'); h.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = h; ctx.fillRect(-r, -r, 2 * r, 2 * r);
    ctx.restore(); ctx.strokeStyle = shade(color, 0.35); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, r - 0.6, 0, Math.PI * 2); ctx.stroke();
  } finally { ctx = old; }
  ballArt.set(key, c); return c;
}
function drawLitTree(x, base, h) {
  pine(x, base, h, '#12603a');
  for (let i = 0; i < 14; i++) {
    const q = 0.2 + 0.68 * i / 13, sw = Math.sin(i * 2.4) * h * 0.2 * q, k = 0.5 + 0.5 * Math.sin(time * 3 + i * 2.1);
    ctx.globalAlpha = 0.5 + 0.5 * k; glowDot(x + sw, base - h + q * h, h * 0.014 + 2 * k, XMAS_LIGHTS[i % 5], 12);
  }
  ctx.globalAlpha = 1; starPath(x, base - h - 4, h * 0.075, h * 0.033); ctx.fillStyle = '#ffe58a'; ctx.shadowColor = '#fff3a8'; ctx.shadowBlur = 20; ctx.fill(); ctx.shadowBlur = 0;
}
function drawSnowman(x, base) {
  const ball = (y, r) => { const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#a9c8e6'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
  ctx.strokeStyle = '#6b4526'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath();
  const wv = Math.sin(time * 3) * 10; ctx.moveTo(x - 50, base - 175); ctx.lineTo(x - 118, base - 130); ctx.moveTo(x - 100, base - 142); ctx.lineTo(x - 122, base - 152);
  ctx.moveTo(x + 50, base - 175); ctx.lineTo(x + 112, base - 235 + wv); ctx.moveTo(x + 100, base - 222 + wv); ctx.lineTo(x + 124, base - 218 + wv); ctx.stroke(); ctx.lineCap = 'butt';
  ball(base - 72, 80); ball(base - 178, 60); ball(base - 260, 44);
  ctx.fillStyle = '#1c1c22'; for (const [dx, dy, r] of [[-15, -270, 5], [15, -270, 5], [0, -195, 5], [0, -172, 5], [0, -149, 5]]) { ctx.beginPath(); ctx.arc(x + dx, base + dy, r, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#1c1c22'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x, base - 262, 24, 0.7, Math.PI - 0.7); ctx.stroke();
  ctx.fillStyle = '#ff8a2b'; ctx.beginPath(); ctx.moveTo(x - 2, base - 264); ctx.lineTo(x + 36, base - 255); ctx.lineTo(x - 2, base - 252); ctx.closePath(); ctx.fill();
  ctx.fillStyle = XC.red; rrect(x - 44, base - 226, 88, 18, 9); ctx.fill(); ctx.fillRect(x + 14, base - 220, 20, 56);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 14, base - 190, 20, 6); ctx.fillRect(x + 14, base - 176, 20, 6);
  drawSantaHat(x - 4, base - 298, 1.15, -0.12);
}

// ---------- Cabinet ----------
const CAB = { l: L - 50, r: R + 50, t: 64, b: 1062 };
const flareX = x => CX + (x - CX) * FLARE;
function cabinetPath(pad) {
  const l = CAB.l - pad, r = CAB.r + pad, t = CAB.t - pad, b = CAB.b + Math.min(pad, 14);
  const bl = flareX(L) - 40 - pad, br = flareX(R) + 40 + pad;
  ctx.beginPath();
  ctx.moveTo(l, t + 46); ctx.quadraticCurveTo(l, t, l + 46, t);
  ctx.lineTo(r - 46, t); ctx.quadraticCurveTo(r, t, r, t + 46);
  ctx.lineTo(r, FLOOR); ctx.lineTo(br, b); ctx.lineTo(bl, b); ctx.lineTo(l, FLOOR); ctx.closePath();
}
const bulbs = (() => {
  const pad = 13, l = CAB.l - pad, r = CAB.r + pad, t = CAB.t - pad;
  const pts = [[l, FLOOR], [l, t + 30], [l + 30, t], [r - 30, t], [r, t + 30], [r, FLOOR]];
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1], len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.round(len / 38));
    for (let k = 0; k < n; k++) out.push([x1 + (x2 - x1) * k / n, y1 + (y2 - y1) * k / n]);
  }
  return out;
})();

const stars = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 2 + 0.5, p: Math.random() * 6 }));
function drawBackground() {
  if (XMAS) { drawXmasBackground(); return; }
  const g = ctx.createRadialGradient(CX, H * 0.45, 100, CX, H / 2, W * 0.75);
  g.addColorStop(0, '#0d3346'); g.addColorStop(0.55, '#071d2b'); g.addColorStop(1, '#030b12');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(46,230,214,0.05)'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let k = -H; k < W + H; k += 90) { ctx.moveTo(k, 0); ctx.lineTo(k + H, H); ctx.moveTo(k, H); ctx.lineTo(k + H, 0); }
  ctx.stroke();
}
function drawStars() {   // only the ones outside the cabinet show
  if (XMAS) { drawSnowfall(); return; }
  for (const s of stars) {
    if (s.x > CAB.l - 50 && s.x < CAB.r + 50) continue;
    ctx.globalAlpha = 0.2 + 0.2 * Math.sin(time * 1.5 + s.p);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(s.x, s.y, s.s, s.s);
  }
  ctx.globalAlpha = 1;
}

function drawCabinet() {
  cabinetPath(28);
  const g = ctx.createLinearGradient(CAB.l, 0, CAB.r, 0);
  const [ba, bb] = XMAS ? ['#c02330', '#6d0d18'] : [C.bezelA, C.bezelB];
  g.addColorStop(0, bb); g.addColorStop(0.5, ba); g.addColorStop(1, bb);
  ctx.fillStyle = g; ctx.shadowColor = 'rgba(46,230,214,0.5)'; ctx.shadowBlur = 40; ctx.fill(); ctx.shadowBlur = 0;
  ctx.lineWidth = 4; ctx.strokeStyle = C.gold; ctx.stroke();
  cabinetPath(0);
  const ig = ctx.createRadialGradient(CX, 480, 60, CX, 520, 760);
  ig.addColorStop(0, '#0f3550'); ig.addColorStop(1, '#040d17');
  ctx.fillStyle = ig; ctx.fill();
  if (XMAS) { drawXmasInside(); drawXmasCabinetTop(); cabinetPath(0); }
  ctx.lineWidth = 3; ctx.strokeStyle = XMAS ? 'rgba(205,234,255,0.7)' : 'rgba(46,230,214,0.6)'; ctx.stroke();
  ctx.strokeStyle = XMAS ? XC.ice : 'rgba(46,230,214,0.7)'; ctx.lineWidth = 4; ctx.shadowColor = XMAS ? '#8fd0ff' : C.teal; ctx.shadowBlur = 12;
  ctx.beginPath();
  for (const wx of [L, R]) {   // the zigzag side walls
    ctx.moveTo(wx, BOARD_TOP + 96);
    for (const t of teeth) if (t.wx === wx) { ctx.lineTo(wx, t.y0); ctx.lineTo(t.ax, t.y); ctx.lineTo(wx, t.y1); }
    ctx.lineTo(wx, FLOOR);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
  rrect(CX - 230, 12, 460, 78, 22);
  ctx.fillStyle = '#071722'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = C.gold; ctx.stroke();
  text('PEG DROP', CX, 52, 50, C.gold, 'center', '900', 22);
  ctx.strokeStyle = 'rgba(255,197,61,0.45)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(L, DROP_Y - 26); ctx.lineTo(R, DROP_Y - 26); ctx.stroke();
  if (XMAS) { snowCap(CX - 222, 14, 444, 7); drawSantaHat(CX - 204, 38, 0.72, -0.35); }
}

function drawBulbs() {   // the chasing lights around the cabinet
  const step = Math.floor(time * 7);
  if (XMAS) {   // fairy lights: every bulb keeps its colour and twinkles; a big pocket lights them all
    bulbs.forEach(([x, y], i) => {
      if (y < 90 && Math.abs(x - CX) < 244) return;   // not across the sign
      const k = Math.max(xmasGlow, 0.5 + 0.5 * Math.sin(time * 3 + i * 2.1)), col = XMAS_LIGHTS[i % XMAS_LIGHTS.length];
      ctx.globalAlpha = 0.45 + 0.55 * k; glowDot(x, y, 5 + 1.5 * k, col, k > 0.6 ? 16 : 0);
    });
    ctx.globalAlpha = 1; return;
  }
  bulbs.forEach(([x, y], i) => {
    const on = (i + step) % 3 === 0;
    ctx.fillStyle = on ? '#fff2c2' : 'rgba(255,197,61,0.35)';
    if (on) { ctx.shadowColor = C.gold; ctx.shadowBlur = 14; }
    ctx.beginPath(); ctx.arc(x, y, on ? 5.5 : 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  });
}

// The background and the cabinet never change, and redrawing their big glows every frame was most of
// the cost of a frame (about 48 of 57 ms, measured 2026-12-10). They are drawn once into two layers,
// remade when the window size changes, and copied in each frame.
let layers = null;
// If the browser's graphics process restarts (driver hiccup, overload, sleep), every canvas comes back blank.
// The still layers are painted only once, so they must be painted again, or nothing wipes the old frame and
// everything smears across the board.
const dropLayers = () => { layers = null; };
cv.addEventListener('contextlost', dropLayers);
cv.addEventListener('contextrestored', dropLayers);
document.addEventListener('visibilitychange', dropLayers);   // also when coming back to the tab, in case the events were missed
function buildLayers() {
  const mk = () => { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; return c; };
  const bg = mk(), cab = mk();
  try {
    ctx = bg.getContext('2d');
    ctx.fillStyle = '#030b12'; ctx.fillRect(0, 0, bg.width, bg.height);
    ctx.setTransform(scale, 0, 0, scale, offX, offY); drawBackground();
    ctx = cab.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, offX, offY); drawCabinet();
  } finally { ctx = mainCtx; }
  const both = mk(), bc = both.getContext('2d');   // the two together: one copy per frame
  bc.drawImage(bg, 0, 0); bc.drawImage(cab, 0, 0);
  both.addEventListener('contextlost', dropLayers);
  both.addEventListener('contextrestored', dropLayers);
  layers = { both, w: cv.width, h: cv.height };
}

function drawBanner() {
  let msg = '', col = C.teal;
  if (state === 'play' && dropReady()) {
    const next = freePlay ? 'normal' : stack[0];
    msg = freePlay ? 'CLICK TO DROP  (FREE PLAY)' : next === 'golden' ? 'CLICK TO DROP YOUR GOLDEN CHIP' : next === 'charging' ? 'CLICK TO DROP YOUR CHARGING CHIP' : 'CLICK TO DROP  ·  KEEP CLICKING FOR MORE';
  } else if (state === 'play' && goalHit) {
    msg = 'GOAL REACHED!  LET THE CHIPS FINISH'; col = C.gold;
  } else if (state === 'place' && placing) {
    const nm = cardName(placing).toUpperCase();
    if (placing.start) msg = `STARTING KIT: ${placing.place === 'peg' ? 'CLICK A PEG FOR A CLONE PEG' : `POINT BETWEEN TWO PEGS FOR A ${nm}`}  (${placing.left} LEFT)`;
    else msg = placing.id === 'guideWall' ? 'WALL: POINT BETWEEN TWO PEGS TO ADD ONE, OR AT A WALL TO REMOVE IT'
      : wallsOff(placing.id) ? 'WALL PACK: POINT BETWEEN TWO PEGS, OR AT A WALL TO SWAP IT OR TAKE IT OFF'
      : placing.place === 'hole' ? `${nm}: POINT BETWEEN TWO PEGS, OR AT A WALL TO SWAP IT`
      : placing.id.startsWith('removePeg') ? 'CLICK A PEG TO REMOVE IT'
      : placing.place === 'peg' ? `CLICK A PEG FOR YOUR ${nm}` : `CLICK A POCKET FOR YOUR ${nm}`;
    if (placing.count && !placing.start) msg += `  (${placing.left} LEFT)`;
    col = C.gold;
  }
  if (!msg) return;
  ctx.globalAlpha = 0.75 + 0.25 * Math.sin(time * 4);
  fitText(msg, CX, 122, 34, R - L - 40, col, 'center', '900', 18);
  ctx.globalAlpha = 1;
}

// Above a pocket: only what its price doesn't already show (warps left, multiplier bonus).
// Bonuses, boosts and doubles are already counted in the price, so they get no label.
function slotTags(s) {
  const tags = [];
  if (s.multP) tags.push(`+${2 * s.multP} MULT ${Math.max(0, MULT_CHIPS * s.multP - (s.multUsed || 0))}`);
  if (s.warp) tags.push(`WARP ${Math.max(0, WARPS_PER_LEVEL * s.warp - s.warpUsed)}`);
  if (s.steal) tags.push(`STEALER ${STEAL_SHARE[Math.min(3, s.steal) - 1] * 100}%`);
  return tags;
}
function drawSlots() {
  for (let i = 0; i < NSLOT; i++) {
    const s = slots[i];
    const x0 = L + i * SLOT_W, x1 = x0 + SLOT_W, col = s.steal ? STEAL_RED : s.stolen ? '#3f6b1c' : slotColor(s.base);
    const gr = ctx.createLinearGradient(0, DIV_TOP, 0, FLOOR);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, col);
    ctx.globalAlpha = 0.25 + s.flash * 0.6 + (s.base >= 10000 ? 0.12 * (1 + Math.sin(time * 3)) : 0);
    ctx.fillStyle = gr; ctx.fillRect(x0 + 2, DIV_TOP, SLOT_W - 4, FLOOR - DIV_TOP);
    ctx.globalAlpha = 1;
    if (s.warp) {   // swirling portal
      const cx = (x0 + x1) / 2, cy = (DIV_TOP + FLOOR) / 2 + 6;
      for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = `rgba(176,125,255,${0.8 - k * 0.22})`; ctx.lineWidth = 3;
        const sp = (3 + k) * (1 + 0.6 * (s.warp - 1));
        ctx.beginPath(); ctx.ellipse(cx, cy, 40 - k * 11, 18 - k * 5, 0, time * sp + k, time * sp + k + 4.5); ctx.stroke();
      }
      if (s.warp > 1) {   // stacked: badge
        ctx.save(); ctx.shadowColor = C.violet; ctx.shadowBlur = 14;
        ctx.fillStyle = '#2a1850'; ctx.beginPath(); ctx.arc(cx + 34, cy - 22, 17, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(176,125,255,0.95)'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
        fitText('x' + s.warp, cx + 34, cy - 22, 18, 30, '#e7d8ff', 'center', '900', 10);
      }
    }
    const b0 = flareX(x0), b1 = flareX(x1);
    ctx.beginPath(); ctx.moveTo(x0, FLOOR); ctx.lineTo(x1, FLOOR); ctx.lineTo(b1, FLOOR3D); ctx.lineTo(b0, FLOOR3D); ctx.closePath();
    const fg = ctx.createLinearGradient(0, FLOOR, 0, FLOOR3D);
    fg.addColorStop(0, col); fg.addColorStop(1, shade(col, 0.35));
    ctx.fillStyle = fg; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
    if (s.flash > 0 || s.base >= 100000) { ctx.shadowColor = col; ctx.shadowBlur = 20 + 30 * s.flash; ctx.fill(); ctx.shadowBlur = 0; }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
    const mt = (x0 + x1) / 2, mb = (b0 + b1) / 2, skew = (mb - mt) / (FLOOR3D - FLOOR), my2 = (FLOOR + FLOOR3D) / 2;
    ctx.save();
    ctx.translate(mt + skew * (my2 - FLOOR), my2);
    ctx.transform(1, 0, skew, 1, 0, 0);
    ctx.scale(1, 1.25);
    {   // big amounts: the number on top, the word (million, billion...) small underneath, so the number stays big
      const [num, word] = (s.steal ? '-' + money(stealAmt(s)) : s.robbed ? 'STOLEN' : s.stolen ? '-' + money(pays(s)) : money(pays(s))).split(' ');
      const tc = s.steal || s.stolen || s.base === 0 ? '#ffffff' : '#06121f';
      if (word) { fitText(num, 0, -9, 32, SLOT_W - 10, tc, 'center', '900'); fitText(word.toUpperCase(), 0, 17, 15, SLOT_W - 14, tc, 'center', '900'); }
      else fitText(num, 0, 0, 34, SLOT_W - 10, tc, 'center', '900');
    }
    ctx.restore();
    const tags = slotTags(s);
    if (tags.length) fitText(tags.join(' '), mt, FLOOR - 16, 18, SLOT_W - 8, s.steal ? '#ffd0d6' : C.gold, 'center', '900', 8);
  }
  ctx.strokeStyle = 'rgba(230,245,255,0.8)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 1; i < NSLOT; i++) { const x = L + i * SLOT_W; ctx.moveTo(x, DIV_TOP); ctx.lineTo(x, FLOOR); }
  ctx.moveTo(L, FLOOR); ctx.lineTo(R, FLOOR);
  ctx.stroke(); ctx.lineCap = 'butt';
  // the pocket lights: a triangle at the top of each pocket, lit once a chip has landed there this round
  for (let i = 0; i < NSLOT; i++) {
    const s = slots[i], tx = L + (i + 0.5) * SLOT_W, ty = DIV_TOP + 12, on = s.lit && state === 'play';
    ctx.beginPath(); ctx.moveTo(tx - 17, ty); ctx.lineTo(tx + 17, ty); ctx.lineTo(tx, ty + 22); ctx.closePath();
    if (on) {
      ctx.fillStyle = C.gold; ctx.shadowColor = C.gold; ctx.shadowBlur = 18 + 14 * (s.litFlash || 0); ctx.fill(); ctx.shadowBlur = 0;
      ctx.lineWidth = 2; ctx.strokeStyle = '#fff6d0'; ctx.stroke();
    } else {
      ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,197,61,0.55)'; ctx.stroke(); ctx.lineJoin = 'miter';
    }
  }
}

function starPath(x, y, r1, r2, n = 5) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / n, r = i % 2 ? r2 : r1;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}
function glowDot(x, y, r, color, blur) {
  ctx.shadowColor = color; ctx.shadowBlur = blur;
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
}
function drawPeg(p) {
  const x = p.x, y = p.y, f = p.flash || 0;
  if (p.removed || p.type === 'removed') {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.arc(x, y, p.r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    return;
  }
  if (p.coal) { drawCoalLump(x, y, p.r / 8 * (1 + 0.3 * f)); return; }
  switch (p.type) {
    case 'gold':
      glowDot(x, y, p.r + 3, C.gold, 14 + 10 * (0.6 + 0.4 * Math.sin(time * 5 + x)));
      ctx.fillStyle = '#fff6c8'; ctx.beginPath(); ctx.arc(x - 2, y - 2, 3, 0, Math.PI * 2); ctx.fill();
      if (p.base === 'gold') { ctx.strokeStyle = '#fff6c8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, p.r + 7, 0, Math.PI * 2); ctx.stroke(); }
      break;
    case 'pink':
      ctx.globalAlpha = p.used ? 0.35 : 1;
      glowDot(x, y, p.r + 3 + f * 3, C.pink, p.used ? 0 : 16 + 8 * Math.sin(time * 6 + y));
      ctx.fillStyle = '#ffe0f1'; ctx.beginPath(); ctx.arc(x - 2, y - 2, 3, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      break;
    case 'ring':
      ctx.shadowColor = C.ring; ctx.shadowBlur = 12;
      ctx.strokeStyle = C.ring; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, p.r + 4, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = C.ring; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      break;
    case 'bouncy':
      glowDot(x, y, p.r + 3 + f * 4, C.violet, 14 + 16 * f);
      ctx.strokeStyle = 'rgba(176,125,255,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, p.r + 8 + 3 * Math.sin(time * 8), 0, Math.PI * 2); ctx.stroke();
      break;
    case 'present': drawPresent(x, y, (p.r / 8) * (1.05 + 0.25 * f), p.opened); break;
    case 'star': drawTreePeg(x, y, p.r / 8 * 1.1, f); break;
    case 'magnet': {
      glowDot(x, y, p.r + 3, C.green, 14);
      const ph = (time * 0.8) % 1;
      for (let k = 0; k < 2; k++) {
        const q = (ph + k / 2) % 1;
        ctx.strokeStyle = `rgba(93,255,143,${0.5 * (1 - q)})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, p.r + 6 + q * 30, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      }
      break;
    }
    case 'midas':
      ctx.shadowColor = C.midas; ctx.shadowBlur = 20;
      ctx.fillStyle = C.midas; starPath(x, y, p.r + 6, p.r - 1); ctx.fill();
      ctx.fillStyle = '#ffe2c8'; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.save(); ctx.translate(x, y); ctx.rotate(time * 1.5);
      ctx.strokeStyle = 'rgba(255,122,26,0.6)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.arc(0, 0, p.r + 10, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
      break;
    default: {
      // a plain peg in a doubled row changes colour: red at x2, blue at x4, white-hot from x8 up (see C.row)
      const m = state === 'play' ? (rowMult[p.row] || 1) : 1;
      const rc = rowCol(m);
      if (rc && f === 0) { glowDot(x, y, p.r + 1, rc, m >= 8 ? 20 : 12); break; }
      if (f > 0) { ctx.shadowColor = rc || '#ffffff'; ctx.shadowBlur = 22 * f; }
      if (XMAS && f === 0) { drawXmasPeg(p); break; }
      ctx.fillStyle = f > 0 ? `rgb(${207 + 48 * f},${228 + 27 * f},${242 + 13 * f})` : '#cfe4f2';   // flashes white, never gold
      ctx.beginPath(); ctx.arc(x, y, p.r + f * 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
}
function drawStick(s, alpha = 1) {
  const col = stickColor(s.kind);
  const spent = s.kind === 'clone' && s.used;
  ctx.globalAlpha = alpha * (spent ? 0.35 : 1);
  if (s.soot || s.kind === 'soot') { drawSootWall(s); ctx.globalAlpha = 1; return; }
  if (XMAS) { drawCandyWall(s, col, spent); ctx.globalAlpha = 1; return; }
  ctx.lineCap = 'round';
  ctx.shadowColor = col; ctx.shadowBlur = (s.kind !== 'guide' && !spent ? 16 : 8) + 14 * (s.flash || 0);
  ctx.strokeStyle = col; ctx.lineWidth = SR * 2 + (s.kind === 'bouncy' ? 4 : 2);
  ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
  if (s.kind === 'bouncy') ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
}

// The teeth on the side walls, and their lights: an outlined triangle on the side panel next to each
// tooth, pointing into the board (user's reference, 2026-12-08), gold and glowing once lit.
// A row whose pegs are doubled shows its multiplier in both of its teeth.
function drawTeeth() {
  const play = state === 'play';
  // side panels between the cabinet and the zigzag walls
  ctx.fillStyle = 'rgba(46,230,214,0.07)';
  for (const wx of [L, R]) ctx.fillRect(wx < CX ? CAB.l : wx, BOARD_TOP + 96, 50, FLOOR - BOARD_TOP - 96);
  for (const t of teeth) {
    ctx.beginPath(); ctx.moveTo(t.wx, t.y0); ctx.lineTo(t.ax, t.y); ctx.lineTo(t.wx, t.y1); ctx.closePath();
    ctx.fillStyle = 'rgba(10,30,44,0.95)'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(t.wx, t.y0); ctx.lineTo(t.ax, t.y); ctx.lineTo(t.wx, t.y1);   // the wall's edge
    ctx.lineWidth = 4; ctx.strokeStyle = XMAS ? XC.ice : 'rgba(46,230,214,0.8)'; ctx.stroke();
    // the light: on the panel beside the tooth, pointing in
    const on = play && t.lit, bx = t.wx + t.side * 36, tip = t.wx + t.side * 12;
    ctx.beginPath(); ctx.moveTo(bx, t.y - 17); ctx.lineTo(tip, t.y); ctx.lineTo(bx, t.y + 17); ctx.closePath();
    ctx.lineJoin = 'round';
    if (on) {
      ctx.fillStyle = C.row[0]; ctx.shadowColor = C.row[0]; ctx.shadowBlur = 20 + 14 * t.litFlash; ctx.fill(); ctx.shadowBlur = 0;
      ctx.lineWidth = 2; ctx.strokeStyle = '#ffd0d8'; ctx.stroke();
    } else {
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,59,92,0.5)'; ctx.stroke();
    }
    ctx.lineJoin = 'miter';
    const m = play ? rowMult[t.row] : 1;
    if (m > 1) fitText('x' + m, t.wx - t.side * 12, t.y, 15, 24, rowCol(m), 'center', '900');
  }
}
function drawBoard() {
  drawSlots();
  drawTeeth();
  for (const p of pegs) if (!p.wall) { drawPeg(p); if (p.nap) drawNap(p.x, p.y, 1.35); if (p.ice) drawIce(p.x, p.y, p.ice, p.flash); }
  drawRobber();
  if (XMAS) for (const p of pegs) if (p.santa && !p.removed) drawFlake(p.x + 13, p.y - 13, 6);
  if (XMAS) {   // snow on the pocket dividers
    ctx.fillStyle = XC.snow;
    for (let i = 1; i < NSLOT; i++) { const x = L + i * SLOT_W; ctx.beginPath(); ctx.moveTo(x - 11, DIV_TOP + 1); ctx.quadraticCurveTo(x - 9, DIV_TOP - 13, x, DIV_TOP - 13); ctx.quadraticCurveTo(x + 9, DIV_TOP - 13, x + 11, DIV_TOP + 1); ctx.quadraticCurveTo(x + 5, DIV_TOP + 7, x, DIV_TOP + 2); ctx.quadraticCurveTo(x - 5, DIV_TOP + 8, x - 11, DIV_TOP + 1); ctx.fill(); }
  }
  for (const s of sticks) drawStick(s, state === 'place' && hoverTarget && hoverTarget.stick === s ? 0.2 : 1);
  for (const r of ripples) {
    ctx.globalAlpha = 1 - r.t / 0.5;
    ctx.strokeStyle = r.color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(r.x, r.y, 10 + r.t * 60, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function shade(hex, k = 0.45) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) * k | 0},${((n >> 8) & 255) * k | 0},${(n & 255) * k | 0})`;
}
// label: text in the middle of the chip (a multiplier, a star, a charge)
function lite(hex, k) {   // mix a color toward white by k (0..1)
  const n = parseInt(hex.slice(1), 16), m = c => Math.round(c + (255 - c) * k);
  return `rgb(${m(n >> 16)},${m((n >> 8) & 255)},${m(n & 255)})`;
}
// A polished steel ball (user's reference: a chrome pinball). No glow: the shine is drawn inside the ball.
// Special chips get the same polish, tinted with their color.
function drawChip(x, y, color, label, alpha = 1, rot = 0, r = BR, golden = false) {
  if (XMAS) {   // a tree ornament; it turns as it rolls, but hangs still in the dropper and on the cards
    const c = xmasBall(color, r), sz = c.width / 3;
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); if (rot !== time) ctx.rotate(rot); ctx.drawImage(c, -sz / 2, -sz / 2, sz, sz); ctx.restore();
  } else {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  // the room reflected in the ball: light sky, dark horizon just below the middle, light floor
  const lg = ctx.createLinearGradient(0, y - r, 0, y + r);
  lg.addColorStop(0, lite(color, 0.5)); lg.addColorStop(0.36, color);
  lg.addColorStop(0.5, shade(color, 0.22)); lg.addColorStop(0.6, shade(color, 0.4));
  lg.addColorStop(0.82, lite(color, 0.35)); lg.addColorStop(1, shade(color, 0.55));
  ctx.fillStyle = lg; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  // round it: darker toward the edge
  const eg = ctx.createRadialGradient(x - r * 0.15, y - r * 0.2, r * 0.25, x, y, r);
  eg.addColorStop(0, 'rgba(0,0,0,0)'); eg.addColorStop(0.75, 'rgba(0,0,0,0.12)'); eg.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = eg; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  // the bright window shine, top left
  const hx = x - r * 0.33, hy = y - r * 0.4, hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, r * 0.5);
  hg.addColorStop(0, 'rgba(255,255,255,1)'); hg.addColorStop(0.35, 'rgba(255,255,255,0.75)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hg; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  ctx.restore();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = shade(color, 0.3); ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, r - 0.75, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = alpha;
  if (label) {   // white with a dark outline, readable over the dark band
    let size = r * 0.9; ctx.font = `900 ${size}px ${FONT}`;
    while (size > 10 && ctx.measureText(label).width > r * 1.7) { size -= 2; ctx.font = `900 ${size}px ${FONT}`; }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size * 0.22); ctx.strokeStyle = 'rgba(6,18,31,0.9)';
    ctx.strokeText(label, x, y + 1); ctx.fillStyle = '#ffffff'; ctx.fillText(label, x, y + 1);
  }
  ctx.globalAlpha = 1;
}
function chipLabel(c) {
  const k = Math.round(c.mult * goldX(c) * c.charge * 10) / 10;
  if (c.charging) return String(c.charge.toFixed(1));
  if (k > 1) return 'x' + k;
  return c.golden ? '★' : '';
}
function kindColor(kind, i) { return kind === 'golden' ? C.gold : kind === 'charging' ? C.violet : CHIP_COLORS[i % CHIP_COLORS.length]; }
function kindLabel(kind) { return kind === 'golden' ? '★' : kind === 'charging' ? '1.0' : ''; }

function drawChips() {
  if (XMAS) drawChipSnow();
  for (const c of chips) {
    if (c.coal) { glowDot(c.x, c.y, BR + 1.5, '#8fd14a', 12); }
    drawChip(c.x, c.y, c.coal ? '#30333f' : c.color, chipLabel(c), Math.max(0, Math.min(1, c.fade)), c.rot || 0, BR, c.golden);
    if (c.grinch) { if (c.power && !c.landed) drawBadBadge(c); continue; }
    if (c.gift && c.power && !c.landed) { drawGiftBadge(c); continue; }
    if (c.star) { ctx.fillStyle = '#fff3a8'; ctx.strokeStyle = '#06121f'; ctx.lineWidth = 1.5; starPath(c.x + 12, c.y - 13, 8, 3.6); ctx.fill(); ctx.stroke(); }   // touched a Star Peg
  }
  if (state === 'play' || state === 'place') drawDropper();
  drawSleigh(); drawGrinchSleigh(); drawFly(); drawStroll();
}
// The dropper: a glass tube that slides along the rail at the top of the board
function drawDropper() {
  const x = aimX, top = DROP_Y - 34, bot = DROP_Y + 26, hw = BR + 7;
  const ready = dropReady(), loaded = canDrop();
  if (loaded) {
    const kind = freePlay ? 'normal' : stack[0];
    const col = kindColor(kind, chipNo);
    ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.setLineDash([4, 10]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, bot + 2); ctx.lineTo(x, PEG_TOP - 14); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    drawChip(x, DROP_Y, col, kindLabel(kind), 1, time, BR, kind === 'golden');
  } else if (ready) {   // the next chip sliding down into the tube
    const k = Math.min(1, (time - lastDrop) / DROP_GAP), kind = stack[0] || 'normal';
    drawChip(x, top + (DROP_Y - top) * k, kindColor(kind, chipNo), kindLabel(kind), 0.4 + 0.6 * k, time, BR, kind === 'golden');
  }
  // carriage on the rail
  rrect(x - hw - 8, top - 10, (hw + 8) * 2, 14, 7);
  ctx.fillStyle = ready ? C.gold : 'rgba(255,197,61,0.4)'; ctx.fill();
  if (XMAS) { ctx.globalAlpha = ready ? 1 : 0.5; candyStroke(5, XC.red, 9); ctx.globalAlpha = 1; }
  // glass tube
  rrect(x - hw, top, hw * 2, bot - top, 10);
  ctx.fillStyle = 'rgba(160,235,255,0.08)'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = ready ? 'rgba(190,245,255,0.75)' : 'rgba(190,245,255,0.3)'; ctx.stroke();
  if (XMAS) { ctx.globalAlpha = ready ? 0.95 : 0.4; candyStroke(4, XC.red, 9); ctx.globalAlpha = 1; }
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x - hw + 5, top + 6, 4, bot - top - 12);
  // mouth
  ctx.strokeStyle = ready ? C.teal : 'rgba(46,230,214,0.35)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x - hw - 4, bot); ctx.lineTo(x + hw + 4, bot); ctx.stroke();
}

const PEG_TYPE_FOR = { presentPeg: 'present', starPeg: 'star', startPegs: 'pink', goldRush: 'gold', bouncyPegs: 'bouncy', magnet: 'magnet', midasPeg: 'midas', midasTrio: 'midas', clonePeg: 'pink', clonePegs3: 'pink', goldPeg: 'gold', ringPeg: 'ring' };
function drawPlacement() {
  if (state !== 'place' || !placing) return;
  const pulse = 0.5 + 0.5 * Math.sin(time * 5);
  ctx.strokeStyle = `rgba(255,197,61,${0.25 + 0.3 * pulse})`; ctx.lineWidth = 2;
  for (const t of placeTargets()) {
    if (placing.place === 'slot') { rrect(t.x - SLOT_W / 2 + 6, DIV_TOP + 4, SLOT_W - 12, FLOOR - DIV_TOP - 8, 10); ctx.stroke(); }
    else if (placing.place === 'peg') { ctx.beginPath(); ctx.arc(t.x, t.y, 14, 0, Math.PI * 2); ctx.stroke(); }
  }
  const t = hoverTarget;
  if (!t) return;
  if (takesOff(placing.id, t)) {
    ctx.strokeStyle = '#ff6b7f'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(t.x - 14, t.y - 14); ctx.lineTo(t.x + 14, t.y + 14); ctx.moveTo(t.x + 14, t.y - 14); ctx.lineTo(t.x - 14, t.y + 14); ctx.stroke();
    text('REMOVE', t.x, t.y - 40, 22, '#ff6b7f', 'center', '900', 10);
  } else if (placing.place === 'hole') {
    const kind = wallKind(placing.id);
    drawStick({ kind, x1: t.x1, y1: t.y1, x2: t.x2, y2: t.y2, used: false, flash: 0.5 }, 0.85);
    ctx.strokeStyle = C.gold; ctx.lineWidth = 2;
    for (const [ex, ey] of [[t.x1, t.y1], [t.x2, t.y2]]) { ctx.beginPath(); ctx.arc(ex, ey, 14, 0, Math.PI * 2); ctx.stroke(); }
    if (t.stick) text('SWAP', t.x, t.y - 36, 22, C.gold, 'center', '900', 10);
  } else if (placing.place === 'peg') {
    const type = PEG_TYPE_FOR[placing.id];
    if (type) drawPeg({ ...t, type, base: type, used: false, flash: 0.6 });
    if (type && t.base !== 'normal') text('SWAP', t.x, t.y - 36, 22, C.gold, 'center', '900', 10);
    else if (!type) {   // removing (a peg card on a plain peg showed this X too, until 2026-12-17)
      ctx.strokeStyle = '#ff6b7f'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(t.x - 12, t.y - 12); ctx.lineTo(t.x + 12, t.y + 12); ctx.moveTo(t.x + 12, t.y - 12); ctx.lineTo(t.x - 12, t.y + 12); ctx.stroke();
    }
    ctx.strokeStyle = C.gold; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(t.x, t.y, 22, 0, Math.PI * 2); ctx.stroke();
  } else {
    rrect(t.x - SLOT_W / 2 + 4, DIV_TOP + 2, SLOT_W - 8, FLOOR - DIV_TOP - 4, 10);
    ctx.fillStyle = 'rgba(255,197,61,0.25)'; ctx.fill(); ctx.strokeStyle = C.gold; ctx.lineWidth = 3; ctx.stroke();
    const after = { ...t }; slotEffect(placing.id, after);
    const label = placing.id === 'warpPocket' || placing.id === 'warpPockets3' ? (t.warp ? `WARP ${5 * t.warp} → ${5 * (t.warp + 1)} A ROUND · +${t.warp + 1} EACH` : 'NEW WARP: 5 A ROUND') : placing.id === 'multPocket' ? (t.multP ? `+${2 * t.multP} → +${2 * (t.multP + 1)} MULT · ${MULT_CHIPS * (t.multP + 1)} CHIPS` : `+2 MULT · ${MULT_CHIPS} CHIPS A ROUND`) : money(t.v) + '  →  ' + money(after.v);
    ctx.font = `900 30px ${FONT}`;
    const half = ctx.measureText(label).width / 2 + 8;   // kept inside the board over the end pockets
    text(label, Math.max(L + half, Math.min(R - half, t.x)), DIV_TOP - 24, 30, C.gold, 'center', '900', 14);
  }
}

function drawFx() {
  for (const p of parts) {
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.fillStyle = p.color;
    if (p.spin) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.t * p.spin);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore();
    } else { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  for (const p of popups) {
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, p.t - 0.7) / 0.7);
    text(p.text, p.x, p.y - p.t * 60, p.size, p.color, 'center', '900', 18);
  }
  ctx.globalAlpha = 1;
  if (banner && state === 'play') {
    const t = banner.t, a = Math.min(1, t * 4) * Math.min(1, (2 - t) * 3), s = 1 + 0.15 * Math.max(0, 1 - t * 4);
    ctx.globalAlpha = Math.max(0, a);
    ctx.save(); ctx.translate(CX, 470); ctx.scale(s, s);
    const top = banner.pick ? -126 : -80;
    rrect(-330, top, 660, 80 - top, 30); ctx.fillStyle = 'rgba(4,13,23,0.85)'; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = banner.color; ctx.stroke();
    if (XMAS) { candyStroke(8, banner.color, 18); snowCap(-300, top - 2, 600, 12); }
    if (banner.pick) fitText(`${banner.won ? 'YOU WON' : 'YOU PICKED'}: ${banner.pick.toUpperCase()}`, 0, -90, 32, 610, C.pink, 'center', '900', 12);
    fitText(banner.text, 0, -18, 64, XMAS ? 570 : 2000, banner.color, 'center', '900', 24);
    fitText(banner.sub, 0, 44, 32, 620, '#ffffff', 'center', '700');
    ctx.restore(); ctx.globalAlpha = 1;
  }
}

// ---------- HUD ----------
const TX = 180, TUBE_T = 110, TUBE_B = 416, TUBE_SHOW = 6;   // shorter so Upgrades and On the Board both fit on the left (user, 2026-12-13; 6 chips since 2026-12-15)
const CHIPS_Y = TUBE_B + 12;   // the CHIPS count box under the tube
function drawLeft() {
  ctx.strokeStyle = 'rgba(180,240,255,0.25)'; ctx.lineWidth = 26; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(TX, TUBE_T + 10); ctx.quadraticCurveTo(TX, 40, CAB.l - 30, 40); ctx.stroke();
  ctx.lineCap = 'butt';
  if (XMAS) candyStroke(24, XC.red, 22);   // the pipe is the hook of a candy cane
  rrect(TX - 38, TUBE_T, 76, TUBE_B - TUBE_T, 38);
  ctx.fillStyle = 'rgba(120,220,255,0.07)'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(180,240,255,0.45)'; ctx.stroke();
  if (XMAS) candyStroke(6, XC.red, 16);
  // the chip stack: the next chip at the top of the tube, specials at the bottom
  const list = state === 'play' ? stack : Array(chipsPerLevel).fill('normal').concat(specials);   // between levels: the stack you'll get
  const shown = list.slice(0, TUBE_SHOW), n = list.length;
  shown.forEach((kind, j) => {
    const y = TUBE_B - 30 - (shown.length - 1 - j) * 48;
    drawChip(TX, y, kindColor(kind, chipNo + j), kindLabel(kind), 1, j * 0.7, 20, kind === 'golden');
  });
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(TX - 24, TUBE_T + 30, 8, TUBE_B - TUBE_T - 60);
  box(90, CHIPS_Y, 180, 92, null);
  text(freePlay ? '∞' : String(n), 180, CHIPS_Y + 36, 48, '#ffffff', 'center', '900', 14);
  text(n > TUBE_SHOW ? `CHIPS (${n - TUBE_SHOW} more)` : 'CHIPS', 180, CHIPS_Y + 76, n > TUBE_SHOW ? 17 : 22, C.teal, 'center', '800');
  const rows = keyRows(), rh = keyRowH(rows);
  drawUpgradeList(1052 - (60 + rows.length * rh) - 14);
  drawKey(rows, rh);
}
// The upgrades taken this run (moved from the right panel to the left, user 2026-12-13)
function drawUpgradeList(bottom) {   // a small box (user, 2026-12-13): last pick + up to 4, shrinks if On the Board is tall
  const x = 30, w = 270, top = UPG_TOP, h = bottom - top;   // fills the room down to On the Board (keyRowH keeps at least UPG_MIN)
  box(x, top, w, h, 'UPGRADES', C.pink);
  const list = Object.entries(taken);
  if (!list.length) text('none yet', x + w / 2, top + 92, 22, 'rgba(255,255,255,0.45)', 'center', '600');
  const lp = lastPick && list.length, y0 = top + (lp ? 84 : 54), max = Math.max(2, Math.floor((top + h - 14 - y0) / 25) + 1);
  if (lp) {
    fitText(`Last pick: ${lastPick}`, x + w / 2, top + 52, 19, w - 30, C.gold, 'center', '800');
    ctx.fillStyle = 'rgba(255,197,61,0.3)'; ctx.fillRect(x + 22, top + 66, w - 44, 2);
  }
  list.slice(0, list.length > max ? max - 1 : max).forEach(([id, n], i) => {
    fitText(upgradeById[id].name, x + 22, y0 + i * 25, 18, w - 80, 'rgba(255,255,255,0.85)', 'left', '600');
    text('x' + n, x + w - 22, y0 + i * 25, 18, C.gold, 'right', '800');
  });
  if (list.length > max) text(`and ${list.length - max + 1} more`, x + w / 2, y0 + (max - 1) * 25, 16, 'rgba(255,255,255,0.5)', 'center', '600');
}

// Key to the pieces: only what is on the board now
function keyRows() {
  const rows = [];
  const has = t => playPegs.some(p => p.type === t);
  const hasW = k => sticks.some(s => s.kind === k);
  if (has('gold')) rows.push(['gold', 'x2 the chip']);
  if (has('pink')) rows.push(['pink', 'clones the chip']);
  if (pegs.some(p => p.santa && !p.removed)) rows.push(['flake', 'lasts this level']);
  if (hasW('clone')) rows.push(['w:clone', 'clones the chip']);
  if (has('ring')) rows.push(['ring', '+' + money(RING_PTS)]);
  if (has('bouncy')) rows.push(['bouncy', 'flings, 5x points']);
  if (hasW('bouncy')) rows.push(['w:bouncy', 'flings, 5x points']);
  if (has('magnet')) rows.push(['magnet', 'pulls chips']);
  if (has('midas')) rows.push(['midas', '$1,000, x10 the chip']);
  if (has('present')) rows.push(['present', 'a gift each round']);
  if (has('star')) rows.push(['star', 'x2 in the pocket']);
  if (playPegs.some(p => p.coal)) rows.push(['coal', 'pocket taken away']);
  if (sticks.some(w => w.soot)) rows.push(['w:soot', 'pocket taken away']);
  if (slots.some(q => q.stolen)) rows.push(['loot', 'takes your points']);
  { const r = slots.find(q => q.robbed); if (r) rows.push(['loot', r.robbed > 1 ? 'hit him 2 times' : 'hit him once more']); }
  if (playPegs.some(p => p.nap)) rows.push(['nap', 'your stolen chip']);
  if (playPegs.some(p => p.ice)) rows.push(['ice', '2 hits to thaw']);
  if (hasW('guide')) rows.push(['w:guide', 'guides chips']);
  return rows;
}
// Room for both boxes (user, 2026-12-15: with every kind of piece on the board, On the Board covered Upgrades):
// the chip tube is shorter (6 chips), and a key that still doesn't fit gets tighter rows so Upgrades keeps at least UPG_MIN (title, last pick and one line).
const UPG_TOP = CHIPS_Y + 106, UPG_MIN = 130;
const keyRowH = rows => Math.min(30, Math.floor((1052 - 14 - UPG_TOP - UPG_MIN - 60) / Math.max(1, rows.length)));
function drawKey(rows, rh = 30) {
  const h = 60 + rows.length * rh;
  box(30, 1052 - h, 270, h, 'ON THE BOARD', C.gold);
  rows.forEach(([k, label], i) => {
    const y = 1052 - h + 64 + i * rh;
    if (k.startsWith('w:')) drawStick(demoStick(70, y, -0.5, k.slice(2), 20));
    else if (k === 'flake') drawFlake(70, y, 9);
    else if (k === 'loot') drawGrinch(70, y + 3, 0.24);
    else if (k === 'nap') drawNap(70, y, 0.8);
    else if (k === 'ice') drawIce(70, y, 2, 0, 0.8);
    else drawPeg({ x: 70, y, r: k === 'present' || k === 'star' ? 6 : PR, type: k, base: k, flash: 0, used: false, coal: k === 'coal' });
    text(label, 105, y, rh < 28 ? 19 : 21, 'rgba(255,255,255,0.85)', 'left', '600');
  });
}

function drawRight() {
  const x = 1640, w = 250;
  const lv = state === 'title' || state === 'hello' ? 1 : level;
  const showGoal = state === 'play' ? goal : state === 'title' || state === 'hello' ? goalFor(lv) : goalNow(lv);
  box(x, 100, w, 190, `${lvlName(lv)} GOAL`, XMAS ? XC.frost : C.gold);
  fitText(money(showGoal), x + w / 2, 170, 52, w - 30, '#ffffff', 'center', '900')   /* no glow on these numbers (user, 2026-12-23) */;
  const prog = state === 'play' && goal ? Math.min(1, roundScore / goal) : 0;
  rrect(x + 22, 222, w - 44, 26, 13); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
  if (prog > 0) {
    rrect(x + 22, 222, Math.max(26, (w - 44) * prog), 26, 13);
    ctx.fillStyle = state === 'play' && goalHit ? C.gold : C.teal; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12; ctx.fill(); ctx.shadowBlur = 0;
  }
  const hit = state === 'play' && goalHit;
  text(hit ? 'REACHED!' : Math.round(prog * 100) + '%', x + w / 2, 268, 20, hit ? C.gold : 'rgba(255,255,255,0.7)', 'center', '800');

  box(x, 310, w, 130, 'CASH', C.teal);
  fitText(money(state === 'play' ? roundScore : 0), x + w / 2, 390, 50, w - 30, '#ffffff', 'center', '900');

  box(x, 460, w, 150, 'ROUND MULTIPLIER', C.gold);
  const rm = state === 'play' ? roundMult : lvlOf(lv) * multBonus;
  fitText(times(rm), x + w / 2, 532, 58, w - 30, rm > 1 ? C.gold : '#ffffff', 'center', '900');
  const live = liveChips(), cm = live.length ? Math.max(...live.map(c => Math.round(c.mult * goldX(c) * c.charge * 10) / 10)) : 1;
  fitText(litMult > 1 && state === 'play' ? `chip ${times(cm)}  ·  pockets ${times(litMult)}` : `chip ${times(cm)}`, x + w / 2, 584, 20, w - 24, cm > 1 || (litMult > 1 && state === 'play') ? C.gold : 'rgba(255,255,255,0.55)', 'center', '700');

  box(x, 630, w, 130, 'RUN TOTAL', C.teal);
  fitText(money(total), x + w / 2, 692, 40, w - 30, '#ffffff', 'center', '900');
  fitText(`best ${money(best)}`, x + w / 2, 735, 20, w - 24, 'rgba(255,255,255,0.7)', 'center', '600');

  // STARTING KIT (user, 2026-12-17; was STARTING BONUS, then STARTING BOARD): this run's kit, which you place yourself
  box(x, 780, w, 196, XMAS ? 'YOUR PRESENT' : 'STARTING KIT', C.violet);
  if (XMAS) {
    const got = startGift && startGift.taken && state !== 'title' && state !== 'hello' ? startGift.u : null, px = x + w / 2;
    if (got) { ctx.save(); ctx.translate(px, 876); ctx.scale(0.72, 0.72); drawIcon(got, 0, 0); ctx.restore(); } else drawBigPresent(px, 878, 0.42, 0);
    fitText(got ? got.name : 'One to open every game', px, 950, 18, w - 26, got ? '#ffffff' : 'rgba(255,255,255,0.7)', 'center', '700');
  } else if (state === 'title') {
    text('?', x + w / 2, 862, 64, C.violet, 'center', '900', 14);
    fitText('A new kit every run', x + w / 2, 940, 18, w - 26, 'rgba(255,255,255,0.7)', 'center', '600');
  } else {
    const cx = x + w / 2, rows = [['clone', kit.clone, kit.clone > 1 ? 'clone walls' : 'clone wall'], ['peg', kit.pegs, kit.pegs > 1 ? 'clone pegs' : 'clone peg']];
    rows.forEach(([k, n, label], i) => {
      const y = 850 + i * 46;
      if (k === 'peg') drawPeg({ x: x + 46, y, r: PR, type: 'pink', base: 'pink', flash: 0, used: false });
      else drawStick(demoStick(x + 46, y, -0.5, k, 15));
      text(`${n}  ${label}`, x + 82, y + 1, 22, '#ffffff', 'left', '800');
    });
    fitText(state === 'place' && placing && placing.start ? 'Place them on the board' : 'Placed at the start of the run', cx, 950, 16, w - 26, 'rgba(255,255,255,0.7)', 'center', '600');
  }
  button('board', 'LEADERBOARD  (L)', x, 994, w - 62, 50, C.pink, state === 'play' || state === 'place', 22);
  button('settings', '⚙', x + w - 54, 994, 54, 50, '#9fb3c8', state === 'play' || state === 'place', 30);   // Settings (user, 2026-12-17)   // only clickable on the board itself, not under another screen   // replaced the "F free play" hint (user, 2026-12-12)
  if (!LITE) fitText(`F11 full screen · S sound${muted ? ' (off)' : ''} · O settings · C cards`, x + w / 2, 1062, 16, w + 10, XMAS ? 'rgba(14,42,80,0.95)' : 'rgba(255,255,255,0.45)', 'center', '600');
}

// ---------- Upgrade cards ----------
const CARD_W = 330, CARD_H = 460, CARD_GAP = 40, CARD_Y = 280;
const RR_W = 380, RR_H = 64, RR_Y = CARD_Y + CARD_H + 62, RR_X = CX - 220;   // NEW CARDS on the left, SPIN THE PERK WHEEL on the right
function cardX(i) { return CX - (3 * CARD_W + 2 * CARD_GAP) / 2 + i * (CARD_W + CARD_GAP); }
function cardAt(x, y) {
  for (let i = 0; i < offers.length; i++) if (x >= cardX(i) && x <= cardX(i) + CARD_W && y >= CARD_Y && y <= CARD_Y + CARD_H) return i;
  return -1;
}
function drawIcon(u, x, y) {
  if (u.id === 'gems25') { drawGemIcon(x, y - 14, 44); text('+25', x, y + 48, 34, '#ffffff', 'center', '900'); return; }
  const id = u.id;
  ctx.save();
  const scaleAt = k => { ctx.translate(x, y); ctx.scale(k, k); ctx.translate(-x, -y); };
  if (id === 'jackpotDrop') {
    rrect(x - 62, y - 52, 124, 104, 16); ctx.fillStyle = C.gold; ctx.fill();   // a little slot machine
    for (let k = -1; k <= 1; k++) { rrect(x + k * 38 - 16, y - 30, 32, 44, 6); ctx.fillStyle = '#06121f'; ctx.fill(); text('★', x + k * 38, y - 8, 22, C.gold, 'center', '900'); }
    fitText('JACKPOT', x, y + 36, 18, 110, '#06121f', 'center', '900');
    ctx.lineWidth = 6; ctx.strokeStyle = '#c9d6e8'; ctx.beginPath(); ctx.moveTo(x + 68, y + 10); ctx.lineTo(x + 78, y - 40); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + 78, y - 44, 9, 0, Math.PI * 2); ctx.fillStyle = '#e0303a'; ctx.fill();
  } else if (id === 'stealer') {
    rrect(x - 52, y - 34, 104, 76, 12); ctx.fillStyle = STEAL_RED; ctx.fill();
    fitText('-$', x, y + 4, 44, 92, '#ffffff', 'center', '900', 10);
  } else if (id === 'goldenStack') {
    drawChip(x - 22, y + 8, C.gold, '★', 1, time, 28, true); drawChip(x + 22, y - 8, C.gold, '★', 1, time + 1, 28, true);
  } else if (id === 'multSurge') {
    text('x5', x, y, 64, C.gold, 'center', '900', 22);
  } else if (id.startsWith('extraChip') || id === 'chips5') {
    const n = id === 'extraChip' ? 1 : id === 'chips5' ? 5 : +id.slice(-1), st = n > 3 ? 13 : 22;
    for (let k = 0; k < n; k++) drawChip(x - 14 + k * 4, y + 22 + (n > 3 ? 18 : 0) - k * st, CHIP_COLORS[k % CHIP_COLORS.length], '', 1, k, 22);
    text('+' + n, x + 46, y - 20, 38, C.gold, 'center', '900', 12);
  } else if (id === 'santaSleigh') {
    drawSleighBody(x - 2, y + 22, 1.12);
  } else if (id === 'goldenChip') {
    drawChip(x, y, C.gold, '★', 1, time, 34, true);
  } else if (id === 'chargingChip') {
    drawChip(x, y, C.violet, '1.5', 1, time, 34);
    text('⚡', x + 40, y - 30, 30, C.gold, 'center', '900', 10);
  } else if (PEG_TYPE_FOR[id]) {
    if (id === 'clonePegs3') { scaleAt(2.2); [[-16, 6], [0, -10], [16, 6]].forEach(([dx, dy]) => drawPeg({ x: x + dx, y: y + dy, r: PR, type: 'pink', base: 'x', flash: 0, used: false })); }
    else if (id === 'bouncyPegs') { scaleAt(2.4); drawPeg({ x: x - 12, y, r: PR, type: 'bouncy', base: 'x', flash: 0 }); drawPeg({ x: x + 12, y: y - 6, r: PR, type: 'bouncy', base: 'x', flash: 0 }); }
    else { scaleAt(3); drawPeg({ x, y, r: PR, type: PEG_TYPE_FOR[id], base: id === 'goldPeg' ? 'gold' : 'x', flash: 0, used: false }); }
  } else if (id === 'removePeg' || id === 'removePegs') {
    const n = id === 'removePeg' ? 1 : 3;
    for (let k = 0; k < n; k++) {
      const px = x + (k - (n - 1) / 2) * 34, py = y + (k % 2 ? -10 : 8);
      if (XMAS) drawXmasPeg({ x: px, y: py, r: 11, row: k }); else { ctx.fillStyle = '#cfe4f2'; ctx.beginPath(); ctx.arc(px, py, 10, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = '#ff6b7f'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(px - 13, py - 13); ctx.lineTo(px + 13, py + 13); ctx.moveTo(px + 13, py - 13); ctx.lineTo(px - 13, py + 13); ctx.stroke();
    }
  } else if (u.place === 'hole') {
    const kind = wallKind(id);
    const n = u.count || 1;
    scaleAt(1.6);
    if (id === 'guideWall') {   // add one, or take one away
      drawStick(demoStick(x - 18, y, -0.9, 'guide', 18));
      ctx.globalAlpha = 0.45; drawStick(demoStick(x + 18, y, -0.9, 'clone', 18)); ctx.globalAlpha = 1;
      const rx = x + 18;
      ctx.strokeStyle = '#ff6b7f'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(rx - 11, y - 11); ctx.lineTo(rx + 11, y + 11); ctx.moveTo(rx + 11, y - 11); ctx.lineTo(rx - 11, y + 11); ctx.stroke();
    } else for (let k = 0; k < n; k++) drawStick(demoStick(x + (k - (n - 1) / 2) * 22, y, -0.9, kind, n > 1 ? 16 : 24));
    if (kind === 'clone') { drawChip(x - 22, y + 10, C.teal, '', 0.9, 0, 8); drawChip(x + 22, y - 10, C.teal, '', 0.9, 0, 8); }
  } else if (id === 'lumpCoal') {
    drawGrinch(x, y + 6, 0.98); drawCoalLump(x + 50, y + 46, 1.5);
  } else if (id === 'sootWall') {
    drawGrinch(x, y + 2, 0.95); drawSootWall({ x1: x + 6, y1: y + 56, x2: x + 60, y2: y + 20 });
  } else if (id === 'stolenPocket') {
    ctx.fillStyle = '#3f6b1c'; rrect(x - 52, y + 24, 104, 34, 8); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#8fd14a'; ctx.stroke(); text('STOLEN', x, y + 42, 22, '#ffffff', 'center', '900');
    drawGrinch(x - 12, y - 8, 0.72); drawLoot(x + 38, y + 8, 1.05);
  } else if (id.endsWith('Ball') && BAD_BALLS[id.slice(0, -4)]) {
    const kind = id.slice(0, -4); drawChip(x, y + 2, '#4f8424', '', 1, 0, 40);
    ctx.fillStyle = '#06121f'; ctx.strokeStyle = '#8fd14a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + 36, y - 32, 25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (kind === 'coal') drawCoalLump(x + 36, y - 32, 1.25); else if (kind === 'ice') drawFlake(x + 36, y - 32, 16); else if (kind === 'thief') drawLoot(x + 36, y - 30, 1.05);
    else drawSootWall({ x1: x + 25, y1: y - 24, x2: x + 47, y2: y - 40 });
  } else if (id === 'pickpocket') {
    drawGrinch(x - 8, y + 6, 0.9); drawLoot(x + 46, y + 42, 1.25);
  } else if (id === 'chipnap') {
    drawGrinch(x - 8, y + 6, 0.9); drawNap(x + 46, y + 42, 1.35);
  } else if (id === 'grinchSleigh') {
    drawGrinch(x - 8, y + 6, 0.9); ctx.fillStyle = '#cfe4f2'; ctx.beginPath(); ctx.arc(x + 46, y + 42, 10, 0, Math.PI * 2); ctx.fill(); drawIce(x + 46, y + 42, 1, 0, 1.4);
  } else if (id === 'bigHeart') {
    drawGrinch(x - 8, y + 6, 0.9); drawHeart(x + 42, y + 38, 1.6 + 0.15 * Math.sin(time * 6));
  } else if (id === 'pocketPresent') {
    drawPresent(x, y - 14, 1.9);
    fitText(state === 'cards' || state === 'news' ? '+$' : '+' + shortMoney(pocketAmt(u)), x, y + 44, 30, 116, '#ffffff', 'center', '900', 10);
  } else if (u.place === 'slot') {
    rrect(x - 52, y - 34, 104, 76, 12);
    const warpy = id === 'warpPocket' || id === 'warpPockets3';
    ctx.fillStyle = warpy ? '#2a1850' : slotColor(u.bonus ? 0 : id === 'multPocket' ? 100000 : 5000); ctx.fill();
    if (warpy) {
      if (id === 'warpPockets3') text('x3', x + 40, y - 40, 30, C.gold, 'center', '900', 10);
      for (let k = 0; k < 3; k++) { ctx.strokeStyle = `rgba(176,125,255,${0.9 - k * 0.25})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y + 4, 38 - k * 11, 16 - k * 4, 0, time * 3 + k, time * 3 + k + 4.5); ctx.stroke(); }
    } else {
      const label = u.bonus ? '+' + shortMoney(pocketAmt(u)) : id === 'slotBoost' ? 'x1.5' : id === 'doubleSlot' ? 'x2' : id === 'jackpotPocket' ? 'x5' : '+2x';
      fitText(label, x, y + 4, 38, 92, u.bonus ? '#ffffff' : '#06121f', 'center', '900', 10);
    }
  } else if (id === 'bigBoard') {
    // one small pocket growing into one big glowing one (user, 2026-12-12: the old row of pockets looked like Bonanza's)
    rrect(x - 64, y - 6, 34, 40, 6); ctx.fillStyle = '#5b6f8f'; ctx.fill();
    fitText('$10K', x - 47, y + 14, 15, 30, '#ffffff', 'center', '900');
    ctx.fillStyle = C.gold; ctx.beginPath(); ctx.moveTo(x - 24, y + 6); ctx.lineTo(x - 10, y + 6); ctx.lineTo(x - 10, y - 2); ctx.lineTo(x + 2, y + 14); ctx.lineTo(x - 10, y + 30); ctx.lineTo(x - 10, y + 22); ctx.lineTo(x - 24, y + 22); ctx.fill();
    rrect(x + 6, y - 42, 60, 82, 10); ctx.fillStyle = '#2fd47f'; ctx.shadowColor = '#2fd47f'; ctx.shadowBlur = 22; ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    fitText('$100K', x + 36, y - 6, 22, 54, '#06121f', 'center', '900');
    fitText('x10', x + 36, y + 22, 20, 54, '#06121f', 'center', '900');
  } else if (id === 'secondLife') {
    drawChip(x - 16, y + 10, CHIP_COLORS[0], '', 1, 0, 28); drawChip(x + 16, y - 6, CHIP_COLORS[0], '', 1, 1, 28);
    text('+1', x + 46, y - 30, 38, C.gold, 'center', '900', 12);
  } else if (id === 'gemRefill') {
    ctx.beginPath(); ctx.moveTo(x, y - 40); ctx.lineTo(x + 34, y - 12); ctx.lineTo(x, y + 36); ctx.lineTo(x - 34, y - 12); ctx.closePath();
    ctx.fillStyle = '#3fd8ff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    fitText('+250', x, y + 2, 22, 60, '#06121f', 'center', '900');
  } else if (id === 'goldRush') {
    [[-34, 14], [0, -16], [34, 14]].forEach(([dx, dy]) => drawPeg({ x: x + dx, y: y + dy, r: 11, type: 'gold', base: 'x', flash: 0 }));
  } else if (XMAS && id === 'bonanza') {
    drawStocking(x - 14, y, 1.45); text('$', x + 34, y - 20, 44, C.gold, 'center', '900', 14);
  } else if (XMAS && id === 'megaBonanza') {
    drawSack(x, y + 4, 1.35);
  } else if (id === 'bonanza' || id === 'megaBonanza') {
    for (let k = 0; k < 5; k++) { rrect(x - 62 + k * 25, y + 4, 22, 34, 5); ctx.fillStyle = slotColor([1000, 10000, 100000, 10000, 1000][k]); ctx.fill(); }
    text(id === 'megaBonanza' ? '$$' : '$', x, y - 22, 48, C.gold, 'center', '900', 16);   // user, 2026-12-12: one $ for Bonanza, two for Mega, no +
  }
  ctx.restore();
}
// ---------- The Grinch and his coal, at Christmas (user, 2026-12-23) ----------
// Lump of Coal hides in some of the presents. Opened, it can't be given back: next round he turns a plain peg to coal (COAL_PEGS).
// A chip that touches one goes black, and the pocket it lands in is taken away instead of paid (see land()).
const COAL_PEGS = 1;   // was 3 (user, 2026-12-23: too harsh)
const COAL = { id: 'lumpCoal', r: 0, name: 'Lump of Coal', desc: 'A peg turns to coal. Chips that hit it go black and lose their pocket\'s money.' };
// His other tricks (user, 2026-12-24): the present hides one at random, never the same one twice in a row. Each can be beaten.
// Pickpocket: robs one of the 3 best pockets. The first chip in it pays nothing, the second makes him drop the loot: x2, and the pocket is yours again.
// Chip Thief: one chip is hidden behind a peg; hit it to win it back with a bonus chip. Grinch's Sleigh: 3 snowballs, each freezing
// a peg (one with a power, if there is one) and the two beside it; a frozen peg does nothing until its second hit.
// Santa's gift balls beat them all: they smash coal, thaw pegs at once and chase him out of a pocket.
// Big Heart (rare): he gives back what he took this game (at least a quarter of the next goal), and his present becomes a card.
const PICKPOCKET = { id: 'pickpocket', r: 0, name: 'Pickpocket', desc: 'He robs one of your best pockets. Hit him twice and the loot pays double.' };
const CHIPNAP = { id: 'chipnap', r: 0, name: 'Chip Thief', desc: 'He hides one of your chips behind a peg. Hit it to win it back, plus one more.' };
const GSLEIGH = { id: 'grinchSleigh', r: 0, name: "Grinch's Sleigh", desc: 'He drops 3 snowballs that freeze your pegs. The second hit thaws one.' };
const HEART = { id: 'bigHeart', r: 0, name: 'A Change of Heart', desc: 'He gives back what he took, and you still get a present.' };
// Soot Wall hides in the presents too, once there is a wall on the board (user, 2026-12-24). The rest are cards to look up only: what he does
// in the Death Match, on his walk and from his sleigh.
const SOOTW = { id: 'sootWall', r: 0, name: 'Soot Wall', desc: 'One of your walls turns to soot. Chips that hit it go black and lose points.' };
const DM_TRICKS = [
  { id: 'stolenPocket', r: 0, name: 'Stolen Pocket', desc: 'He takes a pocket for the round. Chips that land there take money off your score.' },
  { id: 'coalBall', r: 0, name: 'Coal Ball', desc: 'Dropped from his sleigh. The first peg it hits turns to coal.' },
  { id: 'sootBall', r: 0, name: 'Soot Ball', desc: 'Dropped from his sleigh. The first wall it hits turns to soot.' },
  { id: 'iceBall', r: 0, name: 'Ice Ball', desc: 'Dropped from his sleigh. Freezes the first peg it hits and two beside it.' },
  { id: 'thiefBall', r: 0, name: 'Thief Ball', desc: 'From his sleigh. Steals the pocket it lands in, so it costs you points.' }];
const TRICKS = [COAL, PICKPOCKET, CHIPNAP, GSLEIGH, SOOTW], HEART_ODDS = 0.15;
const isTrick = u => u === HEART || TRICKS.includes(u);
let trickNext = null, trick = null, lastTrick = null, coalAt = {}, grin = null;   // coalAt: the one round he shows up in, per level; trickNext: for the coming round; trick: this round's; grin: he pops up to laugh
let grinTook = 0, heartCash = 0;   // what he has taken this game; what he gives back at the start of the next round
const heartAmt = () => Math.max(grinTook, tidy3(goalNow(level) * 0.25));
// One random round in each level (user, 2026-12-23: not every round): he pops up beside the presents and one hides his trick
function hideCoal() {
  const lv = lvlOf(level);
  if (!coalAt[lv]) coalAt[lv] = lv === 1 ? 2 + ((Math.random() * 3) | 0) : 1 + ((Math.random() * 4) | 0);   // no presents come before round 1 of level 1
  if (rndOf(level) !== coalAt[lv]) return;
  offers[(Math.random() * offers.length) | 0] = Math.random() < HEART_ODDS ? HEART : anyTrick(); sfx.grinch(5);
}
const anyTrick = () => { const list = TRICKS.filter(u => u !== lastTrick && (u !== SOOTW || sticks.length)); return list[(Math.random() * list.length) | 0]; };
// In rounds 2 to 10 he also comes out by himself, whatever was in the present (user, 2026-12-25: the first 10 rounds a little harder, a lot
// more of the Grinch). Not after a Change of Heart. It costs no card, and the bot passes round 10 in about 20% of games (25% before).
const HIS_ROUNDS = 10;
function dropIn() {
  if (trickNext || heartCash || level < 2 || level > HIS_ROUNDS) return false;
  trickNext = lastTrick = anyTrick(); return true;
}
const TRICK_SAYS = { sootWall: 'Dodge the soot wall: a black chip loses its pocket\'s money', lumpCoal: `Dodge the coal peg: a black chip loses its pocket's money`, pickpocket: 'He is after a pocket! Hit him twice and the loot pays double',
  chipnap: 'He hid one of your chips! Hit the glowing peg to win it back, plus one more', grinchSleigh: 'Here come snowballs! Hit a frozen peg twice to thaw it' };
function takeTrick(u) {
  headNote = '';
  if (u === HEART) { heartCash += heartAmt(); grinTook = 0; hisGift(1); pres.heart = true; return; }
  trickNext = lastTrick = u; lastPick = u.name;
  if (nextRound()) return;
  banner = { text: 'THE GRINCH IS HERE!', sub: TRICK_SAYS[u.id], t: -0.6, color: '#8fd14a' };
  grin = { x: CX, y: 300, t: -0.9, k: 1.1, amt: 0 }; sfx.grinch(7);
}
function clearTricks() { trick = null; for (const p of pegs) { p.coal = false; p.nap = null; p.ice = 0; } for (const s of slots || []) { s.robbed = 0; s.stolen = false; } for (const w of sticks) w.soot = false; }
const trickPegs = (r0, r1) => shuffle(playPegs.filter(p => p.type === 'normal' && !p.removed && !p.santa && p.row >= r0 && p.row <= r1));
// Every Death Match round at Christmas (user, 2026-12-24): before the first chip he walks out onto the board. Either he steals a pocket
// (chips there pay him: the money comes off your score), or he throws 2 balls, each turning a placed peg into coal or a placed wall
// into soot. Both turn chips black. What was there works again next round. Santa's gift balls clean up all of it, and the
// Grinch Trap catches him once a game.
const WALK_V = 560, WALK_WAIT = 0.4, HIS_BALLS = 2, FLY_BALLS = 3;   // thrown on his walk (was 3: those rounds were won only 18% of the time; user, 2026-12-24); dropped from his sleigh
let dmSays = null;   // his banner for this round; the wheel's prize goes on top of it
const strolling = () => !!trick && trick.id === 'stroll' && !trick.done;   // no chips until he has finished
const walkX = () => L - 70 + Math.max(0, trick.t - WALK_WAIT) * WALK_V;
function dmGrinch() {
  if (trapSet()) { trapUsed = true; dmSays = { text: 'YOU CAUGHT THE GRINCH!', sub: 'Your Grinch Trap cancelled his trick', color: '#ffe9a0' }; sfx.trap(); return; }
  const free = slots.filter(q => q.v > 0 && !q.steal && !q.warp), pocket = free.length && Math.random() < 0.5;
  trick = { id: 'stroll', t: 0, balls: [], aims: [] };
  if (pocket) trick.slot = free[(Math.random() * free.length) | 0];
  else {   // your own pieces first, plain pegs only if there aren't enough; never two next to each other
    const mine = shuffle(sticks.map(w => ({ w, x: w.x, y: w.y })).concat(playPegs.filter(q => !q.removed && q.base !== 'normal').map(q => ({ p: q, x: q.x, y: q.y }))));
    const plain = trickPegs(2, 10).map(q => ({ p: q, x: q.x, y: q.y }));
    for (const q of mine.concat(plain)) if (trick.aims.length < HIS_BALLS && trick.aims.every(o => Math.hypot(o.x - q.x, o.y - q.y) > 100)) trick.aims.push(q);
    trick.aims.sort((q, o) => q.x - o.x);
  }
  dmSays = { text: 'THE GRINCH IS HERE!', sub: pocket ? 'He is stealing a pocket! Chips that land there cost you points' : 'Coal and soot turn chips black, and black chips cost you points', color: '#8fd14a' };
  sfx.grinch(7);
}
function stepStroll(dt) {
  const x = walkX();
  if (trick.slot && !trick.slot.stolen && !trick.took && x >= slotMid(trick.slot)) {
    trick.took = true; trick.slot.stolen = true; trick.slot.flash = 1; burst(slotMid(trick.slot), FLOOR - 40, '#8fd14a', 30, 400);
    popups.push({ x: Math.max(L + 90, Math.min(R - 90, slotMid(trick.slot))), y: DIV_TOP - 30, text: 'MINE! HA HA!', color: '#b9e87c', size: 34, t: 0 }); sfx.grinch(4);
  }
  while (trick.aims.length && x >= trick.aims[0].x) { const q = trick.aims.shift(); trick.balls.push({ q, y: 170, v: 60 }); }
  for (const o of trick.balls) {
    o.v += 1500 * dt; o.y += o.v * dt; if (o.y < o.q.y - 8) continue;
    o.hit = true; const q = o.q;
    if (q.w) { q.w.soot = true; q.w.flash = 1; } else { q.p.coal = true; q.p.flash = 1; }
    burst(q.x, q.y, '#2a2d36', 34, 420); burst(q.x, q.y, '#8fd14a', 10, 300); sfx.coal();
  }
  trick.balls = trick.balls.filter(o => !o.hit);
  if (!trick.aims.length && !trick.balls.length && (trick.slot ? trick.took : x > L)) trick.done = true;   // he keeps walking, but you can drop
}
function drawStroll() {
  if (!trick || trick.id !== 'stroll' || state !== 'play') return;
  const x = walkX(); if (x > R + 90) return;
  ctx.save(); cabinetPath(0); ctx.clip();
  for (const o of trick.balls) { ctx.fillStyle = '#15161c'; ctx.strokeStyle = '#8fd14a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(o.q.x, o.y, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  const step = Math.abs(Math.sin(trick.t * 11));
  ctx.translate(x, (trick.slot ? FLOOR - 4 : 232) - 9 * step); ctx.rotate(Math.sin(trick.t * 11) * 0.06);
  drawGrinchFull(0, 0, trick.slot ? 0.4 : 0.35); ctx.restore();
}
// And in every Death Match round he flies over in his own sleigh too, from the right, once Santa has left (user, 2026-12-24): 3 balls, each
// with a random trick that works once. They pay nothing and are never cloned, and the round doesn't wait for him.
const BAD_BALLS = { coal: { w: 30, name: 'COAL BALL' }, soot: { w: 30, name: 'SOOT BALL' }, ice: { w: 20, name: 'ICE BALL' }, thief: { w: 20, name: 'THIEF BALL' } };
let gFly = null;
const flyX = () => R + 300 - (gFly.t - SLEIGH_WAIT) * 480;
const newFly = () => ({ t: 0, sung: false, drops: Array.from({ length: FLY_BALLS }, () => L + BR + Math.random() * (R - L - 2 * BR)).sort((a, b) => b - a) });
function badBall(x, y, kind) {
  if (!kind) { let r = Math.random() * 100; kind = Object.keys(BAD_BALLS).find(k => (r -= BAD_BALLS[k].w) < 0) || 'coal'; }
  const b = makeChip(x, y, 'normal'); b.grinch = kind; b.power = 1; b.color = '#4f8424';
  popups.push({ x: Math.max(L + 90, Math.min(R - 90, x)), y: y + 44, text: BAD_BALLS[kind].name, color: '#b9e87c', size: 24, t: 0 });
  return b;
}
function stepFly(dt) {
  if (!gFly || state !== 'play' || !chipsDropped || (sleigh && (sleigh.drops.length || sleighX() < R + 60))) return;
  gFly.t += dt; if (gFly.t < SLEIGH_WAIT) return;
  if (!gFly.sung) { gFly.sung = true; sfx.grinch(5); }
  while (gFly.drops.length && flyX() <= gFly.drops[0] && liveChips().length < MAX_LIVE) { const c = badBall(gFly.drops.shift(), DROP_Y + 20); chips.push(c); burst(c.x, c.y, '#8fd14a', 14, 240); }
}
function badPeg(p, b) {   // one of his balls hits a peg
  if (!b.power || p.coal || p.ice) return;
  if (b.grinch === 'coal') { b.power = 0; p.coal = true; p.flash = 1; burst(p.x, p.y, '#2a2d36', 34, 420); giftPop(p, 'COAL!', '#b9e87c'); sfx.coal(); }
  else if (b.grinch === 'ice') { b.power = 0; freeze(p); giftPop(p, 'FROZEN!', '#bfeaff'); }
}
function badWall(w, b) {
  if (!b.power || b.grinch !== 'soot' || w.soot) return;
  b.power = 0; w.soot = true; w.flash = 1; burst(w.x, w.y, '#2a2d36', 34, 420); giftPop(w, 'SOOT!', '#b9e87c'); sfx.coal();
}
function badLand(b, s) {
  b.landed = true; if (!b.power || b.grinch !== 'thief' || s.stolen || s.steal || s.warp || !(s.v > 0)) return;
  b.power = 0; s.stolen = true; popups.push({ x: Math.max(L + 90, Math.min(R - 90, slotMid(s))), y: DIV_TOP - 30, text: 'MINE! HA HA!', color: '#b9e87c', size: 34, t: 0 }); sfx.grinch(4);
}
function drawBadBadge(c) {
  const x = c.x + 14, y = c.y - 14; ctx.fillStyle = '#06121f'; ctx.strokeStyle = '#8fd14a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (c.grinch === 'coal') drawCoalLump(x, y, 0.55); else if (c.grinch === 'ice') drawFlake(x, y, 7); else if (c.grinch === 'thief') drawLoot(x, y + 1, 0.5);
  else { ctx.lineCap = 'round'; for (const [w, col] of [[6, '#8fd14a'], [4, '#15161c']]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x - 5, y + 4); ctx.lineTo(x + 5, y - 4); ctx.stroke(); } ctx.lineCap = 'butt'; }
}
function hitSoot(w, b) {   // Santa's gift balls clean it; every other chip goes black
  if (b.gift) { w.soot = false; w.flash = 1; burst(w.x, w.y, '#ffffff', 30, 420); giftPop(w, 'SOOT CLEANED!', '#b9e87c'); sfx.star(); return; }
  hitCoal(w, b, 'SOOT!');
}
function layTrick() {   // from startLevel, once the stack is ready
  clearTricks(); let u = trickNext; trickNext = null; if (!u) return;
  if ((u === CHIPNAP && stack.length < 2) || (u === SOOTW && !sticks.length)) u = COAL;
  trick = { id: u.id, t: 0 };
  if (u === COAL) for (const p of trickPegs(2, 10).slice(0, COAL_PEGS)) { p.coal = true; p.flash = 1; }
  if (u === SOOTW) { const w = sticks[(Math.random() * sticks.length) | 0]; w.soot = true; w.flash = 1; }
  if (u === PICKPOCKET) { const top = slots.filter(q => !q.steal && !q.warp).sort((a, b) => b.v - a.v).slice(0, 3); trick.slot = top[(Math.random() * top.length) | 0]; if (!trick.slot) trick = null; }
  if (u === CHIPNAP) {
    const p = trickPegs(3, 9)[0], i = Math.max(0, stack.lastIndexOf('normal')); if (!p) { trick = null; return; }
    p.nap = stack.splice(i, 1)[0]; p.flash = 1; chipsLeft = stack.length;
  }
}
const TRICK_WAIT = 1, robberX = () => L - 50 + (trick.t - TRICK_WAIT) * 620, gSleighX = () => R + 300 - (trick.t - TRICK_WAIT) * 480;
const slotMid = q => L + (slots.indexOf(q) + 0.5) * SLOT_W;
function stepTrick(dt) {
  if (!trick || state !== 'play') return;
  if (trick.id === 'stroll') { trick.t += dt; stepStroll(dt); return; }
  trick.t += dt; if (trick.t < TRICK_WAIT) return;
  if (trick.id === 'pickpocket' && !trick.done && robberX() >= slotMid(trick.slot)) {
    trick.done = true; trick.slot.robbed = 2; trick.hitAt = -9; burst(slotMid(trick.slot), FLOOR - 40, C.gold, 26, 380);
    popups.push({ x: Math.max(L + 90, Math.min(R - 90, slotMid(trick.slot))), y: DIV_TOP - 30, text: 'MINE! HA HA!', color: '#b9e87c', size: 34, t: 0 }); sfx.grinch(4);
  }
  if (trick.id === 'grinchSleigh') {
    if (!trick.aims) {   // powers first, then plain pegs, well apart from each other
      const ok = playPegs.filter(p => !p.removed && p.row >= 1 && p.row <= 10), aims = [];
      for (const p of shuffle(ok.filter(q => q.type !== 'normal' && q.type !== 'ring')).concat(shuffle(ok.slice()))) if (aims.length < 3 && aims.every(q => Math.hypot(q.x - p.x, q.y - p.y) > 190)) aims.push(p);
      trick.aims = aims.sort((a, b) => b.x - a.x); trick.balls = []; sfx.grinch(5);
    }
    while (trick.aims.length && gSleighX() <= trick.aims[0].x) { const p = trick.aims.shift(); trick.balls.push({ p, x: p.x, y: 205, v: 60 }); }
    for (const q of trick.balls) { q.v += 1100 * dt; q.y += q.v * dt; if (q.y >= q.p.y - 10) { q.hit = true; freeze(q.p); } }
    trick.balls = trick.balls.filter(q => !q.hit);
  }
}
function freeze(p) {
  const near = playPegs.filter(q => !q.removed && q !== p).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, 2);
  for (const q of [p, ...near]) { q.ice = 2; q.flash = 1; burst(q.x, q.y, '#dff4ff', 16, 300); }
  sfx.ice();
}
function iceHit(p, b, vn) {   // true: the ice took the hit
  if (b.gift) { p.ice = 0; burst(p.x, p.y, '#dff4ff', 30, 460); giftPop(p, 'THAWED!', '#bfeaff'); sfx.ice(); return false; }
  if (vn <= 40) return true;
  p.ice--; burst(p.x, p.y, '#dff4ff', p.ice ? 8 : 26, p.ice ? 220 : 420); sfx.ice();
  return p.ice > 0;
}
function winBack(p) {
  const kind = p.nap; p.nap = null; if (freePlay) return;
  stack.unshift(kind, 'normal'); chipsLeft = stack.length;
  burst(p.x, p.y, '#8fd14a', 20, 420); burst(p.x, p.y, C.gold, 20, 420); giftPop(p, 'GOT IT BACK! +2 CHIPS', '#ffffff'); sfx.star();
}
// a chip lands in the pocket he robbed. 0: it pays nothing; 2: he drops the loot
function robberHit(b, s, cx, pts) {
  const px = Math.max(L + 110, Math.min(R - 110, cx)); trick.hitAt = time;
  if (s.robbed > 1 && !b.gift) {
    s.robbed--; grinTook += pts; trick.lost = pts; lightPocket(s); burst(cx, FLOOR - 50, '#8fd14a', 20, 380);
    popups.push({ x: px, y: DIV_TOP - 30, text: 'OUCH! ONE MORE HIT!', color: '#b9e87c', size: 32, t: 0 }); sfx.coal(); return 0;
  }
  s.robbed = 0; grinTook = Math.max(0, grinTook - (trick.lost || 0)); trick.gone = time; burst(cx, FLOOR - 50, C.gold, 50, 560);
  popups.push({ x: px, y: DIV_TOP - 30, text: 'HE DROPPED THE LOOT! x2', color: C.gold, size: 34, t: 0 }); sfx.star(); return 2;
}
function drawRobber() {   // sneaking along the pockets, sitting in the one he robbed, then tossed out
  for (const s of slots) if (s.stolen) { drawGrinch(slotMid(s) - 12, FLOOR - 40, 0.5); drawLoot(slotMid(s) + 30, FLOOR - 24, 0.85); }
  if (!trick || trick.id !== 'pickpocket' || trick.t < TRICK_WAIT || state === 'upgrade') return;
  const end = slotMid(trick.slot);
  if (trick.gone !== undefined) {
    const q = time - trick.gone; if (q > 0.9) return;
    ctx.save(); ctx.globalAlpha = 1 - q / 0.9; ctx.translate(end + 90 * q, FLOOR - 42 - 330 * q + 420 * q * q); ctx.rotate(q * 5); drawGrinch(0, 0, 0.55, true); ctx.restore(); return;
  }
  const x = trick.done ? end : robberX(), hurt = trick.done && time - trick.hitAt < 0.5;
  drawGrinch(x - 10 + (hurt ? Math.sin(time * 60) * 5 : 0), FLOOR - 36 - (trick.done ? 0 : Math.abs(Math.sin(trick.t * 14)) * 9), 0.55, hurt);
  if (trick.done) drawLoot(x + 30, FLOOR - 22, 0.95);
}
function drawGrinchSleigh() {   // right to left, so it never looks like Santa's
  if (!trick || trick.id !== 'grinchSleigh' || state !== 'play' || trick.t < TRICK_WAIT) return;
  for (const q of trick.balls || []) { ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#9fdcff'; ctx.shadowBlur = 16; ctx.beginPath(); ctx.arc(q.x, q.y, 14, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(120,180,220,0.4)'; ctx.beginPath(); ctx.arc(q.x + 3, q.y + 4, 8, 0, Math.PI * 2); ctx.fill(); }
  drawHisSleigh(gSleighX());
}
function drawFly() { if (gFly && state === 'play' && gFly.t >= SLEIGH_WAIT) drawHisSleigh(flyX()); }
function drawHisSleigh(x) {
  if (x < L - 330) return;
  const y = 186 + Math.sin(time * 3.4) * 7;
  ctx.save(); cabinetPath(0); ctx.clip(); ctx.translate(x, y); ctx.scale(-1, 1);
  ctx.strokeStyle = 'rgba(185,232,124,0.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(44, -4); ctx.lineTo(140, -8); ctx.stroke();
  drawReindeer(135, Math.sin(time * 5) * 3, 0.95, 0, false);
  drawGrinch(-4, -26, 0.62);
  ctx.beginPath(); ctx.moveTo(-52, -18); ctx.quadraticCurveTo(-48, 22, -20, 24); ctx.lineTo(34, 24); ctx.quadraticCurveTo(56, 16, 54, -10); ctx.quadraticCurveTo(36, 4, 20, 0); ctx.lineTo(-28, 0); ctx.quadraticCurveTo(-40, -2, -52, -18); ctx.closePath();
  ctx.fillStyle = '#4b2a63'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#8fd14a'; ctx.stroke();
  ctx.lineWidth = 4; ctx.strokeStyle = '#c9ced8'; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-46, 36); ctx.lineTo(48, 36); ctx.quadraticCurveTo(66, 36, 64, 22); ctx.moveTo(-26, 25); ctx.lineTo(-26, 36); ctx.moveTo(30, 25); ctx.lineTo(30, 36); ctx.stroke(); ctx.lineCap = 'butt';
  ctx.fillStyle = '#ffffff'; for (const [a, b] of [[-44, -14], [-34, -22], [-26, -13]]) { ctx.beginPath(); ctx.arc(a, b, 9, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
function drawLoot(x, y, k = 1) {   // a bag of money
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.lineWidth = 2; ctx.strokeStyle = '#4d3213';
  ctx.beginPath(); ctx.moveTo(-6, -11); ctx.quadraticCurveTo(-19, 2, -15, 13); ctx.quadraticCurveTo(0, 20, 15, 13); ctx.quadraticCurveTo(19, 2, 6, -11); ctx.lineTo(10, -19); ctx.lineTo(-10, -19); ctx.closePath(); ctx.fillStyle = '#a8763a'; ctx.fill(); ctx.stroke();
  ctx.strokeStyle = C.gold; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-7, -11); ctx.lineTo(7, -11); ctx.stroke(); text('$', 0, 4, 19, '#ffe9a0', 'center', '900'); ctx.restore();
}
function drawNap(x, y, k = 1) {   // your stolen chip, glowing green
  const q = 0.5 + 0.5 * Math.sin(time * 6);
  ctx.save(); ctx.strokeStyle = `rgba(143,209,74,${0.45 + 0.5 * q})`; ctx.lineWidth = 4; ctx.shadowColor = '#8fd14a'; ctx.shadowBlur = 26; ctx.beginPath(); ctx.arc(x, y, (17 + 3 * q) * k, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  drawChip(x, y, CHIP_COLORS[0], '', 1, 0, 12 * k);
}
function drawIce(x, y, hits, f = 0, k = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k * (1 + 0.15 * f), k * (1 + 0.15 * f)); ctx.shadowColor = '#9fdcff'; ctx.shadowBlur = 10;
  ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.26; ctx.lineTo(Math.cos(a) * 18, Math.sin(a) * 18); } ctx.closePath();
  ctx.fillStyle = 'rgba(150,215,255,0.36)'; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 2.5; ctx.strokeStyle = '#e9f8ff'; ctx.stroke();
  ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(-3, -12); ctx.stroke();
  if (hits < 2) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-15, 5); ctx.lineTo(-5, 1); ctx.lineTo(-1, 8); ctx.lineTo(5, -3); ctx.lineTo(14, -9); ctx.moveTo(5, -3); ctx.lineTo(9, 8); ctx.moveTo(-5, 1); ctx.lineTo(-4, -10); ctx.stroke(); }
  ctx.restore();
}
function drawHeart(x, y, k = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.shadowColor = '#ff7aa8'; ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.moveTo(0, 13); ctx.bezierCurveTo(-22, -2, -13, -17, 0, -7); ctx.bezierCurveTo(13, -17, 22, -2, 0, 13); ctx.closePath(); ctx.fillStyle = '#e8294f'; ctx.fill();
  ctx.shadowBlur = 0; ctx.lineWidth = 1.5; ctx.strokeStyle = '#ffd3e2'; ctx.stroke(); ctx.restore();
}
function hitCoal(p, b, says = 'COAL!') {
  if (b.coal) return;
  b.coal = true; burst(p.x, p.y, '#2a2d36', 26, 360); burst(p.x, p.y, '#8fd14a', 8, 260);
  popups.push({ x: Math.max(L + 90, Math.min(R - 90, p.x)), y: p.y - 30, text: says, color: '#8fd14a', size: 34, t: 0 }); sfx.coal();
}
function landCoal(b, s, cx, pts) {   // the round never goes below $0, and neither does the run total
  const had = total; roundScore = Math.max(0, roundScore - pts); total = Math.max(0, total - pts); grinTook += had - total;
  lightPocket(s);
  if (!pts) { sfx.bust(); return; }
  if (grin && grin.amt && grin.t < 0.8) { grin.amt += pts; return; }   // many at once: one laugh, one sum
  grin = { x: Math.max(L + 90, Math.min(R - 90, cx)), y: DIV_TOP - 70, t: 0, k: 0.72, amt: pts }; sfx.grinch(3);
}
function drawGrin() {
  if (!grin || state !== 'play') return;
  if (grin.t > 1.5) { grin = null; return; }
  const a = grin.t < 0 ? 1 : Math.min(1, (1.5 - grin.t) * 3);
  ctx.save(); ctx.globalAlpha = a; drawGrinch(grin.x, grin.y, grin.k);
  if (grin.amt) fitText('-' + money(grin.amt), grin.x, grin.y - 74, 40, 300, '#ff6b7f', 'center', '900', 14);
  ctx.restore();
}
// my own grumpy green face: shaggy, heavy brows, a very wide grin, and a Santa hat. Always laughing.
function drawGrinch(x, y, k = 1, angry = false) {
  const j = angry ? 0 : Math.abs(Math.sin(time * 11)), f = '#79b83a', d = '#4f8424', l = '#a5d964';
  ctx.save(); ctx.translate(x, y - 4 * j * k); ctx.rotate(angry ? Math.sin(time * 26) * 0.012 : Math.sin(time * 5.5) * 0.05); ctx.scale(k, k);
  ctx.fillStyle = d; ctx.beginPath();   // shaggy fur round the face
  for (let i = 0; i <= 44; i++) { const a = i / 44 * Math.PI * 2, q = i % 2 ? 1 : 1.17; ctx.lineTo(Math.cos(a) * 50 * q, Math.sin(a) * 47 * q + 4); }
  ctx.fill();
  const g = ctx.createRadialGradient(-12, -14, 6, 0, 4, 56); g.addColorStop(0, l); g.addColorStop(0.6, f); g.addColorStop(1, d);
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 4, 48, 45, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = l; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 30, 14, 14, 11, s * 0.3, 0, Math.PI * 2); ctx.fill(); }
  for (const s of [-1, 1]) {   // yellow eyes, red pupils, brows pulled down to the nose
    ctx.fillStyle = '#ffe75a'; ctx.beginPath(); ctx.ellipse(s * 17, -11, 12, 9.5, s * 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b3121f'; ctx.beginPath(); ctx.arc(s * 14, -9, 4, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#1a0a08'; ctx.beginPath(); ctx.arc(s * 14, -9, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#35600f'; ctx.beginPath(); ctx.moveTo(s * 4, -10); ctx.quadraticCurveTo(s * 18, -26, s * 38, -27); ctx.lineTo(s * 32, -19); ctx.quadraticCurveTo(s * 16, -19, s * 5, -4); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = d; ctx.beginPath(); ctx.ellipse(0, 3, 6, 4, 0, 0, Math.PI * 2); ctx.fill();
  if (angry) {   // a scowl with gritted teeth, and a furrowed forehead
    ctx.beginPath(); ctx.moveTo(-29, 38); ctx.quadraticCurveTo(-20, 13, 0, 13); ctx.quadraticCurveTo(20, 13, 29, 38); ctx.quadraticCurveTo(0, 26, -29, 38); ctx.closePath();
    ctx.fillStyle = '#fff7cf'; ctx.fill(); ctx.save(); ctx.clip(); ctx.strokeStyle = '#6b5a2a'; ctx.lineWidth = 1.8;
    for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(i * 7.5, 8); ctx.lineTo(i * 7.5, 42); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-30, 33); ctx.quadraticCurveTo(0, 12, 30, 33); ctx.stroke(); ctx.restore();
    ctx.lineWidth = 2.8; ctx.strokeStyle = '#2c4f0c'; ctx.stroke();
    ctx.lineWidth = 2.4; ctx.lineCap = 'round'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 3, -13); ctx.lineTo(s * 5, -22); ctx.stroke(); } ctx.lineCap = 'butt';
    drawSantaHat(2, -34, 1.05, -0.12); ctx.restore(); return;
  }
  const o = 10 + 9 * j, mouth = new Path2D();   // the laugh
  mouth.moveTo(-34, 10); mouth.quadraticCurveTo(0, 20, 34, 10); mouth.quadraticCurveTo(26, 22 + o * 1.35, 0, 23 + o); mouth.quadraticCurveTo(-26, 22 + o * 1.35, -34, 10); mouth.closePath();
  ctx.fillStyle = '#3a0a10'; ctx.fill(mouth); ctx.save(); ctx.clip(mouth);
  ctx.fillStyle = '#d8455a'; ctx.beginPath(); ctx.ellipse(0, 24 + o, 15, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff7cf'; for (let i = -4; i <= 4; i++) { const ty = 15 - Math.abs(i) * 0.9; ctx.beginPath(); ctx.moveTo(i * 7 - 3.5, ty - 6); ctx.lineTo(i * 7 + 3.5, ty - 6); ctx.lineTo(i * 7 + 2.4, ty + 5); ctx.lineTo(i * 7 - 2.4, ty + 5); ctx.closePath(); ctx.fill(); }
  ctx.restore(); ctx.lineWidth = 2.4; ctx.strokeStyle = '#35600f'; ctx.stroke(mouth);
  drawSantaHat(2, -34, 1.05, -0.12); ctx.restore();
}
// ---------- Santa and the Grinch, head to toe, on the welcome banner (user, 2026-12-24). x, y: between the feet ----------
function limb(pts, w, color) {
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); ctx.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); ctx.stroke(); ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
}
const oval = (x, y, a, b, color, r = 0) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, a, b, r, 0, Math.PI * 2); ctx.fill(); };
function drawSantaFull(x, y, k = 1) {
  const bob = Math.sin(time * 2.4) * 4, wv = Math.sin(time * 6) * 14, red = '#d3202f', dk = '#9c1420', fur = '#f7fbff', skin = '#f6c9a4';
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  oval(0, 4, 150, 26, '#dfeefa');
  for (const s of [-1, 1]) {   // legs and boots
    limb([s * 42, -110, s * 46, -80, s * 48, -48], 62, dk);
    ctx.fillStyle = '#1d1f28'; rrect(s * 48 - 32, -52, 64, 50, 14); ctx.fill(); oval(s * 60, -14, 42, 17, '#1d1f28');
    ctx.fillStyle = fur; rrect(s * 48 - 38, -64, 76, 22, 11); ctx.fill();
  }
  ctx.translate(0, bob);
  limb([-84, -286, -158, -250, -92, -196], 52, dk);   // a hand on his belly (drawn on top further down)
  const g = ctx.createRadialGradient(-30, -260, 20, 0, -210, 150); g.addColorStop(0, '#f0414f'); g.addColorStop(0.6, red); g.addColorStop(1, dk);
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -208, 118, 122, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = fur; ctx.fillRect(-14, -330, 28, 240); ctx.fillStyle = '#1d1f28'; ctx.fillRect(-130, -192, 260, 34); ctx.restore();
  ctx.lineWidth = 7; ctx.strokeStyle = C.gold; rrect(-26, -198, 52, 46, 8); ctx.stroke();
  ctx.fillStyle = fur; rrect(-98, -118, 196, 30, 15); ctx.fill();
  limb([-128, -232, -118, -214, -84, -212], 46, red); ctx.lineWidth = 1;
  oval(-74, -212, 15, 27, fur); oval(-50, -212, 25, 22, '#1f9d55');
  limb([84, -290, 138, -300, 128 + wv * 0.4, -358], 50, red);   // the other one waves
  ctx.save(); ctx.translate(128 + wv * 0.4, -372); ctx.rotate(wv * 0.02);
  oval(0, -30, 25, 30, '#1f9d55'); oval(-22, -20, 10, 17, '#1f9d55', -0.7); oval(0, 0, 32, 15, fur); ctx.restore();
  oval(0, -378, 62, 60, skin);
  for (const s of [-1, 1]) { oval(s * 60, -374, 11, 14, skin); oval(s * 34, -362, 14, 10, 'rgba(236,92,92,0.55)'); }
  ctx.fillStyle = fur; ctx.beginPath();   // the beard, in curls
  ctx.moveTo(-64, -382); for (const [a, b, c, d] of [[-92, -346, -70, -326], [-78, -290, -44, -290], [-28, -262, 0, -266], [28, -262, 44, -290], [78, -290, 70, -326], [92, -346, 64, -382]]) ctx.quadraticCurveTo(a, b, c, d);
  ctx.quadraticCurveTo(46, -344, 0, -350); ctx.quadraticCurveTo(-46, -344, -64, -382); ctx.fill();
  ctx.strokeStyle = 'rgba(120,150,185,0.45)'; ctx.lineWidth = 3; for (const [a, b] of [[-38, -308], [0, -292], [38, -308]]) { ctx.beginPath(); ctx.arc(a, b, 13, 0.3, Math.PI - 0.3); ctx.stroke(); }
  ctx.fillStyle = '#8e1a26'; ctx.beginPath(); ctx.moveTo(-26, -342); ctx.quadraticCurveTo(0, -334, 26, -342); ctx.quadraticCurveTo(18, -308, 0, -308); ctx.quadraticCurveTo(-18, -308, -26, -342); ctx.fill();   // ho ho ho
  oval(0, -316, 12, 7, '#ef7583');
  ctx.fillStyle = fur; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, -356); ctx.quadraticCurveTo(s * 30, -368, s * 54, -346); ctx.quadraticCurveTo(s * 30, -328, 0, -344); ctx.fill(); }
  oval(0, -362, 13, 11, '#ee8d78'); oval(-4, -366, 4, 3, 'rgba(255,255,255,0.7)');
  ctx.strokeStyle = '#2a1a14'; ctx.lineWidth = 5; ctx.lineCap = 'round'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * 24, -380, 10, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }   // eyes smiling shut
  ctx.strokeStyle = fur; ctx.lineWidth = 8; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * 25, -388, 15, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke(); } ctx.lineCap = 'butt';
  drawSantaHat(0, -418, 1.8, -0.08);
  ctx.restore();
}
function drawGrinchFull(x, y, k = 1, angry = true) {
  const f = '#79b83a', d = '#4f8424', l = '#a5d964', sh = Math.sin(time * (angry ? 14 : 5)) * 5;
  const fist = (a, b) => { oval(a, b, 25, 23, f); ctx.strokeStyle = d; ctx.lineWidth = 3; for (const i of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(a + i * 11, b - 15); ctx.lineTo(a + i * 10, b); ctx.stroke(); } };
  const furry = (cx, cy, a, b, n, low) => { ctx.beginPath(); for (let i = 0; i <= n; i++) { const t = i / n * Math.PI * 2, q = (i % 2 ? 1 : 1.1) * (1 + low * Math.sin(t)); ctx.lineTo(cx + Math.cos(t) * a * q, cy + Math.sin(t) * b * (i % 2 ? 1 : 1.07)); } ctx.fill(); };
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  oval(0, 4, 140, 25, '#dfeefa');
  for (const s of [-1, 1]) { limb([s * 30, -120, s * 44, -70, s * 36, -26], 34, d); oval(s * 56, -13, 46, 17, f); ctx.strokeStyle = d; ctx.lineWidth = 3; for (const i of [0, 1]) { ctx.beginPath(); ctx.moveTo(s * (76 + i * 13), -23 + i * 5); ctx.lineTo(s * (82 + i * 11), -10); ctx.stroke(); } }
  limb([58, -258, 146, -226, 72, -168], 32, d); fist(76, -168);   // one fist on his hip
  ctx.fillStyle = d; furry(0, -188, 78, 98, 44, 0.24);
  ctx.fillStyle = f; furry(0, -188, 70, 90, 44, 0.24); oval(0, -164, 54, 62, l);
  limb([-52, -262, -122, -256, -116, -330 + sh], 32, d); fist(-114, -350 + sh);   // and one he shakes
  ctx.strokeStyle = '#ffd0d6'; ctx.lineWidth = 4; for (const q of [-0.7, 0, 0.7]) { ctx.beginPath(); ctx.moveTo(-114 + Math.sin(q) * 36, -352 - Math.cos(q) * 36); ctx.lineTo(-114 + Math.sin(q) * 50, -352 - Math.cos(q) * 50); ctx.stroke(); }
  drawGrinch(0, -350, 1.42, angry);
  limb([-52, -274, 0, -246, 52, -274], 24, '#d3202f'); limb([28, -262, 40, -230, 34, -204], 22, '#b3121f');   // a red scarf
  ctx.fillStyle = '#f7fbff'; ctx.fillRect(24, -204, 21, 8);
  ctx.restore();
}
function drawCoalLump(x, y, k = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  ctx.shadowColor = '#8fd14a'; ctx.shadowBlur = 12 + 5 * Math.sin(time * 5 + x);
  ctx.beginPath(); for (const [a, b] of [[-11, -3], [-6, -10], [3, -11], [10, -6], [12, 3], [6, 10], [-3, 11], [-10, 6]]) ctx.lineTo(a, b); ctx.closePath(); ctx.fillStyle = '#15161c'; ctx.fill(); ctx.shadowBlur = 0;
  ctx.lineWidth = 1.6; ctx.strokeStyle = '#8fd14a'; ctx.stroke();
  ctx.fillStyle = '#3c404d'; ctx.beginPath(); ctx.moveTo(-6, -10); ctx.lineTo(3, -11); ctx.lineTo(0, -3); ctx.lineTo(-11, -3); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#282b35'; ctx.beginPath(); ctx.moveTo(3, -11); ctx.lineTo(10, -6); ctx.lineTo(6, 3); ctx.lineTo(0, -3); ctx.closePath(); ctx.fill(); ctx.restore();
}
// ---------- The welcome banner (user, 2026-12-23): what's on and until when, every time the game opens while Christmas lasts ----------
function closeHello() {
  if (!XMAS && robbed) { robbed.told = true; localStorage.setItem('pegdrop.grinch', JSON.stringify(robbed)); }
  state = 'title';
}
function drawScoresBack() {   // the first time the game opens after Christmas
  overlay();
  const inn = easeBack(time / 0.6), w = 1240, h = 700, x = -w / 2, y = -h / 2, n = robbed.ids.length, left = Math.max(0, n - robbed.won);
  drawSantaFull(160, 1010, 1.01); drawGrinchFull(1752, 1010, 1.12, false); drawHeart(1752, 800, 2.6 + 0.2 * Math.sin(time * 5));
  ctx.save(); ctx.translate(CX, 540); ctx.scale(Math.max(0.01, inn), Math.max(0.01, inn));
  rrect(x, y, w, h, 34); const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#8c1522'); g.addColorStop(0.55, '#4a0d1c'); g.addColorStop(1, '#0c3b2a'); ctx.fillStyle = g; ctx.fill();
  candyStroke(12, '#1f9d55', 26); snowCap(x + 36, y - 3, w - 72, 18); drawBow(0, y + 4, 1.25);
  text('YOUR SCORES ARE BACK!', 0, y + 130, 82, '#ffffff', 'center', '900', 24);
  text('Santa talked to the Grinch, and his heart grew three sizes.', 0, y + 215, 34, '#ffe9a0', 'center', '700');
  text(left ? `He gave back ${left === 1 ? 'the last score' : `all ${left} scores`} he still had.` : 'You had already won back every score yourself!', 0, y + 285, 34, '#ffffff', 'center', '700');
  text('Every name is back on your leaderboard,', 0, y + 385, 32, '#ffffff', 'center', '600'); text('along with the games you played at Christmas.', 0, y + 430, 32, '#ffffff', 'center', '600');
  ctx.restore();
  if (time > 0.5) button('helloGo', LITE ? "LET'S PLAY!" : "LET'S PLAY!  (press Space)", CX - 230, 770, 460, 74, C.gold, true, 32);
}
function xmasLeft() {   // until midnight at the end of December 26, by the player's own clock
  const now = new Date(), m = Math.max(0, Math.ceil((new Date(now.getFullYear(), 11, 27) - now) / 60000)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24, s = (n, w) => `${n} ${w}${n === 1 ? '' : 'S'}`;
  return d ? `${s(d, 'DAY')} ${s(h, 'HOUR')}` : h ? `${s(h, 'HOUR')} ${s(m % 60, 'MINUTE')}` : s(m, 'MINUTE');
}
function drawHello() {
  overlay();
  const inn = easeBack(time / 0.6), day = xmasDay() ? new Date().getDate() : 24, w = 1240, h = 800, x = -w / 2, y = -h / 2;
  drawSantaFull(160, 1010, 1.01); drawGrinchFull(1752, 1010, 1.12);   // were two trees (user, 2026-12-24)
  ctx.save(); ctx.translate(CX, 560); ctx.scale(Math.max(0.01, inn), Math.max(0.01, inn));
  rrect(x, y, w, h, 34); const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#8c1522'); g.addColorStop(0.55, '#4a0d1c'); g.addColorStop(1, '#0c3b2a'); ctx.fillStyle = g; ctx.fill();
  candyStroke(12, '#1f9d55', 26); snowCap(x + 36, y - 3, w - 72, 18); drawHolly(x + 44, y + 50, 1.7); drawHolly(x + w - 44, y + 50, 1.7, -1); drawBow(0, y + 4, 1.25);
  fitText(day === 24 ? 'CHRISTMAS IS ALMOST HERE!' : day === 25 ? 'MERRY CHRISTMAS!' : 'LAST DAY OF CHRISTMAS!', 0, y + 122, 82, w - 170, '#ffffff', 'center', '900', 24);
  text('Peg Drop is dressed up for the holiday', 0, y + 188, 32, '#ffe9a0', 'center', '700');
  rrect(-430, y + 222, 860, 104, 24); ctx.fillStyle = 'rgba(4,13,23,0.6)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = XC.frost; ctx.stroke();
  text('DECEMBER 24 TO DECEMBER 26', 0, y + 256, 38, XC.frost, 'center', '900'); text(`ENDS IN ${xmasLeft()}`, 0, y + 299, 25, '#ffffff', 'center', '800');
  const rows = [[(a, b) => drawPresent(a, b, 1.9), 'Pick one of three presents after each round'], [(a, b) => drawTreePeg(a, b + 4, 1.9, 0), 'Four Christmas cards to win'],
    [(a, b) => drawStocking(a, b, 0.62), 'Open a free present at the start of every game'], [(a, b) => drawGrinch(a, b + 4, 0.52), 'Watch out for the Grinch and his dirty tricks!']];
  // the Grinch and the leaderboard: a box of its own (user, 2026-12-24), true for whatever this browser has saved
  const [gHead, gLine] = stolenIds().length ? ['THE GRINCH STOLE YOUR LEADERBOARD SCORES!', "It's your job to earn them back. Every new level you clear wins one back!"]
    : robbed && robbed.ids.length ? ['YOU BEAT THE GRINCH!', 'He has none of your leaderboard scores left.']
    : ['THE GRINCH IS STEALING LEADERBOARD SCORES!', 'Yours was empty when he came, so he got nothing. New scores are safe from him!'];
  rows.forEach(([icon, line], i) => { const ry = y + 370 + i * 55; icon(-440, ry); text(line, -385, ry, 30, i === 3 ? '#b9e87c' : '#ffffff', 'left', '700'); });
  {
    rrect(-540, y + 576, 1080, 112, 24); ctx.fillStyle = 'rgba(10,30,8,0.85)'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#8fd14a'; ctx.stroke();
    fitText(gHead, 0, y + 612, 38, 1030, '#b9e87c', 'center', '900', 14);
    fitText(gLine, 0, y + 657, 28, 1030, '#ffffff', 'center', '700');
  }
  ctx.restore();
  if (time > 0.5) button('helloGo', LITE ? "LET'S PLAY!" : "LET'S PLAY!  (press Space)", CX - 230, 862, 460, 74, C.gold, true, 32);
}

// ---------- Three presents instead of three cards, at Christmas (user, 2026-12-23) ----------
// The cards from pickOffers() are wrapped: pick one blind (or spin the Perk Wheel, before any is opened). It shakes,
// bursts open and shows its card. A reroll becomes OPEN ANOTHER: that card is given up for one of the presents left.
const GIFT_SHAKE = 0.75, GIFT_SHOWN = 1.35;   // seconds: the box bursts, the card can be taken
let pres = { open: -1, at: 0, gone: [], popped: false };
function newPresents() { pres = { open: -1, at: 0, gone: [], popped: false }; upgradeAt = time; }
const giftShown = () => XMAS && state === 'upgrade' && pres.open >= 0 && time - pres.at >= GIFT_SHOWN;
const giftSpin = () => pres.open < 0 && !pres.gone.length;   // the wheel is only offered before a present is opened
function pickPresent(i) {
  if (time - upgradeAt < CARD_LOCK || pres.open >= 0 || pres.gone.includes(i) || !offers[i]) return;
  pres.open = i; pres.at = time; pres.popped = false; (sfx.giftShake || sfx.card)();
}
function takePresent() {
  if (!giftShown()) return;
  if (pres.trapped) { hisGift(3); return; }   // the Grinch Trap got him: a good card, 3 stars or better
  if (isTrick(offers[pres.open])) { sfx.card(); takeTrick(offers[pres.open]); } else takeUpgrade(offers[pres.open]);
}
// The Grinch's own present becomes one card, and that is the one you get: no second set of presents (user, 2026-12-25)
function hisGift(min) {
  const u = offers[pres.open] = weightedPick(UPGRADES.filter(u => u.r >= min && offerable(u) && !offers.includes(u)), 1)[0];
  Object.assign(pres, { trapped: false, popped: true, gift: true, at: time - GIFT_SHAKE }); sfx.present(); if (u.r >= 3) sfx.big();
}
const lastPresent = () => rerolls <= 0 || pres.gift || pres.gone.length >= offers.length - 1;   // nothing left to open
function openAnother() {
  if (!giftShown() || lastPresent() || isTrick(offers[pres.open])) return;   // his tricks can't be given back
  rerolls--; pres.gone.push(pres.open); pres.open = -1; sfx.card();
}
function giftStep() {
  if (pres.open < 0 || pres.popped || time - pres.at < GIFT_SHAKE) return;
  pres.popped = true; const u = offers[pres.open];
  if (isTrick(u) && u !== HEART) {
    if (trapSet()) { trapUsed = pres.trapped = true; sfx.trap(); } else sfx.grinch(8);
    return;
  } sfx.present(); if (u.r >= 3 || u === HEART) sfx.big();
}
const easeBack = u => { u = Math.max(0, Math.min(1, u)); return 1 + 2.7 * Math.pow(u - 1, 3) + 1.7 * Math.pow(u - 1, 2); };
// one big present; every one looks the same. lift: 0 closed, 1 the lid has flown off
function drawBigPresent(x, y, k, rot = 0, lift = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(k, k);
  const g = ctx.createLinearGradient(-100, 0, 100, 0); g.addColorStop(0, '#d3202f'); g.addColorStop(0.5, '#c01a29'); g.addColorStop(1, '#7d0f1a');
  rrect(-100, -40, 200, 150, 10); ctx.fillStyle = g; ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; for (const [dx, dy, r] of [[-68, -8, 7], [-40, 40, 9], [-74, 80, 6], [46, 4, 8], [76, 48, 6], [44, 88, 9]]) { starPath(dx, dy, r, r * 0.42); ctx.fill(); }
  const rb = ctx.createLinearGradient(-16, 0, 16, 0); rb.addColorStop(0, '#f6c95a'); rb.addColorStop(0.5, '#fff0b8'); rb.addColorStop(1, '#d99a24');
  ctx.fillStyle = rb; ctx.fillRect(-16, -40, 32, 150);
  if (lift > 0) { ctx.fillStyle = 'rgba(20,4,8,0.75)'; ctx.fillRect(-94, -40, 188, 14); }
  ctx.save(); ctx.translate(lift * 120, -lift * 150); ctx.rotate(lift * 1.1); ctx.globalAlpha *= 1 - lift;
  rrect(-112, -72, 224, 42, 9); ctx.fillStyle = '#e8394a'; ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-100, -31, 200, 7);
  ctx.fillStyle = rb; ctx.fillRect(-16, -72, 32, 42);
  ctx.lineWidth = 12; ctx.strokeStyle = '#ffd76a';
  for (const f of [-1, 1]) { ctx.beginPath(); ctx.ellipse(f * 30, -92, 30, 17, -f * 0.5, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = '#ffe9a0'; ctx.beginPath(); ctx.arc(0, -78, 13, 0, Math.PI * 2); ctx.fill();
  snowCap(-108, -72, 78, 7); snowCap(30, -72, 78, 7);
  ctx.restore(); ctx.restore();
}
// Opening a present, shared by the three presents and the one at the start: t = seconds since it was picked
const giftRar = u => RARITY[u.r] || (u === HEART ? HEART_RAR : COAL_RAR);
function giftOpening(u, t, x0, mid, hov) {
  if (t < GIFT_SHAKE) {   // it slides to the middle and shakes harder and harder, with a glow in the card's rarity colour
    const q = t / GIFT_SHAKE, x = x0 + (CX - x0) * Math.min(1, q * 2.5), glow = ctx.createRadialGradient(x, mid, 20, x, mid, 260);
    glow.addColorStop(0, giftRar(u).color); glow.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = 0.75 * q; ctx.fillStyle = glow; ctx.fillRect(x - 260, mid - 260, 520, 520); ctx.globalAlpha = 1;
    drawBigPresent(x + Math.sin(t * 70) * 9 * q, mid, 1.05 + 0.18 * q, Math.sin(t * 52) * 0.13 * q);
    return;
  }
  const b = t - GIFT_SHAKE, pop = easeBack(b / 0.5);
  if (b < 0.45) { ctx.globalAlpha = 1 - b / 0.45; drawBigPresent(CX, mid + 60 * b, 1.23, 0, Math.min(1, b / 0.4)); ctx.globalAlpha = 1; }
  ctx.save(); ctx.translate(CX, mid); ctx.scale(Math.max(0.01, pop), Math.max(0.01, pop)); drawCard(u, -CARD_W / 2, -CARD_H / 2, hov, -1); ctx.restore();
  for (let i = 0; i < 70; i++) {   // ribbons and glitter, worked out from the clock
    const life = 0.9 + (i % 7) * 0.12; if (b >= life) break;
    const a = i * 2.399, v = 260 + (i * 53) % 520; ctx.globalAlpha = 1 - b / life; ctx.fillStyle = i % 4 ? XMAS_LIGHTS[i % 5] : '#ffffff';
    if (isTrick(u) && u !== HEART) ctx.fillStyle = i % 3 ? '#23252e' : '#8fd14a';
    ctx.save(); ctx.translate(CX + Math.cos(a) * v * b, mid + Math.sin(a) * v * b + 420 * b * b); ctx.rotate(a + b * 9); ctx.fillRect(-6, -3, 12, 6); ctx.restore();
  }
  ctx.globalAlpha = 1;
}
// ---------- The present at the start of every Christmas game (user, 2026-12-24) ----------
// It replaces the starting kit and the 25 gems on the title screen: a power-up card, rare to legendary, or 25 gems. Never coal.
// Left out: Big Board, Multiplier Surge and Jackpot Pocket (x5 to x10 on a whole run would swamp the leaderboard), and
// Second Chance, Gem Refill and the slots (made for later in a run).
const GEMS25 = { id: 'gems25', r: 2, name: '25 Gems', desc: 'Spend them on the Perk Wheel or in the Gem Shop.' };
const START_LEGENDS = ['chips5', 'cloneStorm', 'goldenStack', 'midasTrio', 'clonePegs3', 'warpPockets3'];
const START_ODDS = { gems: 0.10, 5: 0.06, 4: 0.12, 3: 0.40 };   // the rest are rare (2 stars)
let startGift = null;   // { u, born, at: when it was opened (-1 = still wrapped), popped, taken }
function rollStart() {
  let x = Math.random();
  if ((x -= START_ODDS.gems) < 0) return GEMS25;
  if ((x -= START_ODDS[5]) < 0) return upgradeById[START_LEGENDS[(Math.random() * START_LEGENDS.length) | 0]];
  const r = (x -= START_ODDS[4]) < 0 ? 4 : (x -= START_ODDS[3]) < 0 ? 3 : 2;
  return weightedPick(UPGRADES.filter(u => u.r === r && offerable(u)), 1)[0];
}
function newStart() { startGift = { u: rollStart(), born: time, at: -1, popped: false, taken: false }; state = 'gift'; }
function openStart() { if (startGift.at >= 0 || time - startGift.born < 0.6) return; startGift.at = time; (sfx.giftShake || sfx.card)(); }
function startStep() {
  if (startGift.at < 0 || startGift.popped || time - startGift.at < GIFT_SHAKE) return;
  startGift.popped = true; sfx.present(); if (startGift.u.r >= 3) sfx.big();
}
function takeStart() {
  if (state !== 'gift' || startGift.at < 0 || time - startGift.at < GIFT_SHOWN) return;
  startGift.taken = true;
  if (startGift.u !== GEMS25) { takeUpgrade(startGift.u); return; }   // round 1 is set up again with the card in it (nextRound)
  addGems(25); lastPick = GEMS25.name; startLevel(); banner.pick = GEMS25.name;
}
function drawStart() {
  dim(0.8); xmasBackdrop();
  const { u, at, born } = startGift, mid = CARD_Y + CARD_H / 2 + 10, t = time - at;
  text('A PRESENT TO START YOUR GAME', CX, 140, 60, XC.frost, 'center', '900');
  if (at < 0) {
    const inn = easeBack((time - born) / 0.6), hop = Math.max(0, Math.sin(time * 2.4)) ** 8;
    text('Inside: a power-up card, rare to legendary, or 25 gems', CX, 208, 28, '#ffffff', 'center', '600');
    ctx.save(); ctx.shadowColor = C.gold; ctx.shadowBlur = 40; ctx.beginPath(); ctx.ellipse(CX, mid + 160, 150 * Math.max(0, inn), 16, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,215,106,0.5)'; ctx.fill(); ctx.restore();
    if (inn > 0) drawBigPresent(CX, mid - 20 * hop, 1.4 * inn, hop * 0.05 * Math.sin(time * 30));
    button('startOpen', LITE ? 'OPEN IT' : 'OPEN IT  (press Space)', CX - 210, RR_Y - 30, 420, RR_H, C.gold, time - born >= 0.6, 27);
    return;
  }
  giftOpening(u, t, CX, mid, false);
  if (t < GIFT_SHAKE) return;
  text(u.r >= 5 ? 'LEGENDARY!' : u.r >= 3 ? 'WHAT A GIFT!' : 'YOU GOT', CX, 244, 40, u.r >= 3 ? giftRar(u).color : '#ffffff', 'center', '900');
  if (t >= GIFT_SHOWN) button('startTake', (u.place ? 'PLACE IT' : 'TAKE IT') + (LITE ? '' : '  (press Space)'), CX - 190, RR_Y - 30, 380, RR_H, C.gold, true, 27);
}
// Under LEVEL · ROUND CLEARED: only the gems won and the next goal (user, 2026-12-24: the old line was too cluttered)
function clearedLine(y = 187) {
  const g = gemsEarned ? `+${gemsEarned}` : '', n = 'NEXT GOAL', m = money(goalFor(level));
  const wd = (t, z, w) => { ctx.font = `${w} ${z}px ${FONT}`; return ctx.measureText(t).width; };
  const wg = g ? 40 + wd(g, 34, '900') + 56 : 0, wn = wd(n, 26, '700') + 16, wm = wd(m, 38, '900');
  let x = CX - (wg + wn + wm) / 2;
  if (g) { drawGemIcon(x + 15, y, 15); text(g, x + 40, y + 1, 34, '#8fe9ff', 'left', '900'); x += wg; }
  text(n, x, y + 1, 26, 'rgba(255,255,255,0.75)', 'left', '700'); text(m, x + wn, y, 38, '#ffffff', 'left', '900');
}
function drawTrap(x, y, t) {   // a candy cane cage drops over him, and he is not amused
  const q = Math.max(0, Math.min(1, t / 0.18)), top = y - 68 - 420 * (1 - q), w = 74;
  if (q >= 1) { ctx.beginPath(); ctx.arc(x, y, 71, 0, Math.PI * 2); ctx.fillStyle = '#1b2a12'; ctx.fill(); drawGrinch(x + (t < 0.7 ? Math.sin(time * 60) * 4 : 0), y + 8, 0.9, true); }
  if (t <= 0) return;
  for (let i = 0; i < 5; i++) { rrect(x - w + i * w / 2 - 2.5, top + 6, 5, 134, 2); ctx.fillStyle = i % 2 ? '#ffffff' : '#ff5a67'; ctx.fill(); }
  for (const b of [top, top + 134]) { rrect(x - w - 10, b, 2 * w + 20, 15, 7); ctx.fillStyle = '#d99a24'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff0b8'; ctx.stroke(); }
  ctx.lineWidth = 6; ctx.strokeStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(x, top, 10, Math.PI, 0); ctx.stroke();
}
// A picture drawn once and reused, not moving at all (user, 2026-12-24: the moving Grinch line could slow older devices down)
const stills = {};
function still(key, x, y, w, h, draw) {   // draw() paints around 0, 0
  let c = stills[key];
  if (!c) {
    const old = ctx, t = time, z = 2; c = stills[key] = document.createElement('canvas'); c.width = w * z; c.height = h * z;
    try { ctx = c.getContext('2d'); ctx.scale(z, z); ctx.translate(w / 2, h / 2); time = 0.14; draw(); } finally { ctx = old; time = t; }
  }
  ctx.drawImage(c, x - w / 2, y - h / 2, w, h);
}
function drawPresents() {
  dim(0.8); xmasBackdrop();
  fitText(`${lvlName(level - 1)} CLEARED!`, CX, 124, 66, W - 200, XMAS ? XC.frost : C.gold, 'center', '900', 28);
  clearedLine();
  const mid = CARD_Y + CARD_H / 2 + 10, px = i => cardX(i) + CARD_W / 2, open = pres.open, t = time - pres.at, locked = time - upgradeAt < CARD_LOCK;
  if (open < 0) {
    const grinch = offers.some((u, i) => isTrick(u) && !pres.gone.includes(i));
    const head = grinch ? 'HA HA! ONE OF THESE HIDES A DIRTY TRICK!' : pres.gone.length ? 'PICK ANOTHER PRESENT!' : 'PICK A PRESENT!';
    still(head, CX, 250, 1000, 110, () => fitText(head, 0, 0, 46, 900, grinch ? '#b9e87c' : '#ffffff', 'center', '900', 20));
    if (grinch) still('grinch', 1545, 300, 220, 260, () => drawGrinch(0, 0, 1.35));
    offers.forEach((u, i) => {
      if (pres.gone.includes(i)) { ctx.globalAlpha = 0.45; drawBigPresent(px(i), mid, 1, 0, 1); ctx.globalAlpha = 1; text('ALREADY OPENED', px(i), mid + 150, 20, 'rgba(255,255,255,0.5)', 'center', '800'); return; }
      const hov = hoverCard === i, inn = easeBack((time - upgradeAt - i * 0.15) / 0.5); if (inn <= 0) return;
      const hop = Math.max(0, Math.sin(time * 2.2 - i * 1.1)) ** 8;   // each one gives a little hop in turn
      ctx.save(); ctx.shadowColor = hov ? '#ffffff' : C.gold; ctx.shadowBlur = hov ? 50 : 22; ctx.beginPath(); ctx.ellipse(px(i), mid + 116, 104 * inn, 12, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,215,106,0.5)'; ctx.fill(); ctx.restore();
      drawBigPresent(px(i), mid - 16 * hop, (hov ? 1.13 : 1) * inn, hov ? Math.sin(time * 16) * 0.05 : hop * 0.05 * Math.sin(time * 30));
      if (!LITE) text(`press ${i + 1}`, px(i), mid + 156, 20, hov ? '#ffffff' : 'rgba(255,255,255,0.55)', 'center', '700');
    });
    if (giftSpin()) {
      const can = gems >= PERK_COST[0];
      text('or leave them wrapped and', CX, RR_Y - 58, 22, 'rgba(255,255,255,0.6)', 'center', '700');
      button('spin', can ? 'SPIN THE PERK WHEEL  (press W)' : `PERK WHEEL: NEEDS ${PERK_COST[0]} GEMS`, CX - 220, RR_Y - 30, 440, RR_H, C.gold, !locked && can, 27);
      if (grinch && trapSet()) text('Your Grinch Trap is set!', CX, RR_Y + 76, 28, '#ffe9a0', 'center', '900'); else drawWonNote(RR_Y + 76);
    }
    return;
  }
  const u = offers[open], coal = isTrick(u), heart = u === HEART, trapped = pres.trapped, rar = giftRar(u), last = lastPresent() || coal, shown = t >= GIFT_SHOWN;
  // the other two wait at the sides; with no picks left they show what you missed
  [0, 1, 2].filter(i => i !== open && offers[i]).forEach((i, s) => {
    const x = s ? cardX(2) + CARD_W / 2 + 40 : cardX(0) + CARD_W / 2 - 40, seen = pres.gone.includes(i);
    if (shown && (last || seen)) {
      ctx.save(); ctx.globalAlpha = 0.7 * Math.min(1, (t - GIFT_SHOWN) / 0.4); ctx.translate(x, mid); ctx.scale(0.62, 0.62); drawCard(offers[i], -CARD_W / 2, -CARD_H / 2, false, -1); ctx.restore();
      const mean = isTrick(offers[i]) && offers[i] !== HEART;
      text(mean ? 'PHEW! NOT THIS ONE' : seen ? 'YOU GAVE UP' : 'YOU MISSED', x, mid - 172, 20, mean ? '#b9e87c' : 'rgba(255,255,255,0.6)', 'center', '800');
    } else { ctx.globalAlpha = 0.6; drawBigPresent(x, mid, 0.72, 0, seen ? 1 : 0); ctx.globalAlpha = 1; }
  });
  giftOpening(u, t, px(open), mid, shown && cardAt(mx, my) === 1);
  if (t < GIFT_SHAKE) return;
  if (trapped) drawTrap(CX, mid - CARD_H / 2 + 148, t - GIFT_SHAKE - 0.35);
  text(trapped ? 'SNAP! YOU CAUGHT THE GRINCH!' : heart ? 'HIS HEART GREW THREE SIZES!' : coal ? 'HA HA HA!' : pres.heart ? 'A PRESENT FROM THE GRINCH!' : pres.gift ? 'THE GRINCH DROPPED THIS!' : u.r >= 5 ? 'LEGENDARY!' : u.r >= 3 ? 'WHAT A GIFT!' : 'YOU GOT', CX, 244, 40, trapped ? '#ffe9a0' : u.r >= 3 || coal ? rar.color : '#ffffff', 'center', '900', 18);
  if (!shown) return;
  button('giftTake', (trapped ? 'SEE YOUR CARD' : heart ? 'I\'M SORRY!' : coal ? 'OH NO!' : u.place ? 'PLACE IT' : 'TAKE IT') + (LITE ? '' : '  (press Space)'), last ? CX - 190 : CX - 420, RR_Y - 30, 380, RR_H, C.gold, true, 27);
  if (coal) text(trapped ? 'His trick is cancelled, and his present is now a good card' : heart ? `He gives you ${money(heartAmt())}, and you still get a present` : 'His tricks can\'t be given back. Good luck!', CX, RR_Y + 62, 22, trapped ? '#ffe9a0' : heart ? '#ffd3e2' : '#b9e87c', 'center', '700');
  if (!last) {
    button('giftSwap', `OPEN ANOTHER${rerolls > 1 ? ' x' + rerolls : ''}  (press R)`, CX + 40, RR_Y - 30, 380, RR_H, C.teal, true, 27);
    text('Open another and you give this one up for good', CX, RR_Y + 62, 22, 'rgba(255,255,255,0.65)', 'center', '700');
  }
}
function drawStocking(x, y, k) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.lineJoin = 'round';
  const sock = new Path2D('M-13 -24 L13 -24 L13 8 Q14 13 24 16 C38 20 34 36 20 35 L-2 34 Q-14 32 -13 18 Z');
  ctx.fillStyle = '#d3202f'; ctx.fill(sock); ctx.save(); ctx.clip(sock); ctx.fillStyle = '#1f9d55';
  for (const [cx, cy, r] of [[30, 28, 13], [-11, 32, 12]]) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore(); ctx.lineWidth = 1.6; ctx.strokeStyle = '#7d0f1a'; ctx.stroke(sock);
  rrect(-18, -34, 36, 14, 7); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.restore();
}
function drawSack(x, y, k) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  drawPresent(-9, -27, 0.9); drawPresent(11, -26, 0.8);
  const g = ctx.createRadialGradient(-10, 0, 4, 0, 6, 40); g.addColorStop(0, '#e8394a'); g.addColorStop(1, '#7d0f1a');
  ctx.beginPath(); ctx.moveTo(-17, -18); ctx.bezierCurveTo(-46, 6, -36, 36, -20, 36); ctx.lineTo(20, 36); ctx.bezierCurveTo(36, 36, 46, 6, 17, -18); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
  rrect(-22, -24, 44, 11, 5.5); ctx.fillStyle = '#ffffff'; ctx.fill();
  text('$', 0, 12, 34, C.gold, 'center', '900', 0); ctx.restore();
}
function drawCards() {
  if (XMAS) { drawPresents(); return; }
  dim(0.8); if (XMAS) xmasBackdrop();
  fitText(`${lvlName(level - 1)} CLEARED!`, CX, 140, 72, W - 200, XMAS ? XC.frost : C.gold, 'center', '900', 28);
  clearedLine(214);
  const locked = time - upgradeAt < CARD_LOCK;
  ctx.globalAlpha = locked ? 0.45 + 0.5 * (time - upgradeAt) / CARD_LOCK : 1;
  offers.forEach((u, i) => drawCard(u, cardX(i), CARD_Y + (i === hoverCard ? -12 : 0), i === hoverCard, i));
  ctx.globalAlpha = 1;
  const on = rerolls > 0;
  rrect(RR_X - RR_W / 2, RR_Y - RR_H / 2, RR_W, RR_H, RR_H / 2);
  ctx.fillStyle = on ? (hoverReroll ? '#145a6b' : '#0c3442') : 'rgba(255,255,255,0.05)'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = on ? (hoverReroll ? C.gold : C.teal) : 'rgba(255,255,255,0.15)'; ctx.stroke();
  if (XMAS) xmasPill(RR_X - RR_W / 2, RR_Y - RR_H / 2, RR_W, RR_H, C.teal, on, hoverReroll);
  text(on ? `↻  NEW CARDS${rerolls > 1 ? ' x' + rerolls : ''}  (press R)` : 'no new cards left', RR_X, RR_Y + 1, 26, on ? '#ffffff' : 'rgba(255,255,255,0.35)', 'center', '800');
  const canSpin = gems >= PERK_COST[0];   // even level 1 costs gems now
  button('spin', canSpin ? `SPIN THE PERK WHEEL  (press W)` : `PERK WHEEL: NEEDS ${PERK_COST[0]} GEMS`, CX + 30, RR_Y - RR_H / 2, RR_W, RR_H, C.gold, !locked && canSpin, 26);
  text('or', CX, RR_Y + 1, 22, 'rgba(255,255,255,0.55)', 'center', '700');
  text('★ common   ★★ rare   ★★★ very rare   ★★★★ ultra rare   ★★★★★ legendary', CX, RR_Y + 64, 20, 'rgba(255,255,255,0.5)', 'center', '600');
}
const HEART_RAR = { stars: '♥  ♥  ♥', name: 'A SURPRISE', color: '#ff7aa8', bg: '#5a1230' };
const COAL_RAR = { stars: '!  !  !', name: 'WATCH OUT', color: '#8fd14a', bg: '#26331a' };
const RARITY_BAD = { stars: '!  !  !', name: 'WATCH OUT', color: STEAL_RED, bg: '#4a0812' };
function drawCard(u, x, y, hov, i) {   // i < 0: no "press N" line (the card list)
    const rar = RARITY[u.r] || (u === HEART ? HEART_RAR : isTrick(u) || DM_TRICKS.includes(u) ? COAL_RAR : RARITY_BAD);
    rrect(x, y, CARD_W, CARD_H, 26);
    const g = ctx.createLinearGradient(0, y, 0, y + CARD_H);
    g.addColorStop(0, u.xmas ? '#8c1522' : rar.bg); g.addColorStop(1, u.xmas ? '#0c3b2a' : '#071722');   // Christmas cards: red to green
    ctx.fillStyle = g; ctx.fill();
    if (XMAS) dressCard(x, y, rar, hov);
    else {
      ctx.lineWidth = hov ? 6 : 4; ctx.strokeStyle = hov ? '#ffffff' : rar.color;
      ctx.shadowColor = rar.color; ctx.shadowBlur = hov ? 34 : u.r >= 3 ? 14 + 6 * u.r : 0;
      ctx.stroke(); ctx.shadowBlur = 0;
    }
    text(rar.stars, x + CARD_W / 2, y + 28, 26, rar.color, 'center', '900', 10);
    text(u.xmas ? rar.name + '  ·  CHRISTMAS' : rar.name, x + CARD_W / 2, y + 54, 16, u.xmas ? '#ffffff' : rar.color, 'center', '800');
    ctx.beginPath(); ctx.arc(x + CARD_W / 2, y + 148, 72, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(46,230,214,0.08)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,197,61,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    drawIcon(u, x + CARD_W / 2, y + 148);
    fitText(cardName(u), x + CARD_W / 2, y + 260, 36, CARD_W - 30, '#ffffff', 'center', '900');
    wrap(cardDesc(u), x + CARD_W / 2, y + 305, 22, CARD_W - 44, 'rgba(255,255,255,0.82)', 29);
    const how = u.id === 'stealer' ? 'happens by itself' : u === HEART ? 'a gift from him' : isTrick(u) || DM_TRICKS.includes(u) ? 'lasts one round' : u.id === 'jackpotDrop' ? 'play it now' : u.place ? (u.count ? `you place ${u.count}` : 'you place it') : 'added now';
    text(how, x + CARD_W / 2, y + CARD_H - 50, 20, u.id === 'stealer' ? STEAL_RED : u.place ? C.gold : C.teal, 'center', '800');
    if (!LITE && i >= 0) text(`press ${i + 1}`, x + CARD_W / 2, y + CARD_H - 22, 18, 'rgba(255,255,255,0.45)', 'center', '600');
}

// ---------- Death Match wheel ----------
const WHEEL_COLORS = ['#ff8a3d', '#7a2bd6', C.pink, '#1688c8', '#0f8f86', '#b0206a', '#d9a400', '#3d4fd6'];
function drawWheel() {
  dim(0.86); if (XMAS) xmasBackdrop();
  const wx = CX, wy = 585, r = 300, first = wheel.first, pk = wheel.perk, cols = XMAS ? WREATH_COLORS : pk ? PERK_LEVEL_COLORS[wheel.lvl] : WHEEL_COLORS;
  if (pk) {
    text('PERK WHEEL', CX, 100, 96, C.gold, 'center', '900', 34);
    const sub = ['Good prizes for 25 gems.', 'Bigger prizes, like Clone Storm and Golden Stack.', (jpUsed ? 'Legendary prizes (Jackpot Slots used this run).' : 'Legendary prizes and the JACKPOT SLOTS.')][wheel.lvl] + (perk('shield') ? '  (Your shield halves it.)' : '');
    fitText(`LEVEL ${wheel.lvl + 1}:  ${sub}${!wheel.spinning && wheel.result < 0 ? '  Pick a level on the right, then spin.' : ''}`, CX, 180, 30, W - 160, '#ffffff', 'center', '600');
  } else {
    text('DEATH MATCH', CX, 100, 96, C.pink, 'center', '900', 34);
    fitText(first ? `All 10 levels cleared!  Spin for a legendary prize. Each round, beat your last round by a quarter. No gems here, and a continue costs ${DM_CONTINUE * (dmPaid + 1)}.`
                  : `${lvlName(level - 1)} cleared with ${money(lastScore)}  ·  next goal ${money(goalNow(level))} (beat your last round by a quarter)  ·  spin for a prize`,
      CX, 180, 30, W - 160, '#ffffff', 'center', '600');
  }
  if (!pk) {   // it changes at midnight
    const n = new Date(), left = Math.max(1, Math.ceil((new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1) - n) / 6e4)), h = Math.floor(left / 60), bx = 96, bw = 400;
    rrect(bx, 300, bw, 136, 22); ctx.fillStyle = XMAS ? '#0d4429' : '#0c3442'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = C.gold; ctx.stroke();
    if (XMAS) { candyStroke(6, XC.red, 16); snowCap(bx + 16, 299, bw - 32, 9); }
    text("TODAY'S WHEEL", bx + bw / 2, 342, 32, C.gold, 'center', '900'); text('All new prizes at midnight', bx + bw / 2, 379, 23, '#ffffff', 'center', '700');
    text(h ? `${h} h ${left % 60} min to go` : `${left} min to go`, bx + bw / 2, 410, 21, 'rgba(255,255,255,0.75)', 'center', '600');
  }
  // wheel
  ctx.save(); ctx.translate(wx, wy);
  ctx.shadowColor = '#ff8a3d'; ctx.shadowBlur = 40;
  ctx.beginPath(); ctx.arc(0, 0, r + 16, 0, Math.PI * 2); ctx.fillStyle = XMAS ? '#0a3a21' : '#2a1206'; ctx.fill();
  ctx.shadowBlur = 0;
  if (XMAS) drawWreath(r);
  const geo = wheelGeo();
  for (let i = 0; i < geo.length; i++) {
    const c = wheel.rot + geo[i].c - geo[0].c - Math.PI / 2, half = geo[i].size / 2, thin = half < WSEG / 2 - 0.01, won = wheel.result === i;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, c - half, c + half); ctx.closePath();
    ctx.fillStyle = cols[i]; ctx.fill();
    if (won) { ctx.globalAlpha = 0.35 + 0.25 * Math.sin(time * 8); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.globalAlpha = 1; }
    ctx.lineWidth = 4; ctx.strokeStyle = '#ffe2b0'; ctx.stroke();
    // labels on the left half are turned round so they never read upside down
    const lr = thin ? 0.68 : 0.6, lw = thin ? 0.5 : 0.62, fs = thin ? 22 : 30, dy = thin ? 12 : 17;   // thin wedges: smaller labels, further out
    const flip = Math.cos(c) < 0, lx = flip ? -r * lr : r * lr;
    ctx.save(); ctx.rotate(flip ? c + Math.PI : c);
    const [a, b] = wheel.list[i].wheel.split('|');
    if (b) { fitText(a, lx, -dy + 1, fs, r * lw, '#ffffff', 'center', '900', 6); fitText(b, lx, dy + 1, fs, r * lw, '#ffffff', 'center', '900', 6); }
    else fitText(a, lx, 0, fs, r * lw, '#ffffff', 'center', '900', 6);
    ctx.restore();
  }
  if (XMAS) {   // candy cane dividers and rim, once every wedge is painted
    for (const w of geo) { const a = wheel.rot + w.c - w.size / 2 - geo[0].c - Math.PI / 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); candyStroke(7, XC.red, 12); }
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); candyStroke(7, XC.red, 14);
  }
  // studs round the rim
  const studs = [];
  for (const w of geo) studs.push(w.c - w.size / 2, ...(w.size > WSEG * 0.75 ? [w.c] : []));   // one at each wedge edge, one mid-wedge on full ones
  if (XMAS) drawWreathLights(r);
  else for (const s0 of studs) {
    const a = wheel.rot + s0 - geo[0].c - Math.PI / 2;
    ctx.beginPath(); ctx.arc(Math.cos(a) * (r + 8), Math.sin(a) * (r + 8), 6, 0, Math.PI * 2); ctx.fillStyle = C.gold; ctx.fill();
  }
  if (XMAS) drawBaubleHub(62);
  else { ctx.beginPath(); ctx.arc(0, 0, 62, 0, Math.PI * 2); ctx.fillStyle = '#071722'; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = C.gold; ctx.stroke(); }
  const hc = XMAS ? '#ffffff' : pk ? C.gold : '#ff8a3d';
  if (pk) { text('PERK', 0, -12, 22, hc, 'center', '900', XMAS ? 0 : 8); text('WHEEL', 0, 14, 22, hc, 'center', '900', XMAS ? 0 : 8); }
  else { text('★★★★★', 0, -12, 18, XMAS ? '#ffe58a' : hc, 'center', '900', XMAS ? 0 : 8); text('LEGENDARY', 0, 16, 15, hc, 'center', '800'); }
  ctx.restore();
  // pointer at the top
  if (XMAS) { drawBow(wx, wy + r + 16, 0.8); drawStarPointer(wx, wy - r + 22); }
  else {
    ctx.beginPath(); ctx.moveTo(wx - 30, wy - r - 50); ctx.lineTo(wx + 30, wy - r - 50); ctx.lineTo(wx, wy - r + 14); ctx.closePath();
    ctx.fillStyle = '#ffffff'; ctx.shadowColor = C.gold; ctx.shadowBlur = 20; ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = 4; ctx.strokeStyle = C.gold; ctx.stroke();
  }
  // prize, or the prompt
  if (wheel.result >= 0) {
    const u = wheel.prize, bad = u.id === 'stealer', edge = bad ? STEAL_RED : '#ff8a3d';
    rrect(CX - 520, 915, 1040, 140, 26); ctx.fillStyle = bad ? '#4a0812' : XMAS ? '#5c0d18' : '#4a2108'; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = edge; ctx.shadowColor = edge; ctx.shadowBlur = 24; ctx.stroke(); ctx.shadowBlur = 0;
    if (XMAS) { candyStroke(8, '#1f9d55', 18); snowCap(CX - 495, 913, 990, 11); drawHolly(CX - 490, 950, 1.1); drawHolly(CX + 490, 950, 1.1, -1); }
    fitText(bad ? 'UH OH: POINT STEALER!' : `YOU WON: ${u.name.toUpperCase()}`, CX, 952, 44, 980, bad ? '#ff8a9a' : C.gold, 'center', '900', 16);
    fitText(u.desc, CX, 996, 26, 980, '#ffffff', 'center', '600');
    if (time - wheel.doneAt > 0.8 && Math.sin(time * 4) > -0.3)
      text(u.place ? 'Click or press Space to place it' : bad ? 'Click or press Space to play on' : 'Click or press Space to claim it and play', CX, 1033, 22, edge, 'center', '800');
  } else if (!wheel.spinning && Math.sin(time * 4) > -0.3) {
    text(pk && PERK_COST[wheel.lvl] ? `Click or press Space to spin  (◆ ${PERK_COST[wheel.lvl]} gems)` : 'Click or press Space to spin', CX, 965, 46, C.gold, 'center', '800', 20);
  }
  if (pk) for (let i = 0; i < 3; i++) {   // the three levels, on the right
    const x = XMAS ? 1325 : 1290, y = 300 + i * 140, w = 330, h = 120, sel = wheel.lvl === i, open = !wheel.spinning && wheel.result < 0, can = gems >= PERK_COST[i] && perkOpen(i);
    if (!open && !sel) ctx.globalAlpha = 0.35;
    rrect(x, y, w, h, 20); ctx.fillStyle = XMAS ? (sel ? '#8f1522' : '#0d4429') : sel ? '#3a2f10' : '#0c3442'; ctx.fill();
    ctx.lineWidth = sel ? 5 : 3; ctx.strokeStyle = sel ? C.gold : can ? C.teal : 'rgba(255,255,255,0.2)';
    ctx.shadowColor = C.gold; ctx.shadowBlur = sel ? 24 : 0; ctx.stroke(); ctx.shadowBlur = 0;
    if (XMAS) {   // gift tags: a candy cane edge, snow, and a string through the hole
      candyStroke(sel ? 8 : 6, sel ? C.gold : can ? XC.red : '#5b6f8f', 16); snowCap(x + 16, y - 1, w - 32, 9);
      ctx.beginPath(); ctx.arc(x + 28, y + h / 2, 9, 0, Math.PI * 2); ctx.fillStyle = '#06121f'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#e5b43c'; ctx.stroke();
      ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x + 28, y + h / 2); ctx.bezierCurveTo(x + 4, y + h / 2 - 26, x - 22, y + h / 2 + 22, x - 14, y + h / 2 - 6); ctx.stroke();
    }
    text(`LEVEL ${i + 1}${!LITE && open ? `  (press ${i + 1})` : ''}`, x + w / 2, y + 30, 28, sel ? C.gold : '#ffffff', 'center', '900');
    if (PERK_COST[i]) { drawGemIcon(x + w / 2 - 34, y + 66, 15); text(String(PERK_COST[i]), x + w / 2 - 12, y + 66, 30, can ? '#ffffff' : 'rgba(255,255,255,0.4)', 'left', '900'); }
    else text('FREE', x + w / 2, y + 66, 30, C.teal, 'center', '900');
    text(PERK_LEVEL_INFO[i], x + w / 2, y + 98, 19, 'rgba(255,255,255,0.7)', 'center', '700');
    ctx.globalAlpha = 1;
    if (open && can) btns.push({ id: 'plvl' + i, x, y, w, h });
  }
  if (pk && !wheel.spinning && wheel.result < 0) button('wheelBack', wheel.dm ? '←  PRIZE WHEEL  (press B)' : XMAS ? '←  BACK TO THE PRESENTS  (press B)' : '←  BACK TO THE CARDS  (press B)', 40, H - 104, 470, 64, C.teal, true, 24);
  if (!pk && !wheel.spinning && wheel.result < 0) {   // the Perk Wheel is open in the Death Match too, as a paid extra spin first
    const can = gems >= PERK_COST[0];
    button('dmPerk', can ? 'PERK WHEEL FIRST  (press W)' : `PERK WHEEL: NEEDS ${PERK_COST[0]} GEMS`, 40, H - 104, 470, 64, C.gold, can, 24);
  }
}

// ---------- Screens ----------
// darkens the whole window, not just the 1920x1080 game area, so nothing stays bright at the edges (user, 2026-12-24)
function dim(a) { ctx.fillStyle = `rgba(3,10,18,${a})`; ctx.fillRect(-offX / scale - 2, -offY / scale - 2, cv.width / scale + 4, cv.height / scale + 4); }
function overlay() { dim(0.8); if (XMAS) xmasBackdrop(); }
function drawScreens() {
  if (state === 'hello') { if (XMAS) drawHello(); else drawScoresBack(); }
  else if (state === 'title') {
    overlay();
    const bob = Math.sin(time * 2) * 8;
    if (XMAS) drawXmasTitle();
    text('PEG', CX, 260 + bob, 180, XMAS ? '#ff4b4b' : C.teal, 'center', '900', 40);
    text('DROP', CX, 430 + bob, 180, XMAS ? '#3ddc84' : C.gold, 'center', '900', 40);
    text('Drop chips, clone them on pink, double them on gold.', CX, 570, 38, '#ffffff', 'center', '600');
    text('Score on every bounce, beat each round\'s goal, then pick an upgrade and build your board.', CX, 620, 30, 'rgba(255,255,255,0.75)', 'center', '500');
    const bw = 300, gp = 24, bx = CX - (5 * bw + 4 * gp) / 2;
    button('play', 'PLAY', bx, 700, bw, 80, C.gold, true, 40);
    button('cards', 'ALL CARDS', bx + 1 * (bw + gp), 700, bw, 80, C.violet, true, 28);
    button('shop', 'GEM SHOP', bx + 2 * (bw + gp), 700, bw, 80, '#3fd8ff', true, 28);
    button('board', 'LEADERBOARD', bx + 3 * (bw + gp), 700, bw, 80, C.pink, true, 28);
    button('settings', 'SETTINGS', bx + 4 * (bw + gp), 700, bw, 80, '#9fb3c8', true, 28);
    if (!LITE) text('Space play  ·  C all cards  ·  G gem shop  ·  L leaderboard  ·  O settings', CX, 820, 24, 'rgba(255,255,255,0.55)', 'center', '600');
    if (best > 0) text(`Best run: ${money(best)}  ·  ${'reached ' + lvlName(Math.max(1, bestLevel)).toLowerCase()}`, CX, 890, 28, 'rgba(255,255,255,0.7)', 'center', '600');
  } else if (state === 'over') {
    overlay();
    const dm = inDeathMatch(level);
    if (XMAS) { drawSnowman(200, 930); drawLitTree(1720, 940, 400); }
    text(dm ? 'DEATH MATCH OVER' : 'GAME OVER', CX, 230, dm ? 96 : 110, C.pink, 'center', '900', 30);
    fitText(`${dm ? `Death Match round ${level - LAST_ROUND} (survived ${level - LAST_ROUND - 1})` : `Level ${lvlOf(level)}, round ${rndOf(level)}`}: ${money(lastScore)} of ${money(lastGoal)}`, CX, 345, 40, W - 160, 'rgba(255,255,255,0.8)', 'center', '600');
    text(money(total), CX, 470, 140, '#ffffff', 'center', '900', 30);
    text('run total', CX, 555, 30, 'rgba(255,255,255,0.6)', 'center', '600');
    text(`Best single drop: ${money(runBestDrop)}`, CX, 620, 34, C.teal, 'center', '700');
    if (overRank >= 0) fitText(`${newBest ? 'NEW RECORD!  ' : ''}${runEntry.name.toUpperCase()}: #${overRank + 1} ON THE LEADERBOARD`, CX, 695, 44, W - 200, C.gold, 'center', '900', 20);
    else if (newBest) text('NEW RECORD!', CX, 695, 60, C.gold, 'center', '900', 26);
    else text('Best run: ' + money(best), CX, 695, 38, 'rgba(255,255,255,0.7)', 'center', '600');
    const cost = continueCost(), can = canContinue(), hov = overContinueHover();
    rrect(CX - CONT_W / 2, CONT_Y - CONT_H / 2, CONT_W, CONT_H, CONT_H / 2);
    ctx.fillStyle = can ? (hov ? '#145a6b' : '#0c3442') : 'rgba(255,255,255,0.05)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = can ? (hov ? C.gold : C.teal) : 'rgba(255,255,255,0.15)'; ctx.stroke();
    if (XMAS) xmasPill(CX - CONT_W / 2, CONT_Y - CONT_H / 2, CONT_W, CONT_H, C.gold, can, hov);
    fitText(can ? (cost ? `CONTINUE: STACK REFILLED FOR ◆ ${cost}  (press C)` : `SECOND CHANCE: STACK REFILLED  (press C)`) : `A full stack costs ◆ ${cost} gems  ·  you have ${gems}`,
      CX, CONT_Y + 1, can ? 28 : 24, CONT_W - 50, can ? '#ffffff' : 'rgba(255,255,255,0.4)', 'center', '800');
    if (shopWiped) fitText('No continue left, so your Gem Shop perks were reset. Your gems are kept.', CX, 846, 24, W - 300, '#ff8fb8', 'center', '700');
    if (time - overAt > 1.0 && Math.sin(time * 4) > -0.3) text(can ? 'or press Space to start a new run' : 'Click or press Space to play again', CX, 885, can ? 30 : 42, C.gold, 'center', '800', 20);
    button('shop', 'GEM SHOP  (press G)', CX - 560, 950, 360, 64, '#3fd8ff', true, 26);
    button('board', 'LEADERBOARD  (press L)', CX - 180, 950, 360, 64, C.pink, true, 26);
    button('settings', 'SETTINGS  (press O)', CX + 200, 950, 360, 64, '#9fb3c8', true, 26);
  } else if (state === 'gift') drawStart();
  else if (state === 'upgrade') drawCards();
  else if (state === 'wheel') drawWheel();
  else if (state === 'shop') drawShop();
  else if (state === 'board') drawLeaderboard();
  else if (state === 'news') drawNews();
  else if (state === 'tut') drawTut();
  else if (state === 'name') drawNameScreen();
  else if (state === 'cards') drawCatalog();
  else if (state === 'settings') drawSettings();
  else if (state === 'jackpot') drawJackpot();
}

function drawSettings() {
  overlay();
  const pw = 1060, ph = 770, px = CX - pw / 2, py = 190;
  rrect(px, py, pw, ph, 30); ctx.fillStyle = '#071a26'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = C.teal; ctx.stroke(); if (XMAS) xmasFrame(px, py, pw, ph, 30);
  text('SETTINGS', CX, py + 80, 72, C.gold, 'center', '900', 24);
  text('SOUND VOLUME', CX, py + 180, 30, '#ffffff', 'center', '800');
  const on = !muted, k = volume / 100, ty = SET_TY;
  rrect(SET_TX, ty - 10, SET_TW, 20, 10); ctx.fillStyle = '#0c2533'; ctx.fill();
  if (k > 0) { rrect(SET_TX, ty - 10, SET_TW * k, 20, 10); ctx.fillStyle = on ? C.teal : 'rgba(255,255,255,0.25)'; ctx.fill(); }
  ctx.beginPath(); ctx.arc(SET_TX + SET_TW * k, ty, 26, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = on ? C.gold : 'rgba(255,255,255,0.4)'; ctx.stroke();
  btns.push({ id: 'volTrack', x: SET_TX - 30, y: ty - 40, w: SET_TW + 60, h: 80 });   // click or drag along it
  button('volDown', '−', SET_TX - 140, ty - 40, 80, 80, C.teal, true, 48);
  button('volUp', '+', SET_TX + SET_TW + 60, ty - 40, 80, 80, C.teal, true, 48);
  text(on ? `${volume}%` : `SOUND OFF  (${volume}%)`, CX, ty + 80, 40, on ? '#ffffff' : C.pink, 'center', '900');
  button('volMute', `${muted ? 'TURN SOUND ON' : 'TURN SOUND OFF'}${LITE ? '' : '  (press S)'}`, CX - 240, py + 410, 480, 70, muted ? C.pink : C.teal, true, 26);
  button('tut', LITE ? 'HOW TO PLAY' : 'HOW TO PLAY  (press H)', CX - 460, py + 505, 440, 70, C.teal, true, 26);
  button('news', LITE ? "WHAT'S NEW" : "WHAT'S NEW  (press N)", CX + 20, py + 505, 440, 70, C.violet, true, 26);
  if (!LITE) text('Left and Right arrows change the volume  ·  C shows all the cards any time  ·  O opens Settings', CX, py + 616, 22, 'rgba(255,255,255,0.55)', 'center', '600');
  button('setClose', LITE ? 'CLOSE' : 'CLOSE  (press B)', CX - 200, py + 662, 400, 70, C.gold, true, 28);
}

// ---------- Buttons ----------
// Screens add their buttons as they draw; a click or tap is matched against last frame's buttons
let btns = [];
function button(id, label, x, y, w, h, color = C.teal, on = true, size = 28) {
  const hov = on && !LITE && mx >= x && mx <= x + w && my >= y && my <= y + h;
  if (XMAS) xmasPill(x, y, w, h, color, on, hov);
  else {
    rrect(x, y, w, h, h / 2);
    ctx.fillStyle = on ? (hov ? '#145a6b' : '#0c3442') : 'rgba(255,255,255,0.05)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = on ? (hov ? '#ffffff' : color) : 'rgba(255,255,255,0.15)'; ctx.stroke();
  }
  fitText(label, x + w / 2, y + h / 2 + 1, size, w - 34, on ? '#ffffff' : 'rgba(255,255,255,0.35)', 'center', '800');
  if (on) btns.push({ id, x, y, w, h });
}
function btnAt(x, y) {
  for (let i = btns.length - 1; i >= 0; i--) { const b = btns[i]; if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id; }
  return null;
}

// ---------- Gems counter (top right, always on screen) ----------
function drawGemIcon(x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x - r, y - r * 0.35); ctx.lineTo(x - r * 0.5, y - r * 0.85); ctx.lineTo(x + r * 0.5, y - r * 0.85); ctx.lineTo(x + r, y - r * 0.35); ctx.lineTo(x, y + r); ctx.closePath();
  const g = ctx.createLinearGradient(x, y - r, x, y + r);
  g.addColorStop(0, '#d8fdff'); g.addColorStop(0.45, '#3fd8ff'); g.addColorStop(1, '#1462c9');
  ctx.fillStyle = g; ctx.fill();
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1.5, r * 0.08); ctx.strokeStyle = '#e8feff'; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - r, y - r * 0.35); ctx.lineTo(x + r, y - r * 0.35);
  ctx.moveTo(x - r * 0.5, y - r * 0.85); ctx.lineTo(x - r * 0.22, y - r * 0.35); ctx.lineTo(x, y + r); ctx.lineTo(x + r * 0.22, y - r * 0.35); ctx.lineTo(x + r * 0.5, y - r * 0.85);
  ctx.lineWidth = Math.max(1, r * 0.05); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke(); ctx.lineJoin = 'miter';
}
function drawGems() {
  const x = 1640, y = 20, w = 250, h = 64, f = gemFlash;
  rrect(x, y, w, h, h / 2); ctx.fillStyle = '#06202c'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = f > 0.05 ? '#ffffff' : '#3fd8ff'; ctx.shadowColor = '#3fd8ff'; ctx.shadowBlur = 10 + 30 * f; ctx.stroke(); ctx.shadowBlur = 0;
  drawGemIcon(x + 40, y + h / 2 + 2, 21 * (1 + 0.3 * f));
  fitText(String(gems), x + 74, y + h / 2 + 1, 38, 92, '#ffffff', 'left', '900');
  text('GEMS', x + w - 22, y + h / 2 + 2, 18, '#8fe9ff', 'right', '800');
  if (canOpenShop()) {   // click it for the Gem Shop
    if (!LITE && mx >= x && mx <= x + w && my >= y && my <= y + h) { rrect(x, y, w, h, h / 2); ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff'; ctx.stroke(); }
    btns.push({ id: 'gems', x, y, w, h });
  }
}

// ---------- Gem shop ----------
const SH_W = 440, SH_H = 270, SH_GAP = 40, SH_Y = 250;
function drawShop() {
  dim(0.9); if (XMAS) xmasBackdrop();
  text('GEM SHOP', CX, 120, 86, '#3fd8ff', 'center', '900', 30);
  text(shopFrom === 'over' ? 'Perks count straight away if you continue this game. They reset when a game ends with no continue.' : RUN_STATES.includes(shopFrom) ? 'Perks count in this game from the next round. They reset when a game ends with no continue.' : 'Perks start with your next game. They reset when a game ends with no continue.', CX, 196, 30, 'rgba(255,255,255,0.75)', 'center', '600');
  SHOP.forEach((it, i) => {
    const inRow = Math.min(3, SHOP.length - ((i / 3) | 0) * 3);   // a short last row is centred
    const x = CX - (inRow * SH_W + (inRow - 1) * SH_GAP) / 2 + (i % 3) * (SH_W + SH_GAP), y = SH_Y + ((i / 3) | 0) * (SH_H + SH_GAP);
    const lvl = perk(it.id), max = lvl >= it.costs.length, cost = max ? 0 : it.costs[lvl], can = !max && gems >= cost;
    const hov = can && !LITE && mx >= x && mx <= x + SH_W && my >= y && my <= y + SH_H, fl = i === shopFlashI ? Math.max(0, 1 - (time - shopFlashT) / 0.8) : 0;
    rrect(x, y + (hov ? -8 : 0), SH_W, SH_H, 24);
    const g = ctx.createLinearGradient(0, y, 0, y + SH_H); g.addColorStop(0, max ? '#3a2f10' : '#103a4d'); g.addColorStop(1, '#071722');
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = hov ? 5 : 3; ctx.strokeStyle = fl > 0 ? '#ffffff' : max ? C.gold : can ? (hov ? '#ffffff' : '#3fd8ff') : 'rgba(255,255,255,0.2)';
    ctx.shadowColor = max ? C.gold : '#3fd8ff'; ctx.shadowBlur = hov || fl > 0 ? 26 + 30 * fl : 0; ctx.stroke(); ctx.shadowBlur = 0;
    const yy = y + (hov ? -8 : 0);
    if (XMAS) { rrect(x, yy, SH_W, SH_H, 24); candyStroke(hov ? 10 : 7, fl > 0 || max ? C.gold : can ? XC.red : '#5b6f8f', 18); snowCap(x + 20, yy - 2, SH_W - 40, 12); drawHolly(x + 26, yy + 28, 0.95); drawHolly(x + SH_W - 26, yy + 28, 0.95, -1); }
    fitText(it.name, x + SH_W / 2, yy + 46, 36, SH_W - 40, '#ffffff', 'center', '900');
    wrap(it.desc, x + SH_W / 2, yy + 96, 24, SH_W - 60, 'rgba(255,255,255,0.8)', 31);
    if (it.costs.length > 1) for (let k = 0; k < it.costs.length; k++) {
      ctx.beginPath(); ctx.arc(x + SH_W / 2 + (k - (it.costs.length - 1) / 2) * 30, yy + 172, 9, 0, Math.PI * 2);
      ctx.fillStyle = k < lvl ? C.gold : 'rgba(255,255,255,0.12)'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,197,61,0.7)'; ctx.stroke();
    }
    if (max) text(it.costs.length > 1 ? 'MAXED OUT' : it.id === 'trap' && trapUsed && RUN_STATES.includes(shopFrom) ? 'USED THIS GAME' : 'OWNED', x + SH_W / 2, yy + 226, 30, C.gold, 'center', '900', 10);
    else {
      drawGemIcon(x + SH_W / 2 - 52, yy + 228, 17);
      text(String(cost), x + SH_W / 2 - 26, yy + 228, 34, can ? '#ffffff' : 'rgba(255,255,255,0.4)', 'left', '900');
      if (!LITE) text(`press ${i + 1}`, x + SH_W - 24, yy + 246, 17, 'rgba(255,255,255,0.4)', 'right', '600');
      if (!can) text(`need ${cost - gems} more`, x + 24, yy + 246, 17, 'rgba(255,255,255,0.4)', 'left', '600');
    }
    if (can) btns.push({ id: 'buy' + i, x, y, w: SH_W, h: SH_H });
  });
  button('back', 'BACK  (press B)', CX - 200, 900, 400, 70, C.teal, true, 28);
}

// ---------- All the cards (user, 2026-12-10): every card as it looks, 10 to a page ----------
const onPerk = id => PERK_LEVELS.some(l => l.some(p => p.id === id));
const CATALOG = UPGRADES.filter(u => !RESTING.has(u.id) || onPerk(u.id)).sort((a, b) => a.r - b.r).map(u => ({ u, tag: u.xmas ? 'UNTIL DECEMBER 26' : RESTING.has(u.id) ? 'PERK WHEEL ONLY' : onPerk(u.id) ? 'ALSO ON THE PERK WHEEL' : '' }))
  .concat(WHEEL.map(u => ({ u, tag: onPerk(u.id) ? 'DEATH MATCH + PERK WHEEL' : 'DEATH MATCH WHEEL ONLY' })),
    Object.values(DAILY).filter(u => u !== upgradeById[u.id] && u.name !== upgradeById[u.id].name).map(u => ({ u, tag: 'DEATH MATCH WHEEL ONLY' })),
    [{ u: JACKPOT_DROP, tag: 'PERK WHEEL LEVEL 3 ONLY' }], XMAS ? [...TRICKS, ...DM_TRICKS, HEART].map(u => ({ u, tag: u === HEART ? 'A RARE SURPRISE' : DM_TRICKS.includes(u) ? 'DEATH MATCH ONLY' : 'HIDES IN THE PRESENTS' })) : []);
const CAT_PER = 10, CAT_K = 0.7;
let catPage = 0;
const catPages = () => Math.ceil(CATALOG.length / CAT_PER);
function drawCatalog() {
  dim(0.92); if (XMAS) xmasBackdrop();
  text('ALL THE CARDS', CX, 92, 72, C.gold, 'center', '900', 26);
  text(`Page ${catPage + 1} of ${catPages()}  ·  ★ common  ★★ rare  ★★★ very rare  ★★★★ ultra rare  ★★★★★ legendary`, CX, 152, 24, 'rgba(255,255,255,0.7)', 'center', '600');
  const cw = CARD_W * CAT_K, ch = CARD_H * CAT_K, gap = 28, x0 = CX - (5 * cw + 4 * gap) / 2;
  CATALOG.slice(catPage * CAT_PER, catPage * CAT_PER + CAT_PER).forEach(({ u, tag }, i) => {
    const x = x0 + (i % 5) * (cw + gap), y = 205 + ((i / 5) | 0) * (ch + 46);
    ctx.save(); ctx.translate(x, y); ctx.scale(CAT_K, CAT_K); drawCard(u, 0, 0, false, -1); ctx.restore();
    if (tag) fitText(tag, x + cw / 2, y + ch + 18, 17, cw, u.id === 'stealer' ? STEAL_RED : tag.startsWith('DEATH') ? C.pink : '#8fe9ff', 'center', '800');
  });
  if (catPage > 0) button('catPrev', '←  PREVIOUS', CX - 640, 936, 300, 64, C.teal, true, 26);
  button('back', 'BACK  (press B)', CX - 200, 936, 400, 64, C.teal, true, 26);
  if (catPage < catPages() - 1) button('catNext', 'NEXT  →', CX + 340, 936, 300, 64, C.gold, true, 26);
}

// ---------- Game update box ----------
function drawNews() {
  dim(0.9); if (XMAS) xmasBackdrop();
  const bw = 1300, bh = 900, bx = CX - bw / 2, by = 80;
  box(bx, by, bw, bh, null);
  text("WHAT'S NEW", CX, by + 90, 92, C.gold, 'center', '900', 30);
  if (newsPage === 1) { drawNewsCards(bx, by, bw, bh); return; }
  text('The latest changes to the game.', CX, by + 160, 30, 'rgba(255,255,255,0.75)', 'center', '600');
  const top = by + NEWS_BOX.top, bot = by + NEWS_BOX.bottom, more = newsMax() > 0;
  ctx.save(); ctx.beginPath(); ctx.rect(bx + 20, top, bw - 40, bot - top); ctx.clip();
  let y = top + 30 - newsScroll;
  for (const [head, line] of NEWS) {
    ctx.beginPath(); ctx.arc(bx + 80, y + 14, 10, 0, Math.PI * 2); ctx.fillStyle = C.teal; ctx.fill();
    text(head, bx + 110, y, 30, C.teal, 'left', '900');
    fitText(line, bx + 110, y + 40, 26, bw - 200, '#ffffff', 'left', '600');
    y += NEWS_BOX.row;
  }
  ctx.restore();
  if (more) {
    // fade the cut-off edges, and the scroll bar on the right
    for (const [ey, dir] of [[top, 1], [bot, -1]].filter(([, d]) => d > 0 ? newsScroll > 2 : newsScroll < newsMax() - 2)) { const g = ctx.createLinearGradient(0, ey, 0, ey + dir * 40); g.addColorStop(0, 'rgba(7,23,34,1)'); g.addColorStop(1, 'rgba(7,23,34,0)'); ctx.fillStyle = g; ctx.fillRect(bx + 20, Math.min(ey, ey + dir * 40), bw - 80, 40); }
    const sb = newsBar(), hot = newsDrag || (!LITE && mx >= sb.x - 10 && mx <= sb.x + sb.w + 10 && my >= sb.y && my <= sb.y + sb.h);
    rrect(sb.x, sb.y, sb.w, sb.h, sb.w / 2); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
    rrect(sb.x, sb.ty, sb.w, sb.th, sb.w / 2); ctx.fillStyle = hot ? '#ffffff' : C.teal; ctx.fill();
  }
  if (NEWS_CARDS.length) button('newsNext', 'NEXT: NEW CARDS  →', CX - 230, by + bh - 100, 460, 72, C.gold, true, 30);
  else button('newsClose', 'CLOSE', CX - 200, by + bh - 100, 400, 72, C.gold, true, 32);
  if (!LITE) text(NEWS_CARDS.length ? 'press Space or Enter for the new cards' : 'press Space or Enter to close', CX, by + bh + 40, 24, 'rgba(255,255,255,0.5)', 'center', '600');
  newsX(bx, by, bw);
}
function drawNewsCards(bx, by, bw, bh) {
  text('New cards to look out for.', CX, by + 160, 30, 'rgba(255,255,255,0.75)', 'center', '600');
  const k = CAT_K, cw = CARD_W * k, ch = CARD_H * k, n = NEWS_CARDS.length, gap = 18, x0 = CX - (n * cw + (n - 1) * gap) / 2, y = by + 230;
  NEWS_CARDS.forEach(({ id, isNew }, i) => {
    const c = CATALOG.find(e => e.u.id === id); if (!c) return;
    const x = x0 + i * (cw + gap);
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k); drawCard(c.u, 0, 0, false, -1); ctx.restore();
    fitText(c.tag, x + cw / 2, y + ch + 20, 17, cw, c.tag.startsWith('DEATH') ? C.pink : '#8fe9ff', 'center', '800');
    if (isNew) {   // a NEW badge on this update's card
      rrect(x + cw - 70, y - 16, 84, 38, 19); ctx.fillStyle = C.gold; ctx.shadowColor = C.gold; ctx.shadowBlur = 14 + 8 * Math.sin(time * 4); ctx.fill(); ctx.shadowBlur = 0;
      text('NEW', x + cw - 28, y + 3, 22, '#06121f', 'center', '900');
    }
  });
  text('See every card any time with the ALL CARDS button on the title screen.', CX, by + 650, 24, 'rgba(255,255,255,0.6)', 'center', '600');
  button('newsBack', '←  BACK', CX - 430, by + bh - 100, 220, 72, C.teal, true, 28);
  button('newsClose', 'CLOSE', CX - 180, by + bh - 100, 360, 72, C.gold, true, 32);
  if (!LITE) text('press Space or Enter to close', CX, by + bh + 40, 24, 'rgba(255,255,255,0.5)', 'center', '600');
  newsX(bx, by, bw);
}
function newsX(bx, by, bw) {
  // the X in the corner, like the leaderboard's
  const xs = 72, xx = bx + bw - xs / 2, xy = by - xs / 2, xh = !LITE && mx >= xx && mx <= xx + xs && my >= xy && my <= xy + xs;
  ctx.beginPath(); ctx.arc(xx + xs / 2, xy + xs / 2, xs / 2, 0, Math.PI * 2);
  ctx.fillStyle = xh ? '#7a1430' : '#3a0c1c'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = xh ? '#ffffff' : C.pink; ctx.stroke();
  ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.strokeStyle = '#ffffff'; ctx.beginPath();
  ctx.moveTo(xx + 24, xy + 24); ctx.lineTo(xx + xs - 24, xy + xs - 24); ctx.moveTo(xx + xs - 24, xy + 24); ctx.lineTo(xx + 24, xy + xs - 24); ctx.stroke(); ctx.lineCap = 'butt';
  btns.push({ id: 'newsClose', x: xx, y: xy, w: xs, h: xs });
}

// ---------- Leaderboard ----------
function drawLeaderboard() {
  dim(0.9); if (XMAS) xmasBackdrop();
  text('LEADERBOARD', CX, 120, 86, C.pink, 'center', '900', 30);
  const gone = stolenIds();
  if (gone.length) {
    text(`HA HA! ${gone.length === 1 ? 'THIS SCORE IS' : 'THESE SCORES ARE'} MINE NOW!`, CX, 190, 34, '#b9e87c', 'center', '900', 12);
    drawGrinch(CX - 470, 140, 1.15);
    text(`Clear level ${robbed.won + 1} to win the next one back. Santa will bring the rest home on December 27.`, CX, 1006, 28, '#ffffff', 'center', '700');
  } else text('The 10 best games on this device', CX, 196, 30, 'rgba(255,255,255,0.75)', 'center', '600');
  box(CX - 660, 240, 1320, 630, null);
  const cR = CX - 600, cN = CX - 530, cT = CX + 160, cL = CX + 210, cD = CX + 610;
  text('#', cR, 285, 22, C.gold, 'left', '800'); text('NAME', cN, 285, 22, C.gold, 'left', '800');
  text('RUN TOTAL', cT, 285, 22, C.gold, 'right', '800'); text('REACHED', cL, 285, 22, C.gold, 'left', '800'); text('DATE', cD, 285, 22, C.gold, 'right', '800');
  ctx.fillStyle = 'rgba(255,197,61,0.35)'; ctx.fillRect(CX - 620, 308, 1240, 2);
  if (!board.length) text('No games yet. Play one!', CX, 560, 36, 'rgba(255,255,255,0.5)', 'center', '700');
  board.forEach((e, i) => {
    const y = 345 + i * 52, mine = runEntry && e.id === runEntry.id;
    if (mine) { rrect(CX - 630, y - 24, 1260, 48, 12); ctx.fillStyle = 'rgba(255,197,61,0.16)'; ctx.fill(); }
    const col = i === 0 ? C.gold : '#ffffff';
    text(String(i + 1), cR, y, 30, col, 'left', '900');
    if (gone.includes(e.id)) { drawGrinch(cN + 15, y + 3, 0.27); text('THE GRINCH', cN + 44, y, 30, '#8fd14a', 'left', '900'); }
    else fitText(e.name, cN, y, 30, 380, col, 'left', '800');
    fitText(money(e.total), cT, y, 30, 300, col, 'right', '900');
    fitText(reachedName(e.reached), cL, y, 26, 250, 'rgba(255,255,255,0.75)', 'left', '600');
    text(e.date, cD, y, 24, 'rgba(255,255,255,0.6)', 'right', '600');
  });
  button('boardClose', 'CLOSE  (press B or L)', CX - 220, 900, 440, 70, C.teal, true, 28);
  // an X in the top corner of the table (user, 2026-12-12)
  const xx = CX + 660 - 36, xy = 240 - 36, xs = 72, xh = !LITE && mx >= xx && mx <= xx + xs && my >= xy && my <= xy + xs;
  ctx.beginPath(); ctx.arc(xx + xs / 2, xy + xs / 2, xs / 2, 0, Math.PI * 2);
  ctx.fillStyle = xh ? '#7a1430' : '#3a0c1c'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = xh ? '#ffffff' : C.pink; ctx.stroke();
  ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.strokeStyle = '#ffffff'; ctx.beginPath();
  ctx.moveTo(xx + 24, xy + 24); ctx.lineTo(xx + xs - 24, xy + xs - 24); ctx.moveTo(xx + xs - 24, xy + 24); ctx.lineTo(xx + 24, xy + xs - 24); ctx.stroke(); ctx.lineCap = 'butt';
  btns.push({ id: 'boardClose', x: xx, y: xy, w: xs, h: xs });
}

// ---------- How to play ----------
const TUT = [
  { title: 'DROP YOUR CHIPS', lines: () => [
      LITE ? 'Tap where you want a chip to drop. Keep tapping to drop more.' : 'Aim with the mouse or arrow keys, then click or press Space to drop a chip. Keep going to drop more.',
      'Every peg a chip bounces off pays a little. The pocket it lands in at the bottom pays the most.',
      'The pockets pay $1,000 up to $100,000 in the middle. The two $0 pockets pay nothing.'],
    art(x, y) {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 6 + r; c++) drawPeg({ x: x + (c - (5 + r) / 2) * 56, y: y - 60 + r * 46, r: PR, type: r === 1 && c === 3 ? 'gold' : 'normal', base: 'normal', flash: 0, used: false });
      drawChip(x - 28, y - 112, CHIP_COLORS[0], '', 1, time * 2, 20);
      [1000, 10000, 100000, 10000, 1000].forEach((v, i) => {
        rrect(x - 290 + i * 118, y + 92, 108, 52, 10); ctx.fillStyle = slotColor(v); ctx.fill();
        fitText(money(v), x - 236 + i * 118, y + 119, 26, 98, '#06121f', 'center', '900');
      });
    } },
  { title: 'WHAT EACH PEG IS WORTH', artY: 335, linesY: 735, lines: () => [
      'Every amount is multiplied by the chip\'s value and the round multiplier (x1 in level 1, x2 in level 2...). A lit row doubles its pegs again.',
      'Example: in level 2 (x2), a golden chip (x3) that has hit a gold peg (x2) earns $100 x 3 x 2 x 2 = $1,200 a bounce, and $120,000 in a $10,000 pocket.'],
    art(x, y) {
      const rows = [['normal', 'Plain peg', '$100 every bounce'], ['gold', 'Gold peg', '$100, and doubles the chip (up to x8)'],
        ['midas', 'Midas peg', '$1,000, and makes the chip x10 on everything'], ['ring', 'Bonus ring', '$100, plus a $1,000 bonus'],
        ['pink', 'Pink peg', '$100, and copies the chip, value and all'], ['bouncy', 'Bouncy peg or wall', '$500 a hit, and flings the chip'],
        ['magnet', 'Magnet peg', '$100, and pulls chips toward it'], ['w:guide', 'Guide or pink wall', 'No points: they steer or copy chips']];
      rows.forEach(([k, name, what], i) => {
        const cx = x - 680 + (i % 2) * 700, cy = y - 20 + ((i / 2) | 0) * 98;
        ctx.save(); ctx.translate(cx + 40, cy); ctx.scale(2.6, 2.6); ctx.translate(-(cx + 40), -cy);
        if (k.startsWith('w:')) drawStick(demoStick(cx + 40, cy, -0.7, 'guide', 13));
        else drawPeg({ x: cx + 40, y: cy, r: PR, type: k, base: k, flash: 0, used: false });
        ctx.restore();
        text(name, cx + 95, cy - 17, 30, C.gold, 'left', '900');
        fitText(what, cx + 95, cy + 20, 25, 580, '#ffffff', 'left', '600');
      });
    } },
  { title: 'BEAT THE GOAL', lines: () => [
      'Each round has a money goal. Drop your whole stack of chips to reach it.',
      'Reach the goal and you clear the round. Miss it and the game is over.',
      'There are 10 levels of 4 rounds. The goals keep growing, and so does the round multiplier: x1 in level 1, x2 in level 2, and so on.',
      'After level 10 comes the Death Match: endless rounds that pay no gems. A continue costs 50 gems, then 50 more each time.'],
    art(x, y) {
      box(x - 230, y - 120, 460, 230, 'LEVEL 1 · ROUND 1 GOAL', XMAS ? XC.frost : C.gold);
      text('$25,000', x, y - 40, 60, '#ffffff', 'center', '900', 14);
      const p = 0.5 + 0.5 * Math.sin(time * 1.5);
      rrect(x - 190, y + 20, 380, 30, 15); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
      rrect(x - 190, y + 20, Math.max(30, 380 * p), 30, 15); ctx.fillStyle = p > 0.97 ? C.gold : C.teal; ctx.fill();
      text(p > 0.97 ? 'REACHED!' : Math.round(p * 100) + '%', x, y + 78, 24, p > 0.97 ? C.gold : 'rgba(255,255,255,0.7)', 'center', '800');
    } },
  { title: 'SPECIAL PEGS AND LIGHTS', lines: () => [
      'Gold pegs double a chip. Pink pegs and pink walls make a copy of it. Rings pay a bonus.',
      'Land a chip in all 9 pockets in one round and every pocket pays double. Do it again for x4.',
      'The triangles on the side walls light up red: light both sides of a row and its pegs turn red and pay double.'],
    art(x, y) {
      const items = [['gold', 'doubles'], ['pink', 'copies'], ['ring', 'bonus'], ['w:clone', 'copies'], ['light', 'lights']];
      items.forEach(([k, label], i) => {
        const px = x + (i - 2) * 190, py = y - 20;
        ctx.save(); ctx.translate(px, py); ctx.scale(3, 3); ctx.translate(-px, -py);
        if (k === 'light') { ctx.beginPath(); ctx.moveTo(px - 12, py - 8); ctx.lineTo(px + 12, py - 8); ctx.lineTo(px, py + 9); ctx.closePath(); ctx.fillStyle = C.row[0]; ctx.fill(); }
        else if (k.startsWith('w:')) drawStick(demoStick(px, py, -0.7, 'clone', 14));
        else drawPeg({ x: px, y: py, r: PR, type: k, base: k, flash: 0, used: false });
        ctx.restore();
        text(label, px, y + 70, 28, 'rgba(255,255,255,0.85)', 'center', '700');
      });
    } },
  { title: 'UPGRADES AND THE PERK WHEEL', artY: 365, linesY: 525, lines: () => [
      XMAS ? 'After each round you clear, pick 1 of 3 presents. They all look the same, and each one hides an upgrade card.' : 'After each round you clear, pick 1 of 3 upgrade cards. Some you place on the board yourself.',
      XMAS ? 'More stars means rarer and stronger. Don\'t like your card? Give it up and open another present. ALL CARDS on the title screen shows them all.' : 'More stars means rarer and stronger. Don\'t like the three? Take a free NEW CARDS. ALL CARDS on the title screen shows them all.',
      'Or spin the Perk Wheel for gems instead: level 1 costs 25 gems and has good prizes.',
      'Level 2 (50 gems) has bigger prizes. Level 3 (75 gems) has legendary prizes and the Jackpot Slots, once per run (a head start on the next goal; three JACKPOTs meet the whole goal).'],
    art(x, y) {
      [1, 3, 5].forEach((r, i) => {
        const cx = x - 360 + i * 175, rar = RARITY[r];
        rrect(cx - 70, y - 110, 140, 200, 16); ctx.fillStyle = rar.bg; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = rar.color; ctx.stroke();
        fitText(rar.stars, cx, y - 82, 22, 124, rar.color, 'center', '900');
      });
      text('or', x + 160, y - 10, 36, 'rgba(255,255,255,0.7)', 'center', '800');
      for (let i = 0; i < 8; i++) {
        const a = time * 0.6 + i * Math.PI / 4;
        ctx.beginPath(); ctx.moveTo(x + 330, y - 10); ctx.arc(x + 330, y - 10, 100, a, a + Math.PI / 4); ctx.closePath();
        ctx.fillStyle = (XMAS ? WREATH_COLORS : PERK_COLORS)[i % (XMAS ? 8 : PERK_COLORS.length)]; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#ffe2b0'; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(x + 330, y - 10, 26, 0, Math.PI * 2); ctx.fillStyle = '#071722'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = C.gold; ctx.stroke();
    } },
  { title: 'GEMS', lines: () => [
      'Every round you clear earns gems: 1 in level 1, 2 in level 2, and so on. Gems are kept between games.',
      'Missed a goal? Spend gems on a fresh stack of chips and keep going. Each retry costs twice the last one.',
      'Spend gems in the Gem Shop on perks. They last until a game ends with no continue left. Then check the Leaderboard.'],
    art(x, y) {
      drawGemIcon(x, y - 10, 70 + 6 * Math.sin(time * 3));
      for (let i = 0; i < 6; i++) {
        const a = time + i * Math.PI / 3, rr = 120 + 10 * Math.sin(time * 4 + i);
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(time * 5 + i); drawGemIcon(x + Math.cos(a) * rr * 1.6, y - 10 + Math.sin(a) * rr * 0.6, 14); ctx.globalAlpha = 1;
      }
    } },
];
function drawTut() {
  dim(0.92); if (XMAS) xmasBackdrop();
  box(CX - 760, 100, 1520, 900, null);
  const pg = TUT[tutPage], last = tutPage === TUT.length - 1;
  text(`HOW TO PLAY  ·  ${tutPage + 1} OF ${TUT.length}`, CX, 150, 24, C.teal, 'center', '800');
  text(pg.title, CX, 215, 62, C.gold, 'center', '900', 22);
  pg.art(CX, pg.artY || 420);
  let y = pg.linesY || 620;
  ctx.font = `500 30px ${FONT}`;
  for (const line of pg.lines()) {   // left-aligned paragraphs with a gold dot
    const words = line.split(' '); let cur = '', first = true;
    ctx.beginPath(); ctx.arc(CX - 650, y, 7, 0, Math.PI * 2); ctx.fillStyle = C.gold; ctx.fill();
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      ctx.font = `500 30px ${FONT}`;
      if (ctx.measureText(t).width > 1260 && cur) { text(cur, CX - 625, y, 30, '#ffffff', 'left', '500'); cur = w; y += 40; first = false; }
      else cur = t;
    }
    if (cur) text(cur, CX - 625, y, 30, '#ffffff', 'left', '500');
    y += 56;
  }
  for (let i = 0; i < TUT.length; i++) { ctx.beginPath(); ctx.arc(CX + (i - (TUT.length - 1) / 2) * 30, 952, 8, 0, Math.PI * 2); ctx.fillStyle = i === tutPage ? C.gold : 'rgba(255,255,255,0.2)'; ctx.fill(); }
  if (tutPage > 0) button('tutBack', '←  BACK', CX - 720, 922, 260, 60, C.teal, true, 26);
  button('tutNext', last ? 'DONE' : 'NEXT  →', CX + 460, 922, 260, 60, C.gold, true, 26);
  if (!last) button('tutSkip', 'SKIP', CX + 560, 122, 160, 50, 'rgba(255,255,255,0.4)', true, 22);
}

// Upright phone: a "turn it sideways" screen, drawn straight in screen pixels
function drawTurnPhone(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#071d2b'; ctx.fillRect(0, 0, cv.width, cv.height);
  const k = cv.width / 400, cx = cv.width / 2, cy = cv.height * 0.42;
  ctx.setTransform(k, 0, 0, k, cx, cy);
  const a = Math.min(1, Math.max(0, Math.sin(t * 1.2) * 1.4)) * Math.PI / 2;   // the phone tips over and back
  ctx.save(); ctx.rotate(-a);
  rrect(-45, -80, 90, 160, 14); ctx.lineWidth = 6; ctx.strokeStyle = C.teal; ctx.stroke();
  ctx.fillStyle = 'rgba(46,230,214,0.12)'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 66, 5, 0, Math.PI * 2); ctx.fillStyle = C.teal; ctx.fill();
  ctx.restore();
  text('TURN YOUR PHONE', 0, 150, 30, C.gold, 'center', '900');
  text('SIDEWAYS TO PLAY', 0, 188, 30, C.gold, 'center', '900');
  text('Peg Drop plays on a wide screen', 0, 232, 17, 'rgba(255,255,255,0.7)', 'center', '600');
}
let frameErrs = 0;
function frame(now) {
  requestAnimationFrame(frame);   // first, so one bad frame can never stop the game
  try { drawFrame(now); }
  catch (e) {
    if (frameErrs++ < 5) console.error(e);
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  }
}
function drawFrame(now) {
  const dt = Math.max(0, Math.min(0.05, (now - prev) / 1000)); prev = now;
  if (portrait()) { drawTurnPhone(now / 1000); placeNameBox(); return; }   // the game waits while the phone is upright
  update(dt);
  if (!layers || layers.w !== cv.width || layers.h !== cv.height) buildLayers();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#030b12'; ctx.fillRect(0, 0, cv.width, cv.height);   // always wipe the last frame, even if the layers went blank
  ctx.drawImage(layers.both, 0, 0);
  ctx.setTransform(scale, 0, 0, scale, offX, offY);
  drawStars();
  drawBulbs();
  drawBanner();
  drawBoard();
  drawPlacement();
  drawChips();
  drawFx();
  ctx.setTransform(scale, 0, 0, scale, offX, offY);
  drawGrin();
  btns = [];
  if (canStop()) button('placeDone', 'DONE  (press D)', R - 250, 153, 230, 40, C.gold, true, 21);
  drawLeft();
  drawRight();
  drawScreens();
  drawGems();
  placeNameBox();
}
slots = makeSlots();
// every time the game is opened, website and Windows copy (user, 2026-12-24)
if (XMAS) state = 'hello';
refundTrap();
if (scoresBack()) state = 'hello';   // the Grinch gives the scores back
requestAnimationFrame(frame);
