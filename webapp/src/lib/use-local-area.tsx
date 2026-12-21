"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSession } from "@/components/auth/session-provider";
import { areaFromName, type LocalArea } from "./local-area";
import { locateArea } from "./area-boundaries";
import {
  AREA_COOKIE,
  AUTO_SECONDS,
  DEFAULT_SELECTION,
  parseSelection,
  selectionCookie,
  type Selection,
} from "./local-area-cookie";

type State = Selection & {
  status: "idle" | "looking" | "denied" | "unavailable" | "outside";
  detect: () => Promise<boolean>;
  choose: (area: LocalArea | null) => void;
  fromProfile: boolean;
};
const AreaContext = createContext<State>({
  ...DEFAULT_SELECTION,
  status: "idle",
  detect: async () => false,
  choose: () => {},
  fromProfile: false,
});
export function useLocalArea() {
  return useContext(AreaContext);
}

function read() {
  try {
    return parseSelection(
      document.cookie
        .split(/;\s*/)
        .find((v) => v.startsWith(AREA_COOKIE + "="))
        ?.slice(AREA_COOKIE.length + 1),
    );
  } catch {
    return DEFAULT_SELECTION;
  }
}

function position(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      maximumAge: 60000,
      timeout: 9000,
    });
  });
}

/** A single one-shot fix at a time for the entire site. Permission prompts
 * belong to the picker's explicit device button. */
export function LocalAreaProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { city } = useSession();
  const [selection, setSelection] = useState<Selection>(DEFAULT_SELECTION);
  const [status, setStatus] = useState<State["status"]>("idle");
  const current = useRef(DEFAULT_SELECTION);
  const revision = useRef(0);
  const activeRequest = useRef<number | null>(null);
  const cancel = useCallback(() => {
    revision.current++;
    activeRequest.current = null;
  }, []);
  const checkedAt = useRef(0);
  const commit = useCallback(
    (next: Selection) => {
      const changed = JSON.stringify(current.current) !== JSON.stringify(next);
      current.current = next;
      try {
        document.cookie = selectionCookie(next);
      } catch {
        /* Memory-only on restricted browsers. */
      }
      if (changed) {
        setSelection(next);
        router.refresh();
      }
    },
    [router],
  );
  const choose = useCallback(
    (area: LocalArea | null) => {
      cancel();
      setStatus("idle");
      commit({ mode: area ? "manual" : "all", area });
    },
    [commit, cancel],
  );

  const find = useCallback(
    async (prompt: boolean) => {
      if (
        !prompt &&
        (current.current.mode !== "auto" ||
          activeRequest.current !== null ||
          document.hidden)
      )
        return false;
      const ticket = ++revision.current;
      activeRequest.current = ticket;
      const fail = (reason: State["status"]) => {
        if (ticket !== revision.current) return false;
        if (current.current.mode === "auto" && current.current.area)
          commit(DEFAULT_SELECTION);
        setStatus(reason);
        return false;
      };
      try {
        if (!navigator.geolocation)
          return fail(prompt ? "unavailable" : "idle");
        if (!prompt) {
          const permission = await navigator.permissions
            ?.query({ name: "geolocation" })
            .catch(() => null);
          if (ticket !== revision.current) return false;
          if (permission?.state !== "granted") return fail("idle");
        }
        checkedAt.current = Date.now();
        setStatus("looking");
        const { coords } = await position();
        if (ticket !== revision.current) return false;
        if (coords.accuracy > 25000) return fail("unavailable");
        const area = await locateArea(coords.latitude, coords.longitude);
        if (ticket !== revision.current) return false;
        if (!area) return fail("outside");
        commit({ mode: "auto", area });
        setStatus("idle");
        return true;
      } catch (error) {
        return fail(
          (error as GeolocationPositionError)?.code === 1
            ? "denied"
            : "unavailable",
        );
      } finally {
        if (activeRequest.current === ticket) activeRequest.current = null;
      }
    },
    [commit],
  );

  useEffect(() => {
    let stopped = false;
    let permission: PermissionStatus | null = null;
    const sync = () => {
      if (stopped) return;
      const saved = read();
      if (current.current !== saved) {
        current.current = saved;
        setSelection(saved);
      }
      void find(false);
    };
    queueMicrotask(sync);
    const changed = () => {
      if (current.current.mode !== "auto") return;
      if (permission?.state === "granted") void find(false);
      else {
        cancel();
        setStatus(permission?.state === "denied" ? "denied" : "idle");
        commit(DEFAULT_SELECTION);
      }
    };
    void navigator.permissions
      ?.query({ name: "geolocation" })
      .then((result) => {
        if (stopped) return;
        permission = result;
        permission.addEventListener?.("change", changed);
      })
      .catch(() => {});
    const visible = () => {
      if (document.hidden) return;
      const saved = read();
      if (JSON.stringify(saved) !== JSON.stringify(current.current)) {
        cancel();
        current.current = saved;
        setSelection(saved);
        setStatus("idle");
        router.refresh();
      }
      if (Date.now() - checkedAt.current >= 5 * 60000) void find(false);
    };
    document.addEventListener("visibilitychange", visible);
    const timer = setInterval(
      () => {
        if (!document.hidden) void find(false);
      },
      (AUTO_SECONDS - 60) * 1000,
    );
    return () => {
      stopped = true;
      cancel();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      permission?.removeEventListener?.("change", changed);
    };
  }, [find, commit, router, cancel]);
  const value = useMemo<State>(() => {
    const profile =
      selection.mode === "auto" && !selection.area ? areaFromName(city) : null;
    return {
      ...selection,
      area: selection.area ?? profile,
      fromProfile: !!profile,
      choose,
      status,
      detect: () => find(true),
    };
  }, [selection, city, choose, status, find]);
  return <AreaContext.Provider value={value}>{children}</AreaContext.Provider>;
}
