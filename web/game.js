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

// Layout modes (user, 2026-12-15, step 1 on the 'layouts' branch): Mobile, Desktop and Console, like the user's
// other game. Picked on the "How are you playing?" screen at first launch, kept on the device (pegdrop.layout),
// changed any time from MENU (title and game over screens, or Start on a controller). Same game and saves in all
// three. Console: bigger small text, controller hints. Mobile still draws like Desktop until step 2.
const LAYOUTS = ['mobile', 'desktop', 'console'];
let layout = localStorage.getItem('pegdrop.layout');
if (!LAYOUTS.includes(layout)) layout = '';
if (layout) document.documentElement.dataset.layout = layout;
let layoutThen = 'title', layoutFirst = false;
let pad = false, padActive = false;   // a controller is connected / is the one being used (see Game controller)
const isConsole = () => layout === 'console';
function setLayout(m) { layout = m; localStorage.setItem('pegdrop.layout', m); document.documentElement.dataset.layout = m; }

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
const stickColor = k => k === 'clone' ? C.pink : k === 'bouncy' ? C.violet : C.teal;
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
  { id: 'doubleSlot', r: 2, name: 'Double Pocket', desc: 'Doubles all a pocket pays. A $0 pocket becomes $10,000. Once per pocket.', place: 'slot' },
  { id: 'bonanza', r: 3, name: 'Bonanza', desc: 'Every pocket pays $25K to $100K more, and the amount grows every round.' },
  { id: 'warpPocket', r: 3, name: 'Warp Pocket', desc: '5 chips a round warp up top, +1 multiplier each. Stack it: +5 warps, +1 more.', place: 'slot' },
  { id: 'multPocket', r: 3, name: 'Multiplier Pocket', desc: 'The first 10 chips a round that land here add +2 to the round multiplier.', place: 'slot' },
  // other
  { id: 'goldRush', r: 2, name: 'Gold Rush', desc: 'Three more gold pegs appear on every drop.' },
  { id: 'bigMult', r: 5, name: 'Mega Multiplier', desc: 'One gold peg hit now makes a chip x16 straight away.' },
];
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
  { id: 'multSurge', r: 5, wheel: 'MULTIPLIER|SURGE', name: 'Multiplier Surge', desc: 'Once per run. Every round\'s starting multiplier is x5 for the rest of the game.' },
];
const upgradeById = Object.fromEntries(UPGRADES.concat(WHEEL).map(u => [u.id, u]));
// The Death Match wheel: +5 Chips was swapped for a second Clone Storm (user, 2026-12-11); Gold Fever became Big Board,
// Golden Stack became Second Life (renamed Second Chance, user 2026-12-12), and Gem Refill was added as a 9th wedge (user, 2026-12-12). Golden Stack stays on the Perk Wheel.
// One Clone Storm wedge, not two (user, 2026-12-14: clone walls came up too often), so the wheel has 8 wedges.
const DM_WHEEL = ['megaBonanza', 'cloneStorm', 'jackpotPocket', 'gemRefill', 'secondLife', 'midasTrio', 'bigBoard', 'multSurge'].map(id => upgradeById[id]);
// Perk Wheel (user, 2026-12-10): after a cleared round you can spin this instead of picking a card.
// Good prizes, but one wedge is the Point Stealer: a random pocket turns red for the next round and
// takes its amount away from your score instead of paying it.
const STEALER = { id: 'stealer', r: 0, name: 'Point Stealer', desc: 'A pocket turns red for a round. Each chip there takes 20% to 60% of the goal.' };
// The Point Stealer was taken off all three levels (user, 2026-12-12: "I can incorporate something later");
// its code (slot.steal, stealAmt...) is left in, unused, for whatever comes next.
const PERK_WHEEL = [['bonanza', 'BONANZA|'], ['doubleSlot', 'DOUBLE|POCKET'], ['extraChips3', '+3|CHIPS'],
  ['goldenChip', 'GOLDEN|CHIP'], ['warpPocket', 'WARP|POCKET'], ['clonePegs3', '3 CLONE|PEGS'], ['multPocket', 'MULTIPLIER|POCKET']]
  .map(([id, w]) => ({ ...(id === 'stealer' ? STEALER : upgradeById[id]), wheel: w }));
