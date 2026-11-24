import {
  KEYS,
  HOLE_COUNT,
  holeNote,
  wrap,
  clamp,
  mouthToHole,
  embouchureHoles,
  breathToBend,
} from './holes.js';
import { AudioEngine } from './audio-engine.js';
import { WearableInput } from './wearable-input.js';
import { BreathInput } from './breath-input.js';

const $ = (id) => document.getElementById(id);

const audio = new AudioEngine();
const state = {
  keyIndex: 0,
  mouthPos: 3,
  breath: null, // 'blow' | 'draw' | null
  intensity: 0,
  bend: 0,
  chord: false,
  muted: false,
  playing: false,
  touchBreath: false,
  /** When mic is on, tilt only supplies direction; mic supplies intensity. */
  micDriving: false,
  lastTiltDir: 'blow',
};

let lastToastHole = -1;
let lastRenderAt = 0;

function currentKey() {
  return KEYS[state.keyIndex];
}

function primaryHole() {
  return mouthToHole(state.mouthPos);
}

function soundingNotes() {
  if (!state.breath || state.intensity < 0.2) return [];
  const key = currentKey();
  const primary = primaryHole();
  const bend = breathToBend(state.intensity, primary, state.breath);
  state.bend = bend;
  return embouchureHoles(primary, state.chord).map(({ index, gain }) => {
    const n = holeNote(key, index, state.breath, index === primary ? bend : bend * 0.35);
    return { hz: n.hz, gain, hole: n.hole, name: n.name, bend: n.bendSemitones };
  });
}

function currentLabel() {
  const key = currentKey();
  const primary = primaryHole();
  const bend = state.breath ? breathToBend(state.intensity, primary, state.breath) : 0;
  return holeNote(key, primary, state.breath || 'blow', bend);
}

function showToast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 1000);
}

function haptic(ms = 12) {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch {
    /* ignore */
  }
}

function applyKeyTheme() {
  const key = currentKey();
  document.documentElement.style.setProperty('--kit', key.color);
  audio.setProfile(key.profile);
}

function render(force = false) {
  const now = Date.now();
  if (!force && now - lastRenderAt < 40) return;
  lastRenderAt = now;

  const key = currentKey();
  const hole = currentLabel();
  const primary = primaryHole();
  applyKeyTheme();

  $('key-name').textContent = key.label;
  let name = hole.name;
  if (state.breath && hole.bendSemitones > 0.15) {
    name += `♭${hole.bendSemitones.toFixed(1)}`;
  }
  $('note-name').textContent = state.breath ? name : '—';
  const breathLabel = state.breath === 'blow' ? '吹' : state.breath === 'draw' ? '吸' : '静息';
  const chordLabel = state.chord ? ' · 和弦' : '';
  const micLabel = breath.enabled ? ' · 真吹' : '';
  $('note-hint').textContent = `${primary + 1} 孔 · ${breathLabel}${chordLabel}${micLabel}`;

  const cursor = $('mouth-cursor');
  if (cursor) {
    const pct = (state.mouthPos / 9) * 100;
    cursor.style.left = `calc(${pct}% * 0.82 + 9%)`;
  }

  const meter = $('breath-meter');
  if (meter) {
    const mag = state.breath ? state.intensity : 0;
    meter.style.setProperty('--mag', String(mag));
    meter.dataset.dir = state.breath || 'idle';
  }

  const grid = $('hole-grid');
  grid.innerHTML = Array.from({ length: HOLE_COUNT }, (_, i) => {
    const blow = holeNote(key, i, 'blow');
    const draw = holeNote(key, i, 'draw');
    const active = i === primary;
    const chordLit = state.chord && state.playing && Math.abs(i - primary) <= 1;
    return `
    <button type="button" class="hole-btn ${active ? 'active' : ''} ${chordLit ? 'chord' : ''} ${active && state.playing ? 'sounding' : ''}" data-i="${i}">
      <span class="hole-num">${i + 1}</span>
      <span class="hole-blow">${blow.name.replace(/\d/g, '')}</span>
      <span class="hole-draw">${draw.name.replace(/\d/g, '')}</span>
    </button>`;
  }).join('');

  const tabs = $('key-tabs');
  tabs.innerHTML = KEYS.map(
    (k, i) => `
    <button type="button" class="key-tab ${i === state.keyIndex ? 'active' : ''}" data-i="${i}">
      ${k.label}
    </button>`
  ).join('');

  $('mute-btn').classList.toggle('on', state.muted);
  $('mute-btn').textContent = state.muted ? '已静音' : '静音';
  $('chord-btn').classList.toggle('on', state.chord);
  $('chord-btn').textContent = state.chord ? '宽嘴 · 开' : '宽嘴';

  $('blow-btn').classList.toggle('on', state.playing && state.breath === 'blow');
  $('draw-btn').classList.toggle('on', state.playing && state.breath === 'draw');

  const visual = $('harp-visual');
  visual.classList.toggle('playing', state.playing);
  visual.classList.toggle('draw', state.breath === 'draw');
  visual.dataset.hole = String(primary + 1);

  document.querySelectorAll('.harp-slot').forEach((el, i) => {
    const lit = i === primary || (state.chord && state.playing && Math.abs(i - primary) <= 1);
    el.classList.toggle('lit', lit);
  });
}

