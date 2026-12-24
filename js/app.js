import { PianoAudioEngine } from './audio.js';
import { PianoKeyboard } from './piano.js';
import { GrandStaffController } from './staff.js';
import { PianoRecorder } from './recorder.js';
import {
  BUILTIN_SONGS,
  loadCustomSongs,
  saveCustomSongs,
  parseTextSong,
  parseMidiFile,
} from './songs.js';
import { midiToNoteName, detectChord } from './musicTheory.js';
import { TRANSLATIONS } from './i18n.js';

const $ = (id) => document.getElementById(id);

const SUN_SVG = '<circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />';
const MOON_SVG = '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />';
const PLAY_SVG = '<polygon points="6 4 20 12 6 20 6 4" />';
const PAUSE_SVG = '<rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" />';

class PianoStudioApp {
  constructor() {
    this.audio = new PianoAudioEngine();
    this.recorder = new PianoRecorder();
    this.customSongs = loadCustomSongs();
    this.currentSong = null;
    this.activeNotes = new Set();
    this.useSolfege = false;
    this.recTimerInterval = null;
    this.lang = localStorage.getItem('piano_studio_lang') || 'vi';
    this.midiCount = 0;
    this.improvParticles = [];

    // Metronome state
    this.metroRunning = false;
    this.metroBpm = 100;
    this.metroBeat = 0;
    this.metroTimer = null;

    this._initTheme();
    this._initUiMode();
    this._initKeySize();
    this._initComponents();
    this._initCustomSelects();
    this._applyLanguage(this.lang);
    this._bindUI();
    this._initWebMIDI();
    this._startVisualizer();
    this._startImprovVisualizer();
  }

  _t(key) {
    return TRANSLATIONS[this.lang]?.[key] || TRANSLATIONS.vi[key] || key;
  }

