/**
 * Web Audio harmonica — dual reed, multi-hole chord, bend, hand-wah.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.wah = null;
    this.muted = false;
    this.profile = null;
    this.playing = false;
    this.voices = [];
    this.noise = null;
    this.noiseGain = null;
    this.noiseFilter = null;
    this.lfo = null;
    this.breathGain = null;
  }

  async ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;

    // Hand-cup wah: lowpass swept by cane swing
    this.wah = this.ctx.createBiquadFilter();
    this.wah.type = 'lowpass';
    this.wah.frequency.value = 5200;
    this.wah.Q.value = 1.2;
    this.wah.connect(this.master);
    this.master.connect(this.ctx.destination);
  }

  setProfile(profile) {
    this.profile = profile;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
  }

  /** 0 = open hands, 1 = cupped (darker) */
  setWah(amount) {
    if (!this.wah || !this.ctx) return;
    const a = Math.max(0, Math.min(1, amount));
    const hz = 5200 - a * 3800;
    this.wah.frequency.setTargetAtTime(hz, this.ctx.currentTime, 0.05);
  }

  isPlaying() {
    return this.playing;
  }

  /**
   * Breath-driven play. Empty notes → stop.
   * @param {{ hz: number, gain?: number }[]} notes
   * @param {{ breath?: number, draw?: boolean }} opts
   */
  async setBreath(notes, opts = {}) {
    await this.ensure();
    if (this.muted || !notes || notes.length === 0) {
      this.stop();
      return;
    }

    const breath = Math.min(1.3, Math.max(0.2, opts.breath ?? 0.85));
    const draw = !!opts.draw;

    if (!this.playing) {
      this._start(notes, breath, draw);
      return;
    }

    this._update(notes, breath, draw);
  }

  stop() {
    if (!this.ctx || !this.playing) {
      this.playing = false;
      this._killVoices();
      return;
    }
    const now = this.ctx.currentTime;
    try {
      if (this.breathGain) {
        this.breathGain.gain.cancelScheduledValues(now);
        this.breathGain.gain.setTargetAtTime(0.0001, now, 0.03);
      }
      if (this.noiseGain) {
        this.noiseGain.gain.setTargetAtTime(0.0001, now, 0.02);
      }
      for (const v of this.voices) {
        for (const osc of v.oscs) osc.stop(now + 0.16);
      }
      if (this.lfo) this.lfo.stop(now + 0.16);
      if (this.noise) this.noise.stop(now + 0.16);
    } catch {
      /* already stopped */
    }
    this._killVoices();
    this.playing = false;
  }

  _killVoices() {
    this.voices = [];
    this.noise = null;
    this.noiseGain = null;
    this.noiseFilter = null;
    this.lfo = null;
    this.breathGain = null;
  }

  _start(notes, breath, draw) {
    const p = this.profile || {};
    const now = this.ctx.currentTime;
    const brightness = p.brightness ?? 1;
    const reedDetune = (p.reedDetune ?? 4.5) * (draw ? 1.15 : 1);
    const noiseAmt = (p.noise ?? 0.08) * (draw ? 1.25 : 1);
    const formant = (p.formant ?? 980) * brightness * (draw ? 0.88 : 1.05);
    const vibHz = p.vibratoHz ?? 4.8;
    const vibDepth = (p.vibratoDepth ?? 3.5) * breath * 0.6;

    const breathGain = this.ctx.createGain();
    breathGain.gain.setValueAtTime(0.0001, now);
    breathGain.gain.exponentialRampToValueAtTime(0.95 * breath, now + 0.02);
    breathGain.connect(this.wah);

    const formantFilter = this.ctx.createBiquadFilter();
    formantFilter.type = 'bandpass';
    formantFilter.frequency.value = formant;
    formantFilter.Q.value = 1.8;

    const bright = this.ctx.createBiquadFilter();
    bright.type = 'highshelf';
    bright.frequency.value = 2400;
    bright.gain.value = 3.2 * brightness * (draw ? 0.7 : 1);

    formantFilter.connect(bright);
    bright.connect(breathGain);

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = vibHz;
    lfoGain.gain.value = vibDepth;
    lfo.connect(lfoGain);
    lfo.start(now + 0.06);

    const voices = notes.map((n) => this._makeReed(n.hz, n.gain ?? 1, breath, draw, reedDetune, formantFilter, lfoGain, now));

    const noiseBuf = this._noiseBuffer(2);
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    const fund = notes[0].hz;
    noiseFilter.frequency.value = fund * (draw ? 1.6 : 2.4);
    noiseFilter.Q.value = 0.55;
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.exponentialRampToValueAtTime(noiseAmt * breath, now + 0.03);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.wah);
    noise.start(now);

    this.voices = voices;
    this.breathGain = breathGain;
    this.formantFilter = formantFilter;
    this.bright = bright;
    this.lfo = lfo;
    this.lfoGain = lfoGain;
    this.noise = noise;
    this.noiseGain = noiseGain;
    this.noiseFilter = noiseFilter;
    this.playing = true;
    this._draw = draw;
  }

  _makeReed(hz, gainMul, breath, draw, reedDetune, dest, lfoGain, now) {
    const oscs = [];
    const detunes = [-reedDetune, reedDetune * 0.85, 0];
    const types = ['sawtooth', 'sawtooth', 'square'];
    const levels = [0.4, 0.36, 0.1 * (draw ? 0.55 : 1)];

    detunes.forEach((cents, i) => {
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = types[i];
      osc.frequency.setValueAtTime(hz, now);
      osc.detune.setValueAtTime(cents, now);
      og.gain.value = levels[i] * breath * gainMul;
      osc.connect(og);
      og.connect(dest);
      if (i < 2) lfoGain.connect(osc.frequency);
      osc.start(now);
      oscs.push(osc);
    });

    return { oscs, hz, gainMul };
  }

  _update(notes, breath, draw) {
    const now = this.ctx.currentTime;
    const p = this.profile || {};

    // Rebuild if chord count changed
    if (notes.length !== this.voices.length) {
      this.stop();
      this._start(notes, breath, draw);
      return;
    }

    if (this.breathGain) {
      this.breathGain.gain.setTargetAtTime(0.95 * breath, now, 0.04);
    }

    notes.forEach((n, i) => {
      const v = this.voices[i];
      if (!v) return;
      for (const osc of v.oscs) {
        osc.frequency.cancelScheduledValues(now);
        osc.frequency.setTargetAtTime(Math.max(40, n.hz), now, 0.025);
      }
      v.hz = n.hz;
      v.gainMul = n.gain ?? 1;
    });

    if (this.noiseGain) {
      const noiseAmt = (p.noise ?? 0.08) * (draw ? 1.25 : 1);
      this.noiseGain.gain.setTargetAtTime(noiseAmt * breath, now, 0.04);
    }
    if (this.noiseFilter && notes[0]) {
      this.noiseFilter.frequency.setTargetAtTime(notes[0].hz * (draw ? 1.6 : 2.4), now, 0.04);
    }
    if (this.formantFilter) {
      const formant = (p.formant ?? 980) * (p.brightness ?? 1) * (draw ? 0.88 : 1.05);
      this.formantFilter.frequency.setTargetAtTime(formant, now, 0.05);
    }
    if (this.bright) {
      this.bright.gain.setTargetAtTime(3.2 * (p.brightness ?? 1) * (draw ? 0.7 : 1), now, 0.05);
    }
    this._draw = draw;
  }

  _noiseBuffer(duration) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }
}
