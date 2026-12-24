/**
 * Performance Recorder: captures noteOn / noteOff events with timestamps and replays them
 */
export class PianoRecorder {
  constructor() {
    this.isRecording = false;
    this.isPlayingBack = false;
    this.startTime = 0;
    this.events = []; // { type: 'on'|'off', midi, timeMs, velocity }
    this.playbackTimers = [];
  }

  start() {
    this.stopPlayback();
    this.events = [];
    this.startTime = performance.now();
    this.isRecording = true;
  }

  stop() {
    this.isRecording = false;
    return this.events;
  }

  recordEvent(type, midi, velocity = 0.85) {
    if (!this.isRecording) return;
    this.events.push({
      type,
      midi,
      velocity,
      timeMs: Math.round(performance.now() - this.startTime),
    });
  }

  hasRecording() {
    return this.events.some((e) => e.type === 'on');
  }

  play({ onNoteOn, onNoteOff, onFinish }) {
    if (!this.hasRecording()) return;
    this.stopPlayback();
    this.isPlayingBack = true;

    let maxTime = 0;
    for (const ev of this.events) {
      if (ev.timeMs > maxTime) maxTime = ev.timeMs;
      const tId = setTimeout(() => {
        if (!this.isPlayingBack) return;
        if (ev.type === 'on') onNoteOn(ev.midi, ev.velocity);
        else onNoteOff(ev.midi);
      }, ev.timeMs);
      this.playbackTimers.push(tId);
    }

    const endId = setTimeout(() => {
      this.isPlayingBack = false;
      onFinish?.();
    }, maxTime + 350);
    this.playbackTimers.push(endId);
  }

  stopPlayback() {
    this.isPlayingBack = false;
    for (const id of this.playbackTimers) clearTimeout(id);
    this.playbackTimers = [];
  }

  toSongJson() {
    // Convert recorded events into a playable song JSON
    const open = new Map();
    const notes = [];
    const bpm = 120;
    const msPerBeat = 60000 / bpm;

    for (const ev of this.events) {
      if (ev.type === 'on') {
        open.set(ev.midi, ev.timeMs);
      } else if (ev.type === 'off' && open.has(ev.midi)) {
        const startMs = open.get(ev.midi);
        open.delete(ev.midi);
        notes.push({
          midi: ev.midi,
          time: Number((startMs / msPerBeat).toFixed(3)),
          duration: Number(Math.max(0.2, (ev.timeMs - startMs) / msPerBeat).toFixed(3)),
          hand: ev.midi < 60 ? 'L' : 'R',
        });
      }
    }

    return {
      title: `Bản thu ${new Date().toLocaleTimeString('vi-VN')}`,
      composer: 'Thu âm trực tiếp',
      level: 'custom',
      bpm,
      notes,
    };
  }
}
