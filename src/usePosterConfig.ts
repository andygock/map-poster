import {
  type SetStateAction,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useBrowserLocation, useSearch } from "wouter/use-browser-location";
import {
  type PosterConfig,
  readPosterConfig,
  writePosterConfig,
} from "./posterConfig";

export function usePosterConfig(dragging: boolean) {
  const [pathname, navigate] = useBrowserLocation();
  const search = useSearch();
  const [config, setConfig] = useState(() =>
    readPosterConfig(new URLSearchParams(search)),
  );
  const saved = useRef({ pathname, search, config });

  useLayoutEffect(() => {
    if (
      saved.current.pathname !== pathname ||
      saved.current.search !== search
    ) {
      const restored = readPosterConfig(new URLSearchParams(search));
      saved.current = { pathname, search, config: restored };
      setConfig(restored);
      return;
    }
    if (config === saved.current.config) return;

    function save() {
      if (location.pathname !== pathname || location.search !== search) return;
      const encoded = writePosterConfig(
        new URLSearchParams(search),
        config,
      ).toString();
      const nextSearch = encoded ? `?${encoded}` : "";
      saved.current = { pathname, search: nextSearch, config };
      if (nextSearch !== search) {
        const url = new URL(location.href);
        url.search = nextSearch;
        navigate(url, { replace: true, state: history.state });
      }
    }

    // Keep pointer moves local. Coalesce wheel, keyboard and text input bursts.
    const timer = dragging ? undefined : setTimeout(save, 150);
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", save);
    };
  }, [config, dragging, navigate, pathname, search]);

  const setField = useCallback(
    <K extends keyof PosterConfig>(
      key: K,
      action: SetStateAction<PosterConfig[K]>,
    ) =>
      setConfig((current) => {
        const next =
          typeof action === "function" ? action(current[key]) : action;
        return Object.is(next, current[key])
          ? current
          : { ...current, [key]: next };
      }),
    [],
  );
  return { config, setConfig, setField };
}
