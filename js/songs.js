import { noteNameToMidi } from './musicTheory.js';

/**
 * Song Data Model:
 * {
 *   id: string,
 *   title: string,
 *   composer: string,
 *   level: 'beginner' | 'intermediate' | 'custom',
 *   bpm: number,
 *   notes: Array<{ midi: number, time: number, duration: number, hand: 'R' | 'L' }> // time & duration in beats
 * }
 */

function seq(tokens, startBeat = 0, defaultHand = 'R') {
  const out = [];
  let cursor = startBeat;
  for (const raw of tokens.trim().split(/\s+/)) {
    if (!raw) continue;
    const [notePart, handPart] = raw.split('@');
    const [pitchStr, durStr] = notePart.split(':');
    const duration = durStr ? parseFloat(durStr) : 1;
    const hand = handPart === 'L' || handPart === 'R' ? handPart : defaultHand;

    if (pitchStr !== '-' && pitchStr.toLowerCase() !== 'r') {
      // Support simultaneous chord notes joined by '+'
      for (const p of pitchStr.split('+')) {
        const midi = noteNameToMidi(p);
        if (midi !== null) {
          out.push({ midi, time: cursor, duration, hand });
        }
      }
    }
    cursor += duration;
  }
  return out;
}

export const BUILTIN_SONGS = [
  {
    id: 'twinkle',
    title: 'Twinkle Twinkle Little Star',
    composer: 'Dân ca Pháp / Mozart',
    level: 'beginner',
    bpm: 100,
    notes: [
      ...seq('C4:1 C4:1 G4:1 G4:1 A4:1 A4:1 G4:2 F4:1 F4:1 E4:1 E4:1 D4:1 D4:1 C4:2 G4:1 G4:1 F4:1 F4:1 E4:1 E4:1 D4:2 G4:1 G4:1 F4:1 F4:1 E4:1 E4:1 D4:2 C4:1 C4:1 G4:1 G4:1 A4:1 A4:1 G4:2 F4:1 F4:1 E4:1 E4:1 D4:1 D4:1 C4:2', 0, 'R'),
      ...seq('C3:2 E3:2 F3:2 C3:2 F3:2 C3:2 G3:2 C3:2 E3:2 F3:2 C3:2 G3:2 E3:2 F3:2 C3:2 G3:2 C3:2 E3:2 F3:2 C3:2 F3:2 C3:2 G3:2 C3:2', 0, 'L'),
    ],
  },
  {
    id: 'ode-to-joy',
    title: 'Ode to Joy (Khải hoàn ca)',
    composer: 'Ludwig van Beethoven',
    level: 'beginner',
    bpm: 112,
    notes: [
      ...seq('E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 E4:1.5 D4:0.5 D4:2 E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 D4:1.5 C4:0.5 C4:2', 0, 'R'),
      ...seq('C3:4 G3:4 C3:4 G3:4 C3:4 G3:4 C3:4 G3:2 C3:2', 0, 'L'),
    ],
  },
  {
    id: 'happy-birthday',
    title: 'Happy Birthday',
    composer: 'Truyền thống',
    level: 'beginner',
    bpm: 105,
    notes: [
      ...seq('C4:0.75 C4:0.25 D4:1 C4:1 F4:1 E4:2 C4:0.75 C4:0.25 D4:1 C4:1 G4:1 F4:2 C4:0.75 C4:0.25 C5:1 A4:1 F4:1 E4:1 D4:2 Bb4:0.75 Bb4:0.25 A4:1 F4:1 G4:1 F4:2', 0, 'R'),
      ...seq('-:1 F3:3 C3:3 C3:3 F3:3 F3:3 Bb3:3 C3:3 F3:2', 0, 'L'),
    ],
  },
  {
    id: 'fur-elise',
    title: 'Für Elise',
    composer: 'Ludwig van Beethoven',
    level: 'intermediate',
    bpm: 120,
    notes: [
      ...seq(
        'E5:0.5 D#5:0.5 E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5 A4:1 -:0.5 C4:0.5 E4:0.5 A4:0.5 B4:1 -:0.5 E4:0.5 G#4:0.5 B4:0.5 C5:1 -:0.5 E4:0.5 E5:0.5 D#5:0.5 E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5 A4:1 -:0.5 C4:0.5 E4:0.5 A4:0.5 B4:1 -:0.5 E4:0.5 C5:0.5 B4:0.5 A4:2',
        0,
        'R'
      ),
      ...seq(
        '-:4 A2:0.5 E3:0.5 A3:0.5 -:1.5 E2:0.5 E3:0.5 G#3:0.5 -:1.5 A2:0.5 E3:0.5 A3:0.5 -:3 A2:0.5 E3:0.5 A3:0.5 -:1.5 E2:0.5 E3:0.5 G#3:0.5 -:1.5 A2:0.5 E3:0.5 A3:1',
        0,
        'L'
      ),
    ],
  },
  {
    id: 'canon-in-d',
    title: 'Canon in D (Theme)',
    composer: 'Johann Pachelbel',
    level: 'intermediate',
    bpm: 88,
    notes: [
      ...seq(
        'F#5:1 E5:1 D5:1 C#5:1 B4:1 A4:1 B4:1 C#5:1 D5:0.5 F#5:0.5 A5:0.5 G5:0.5 F#5:0.5 D5:0.5 F#5:0.5 E5:0.5 D5:0.5 B4:0.5 D5:0.5 A5:0.5 G5:0.5 B5:0.5 A5:0.5 G5:0.5 F#5:1 E5:1 D5:2',
        0,
        'R'
      ),
      ...seq(
        'D3:1 A3:1 B2:1 F#3:1 G2:1 D3:1 G2:1 A2:1 D3:1 A3:1 B2:1 F#3:1 G2:1 D3:1 G2:1 A2:1 D3:2',
        0,
        'L'
      ),
    ],
  },
  {
    id: 'moonlight',
    title: 'Moonlight Sonata (Intro)',
    composer: 'Ludwig van Beethoven',
    level: 'intermediate',
    bpm: 72,
    notes: [
      ...seq(
        'G#4:0.33 C#5:0.33 E5:0.34 G#4:0.33 C#5:0.33 E5:0.34 G#4:0.33 C#5:0.33 E5:0.34 G#4:0.33 C#5:0.33 E5:0.34 G#4:0.33 C#5:0.33 E5:0.34 G#4:0.33 C#5:0.33 E5:0.34 A4:0.33 D5:0.33 F#5:0.34 A4:0.33 D5:0.33 F#5:0.34',
        0,
        'R'
      ),
      ...seq('C#3:4 B2:4 A2:2 F#2:2', 0, 'L'),
    ],
  },
  {
    id: 'river-flows',
    title: 'River Flows in You (Theme)',
    composer: 'Yiruma (Chuyển soạn)',
    level: 'intermediate',
    bpm: 96,
    notes: [
      ...seq(
        'A5:0.5 G#5:0.5 A5:0.5 G#5:0.5 A5:0.5 E5:0.5 A5:0.5 D5:1 C#5:0.5 B4:0.5 A4:1 -:0.5 E4:0.5 A4:0.5 B4:0.5 C#5:1 -:0.5 E4:0.5 A4:0.5 B4:0.5 C#5:0.5 D5:1 E5:0.5 C#5:0.5 B4:1.5',
        0,
        'R'
      ),
      ...seq(
        'F#3:1 C#4:1 F#4:1 -:1 D3:1 A3:1 D4:1 -:1 A2:1 E3:1 A3:1 -:1 E3:1 B3:1 E4:1',
        0,
        'L'
      ),
    ],
  },
];