const PERK_COLORS = ['#0f8f86', '#3d4fd6', '#d9a400', '#7a2bd6', '#ff8a3d', '#2f9f4f', '#b0206a'];
// Perk Wheel levels (user, 2026-12-10): pay gems on each spin (25 / 50 / 75) for a better wheel. Level 1 has the
// Point Stealer; the Stealer is on all three levels and takes x1, x2, x3 (user, 2026-12-10: it replaced +3 Chips
// on level 2 and +5 Chips on level 3); level 3 has the Jackpot Slots.
const JACKPOT_DROP = { id: 'jackpotDrop', r: 5, name: 'Jackpot Slots', desc: 'Once per run. Pull the slot machine for a head start on your next goal.' };
const perkWedges = list => list.map(([id, w]) => ({ ...(id === 'stealer' ? STEALER : id === 'jackpotDrop' ? JACKPOT_DROP : upgradeById[id]), wheel: w }));
const PERK_LEVELS = [PERK_WHEEL,
  perkWedges([['bonanza', 'BONANZA|'], ['clonePegs3', '3 CLONE|PEGS'], ['cloneStorm', 'CLONE|STORM'], ['doubleSlot', 'DOUBLE|POCKET'],
    ['goldenStack', 'GOLDEN|STACK'], ['warpPocket', 'WARP|POCKET'], ['multPocket', 'MULTIPLIER|POCKET']]),
  perkWedges([['megaBonanza', 'MEGA|BONANZA'], ['clonePegs3', '3 CLONE|PEGS'], ['jackpotDrop', 'JACKPOT|SLOTS'], ['cloneStorm', 'CLONE|STORM'],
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
// Perk Wheel levels open as the game goes on (user, 2026-12-14: 250 starting gems bought three level 3 spins in level 1)
const PERK_OPENS = [1, 3, 6];
const perkOpen = i => lvlOf(level) >= PERK_OPENS[i];
const PERK_LEVEL_INFO = ['Good prizes', 'Bigger prizes', 'Legendary · JACKPOT'];
const STEAL_RED = '#ff2d4a';
// What one chip in the red pocket takes: a share of this round's goal, 20% / 40% / 60% for a level 1 / 2 / 3 wheel
// (user, 2026-12-10: the old "what the pocket pays" rule could take $30,000 a chip on a $1,000 goal).
// The pocket's value, Bonanzas, golden chips and multipliers don't change it; the Stealer Shield halves it.
const STEAL_SHARE = [0.2, 0.4, 0.6];
const stealAmt = s => Math.round(goal * STEAL_SHARE[Math.min(3, s.steal) - 1] * (perk('shield') ? 0.5 : 1));

// ---------- State ----------
let state = 'title';   // title | upgrade | wheel | place | play | over | news

// Game update box (user, 2026-12-12): shown once, the first time a returning player opens this version.
// Brand-new players (no How to Play seen yet) skip it. For the next update: new NEWS_ID and new NEWS lines at the top,
// each tagged with that NEWS_ID.
// Only what's new to this player (user, 2026-12-15): the box shows just the lines from updates after the last one
// they saw (pegdrop.news), never the whole history. No 'earlier updates' part. Ids compare as text, so keep the
// 'YYYY-MM-DD' + letter form. If the player has no saved id (PegDrop.exe --show-updates), only the newest update shows.
// The box scrolls (user, 2026-12-12): mouse wheel, the scroll bar on the right (drag it or click the track), arrow keys.
// What goes in it (user, 2026-12-12): new features and bug fixes only, never looks-only (cosmetic) changes.
const NEWS_ID = '2026-12-15c';
const NEWS_ALL = [
  ['UPGRADES LIST FIXED', 'With lots of pieces on the board, On the Board no longer covers your Upgrades list.', '2026-12-15c'],
  ['BIG MULTIPLIERS IN WORDS', 'Huge multipliers now read like x17.18 billion and stay inside their box.', '2026-12-15c'],
  ['ONLY WHAT\'S NEW', 'This box now shows only what changed since you last played, not every update ever.', '2026-12-15b'],
  ['POCKET PICKING FIXED', 'With Pocket Boost or Double Pocket, you can click every pocket that can still take it again.', '2026-12-15'],
  ['EVEN GOALS', 'Goals grow evenly every round, with no jump between levels. From level 5 they grow faster.', '2026-12-14b'],
  ['POCKET CARDS', 'Pocket + cards no longer double every round. They still grow, but more slowly.', '2026-12-14b'],
  ['BONANZA', 'Bonanza now starts at $25K to $100K a pocket and grows more slowly. Mega Bonanza adds double.', '2026-12-14b'],
  ['DEATH MATCH GOALS', 'In the Death Match, beat your last round by a quarter to go on (it was by half).', '2026-12-14b'],
  ['ONCE PER POCKET', 'Pocket Boost and Double Pocket can each go on a pocket only once.', '2026-12-14b'],
  ['MULTIPLIER POCKET', 'Only the first 10 chips a round that land in it raise the multiplier.', '2026-12-14b'],
  ['DEATH MATCH WHEEL', 'Big Board and Multiplier Surge can be won once per run. Clone Storm has one wedge now, not two.', '2026-12-14b'],
  ['PERK WHEEL LEVELS', 'Level 2 of the Perk Wheel opens at level 3, and level 3 opens at level 6.', '2026-12-14b'],
  ['RARER POCKET CARDS', 'Pocket +$30,000 and Pocket Boost are now rare (2 stars).', '2026-12-14b'],
  ['BIGGER NUMBER NAMES', 'Money past decillion now shows in words too, all the way to vigintillion.', '2026-12-14b'],
  ['GEM SHOP RESETS', 'When a game ends and you can\'t pay for a continue, your Gem Shop perks reset. Your gems are kept.', '2026-12-13g'],
  ['FIRST GOAL: $25,000', 'Level 1 round 1 now has a $25,000 goal, up from $10,000.', '2026-12-13f'],
  ['MIDAS PEG: x10', 'A Midas peg now pays $1,000 a hit, and any chip that touches it goes x10 on everything.', '2026-12-13f'],
  ['BIGGER MONEY', 'Every amount is now x10: pockets, goals, bounces, rings and pocket cards. Same game, bigger wins!', '2026-12-13d'],
  ['RANDOM STARTING BONUS', 'Every run starts with one surprise, like clone walls or a Warp Pocket. A new card under Run Total shows it.', '2026-12-13c'],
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
const isNewToPlayer = id => newsSeen ? id > newsSeen : id === NEWS_ID;
const NEWS = NEWS_ALL.filter(n => isNewToPlayer(n[2]));
if (newsSeen !== NEWS_ID) {
  if (localStorage.getItem('pegdrop.tutSeen') && NEWS.length) state = 'news';
  else localStorage.setItem('pegdrop.news', NEWS_ID);
}
if (!layout) { layoutThen = state; layoutFirst = true; state = 'layout'; }   // first launch: pick a layout first
// Page 2 of the box (user, 2026-12-12): the newest cards, as they look on the All Cards screen. NEXT on page 1
// leads here, CLOSE here ends it. Each card is tagged with the update it came in; only the ones new to this
// player show, each with a NEW badge. No new cards: no page 2, and page 1 has CLOSE.
const NEWS_CARDS = [{ id: 'warpPockets3', upd: '2026-12-12c' }, { id: 'jackpotDrop', upd: '2026-12-12b' }, { id: 'bigBoard', upd: '2026-12-12' },
  { id: 'secondLife', upd: '2026-12-12' }, { id: 'gemRefill', upd: '2026-12-12' }].filter(c => isNewToPlayer(c.upd)).map(c => ({ id: c.id, isNew: true }));
let newsPage = 0;
function newsAdvance() { if (newsPage === 0 && NEWS_CARDS.length) newsPage = 1; else closeNews(); }
function closeNews() { localStorage.setItem('pegdrop.news', NEWS_ID); state = 'title'; newsPage = 0; }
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
let goldCount = GOLD_START, rerolls = 0, hoverReroll = false, maxMult = 8, goalHit = false, bestDrop = 0, runBestDrop = 0;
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
function addGems(n) { gems += n; localStorage.setItem('pegdrop.gems', String(gems)); gemFlash = 1; }
const loadJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };

// Gem shop (user, 2026-12-10): perks bought with gems, kept between games until a game ends with no continue
// possible (user, 2026-12-13: then every perk is taken away, gems kept; see endLevel). Bought at a game over, they
// also count for that run if you continue (user, 2026-12-11: Extra Chip seemed to do nothing after a continue).
const SHOP = [
  { id: 'chip', name: 'Extra Chip', desc: 'One more chip in your stack, every round.', costs: [30, 60, 120] },
  { id: 'reroll', name: 'Extra Reroll', desc: 'One more free NEW CARDS on every upgrade pick.', costs: [20, 50] },
  { id: 'golden', name: 'Golden Start', desc: 'A golden chip in your stack from round 1.', costs: [40] },
  { id: 'gold', name: 'Gold Start', desc: 'One more gold peg on the board on every drop.', costs: [25, 60] },
  { id: 'lucky', name: 'Lucky Cards', desc: 'Very rare and better cards turn up more often.', costs: [40, 100] },
];
let owned = loadJSON('pegdrop.shop', {});
// The Stealer Shield went with the Point Stealer (2026-12-12): its 30 gems are given back, once
if (owned.shield) { delete owned.shield; localStorage.setItem('pegdrop.shop', JSON.stringify(owned)); addGems(30); }
const perk = id => owned[id] || 0;
let shopFlashI = -1, shopFlashT = -9, shopWiped = false;   // shopWiped: this game over took the perks away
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
  if (state !== 'name') return;
  if (!playerName && pad) { playerName = 'Player'; localStorage.setItem('pegdrop.name', playerName); }   // a controller has no keyboard
  if (!playerName) return;
  nameBox.blur();
  if (localStorage.getItem('pegdrop.tutSeen')) newRun(); else openTut('play');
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
  ctx.fillStyle = 'rgba(3,10,18,0.9)'; ctx.fillRect(0, 0, W, H);
  text("WHO'S PLAYING?", CX, 300, 90, C.gold, 'center', '900', 30);
  text('Type your name. It goes on the leaderboard when the game ends.', CX, 400, 30, 'rgba(255,255,255,0.75)', 'center', '600');
  button('nameBack', 'BACK', CX - 320, 600, 300, 72, C.teal, true, 30);
  button('nameGo', 'START  →', CX + 20, 600, 300, 72, C.gold, !!playerName || pad, 32);
  if (keyHints()) text(playerName ? 'press Enter to start' : 'type a name to start', CX, 720, 24, 'rgba(255,255,255,0.5)', 'center', '600');
}

// How to play (user, 2026-12-10): shown before the very first game, and from the title screen
let tutPage = 0, tutThen = 'title', screenFrom = 'title';
let best = +(localStorage.getItem('pegdrop.best2') || 0);
let bestLevel = +(localStorage.getItem('pegdrop.bestLevel') || 0);
let muted = localStorage.getItem('pegdrop.muted') === '1';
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
// Death Match continues (user, 2026-12-12): 50 gems each, or free with a Second Chance from the wheel
const DM_CONTINUE = 50;
const continueCost = () => inDeathMatch(level) ? (secondLives > 0 ? 0 : DM_CONTINUE) : 5 * Math.pow(2, continues);
function makeSlots() { return BASE_VALUES.map(v => ({ base: v, v, boost: 0, bonus: 0, dbl: 0, warp: 0, warpUsed: 0, multP: 0, multUsed: 0, flash: 0, lit: false, litFlash: 0 })); }
// Pocket lights: a chip landing in a pocket lights it; once all 9 are lit, every pocket pays double for the
// rest of the round and the lights go out to be lit again (x2, x4, x8...). Back to x1 at the next round.
let litMult = 1;
const pays = s => s.v * (state === 'play' ? litMult : 1);   // between rounds pockets show their own value
function lightPocket(s) {
  if (s.lit) return;
  s.lit = true; s.litFlash = 1;
  if (!slots.every(o => o.lit)) return;
  litMult *= 2;
  for (const o of slots) { o.lit = false; o.flash = 1; }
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
  for (const p of pegs) { p.base = 'normal'; p.type = 'normal'; p.used = false; p.removed = false; }
  for (const h of holes) h.stick = null;
  sticks = [];
  slots = makeSlots();
  level = 1; total = 0; chipsPerLevel = START_CHIPS + perk('chip'); goldCount = GOLD_START + perk('gold'); maxMult = 8;
  runId = Date.now(); runName = playerName; runEntry = null; usedFree = freePlay; overRank = -1;
  taken = {}; jpUsed = false; specials = perk('golden') ? ['golden'] : []; lastPick = null; multBonus = 1; wheel = null; runBestDrop = 0; newBest = false; lastScore = 0; lastGoal = 0; continues = 0; gemsEarned = 0; secondLives = 0;
  // Starting layout (user, 2026-12-13; was always a guide funnel and a clone funnel): one pink clone peg plus ONE
  // random starting bonus from STARTERS. A funnel is a mirrored V of two walls slanting inward with a one-peg gap
  // at the bottom: guide walls up high, pink clone walls lower down. Where things go is random.
  const funnels = (r0, r1) => {
    const out = [];
    for (const lh of holes) {
      if (lh.vert || lh.a.row < r0 || lh.a.row > r1 || lh.b.x < lh.a.x) continue;   // left side slants down-right
      const rh = holes.find(o => !o.vert && o.a.row === lh.a.row && o.b.x < o.a.x && Math.abs(o.b.x - lh.b.x - SLOT_W) < 1);
      if (rh) out.push([lh, rh]);
    }
    return shuffle(out);
  };
  let pinkPegs = 1;
  starter = STARTERS[(Math.random() * STARTERS.length) | 0];
  const special = { midasPeg: ['midas', 1], bouncyPegs: ['bouncy', 2], magnet: ['magnet', 1], goldPeg: ['gold', 1] }[starter.id];
  if (starter.id === 'guideFunnel') { const f = funnels(1, 4)[0]; if (f) for (const h of f) sticks.push(makeStick(h, 'guide')); }
  else if (starter.id === 'cloneFunnel') {
    const f = funnels(4, 8).find(f => f.every(h => !h.stick && linkOk(h)));
    if (f) for (const h of f) sticks.push(makeStick(h, 'clone')); else pinkPegs += 2;
  } else if (starter.id === 'clonePegs') pinkPegs += 2;
  else if (starter.id === 'warpPocket' || starter.id === 'multPocket') {
    const sl = slots[1 + ((Math.random() * (NSLOT - 2)) | 0)];   // not an end pocket
    slotEffect(starter.id, sl); taken[starter.id] = 1;
  }
  const onWall = p => sticks.some(st => st.hole.a === p || st.hole.b === p);
  const pp = shuffle(playPegs.filter(p => p.row >= 3 && p.row <= 9 && !onWall(p)));
  for (let i = 0; i < pinkPegs; i++) pp[i].base = pp[i].type = 'pink';
  if (special) for (let i = 0; i < special[1]; i++) pp[pinkPegs + i].base = pp[pinkPegs + i].type = special[0];
  rearm();
  startLevel();   // round 1 starts straight away; upgrades come after each cleared round
  banner.sub = `Starting bonus: ${starter.name}  ·  goal ${money(goal)}`;
}
// One of these is on the board at the start of every run, picked at random (user, 2026-12-13)
// (title and desc show on the STARTING BONUS card; icon borrows an upgrade card's picture, funnels draw their own)
const STARTERS = [
  { id: 'guideFunnel', name: '2 guide walls', title: 'GUIDE WALLS', desc: 'Two walls funnel chips inward' },
  { id: 'cloneFunnel', name: '2 clone walls', title: 'CLONE WALLS', desc: 'Two pink walls clone your chips' },
  { id: 'warpPocket', name: 'a Warp Pocket', title: 'WARP POCKET', desc: '5 chips a round warp, +1 multiplier', icon: 'warpPocket' },
  { id: 'multPocket', name: 'a Multiplier Pocket', title: 'MULTIPLIER POCKET', desc: '10 chips a round add +2 multiplier', icon: 'multPocket' },
  { id: 'clonePegs', name: '2 more clone pegs', title: '3 CLONE PEGS', desc: 'Three pink pegs clone your chips', icon: 'clonePegs3' },
  { id: 'midasPeg', name: 'a Midas peg', title: 'MIDAS PEG', desc: '$1,000 a hit, and chips go x10', icon: 'midasPeg' },
  { id: 'bouncyPegs', name: '2 bouncy pegs', title: 'BOUNCY PEGS', desc: 'Fling chips, 5x bounce points', icon: 'bouncyPegs' },
  { id: 'magnet', name: 'a magnet peg', title: 'MAGNET PEG', desc: 'Pulls falling chips toward it', icon: 'magnet' },
  { id: 'goldPeg', name: 'a golden peg', title: 'GOLDEN PEG', desc: 'Doubles a chip on every drop', icon: 'goldPeg' },
];
let starter = STARTERS[0];

// rearm() first, so permanent special pegs used up in the last round show what they really are
// The cards can't be clicked for a moment after they appear, so a click meant for dropping chips
// doesn't pick one by accident (user asked 2026-12-08). Keys 1-3 work straight away.
const CARD_LOCK = 0.9;
let upgradeAt = -9, lastPick = null;
function openUpgrades() { rearm(); state = 'upgrade'; offers = pickOffers(); rerolls = 1 + perk('reroll'); upgradeAt = time; }
function openPerkWheel() {
  state = 'wheel'; sfx.card();
  wheel = { rot: Math.random() * Math.PI * 2, spinning: false, result: -1, lastSeg: 0, perk: true, lvl: 0, list: PERK_LEVELS[0] };
}
function startGame() { state = 'name'; }   // name first, then the game (or the tutorial the very first time)
function openTut(then) { tutThen = then; tutPage = 0; state = 'tut'; localStorage.setItem('pegdrop.tutSeen', '1'); }
function tutNext() { if (tutPage < TUT.length - 1) tutPage++; else tutDone(); }
function tutDone() { if (tutThen === 'play') newRun(); else state = tutThen === 'menu' ? 'menu' : 'title'; }
function openScreen(s) { screenFrom = state; state = s; }
// The leaderboard opens from anywhere with L or its button (user, 2026-12-12) and goes back to exactly where you
// were; the game waits underneath (chips, wheels and the jackpot board only move in their own state).
let boardFrom = 'title';
function openBoard() { if (state === 'board' || state === 'name') return; boardFrom = state; state = 'board'; }
function closeBoard() { state = boardFrom; }
function closeScreen() { state = state === 'shop' ? shopFrom : screenFrom === 'over' ? 'over' : 'title'; }
// The Gem Shop opens from the gem counter at the top right too (user, 2026-12-12), mid-game included: it keeps
// its own way back (shopFrom), and the game waits underneath while it is open.
const RUN_STATES = ['play', 'place', 'upgrade', 'wheel', 'over'];
let shopFrom = 'title';
function canOpenShop() {
  if (['shop', 'name', 'tut', 'news', 'jackpot', 'cards'].includes(state)) return false;
  if (state === 'wheel' && wheel && (wheel.spinning || wheel.result >= 0)) return false;   // not while a wheel turns or shows its prize
  return true;
}
function openShop() {
  if (!canOpenShop()) return;
  if (state === 'board') state = boardFrom;   // the shop takes the leaderboard's place
  shopFrom = state; state = 'shop';
}

function startLevel() {
  goal = goalNow(level);
  roundScore = 0; goalHit = false; chipsDropped = 0; roundMult = lvlOf(level) * multBonus;   // the base multiplier is the level number (x5 for each Multiplier Surge)
  stack = Array(chipsPerLevel).fill('normal').concat(specials);
  chipsLeft = stack.length;
  for (const s of slots) { s.warpUsed = 0; s.multUsed = 0; s.lit = false; s.litFlash = 0; }
  litMult = 1; resetTeeth();
  chips = []; popups = [];
  for (const p of pegs) if (p.base === 'normal') p.type = 'normal';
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
  sfx.level();
}

// On every drop: special pegs come back and gold and ring pegs are topped up
function rearm() {
  for (const p of pegs) { p.used = false; if (p.base !== 'normal') p.type = p.base; }
  for (const s of sticks) s.used = false;
  topUp('gold', goldCount);
  topUp('ring', RING_COUNT);
}
function topUp(type, want) {
  let have = playPegs.filter(p => p.type === type).length;
  const pool = playPegs.filter(p => p.type === 'normal' && p.row >= 1);
  shuffle(pool);
  for (const p of pool) { if (have >= want) break; p.type = type; p.flash = 1; have++; }
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

const liveChips = () => chips.filter(c => !c.landed);
// Chips can be dropped one after another, without waiting for the last one to land.
// Reaching the goal doesn't stop the round: the rest of the stack can still be dropped.
function dropReady() { return state === 'play' && (chipsLeft > 0 || freePlay); }
function canDrop() { return dropReady() && time - lastDrop >= DROP_GAP && liveChips().length < MAX_LIVE; }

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
  const rm = rowMult[p.row] || 1;
  if (p.type !== 'bouncy' && vn > 60) bouncePay(b, p.x, p.y, rm * (p.type === 'midas' ? MIDAS_PTS / BOUNCE_PTS : 1), rm > 1 ? C.gold : undefined);
  if (vn > 90) ripples.push({ x: p.x, y: p.y, t: 0, color: p.type === 'pink' ? C.pink : p.type === 'gold' ? C.gold : p.type === 'bouncy' ? C.violet : '#bff6ff' });
  switch (p.type) {
    case 'gold':
      p.type = 'normal';
      b.mult = maxMult >= 16 ? 16 : Math.min(b.mult * 2, maxMult);   // Mega Multiplier: one hit is x16 (user, 2026-12-10)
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
    case 'bouncy':
      bouncyPay(b, p.x, p.y); sfx.boing();
      break;
    case 'midas':
      if (!b.midas) {
        b.midas = b.golden = true; b.color = C.midas;
        burst(p.x, p.y, C.midas, 30, 420);
        popups.push({ x: p.x, y: p.y - 26, text: 'MIDAS! x10', color: C.midas, size: 34, t: 0 });
        sfx.gold(4);
      } else if (vn > 70) tick(p.row, vn);
      break;
    default:
      if (vn > 70) tick(p.row, vn);
  }
}
function tick(row, vn) { if (time - lastTick > 0.03) { lastTick = time; sfx.peg(row, vn); } }

// Each pink peg clones a given chip once (its clones can't use it again either).
// A pink wall clones every time a chip lands on it (user, 2026-12-13: some landings made no clone): a chip that
// comes back to the wall after leaving it is cloned again, and so are the wall's own clones if they come back.
// (Still waits while the chip rolls along it, so one landing is one clone.)
const WALL_AGAIN = 0.3;   // seconds off the wall before it clones that chip again
function cloneFrom(b, src) {
  const wall = src.x1 !== undefined;
  if (wall) {
    const last = b.wallSeen.get(src); b.wallSeen.set(src, time);
    if (last !== undefined && time - last < WALL_AGAIN) return false;
  } else if (b.clonedBy.has(src)) return false;
  if (liveChips().length >= MAX_LIVE) return false;
  if (!wall) b.clonedBy.add(src);
  src.flash = 1;
  const c = makeChip(b.x, b.y, b.kind);
  Object.assign(c, { color: b.color, golden: b.golden, midas: b.midas, charging: b.charging, charge: b.charge, mult: b.mult, age: b.age, clonedBy: new Set(b.clonedBy), wallSeen: new Map(b.wallSeen) });
  if (wall) c.wallSeen.set(src, time);   // the clone starts off the wall, so it isn't cloned again straight away
  if (src.x1 !== undefined) {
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
    if (p.type !== 'magnet') continue;
    const dx = p.x - b.x, dy = p.y - b.y;
    if (dy > 60 && dy < 230 && Math.abs(dx) < 160) b.vx += Math.sign(dx) * 1300 * dt * (1 - Math.abs(dx) / 160);
  }
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > MAXV) { b.vx *= MAXV / sp; b.vy *= MAXV / sp; }
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.spin *= 0.995;
  const lively = b.age < BOUNCY_SECONDS;

  for (const t of teeth) toothCollide(b, t);
  for (const p of pegs) {
    if (p.removed || p.wall) continue;
    const bouncy = p.type === 'bouncy' && lively;
    const vn = collide(b, p.x, p.y, p.r, bouncy ? 1.05 : REST, bouncy ? 650 : 0);
    if (vn > 0 && !b.landed) onPegHit(p, b, vn);
  }
  if (!(b.ghost > 0)) for (const s of sticks) {
    const reach = s.half + BR + SR;
    if (Math.abs(b.x - s.x) > reach || Math.abs(b.y - s.y) > reach) continue;
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
    let t = ((b.x - s.x1) * dx + (b.y - s.y1) * dy) / (dx * dx + dy * dy);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const bouncy = s.kind === 'bouncy' && lively;
    const rest = bouncy ? 1.05 : s.kind === 'guide' ? 0.15 : REST;
    const vn = collide(b, s.x1 + dx * t, s.y1 + dy * t, SR, rest, bouncy ? 650 : 0);
    if (vn > 0 && !b.landed) {
      s.flash = 1;
      bounced(b, vn);
      if (s.kind === 'clone') { if (!cloneFrom(b, s) && vn > 70) tick(4, vn); }
      else if (bouncy) { bouncyPay(b, s.x, s.y); sfx.boing(); }
      else if (vn > 70) tick(4, vn);
      if (vn > 90) ripples.push({ x: s.x, y: s.y, t: 0, color: stickColor(s.kind) });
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
  const s = slots[b.lane], cx = L + (b.lane + 0.5) * SLOT_W;
  // Warp pocket: send the chip back to the top and raise the score multiplier
  if (s.warp && s.warpUsed < WARPS_PER_LEVEL * s.warp) {
    s.warpUsed++; roundMult += s.warp; s.flash = 1; lightPocket(s);
    burst(b.x, b.y, C.violet, 30, 420);
    b.x = L + BR + Math.random() * (R - L - 2 * BR); b.y = DROP_Y; b.vx = (Math.random() - 0.5) * 60; b.vy = 0;
    b.lane = -1; b.trail = []; b.still = 0; b.chkY = b.y;
    burst(b.x, b.y, C.violet, 20, 300);
    popups.push({ x: cx, y: DIV_TOP - 30, text: `WARP${s.warp > 1 ? ' +' + s.warp : '!'}  ROUND ${times(roundMult)}`, color: C.violet, size: 38, t: 0 });
    sfx.warp();
    return;
  }
  b.landed = true;
  s.flash = 1;
  const factor = chipFactor(b);
  if (s.steal) {   // Point Stealer: takes a share of the round's goal (see stealAmt); never below $0
    const take = Math.min(roundScore, stealAmt(s));
    roundScore -= take; total = Math.max(0, total - take);
    burst(cx, FLOOR - 40, STEAL_RED, 30, 420);
    sfx.bust(); lightPocket(s);
    return;
  }
  const pts = Math.round(pays(s) * factor * roundMult);
  if (pts === 0) {
    sfx.bust();
  } else {
    addScore(pts);
    bestDrop = Math.max(bestDrop, pts); runBestDrop = Math.max(runBestDrop, pts);
    const col = slotColor(s.base);
    // (no +$ / STOLEN / BUST / CLONE pop-ups, 2026-12-13: unreadable with many chips falling, user had them removed)
    burst(cx, FLOOR - 40, col, pts >= 100000 ? 70 : 24, pts >= 100000 ? 700 : 380);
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
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ac.destination);
  }
  if (ac.state === 'suspended') ac.resume();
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

// ---------- Upgrade flow ----------
function offerable(u) {
  if (u.id === 'slotBoost') return slots.some(s => !s.boost);   // once per pocket (user, 2026-12-14)
  if (u.id === 'doubleSlot') return slots.some(s => !s.dbl);
  return !(u.id === 'bigMult' && maxMult >= 16);
}
const cardWeight = u => RARITY[u.r].weight * (u.r >= 3 ? [1, 1.6, 2.2][perk('lucky')] : 1);   // Lucky Cards (gem shop)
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
  if (rerolls <= 0) return;
  rerolls--;
  const old = offers.map(u => u.id);
  offers = weightedPick(UPGRADES.filter(u => offerable(u) && !old.includes(u.id)), 3);
  sfx.card();
}
function chooseOffer(i) { takeUpgrade(offers[i]); }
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
const wallKind = id => id === 'cloneWall' || id === 'cloneStorm' ? 'clone' : id === 'bouncyWalls' ? 'bouncy' : 'guide';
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
const BONANZA_SHARE = [0.02, 0.08];
// Never less than $25,000 to $100,000 (user, 2026-12-14: 2% to 8% of a $25,000 goal was next to nothing)
const BONANZA_MIN = [25000, 100000];
function bonanzaRange(r) {
  const g = upgradeBase(r);
  return [Math.max(g * BONANZA_SHARE[0], BONANZA_MIN[0]), Math.max(g * BONANZA_SHARE[1], BONANZA_MIN[1])];
}
// Pocket + cards (user, 2026-12-14; they doubled every round): the printed amount, or their share of the goal table
// for the round you're about to play once that's bigger. All Cards shows the printed amount.
const pocketAmt = u => state === 'cards' ? u.bonus : Math.max(u.bonus, tidy3(upgradeBase(level) * u.share));
const cardName = u => u.bonus ? `Pocket +${money(pocketAmt(u))}` : u.name;
// a short amount for small labels: $3K, $1.5M, $2.6B, $1.6T...
function shortMoney(n) {
  const units = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'Ud', 'Dd', 'Td', 'Qad', 'Qid', 'Sxd', 'Spd', 'Ocd', 'Nod', 'Vg'];
  let k = 0; while (n >= 1000 && k < units.length - 1) { n /= 1000; k++; }
  return '$' + (+n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2)) + units[k];
}
// The card text: during a game it names this round's amounts; on the All Cards screen it explains the climb
function cardDesc(u) {
  if (u.bonus && state !== 'cards') return `Pick any pocket, even a $0 one. It pays ${money(pocketAmt(u))} more.`;
  if (u.id === 'bonanza' && !u.amt && state !== 'cards') {
    const [lo, hi] = bonanzaRange(level);
    return `Every pocket pays ${money(lo)} to ${money(hi)} more.`;
  }
  return u.desc;
}
function bonanzaAmt(r) {   // rounded to a tidy figure: the nearest 1% of the top of the range
  const [lo, hi] = bonanzaRange(r), step = hi / 100;
  return Math.round((lo + (hi - lo) * ((Math.random() * 9) | 0) / 8) / step) * step;
}
function applyUpgrade(u, target) {
  lastPick = cardName(u);
  if (u.id !== 'stealer' && (!placing || placing.left === (placing.count || 1))) taken[u.id] = (taken[u.id] || 0) + 1;
  let stolen = null;
  if (target) switch (u.place) {
    case 'hole':
      if (u.id === 'guideWall' && target.stick) { sticks = sticks.filter(s => s !== target.stick); target.stick = null; }   // Wall on a wall: remove it
      else putWall(target, wallKind(u.id));
      break;
    case 'peg': {
      const type = PEG_TYPE_FOR[u.id];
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
    case 'chargingChip': specials.push('charging'); break;
    case 'goldRush': goldCount += 3; break;   // 3, to match its picture (user, 2026-12-12)
    case 'bigMult': maxMult = 16; break;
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
      bonanzaWon = u.amt; bonanzaName = 'MEGA BONANZA!';
      break;
    }
    case 'bonanza': {   // on every pocket, sized to the round (see bonanzaRange); a wheel Bonanza was already drawn
      const amt = u.amt || bonanzaAmt(level);
      for (const sl of slots) { sl.bonus += amt; sl.v = slotValue(sl); sl.flash = 1; }
      bonanzaWon = amt; bonanzaName = 'BONANZA!';
      break;
    }
  }
  if (target) { burst(target.x ?? (L + (slots.indexOf(target) + 0.5) * SLOT_W), target.y ?? FLOOR, C.gold, 30, 400); sfx.place(); }
  if (placing && --placing.left > 0 && placeTargets().length) return;   // more to place
  placing = null;
  headNote = '';
  startLevel();
  if (bonanzaWon) {
    banner = { text: bonanzaName, sub: `+${money(bonanzaWon)} on every pocket${headNote}`, t: 0, color: C.gold };
    confetti(); sfx.big(); bonanzaWon = 0;
  }
  if (stolen) {
    banner = { text: 'POINT STEALER!', sub: `Each chip in the red pocket takes ${money(stealAmt(stolen))} this round (${STEAL_SHARE[Math.min(3, stolen.steal) - 1] * 100}% of the goal${perk('shield') ? ', halved by your shield' : ''})`, t: 0, color: STEAL_RED };
    sfx.bust();
  } else if (banner) { banner.pick = cardName(u); banner.won = !!u.fromWheel; banner.t = 0; }
}
function removable(p) { return p.base === 'normal' && !p.removed && !sticks.some(s => s.hole.a === p || s.hole.b === p); }
function placeTargets() {
  if (!placing) return [];
  if (placing.id === 'guideWall') return holes.filter(h => h.stick || linkOk(h));   // a gap to fill or a wall to remove
  if (placing.place === 'hole') return holes.filter(linkOk);
  if (placing.place === 'peg') {
    if (placing.id === 'removePeg' || placing.id === 'removePegs') return playPegs.filter(removable);
    // any peg, including one already upgraded (it gets swapped), except one of the same kind
    return playPegs.filter(p => !p.removed && p.base !== PEG_TYPE_FOR[placing.id]);
  }
  return slots.filter(s => !(placing.id === 'slotBoost' && s.boost) && !(placing.id === 'doubleSlot' && s.dbl))   // once per pocket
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
cv.addEventListener('pointerup', () => { newsDrag = null; });
cv.addEventListener('pointermove', e => {
  padSleep();
  const p = toLogical(e); mx = p.x; my = p.y; aimX = clampAim(p.x);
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
cv.addEventListener('pointerdown', e => {
  padSleep();
  phoneFullscreen();
  if (portrait()) return;
  audioOn();
  const p = toLogical(e); mx = p.x; my = p.y;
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
  if (state === 'title' || state === 'shop' || state === 'cards' || state === 'name' || state === 'news') return;   // only the buttons do something there
  if (state === 'board') { closeBoard(); return; }
  if (state === 'tut') { tutNext(); return; }
  // with a continue on offer, a stray click doesn't throw the run away: Space starts a new one
  // (on a phone there is no Space key: a tap away from the continue button starts a new run after 2 s)
  if (state === 'over' && canContinue() && !overContinueHover() && !(LITE && time - overAt > 2)) return;
  // a click outside the board's frame never drops a chip (user, 2026-12-12), on the main board or the Jackpot board
  if (state === 'play' && !(p.x >= CAB.l && p.x <= CAB.r && p.y >= CAB.t && p.y <= CAB.b)) return;
  if (state === 'jackpot' && jp && jp.phase === 'aim' && !(p.x >= SLOT_BOX.l && p.x <= SLOT_BOX.r && p.y >= SLOT_BOX.t && p.y <= SLOT_BOX.b)) return;
  primaryAction();
});
function clampAim(x) { return Math.max(L + BR, Math.min(R - BR, x)); }
function pressBtn(id) {
  sfx.card();
  if (id === 'play') startGame();
  else if (id === 'tut') openTut('title');
  else if (id === 'shop' || id === 'gems') openShop();
  else if (id === 'board') openBoard();
  else if (id === 'back') closeScreen();
  else if (id === 'boardClose') closeBoard();
  else if (id === 'newsClose') closeNews();
  else if (id === 'newsNext') newsPage = 1;
  else if (id === 'newsBack') newsPage = 0;   // the leaderboard's X and CLOSE go back to where you were, mid-game included
  else if (id === 'spin') { if (time - upgradeAt >= CARD_LOCK && gems >= PERK_COST[0]) openPerkWheel(); }
  else if (id.startsWith('plvl')) { if (wheel && wheel.perk && !wheel.spinning && wheel.result < 0) { const i = +id.slice(4); if (gems >= PERK_COST[i] && perkOpen(i)) { wheel.lvl = i; wheel.list = perkList(i); } } }
  else if (id === 'wheelBack') { state = 'upgrade'; wheel = null; }
  else if (id === 'tutBack') tutPage = Math.max(0, tutPage - 1);
  else if (id === 'tutNext') tutNext();
  else if (id === 'tutSkip') tutDone();
  else if (id === 'nameGo') confirmName();
  else if (id === 'nameBack') state = 'title';
  else if (id === 'cards') { catPage = 0; openScreen('cards'); }
  else if (id === 'catPrev') catPage = Math.max(0, catPage - 1);
  else if (id === 'catNext') catPage = Math.min(catPages() - 1, catPage + 1);
  else if (id.startsWith('buy')) buyPerk(+id.slice(3));
  else if (id.startsWith('lay_')) { setLayout(id.slice(4)); state = layoutThen; layoutFirst = false; }
  else if (id === 'layBack') state = layoutThen;
  else if (id === 'menu') openMenu();
  else if (id === 'menuResume') closeMenu();
  else if (id === 'menuSound') toggleSound();
  else if (id === 'menuLayout') { layoutThen = 'menu'; state = 'layout'; }
  else if (id === 'menuTut') openTut('menu');
  else if (id === 'menuBoard') openBoard();
}
function primaryAction() {
  if (state === 'news') newsAdvance();
  else if (state === 'title') startGame();
  else if (state === 'tut') tutNext();
  else if (state === 'name') confirmName();
  else if (state === 'shop' || state === 'cards') closeScreen();
  else if (state === 'board') closeBoard();
  else if (state === 'wheel') wheelAction();
  else if (state === 'jackpot') jackpotAction();
  else if (state === 'over') { if (overContinueHover()) continueRun(); else if (time - overAt > 1.0) newRun(); }
  else if (state === 'upgrade') { if (time - upgradeAt < CARD_LOCK) return; if (hoverCard >= 0) chooseOffer(hoverCard); else if (hoverReroll) reroll(); }
  else if (state === 'place') { const t = findTarget(); if (t) applyUpgrade(placing, t); }
  else drop();
}
function host(msg) {
  if (window.chrome && chrome.webview) chrome.webview.postMessage(msg);
  else if (msg === 'fullscreen') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
}
let spaceInPlay = false;
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    // Holding Space keeps dropping, but only if the press started during play: the press that
    // starts a new run or round must not go on to drop a chip once the key repeats
    if (!e.repeat) spaceInPlay = state === 'play';
    if ((!e.repeat || (spaceInPlay && state === 'play')) && state !== 'upgrade' && state !== 'place') { audioOn(); primaryAction(); }
  } else if (state === 'upgrade' && /^Digit[123]$/.test(e.code)) { audioOn(); chooseOffer(+e.code.slice(5) - 1); }
  else if (state === 'upgrade' && e.code === 'KeyR') { audioOn(); reroll(); }
  else if (state === 'over' && e.code === 'KeyC') { audioOn(); continueRun(); }
  else if ((state === 'title' || state === 'over') && e.code === 'KeyG') { audioOn(); openShop(); }
  else if (e.code === 'KeyL') { audioOn(); state === 'board' ? closeBoard() : openBoard(); }
  else if (state === 'title' && e.code === 'KeyH') { audioOn(); openTut('title'); }
  else if (state === 'shop' && /^Digit[1-5]$/.test(e.code)) { audioOn(); buyPerk(+e.code.slice(5) - 1); }
  else if ((state === 'shop' || state === 'cards') && (e.code === 'KeyB' || e.code === 'Backspace')) closeScreen();
  else if (state === 'board' && (e.code === 'KeyB' || e.code === 'Backspace')) closeBoard();
  else if (state === 'title' && e.code === 'KeyC') { audioOn(); pressBtn('cards'); }
  else if (state === 'cards' && e.code === 'ArrowLeft') catPage = Math.max(0, catPage - 1);
  else if (state === 'cards' && e.code === 'ArrowRight') catPage = Math.min(catPages() - 1, catPage + 1);
  else if (state === 'tut' && e.code === 'ArrowLeft') tutPage = Math.max(0, tutPage - 1);
  else if (state === 'tut' && e.code === 'ArrowRight') tutNext();
  else if (state === 'upgrade' && e.code === 'KeyW') { audioOn(); pressBtn('spin'); }
  else if (state === 'wheel' && wheel && wheel.perk && !wheel.spinning && wheel.result < 0 && e.code === 'KeyB') pressBtn('wheelBack');
  else if (state === 'wheel' && wheel && wheel.perk && /^Digit[123]$/.test(e.code)) pressBtn('plvl' + (+e.code.slice(5) - 1));
  else if (e.code === 'F11') { e.preventDefault(); host('fullscreen'); }
  else if (state === 'news' && (e.code === 'Escape' || e.code === 'KeyB')) closeNews();
  else if (state === 'news' && newsPage && e.code === 'ArrowLeft') newsPage = 0;
  else if (state === 'news' && !newsPage && e.code === 'ArrowRight') newsAdvance();
  else if (state === 'news' && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) newsScrollBy(e.code === 'ArrowDown' ? 60 : -60);
  else if (state === 'news' && (e.code === 'PageDown' || e.code === 'PageUp')) newsScrollBy(e.code === 'PageDown' ? 400 : -400);
  else if (e.code === 'Escape') host('exitfull');
  else if (e.code === 'KeyS') toggleSound();   // S for sound (user, 2026-12-13; was M)
  else if (e.code === 'KeyF') { freePlay = !freePlay; if (freePlay) usedFree = true; }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('contextmenu', e => e.preventDefault());

// ---------- Update ----------
let acc = 0, prev = performance.now();
const STEP = 1 / 240;
function update(dt) {
  if (state === 'menu' || state === 'layout' || (state === 'tut' && tutThen === 'menu')) return;   // the menu pauses the game too
  if (state === 'board') return;   // the leaderboard pauses everything, the game clock included, so nothing moves on underneath
  if (state === 'shop' && RUN_STATES.includes(shopFrom)) {   // the shop pauses the game too; only its own glow keeps moving
    time += dt; gemFlash = Math.max(0, gemFlash - dt * 1.5); return;
  }
  time += dt;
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

  // The round ends when the whole stack has been dropped and the board is clear
  if (state === 'play' && chipsDropped > 0 && liveChips().length === 0 && chipsLeft === 0 && !freePlay) endLevel();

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
    if (seg !== wheel.lastSeg) { wheel.lastSeg = seg; sfx.card(); }
    if (k >= 1) { wheel.spinning = false; wheel.doneAt = time; spinResult(); }
  }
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
    for (const sl of slots) sl.steal = false;
    gemsEarned = inDeathMatch(level) ? 0 : lvlOf(level); if (gemsEarned) addGems(gemsEarned);   // gems: the level number for every cleared round, kept between runs; none in the Death Match (user, 2026-12-12)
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
  else if (cost) addGems(-cost);
  continues++;
  stack = fullStack(); chipsLeft = stack.length;
  chips = []; state = 'play'; lastDrop = time;
  banner = { text: `+${stack.length} CHIPS`, sub: `${money(goal - roundScore)} to go`, t: 0, color: C.teal };
  sfx.level();
}

// ---------- Jackpot Slots (user, 2026-12-12) ----------
// Was the Jackpot Drop board, a big Plinko board of its own. The user swapped it for a slot machine (the board's odds
// moved with every physics change; a slot's are set exactly). Once per run (jpUsed), never in the Death Match (no Perk
// Wheel there). Every result is a head start on the NEXT round's goal, banked into the round score when it starts,
// and most add an upgrade. The result is drawn first, then the reels are made to stop on it.
const SLOT_SYMS = { jackpot: 'JACKPOT', megaBonanza: 'MEGA BONANZA', cloneStorm: 'CLONE STORM', midasTrio: 'MIDAS TRIO', goldenStack: 'GOLDEN STACK' };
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
  if (!p.up) { startLevel(); return; }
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
  ctx.fillStyle = 'rgba(3,10,18,0.96)'; ctx.fillRect(0, 0, W, H);
  // the lit sign on top, ringed with chasing bulbs (they race while the reels spin and after a win)
  const sl = CX - 400, st = 8, sw = 800, sh2 = 104, fast = jp.phase !== 'aim' && !(jp.phase === 'done' && jp.prize.kind === 'miss');
  rrect(sl, st, sw, sh2, 26); const sg = ctx.createLinearGradient(0, st, 0, st + sh2); sg.addColorStop(0, '#b3121f'); sg.addColorStop(1, '#5a0710'); ctx.fillStyle = sg; ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = '#e8eef6'; ctx.stroke();
  const bulbs = [], nb = 24;
  for (let i = 0; i <= nb; i++) bulbs.push([sl + 18 + i * (sw - 36) / nb, st + 14], [sl + sw - 18 - i * (sw - 36) / nb, st + sh2 - 14]);
  bulbs.forEach(([bx, by], i) => { const on = (Math.floor(time * (fast ? 14 : 5)) + i) % 3 === 0;
    ctx.beginPath(); ctx.arc(bx, by, 5, 0, Math.PI * 2); ctx.fillStyle = on ? '#fff8d0' : 'rgba(255,200,80,0.35)'; if (on) { ctx.shadowColor = '#ffd76a'; ctx.shadowBlur = 12; } ctx.fill(); ctx.shadowBlur = 0; });
  text('JACKPOT SLOTS', CX, st + sh2 / 2 + 2, 62, C.gold, 'center', '900', 26);
  const lastSpinning = jp.phase === 'spin' && jp.reels[0].stopped && jp.reels[1].stopped && !jp.reels[2].stopped;
  fitText(jp.phase === 'aim' ? `Next goal: ${money(jp.base)}. Pull the lever! Three JACKPOTs meet the whole goal.` : jp.phase === 'spin' ? (lastSpinning && jp.tease ? 'Come on...' : 'Spinning...') : '',
    CX, 136, 24, W - 200, '#ffffff', 'center', '600');
  // the cabinet
  const cl = CX - 440, ct = 160, cw = 880, ch = 540;
  rrect(cl, ct, cw, ch, 44); const g = ctx.createLinearGradient(0, ct, 0, ct + ch); g.addColorStop(0, '#9c1020'); g.addColorStop(0.5, '#6a0914'); g.addColorStop(1, '#2a0307'); ctx.fillStyle = g; ctx.fill();
  const chrome = ctx.createLinearGradient(0, ct, 0, ct + ch); chrome.addColorStop(0, '#ffffff'); chrome.addColorStop(0.3, '#9aa6b5'); chrome.addColorStop(0.55, '#f2f5f9'); chrome.addColorStop(1, '#6f7b8a');
  ctx.lineWidth = 10; ctx.strokeStyle = chrome; ctx.shadowColor = 'rgba(255,215,106,0.5)'; ctx.shadowBlur = 24; ctx.stroke(); ctx.shadowBlur = 0;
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
  ctx.lineWidth = 16; ctx.lineCap = 'round'; ctx.strokeStyle = lc; ctx.beginPath(); ctx.moveTo(lx, pivot); ctx.lineTo(lx, ky); ctx.stroke(); ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.arc(lx, ky, 34, 0, Math.PI * 2); ctx.fillStyle = '#e0303a'; ctx.shadowColor = '#ff5a5a'; ctx.shadowBlur = jp.phase === 'aim' ? 18 + 12 * Math.sin(time * 5) : 0; ctx.fill(); ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.arc(lx - 10, ky - 10, 10, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fill();
  // below: the pay table, or what you won
  const pl = CX - 520, pt = 735, pw = 1040, ph = 260;
  rrect(pl, pt, pw, ph, 26); ctx.fillStyle = 'rgba(4,13,23,0.92)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,197,61,0.6)'; ctx.stroke();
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
const WSEG = Math.PI * 2 / DM_WHEEL.length;
// Wedge sizes: on the Perk Wheel the clone and Warp wedges are half as wide, so half as likely
// (user, 2026-12-10: they came up too often). The Death Match wheel keeps equal wedges.
const HALF_WEDGES = ['clonePegs3', 'cloneStorm', 'warpPocket'];
function wheelGeo() {
  const ws = wheel.list.map(u => wheel.perk && HALF_WEDGES.includes(u.id) ? 0.5 : 1);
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
    // Jackpot Pocket is once per run (its x5 stacked without end): after that its wedge is a second Mega Bonanza
    list: DM_WHEEL.map(oncePerRun) };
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
// With a controller connected: say which button, and drop the keyboard hints
const PAD_WORDS = [
  [/ +\(press [^)]*\)/g, ''], [/ +\([A-Z]\)$/, ''], ['Click or press Space to play again', 'Press A to play again'],
  ['or press Space to start a new run', 'or pick this line for a new run'], [/Click or press Space to /g, 'Press A to '],
  ['Aim with the mouse or arrow keys  ·  click or Space drops a chip, keep clicking for more', 'Aim with the stick  ·  A drops a chip, hold A for more'],
  ['Click the machine or press Space to pull the lever', 'Press A to pull the lever'],
  ['KEEP CLICKING FOR MORE', 'HOLD A FOR MORE'], [/CLICK A /g, 'PICK A '], [/CLICK/g, 'PRESS A'],
  ['Type your name. It goes on the leaderboard when the game ends.', 'Type your name, or pick START to play as Player. It goes on the leaderboard.'],
];
const keyHints = () => !LITE && !pad;   // the keyboard hint lines (press 1, F11 full screen...)
// Console (user, 2026-12-15): small text is bigger, for a TV across the room. fitText still shrinks to fit.
const consoleSize = size => isConsole() && size < 24 ? Math.min(24, Math.round(size * 1.25)) : size;
let sizedAlready = false;
function text(str, x, y, size, color, align = 'center', weight = '700', glow = 0) {
  if (LITE) str = touchWords(String(str));
  else if (pad) { str = String(str); for (const [a, b] of PAD_WORDS) str = str.replace(a, b); }
  if (!sizedAlready) size = consoleSize(size);
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = glow; }
  ctx.fillStyle = color; ctx.fillText(str, x, y);
  ctx.shadowBlur = 0;
}
function fitText(str, x, y, size, maxW, color, align = 'center', weight = '800', glow = 0) {
  size = consoleSize(size);
  ctx.font = `${weight} ${size}px ${FONT}`;
  while (size > 12 && ctx.measureText(str).width > maxW) { size -= 2; ctx.font = `${weight} ${size}px ${FONT}`; }
  sizedAlready = true;
  try { text(str, x, y, size, color, align, weight, glow); } finally { sizedAlready = false; }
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
  if (title) fitText(title, x + w / 2, y + 28, 22, w - 24, titleColor || C.teal, 'center', '800');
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
  const g = ctx.createRadialGradient(CX, H * 0.45, 100, CX, H / 2, W * 0.75);
  g.addColorStop(0, '#0d3346'); g.addColorStop(0.55, '#071d2b'); g.addColorStop(1, '#030b12');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(46,230,214,0.05)'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let k = -H; k < W + H; k += 90) { ctx.moveTo(k, 0); ctx.lineTo(k + H, H); ctx.moveTo(k, H); ctx.lineTo(k + H, 0); }
  ctx.stroke();
}
function drawStars() {   // only the ones outside the cabinet show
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
  g.addColorStop(0, C.bezelB); g.addColorStop(0.5, C.bezelA); g.addColorStop(1, C.bezelB);
  ctx.fillStyle = g; ctx.shadowColor = 'rgba(46,230,214,0.5)'; ctx.shadowBlur = 40; ctx.fill(); ctx.shadowBlur = 0;
  ctx.lineWidth = 4; ctx.strokeStyle = C.gold; ctx.stroke();
  cabinetPath(0);
  const ig = ctx.createRadialGradient(CX, 480, 60, CX, 520, 760);
  ig.addColorStop(0, '#0f3550'); ig.addColorStop(1, '#040d17');
  ctx.fillStyle = ig; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(46,230,214,0.6)'; ctx.stroke();
  ctx.strokeStyle = 'rgba(46,230,214,0.7)'; ctx.lineWidth = 4; ctx.shadowColor = C.teal; ctx.shadowBlur = 12;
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
}

