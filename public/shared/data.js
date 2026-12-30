// Data yang dipakai bersama oleh server (Node) dan client (browser).
export const GAME_NAME = 'Ricuh Royale';
export const MAX_PLAYERS = 15;
export const MIN_PLAYERS = 2;
export const TILE_DELAY = 650; // ms sebelum lantai runtuh setelah diinjak

export const COLORS = [
  '#ff5fa2', '#ffd23f', '#3ec1ff', '#6fe36b', '#a66bff', '#ff8c3a',
  '#ffffff', '#33334a', '#ff4d4d', '#3dffd8', '#ffa6d5', '#8a5a3c',
  '#5b6cff', '#c8ff3d', '#ffb37a', '#1fa37a',
];
export const SKIN = '#ffd9b8';

export const PATTERNS = [
  { id: 'none', name: 'Polos' },
  { id: 'stripes', name: 'Garis' },
  { id: 'dots', name: 'Totol' },
  { id: 'half', name: 'Dua Warna' },
  { id: 'zigzag', name: 'Zigzag' },
  { id: 'stars', name: 'Bintang' },
  { id: 'belly', name: 'Perut' },
  { id: 'check', name: 'Kotak' },
];

export const EYES = [
  { id: 'normal', name: 'Normal' },
  { id: 'cute', name: 'Imut' },
  { id: 'happy', name: 'Senang' },
  { id: 'sleepy', name: 'Ngantuk' },
  { id: 'angry', name: 'Galak' },
  { id: 'wink', name: 'Kedip' },
];

export const HATS = [
  { id: 'none', name: 'Tanpa Topi' },
  { id: 'cap', name: 'Topi Pet' },
  { id: 'beanie', name: 'Kupluk' },
  { id: 'cat', name: 'Kuping Kucing' },
  { id: 'bunny', name: 'Kuping Kelinci' },
  { id: 'propeller', name: 'Baling-baling' },
  { id: 'cowboy', name: 'Koboi' },
  { id: 'tophat', name: 'Topi Tinggi' },
  { id: 'chef', name: 'Topi Koki' },
  { id: 'halo', name: 'Halo' },
  { id: 'horns', name: 'Tanduk' },
  { id: 'flower', name: 'Bunga' },
];

export const EXTRAS = [
  { id: 'none', name: 'Tanpa Aksesoris' },
  { id: 'glasses', name: 'Kacamata' },
  { id: 'shades', name: 'Kacamata Hitam' },
  { id: 'mustache', name: 'Kumis' },
  { id: 'blush', name: 'Pipi Merah' },
  { id: 'scarf', name: 'Syal' },
  { id: 'cape', name: 'Jubah' },
  { id: 'bowtie', name: 'Dasi Kupu' },
];

// Set cosplay khusus admin (gaya karakter anime, dibuat dari bentuk dasar).
export const COSTUMES = [
  { id: 'none', name: 'Tanpa Cosplay' },
  { id: 'shinobi', name: 'Shinobi Oranye', admin: true },
  { id: 'aura', name: 'Petarung Aura Emas', admin: true },
  { id: 'haori', name: 'Pendekar Haori', admin: true },
  { id: 'pirate', name: 'Kapten Topi Jerami', admin: true },
  { id: 'blindfold', name: 'Guru Penutup Mata', admin: true },
  { id: 'sailor', name: 'Pelaut Bulan', admin: true },
  { id: 'reaper', name: 'Pendekar Jubah Hitam', admin: true },
];

export const EMOTES = ['👋', '😂', '😡', '❤️'];

export const DEFAULT_LOOK = {
  color: 0, color2: 1, pattern: 'none', eyes: 'normal', hat: 'none', extra: 'none', costume: 'none',
};

export const ROUNDS = {
  race_a: { type: 'race', name: 'Bukit Ricuh', desc: 'Lewati palang putar, bandul, dan bola gelinding. Capai garis finish!', time: 150 },
  race_b: { type: 'race', name: 'Jembatan Goyang', desc: 'Piringan berputar, papan jungkat-jungkit, dan palu raksasa. Capai garis finish!', time: 150 },
  survival: { type: 'survival', name: 'Sapu Maut', desc: 'Lompati palang bawah, DIVE di bawah palang atas. Jangan sampai jatuh!', time: 70 },
  final: { type: 'final', name: 'Lantai Runtuh', desc: 'Lantai runtuh setelah diinjak. Jadilah yang terakhir bertahan!', time: 180 },
};
export const TYPE_LABEL = { race: 'BALAPAN', survival: 'BERTAHAN', final: 'FINAL' };

export const FINAL_LAYERS = 3;
export const FINAL_RINGS = 4;
export const FINAL_TILES_PER_LAYER = 3 * FINAL_RINGS * (FINAL_RINGS + 1) + 1; // 61
export const FINAL_TILE_COUNT = FINAL_LAYERS * FINAL_TILES_PER_LAYER;

export function sanitizeName(n) {
  if (typeof n !== 'string') return 'Pemain';
  const s = n.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
  return s || 'Pemain';
}

export function sanitizeLook(l, isAdmin) {
  const L = { ...DEFAULT_LOOK };
  if (!l || typeof l !== 'object') return L;
  const ci = (v) => Number.isInteger(v) && v >= 0 && v < COLORS.length;
  if (ci(l.color)) L.color = l.color;
  if (ci(l.color2)) L.color2 = l.color2;
  const has = (list, v) => list.some((x) => x.id === v);
  if (has(PATTERNS, l.pattern)) L.pattern = l.pattern;
  if (has(EYES, l.eyes)) L.eyes = l.eyes;
  if (has(HATS, l.hat)) L.hat = l.hat;
  if (has(EXTRAS, l.extra)) L.extra = l.extra;
  const c = COSTUMES.find((x) => x.id === l.costume);
  if (c && (!c.admin || isAdmin)) L.costume = c.id;
  return L;
}
