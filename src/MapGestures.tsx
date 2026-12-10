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
  const units = useRef(1);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef({ x: 0, y: 0, scale: 1 });
  const wheeling = useRef(false);
  const pending = useRef({ x: 0, y: 0 });
  const raf = useRef(0);
  const flush = () => {
    const delta = pending.current;
    pending.current = { x: 0, y: 0 };
    raf.current = 0;
    const gesture = pinch.current;
    pinch.current = { x: 0, y: 0, scale: 1 };
    if (gesture.x || gesture.y) pan(gesture.x, gesture.y);
    if (gesture.scale !== 1) zoomBy(gesture.scale);
    if (delta.x || delta.y) (rotate.current ? orbit : pan)(delta.x, delta.y);
  };
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    let wheelFrame = 0;
    let wheelDelta = 0;
    let wheelEnd: ReturnType<typeof setTimeout>;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      wheelDelta += Math.max(-150, Math.min(150, e.deltaY));
      wheeling.current = true;
      setDragging(true);
      if (!wheelFrame)
        wheelFrame = requestAnimationFrame(() => {
          zoomBy(Math.exp(-wheelDelta * 0.003));
          wheelDelta = 0;
          wheelFrame = 0;
        });
      clearTimeout(wheelEnd);
      wheelEnd = setTimeout(() => {
        wheeling.current = false;
        if (!pointer.current) setDragging(false);
      }, 140);
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", wheel);
      clearTimeout(wheelEnd);
      cancelAnimationFrame(wheelFrame);
      cancelAnimationFrame(raf.current);
      wheeling.current = false;
      setDragging(false);
    };
  }, [zoomBy, setDragging]);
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
        if (angled && e.pointerType === "touch" && touches.current.size < 2) {
          touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          e.currentTarget.setPointerCapture(e.pointerId);
        }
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
        const bounds = e.currentTarget.getBoundingClientRect();
        units.current = angled
          ? 1000 / bounds.width
          : Math.min(1000 / bounds.width, 800 / bounds.height);
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        setDragging(true);
      }}
      onPointerMove={(e) => {
        const touch = touches.current.get(e.pointerId);
        if (touch) {
          const other = [...touches.current.entries()].find(
            ([id]) => id !== e.pointerId,
          )?.[1];
          touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (other) {
            const before = Math.hypot(touch.x - other.x, touch.y - other.y);
            const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
            if (before > 1 && after > 1) pinch.current.scale *= after / before;
            pinch.current.x += ((touch.x - e.clientX) * units.current) / 2;
            pinch.current.y += ((touch.y - e.clientY) * units.current) / 2;
            if (!raf.current) raf.current = requestAnimationFrame(flush);
            return;
          }
        }
        const previous = pointer.current;
        if (previous?.id !== e.pointerId) return;
        const unitsPerPixel = rotate.current ? 1 : units.current;
        pending.current.x += (previous.x - e.clientX) * unitsPerPixel;
        pending.current.y += (previous.y - e.clientY) * unitsPerPixel;
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        if (!raf.current) raf.current = requestAnimationFrame(flush);
      }}
      onLostPointerCapture={(e) => {
        touches.current.delete(e.pointerId);
        const remaining = touches.current.entries().next().value;
        if (!remaining && pointer.current?.id !== e.pointerId) return;
        pointer.current = remaining
          ? { id: remaining[0], ...remaining[1] }
          : null;
        cancelAnimationFrame(raf.current);
        flush();
        if (!pointer.current && !wheeling.current) setDragging(false);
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