function drawBulbs() {   // the chasing lights around the cabinet
  const step = Math.floor(time * 7);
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
    msg = placing.id === 'guideWall' ? 'WALL: POINT BETWEEN TWO PEGS TO ADD ONE, OR AT A WALL TO REMOVE IT'
      : placing.place === 'hole' ? `${nm}: POINT BETWEEN TWO PEGS, OR AT A WALL TO SWAP IT`
      : placing.id.startsWith('removePeg') ? 'CLICK A PEG TO REMOVE IT'
      : placing.place === 'peg' ? `CLICK A PEG FOR YOUR ${nm}` : `CLICK A POCKET FOR YOUR ${nm}`;
    if (placing.count) msg += `  (${placing.left} LEFT)`;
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
    const x0 = L + i * SLOT_W, x1 = x0 + SLOT_W, col = s.steal ? STEAL_RED : slotColor(s.base);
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
      const [num, word] = (s.steal ? '-' + money(stealAmt(s)) : money(pays(s))).split(' ');
      const tc = s.steal || s.base === 0 ? '#ffffff' : '#06121f';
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
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(46,230,214,0.8)'; ctx.stroke();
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
  for (const p of pegs) if (!p.wall) drawPeg(p);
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
  for (const c of chips) {
    drawChip(c.x, c.y, c.color, chipLabel(c), Math.max(0, Math.min(1, c.fade)), c.rot || 0, BR, c.golden);
  }
  if (state === 'play' || state === 'place') drawDropper();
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
  // glass tube
  rrect(x - hw, top, hw * 2, bot - top, 10);
  ctx.fillStyle = 'rgba(160,235,255,0.08)'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = ready ? 'rgba(190,245,255,0.75)' : 'rgba(190,245,255,0.3)'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x - hw + 5, top + 6, 4, bot - top - 12);
  // mouth
  ctx.strokeStyle = ready ? C.teal : 'rgba(46,230,214,0.35)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x - hw - 4, bot); ctx.lineTo(x + hw + 4, bot); ctx.stroke();
}