  _applyLanguage(lang) {
    this.lang = lang === 'en' ? 'en' : 'vi';
    localStorage.setItem('piano_studio_lang', this.lang);
    document.documentElement.lang = this.lang;

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n;
      if (key === 'chooseSong' && this.currentSong) return;
      el.textContent = this._t(key);
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.placeholder = this._t(el.dataset.i18nPlaceholder);
    });

    const langOpts = document.querySelectorAll('.lang-opt');
    langOpts.forEach((opt) => {
      opt.classList.toggle('selected', opt.dataset.lang === this.lang);
    });

    // Refresh dynamic labels
    const uiMode = document.documentElement.getAttribute('data-ui-mode') || 'pro';
    const modeKey = uiMode === 'pro' ? 'modePro' : uiMode === 'simple' ? 'modeSimple' : 'modeImprov';
    const modeLabelEl = $('display-mode-label');
    if (modeLabelEl) modeLabelEl.textContent = this._t(modeKey);

    $('play-label').textContent = this._t(this.staff?.isPlaying ? 'pause' : 'play');
    $('play-rec-label').textContent = this._t(this.recorder?.isPlayingBack ? 'stopRec' : 'playRec');
    $('btn-metronome').textContent = this._t(this.metroRunning ? 'metroOff' : 'metroOn');

    if (this.midiCount > 0) {
      $('midi-status').textContent = this._t('midiConnected').replace('{n}', String(this.midiCount));
    } else {
      $('midi-status').textContent = this._t('midiReady');
    }

    // Refresh custom select trigger labels that are translated
    ['cs-keysize', 'cs-scale-root', 'cs-scale-type'].forEach((id) => {
      const el = $(id);
      if (el) this._setCustomSelectValue(el, el.dataset.value);
    });
  }

  _initTheme() {
    const saved = localStorage.getItem('piano_studio_theme') || 'dark';
    this._applyTheme(saved);
  }

  _applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('piano_studio_theme', theme);
    document.querySelectorAll('.theme-opt').forEach((opt) => {
      opt.classList.toggle('selected', opt.dataset.theme === theme);
    });
  }

  _initUiMode() {
    const saved = localStorage.getItem('piano_studio_ui_mode') || 'pro';
    this._applyUiMode(saved);
  }

  _setSectionVisible(section, visible) {
    const attr = `data-${section}-hidden`;
    document.documentElement.setAttribute(attr, String(!visible));
    const checkBtn = $(`opt-show-${section}`);
    if (checkBtn) checkBtn.classList.toggle('active', visible);
  }

  _applyUiMode(mode) {
    const validMode = ['pro', 'simple', 'improv'].includes(mode) ? mode : 'pro';
    document.documentElement.setAttribute('data-ui-mode', validMode);
    localStorage.setItem('piano_studio_ui_mode', validMode);

    document.querySelectorAll('.mode-opt').forEach((opt) => {
      opt.classList.toggle('selected', opt.dataset.mode === validMode);
    });

    const modeKey = validMode === 'pro' ? 'modePro' : validMode === 'simple' ? 'modeSimple' : 'modeImprov';
    const modeLabelEl = $('display-mode-label');
    if (modeLabelEl) modeLabelEl.textContent = this._t(modeKey);

    if (validMode === 'pro') {
      this._setSectionVisible('hud', true);
      this._setSectionVisible('tools', true);
      this._setSectionVisible('staff', true);
    } else if (validMode === 'simple') {
      this._setSectionVisible('hud', false);
      this._setSectionVisible('tools', false);
      this._setSectionVisible('staff', true);
    } else {
      // Improv / Memory Free-Play mode: hide musical staff!
      this._setSectionVisible('hud', true);
      this._setSectionVisible('tools', false);
      this._setSectionVisible('staff', false);
    }
  }

  _initKeySize() {
    const saved = localStorage.getItem('piano_studio_key_size') || 'medium';
    this._applyKeySize(saved);
  }

  _applyKeySize(size) {
    document.documentElement.setAttribute('data-key-size', size);
    localStorage.setItem('piano_studio_key_size', size);

    // Sync quick buttons (Simple mode)
    document.querySelectorAll('.size-quick-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.size === size);
    });

    // Sync custom dropdown (Pro mode)
    const cs = $('cs-keysize');
    if (cs) this._setCustomSelectValue(cs, size);
  }

  _setCustomSelectValue(csEl, value) {
    csEl.dataset.value = value;
    const options = csEl.querySelectorAll('.cs-option');
    let matchedText = '';
    options.forEach((opt) => {
      const isSel = opt.dataset.value === value;
      opt.classList.toggle('selected', isSel);
      if (isSel) matchedText = opt.textContent;
    });
    if (matchedText) {
      csEl.querySelector('.cs-label').textContent = matchedText;
    }
  }

  _initCustomSelects() {
    const closeAll = (except = null) => {
      document.querySelectorAll('.custom-select.open').forEach((el) => {
        if (el !== except) {
          el.classList.remove('open');
          el.querySelector('.cs-trigger')?.setAttribute('aria-expanded', 'false');
        }
      });
    };

    document.querySelectorAll('.custom-select').forEach((cs) => {
      const trigger = cs.querySelector('.cs-trigger');
      const options = cs.querySelectorAll('.cs-option');

      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !cs.classList.contains('open');
        closeAll(cs);
        cs.classList.toggle('open', willOpen);
        trigger.setAttribute('aria-expanded', String(willOpen));
      });

      if (!cs.querySelector('.dd-panel')) {
        options.forEach((opt) => {
          opt.addEventListener('click', (e) => {
            e.stopPropagation();
            const val = opt.dataset.value;
            this._setCustomSelectValue(cs, val);
            cs.classList.remove('open');
            trigger.setAttribute('aria-expanded', 'false');
            cs.dispatchEvent(new CustomEvent('change', { detail: { value: val } }));
          });
        });
      } else {
        cs.querySelector('.dd-panel').addEventListener('click', (e) => e.stopPropagation());
      }
    });

    document.addEventListener('click', () => closeAll());
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAll();
    });
  }

  _initComponents() {
    const w = window.innerWidth;
    const initOctaves = w < 640 ? 2 : w < 1024 ? 3 : 4;
    const initStart = initOctaves === 2 ? 4 : 3;

    this.keyboard = new PianoKeyboard($('piano-keyboard'), {
      onNoteOn: (midi, vel) => this._handleNoteOn(midi, vel, true),
      onNoteOff: (midi) => this._handleNoteOff(midi, true),
      onSustainChange: (on) => this._setSustain(on),
    });
    this.keyboard.setRange(initStart, initOctaves);
    this._syncRangeUI();

    this.staff = new GrandStaffController($('staff-canvas'), this.audio, {
      onProgress: (hit, total) => {
        $('hud-score').textContent = `${hit} / ${total}`;
        const acc = $('hud-accuracy');
        if (total === 0) {
          acc.textContent = this._t('hudFree');
          acc.className = 'badge-pill';
        } else {
          const pct = Math.round((hit / total) * 100);
          acc.textContent = `${pct}%`;
          acc.className = pct >= 80 ? 'badge-pill good' : 'badge-pill';
        }
      },
      onTargetNotes: (targets) => {
        this.keyboard.setTargetNotes(targets);
      },
      onStateChange: (playing) => {
        $('play-label').textContent = this._t(playing ? 'pause' : 'play');
        const svg = $('play-svg');
        if (svg) svg.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
      },
    });
  }

  _handleNoteOn(midi, velocity = 0.85, record = true) {
    const freq = this.audio.noteOn(midi, velocity);
    this.activeNotes.add(midi);
    this.staff.onUserNoteOn(midi);
    if (record) this.recorder.recordEvent('on', midi, velocity);

    this._updateNoteHUD(midi, freq);
    this._spawnImprovParticle(midi);
  }

  _spawnImprovParticle(midi) {
    const keyEl = this.keyboard.keyElements.get(midi);
    const canvasEl = $('improv-canvas');
    let xRatio = 0.5;
    if (keyEl && canvasEl) {
      const kRect = keyEl.getBoundingClientRect();
      const cRect = canvasEl.getBoundingClientRect();
      if (cRect.width > 0) {
        xRatio = Math.max(0.03, Math.min(0.97, (kRect.left + kRect.width / 2 - cRect.left) / cRect.width));
      }
    }

    const palette = ['#8b5cf6', '#e879f9', '#10b981', '#f43f5e', '#f59e0b'];
    const color = palette[((midi % 12) + 12) % palette.length];
    this.improvParticles.push({
      xRatio,
      yRatio: 0.92,
      vy: 0.25 + Math.random() * 0.2,
      radius: 10 + Math.random() * 14,
      alpha: 0.95,
      color,
      label: midiToNoteName(midi, this.useSolfege),
    });
    if (this.improvParticles.length > 48) {
      this.improvParticles.shift();
    }
  }

  _handleNoteOff(midi, record = true) {
    this.audio.noteOff(midi);
    this.activeNotes.delete(midi);
    this.staff.onUserNoteOff(midi);
    if (record) this.recorder.recordEvent('off', midi);

    this._updateChordHUD();
  }

  _updateNoteHUD(lastMidi, freq) {
    const name = midiToNoteName(lastMidi, this.useSolfege);
    $('hud-note').textContent = name;
    $('hud-freq').textContent = `${freq.toFixed(2)} Hz`;
    $('hud-midi').textContent = `MIDI: ${lastMidi}`;
    this._updateChordHUD();
  }

  _updateChordHUD() {
    const arr = [...this.activeNotes];
    $('hud-chord').textContent = detectChord(arr);
  }

  _setSustain(enabled) {
    this.audio.setSustain(enabled);
    $('btn-sustain').classList.toggle('active', enabled);
  }

  _syncRangeUI() {
    $('octave-display').textContent = this.keyboard.getRangeLabel();
    document.querySelectorAll('.range-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.octaves) === this.keyboard.numOctaves);
    });
  }

  _loadSong(song) {
    this.currentSong = song;
    $('current-song-name').textContent = song.title;
    $('staff-empty-hint').classList.add('hidden');
    $('btn-play-pause').disabled = false;
    $('btn-stop-song').disabled = false;
    this.staff.loadSong(song);
    this._closeModals();
  }

  _bindUI() {
    // Settings Gear Dropdown: Theme & Language
    document.querySelectorAll('.theme-opt').forEach((opt) => {
      opt.addEventListener('click', () => this._applyTheme(opt.dataset.theme));
    });
    document.querySelectorAll('.lang-opt').forEach((opt) => {
      opt.addEventListener('click', () => this._applyLanguage(opt.dataset.lang));
    });

    // Display Dropdown: Modes (Pro / Simple / Improv) + Section Visibility
    document.querySelectorAll('.mode-opt').forEach((opt) => {
      opt.addEventListener('click', () => this._applyUiMode(opt.dataset.mode));
    });

    ['hud', 'tools', 'staff'].forEach((sec) => {
      const el = $(`opt-show-${sec}`);
      if (el) {
        el.addEventListener('click', () => {
          const isHidden = document.documentElement.getAttribute(`data-${sec}-hidden`) === 'true';
          this._setSectionVisible(sec, isHidden);
        });
      }
    });

    // Auto-adapt keyboard octaves when viewport width crosses breakpoints
    let lastBreakpoint = window.innerWidth < 640 ? 2 : window.innerWidth < 1024 ? 3 : 4;
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const bp = w < 640 ? 2 : w < 1024 ? 3 : 4;
      if (bp !== lastBreakpoint) {
        lastBreakpoint = bp;
        const startOct = bp === 2 ? 4 : 3;
        this.keyboard.setRange(startOct, bp);
        this._syncRangeUI();
      }
    });

    // Transport controls
    $('btn-play-pause').addEventListener('click', () => {
      if (this.staff.isPlaying) this.staff.pause();
      else this.staff.play();
    });

    $('btn-stop-song').addEventListener('click', () => {
      this.staff.stop();
      this.audio.stopAll();
    });

    $('btn-wait-mode').addEventListener('click', (e) => {
      const next = !this.staff.waitMode;
      this.staff.setWaitMode(next);
      e.currentTarget.classList.toggle('active', next);
    });

    $('btn-loop-song').addEventListener('click', (e) => {
      const next = !this.staff.loop;
      this.staff.setLoop(next);
      e.currentTarget.classList.toggle('active', next);
    });

    $('speed-slider').addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      $('speed-value').textContent = `${val.toFixed(1)}x`;
      this.staff.setSpeed(val);
    });

    // Recorder
    $('btn-record').addEventListener('click', () => {
      const btn = $('btn-record');
      const timerEl = $('rec-timer');
      if (!this.recorder.isRecording) {
        this.recorder.start();
        btn.classList.add('recording');
        timerEl.classList.remove('hidden');
        const t0 = Date.now();
        timerEl.textContent = '00:00';
        this.recTimerInterval = setInterval(() => {
          const sec = Math.floor((Date.now() - t0) / 1000);
          const mm = String(Math.floor(sec / 60)).padStart(2, '0');
          const ss = String(sec % 60).padStart(2, '0');
          timerEl.textContent = `${mm}:${ss}`;
        }, 250);
      } else {
        this.recorder.stop();
        btn.classList.remove('recording');
        timerEl.classList.add('hidden');
        clearInterval(this.recTimerInterval);
        const has = this.recorder.hasRecording();
        $('btn-play-recording').disabled = !has;
        $('btn-export-recording').disabled = !has;
      }
    });

    $('btn-play-recording').addEventListener('click', () => {
      if (this.recorder.isPlayingBack) {
        this.recorder.stopPlayback();
        this.audio.stopAll();
        $('play-rec-label').textContent = this._t('playRec');
        return;
      }
      $('play-rec-label').textContent = this._t('stopRec');
      this.recorder.play({
        onNoteOn: (midi, vel) => {
          this.keyboard.setKeyActiveVisual(midi, true);
          this._handleNoteOn(midi, vel, false);
        },
        onNoteOff: (midi) => {
          this.keyboard.setKeyActiveVisual(midi, false);
          this._handleNoteOff(midi, false);
        },
        onFinish: () => {
          $('play-rec-label').textContent = this._t('playRec');
        },
      });
    });

    $('btn-export-recording').addEventListener('click', () => {
      const song = this.recorder.toSongJson();
      const blob = new Blob([JSON.stringify(song, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `piano-recording-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // Custom Dropdowns: Instrument, Key Size, Scale
    $('cs-instrument').addEventListener('change', (e) => {
      this.audio.setInstrument(e.detail.value);
    });

    $('cs-keysize').addEventListener('change', (e) => {
      this._applyKeySize(e.detail.value);
    });

    document.querySelectorAll('.size-quick-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._applyKeySize(btn.dataset.size);
      });
    });

    const updateScale = () => {
      this.keyboard.setScale(
        $('cs-scale-root').dataset.value,
        $('cs-scale-type').dataset.value
      );
    };
    $('cs-scale-root').addEventListener('change', updateScale);
    $('cs-scale-type').addEventListener('change', updateScale);

    // Tuning
    const updateTuning = (hz) => {
      const val = Math.max(415, Math.min(466, Number(hz) || 440));
      $('tuning-slider').value = val;
      $('tuning-val').textContent = val;
      $('hud-tuning-badge').textContent = `A4 = ${val} Hz`;
      this.audio.setA4Freq(val);
    };
    $('tuning-slider').addEventListener('input', (e) => updateTuning(e.target.value));
    $('btn-tuning-432').addEventListener('click', () => updateTuning(432));
    $('btn-tuning-440').addEventListener('click', () => updateTuning(440));

    $('volume-slider').addEventListener('input', (e) => this.audio.setVolume(parseFloat(e.target.value)));
    $('reverb-slider').addEventListener('input', (e) => this.audio.setReverb(parseFloat(e.target.value)));

    // Sustain button
    $('btn-sustain').addEventListener('click', () => {
      this._setSustain(!this.audio.sustain);
    });

    // Key Labels & Solfege & Shortcuts
    $('btn-toggle-labels').addEventListener('click', (e) => {
      const active = e.currentTarget.classList.toggle('active');
      $('piano-keyboard').classList.toggle('hide-labels', !active);
    });

    $('btn-toggle-shortcuts').addEventListener('click', (e) => {
      const active = e.currentTarget.classList.toggle('active');
      $('piano-keyboard').classList.toggle('hide-shortcuts', !active);
    });

    $('btn-toggle-solfege').addEventListener('click', (e) => {
      this.useSolfege = e.currentTarget.classList.toggle('active');
      this.keyboard.setSolfege(this.useSolfege);
      this.staff.setSolfege(this.useSolfege);
    });

    // Octave & Range
    $('btn-oct-down').addEventListener('click', () => {
      this.keyboard.setRange(this.keyboard.startOctave - 1, this.keyboard.numOctaves);
      this._syncRangeUI();
    });
    $('btn-oct-up').addEventListener('click', () => {
      this.keyboard.setRange(this.keyboard.startOctave + 1, this.keyboard.numOctaves);
      this._syncRangeUI();
    });
    document.querySelectorAll('.range-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const octs = Number(btn.dataset.octaves);
        this.keyboard.setRange(this.keyboard.startOctave, octs);
        this._syncRangeUI();
      });
    });

    // Metronome
    $('btn-metronome').addEventListener('click', () => this._toggleMetronome());
    $('bpm-input').addEventListener('change', (e) => {
      this.metroBpm = Math.max(40, Math.min(220, Number(e.target.value) || 100));
      e.target.value = this.metroBpm;
      if (this.metroRunning) {
        this._stopMetronome();
        this._startMetronome();
      }
    });

    // Modals
    $('btn-song-library').addEventListener('click', () => {
      this._renderSongList('all');
      $('modal-songs').classList.remove('hidden');
    });
    $('btn-import-song').addEventListener('click', () => {
      $('modal-songs').classList.add('hidden');
      $('modal-import').classList.remove('hidden');
    });

    document.querySelectorAll('.modal-close').forEach((btn) => {
      btn.addEventListener('click', () => this._closeModals());
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) this._closeModals();
      });
    });

    // Song Filter Chips
    document.querySelectorAll('.filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        this._renderSongList(chip.dataset.level);
      });
    });

    // Import Tabs
    document.querySelectorAll('.tab-btn').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((t) => t.classList.remove('active'));
        document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
        tab.classList.add('active');
        $(`tab-${tab.dataset.tab}`).classList.add('active');
      });
    });

    // Text Import
    $('btn-load-sample-import').addEventListener('click', () => {
      $('import-title').value = 'Jingle Bells (Đoạn điệp khúc)';
      $('import-bpm').value = 120;
      $('import-notes').value =
        'E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:0.5 E4:4\nF4:1 F4:1 F4:1.5 F4:0.5 F4:1 E4:1 E4:1 E4:0.5 E4:0.5 E4:1 D4:1 D4:1 E4:1 D4:2 G4:2';
    });

    $('btn-submit-text-import').addEventListener('click', () => {
      try {
        const song = parseTextSong(
          $('import-title').value,
          $('import-bpm').value,
          $('import-notes').value
        );
        this.customSongs.unshift(song);
        saveCustomSongs(this.customSongs);
        this._loadSong(song);
      } catch (err) {
        alert(err.message);
      }
    });

    // File Import (.mid / .json)
    const dropzone = $('file-dropzone');
    const fileInput = $('import-file-input');
    $('btn-browse-file').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      if (e.target.files[0]) this._handleFileImport(e.target.files[0]);
    });
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files[0]) this._handleFileImport(e.dataTransfer.files[0]);
    });
  }

  async _handleFileImport(file) {
    const status = $('file-import-status');
    try {
      let song;
      if (/\.json$/i.test(file.name)) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!Array.isArray(parsed.notes)) throw new Error('File JSON không đúng định dạng bài hát.');
        song = {
          id: `json-${Date.now()}`,
          title: parsed.title || file.name.replace(/\.json$/i, ''),
          composer: parsed.composer || 'Imported JSON',
          level: 'custom',
          bpm: parsed.bpm || 110,
          notes: parsed.notes,
        };
      } else if (/\.(mid|midi)$/i.test(file.name)) {
        const buf = await file.arrayBuffer();
        song = parseMidiFile(buf, file.name);
      } else {
        throw new Error('Chỉ hỗ trợ file .mid, .midi hoặc .json');
      }

      this.customSongs.unshift(song);
      saveCustomSongs(this.customSongs);
      status.textContent = `Đã nhập "${song.title}" (${song.notes.length} nốt)!`;
      this._loadSong(song);
    } catch (err) {
      status.style.color = 'var(--rose)';
      status.textContent = err.message;
    }
  }

  _closeModals() {
    $('modal-songs').classList.add('hidden');
    $('modal-import').classList.add('hidden');
  }

  _renderSongList(filterLevel) {
    const all = [...this.customSongs, ...BUILTIN_SONGS];
    const filtered =
      filterLevel === 'all' ? all : all.filter((s) => s.level === filterLevel);
    const listEl = $('song-list');
    listEl.innerHTML = '';

    if (filtered.length === 0) {
      listEl.innerHTML = `<p style="color:var(--text-muted);text-align:center;">${this._t('noSongsInFilter')}</p>`;
      return;
    }

    for (const song of filtered) {
      const item = document.createElement('div');
      item.className = 'song-item';
      const levelLabel =
        song.level === 'beginner'
          ? this._t('filterBeginner')
          : song.level === 'intermediate'
          ? this._t('filterIntermediate')
          : this._t('filterCustom');

      item.innerHTML = `
        <div class="song-item-info">
          <h3>${song.title}</h3>
          <div class="song-item-meta">${song.composer} · ${song.bpm} BPM · ${song.notes.length} notes · ${levelLabel}</div>
        </div>
        <div class="song-item-actions">
          ${song.level === 'custom' ? `<button class="btn btn-xs btn-surface btn-del">${this._t('btnDeleteSong')}</button>` : ''}
          <button class="btn btn-xs btn-primary">${this._t('btnPlaySong')}</button>
        </div>
      `;

      const delBtn = item.querySelector('.btn-del');
      if (delBtn) {
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.customSongs = this.customSongs.filter((s) => s.id !== song.id);
          saveCustomSongs(this.customSongs);
          this._renderSongList(filterLevel);
        });
      }

      item.addEventListener('click', () => this._loadSong(song));
      listEl.appendChild(item);
    }
  }

  _toggleMetronome() {
    if (this.metroRunning) {
      this._stopMetronome();
    } else {
      this._startMetronome();
    }
  }

  _startMetronome() {
    this.metroRunning = true;
    this.metroBeat = 0;
    $('btn-metronome').classList.add('active');
    $('btn-metronome').textContent = this._t('metroOff');

    const tick = () => {
      const leds = $('metro-leds').querySelectorAll('.led');
      leds.forEach((l) => l.classList.remove('active', 'accent'));
      const idx = this.metroBeat % 4;
      leds[idx].classList.add(idx === 0 ? 'accent' : 'active');
      this.audio.playMetronomeClick(idx === 0);
      this.metroBeat++;
    };
    tick();
    this.metroTimer = setInterval(tick, (60 / this.metroBpm) * 1000);
  }

  _stopMetronome() {
    this.metroRunning = false;
    clearInterval(this.metroTimer);
    $('btn-metronome').classList.remove('active');
    $('btn-metronome').textContent = this._t('metroOn');
    $('metro-leds').querySelectorAll('.led').forEach((l) => l.classList.remove('active', 'accent'));
  }

  _initWebMIDI() {
    if (!navigator.requestMIDIAccess) return;
    navigator.requestMIDIAccess().then(
      (access) => {
        const bindInputs = () => {
          let count = 0;
          for (const input of access.inputs.values()) {
            count++;
            input.onmidimessage = (msg) => {
              const [status, d1, d2] = msg.data;
              const cmd = status & 0xf0;
              if (cmd === 0x90 && d2 > 0) {
                this.keyboard.setKeyActiveVisual(d1, true);
                this._handleNoteOn(d1, d2 / 127, true);
              } else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
                this.keyboard.setKeyActiveVisual(d1, false);
                this._handleNoteOff(d1, true);
              } else if (cmd === 0xb0 && d1 === 64) {
                this._setSustain(d2 >= 64);
              }
            };
          }
          this.midiCount = count;
          if (count > 0) {
            $('midi-status').textContent = this._t('midiConnected').replace('{n}', String(count));
          }
        };
        bindInputs();
        access.onstatechange = bindInputs;
      },
      () => {}
    );
  }

  _startVisualizer() {
    const canvas = $('visualizer-canvas');
    const ctx = canvas.getContext('2d');

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(120, rect.width);
      const h = Math.max(24, rect.height);
      if (canvas.width !== Math.floor(w * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      ctx.clearRect(0, 0, w, h);
      const data = this.audio.getFrequencyData();
      const bars = 32;
      const gap = 2;
      const barW = (w - gap * (bars - 1)) / bars;

      for (let i = 0; i < bars; i++) {
        const val = data ? data[i] / 255 : 0.04;
        const barH = Math.max(2, val * h);
        ctx.fillStyle = i < 10 ? '#8b5cf6' : i < 22 ? '#e879f9' : '#10b981';
        ctx.fillRect(i * (barW + gap), h - barH, barW, barH);
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }

  _startImprovVisualizer() {
    const canvas = $('improv-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let phase = 0;

    const draw = () => {
      if (document.documentElement.getAttribute('data-staff-hidden') === 'true') {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(200, rect.width);
        const h = Math.max(120, rect.height);
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        ctx.clearRect(0, 0, w, h);
        phase += 0.025;

        const data = this.audio.getFrequencyData();
        let energy = 0;
        if (data) {
          for (let i = 0; i < 24; i++) energy += data[i];
          energy = energy / (24 * 255);
        }

        // Ambient flowing harmonic waves
        const waves = [
          { color: 'rgba(139, 92, 246, 0.35)', amp: 14 + energy * 45, freq: 0.012, speed: 1 },
          { color: 'rgba(232, 121, 249, 0.25)', amp: 10 + energy * 35, freq: 0.018, speed: 1.5 },
          { color: 'rgba(16, 185, 129, 0.22)', amp: 8 + energy * 28, freq: 0.022, speed: 0.7 },
        ];

        for (const wave of waves) {
          ctx.beginPath();
          ctx.strokeStyle = wave.color;
          ctx.lineWidth = 2;
          for (let x = 0; x <= w; x += 6) {
            const y = h * 0.55 + Math.sin(x * wave.freq + phase * wave.speed) * wave.amp;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }

        // Rising glowing note particles
        for (let i = this.improvParticles.length - 1; i >= 0; i--) {
          const p = this.improvParticles[i];
          p.yRatio -= p.vy * 0.016;
          p.alpha -= 0.011;
          if (p.alpha <= 0 || p.yRatio < -0.1) {
            this.improvParticles.splice(i, 1);
            continue;
          }

          const px = p.xRatio * w;
          const py = p.yRatio * h;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 18;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(px, py, p.radius, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.font = '600 11px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(p.label, px, py);
          ctx.restore();
        }
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.pianoApp = new PianoStudioApp();
});
