import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/lib/interests", () => ({ recordInterest: vi.fn() }));
vi.mock("@/lib/analytics/track", () => ({ track: vi.fn() }));

import { Celebrate, prepareConfirmation } from "@/components/ui/celebrate";
import { SoundToggle } from "@/components/ui/sound-toggle";
import { recordInterest } from "@/lib/interests";
import { track } from "@/lib/analytics/track";
import { confirmationSuffix } from "@/lib/confirmation";
import {
  HAPTICS_KEY,
  playSuccess,
  primeFeedback,
  setHapticsEnabled,
  setSoundEnabled,
  SOUND_KEY,
  soundEnabled,
} from "@/lib/sound";

const vibrate = vi.fn();
const note = vi.fn();
let audioState: AudioContextState;
let clock = 0;
let reduced = false;

class TestAudioContext {
  currentTime = 0;
  get state() {
    return audioState;
  }
  resume = vi.fn().mockRejectedValue(new Error("blocked"));
  createOscillator() {
    return {
      frequency: { setValueAtTime: vi.fn() },
      connect: (target: unknown) => target,
      start: note,
      stop: vi.fn(),
    };
  }
  createGain() {
    return {
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
    };
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  clock += 1000;
  reduced = false;
  audioState = "running";
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.stubGlobal("AudioContext", TestAudioContext);
  vi.stubGlobal("navigator", { vibrate });
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("device feedback", () => {
  it("unlocks silently, limits bursts and never plays from a hidden tab", () => {
    primeFeedback();
    expect(note).not.toHaveBeenCalled();
    playSuccess("save");
    playSuccess("save");
    expect(note).toHaveBeenCalledOnce();
    expect(vibrate).toHaveBeenCalledExactlyOnceWith(8);
    clock += 500;
    playSuccess();
    expect(note).toHaveBeenCalledTimes(3);
    expect(vibrate).toHaveBeenLastCalledWith(16);
    clock += 500;
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    playSuccess();
    expect(note).toHaveBeenCalledTimes(3);
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it("persists independent settings and keeps multiple controls in sync", () => {
    render(
      <>
        <SoundToggle />
        <SoundToggle />
      </>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "mute" })[0]);
    expect(screen.getAllByRole("button", { name: "unmute" })).toHaveLength(2);
    expect(localStorage.getItem(SOUND_KEY)).toBe("off");
    fireEvent.click(screen.getAllByRole("button", { name: "vibrateOff" })[1]);
    expect(localStorage.getItem(HAPTICS_KEY)).toBe("off");
    primeFeedback();
    playSuccess();
    expect(note).not.toHaveBeenCalled();
    expect(vibrate).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "vibrateOn" })[0]);
    expect(vibrate).toHaveBeenCalledOnce();
    expect(note).not.toHaveBeenCalled();
    localStorage.setItem(SOUND_KEY, "on");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage"));
    });
    expect(screen.getAllByRole("button", { name: "mute" })).toHaveLength(2);
    expect(note).not.toHaveBeenCalled();
  });

  it("skips vibration for reduced motion and unsupported devices", () => {
    reduced = true;
    const { unmount } = render(<SoundToggle />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    playSuccess();
    expect(vibrate).not.toHaveBeenCalled();
    unmount();
    reduced = false;
    vi.stubGlobal("navigator", {});
    render(<SoundToggle />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("honors mute with blocked storage and ignores platform failures", () => {
    const blocked = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    setSoundEnabled(false);
    expect(soundEnabled()).toBe(false);
    blocked.mockRestore();
    setSoundEnabled(true);
    setHapticsEnabled(true);
    audioState = "suspended";
    vibrate.mockImplementationOnce(() => {
      throw new Error("unsupported");
    });
    primeFeedback();
    expect(() => playSuccess()).not.toThrow();
    expect(note).not.toHaveBeenCalled();
  });
});

describe("redirected actions", () => {
  it("only consumes the active application once, including Strict Mode and remounts", () => {
    const form = new FormData();
    prepareConfirmation(form, {
      kind: "application",
      jobId: "job",
      category: "Retail",
    });
    const id = String(form.get("confirmationId"));
    expect(confirmationSuffix(form)).toBe(`&confirmation=${id}`);
    render(<Celebrate kind="publication" id={id} />);
    render(<Celebrate kind="application" id="other" />);
    expect(track).not.toHaveBeenCalled();
    expect(note).not.toHaveBeenCalled();
    const tree = (
      <StrictMode>
        <Celebrate kind="application" id={id} />
      </StrictMode>
    );
    render(tree).unmount();
    render(tree);
    expect(recordInterest).toHaveBeenCalledExactlyOnceWith(
      "Retail",
      expect.any(Number),
      null,
    );
    expect(track).toHaveBeenCalledExactlyOnceWith("job_apply_submit", {
      job_id: "job",
      path: "form",
    });
    expect(note).toHaveBeenCalledTimes(2);
    expect(vibrate).toHaveBeenCalledOnce();
  });

  it("ignores links opened directly, stale actions and invalid identifiers", () => {
    const form = new FormData();
    form.set("confirmationId", "a&b=1");
    expect(confirmationSuffix(form)).toBe("");
    render(<Celebrate kind="publication" />);
    prepareConfirmation(form, { kind: "publication" });
    const stale = String(form.get("confirmationId"));
    prepareConfirmation(form, { kind: "publication" });
    render(<Celebrate kind="publication" id={stale} />);
    expect(track).not.toHaveBeenCalled();
    render(
      <Celebrate kind="publication" id={String(form.get("confirmationId"))} />,
    );
    expect(track).toHaveBeenCalledExactlyOnceWith("vacancy_post_complete");
  });
});