const PEG_TYPE_FOR = { bouncyPegs: 'bouncy', magnet: 'magnet', midasPeg: 'midas', midasTrio: 'midas', clonePeg: 'pink', clonePegs3: 'pink', goldPeg: 'gold', ringPeg: 'ring' };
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
  if (placing.id === 'guideWall' && t.stick) {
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
    else {   // removing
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
    if (banner.pick) fitText(`${banner.won ? 'YOU WON' : 'YOU PICKED'}: ${banner.pick.toUpperCase()}`, 0, -90, 32, 610, C.pink, 'center', '900', 12);
    text(banner.text, 0, -18, 64, banner.color, 'center', '900', 24);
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
  rrect(TX - 38, TUBE_T, 76, TUBE_B - TUBE_T, 38);
  ctx.fillStyle = 'rgba(120,220,255,0.07)'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(180,240,255,0.45)'; ctx.stroke();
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
  if (hasW('clone')) rows.push(['w:clone', 'clones the chip']);
  if (has('ring')) rows.push(['ring', '+' + money(RING_PTS)]);
  if (has('bouncy')) rows.push(['bouncy', 'flings, 5x points']);
  if (hasW('bouncy')) rows.push(['w:bouncy', 'flings, 5x points']);
  if (has('magnet')) rows.push(['magnet', 'pulls chips']);
  if (has('midas')) rows.push(['midas', '$1,000, x10 the chip']);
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
    else drawPeg({ x: 70, y, r: PR, type: k, base: k, flash: 0, used: false });
    fitText(label, 105, y, rh < 28 ? 19 : 21, 300 - 105 - 12, 'rgba(255,255,255,0.85)', 'left', '600');
  });
}

