import { isBlackKey, midiToNoteName, getScalePitchClasses } from './musicTheory.js';

// Computer keyboard mapping relative to baseC4 (shifted by octaveOffset)
// Lower row (C3..B3 relative to base): Z S X D C V G B H N J M
// Upper row (C4..E5 relative to base): Q 2 W 3 E R 5 T 6 Y 7 U I 9 O 0 P
const LOWER_KEYS = [
  ['z', 0], ['s', 1], ['x', 2], ['d', 3], ['c', 4], ['v', 5],
  ['g', 6], ['b', 7], ['h', 8], ['n', 9], ['j', 10], ['m', 11],
];
const UPPER_KEYS = [
  ['q', 12], ['2', 13], ['w', 14], ['3', 15], ['e', 16], ['r', 17],
  ['5', 18], ['t', 19], ['6', 20], ['y', 21], ['7', 22], ['u', 23],
  ['i', 24], ['9', 25], ['o', 26], ['0', 27], ['p', 28],
];

export class PianoKeyboard {
  constructor(containerEl, { onNoteOn, onNoteOff, onSustainChange }) {
    this.container = containerEl;
    this.onNoteOn = onNoteOn;
    this.onNoteOff = onNoteOff;
    this.onSustainChange = onSustainChange;

    this.startOctave = 3;
    this.numOctaves = 4;
    this.useSolfege = false;
    this.scaleRoot = 'none';
    this.scaleType = 'major';
    this.targetMidis = new Set();

    this.keyElements = new Map(); // midi -> HTMLElement
    this.activePointers = new Map(); // pointerId -> midi
    this.activeComputerKeys = new Map(); // key -> midi
    this.pressedCounts = new Map(); // midi -> count

    this.shortcutMap = new Map(); // key -> relativeSemitone
    this.midiToShortcut = new Map(); // midi -> label

    this._bindGlobalEvents();
    this.render();
  }

  setRange(startOctave, numOctaves) {
    this.startOctave = Math.max(1, Math.min(6, startOctave));
    this.numOctaves = Math.max(2, Math.min(5, numOctaves));
    this.render();
  }

  setSolfege(enabled) {
    this.useSolfege = enabled;
    this.render();
  }

  setScale(root, type) {
    this.scaleRoot = root;
    this.scaleType = type;
    this._applyScaleHighlights();
  }

  setTargetNotes(midiSet) {
    this.targetMidis = midiSet || new Set();
    for (const [midi, el] of this.keyElements.entries()) {
      el.classList.toggle('target-note', this.targetMidis.has(midi));
    }
  }

  setKeyActiveVisual(midi, isActive) {
    const el = this.keyElements.get(midi);
    if (el) {
      el.classList.toggle('active', isActive);
    }
  }

  getRangeLabel() {
    const startName = `C${this.startOctave}`;
    const endName = `C${this.startOctave + this.numOctaves}`;
    return `${startName}–${endName}`;
  }

  render() {
    this.container.innerHTML = '';
    this.keyElements.clear();
    this.shortcutMap.clear();
    this.midiToShortcut.clear();

    const startMidi = (this.startOctave + 1) * 12; // C of startOctave
    const endMidi = startMidi + this.numOctaves * 12; // inclusive C at top

    // Map computer keyboard starting at startOctave + (numOctaves >= 3 ? 0 : 0)
    const kbBaseMidi = startMidi + (this.numOctaves >= 4 ? 12 : 0);
    for (const [k, offset] of [...LOWER_KEYS, ...UPPER_KEYS]) {
      const m = kbBaseMidi + offset;
      this.shortcutMap.set(k, m);
      if (!this.midiToShortcut.has(m)) {
        this.midiToShortcut.set(m, k.toUpperCase());
      }
    }

    const whiteKeys = [];
    for (let m = startMidi; m <= endMidi; m++) {
      if (!isBlackKey(m)) whiteKeys.push(m);
    }

    const totalWhite = whiteKeys.length;
    const whiteWidthPct = 100 / totalWhite;

    // Create white keys wrapped in .key-slot so pressing white key never moves black key
    whiteKeys.forEach((midi) => {
      const slotEl = document.createElement('div');
      slotEl.className = 'key-slot';

      const keyEl = document.createElement('div');
      keyEl.className = 'key-white';
      keyEl.dataset.midi = String(midi);

      const label = document.createElement('span');
      label.className = 'key-label';
      label.textContent = midiToNoteName(midi, this.useSolfege);
      keyEl.appendChild(label);

      const sc = this.midiToShortcut.get(midi);
      if (sc) {
        const scEl = document.createElement('span');
        scEl.className = 'key-shortcut';
        scEl.textContent = sc;
        keyEl.appendChild(scEl);
      }

      slotEl.appendChild(keyEl);
      this.keyElements.set(midi, keyEl);

      // Check if next semitone is a black key
      const nextMidi = midi + 1;
      if (nextMidi <= endMidi && isBlackKey(nextMidi)) {
        const blackEl = document.createElement('div');
        blackEl.className = 'key-black';
        blackEl.dataset.midi = String(nextMidi);

        const bLabel = document.createElement('span');
        bLabel.className = 'key-label';
        bLabel.textContent = midiToNoteName(nextMidi, this.useSolfege).replace(/\d/, '');
        blackEl.appendChild(bLabel);

        const bSc = this.midiToShortcut.get(nextMidi);
        if (bSc) {
          const bScEl = document.createElement('span');
          bScEl.className = 'key-shortcut';
          bScEl.textContent = bSc;
          blackEl.appendChild(bScEl);
        }

        slotEl.appendChild(blackEl);
        this.keyElements.set(nextMidi, blackEl);
      }

      this.container.appendChild(slotEl);
    });

    this._applyScaleHighlights();
    this.setTargetNotes(this.targetMidis);
  }

