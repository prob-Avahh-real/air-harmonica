/**
 * Diatonic harmonica — Richter blow/draw, bend limits, chord voicings.
 */

const NOTE_HZ = {
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  'F#3': 185.0,
  G3: 196.0,
  A3: 220.0,
  'A#3': 233.08,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  'F#4': 369.99,
  G4: 392.0,
  A4: 440.0,
  'A#4': 466.16,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  'F#5': 739.99,
  G5: 783.99,
  A5: 880.0,
  'A#5': 932.33,
  B5: 987.77,
  C6: 1046.5,
  D6: 1174.66,
  E6: 1318.51,
  F6: 1396.91,
  'F#6': 1479.98,
  G6: 1567.98,
  A6: 1760.0,
  B6: 1975.53,
  C7: 2093.0,
};

const TONIC_OFFSET = { C: 0, G: 7, A: 9 };

/** Richter C-harp: hole 1–10 → { blow, draw } */
const RICHTER_C = [
  { blow: 'C4', draw: 'D4' },
  { blow: 'E4', draw: 'G4' },
  { blow: 'G4', draw: 'B4' },
  { blow: 'C5', draw: 'D5' },
  { blow: 'E5', draw: 'F5' },
  { blow: 'G5', draw: 'A5' },
  { blow: 'C6', draw: 'B5' },
  { blow: 'E6', draw: 'D6' },
  { blow: 'G6', draw: 'F6' },
  { blow: 'C7', draw: 'A6' },
];

/**
 * Max bend depth in semitones (classic diatonic).
 * Draw 1–6 bend down; blow 8–10 bend down.
 */
const BEND_MAX = {
  blow: [0, 0, 0, 0, 0, 0, 0, 1, 1, 1],
  draw: [2, 3, 3.5, 1, 1, 1, 0, 0, 0, 0],
};

export const HOLE_COUNT = 10;

export const KEYS = [
  {
    id: 'c',
    label: 'C 调',
    color: '#5ec4c8',
    tonic: 'C',
    profile: {
      brightness: 1.05,
      reedDetune: 4.5,
      noise: 0.08,
      vibratoHz: 4.8,
      vibratoDepth: 3.5,
      formant: 980,
    },
  },
  {
    id: 'g',
    label: 'G 调',
    color: '#6eb87a',
    tonic: 'G',
    profile: {
      brightness: 1.0,
      reedDetune: 5,
      noise: 0.09,
      vibratoHz: 4.5,
      vibratoDepth: 4,
      formant: 920,
    },
  },
  {
    id: 'a',
    label: 'A 调',
    color: '#d4a24a',
    tonic: 'A',
    profile: {
      brightness: 1.1,
      reedDetune: 4.2,
      noise: 0.07,
      vibratoHz: 5.0,
      vibratoDepth: 3.2,
      formant: 1050,
    },
  },
  {
    id: 'blues',
    label: '蓝调',
    color: '#c45c6a',
    tonic: 'C',
    profile: {
      brightness: 0.92,
      reedDetune: 7.5,
      noise: 0.14,
      vibratoHz: 5.6,
      vibratoDepth: 5.5,
      formant: 780,
    },
  },
];

const NOTE_ORDER = [
  'C3', 'C#3', 'D3', 'D#3', 'E3', 'F3', 'F#3', 'G3', 'G#3', 'A3', 'A#3', 'B3',
  'C4', 'C#4', 'D4', 'D#4', 'E4', 'F4', 'F#4', 'G4', 'G#4', 'A4', 'A#4', 'B4',
  'C5', 'C#5', 'D5', 'D#5', 'E5', 'F5', 'F#5', 'G5', 'G#5', 'A5', 'A#5', 'B5',
  'C6', 'C#6', 'D6', 'D#6', 'E6', 'F6', 'F#6', 'G6', 'G#6', 'A6', 'A#6', 'B6',
  'C7',
];

function transposeNote(name, semitones) {
  if (!semitones) return name;
  const i = NOTE_ORDER.indexOf(name);
  if (i < 0) return name;
  const j = Math.max(0, Math.min(NOTE_ORDER.length - 1, i + semitones));
  return NOTE_ORDER[j];
}

export function resolveHz(name) {
  if (NOTE_HZ[name] != null) return NOTE_HZ[name];
  const i = NOTE_ORDER.indexOf(name);
  if (i < 0) return 440;
  const c4 = NOTE_ORDER.indexOf('C4');
  return 261.63 * Math.pow(2, (i - c4) / 12);
}

export function keyByIndex(i) {
  const n = KEYS.length;
  return KEYS[((i % n) + n) % n];
}

export function wrap(i, n) {
  return ((i % n) + n) % n;
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** Continuous mouth position 0..9 → primary hole index */
export function mouthToHole(mouthPos) {
  return clamp(Math.round(mouthPos), 0, HOLE_COUNT - 1);
}

/**
 * @param {{ tonic: string }} key
 * @param {number} holeIndex 0–9
 * @param {'blow'|'draw'} breath
 * @param {number} [bendAmount] 0–1 of max bend for that hole
 */
export function holeNote(key, holeIndex, breath, bendAmount = 0) {
  const n = HOLE_COUNT;
  const i = ((holeIndex % n) + n) % n;
  const base = RICHTER_C[i];
  const offset = TONIC_OFFSET[key.tonic] ?? 0;
  const name = transposeNote(base[breath], offset);
  const maxBend = BEND_MAX[breath][i] || 0;
  const bend = clamp(bendAmount, 0, 1) * maxBend;
  const hz = resolveHz(name) * Math.pow(2, -bend / 12);
  return {
    index: i,
    hole: i + 1,
    breath,
    name,
    hz,
    bendSemitones: bend,
    maxBend,
    bendable: maxBend > 0,
  };
}

/**
 * Embouchure: single hole, or ±1 neighbors for lip-blocked chord.
 * @returns {{ index: number, gain: number }[]}
 */
export function embouchureHoles(primaryIndex, chord) {
  const i = clamp(primaryIndex, 0, HOLE_COUNT - 1);
  if (!chord) return [{ index: i, gain: 1 }];
  const out = [{ index: i, gain: 1 }];
  if (i > 0) out.unshift({ index: i - 1, gain: 0.55 });
  if (i < HOLE_COUNT - 1) out.push({ index: i + 1, gain: 0.55 });
  return out;
}

/**
 * Map excess breath pressure → bend 0–1.
 * Soft play = no bend; hard draw/blow past ~0.72 starts bending.
 */
export function breathToBend(intensity, holeIndex, breath) {
  const maxBend = BEND_MAX[breath][holeIndex] || 0;
  if (maxBend <= 0) return 0;
  const t = (intensity - 0.72) / 0.53;
  return clamp(t, 0, 1);
}

export function bendMaxFor(holeIndex, breath) {
  return BEND_MAX[breath][holeIndex] || 0;
}