function drawRight() {
  const x = 1640, w = 250;
  const lv = state === 'title' ? 1 : level;
  const showGoal = state === 'play' ? goal : state === 'title' ? goalFor(lv) : goalNow(lv);
  box(x, 100, w, 190, `${lvlName(lv)} GOAL`, C.gold);
  fitText(money(showGoal), x + w / 2, 170, 52, w - 30, '#ffffff', 'center', '900', 14);
  const prog = state === 'play' && goal ? Math.min(1, roundScore / goal) : 0;
  rrect(x + 22, 222, w - 44, 26, 13); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
  if (prog > 0) {
    rrect(x + 22, 222, Math.max(26, (w - 44) * prog), 26, 13);
    ctx.fillStyle = state === 'play' && goalHit ? C.gold : C.teal; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12; ctx.fill(); ctx.shadowBlur = 0;
  }
  const hit = state === 'play' && goalHit;
  text(hit ? 'REACHED!' : Math.round(prog * 100) + '%', x + w / 2, 268, 20, hit ? C.gold : 'rgba(255,255,255,0.7)', 'center', '800');

  box(x, 310, w, 130, 'CASH', C.teal);
  fitText(money(state === 'play' ? roundScore : 0), x + w / 2, 390, 50, w - 30, '#ffffff', 'center', '900', 14);

  box(x, 460, w, 150, 'ROUND MULTIPLIER', C.gold);
  const rm = state === 'play' ? roundMult : lvlOf(lv) * multBonus;
  fitText(times(rm), x + w / 2, 532, 58, w - 30, rm > 1 ? C.gold : '#ffffff', 'center', '900', rm > 1 ? 20 : 0);
  const live = liveChips(), cm = live.length ? Math.max(...live.map(c => Math.round(c.mult * goldX(c) * c.charge * 10) / 10)) : 1;
  fitText(litMult > 1 && state === 'play' ? `chip ${times(cm)}  ·  pockets ${times(litMult)}` : `chip ${times(cm)}`, x + w / 2, 584, 20, w - 24, cm > 1 || (litMult > 1 && state === 'play') ? C.gold : 'rgba(255,255,255,0.55)', 'center', '700');

  box(x, 630, w, 130, 'RUN TOTAL', C.teal);
  fitText(money(total), x + w / 2, 692, 40, w - 30, '#ffffff', 'center', '900');
  fitText(`best ${money(best)}`, x + w / 2, 735, 20, w - 24, 'rgba(255,255,255,0.7)', 'center', '600');

  // STARTING BONUS (user, 2026-12-13): what this run started with, in the space the Upgrades box left
  box(x, 780, w, 196, 'STARTING BONUS', C.violet);
  if (state === 'title') {
    text('?', x + w / 2, 862, 64, C.violet, 'center', '900', 14);
    fitText('A random one every run', x + w / 2, 940, 18, w - 24, 'rgba(255,255,255,0.7)', 'center', '600');
  } else {
    const cx = x + w / 2, cy = 852;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(0.55, 0.55); ctx.translate(-cx, -cy);
    if (starter.icon) drawIcon(upgradeById[starter.icon], cx, cy);
    else {   // a funnel: two walls slanting inward
      drawStick(demoStick(cx - 34, cy, 0.7, starter.id === 'cloneFunnel' ? 'clone' : 'guide', 30));
      drawStick(demoStick(cx + 34, cy, -0.7, starter.id === 'cloneFunnel' ? 'clone' : 'guide', 30));
    }
    ctx.restore();
    fitText(starter.title, cx, 914, 22, w - 30, '#ffffff', 'center', '900');
    fitText(starter.desc, cx, 946, 16, w - 26, 'rgba(255,255,255,0.7)', 'center', '600');
  }
  button('board', 'LEADERBOARD  (L)', x, 994, w, 50, C.pink, state === 'play' || state === 'place', 22);   // only clickable on the board itself, not under another screen   // replaced the "F free play" hint (user, 2026-12-12)
  if (keyHints()) text(`F11 full screen · S sound${muted ? ' (off)' : ''}`, x + w / 2, 1062, 16, 'rgba(255,255,255,0.45)', 'center', '600');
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
      ctx.fillStyle = '#cfe4f2'; ctx.beginPath(); ctx.arc(px, py, 10, 0, Math.PI * 2); ctx.fill();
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
  } else if (id === 'bonanza' || id === 'megaBonanza') {
    for (let k = 0; k < 5; k++) { rrect(x - 62 + k * 25, y + 4, 22, 34, 5); ctx.fillStyle = slotColor([1000, 10000, 100000, 10000, 1000][k]); ctx.fill(); }
    text(id === 'megaBonanza' ? '$$' : '$', x, y - 22, 48, C.gold, 'center', '900', 16);   // user, 2026-12-12: one $ for Bonanza, two for Mega, no +
  } else if (id === 'bigMult') {
    text('x16', x, y, 64, C.gold, 'center', '900', 22);
  }
  ctx.restore();
}
function drawCards() {
  ctx.fillStyle = 'rgba(3,10,18,0.8)'; ctx.fillRect(0, 0, W, H);
  fitText(`${lvlName(level - 1)} CLEARED!`, CX, 140, 72, W - 200, C.gold, 'center', '900', 28);
  fitText(`${money(lastScore)} against ${money(lastGoal)}  ·  +${gemsEarned} gems (◆ ${gems})  ·  Next: level ${lvlOf(level)} round ${rndOf(level)}, goal ${money(goalFor(level))}, points x${lvlOf(level)}`, CX, 212, 28, W - 120, '#ffffff', 'center', '600');
  const locked = time - upgradeAt < CARD_LOCK;
  ctx.globalAlpha = locked ? 0.45 + 0.5 * (time - upgradeAt) / CARD_LOCK : 1;
  offers.forEach((u, i) => drawCard(u, cardX(i), CARD_Y + (i === hoverCard ? -12 : 0), i === hoverCard, i));
  ctx.globalAlpha = 1;
  const on = rerolls > 0;
  rrect(RR_X - RR_W / 2, RR_Y - RR_H / 2, RR_W, RR_H, RR_H / 2);
  ctx.fillStyle = on ? (hoverReroll ? '#145a6b' : '#0c3442') : 'rgba(255,255,255,0.05)'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = on ? (hoverReroll ? C.gold : C.teal) : 'rgba(255,255,255,0.15)'; ctx.stroke();
  text(on ? `↻  NEW CARDS${rerolls > 1 ? ' x' + rerolls : ''}  (press R)` : 'no new cards left', RR_X, RR_Y + 1, 26, on ? '#ffffff' : 'rgba(255,255,255,0.35)', 'center', '800');
  const canSpin = gems >= PERK_COST[0];   // even level 1 costs gems now
  button('spin', canSpin ? `SPIN THE PERK WHEEL  (press W)` : `PERK WHEEL: NEEDS ${PERK_COST[0]} GEMS`, CX + 30, RR_Y - RR_H / 2, RR_W, RR_H, C.gold, !locked && canSpin, 26);
  text('or', CX, RR_Y + 1, 22, 'rgba(255,255,255,0.55)', 'center', '700');
  text('★ common   ★★ rare   ★★★ very rare   ★★★★ ultra rare   ★★★★★ legendary', CX, RR_Y + 64, 20, 'rgba(255,255,255,0.5)', 'center', '600');
}
const RARITY_BAD = { stars: '!  !  !', name: 'WATCH OUT', color: STEAL_RED, bg: '#4a0812' };
function drawCard(u, x, y, hov, i) {   // i < 0: no "press N" line (the card list)
    const rar = RARITY[u.r] || RARITY_BAD;
    rrect(x, y, CARD_W, CARD_H, 26);
    const g = ctx.createLinearGradient(0, y, 0, y + CARD_H);
    g.addColorStop(0, rar.bg); g.addColorStop(1, '#071722');
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = hov ? 6 : 4; ctx.strokeStyle = hov ? '#ffffff' : rar.color;
    ctx.shadowColor = rar.color; ctx.shadowBlur = hov ? 34 : u.r >= 3 ? 14 + 6 * u.r : 0;
    ctx.stroke(); ctx.shadowBlur = 0;
    text(rar.stars, x + CARD_W / 2, y + 28, 26, rar.color, 'center', '900', 10);
    text(rar.name, x + CARD_W / 2, y + 54, 16, rar.color, 'center', '800');
    ctx.beginPath(); ctx.arc(x + CARD_W / 2, y + 148, 72, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(46,230,214,0.08)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,197,61,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    drawIcon(u, x + CARD_W / 2, y + 148);
    fitText(cardName(u), x + CARD_W / 2, y + 260, 36, CARD_W - 30, '#ffffff', 'center', '900');
    wrap(cardDesc(u), x + CARD_W / 2, y + 305, 22, CARD_W - 44, 'rgba(255,255,255,0.82)', 29);
    const how = u.id === 'stealer' ? 'happens by itself' : u.id === 'jackpotDrop' ? 'play it now' : u.place ? (u.count ? `you place ${u.count}` : 'you place it') : 'added now';
    text(how, x + CARD_W / 2, y + CARD_H - 50, 20, u.id === 'stealer' ? STEAL_RED : u.place ? C.gold : C.teal, 'center', '800');
    if (keyHints() && i >= 0) text(`press ${i + 1}`, x + CARD_W / 2, y + CARD_H - 22, 18, 'rgba(255,255,255,0.45)', 'center', '600');
}

// ---------- Death Match wheel ----------
const WHEEL_COLORS = ['#ff8a3d', '#7a2bd6', C.pink, '#1688c8', '#0f8f86', '#b0206a', '#d9a400', '#3d4fd6'];
function drawWheel() {
  ctx.fillStyle = 'rgba(3,10,18,0.86)'; ctx.fillRect(0, 0, W, H);
  const wx = CX, wy = 585, r = 300, first = wheel.first, pk = wheel.perk, cols = pk ? PERK_LEVEL_COLORS[wheel.lvl] : WHEEL_COLORS;
  if (pk) {
    text('PERK WHEEL', CX, 100, 96, C.gold, 'center', '900', 34);
    const sub = ['Good prizes for 25 gems.', 'Bigger prizes, like Clone Storm and Golden Stack.', (jpUsed ? 'Legendary prizes (Jackpot Slots used this run).' : 'Legendary prizes and the JACKPOT SLOTS.')][wheel.lvl] + (perk('shield') ? '  (Your shield halves it.)' : '');
    fitText(`LEVEL ${wheel.lvl + 1}:  ${sub}${!wheel.spinning && wheel.result < 0 ? '  Pick a level on the right, then spin.' : ''}`, CX, 180, 30, W - 160, '#ffffff', 'center', '600');
  } else {
    text('DEATH MATCH', CX, 100, 96, C.pink, 'center', '900', 34);
    fitText(first ? `All 10 levels cleared!  Spin for a legendary prize. Each round, beat your last round by a quarter. No gems here, and a continue costs 50.`
                  : `${lvlName(level - 1)} cleared with ${money(lastScore)}  ·  next goal ${money(goalNow(level))} (beat your last round by a quarter)  ·  spin for a prize`,
      CX, 180, 30, W - 160, '#ffffff', 'center', '600');
  }
  // wheel
  ctx.save(); ctx.translate(wx, wy);
  ctx.shadowColor = '#ff8a3d'; ctx.shadowBlur = 40;
  ctx.beginPath(); ctx.arc(0, 0, r + 16, 0, Math.PI * 2); ctx.fillStyle = '#2a1206'; ctx.fill();
  ctx.shadowBlur = 0;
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
  // studs round the rim
  const studs = [];
  for (const w of geo) studs.push(w.c - w.size / 2, ...(w.size > WSEG * 0.75 ? [w.c] : []));   // one at each wedge edge, one mid-wedge on full ones
  for (const s0 of studs) {
    const a = wheel.rot + s0 - geo[0].c - Math.PI / 2;
    ctx.beginPath(); ctx.arc(Math.cos(a) * (r + 8), Math.sin(a) * (r + 8), 6, 0, Math.PI * 2); ctx.fillStyle = C.gold; ctx.fill();
  }
  ctx.beginPath(); ctx.arc(0, 0, 62, 0, Math.PI * 2); ctx.fillStyle = '#071722'; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = C.gold; ctx.stroke();
  if (pk) { text('PERK', 0, -12, 22, C.gold, 'center', '900', 8); text('WHEEL', 0, 14, 22, C.gold, 'center', '900', 8); }
  else { text('★★★★★', 0, -12, 18, '#ff8a3d', 'center', '900', 8); text('LEGENDARY', 0, 16, 15, '#ff8a3d', 'center', '800'); }
  ctx.restore();
  // pointer at the top
  ctx.beginPath(); ctx.moveTo(wx - 30, wy - r - 50); ctx.lineTo(wx + 30, wy - r - 50); ctx.lineTo(wx, wy - r + 14); ctx.closePath();
  ctx.fillStyle = '#ffffff'; ctx.shadowColor = C.gold; ctx.shadowBlur = 20; ctx.fill(); ctx.shadowBlur = 0;
  ctx.lineWidth = 4; ctx.strokeStyle = C.gold; ctx.stroke();
  // prize, or the prompt
  if (wheel.result >= 0) {
    const u = wheel.prize, bad = u.id === 'stealer', edge = bad ? STEAL_RED : '#ff8a3d';
    rrect(CX - 520, 915, 1040, 140, 26); ctx.fillStyle = bad ? '#4a0812' : '#4a2108'; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = edge; ctx.shadowColor = edge; ctx.shadowBlur = 24; ctx.stroke(); ctx.shadowBlur = 0;
    fitText(bad ? 'UH OH: POINT STEALER!' : `YOU WON: ${u.name.toUpperCase()}`, CX, 952, 44, 980, bad ? '#ff8a9a' : C.gold, 'center', '900', 16);
    fitText(u.desc, CX, 996, 26, 980, '#ffffff', 'center', '600');
    if (time - wheel.doneAt > 0.8 && Math.sin(time * 4) > -0.3)
      text(u.place ? 'Click or press Space to place it' : bad ? 'Click or press Space to play on' : 'Click or press Space to claim it and play', CX, 1033, 22, edge, 'center', '800');
  } else if (!wheel.spinning && Math.sin(time * 4) > -0.3) {
    text(pk && PERK_COST[wheel.lvl] ? `Click or press Space to spin  (◆ ${PERK_COST[wheel.lvl]} gems)` : 'Click or press Space to spin', CX, 965, 46, C.gold, 'center', '800', 20);
  }
  if (pk) for (let i = 0; i < 3; i++) {   // the three levels, on the right
    const x = 1290, y = 300 + i * 140, w = 330, h = 120, sel = wheel.lvl === i, open = !wheel.spinning && wheel.result < 0, can = gems >= PERK_COST[i] && perkOpen(i);
    if (!open && !sel) ctx.globalAlpha = 0.35;
    rrect(x, y, w, h, 20); ctx.fillStyle = sel ? '#3a2f10' : '#0c3442'; ctx.fill();
    ctx.lineWidth = sel ? 5 : 3; ctx.strokeStyle = sel ? C.gold : can ? C.teal : 'rgba(255,255,255,0.2)';
    ctx.shadowColor = C.gold; ctx.shadowBlur = sel ? 24 : 0; ctx.stroke(); ctx.shadowBlur = 0;
    text(`LEVEL ${i + 1}${keyHints() && open ? `  (press ${i + 1})` : ''}`, x + w / 2, y + 30, 28, sel ? C.gold : '#ffffff', 'center', '900');
    if (PERK_COST[i]) { drawGemIcon(x + w / 2 - 34, y + 66, 15); text(String(PERK_COST[i]), x + w / 2 - 12, y + 66, 30, can ? '#ffffff' : 'rgba(255,255,255,0.4)', 'left', '900'); }
    else text('FREE', x + w / 2, y + 66, 30, C.teal, 'center', '900');
    text(perkOpen(i) ? PERK_LEVEL_INFO[i] : `Opens at level ${PERK_OPENS[i]}`, x + w / 2, y + 98, 19, perkOpen(i) ? 'rgba(255,255,255,0.7)' : C.pink, 'center', '700');
    ctx.globalAlpha = 1;
    if (open && can) btns.push({ id: 'plvl' + i, x, y, w, h });
  }
  if (pk && !wheel.spinning && wheel.result < 0) button('wheelBack', '←  BACK TO THE CARDS  (press B)', 40, H - 104, 470, 64, C.teal, true, 24);
}

// ---------- Screens ----------
function overlay() { ctx.fillStyle = 'rgba(3,10,18,0.8)'; ctx.fillRect(0, 0, W, H); }
function drawScreens() {
  if (state === 'title') {
    overlay();
    const bob = Math.sin(time * 2) * 8;
    text('PEG', CX, 260 + bob, 180, C.teal, 'center', '900', 40);
    text('DROP', CX, 430 + bob, 180, C.gold, 'center', '900', 40);
    text('Drop chips, clone them on pink, double them on gold.', CX, 570, 38, '#ffffff', 'center', '600');
    text('Score on every bounce, beat each round\'s goal, then pick an upgrade and build your board.', CX, 620, 30, 'rgba(255,255,255,0.75)', 'center', '500');
    const bw = 300, gp = 24, bx = CX - (5 * bw + 4 * gp) / 2;
    button('play', 'PLAY', bx, 700, bw, 80, C.gold, true, 40);
    button('tut', 'HOW TO PLAY', bx + (bw + gp), 700, bw, 80, C.teal, true, 28);
    button('cards', 'ALL CARDS', bx + 2 * (bw + gp), 700, bw, 80, C.violet, true, 28);
    button('shop', 'GEM SHOP', bx + 3 * (bw + gp), 700, bw, 80, '#3fd8ff', true, 28);
    button('board', 'LEADERBOARD', bx + 4 * (bw + gp), 700, bw, 80, C.pink, true, 28);
    button('menu', 'MENU', 40, 30, 220, 64, C.teal, true, 26);
    if (keyHints()) text('Space play  ·  H how to play  ·  C all cards  ·  G gem shop  ·  L leaderboard', CX, 820, 24, 'rgba(255,255,255,0.55)', 'center', '600');
    if (best > 0) text(`Best run: ${money(best)}  ·  ${'reached ' + lvlName(Math.max(1, bestLevel)).toLowerCase()}`, CX, 890, 28, 'rgba(255,255,255,0.7)', 'center', '600');
  } else if (state === 'over') {
    overlay();
    const dm = inDeathMatch(level);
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
    fitText(can ? (cost ? `CONTINUE: STACK REFILLED FOR ◆ ${cost}  (press C)` : `SECOND CHANCE: STACK REFILLED  (press C)`) : `A full stack costs ◆ ${cost} gems  ·  you have ${gems}`,
      CX, CONT_Y + 1, can ? 28 : 24, CONT_W - 50, can ? '#ffffff' : 'rgba(255,255,255,0.4)', 'center', '800');
    if (shopWiped) fitText('No continue left, so your Gem Shop perks were reset. Your gems are kept.', CX, 846, 24, W - 300, '#ff8fb8', 'center', '700');
    if (time - overAt > 1.0 && Math.sin(time * 4) > -0.3) text(can ? 'or press Space to start a new run' : 'Click or press Space to play again', CX, 885, can ? 30 : 42, C.gold, 'center', '800', 20);
    button('shop', 'GEM SHOP  (press G)', CX - 420, 950, 400, 64, '#3fd8ff', true, 26);
    button('board', 'LEADERBOARD  (press L)', CX + 20, 950, 400, 64, C.pink, true, 26);
    button('menu', 'MENU', 40, 30, 220, 64, C.teal, true, 26);
  } else if (state === 'upgrade') drawCards();
  else if (state === 'wheel') drawWheel();
  else if (state === 'shop') drawShop();
  else if (state === 'board') drawLeaderboard();
  else if (state === 'news') drawNews();
  else if (state === 'tut') drawTut();
  else if (state === 'name') drawNameScreen();
  else if (state === 'cards') drawCatalog();
  else if (state === 'jackpot') drawJackpot();
  else if (state === 'layout') drawLayoutPick();
  else if (state === 'menu') drawMenu();
}

// ---------- Buttons ----------
// Screens add their buttons as they draw; a click or tap is matched against last frame's buttons
let btns = [];
function button(id, label, x, y, w, h, color = C.teal, on = true, size = 28) {
  const hov = on && !LITE && mx >= x && mx <= x + w && my >= y && my <= y + h;
  rrect(x, y, w, h, h / 2);
  ctx.fillStyle = on ? (hov ? '#145a6b' : '#0c3442') : 'rgba(255,255,255,0.05)'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = on ? (hov ? '#ffffff' : color) : 'rgba(255,255,255,0.15)'; ctx.stroke();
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
  ctx.fillStyle = 'rgba(3,10,18,0.9)'; ctx.fillRect(0, 0, W, H);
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
    fitText(it.name, x + SH_W / 2, yy + 46, 36, SH_W - 40, '#ffffff', 'center', '900');
    wrap(it.desc, x + SH_W / 2, yy + 96, 24, SH_W - 60, 'rgba(255,255,255,0.8)', 31);
    if (it.costs.length > 1) for (let k = 0; k < it.costs.length; k++) {
      ctx.beginPath(); ctx.arc(x + SH_W / 2 + (k - (it.costs.length - 1) / 2) * 30, yy + 172, 9, 0, Math.PI * 2);
      ctx.fillStyle = k < lvl ? C.gold : 'rgba(255,255,255,0.12)'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,197,61,0.7)'; ctx.stroke();
    }
    if (max) text(it.costs.length > 1 ? 'MAXED OUT' : 'OWNED', x + SH_W / 2, yy + 226, 30, C.gold, 'center', '900', 10);
    else {
      drawGemIcon(x + SH_W / 2 - 52, yy + 228, 17);
      text(String(cost), x + SH_W / 2 - 26, yy + 228, 34, can ? '#ffffff' : 'rgba(255,255,255,0.4)', 'left', '900');
      if (keyHints()) text(`press ${i + 1}`, x + SH_W - 24, yy + 246, 17, 'rgba(255,255,255,0.4)', 'right', '600');
      if (!can) text(`need ${cost - gems} more`, x + 24, yy + 246, 17, 'rgba(255,255,255,0.4)', 'left', '600');
    }
    if (can) btns.push({ id: 'buy' + i, x, y, w: SH_W, h: SH_H });
  });
  button('back', 'BACK  (press B)', CX - 200, 900, 400, 70, C.teal, true, 28);
}