async function applySound() {
  await audio.ensure();
  const notes = soundingNotes();
  if (!notes.length) {
    audio.stop();
    state.playing = false;
    render();
    return;
  }
  await audio.setBreath(notes, {
    breath: state.intensity,
    draw: state.breath === 'draw',
  });
  state.playing = audio.isPlaying();
  const primary = primaryHole();
  if (primary !== lastToastHole && state.playing) {
    lastToastHole = primary;
    const n = notes.find((x) => x.hole === primary + 1) || notes[0];
    showToast(`${n.hole}孔 · ${state.breath === 'blow' ? '吹' : '吸'} ${n.name}`);
    haptic(10);
  }
  render();
}

function stopBreath() {
  state.breath = null;
  state.intensity = 0;
  state.bend = 0;
  state.touchBreath = false;
  state.micDriving = false;
  lastToastHole = -1;
  audio.stop();
  state.playing = false;
  render(true);
}

function setMouth(pos) {
  const next = clamp(pos, 0, 9);
  const prevHole = primaryHole();
  state.mouthPos = next;
  if (mouthToHole(next) !== prevHole && state.playing) {
    applySound();
  } else {
    render();
  }
}

function setBreath(dir, intensity) {
  state.breath = dir;
  state.lastTiltDir = dir;
  state.intensity = clamp(intensity, 0.2, 1.25);
  applySound();
}

function setMuted(muted) {
  state.muted = muted;
  audio.setMuted(muted);
  if (muted) stopBreath();
  else render(true);
  showToast(muted ? '已静音' : '取消静音');
}

function selectKey(i) {
  state.keyIndex = wrap(i, KEYS.length);
  applyKeyTheme();
  if (state.playing) applySound();
  else render(true);
  showToast(`调 · ${currentKey().label}`);
}

function toggleChord() {
  state.chord = !state.chord;
  if (state.playing) applySound();
  else render(true);
  showToast(state.chord ? '宽嘴 · 三孔和弦' : '单孔');
  haptic(14);
}

function handleGesture(gesture, detail) {
  switch (gesture) {
    case 'mouth':
      if (detail && typeof detail.mouthPos === 'number') {
        if (!state.touchBreath) setMouth(detail.mouthPos);
      }
      break;
    case 'breath':
      if (detail?.dir) {
        if (typeof detail.mouthPos === 'number' && !state.touchBreath) {
          state.mouthPos = clamp(detail.mouthPos, 0, 9);
        }
        state.lastTiltDir = detail.dir;
        // Mic AND-gate: tilt only sets direction while mic drives intensity
        if (breath.enabled && !state.touchBreath) {
          if (state.micDriving) {
            setBreath(detail.dir, state.intensity);
          } else {
            state.breath = detail.dir;
            render();
          }
          break;
        }
        setBreath(detail.dir, detail.intensity ?? 0.85);
      }
      break;
    case 'breath_off':
      if (!state.touchBreath && !state.micDriving) stopBreath();
      else if (!state.touchBreath && breath.enabled) {
        // Keep dir memory but silence until mic resumes
        state.breath = null;
        state.intensity = 0;
        audio.stop();
        state.playing = false;
        render(true);
      }
      break;
    case 'tongue_stop':
      stopBreath();
      haptic(8);
      break;
    case 'wah':
      audio.setWah(detail?.amount ?? 0);
      break;
    case 'toggle_mute':
      setMuted(!state.muted);
      break;
    case 'prev_key':
      selectKey(state.keyIndex - 1);
      break;
    case 'next_key':
      selectKey(state.keyIndex + 1);
      break;
    default:
      break;
  }
}

const wearable = new WearableInput({
  onGesture: handleGesture,
  onBadge: (kind, text, active) => {
    const el = $(`${kind}-badge`);
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('active', active);
  },
});

const breath = new BreathInput({
  onBreath: ({ intensity }) => {
    if (state.touchBreath || state.muted) return;
    state.micDriving = true;
    const dir = state.lastTiltDir || 'blow';
    // AND-gate with tilt direction: if wearable just cleared breath dir, stay silent
    // Allow mic-only blow using last known dir so true blow works without holding tilt
    setBreath(dir, intensity);
  },
  onBreathOff: () => {
    if (state.touchBreath) return;
    state.micDriving = false;
    stopBreath();
  },
  onStatus: (text, active) => {
    const el = $('mic-badge');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('active', active);
  },
});

