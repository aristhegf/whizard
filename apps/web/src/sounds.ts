import { useSyncExternalStore } from "react";

/**
 * Custom Whizard procedural audio & adaptive music engine (100% Web Audio API).
 * - Zero external audio files to download or decode into RAM.
 * - Warm master bus with dynamics compression so layered sounds never clip.
 * - Ultra-lightweight lookahead music scheduler (~0% main-thread overhead, auto-pauses when hidden).
 */

export type Sound =
  "tick" | "go" | "correct" | "wrong" | "hurry" | "fanfare" | "join" | "place" | "pop" | "chat";

export type MusicMode = "off" | "lobby" | "game";

const MUTED_KEY = "whizard:muted";
const MUSIC_KEY = "whizard:music";

let context: AudioContext | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

let muted = readFlag(MUTED_KEY, false);
let musicEnabled = readFlag(MUSIC_KEY, true);
let musicMode: MusicMode = "off";

const muteListeners = new Set<() => void>();
const musicListeners = new Set<() => void>();

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === "1";
  } catch {
    return fallback;
  }
}

function ensureGraph(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!context) {
    try {
      context = new AudioContext();
      const comp = context.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;
      comp.connect(context.destination);

      const warmth = context.createBiquadFilter();
      warmth.type = "lowpass";
      warmth.frequency.value = 7200;
      warmth.Q.value = 0.7;
      warmth.connect(comp);

      sfxBus = context.createGain();
      sfxBus.gain.value = 0.9;
      sfxBus.connect(warmth);

      musicBus = context.createGain();
      musicBus.gain.value = 0.11;
      musicBus.connect(warmth);
    } catch {
      return null;
    }
  }
  return context;
}

/** Reused 40ms filtered-noise buffer (only ~1.8 KB in RAM) for crisp clicks & soft hi-hats. */
function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = Math.max(1, Math.floor(ctx.sampleRate * 0.04));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  }
  noiseBuffer = buf;
  return buf;
}

/** Browsers only allow sound after a tap or key press, so audio unlocks on the first gesture. */
function unlock() {
  if (typeof window === "undefined") return;
  const start = () => {
    const ctx = ensureGraph();
    if (!ctx) return;
    void ctx.resume().then(() => {
      syncMusicLoop();
    });
  };
  window.addEventListener("pointerdown", start, { once: true, capture: true });
  window.addEventListener("keydown", start, { once: true, capture: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopScheduler();
    } else {
      syncMusicLoop();
    }
  });
}
unlock();

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem(MUTED_KEY, value ? "1" : "0");
  } catch {
    // Not remembered, still applied for this session.
  }
  syncMusicLoop();
  for (const listener of muteListeners) listener();
}

export function useMuted(): boolean {
  return useSyncExternalStore(
    (listener) => {
      muteListeners.add(listener);
      return () => muteListeners.delete(listener);
    },
    () => muted,
  );
}

export function isMusicEnabled(): boolean {
  return musicEnabled;
}

export function setMusicEnabled(value: boolean): void {
  musicEnabled = value;
  try {
    localStorage.setItem(MUSIC_KEY, value ? "1" : "0");
  } catch {
    // Not remembered, still applied for this session.
  }
  syncMusicLoop();
  for (const listener of musicListeners) listener();
}

export function useMusicEnabled(): boolean {
  return useSyncExternalStore(
    (listener) => {
      musicListeners.add(listener);
      return () => musicListeners.delete(listener);
    },
    () => musicEnabled,
  );
}

export function setMusicMode(mode: MusicMode): void {
  if (musicMode === mode) return;
  musicMode = mode;
  // Reset step counter cleanly when changing groove.
  musicStep = 0;
  nextStepTime = 0;
  syncMusicLoop();
}

// ---------------------------------------------------------------------------------------------
// Low-level synth voice helpers (tiny, self-cleaning Web Audio nodes)
// ---------------------------------------------------------------------------------------------

function tone(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    freq: number;
    to?: number;
    at: number;
    length: number;
    type?: OscillatorType;
    gain: number;
    attack?: number;
    filterHz?: number;
  },
) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(opts.freq, opts.at);
  if (opts.to) {
    osc.frequency.exponentialRampToValueAtTime(opts.to, opts.at + opts.length);
  }

  const attack = opts.attack ?? 0.008;
  amp.gain.setValueAtTime(0.0001, opts.at);
  amp.gain.exponentialRampToValueAtTime(opts.gain, opts.at + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, opts.at + opts.length);

  if (opts.filterHz) {
    const flt = ctx.createBiquadFilter();
    flt.type = "lowpass";
    flt.frequency.setValueAtTime(opts.filterHz, opts.at);
    osc.connect(flt).connect(amp).connect(dest);
  } else {
    osc.connect(amp).connect(dest);
  }

  osc.start(opts.at);
  osc.stop(opts.at + opts.length + 0.02);
}

