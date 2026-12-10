import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { LoadProgress } from "./mapProgress";
import styles from "./studio.module.css";

type Activity = {
  title: string;
  detail: string;
  start: number;
  priority: number;
};
const tasks = new Map<symbol, Activity>();
const listeners = new Set<() => void>();
let idle: Activity = {
  title: "Ready",
  detail: "Poster studio",
  start: 0,
  priority: 0,
};
let current = idle;
const snapshot = () => current;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
function notify() {
  let active: Activity | undefined;
  for (const task of tasks.values()) {
    if (!active || task.priority >= active.priority) active = task;
  }
  const next = active ?? idle;
  if (current === next) return;
  current = next;
  for (const listener of listeners) listener();
}

/** Track overlapping work independently so cancelling an old request cannot hide a newer task. */
export function startActivity(title: string, detail: string, priority = 0) {
  const key = Symbol(),
    start = performance.now();
  tasks.set(key, { title, detail, start, priority });
  notify();
  return {
    update(next: string, nextTitle?: string) {
      const active = tasks.get(key);
      if (
        active &&
        (active.detail !== next || (nextTitle && active.title !== nextTitle))
      ) {
        tasks.set(key, {
          ...active,
          title: nextTitle ?? active.title,
          detail: next,
        });
        notify();
      }
    },
    finish(result?: string, summary?: string) {
      if (!tasks.delete(key)) return;
      if (result)
        idle = { title: result, detail: summary ?? detail, start: 0, priority };
      notify();
    },
  };
}

export function startMapActivity(
  title: string,
  detail: string,
  drawingTitle: string,
) {
  const task = startActivity(title, detail, 1);
  const sources = new Map<string, { cached: number; remote: number }>();
  let local = "";

  function summary() {
    let cached = 0;
    let remote = 0;
    for (const counts of sources.values()) {
      cached += counts.cached;
      remote += counts.remote;
    }
    return (
      [cached ? `${cached} cached` : "", remote ? `${remote} fetched` : ""]
        .filter(Boolean)
        .join(" · ") || local
    );
  }

  return {
    report(progress: LoadProgress) {
      if (progress.phase === "tiles") {
        const { layer, completed, total, cached, remote, downloading } =
          progress;
        sources.set(layer, { cached, remote });
        const label = `${layer} tiles`;
        const title = downloading
          ? `Downloading ${label}`
          : cached && completed < total
            ? `Reading ${label} from cache`
            : completed < total
              ? `Checking the ${layer} cache`
              : `Preparing ${label}`;
        const counters = [
          `${completed} / ${total} tiles`,
          cached ? `${cached} cached` : "",
          remote ? `${remote} remote` : "",
        ];
        task.update(counters.filter(Boolean).join(" · "), title);
        return;
      }
      switch (progress.phase) {
        case "bundled":
          local = "Bundled map";
          task.update(detail, "Loading bundled map");
          break;
        case "memory":
          local = "Reused from memory";
          task.update(detail, "Reusing map from memory");
          break;
        case "drawing":
          task.update(summary() || detail, drawingTitle);
          break;
        case "checking":
          task.update(detail, "Checking for saved road detail");
          break;
      }
    },
    finish(result?: string, message?: string) {
      task.finish(result, message ?? (summary() || detail));
    },
  };
}
export function ActivityStatus() {
  const activity = useSyncExternalStore(subscribe, snapshot);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!activity.start) return;
    setNow(performance.now());
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, [activity.start]);
  return (
    <div
      className={styles.activity}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {activity.start ? (
        <LoaderCircle size={14} className={styles.spin} />
      ) : (
        <Check size={14} />
      )}
      <div>
        <strong>{activity.title}</strong>
        <small>{activity.detail}</small>
      </div>
      {activity.start > 0 && (
        <time aria-hidden="true">
          {Math.max(0, (now - activity.start) / 1000).toFixed(1)}s
        </time>
      )}
    </div>
  );
}
