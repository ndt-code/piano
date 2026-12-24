import { midiToFreq } from './musicTheory.js';

/**
 * Web Audio Polyphonic Piano Engine + Reverb + Analyser + Metronome
 */
export class PianoAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.analyser = null;
    this.dryGain = null;
    this.wetGain = null;
    this.convolver = null;

    this.instrument = 'grand';
    this.a4Freq = 440;
    this.volume = 0.8;
    this.reverbAmount = 0.25;
    this.sustain = false;

    this.activeVoices = new Map(); // midi -> { stop: fn, sustained: bool }
    this.sustainedMidis = new Set();
    this.freqData = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.2;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.78;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

      this.dryGain = this.ctx.createGain();
      this.wetGain = this.ctx.createGain();
      this.convolver = this.ctx.createConvolver();
      this.convolver.buffer = this._createImpulseResponse(1.8, 2.6);

      this._updateReverbMix();

      this.dryGain.connect(this.compressor);
      this.wetGain.connect(this.convolver);
      this.convolver.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  _createImpulseResponse(duration, decay) {
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = this.ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return impulse;
  }

  _updateReverbMix() {
    if (!this.dryGain || !this.wetGain) return;
    this.dryGain.gain.value = 1 - this.reverbAmount * 0.35;
    this.wetGain.gain.value = this.reverbAmount * 0.65;
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setReverb(val) {
    this.reverbAmount = Math.max(0, Math.min(1, val));
    this._updateReverbMix();
  }

  setInstrument(name) {
    this.instrument = name;
  }

  setA4Freq(hz) {
    this.a4Freq = hz;
  }

  setSustain(enabled) {
    this.sustain = enabled;
    if (!enabled) {
      for (const midi of [...this.sustainedMidis]) {
        this.sustainedMidis.delete(midi);
        this._releaseVoice(midi);
      }
    }
  }

  noteOn(midi, velocity = 0.85) {
    this.ensureContext();
    if (this.activeVoices.has(midi)) {
      this._releaseVoice(midi, true);
    }
    this.sustainedMidis.delete(midi);

    const freq = midiToFreq(midi, this.a4Freq);
    const now = this.ctx.currentTime;
    const voice = this._buildVoice(freq, velocity, now, midi);
    this.activeVoices.set(midi, voice);
    return freq;
  }

  noteOff(midi) {
    if (!this.activeVoices.has(midi)) return;
    if (this.sustain) {
      this.sustainedMidis.add(midi);
      return;
    }
    this._releaseVoice(midi, false);
  }

  stopAll() {
    this.sustainedMidis.clear();
    for (const midi of [...this.activeVoices.keys()]) {
      this._releaseVoice(midi, true);
    }
  }

  _releaseVoice(midi, immediate = false) {
    const voice = this.activeVoices.get(midi);
    if (!voice) return;
    this.activeVoices.delete(midi);
    voice.release(immediate);
  }

  _buildVoice(freq, velocity, now, midi) {
    const outGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const oscs = [];

    const velGain = Math.max(0.15, Math.min(1, velocity)) * 0.36;
    // Higher notes decay faster naturally on acoustic piano
    const pitchDecayFactor = Math.max(0.45, Math.min(1.4, 60 / Math.max(24, midi)));

    if (this.instrument === 'grand') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(12000, freq * 7.5), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(350, freq * 2.2), now + 1.1 * pitchDecayFactor);

      const partials = [
        { mult: 1, type: 'triangle', gain: 1.0 },
        { mult: 2, type: 'sine', gain: 0.42 },
        { mult: 3, type: 'sine', gain: 0.18 },
        { mult: 4, type: 'sine', gain: 0.08 },
      ];

      partials.forEach((p, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = p.type;
        osc.frequency.setValueAtTime(freq * p.mult, now);
        // Subtle detune on upper harmonics for warmth
        if (idx > 0) osc.detune.setValueAtTime((idx % 2 === 0 ? 1 : -1) * 2.5, now);
        g.gain.setValueAtTime(p.gain, now);
        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        oscs.push(osc);
      });

      outGain.gain.setValueAtTime(0.0001, now);
      outGain.gain.linearRampToValueAtTime(velGain, now + 0.008);
      outGain.gain.exponentialRampToValueAtTime(velGain * 0.45, now + 0.25);
      outGain.gain.exponentialRampToValueAtTime(0.0008, now + 3.4 * pitchDecayFactor);
    } else if (this.instrument === 'epiano') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(9000, freq * 6), now);

      const osc1 = this.ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, now);

      const osc2 = this.ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 2, now);
      const g2 = this.ctx.createGain();
      g2.gain.setValueAtTime(0.28, now);
      g2.gain.exponentialRampToValueAtTime(0.02, now + 0.35);

      osc1.connect(filter);
      osc2.connect(g2);
      g2.connect(filter);
      osc1.start(now);
      osc2.start(now);
      oscs.push(osc1, osc2);

      outGain.gain.setValueAtTime(0.0001, now);
      outGain.gain.linearRampToValueAtTime(velGain * 0.9, now + 0.01);
      outGain.gain.exponentialRampToValueAtTime(0.001, now + 2.8 * pitchDecayFactor);
    } else if (this.instrument === 'synth') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(7500, freq * 4.5), now);
      filter.Q.value = 1.8;

      [-6, 6].forEach((det) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime(det, now);
        osc.connect(filter);
        osc.start(now);
        oscs.push(osc);
      });

      outGain.gain.setValueAtTime(0.0001, now);
      outGain.gain.linearRampToValueAtTime(velGain * 0.55, now + 0.045);
      outGain.gain.setValueAtTime(velGain * 0.45, now + 0.25);
    } else {
      // Music box
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(180, now);

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(filter);
      osc.start(now);
      oscs.push(osc);

      outGain.gain.setValueAtTime(0.0001, now);
      outGain.gain.linearRampToValueAtTime(velGain * 0.85, now + 0.004);
      outGain.gain.exponentialRampToValueAtTime(0.0008, now + 1.6);
    }

    filter.connect(outGain);
    outGain.connect(this.dryGain);
    outGain.connect(this.wetGain);

    let released = false;
    return {
      release: (immediate) => {
        if (released) return;
        released = true;
        const t = this.ctx.currentTime;
        const relTime = immediate ? 0.04 : this.instrument === 'synth' ? 0.35 : 0.22;
        outGain.gain.cancelScheduledValues(t);
        outGain.gain.setValueAtTime(Math.max(outGain.gain.value, 0.0001), t);
        outGain.gain.exponentialRampToValueAtTime(0.0001, t + relTime);
        setTimeout(() => {
          oscs.forEach((o) => {
            try { o.stop(); o.disconnect(); } catch (_) {}
          });
          try { filter.disconnect(); outGain.disconnect(); } catch (_) {}
        }, (relTime + 0.05) * 1000);
      },
    };
  }

  playMetronomeClick(isAccent = false) {
    this.ensureContext();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isAccent ? 1320 : 880, now);
    gain.gain.setValueAtTime(isAccent ? 0.28 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  getFrequencyData() {
    if (!this.analyser || !this.freqData) return null;
    this.analyser.getByteFrequencyData(this.freqData);
    return this.freqData;
  }
}
