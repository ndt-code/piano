import { midiToNoteName, isBlackKey } from './musicTheory.js';

// Diatonic step index from C0: C=0, D=1, E=2, F=3, G=4, A=5, B=6
const PC_TO_DIATONIC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];

export function midiToDiatonicStep(midi) {
  const octave = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  return octave * 7 + PC_TO_DIATONIC[pc];
}

// Reference steps:
// Middle C (C4 = midi 60) -> step = 4 * 7 + 0 = 28
// Treble bottom line E4 -> step 30, top line F5 -> step 38
// Bass top line A3 -> step 26, bottom line G2 -> step 18
const STEP_E4 = 30;
const STEP_A3 = 26;

export class GrandStaffController {
  constructor(canvas, audioEngine, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.audio = audioEngine;
    this.callbacks = callbacks; // onProgress, onTargetNotes, onStateChange

    this.song = null;
    this.notes = []; // enriched with { hit, autoPlayed, missed }
    this.isPlaying = false;
    this.waitMode = true;
    this.loop = false;
    this.speed = 1.0;
    this.useSolfege = false;

    this.currentBeat = -1.5; // slight lead-in
    this.lastFrameTime = 0;
    this.hitCount = 0;
    this.waitingForMidis = new Set();
    this.livePressedMidis = new Set();

    this.pixelsPerBeat = 95;
    this.playheadX = 118;

    this._resize();
    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(this.canvas);
    this._raf = requestAnimationFrame((t) => this._tick(t));
  }

