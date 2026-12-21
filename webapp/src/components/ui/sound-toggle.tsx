"use client";

import { Vibrate, VibrateOff, Volume2, VolumeX } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import {
  canVibrate,
  hapticsEnabled,
  previewFeedback,
  REDUCED_MOTION,
  setHapticsEnabled,
  setSoundEnabled,
  SOUND_CHANGED_EVENT,
  soundEnabled,
} from "@/lib/sound";

function subscribe(onChange: () => void) {
  window.addEventListener(SOUND_CHANGED_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SOUND_CHANGED_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function subscribeMotion(onChange: () => void) {
  const media = window.matchMedia?.(REDUCED_MOTION);
  media?.addEventListener?.("change", onChange);
  return () => media?.removeEventListener?.("change", onChange);
}

export function SoundToggle() {
  const t = useTranslations("sound");
  const on = useSyncExternalStore(subscribe, soundEnabled, () => true);
  const haptics = useSyncExternalStore(subscribe, hapticsEnabled, () => true);
  const supported = useSyncExternalStore(
    subscribeMotion,
    canVibrate,
    () => false,
  );
  const soundLabel = on ? t("mute") : t("unmute");
  const vibrationLabel = haptics ? t("vibrateOff") : t("vibrateOn");

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => {
          setSoundEnabled(!on);
          if (!on) previewFeedback("sound");
        }}
        aria-label={soundLabel}
        title={soundLabel}
        aria-pressed={on}
      >
        {on ? <Volume2 /> : <VolumeX />}
      </Button>
      {supported ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => {
            setHapticsEnabled(!haptics);
            if (!haptics) previewFeedback("haptics");
          }}
          aria-label={vibrationLabel}
          title={vibrationLabel}
          aria-pressed={haptics}
        >
          {haptics ? <Vibrate /> : <VibrateOff />}
        </Button>
      ) : null}
    </>
  );
}