// ---------- All the cards (user, 2026-12-10): every card as it looks, 10 to a page ----------
const onPerk = id => PERK_LEVELS.some(l => l.some(p => p.id === id));
const CATALOG = UPGRADES.slice().sort((a, b) => a.r - b.r).map(u => ({ u, tag: onPerk(u.id) ? 'ALSO ON THE PERK WHEEL' : '' }))
  .concat(WHEEL.map(u => ({ u, tag: u.id === 'warpPockets3' ? 'PERK WHEEL LEVEL 3 ONLY' : !DM_WHEEL.includes(u) ? 'PERK WHEEL ONLY' : onPerk(u.id) ? 'DEATH MATCH + PERK WHEEL' : 'DEATH MATCH WHEEL ONLY' })),
    [{ u: JACKPOT_DROP, tag: 'PERK WHEEL LEVEL 3 ONLY' }]);
const CAT_PER = 10, CAT_K = 0.7;
let catPage = 0;
const catPages = () => Math.ceil(CATALOG.length / CAT_PER);
function drawCatalog() {
  ctx.fillStyle = 'rgba(3,10,18,0.92)'; ctx.fillRect(0, 0, W, H);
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
  ctx.fillStyle = 'rgba(3,10,18,0.9)'; ctx.fillRect(0, 0, W, H);
  const bw = 1300, bh = 900, bx = CX - bw / 2, by = 80;
  box(bx, by, bw, bh, null);
  text('GAME UPDATE', CX, by + 90, 92, C.gold, 'center', '900', 30);
  if (newsPage === 1) { drawNewsCards(bx, by, bw, bh); return; }
  text("Here's what's new since you last played.", CX, by + 160, 30, 'rgba(255,255,255,0.75)', 'center', '600');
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
  if (keyHints()) text(NEWS_CARDS.length ? 'press Space or Enter for the new cards' : 'press Space or Enter to close', CX, by + bh + 40, 24, 'rgba(255,255,255,0.5)', 'center', '600');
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
  if (keyHints()) text('press Space or Enter to close', CX, by + bh + 40, 24, 'rgba(255,255,255,0.5)', 'center', '600');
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
  ctx.fillStyle = 'rgba(3,10,18,0.9)'; ctx.fillRect(0, 0, W, H);
  text('LEADERBOARD', CX, 120, 86, C.pink, 'center', '900', 30);
  text('The 10 best games on this device', CX, 196, 30, 'rgba(255,255,255,0.75)', 'center', '600');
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
    fitText(e.name, cN, y, 30, 380, col, 'left', '800');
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
      LITE ? 'Tap where you want a chip to drop. Keep tapping to drop more.'
        : pad ? 'Aim with the left stick, then press A to drop a chip. Hold A to keep dropping.' : 'Aim with the mouse or arrow keys, then click or press Space to drop a chip. Keep going to drop more.',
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
      const rows = [['normal', 'Plain peg', '$100 every bounce'], ['gold', 'Gold peg', '$100, and doubles the chip (up to x8; x16 at once with Mega Multiplier)'],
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
      'After level 10 comes the Death Match: endless rounds that pay no gems, and a continue costs 50 gems.'],
    art(x, y) {
      box(x - 230, y - 120, 460, 230, 'LEVEL 1 · ROUND 1 GOAL', C.gold);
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
      'After each round you clear, pick 1 of 3 upgrade cards. Some you place on the board yourself.',
      'More stars means rarer and stronger. Don\'t like the three? Take a free NEW CARDS. ALL CARDS on the title screen shows them all.',
      'Or spin the Perk Wheel for gems instead: level 1 costs 25 gems and has good prizes.',
      'Level 2 (50 gems, opens at level 3) has bigger prizes. Level 3 (75 gems, opens at level 6) has legendary prizes and the Jackpot Slots, once per run (a head start on the next goal; three JACKPOTs meet the whole goal).'],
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
        ctx.fillStyle = PERK_COLORS[i % PERK_COLORS.length]; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#ffe2b0'; ctx.stroke();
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
  ctx.fillStyle = 'rgba(3,10,18,0.92)'; ctx.fillRect(0, 0, W, H);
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
  button('tutNext', last ? (tutThen === 'play' ? "LET'S PLAY!" : 'DONE') : 'NEXT  →', CX + 460, 922, 260, 60, C.gold, true, 26);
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
function toggleSound() {
  muted = !muted; localStorage.setItem('pegdrop.muted', muted ? '1' : '0');
  if (master) master.gain.value = muted ? 0 : 0.5;
}

// ---------- Menu (user, 2026-12-15) ----------
// MENU on the title and game over screens, Start on a controller (any time). The game waits while it is open.
let menuFrom = 'title';
const MENU_FROM = ['title', 'over', 'play', 'place', 'upgrade', 'wheel', 'cards', 'shop'];
function openMenu() {
  if (!MENU_FROM.includes(state)) return;
  if (state === 'wheel' && wheel && (wheel.spinning || wheel.result >= 0)) return;
  menuFrom = state; state = 'menu';
}
function closeMenu() { if (state === 'menu') state = menuFrom; }
function drawMenu() {
  ctx.fillStyle = 'rgba(3,10,18,0.88)'; ctx.fillRect(0, 0, W, H);
  const bw = 760, bh = 760, bx = CX - bw / 2, by = 150;
  box(bx, by, bw, bh, null);
  text('MENU', CX, by + 90, 84, C.gold, 'center', '900', 26);
  const items = [['menuResume', 'RESUME', C.gold], ['menuSound', `SOUND: ${muted ? 'OFF' : 'ON'}`, C.teal],
    ['menuLayout', `LAYOUT: ${(layout || 'desktop').toUpperCase()}`, C.violet], ['menuTut', 'HOW TO PLAY', C.teal], ['menuBoard', 'LEADERBOARD', C.pink]];
  items.forEach(([id, label, col], i) => button(id, label, CX - 260, by + 180 + i * 104, 520, 80, col, true, 32));
}

// ---------- "How are you playing?" (user, 2026-12-15) ----------
const LAYOUT_INFO = {
  mobile: ['MOBILE', 'For phones.', 'Everything fits on the screen,', 'big buttons for your thumbs.'],
  desktop: ['DESKTOP', 'For computers.', 'The full layout with the side', 'panels, mouse and keyboard.'],
  console: ['CONSOLE', 'For a TV and a controller.', 'Bigger text you can read', 'from the couch.'],
};
const suggestedLayout = () => LITE ? 'mobile' : pad ? 'console' : 'desktop';
const LAY_W = 480, LAY_H = 500, LAY_GAP = 50, LAY_Y = 290;
function drawLayoutIcon(m, x, y) {
  ctx.lineWidth = 6; ctx.lineJoin = 'round';
  if (m === 'mobile') {
    rrect(x - 42, y - 74, 84, 148, 14); ctx.fillStyle = 'rgba(46,230,214,0.12)'; ctx.fill(); ctx.strokeStyle = C.teal; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y + 58, 6, 0, Math.PI * 2); ctx.fillStyle = C.teal; ctx.fill();
  } else if (m === 'desktop') {
    rrect(x - 110, y - 70, 220, 130, 10); ctx.fillStyle = 'rgba(255,197,61,0.12)'; ctx.fill(); ctx.strokeStyle = C.gold; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y + 60); ctx.lineTo(x, y + 82); ctx.moveTo(x - 50, y + 84); ctx.lineTo(x + 50, y + 84); ctx.stroke();
  } else {
    rrect(x - 120, y - 80, 240, 120, 10); ctx.fillStyle = 'rgba(255,79,163,0.12)'; ctx.fill(); ctx.strokeStyle = C.pink; ctx.stroke();
    rrect(x - 58, y + 52, 116, 46, 23); ctx.fillStyle = '#0c3442'; ctx.fill(); ctx.strokeStyle = C.pink; ctx.stroke();
    ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - 36, y + 75); ctx.lineTo(x - 20, y + 75); ctx.moveTo(x - 28, y + 67); ctx.lineTo(x - 28, y + 83); ctx.stroke();
    for (const [dx, dy] of [[26, 68], [38, 80]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, 5, 0, Math.PI * 2); ctx.fillStyle = C.pink; ctx.fill(); }
  }
}
function drawLayoutPick() {
  ctx.fillStyle = 'rgba(3,10,18,0.94)'; ctx.fillRect(0, 0, W, H);
  text('HOW ARE YOU PLAYING?', CX, 130, 84, C.gold, 'center', '900', 28);
  text('Pick a layout. You can change it any time in MENU.', CX, 215, 30, 'rgba(255,255,255,0.75)', 'center', '600');
  const x0 = CX - (3 * LAY_W + 2 * LAY_GAP) / 2, sug = suggestedLayout();
  LAYOUTS.forEach((m, i) => {
    const x = x0 + i * (LAY_W + LAY_GAP), y = LAY_Y, [name, l1, l2, l3] = LAYOUT_INFO[m];
    const hov = !LITE && mx >= x && mx <= x + LAY_W && my >= y && my <= y + LAY_H, cur = m === layout;
    rrect(x, y, LAY_W, LAY_H, 28); ctx.fillStyle = hov ? '#123f4d' : '#0a2a36'; ctx.fill();
    ctx.lineWidth = cur || hov ? 5 : 3; ctx.strokeStyle = hov ? '#ffffff' : cur ? C.gold : 'rgba(180,240,255,0.35)'; ctx.stroke();
    drawLayoutIcon(m, x + LAY_W / 2, y + 140);
    text(name, x + LAY_W / 2, y + 290, 54, '#ffffff', 'center', '900');
    fitText(l1, x + LAY_W / 2, y + 355, 28, LAY_W - 50, C.teal, 'center', '800');
    fitText(l2, x + LAY_W / 2, y + 400, 24, LAY_W - 50, 'rgba(255,255,255,0.75)', 'center', '600');
    fitText(l3, x + LAY_W / 2, y + 434, 24, LAY_W - 50, 'rgba(255,255,255,0.75)', 'center', '600');
    if (m === 'mobile') fitText('(the upright phone layout comes in the next test)', x + LAY_W / 2, y + 474, 17, LAY_W - 40, 'rgba(255,255,255,0.45)', 'center', '600');
    const tag = cur ? 'CURRENT' : m === sug && layoutFirst ? 'SUGGESTED' : '';
    if (tag) {
      rrect(x + LAY_W / 2 - 100, y - 22, 200, 44, 22); ctx.fillStyle = cur ? C.gold : C.teal; ctx.fill();
      text(tag, x + LAY_W / 2, y, 22, '#06121f', 'center', '900');
    }
    btns.push({ id: 'lay_' + m, x, y, w: LAY_W, h: LAY_H });
  });
  if (!layoutFirst) button('layBack', 'BACK', CX - 150, 860, 300, 72, C.teal, true, 30);
}