function noiseBurst(
  ctx: AudioContext,
  dest: AudioNode,
  at: number,
  gainValue: number,
  hpHz = 3600,
) {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.setValueAtTime(hpHz, at);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(gainValue, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + 0.038);
  src.connect(hp).connect(amp).connect(dest);
  src.start(at);
  src.stop(at + 0.042);
}

/** Briefly ducks background music so SFX cut through cleanly. */
function duckMusic(ctx: AudioContext, durationSec: number) {
  if (!musicBus || !musicEnabled || muted || musicMode === "off") return;
  const t = ctx.currentTime;
  musicBus.gain.cancelScheduledValues(t);
  musicBus.gain.setTargetAtTime(0.055, t, 0.02);
  musicBus.gain.setTargetAtTime(0.11, t + durationSec, 0.14);
}

// ---------------------------------------------------------------------------------------------
// Whizard signature SFX palette (tuned to D major / B minor Lydian-bright)
// ---------------------------------------------------------------------------------------------

const D3 = 146.83;
const G3 = 196.0;
const A4 = 440.0;
const D5 = 587.33;
const FS5 = 739.99;
const A5 = 880.0;
const B5 = 987.77;
const D6 = 1174.66;
const FS6 = 1479.98;

function synthSound(ctx: AudioContext, dest: AudioNode, sound: Sound, t: number) {
  switch (sound) {
    case "tick":
      // Warm wooden marimba countdown tap + tiny harmonic ping
      tone(ctx, dest, { freq: A5, to: 820, at: t, length: 0.075, type: "triangle", gain: 0.22 });
      tone(ctx, dest, { freq: D6 * 1.5, at: t, length: 0.035, type: "sine", gain: 0.06 });
      break;

    case "go":
      // Iconic Whizard sparkling D-major launch chime
      tone(ctx, dest, { freq: D5, at: t, length: 0.16, type: "triangle", gain: 0.24 });
      tone(ctx, dest, { freq: A5, at: t + 0.045, length: 0.19, type: "triangle", gain: 0.26 });
      tone(ctx, dest, { freq: D6, at: t + 0.09, length: 0.34, type: "sine", gain: 0.28 });
      tone(ctx, dest, { freq: FS6, at: t + 0.11, length: 0.28, type: "sine", gain: 0.11 });
      noiseBurst(ctx, dest, t + 0.08, 0.04, 4800);
      duckMusic(ctx, 0.32);
      break;

    case "correct":
      // Velvety uplifting Whizard sparkle-win chord (F#5 -> A5 -> D6)
      tone(ctx, dest, { freq: FS5, at: t, length: 0.13, type: "triangle", gain: 0.26 });
      tone(ctx, dest, { freq: A5, at: t + 0.065, length: 0.15, type: "triangle", gain: 0.26 });
      tone(ctx, dest, { freq: D6, at: t + 0.125, length: 0.3, type: "sine", gain: 0.3 });
      tone(ctx, dest, { freq: FS6, at: t + 0.15, length: 0.22, type: "sine", gain: 0.1 });
      duckMusic(ctx, 0.28);
      break;

    case "wrong":
      // Playful muted low-pass "boop-bonk" downward glide (never harsh)
      tone(ctx, dest, {
        freq: G3 * 1.25,
        to: G3 * 0.9,
        at: t,
        length: 0.16,
        type: "triangle",
        gain: 0.24,
        filterHz: 680,
      });
      tone(ctx, dest, {
        freq: D3 * 1.35,
        to: D3 * 0.92,
        at: t + 0.1,
        length: 0.22,
        type: "triangle",
        gain: 0.22,
        filterHz: 520,
      });
      duckMusic(ctx, 0.25);
      break;

    case "hurry":
      // Subtle tense woodblock rim-tick + tiny sub-thump
      tone(ctx, dest, { freq: 1120, to: 760, at: t, length: 0.045, type: "triangle", gain: 0.11 });
      tone(ctx, dest, { freq: 140, to: 85, at: t, length: 0.05, type: "sine", gain: 0.1 });
      break;

    case "fanfare":
      // Full Whizard Victory Jingle: bouncy D-major9 flourish
      tone(ctx, dest, { freq: D5, at: t, length: 0.13, type: "triangle", gain: 0.24 });
      tone(ctx, dest, { freq: FS5, at: t + 0.1, length: 0.13, type: "triangle", gain: 0.25 });
      tone(ctx, dest, { freq: A5, at: t + 0.2, length: 0.13, type: "triangle", gain: 0.26 });
      tone(ctx, dest, { freq: B5, at: t + 0.3, length: 0.14, type: "triangle", gain: 0.26 });
      // Rich Dmaj9 resolution chord
      tone(ctx, dest, { freq: D6, at: t + 0.42, length: 0.62, type: "triangle", gain: 0.3 });
      tone(ctx, dest, { freq: A5, at: t + 0.42, length: 0.56, type: "sine", gain: 0.16 });
      tone(ctx, dest, { freq: FS5, at: t + 0.42, length: 0.56, type: "sine", gain: 0.14 });
      tone(ctx, dest, { freq: FS6, at: t + 0.48, length: 0.45, type: "sine", gain: 0.1 });
      duckMusic(ctx, 0.85);
      break;

    case "join":
      // Friendly ascending bubble-marimba chime when a friend joins
      tone(ctx, dest, { freq: A4, at: t, length: 0.09, type: "sine", gain: 0.16 });
      tone(ctx, dest, { freq: D5, at: t + 0.055, length: 0.11, type: "triangle", gain: 0.18 });
      tone(ctx, dest, { freq: FS5, at: t + 0.11, length: 0.16, type: "sine", gain: 0.15 });
      break;

    case "place":
      // Tactile wooden-tile snap + warm pitched body (Jigsaw / Logic)
      noiseBurst(ctx, dest, t, 0.09, 2400);
      tone(ctx, dest, { freq: 520, to: 880, at: t, length: 0.095, type: "triangle", gain: 0.16 });
      break;

    case "pop":
      // Glossy upward bubble pop for live emoji reactions
      tone(ctx, dest, { freq: 420, to: 960, at: t, length: 0.08, type: "sine", gain: 0.16 });
      tone(ctx, dest, { freq: 1240, at: t + 0.035, length: 0.05, type: "sine", gain: 0.06 });
      break;

    case "chat":
      // Soft glass droplet ping for incoming Room Chat messages
      tone(ctx, dest, { freq: A5, at: t, length: 0.07, type: "sine", gain: 0.1 });
      tone(ctx, dest, { freq: D6, at: t + 0.045, length: 0.11, type: "sine", gain: 0.09 });
      break;
  }
}

