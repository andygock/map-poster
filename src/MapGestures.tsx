import { useEffect, useRef } from "react";
import type { MapBox } from "./artwork";
import styles from "./studio.module.css";

type Controls = {
  orbit: (dx: number, dy: number) => void;
  orbiting: boolean;
  pan: (x: number, y: number) => void;
  zoomBy: (factor: number) => void;
  setDragging: (value: boolean) => void;
  height: number;
  box: MapBox;
  angled: boolean;
};
export function MapGestures({
  pan,
  orbit,
  orbiting,
  zoomBy,
  setDragging,
  height,
  box,
  angled,
}: Controls) {
  const surface = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const rotate = useRef(false);
  const pending = useRef({ x: 0, y: 0 });
  const raf = useRef(0);
  const flush = () => {
    const delta = pending.current;
    pending.current = { x: 0, y: 0 };
    raf.current = 0;
    if (delta.x || delta.y) (rotate.current ? orbit : pan)(delta.x, delta.y);
  };
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      zoomBy(Math.exp(-Math.max(-150, Math.min(150, e.deltaY)) * 0.003));
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", wheel);
      cancelAnimationFrame(raf.current);
    };
  }, [zoomBy]);
  return (
    <div
      role="application"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: this map surface handles keyboard panning and zoom.
      tabIndex={0}
      aria-label={
        orbiting
          ? "Map orbit. Drag or use arrow keys to rotate and tilt. Shift-drag to pan."
          : "Map framing. Drag or use arrow keys to pan. Use plus and minus to zoom."
      }
      className={styles.gestures}
      ref={surface}
      style={{
        left: `${box.x / 6}%`,
        width: `${box.width / 6}%`,
        top: `${(box.y / height) * 100}%`,
        height: `${(box.height / height) * 100}%`,
      }}
      onContextMenu={(e) => {
        if (angled) e.preventDefault();
      }}
      onAuxClick={(e) => {
        if (angled && e.button === 1) e.preventDefault();
      }}
      onPointerDown={(e) => {
        if (
          pointer.current ||
          (e.button !== 0 && !(angled && (e.button === 1 || e.button === 2)))
        )
          return;
        if (e.button !== 0) e.preventDefault();
        rotate.current =
          angled &&
          (e.button === 2 ||
            (e.button === 1 ? e.shiftKey : orbiting && !e.shiftKey));
        e.currentTarget.setPointerCapture(e.pointerId);
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        setDragging(true);
      }}
      onPointerMove={(e) => {
        const previous = pointer.current;
        if (previous?.id !== e.pointerId) return;
        const bounds = e.currentTarget.getBoundingClientRect();
        const unitsPerPixel = rotate.current
          ? 1
          : angled
            ? 1000 / bounds.width
            : Math.min(1000 / bounds.width, 800 / bounds.height);
        pending.current.x += (previous.x - e.clientX) * unitsPerPixel;
        pending.current.y += (previous.y - e.clientY) * unitsPerPixel;
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        if (!raf.current) raf.current = requestAnimationFrame(flush);
      }}
      onLostPointerCapture={() => {
        pointer.current = null;
        cancelAnimationFrame(raf.current);
        flush();
        setDragging(false);
      }}
      onKeyDown={(e) => {
        const moves: Record<string, [number, number]> = {
          ArrowLeft: [-60, 0],
          ArrowRight: [60, 0],
          ArrowUp: [0, -60],
          ArrowDown: [0, 60],
        };
        if (moves[e.key]) {
          e.preventDefault();
          if (orbiting && !e.shiftKey)
            orbit(moves[e.key][0] / 3, moves[e.key][1] / 3);
          else pan(...moves[e.key]);
        } else if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          zoomBy(1.25);
        } else if (e.key === "-") {
          e.preventDefault();
          zoomBy(0.8);
        }
      }}
    />
  );
}