  _applyScaleHighlights() {
    const scalePcs = getScalePitchClasses(this.scaleRoot, this.scaleType);
    for (const [midi, el] of this.keyElements.entries()) {
      const pc = ((midi % 12) + 12) % 12;
      el.classList.toggle('scale-hint', scalePcs.has(pc));
    }
  }

  _triggerDown(midi, velocity = 0.85) {
    const count = this.pressedCounts.get(midi) || 0;
    this.pressedCounts.set(midi, count + 1);
    if (count === 0) {
      this.setKeyActiveVisual(midi, true);
      this.onNoteOn?.(midi, velocity);
    }
  }

  _triggerUp(midi) {
    const count = this.pressedCounts.get(midi) || 0;
    if (count <= 1) {
      this.pressedCounts.delete(midi);
      this.setKeyActiveVisual(midi, false);
      this.onNoteOff?.(midi);
    } else {
      this.pressedCounts.set(midi, count - 1);
    }
  }

  _midiFromPoint(clientX, clientY) {
    const el = document.elementFromPoint(clientX, clientY);
    if (!el) return null;
    const keyEl = el.closest('[data-midi]');
    if (!keyEl || !this.container.contains(keyEl)) return null;
    return parseInt(keyEl.dataset.midi, 10);
  }

  _bindGlobalEvents() {
    this.container.addEventListener('pointerdown', (e) => {
      const midi = this._midiFromPoint(e.clientX, e.clientY);
      if (midi === null) return;
      e.preventDefault();
      this.container.setPointerCapture?.(e.pointerId);
      this.activePointers.set(e.pointerId, midi);
      this._triggerDown(midi, 0.88);
    });

    this.container.addEventListener('pointermove', (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      const prevMidi = this.activePointers.get(e.pointerId);
      const nextMidi = this._midiFromPoint(e.clientX, e.clientY);
      if (nextMidi !== prevMidi) {
        if (prevMidi !== null) this._triggerUp(prevMidi);
        if (nextMidi !== null) {
          this.activePointers.set(e.pointerId, nextMidi);
          this._triggerDown(nextMidi, 0.82);
        } else {
          this.activePointers.set(e.pointerId, null);
        }
      }
    });

    const endPointer = (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      const midi = this.activePointers.get(e.pointerId);
      this.activePointers.delete(e.pointerId);
      if (midi !== null) this._triggerUp(midi);
    };

    this.container.addEventListener('pointerup', endPointer);
    this.container.addEventListener('pointercancel', endPointer);

    // Computer Keyboard Support
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        this.onSustainChange?.(true);
        return;
      }

      const key = e.key.toLowerCase();
      const midi = this.shortcutMap.get(key);
      if (midi !== undefined && !this.activeComputerKeys.has(key)) {
        this.activeComputerKeys.set(key, midi);
        this._triggerDown(midi, 0.85);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.onSustainChange?.(false);
        return;
      }
      const key = e.key.toLowerCase();
      const midi = this.activeComputerKeys.get(key);
      if (midi !== undefined) {
        this.activeComputerKeys.delete(key);
        this._triggerUp(midi);
      }
    });
  }
}