const HAPTICS: Partial<Record<Sound, number | number[]>> = {
  correct: 16,
  wrong: [22, 35, 22],
  fanfare: [18, 40, 28],
  pop: 10,
  place: 10,
};

/** Subtle vibration on phones that support it; stays silent when muted. */
export function haptic(pattern: number | number[] = 12): void {
  if (muted || typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Some browsers throw if called outside a user gesture.
  }
}

/**
 * A zip's teeth going past: one crisp click for each, up to a few at once, so a quick slide purrs
 * and a slow one ticks. `at` (0 to 1) is how far along the zip is; the pitch follows it.
 */
export function zip(teeth: number, at: number): void {
  if (teeth <= 0) return;
  haptic(5);
  if (muted || !context || !sfxBus || context.state !== "running") return;
  const start = context.currentTime + 0.004;
  for (let i = 0; i < Math.min(teeth, 5); i++) {
    const t = start + i * 0.011;
    noiseBurst(context, sfxBus, t, 0.17, 3000 + at * 1400);
    const freq = 1500 - at * 700;
    tone(context, sfxBus, {
      freq,
      to: freq * 0.6,
      at: t,
      length: 0.018,
      type: "triangle",
      gain: 0.09,
    });
  }
}

export function play(sound: Sound): void {
  const pulse = HAPTICS[sound];
  if (pulse) haptic(pulse);
  if (muted || !context || !sfxBus || context.state !== "running") return;
  synthSound(context, sfxBus, sound, context.currentTime + 0.01);
}

// ---------------------------------------------------------------------------------------------
// Lightweight Adaptive Procedural Music Scheduler (D major / B minor)
// ---------------------------------------------------------------------------------------------

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let musicStep = 0;
let nextStepTime = 0;

// 4-bar chord progression (16 steps = 2 bars of 8th notes, 32 steps = full 4-bar loop)
// Dmaj7 -> Bm7 -> Gmaj7 -> A7sus4
const CHORDS: readonly (readonly number[])[] = [
  [293.66, 369.99, 440.0, 554.37], // Dmaj7
  [246.94, 293.66, 369.99, 440.0], // Bm7
  [196.0, 246.94, 293.66, 369.99], // Gmaj7
  [220.0, 293.66, 329.63, 392.0], // A7sus4
];

