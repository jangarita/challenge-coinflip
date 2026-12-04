/**
 * The sounds and the vibration.
 *
 * The sounds are synthesized at runtime with the Web Audio API, so the client fetches no
 * audio file and the first load stays as small as it is. The audio context is created and
 * unlocked on the first gesture, because the browser only lets it play after one.
 *
 * The sounds go through the Web Audio graph and never through a media element: that is
 * what keeps them in the ambient session on iOS, where the phone's silent switch asks for
 * silence and the client does not force sound over it.
 *
 * One toggle mutes the sounds and the vibration together, and it is remembered: a player
 * who plays in public does not want to hunt for the switch on every visit.
 */
import type { StorageLike } from './client.ts';

/** Where the mute setting is kept. */
const MUTE_KEY = 'draftea.muted';

/** The sounds the game makes. */
export type SoundName = 'launch' | 'land' | 'win' | 'loss';

/** How a sound is made. The default one synthesizes it out of oscillators. */
export type Voice = (context: AudioContext, name: SoundName) => void;

/** The pulse that marks the landing, in milliseconds. */
const LANDING_PULSE_MS = 40;

/** One note of a sound. */
type Note = {
  /** The pitch, in hertz. */
  frequency: number;
  /** The pitch it sweeps down to, when it sweeps. */
  to?: number;
  /** When it starts, in seconds from now. */
  at: number;
  /** How long it lasts, in seconds. */
  duration: number;
  /** How loud it is, from 0 to 1. */
  volume: number;
  /** The shape of the wave. */
  type: OscillatorType;
};

/**
 * The sounds, as the notes they are made of.
 *
 * They are placeholders: a casino's audio is a design task, and this is the part of the
 * game that says "something happened".
 */
const VOICES: Record<SoundName, Note[]> = {
  /** The coin leaving: a swoosh that falls away. */
  launch: [{ frequency: 900, to: 220, at: 0, duration: 0.3, volume: 0.16, type: 'triangle' }],
  /** The coin coming to rest: a tick on top of a thud. */
  land: [
    { frequency: 1500, at: 0, duration: 0.04, volume: 0.08, type: 'sine' },
    { frequency: 170, at: 0, duration: 0.16, volume: 0.28, type: 'triangle' },
  ],
  /** A win: three notes going up. */
  win: [
    { frequency: 523.25, at: 0, duration: 0.18, volume: 0.2, type: 'sine' },
    { frequency: 659.25, at: 0.07, duration: 0.18, volume: 0.2, type: 'sine' },
    { frequency: 783.99, at: 0.14, duration: 0.26, volume: 0.2, type: 'sine' },
  ],
  /** A loss: two notes going down, softly. */
  loss: [
    { frequency: 392, at: 0, duration: 0.22, volume: 0.13, type: 'sine' },
    { frequency: 329.63, at: 0.16, duration: 0.34, volume: 0.13, type: 'sine' },
  ],
};

export type SoundBoardOptions = {
  /** Where the mute setting is kept. Without it, the setting lasts the page load. */
  storage?: StorageLike;
  /** Where the unlock gesture is watched. The page passes its window. */
  gestureTarget?: EventTarget;
  /** Creates the audio context. Called on the first gesture. */
  createContext?: () => AudioContext;
  /** Vibrates the device. The default is the platform's, on the devices that have one. */
  vibrate?: (pattern: number | number[]) => boolean;
  /** Makes the sounds. The default one synthesizes them out of oscillators. */
  voice?: Voice;
};

/**
 * What the player hears and feels.
 *
 * The board owns the mute setting, the unlock and the vibration. The sounds themselves are
 * made at runtime, out of oscillators: there is no file to fetch and nothing to keep in the
 * bundle.
 */
export class SoundBoard {
  private readonly storage: StorageLike | null;
  private readonly createContext: () => AudioContext;
  private readonly vibrateDevice: (pattern: number | number[]) => boolean;
  private readonly voice: Voice;
  private context: AudioContext | null = null;
  private mutedOn: boolean;

  constructor(options: SoundBoardOptions = {}) {
    this.storage = options.storage ?? null;
    this.createContext = options.createContext ?? (() => new AudioContext());
    this.vibrateDevice = options.vibrate ?? vibrateDevice;
    this.voice = options.voice ?? synthesize;
    this.mutedOn = this.storage?.getItem(MUTE_KEY) === 'true';

    const target = options.gestureTarget;
    if (target) {
      const unlock = (): void => this.unlock();
      // The browser only lets a context play after a gesture. A tap is the first one a
      // player makes, and the keyboard gets the same chance.
      target.addEventListener('pointerup', unlock);
      target.addEventListener('keydown', unlock);
    }
  }

  /** True when the player asked for silence. */
  get muted(): boolean {
    return this.mutedOn;
  }

  /** The player pressed the toggle: the sounds and the vibration stop together. */
  setMuted(muted: boolean): void {
    this.mutedOn = muted;
    this.storage?.setItem(MUTE_KEY, String(muted));
  }

  /**
   * Unlocks the audio context.
   *
   * The context is created here and not before, so the browser sees the gesture that
   * unlocks it. It is safe to call again: a context that is already running is left
   * alone.
   */
  unlock(): void {
    if (this.mutedOn) {
      // A muted game does not open the audio session at all. The next gesture, after the
      // player unmutes, opens it.
      return;
    }
    const context = this.context ?? (this.context = this.createContext());
    if (context.state === 'suspended') {
      // The browser refuses a resume that no gesture asked for, and the next gesture
      // tries again.
      void context.resume().catch(() => undefined);
    }
  }

  /** The coin leaves. */
  launch(): void {
    this.play('launch');
  }

  /** The coin comes to rest: the sound of it, and the vibration that marks it. */
  land(): void {
    this.play('land');
    if (this.mutedOn) {
      return;
    }
    this.vibrateDevice(LANDING_PULSE_MS);
  }

  /** The Round is over: won or lost. */
  outcome(won: boolean): void {
    this.play(won ? 'win' : 'loss');
  }

  /** Plays one of the sounds. Nothing happens while the game is muted. */
  private play(name: SoundName): void {
    if (this.mutedOn || this.context === null) {
      return;
    }
    this.voice(this.context, name);
  }
}

/**
 * Makes a sound out of oscillators.
 *
 * Every note is an oscillator with an envelope: it fades in, holds and fades out, so the
 * sound has an edge instead of a click.
 */
function synthesize(context: AudioContext, name: SoundName): void {
  const now = context.currentTime;

  for (const note of VOICES[name]) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = now + note.at;
    const end = start + note.duration;

    oscillator.type = note.type;
    oscillator.frequency.setValueAtTime(note.frequency, start);
    if (note.to !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(note.to, end);
    }

    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(note.volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(end);
  }
}

/** The platform's vibration, on the devices that have one. */
function vibrateDevice(pattern: number | number[]): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false;
  }
  return navigator.vibrate(pattern);
}