// ---------- Game controller (user, 2026-12-15) ----------
// Any Xbox/PlayStation-style controller (the browser's Gamepad API), in every layout. The D-pad or left stick moves
// a gold highlight between what can be picked on screen (buttons, upgrade cards, places to put an upgrade, the
// wheel); A picks it, the same as a click there. In a round the stick aims and A drops (hold for more).
// B back, X All Cards / continue / new cards, Y Gem Shop, View leaderboard, Start menu, LB/RB page left/right.
let padHeld = {}, padNext = {}, padFocus = null, aInPlay = false, btnsScreen = 0;
function padSleep() { if (padActive) { padActive = false; cv.style.cursor = ''; } }
function padKey(code) {   // the same as pressing that key
  dispatchEvent(new KeyboardEvent('keydown', { code }));
  dispatchEvent(new KeyboardEvent('keyup', { code }));
}
const aiming = () => state === 'play' || (state === 'jackpot' && jp && jp.phase === 'aim');
function padTargets() {
  const T = [], add = (id, x, y, w, h) => T.push({ id, x, y, w, h, cx: x + w / 2, cy: y + h / 2 });
  if (aiming() || state === 'jackpot') return T;
  if (state === 'upgrade') {
    offers.forEach((_, i) => add('card' + i, cardX(i), CARD_Y, CARD_W, CARD_H));
    if (rerolls > 0) add('reroll', RR_X - RR_W / 2, RR_Y - RR_H / 2, RR_W, RR_H);
  }
  if (state === 'place') placeTargets().forEach((t, i) => {
    if (placing.place === 'slot') add('pt' + i, t.x - SLOT_W / 2 + 6, t.y - 40, SLOT_W - 12, 80);
    else if (placing.place === 'hole') add('pt' + i, (t.x1 + t.x2) / 2 - 26, (t.y1 + t.y2) / 2 - 26, 52, 52);
    else add('pt' + i, t.x - 26, t.y - 26, 52, 52);
  });
  if (state === 'wheel' && wheel && !wheel.spinning) add('wheel', CX - 300, 285, 600, 600);
  if (state === 'over') {
    if (canContinue()) add('cont', CX - CONT_W / 2, CONT_Y - CONT_H / 2, CONT_W, CONT_H);
    if (time - overAt > 1.0) add('newrun', CX - 420, 862, 840, 46);
  }
  const gemsOk = canOpenShop() && !['layout', 'menu', 'board'].includes(state);   // the gem counter only where the shop can open
  for (let i = btnsScreen; i < btns.length; i++) { const b = btns[i]; if (b.id !== 'gems' || gemsOk) add('b:' + b.id, b.x, b.y, b.w, b.h); }
  return T;
}
const PAD_FIRST = ['b:play', 'b:nameGo', 'b:newsNext', 'b:newsClose', 'b:menuResume', 'b:tutNext', 'card0', 'wheel', 'cont', 'newrun', 'pt0', 'b:back', 'b:boardClose', 'b:catNext'];
function padCurrent(T) {
  let f = padFocus && T.find(t => t.id === padFocus);
  if (!f && state === 'layout') f = T.find(t => t.id === 'b:lay_' + (layout || suggestedLayout()));
  if (!f) for (const id of PAD_FIRST) if ((f = T.find(t => t.id === id))) break;
  if (!f) f = T[0];
  padFocus = f ? f.id : null;
  return f;
}
function padMove(dx, dy) {
  const T = padTargets(), f = padCurrent(T);
  if (!f) return;
  let best = null, bs = Infinity;
  for (const t of T) {
    if (t === f) continue;
    const vx = t.cx - f.cx, vy = t.cy - f.cy, along = vx * dx + vy * dy;
    if (along <= 8) continue;
    const sc = along + Math.abs(vx * dy - vy * dx) * 2.5;
    if (sc < bs) { bs = sc; best = t; }
  }
  if (best) { padFocus = best.id; sfx.card(); }
}
function padSelect() {
  const f = padCurrent(padTargets());
  if (f) { mx = f.cx; my = f.cy; refreshHover(); const id = btnAt(mx, my); if (id) { pressBtn(id); return; } }
  primaryAction();
}
function padBack() {
  if (state === 'menu') closeMenu();
  else if (state === 'layout') { if (!layoutFirst) state = layoutThen; }
  else if (state === 'tut') { if (tutPage > 0) tutPage--; else if (tutThen !== 'play') tutDone(); }
  else if (state === 'name') { nameBox.blur(); state = 'title'; }
  else if (state === 'news') closeNews();
  else if (state === 'shop' || state === 'cards') closeScreen();
  else if (state === 'board') closeBoard();
  else if (state === 'wheel' && wheel && wheel.perk && !wheel.spinning && wheel.result < 0) pressBtn('wheelBack');
}
function pollPad(dt) {
  const list = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(g => g && g.connected) : [];
  const gp = list.find(g => g.mapping === 'standard') || list[0];
  pad = !!gp;
  if (!gp) { padHeld = {}; padSleep(); return; }
  const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed), ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, ry = gp.axes[3] || 0;
  const now = { A: b(0), B: b(1), X: b(2), Y: b(3), LB: b(4), RB: b(5), VIEW: b(8), START: b(9),
    UP: b(12) || ay < -0.55, DOWN: b(13) || ay > 0.55, LEFT: b(14) || ax < -0.55, RIGHT: b(15) || ax > 0.55 };
  const t = performance.now() / 1000, was = padHeld;
  padHeld = now;
  if (Object.values(now).some(v => v) || Math.abs(ax) > 0.25 || Math.abs(ry) > 0.25) {
    if (!padActive) { padActive = true; cv.style.cursor = 'none'; }
  }
  if (!padActive) return;
  const press = k => now[k] && !was[k];
  const rep = k => {   // a held direction repeats, like a held key
    if (!now[k]) return false;
    if (!was[k]) { padNext[k] = t + 0.4; return true; }
    if (t >= padNext[k]) { padNext[k] = t + 0.13; return true; }
    return false;
  };
  if (press('A') || press('B') || press('START')) audioOn();
  if (press('START')) { state === 'menu' ? closeMenu() : openMenu(); return; }
  if (press('B')) { padBack(); return; }
  if (press('VIEW')) padKey('KeyL');
  if (press('Y') && canOpenShop()) { sfx.card(); openShop(); }
  if (press('X')) padKey(state === 'upgrade' ? 'KeyR' : 'KeyC');
  if (press('LB')) padKey('ArrowLeft');
  if (press('RB')) padKey('ArrowRight');
  if (state === 'news' && Math.abs(ry) > 0.25) newsScrollBy(ry * 900 * dt);
  if (aiming()) {
    if (Math.abs(ax) > 0.15) aimX = clampAim(aimX + ax * 950 * dt);
    else if (b(14) || b(15)) aimX = clampAim(aimX + (b(15) ? 650 : -650) * dt);
    if (press('A')) { aInPlay = state === 'play'; padNext.A = t + 0.25; primaryAction(); }
    else if (now.A && aInPlay && state === 'play' && t >= padNext.A) { padNext.A = t + 0.1; primaryAction(); }   // hold A to keep dropping
    return;
  }
  if (state === 'jackpot') { if (press('A')) primaryAction(); return; }
  if (press('A')) { aInPlay = false; padSelect(); return; }
  if (rep('UP')) padMove(0, -1); else if (rep('DOWN')) padMove(0, 1);
  else if (rep('LEFT')) padMove(-1, 0); else if (rep('RIGHT')) padMove(1, 0);
  const f = padCurrent(padTargets());
  if (f) { mx = f.cx; my = f.cy; }   // the highlight is the mouse: hover looks and card picks follow it
}
const PAD_COLORS = { A: '#3ccf5a', B: '#e8484d', X: '#3a8ee6', Y: '#f2c230' };
function padGlyph(k, x, y) {   // a little controller button, returns its width
  if (PAD_COLORS[k]) {
    ctx.beginPath(); ctx.arc(x + 17, y, 17, 0, Math.PI * 2); ctx.fillStyle = PAD_COLORS[k]; ctx.fill();
    sizedAlready = true; text(k, x + 17, y + 1, 20, '#06121f', 'center', '900'); sizedAlready = false;
    return 34;
  }
  const w = k === 'STICK' ? 34 : 52;
  rrect(x, y - 15, w, 30, 15); ctx.fillStyle = '#c9d6e8'; ctx.fill();
  sizedAlready = true; text(k === 'STICK' ? 'L' : k === 'MOVE' ? '✥' : k, x + w / 2, y + 1, k === 'START' || k === 'VIEW' ? 13 : 18, '#06121f', 'center', '900'); sizedAlready = false;
  return w;
}
function padHintList() {
  if (state === 'play') return [['STICK', 'Aim'], ['A', 'Drop'], ['Y', 'Gem Shop'], ['START', 'Menu']];
  if (state === 'jackpot' || (state === 'wheel' && wheel && wheel.result >= 0)) return [];   // their own prompt sits at the bottom
  const L = [['MOVE', 'Move'], ['A', 'Select']];
  if (['menu', 'tut', 'name', 'news', 'shop', 'cards', 'board'].includes(state) || (state === 'layout' && !layoutFirst)
    || (state === 'wheel' && wheel && wheel.perk && !wheel.spinning && wheel.result < 0)) L.push(['B', 'Back']);
  if (state === 'title') L.push(['X', 'All Cards'], ['Y', 'Gem Shop']);
  if (state === 'over' && canContinue()) L.push(['X', 'Continue']);
  if (state === 'upgrade' && rerolls > 0) L.push(['X', 'New Cards']);
  if (state === 'cards' || state === 'tut') L.push(['LB', ''], ['RB', 'Page']);
  if (MENU_FROM.includes(state)) L.push(['START', 'Menu']);
  return L;
}
function drawPad() {
  if (!pad) return;
  ctx.setTransform(scale, 0, 0, scale, offX, offY);
  // the highlight
  if (padActive && !aiming() && state !== 'jackpot') {
    const f = padCurrent(padTargets());
    if (f) {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 160), m = 8;
      rrect(f.x - m, f.y - m, f.w + 2 * m, f.h + 2 * m, Math.min(30, (f.h + 2 * m) / 2));
      ctx.lineWidth = 5 + pulse * 2; ctx.strokeStyle = C.gold; ctx.shadowColor = C.gold; ctx.shadowBlur = 18; ctx.stroke(); ctx.shadowBlur = 0;
    }
  }
  // the hints at the bottom
  const L = padHintList(), gap = 28;
  if (!L.length) return;
  sizedAlready = true; ctx.font = `800 22px ${FONT}`;
  let w = 0; for (const [k, label] of L) w += (PAD_COLORS[k] ? 34 : k === 'STICK' ? 34 : 52) + (label ? 10 + ctx.measureText(label).width : 0) + gap;
  w -= gap;
  const y = H - 34, x0 = CX - w / 2;
  rrect(x0 - 22, y - 24, w + 44, 48, 24); ctx.fillStyle = 'rgba(3,10,18,0.88)'; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(180,240,255,0.3)'; ctx.stroke();
  let x = x0;
  for (const [k, label] of L) {
    x += padGlyph(k, x, y);
    if (label) { x += 10; ctx.font = `800 22px ${FONT}`; text(label, x, y + 1, 22, '#ffffff', 'left', '800'); x += ctx.measureText(label).width; }
    x += gap;
  }
  sizedAlready = false;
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
  const dt = Math.max(0, Math.min(0.05, (now - prev) / 1000)); prev = Math.max(prev, now);   // never backwards
  if (portrait()) { drawTurnPhone(now / 1000); placeNameBox(); return; }   // the game waits while the phone is upright
  pollPad(dt);
  update(dt);
  if (!layers || layers.w !== cv.width || layers.h !== cv.height) buildLayers();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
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
  btns = [];
  drawLeft();
  drawRight();
  btnsScreen = btns.length;   // the buttons from here on are the ones on top (a controller only moves between these)
  drawScreens();
  drawGems();
  drawPad();
  placeNameBox();
}
slots = makeSlots();
requestAnimationFrame(frame);