const BASS_ROOTS = [146.83, 123.47, 98.0, 110.0] as const; // D3, B2, G2, A2

// Playful D-major pentatonic melody steps (Hz, 0 = rest)
const LOBBY_ARP = [
  587.33, 0, 739.99, 0, 880.0, 0, 739.99, 659.25, 587.33, 0, 493.88, 0, 587.33, 0, 739.99, 0,
  783.99, 0, 739.99, 0, 587.33, 0, 493.88, 0, 659.25, 0, 739.99, 0, 880.0, 0, 0, 0,
] as const;

const GAME_LEAD = [
  587.33, 0, 739.99, 880.0, 0, 739.99, 659.25, 0, 587.33, 0, 493.88, 587.33, 0, 739.99, 0, 0,
  783.99, 0, 880.0, 739.99, 0, 587.33, 659.25, 0, 659.25, 739.99, 880.0, 0, 1174.66, 0, 880.0, 0,
] as const;

function scheduleMusicStep(ctx: AudioContext, dest: AudioNode, step: number, at: number) {
  const bar = Math.floor(step / 8) % 4;
  const beatInBar = step % 8;
  const chord = CHORDS[bar]!;
  const bass = BASS_ROOTS[bar]!;

  if (musicMode === "lobby") {
    // Warm soft chord pad on the downbeat of each bar (only 3 quiet sine/tri voices)
    if (beatInBar === 0) {
      for (let i = 0; i < 3; i++) {
        tone(ctx, dest, {
          freq: chord[i]!,
          at,
          length: 1.9,
          type: "sine",
          gain: 0.085,
          attack: 0.14,
          filterHz: 1400,
        });
      }
    }
    // Gentle bouncy bass on beats 1 and 3.5
    if (beatInBar === 0 || beatInBar === 5) {
      tone(ctx, dest, {
        freq: bass,
        at,
        length: 0.34,
        type: "triangle",
        gain: 0.16,
        attack: 0.015,
        filterHz: 480,
      });
    }
    // Delicate marimba sparkle arpeggio
    const note = LOBBY_ARP[step % 32]!;
    if (note > 0) {
      tone(ctx, dest, {
        freq: note,
        at,
        length: 0.24,
        type: "sine",
        gain: 0.075,
        attack: 0.006,
      });
    }
  } else if (musicMode === "game") {
    // Upbeat arcade pulse: bouncy synth bass on off-beats and downbeats
    if (beatInBar % 2 === 0 || beatInBar === 7) {
      tone(ctx, dest, {
        freq: beatInBar === 7 ? bass * 1.5 : bass,
        at,
        length: 0.17,
        type: "triangle",
        gain: 0.19,
        attack: 0.008,
        filterHz: 620,
      });
    }
    // Crisp light hi-hat shaker on off-beats
    if (beatInBar % 2 === 1) {
      noiseBurst(ctx, dest, at, 0.045, 5600);
    }
    // Soft kick thump on beats 1 and 3
    if (beatInBar === 0 || beatInBar === 4) {
      tone(ctx, dest, { freq: 115, to: 48, at, length: 0.09, type: "sine", gain: 0.22 });
    }
    // Playful bright synth pluck melody
    const lead = GAME_LEAD[step % 32]!;
    if (lead > 0) {
      tone(ctx, dest, {
        freq: lead,
        at,
        length: 0.16,
        type: "triangle",
        gain: 0.09,
        attack: 0.005,
        filterHz: 2600,
      });
    }
  }
}

function stopScheduler() {
  if (schedulerTimer !== null) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  nextStepTime = 0;
}

function syncMusicLoop() {
  const shouldPlay =
    !muted &&
    musicEnabled &&
    musicMode !== "off" &&
    typeof document !== "undefined" &&
    !document.hidden &&
    !!context &&
    !!musicBus &&
    context.state === "running";

  if (!shouldPlay) {
    stopScheduler();
    return;
  }
  if (schedulerTimer !== null) return;

  const tick = () => {
    if (!context || !musicBus || context.state !== "running") {
      stopScheduler();
      return;
    }
    const bpm = musicMode === "game" ? 122 : 104;
    const eighthSec = 60 / bpm / 2;
    const now = context.currentTime;
    if (nextStepTime < now) nextStepTime = now + 0.05;
    while (nextStepTime < now + 0.32) {
      scheduleMusicStep(context, musicBus, musicStep, nextStepTime);
      nextStepTime += eighthSec;
      musicStep = (musicStep + 1) % 32;
    }
  };

  tick();
  schedulerTimer = setInterval(tick, 180);
}
