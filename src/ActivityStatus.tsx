import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import styles from "./studio.module.css";

type Activity = { title: string; detail: string; start: number };
const tasks = new Map<symbol, Activity>();
const listeners = new Set<() => void>();
let idle: Activity = { title: "Ready", detail: "Poster studio", start: 0 };
let current = idle;
const snapshot = () => current;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
function notify() {
  current = Array.from(tasks.values()).at(-1) ?? idle;
  for (const listener of listeners) listener();
}

/** Track overlapping work independently so cancelling an old request cannot hide a newer task. */
export function startActivity(title: string, detail: string) {
  const key = Symbol(),
    start = performance.now();
  tasks.set(key, { title, detail, start });
  notify();
  return {
    update(next: string) {
      if (tasks.has(key)) {
        tasks.set(key, { title, detail: next, start });
        notify();
      }
    },
    finish(result?: string, summary?: string) {
      if (!tasks.delete(key)) return;
      if (result) idle = { title: result, detail: summary ?? detail, start: 0 };
      notify();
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