  _resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(300, rect.width);
    this.height = Math.max(150, rect.height);
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.playheadX = this.width < 520 ? 84 : 124;
  }

  loadSong(song) {
    this.stop();
    this.song = song;
    this.notes = (song?.notes || []).map((n, idx) => ({
      ...n,
      id: idx,
      hit: false,
      autoPlayed: false,
    }));
    this.hitCount = 0;
    this.currentBeat = -1.5;
    this.waitingForMidis.clear();
    this._emitProgress();
    this._emitTargets();
  }

  play() {
    if (!this.song) return;
    if (this.currentBeat >= this._getSongEndBeat()) {
      this.resetNotes();
    }
    this.isPlaying = true;
    this.lastFrameTime = performance.now();
    this.callbacks.onStateChange?.(true);
  }

  pause() {
    this.isPlaying = false;
    this.callbacks.onStateChange?.(false);
  }

  stop() {
    this.isPlaying = false;
    this.resetNotes();
    this.callbacks.onStateChange?.(false);
  }

  resetNotes() {
    this.currentBeat = -1.5;
    this.hitCount = 0;
    this.waitingForMidis.clear();
    for (const n of this.notes) {
      n.hit = false;
      n.autoPlayed = false;
    }
    this._emitProgress();
    this._emitTargets();
  }

  setWaitMode(enabled) {
    this.waitMode = enabled;
    if (!enabled) {
      this.waitingForMidis.clear();
      this._emitTargets();
    }
  }

  setLoop(enabled) {
    this.loop = enabled;
  }

  setSpeed(speed) {
    this.speed = speed;
  }

  setSolfege(enabled) {
    this.useSolfege = enabled;
  }

  onUserNoteOn(midi) {
    this.livePressedMidis.add(midi);
    if (!this.song || this.notes.length === 0) return;

    // Check if this note matches any waiting or near-playhead unhit note
    const tolerance = this.waitMode ? 0.35 : 0.65;
    let matched = false;

    for (const n of this.notes) {
      if (n.hit) continue;
      if (n.midi === midi && Math.abs(n.time - this.currentBeat) <= tolerance) {
        n.hit = true;
        this.hitCount++;
        matched = true;
        break;
      }
    }

    if (matched && this.waitMode) {
      // Check if all notes at the current wait beat are now hit
      const stillWaiting = this.notes.some(
        (n) => !n.hit && Math.abs(n.time - this.currentBeat) <= 0.12
      );
      if (!stillWaiting) {
        this.waitingForMidis.clear();
        this.currentBeat += 0.05; // nudge forward past current beat
      } else {
        this.waitingForMidis.delete(midi);
      }
      this._emitTargets();
    }

    if (matched) {
      this._emitProgress();
    }
  }

  onUserNoteOff(midi) {
    this.livePressedMidis.delete(midi);
  }

  _getSongEndBeat() {
    if (!this.notes.length) return 0;
    const last = this.notes[this.notes.length - 1];
    return last.time + last.duration + 1;
  }

  _emitProgress() {
    this.callbacks.onProgress?.(this.hitCount, this.notes.length);
  }

  _emitTargets() {
    this.callbacks.onTargetNotes?.(new Set(this.waitingForMidis));
  }

  _tick(now) {
    const dt = Math.min(0.05, (now - (this.lastFrameTime || now)) / 1000);
    this.lastFrameTime = now;

    if (this.isPlaying && this.song) {
      const beatsPerSec = (this.song.bpm / 60) * this.speed;

      if (this.waitMode) {
        // Find earliest unhit note
        const nextUnhit = this.notes.find((n) => !n.hit);
        if (nextUnhit) {
          const nextBeat = this.currentBeat + beatsPerSec * dt;
          if (nextBeat >= nextUnhit.time) {
            this.currentBeat = nextUnhit.time;
            // Collect all unhit notes at this chord/beat
            const targets = this.notes.filter(
              (n) => !n.hit && Math.abs(n.time - nextUnhit.time) <= 0.08
            );
            const prevSize = this.waitingForMidis.size;
            this.waitingForMidis = new Set(targets.map((t) => t.midi));
            if (prevSize !== this.waitingForMidis.size || targets.length > 0) {
              this._emitTargets();
            }
          } else {
            this.currentBeat = nextBeat;
          }
        } else {
          this.currentBeat += beatsPerSec * dt;
        }
      } else {
        // Play-Along mode: advance continuously & auto-play song notes
        this.currentBeat += beatsPerSec * dt;
        for (const n of this.notes) {
          if (!n.autoPlayed && n.time <= this.currentBeat && n.time >= this.currentBeat - 0.25) {
            n.autoPlayed = true;
            this.audio.noteOn(n.midi, 0.52);
            const durMs = Math.max(120, (n.duration / beatsPerSec) * 900);
            setTimeout(() => this.audio.noteOff(n.midi), durMs);
          }
        }
      }

      if (this.currentBeat >= this._getSongEndBeat()) {
        if (this.loop) {
          this.resetNotes();
        } else {
          this.pause();
        }
      }
    }

    this._draw();
    this._raf = requestAnimationFrame((t) => this._tick(t));
  }

  _getColors() {
    const style = getComputedStyle(document.documentElement);
    return {
      bg: style.getPropertyValue('--staff-bg').trim() || '#0f1520',
      line: style.getPropertyValue('--staff-line').trim() || 'rgba(148,163,184,0.28)',
      text: style.getPropertyValue('--staff-text').trim() || '#cbd5e1',
      accent: style.getPropertyValue('--accent').trim() || '#6366f1',
      emerald: style.getPropertyValue('--emerald').trim() || '#10b981',
      cyan: style.getPropertyValue('--cyan').trim() || '#06b6d4',
      amber: style.getPropertyValue('--amber').trim() || '#f59e0b',
    };
  }

  _draw() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const colors = this._getColors();

    ctx.clearRect(0, 0, w, h);

    // Compute vertical geometry for Grand Staff
    // 1 step = half-space between staff lines
    const stepPx = Math.max(4.5, Math.min(8, h / 24));
    const centerY = h * 0.52;
    // Middle C (step 28) is at centerY
    const yForStep = (step) => centerY - (step - 28) * stepPx;

    // Draw Treble Staff (lines: E4=30, G4=32, B4=34, D5=36, F5=38)
    // Draw Bass Staff (lines: G2=18, B2=20, D3=22, F3=24, A3=26)
    ctx.strokeStyle = colors.line;
    ctx.lineWidth = 1;

    const trebleLines = [30, 32, 34, 36, 38];
    const bassLines = [18, 20, 22, 24, 26];

    for (const s of [...trebleLines, ...bassLines]) {
      const y = Math.round(yForStep(s)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(14, y);
      ctx.lineTo(w - 14, y);
      ctx.stroke();
    }

    // Left brace line
    ctx.strokeStyle = colors.text;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, yForStep(38));
    ctx.lineTo(16, yForStep(18));
    ctx.stroke();

    // Clefs
    ctx.fillStyle = colors.text;
    ctx.font = `${Math.round(stepPx * 6.2)}px serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText('𝄞', 22, yForStep(34));
    ctx.font = `${Math.round(stepPx * 4.8)}px serif`;
    ctx.fillText('𝄢', 24, yForStep(23));

    // Playhead line
    ctx.save();
    ctx.strokeStyle = colors.cyan;
    ctx.lineWidth = 2;
    ctx.shadowColor = colors.cyan;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(this.playheadX, yForStep(41));
    ctx.lineTo(this.playheadX, yForStep(15));
    ctx.stroke();
    ctx.restore();

    // Draw scrolling beat barlines if song loaded
    if (this.song && this.notes.length > 0) {
      const startBeat = Math.floor(this.currentBeat - 1);
      const endBeat = Math.ceil(this.currentBeat + (w - this.playheadX) / this.pixelsPerBeat + 1);

      for (let b = Math.max(0, startBeat); b <= endBeat; b++) {
        const x = this.playheadX + (b - this.currentBeat) * this.pixelsPerBeat;
        if (x < 50 || x > w) continue;
        const isMeasure = b % 4 === 0;
        ctx.strokeStyle = isMeasure ? colors.line : 'rgba(148,163,184,0.09)';
        ctx.lineWidth = isMeasure ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(x, yForStep(38));
        ctx.lineTo(x, yForStep(18));
        ctx.stroke();
      }

      // Draw Song Notes
      for (const n of this.notes) {
        const x = this.playheadX + (n.time - this.currentBeat) * this.pixelsPerBeat;
        const durWidth = Math.max(14, n.duration * this.pixelsPerBeat - 6);
        if (x + durWidth < 45 || x > w + 30) continue;

        const step = midiToDiatonicStep(n.midi);
        const y = yForStep(step);
        const isWaiting = this.waitingForMidis.has(n.midi) && Math.abs(n.time - this.currentBeat) <= 0.12;
        const baseColor = n.hand === 'L' ? colors.emerald : colors.accent;
        const color = n.hit ? colors.cyan : isWaiting ? colors.amber : baseColor;

        // Ledger lines if needed (C4=28, A5=40, E2=16, etc.)
        ctx.strokeStyle = colors.text;
        ctx.lineWidth = 1.2;
        if (step === 28) {
          ctx.beginPath();
          ctx.moveTo(x - 12, y);
          ctx.lineTo(x + 12, y);
          ctx.stroke();
        } else if (step >= 40) {
          for (let ls = 40; ls <= step; ls += 2) {
            const ly = yForStep(ls);
            ctx.beginPath();
            ctx.moveTo(x - 11, ly);
            ctx.lineTo(x + 11, ly);
            ctx.stroke();
          }
        } else if (step <= 16) {
          for (let ls = 16; ls >= step; ls -= 2) {
            const ly = yForStep(ls);
            ctx.beginPath();
            ctx.moveTo(x - 11, ly);
            ctx.lineTo(x + 11, ly);
            ctx.stroke();
          }
        }

        // Duration ribbon
        ctx.fillStyle = color;
        ctx.globalAlpha = n.hit ? 0.25 : 0.28;
        ctx.beginPath();
        ctx.roundRect(x, y - stepPx * 0.65, durWidth, stepPx * 1.3, 5);
        ctx.fill();
        ctx.globalAlpha = 1;

        // Note head
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, stepPx * 1.05, stepPx * 0.8, -0.25, 0, Math.PI * 2);
        ctx.fill();

        // Sharp indicator
        if (isBlackKey(n.midi)) {
          ctx.fillStyle = color;
          ctx.font = `bold ${Math.round(stepPx * 2)}px sans-serif`;
          ctx.textBaseline = 'middle';
          ctx.fillText('♯', x - stepPx * 2.3, y);
        }

        // Note label for beginners
        ctx.fillStyle = colors.text;
        ctx.font = `600 ${Math.max(10, Math.round(stepPx * 1.45))}px Inter, sans-serif`;
        ctx.textBaseline = 'bottom';
        ctx.fillText(midiToNoteName(n.midi, this.useSolfege), x + 10, y - stepPx * 0.7);
      }
    }

    // Draw Live User Pressed Notes on Playhead
    for (const midi of this.livePressedMidis) {
      const step = midiToDiatonicStep(midi);
      const y = yForStep(step);
      ctx.save();
      ctx.fillStyle = colors.cyan;
      ctx.shadowColor = colors.cyan;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.ellipse(this.playheadX, y, stepPx * 1.15, stepPx * 0.85, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