function bindBreathPad(btn, dir) {
  const start = (e) => {
    e.preventDefault();
    btn.setPointerCapture?.(e.pointerId);
    state.touchBreath = true;
    state.breath = dir;
    const rect = btn.getBoundingClientRect();
    const t = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    const intensity = 0.45 + t * 0.8;
    setBreath(dir, intensity);
  };
  const move = (e) => {
    if (!state.touchBreath || state.breath !== dir) return;
    const rect = btn.getBoundingClientRect();
    const t = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    setBreath(dir, 0.45 + t * 0.8);
  };
  const stop = (e) => {
    e.preventDefault();
    if (state.touchBreath && state.breath === dir) stopBreath();
  };
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointermove', move);
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointercancel', stop);
  btn.addEventListener('pointerleave', (e) => {
    if (e.buttons === 0) stop(e);
  });
}

function bindMouthStrip() {
  const strip = $('harp-visual');
  if (!strip) return;
  let dragging = false;

  const posFromEvent = (e) => {
    const rect = strip.getBoundingClientRect();
    const x = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    return clamp((x - 0.09) / 0.82, 0, 1) * 9;
  };

  strip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dragging = true;
    strip.setPointerCapture?.(e.pointerId);
    setMouth(posFromEvent(e));
    if (state.playing) applySound();
  });
  strip.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    setMouth(posFromEvent(e));
    if (state.playing) applySound();
  });
  const end = () => {
    dragging = false;
  };
  strip.addEventListener('pointerup', end);
  strip.addEventListener('pointercancel', end);
}

function bindHoleGridSlide() {
  const grid = $('hole-grid');
  let dragging = false;
  grid.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('.hole-btn');
    if (!btn) return;
    dragging = true;
    grid.setPointerCapture?.(e.pointerId);
    setMouth(Number(btn.dataset.i));
    if (state.playing) applySound();
  });
  grid.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const btn = el?.closest?.('.hole-btn');
    if (btn) {
      setMouth(Number(btn.dataset.i));
      if (state.playing) applySound();
    }
  });
  const end = () => {
    dragging = false;
  };
  grid.addEventListener('pointerup', end);
  grid.addEventListener('pointercancel', end);
}

function bindUi() {
  $('key-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.key-tab');
    if (!btn) return;
    selectKey(Number(btn.dataset.i));
  });

  bindBreathPad($('blow-btn'), 'blow');
  bindBreathPad($('draw-btn'), 'draw');
  bindMouthStrip();
  bindHoleGridSlide();

  $('chord-btn').addEventListener('click', () => toggleChord());
  $('mute-btn').addEventListener('click', () => setMuted(!state.muted));
  $('calibrate-btn')?.addEventListener('click', () => {
    wearable.neutralBeta = null;
    showToast('已重新校准静息角');
  });

  $('mic-badge')?.addEventListener('click', async () => {
    if (breath.enabled) {
      breath.stop();
      showToast('已关闭真吹，改用倾斜模拟');
      return;
    }
    const ok = await breath.start();
    showToast(ok ? '真吹已开：气流控强弱，倾斜定吹吸' : '无法开启麦克风');
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setMouth(state.mouthPos - 1);
      if (state.playing) applySound();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setMouth(state.mouthPos + 1);
      if (state.playing) applySound();
    } else if (e.key === 'ArrowUp' && !e.repeat) {
      e.preventDefault();
      state.touchBreath = true;
      setBreath('blow', e.shiftKey ? 1.15 : 0.85);
    } else if (e.key === 'ArrowDown' && !e.repeat) {
      e.preventDefault();
      state.touchBreath = true;
      setBreath('draw', e.shiftKey ? 1.15 : 0.85);
    } else if (e.key === 'c' || e.key === 'C') toggleChord();
    else if (e.key === '[' || e.key === '{') selectKey(state.keyIndex - 1);
    else if (e.key === ']' || e.key === '}') selectKey(state.keyIndex + 1);
    else if (e.key === 'm' || e.key === 'M') setMuted(!state.muted);
    else if (e.key === '0') {
      setMouth(9);
      if (state.playing) applySound();
    } else if (e.key >= '1' && e.key <= '9') {
      setMouth(Number(e.key) - 1);
      if (state.playing) applySound();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      stopBreath();
    }
  });
}

render(true);
bindUi();
wearable.setupRing();
wearable.setupCane();

document.body.addEventListener(
  'pointerdown',
  () => {
    audio.ensure();
  },
  { once: true }
);
