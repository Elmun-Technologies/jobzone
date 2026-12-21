/** Device preferences shared by the footer and the phone menu. */
export const SOUND_KEY = "yolla:sound";
export const HAPTICS_KEY = "yolla:haptics";
export const SOUND_CHANGED_EVENT = "yolla:sound-changed";
export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

// Honor a mute even if private browsing blocks writes.
const overrides = new Map<string, boolean>();

function enabled(key: string): boolean {
  const override = overrides.get(key);
  if (override !== undefined) return override;
  try {
    return window.localStorage.getItem(key) !== "off";
  } catch {
    return true;
  }
}

function setEnabled(key: string, on: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, on ? "on" : "off");
    overrides.delete(key);
  } catch {
    overrides.set(key, on);
  }
  window.dispatchEvent(new CustomEvent(SOUND_CHANGED_EVENT));
}

export const soundEnabled = () => enabled(SOUND_KEY);
export const hapticsEnabled = () => enabled(HAPTICS_KEY);
export const setSoundEnabled = (on: boolean) => setEnabled(SOUND_KEY, on);
export const setHapticsEnabled = (on: boolean) => setEnabled(HAPTICS_KEY, on);

export function canVibrate(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.navigator.vibrate === "function" &&
    !window.matchMedia?.(REDUCED_MOTION).matches
  );
}

let ctx: AudioContext | null = null;

/**
 * Unlock audio during the user's gesture, before awaiting a server action.
 * No notes are scheduled until we have a confirmed write.
 */
export function primeFeedback(): void {
  if (typeof window === "undefined" || !soundEnabled()) return;
  try {
    if (!ctx || ctx.state === "closed") {
      const Ctor =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return;
      ctx = new Ctor();
    }
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
  } catch {
    // A browser may block audio entirely.
  }
}

function note(
  context: AudioContext,
  frequency: number,
  startAt: number,
  duration: number,
  peak: number,
): void {
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(frequency, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  osc.connect(gain).connect(context.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.02);
}

function chime(short: boolean): void {
  // Never queue a note that would sound on an unrelated future gesture.
  if (!soundEnabled() || ctx?.state !== "running") return;
  try {
    const now = ctx.currentTime;
    if (short) {
      note(ctx, 1174.7, now, 0.1, 0.045);
    } else {
      note(ctx, 1318.5, now, 0.14, 0.09);
      note(ctx, 1760, now + 0.09, 0.22, 0.075);
    }
  } catch {
    // Feedback is optional and must never fail the action.
  }
}

function vibrate(ms: number): void {
  try {
    if (canVibrate() && hapticsEnabled()) window.navigator.vibrate(ms);
  } catch {
    // Permission or platform policy may deny vibration.
  }
}

/** Preview only the setting that was just enabled. */
export function previewFeedback(channel: "sound" | "haptics"): void {
  if (channel === "haptics") return vibrate(12);
  primeFeedback();
  chime(false);
}

let lastFeedback = -Infinity;

/** A light tick for saves. Reserve the two-note rise for sending or publishing. */
export function playSuccess(kind: "save" | "submit" = "submit"): void {
  if (typeof document === "undefined" || document.hidden) return;
  const now = performance.now();
  if (now - lastFeedback < 350) return;
  lastFeedback = now;
  chime(kind === "save");
  vibrate(kind === "save" ? 8 : 16);
}
