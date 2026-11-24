const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const BEND_MAX = {
  blow: [0, 0, 0, 0, 0, 0, 0, 1, 1, 1],
  draw: [2, 3, 3.5, 1, 1, 1, 0, 0, 0, 0],
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function mouthToHole(mouthPos) {
  return clamp(Math.round(mouthPos), 0, 9);
}

function breathToBend(intensity, holeIndex, breath) {
  const maxBend = BEND_MAX[breath][holeIndex] || 0;
  if (maxBend <= 0) return 0;
  return clamp((intensity - 0.72) / 0.53, 0, 1);
}

function embouchureHoles(primaryIndex, chord) {
  const i = clamp(primaryIndex, 0, 9);
  if (!chord) return [{ index: i, gain: 1 }];
  const out = [{ index: i, gain: 1 }];
  if (i > 0) out.unshift({ index: i - 1, gain: 0.55 });
  if (i < 9) out.push({ index: i + 1, gain: 0.55 });
  return out;
}

describe('air-harmonica realistic model', () => {
  it('maps continuous mouth to discrete holes', () => {
    assert.equal(mouthToHole(3.2), 3);
    assert.equal(mouthToHole(3.6), 4);
    assert.equal(mouthToHole(-1), 0);
    assert.equal(mouthToHole(99), 9);
  });

  it('only bends on classic bendable holes', () => {
    assert.equal(BEND_MAX.draw[1], 3);
    assert.equal(BEND_MAX.draw[6], 0);
    assert.equal(BEND_MAX.blow[7], 1);
    assert.equal(BEND_MAX.blow[3], 0);
  });

  it('bend starts only at high breath pressure', () => {
    assert.equal(breathToBend(0.5, 3, 'draw'), 0);
    assert.ok(breathToBend(1.0, 3, 'draw') > 0.4);
    assert.equal(breathToBend(1.2, 6, 'draw'), 0);
  });

  it('wide embouchure covers three holes', () => {
    assert.deepEqual(
      embouchureHoles(4, true).map((h) => h.index),
      [3, 4, 5]
    );
    assert.deepEqual(
      embouchureHoles(4, false).map((h) => h.index),
      [4]
    );
  });
});

describe('project scaffold', () => {
  it('protocol describes breath-as-sound model', () => {
    const p = path.join(__dirname, '..', '..', 'protocol', 'air-harmonica.json');
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    assert.equal(data.gestures.cane.tap.action, 'tongue_stop');
    assert.equal(data.gestures.cane.swing.action, 'hand_wah');
    assert.ok(data.gestures.ring_or_phone.tilt_forward_beta);
    assert.equal(data.bend_max_semitones.draw[2], 3.5);
    assert.equal(data.holes, 10);
  });
});