const STORAGE_KEY = 'piano_studio_custom_songs_v1';

export function loadCustomSongs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveCustomSongs(songs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(songs));
  } catch {
    // Ignore storage quota errors
  }
}

export function parseTextSong(title, bpm, text) {
  const notes = seq(text, 0, 'R').map((n) => ({
    ...n,
    hand: n.hand || (n.midi < 60 ? 'L' : 'R'),
  }));
  if (notes.length === 0) {
    throw new Error('Không tìm thấy nốt nhạc hợp lệ. Ví dụ: C4:1 D4:1 E4:1');
  }
  return {
    id: `custom-${Date.now()}`,
    title: title.trim() || 'Bài hát mới',
    composer: 'Người dùng nhập',
    level: 'custom',
    bpm: Math.max(40, Math.min(240, Number(bpm) || 110)),
    notes,
  };
}

/**
 * Pure JS Standard MIDI File (.mid) Parser
 */
export function parseMidiFile(arrayBuffer, filename = 'MIDI Song') {
  const data = new DataView(arrayBuffer);
  let pos = 0;

  function readStr(len) {
    let s = '';
    for (let i = 0; i < len; i++) s += String.fromCharCode(data.getUint8(pos++));
    return s;
  }
  function readU32() {
    const v = data.getUint32(pos);
    pos += 4;
    return v;
  }
  function readU16() {
    const v = data.getUint16(pos);
    pos += 2;
    return v;
  }
  function readVLQ() {
    let val = 0;
    while (pos < data.byteLength) {
      const b = data.getUint8(pos++);
      val = (val << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) break;
    }
    return val;
  }

  if (readStr(4) !== 'MThd') {
    throw new Error('File MIDI không hợp lệ (thiếu header MThd).');
  }
  const headerLen = readU32();
  const format = readU16();
  const numTracks = readU16();
  const division = readU16();
  pos += Math.max(0, headerLen - 6);

  const ticksPerBeat = division & 0x8000 ? 480 : division;
  let bpm = 120;
  const rawNotes = [];

  for (let t = 0; t < numTracks && pos < data.byteLength; t++) {
    const chunkId = readStr(4);
    const chunkLen = readU32();
    const trackEnd = pos + chunkLen;
    if (chunkId !== 'MTrk') {
      pos = trackEnd;
      continue;
    }

    let tick = 0;
    let runningStatus = 0;
    const openNotes = new Map();

    while (pos < trackEnd) {
      tick += readVLQ();
      let status = data.getUint8(pos);
      if (status < 0x80) {
        status = runningStatus;
      } else {
        pos++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        const metaType = data.getUint8(pos++);
        const len = readVLQ();
        if (metaType === 0x51 && len === 3) {
          const usPerBeat =
            (data.getUint8(pos) << 16) |
            (data.getUint8(pos + 1) << 8) |
            data.getUint8(pos + 2);
          bpm = Math.round(60000000 / usPerBeat);
        }
        pos += len;
      } else if (status === 0xf0 || status === 0xf7) {
        const len = readVLQ();
        pos += len;
      } else {
        const type = status & 0xf0;
        const d1 = data.getUint8(pos++);
        const d2 = type !== 0xc0 && type !== 0xd0 ? data.getUint8(pos++) : 0;

        if (type === 0x90 && d2 > 0) {
          openNotes.set(d1, { tick, midi: d1 });
        } else if (type === 0x80 || (type === 0x90 && d2 === 0)) {
          const start = openNotes.get(d1);
          if (start) {
            openNotes.delete(d1);
            const time = start.tick / ticksPerBeat;
            const duration = Math.max(0.2, (tick - start.tick) / ticksPerBeat);
            rawNotes.push({
              midi: d1,
              time: Number(time.toFixed(3)),
              duration: Number(duration.toFixed(3)),
              hand: d1 < 60 ? 'L' : 'R',
            });
          }
        }
      }
    }
    pos = trackEnd;
  }

  rawNotes.sort((a, b) => a.time - b.time || a.midi - b.midi);
  if (rawNotes.length === 0) {
    throw new Error('Không tìm thấy nốt nhạc nào trong file MIDI.');
  }

  return {
    id: `midi-${Date.now()}`,
    title: filename.replace(/\.(mid|midi)$/i, ''),
    composer: 'Imported MIDI',
    level: 'custom',
    bpm: Math.max(40, Math.min(240, bpm)),
    notes: rawNotes.slice(0, 1200),
  };
}
