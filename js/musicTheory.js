/**
 * Music Theory Utilities: MIDI, Frequency (Hz), Note Names, Solfège, Scales, Chords
 */

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const SOLFEGE_NAMES = ['Đô', 'Đô#', 'Rê', 'Rê#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];

const FLAT_TO_SHARP = {
  Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#',
  DB: 'C#', EB: 'D#', GB: 'F#', AB: 'G#', BB: 'A#',
};

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9],
  blues: [0, 3, 5, 6, 7, 10],
};

export function midiToFreq(midi, a4Freq = 440) {
  return a4Freq * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteName(midi, useSolfege = false) {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const name = useSolfege ? SOLFEGE_NAMES[pc] : NOTE_NAMES[pc];
  return `${name}${octave}`;
}

export function noteNameToMidi(noteStr) {
  if (typeof noteStr === 'number') return noteStr;
  const cleaned = String(noteStr).trim();
  const match = cleaned.match(/^([A-Ga-g])([#bB]?)(-?\d)$/);
  if (!match) return null;

  let letter = match[1].toUpperCase();
  const accidental = match[2];
  const octave = parseInt(match[3], 10);

  let pitchName = letter + (accidental === '#' ? '#' : accidental.toLowerCase() === 'b' ? 'b' : '');
  if (FLAT_TO_SHARP[pitchName]) {
    pitchName = FLAT_TO_SHARP[pitchName];
  }

  const pc = NOTE_NAMES.indexOf(pitchName);
  if (pc === -1) return null;
  return (octave + 1) * 12 + pc;
}

export function isBlackKey(midi) {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export function getScalePitchClasses(rootName, scaleType) {
  if (!rootName || rootName === 'none') return new Set();
  const rootIdx = NOTE_NAMES.indexOf(rootName);
  if (rootIdx === -1) return new Set();
  const intervals = SCALES[scaleType] || SCALES.major;
  return new Set(intervals.map((i) => (rootIdx + i) % 12));
}

const CHORD_PATTERNS = [
  { name: 'Major', intervals: [0, 4, 7] },
  { name: 'Minor', intervals: [0, 3, 7] },
  { name: 'Dim', intervals: [0, 3, 6] },
  { name: 'Aug', intervals: [0, 4, 8] },
  { name: 'Sus2', intervals: [0, 2, 7] },
  { name: 'Sus4', intervals: [0, 5, 7] },
  { name: 'Maj7', intervals: [0, 4, 7, 11] },
  { name: '7', intervals: [0, 4, 7, 10] },
  { name: 'm7', intervals: [0, 3, 7, 10] },
  { name: 'm7b5', intervals: [0, 3, 6, 10] },
];

export function detectChord(activeMidis) {
  if (!activeMidis || activeMidis.length === 0) return '—';
  if (activeMidis.length === 1) return midiToNoteName(activeMidis[0], false);
  if (activeMidis.length === 2) {
    const sorted = [...activeMidis].sort((a, b) => a - b);
    const diff = sorted[1] - sorted[0];
    return `${midiToNoteName(sorted[0], false)} + ${midiToNoteName(sorted[1], false)} (${diff}st)`;
  }

  const pcs = [...new Set(activeMidis.map((m) => ((m % 12) + 12) % 12))];
  if (pcs.length < 3) {
    return activeMidis.map((m) => midiToNoteName(m, false)).slice(0, 3).join(' ');
  }

  for (const root of pcs) {
    const rel = pcs.map((p) => (p - root + 12) % 12).sort((a, b) => a - b);
    for (const pat of CHORD_PATTERNS) {
      if (
        pat.intervals.length === rel.length &&
        pat.intervals.every((v, idx) => v === rel[idx])
      ) {
        return `${NOTE_NAMES[root]} ${pat.name}`;
      }
    }
  }

  return [...activeMidis]
    .sort((a, b) => a - b)
    .slice(0, 4)
    .map((m) => midiToNoteName(m, false))
    .join(' ');
}
