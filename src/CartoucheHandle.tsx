import { useRef } from "react";
import styles from "./CartoucheHandle.module.css";
import {
  type CartouchePosition,
  cartoucheCentre,
  cartouchePath,
  cartoucheScale,
  centreCartouche,
} from "./cartouchePosition";

const moves: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function sheetPoint(svg: SVGSVGElement | null, x: number, y: number) {
  const matrix = svg?.getScreenCTM();
  return matrix ? new DOMPoint(x, y).matrixTransform(matrix.inverse()) : null;
}

export function CartoucheHandle({
  height,
  position,
  onChange,
}: {
  height: number;
  position: CartouchePosition;
  onChange: (position: CartouchePosition) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const pointer = useRef<{ id: number; offsetX: number; offsetY: number }>(
    null,
  );
  const centre = cartoucheCentre(height, position);

  function moveTo(x: number, y: number) {
    const next = cartoucheCentre(height, { x: x / 600, y: y / height });
    if (next.x !== centre.x || next.y !== centre.y) {
      onChange({ x: next.x / 600, y: next.y / height });
    }
  }

  return (
    <div
      role="application"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the plaque handles keyboard movement.
      tabIndex={0}
      aria-label="Cartouche position. Drag or use arrow keys to move. Hold Shift for larger steps. Press Home to centre."
      className={styles.handle}
      onPointerDown={(event) => {
        if (event.button !== 0 || pointer.current) return;
        const point = sheetPoint(svg.current, event.clientX, event.clientY);
        if (!point) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pointer.current = {
          id: event.pointerId,
          offsetX: point.x - centre.x,
          offsetY: point.y - centre.y,
        };
      }}
      onPointerMove={(event) => {
        const active = pointer.current;
        if (active?.id !== event.pointerId) return;
        const point = sheetPoint(svg.current, event.clientX, event.clientY);
        if (point) moveTo(point.x - active.offsetX, point.y - active.offsetY);
      }}
      onLostPointerCapture={(event) => {
        if (pointer.current?.id === event.pointerId) pointer.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key === "Home") {
          event.preventDefault();
          onChange(centreCartouche);
          return;
        }
        const move = Object.hasOwn(moves, event.key) && moves[event.key];
        if (!move) return;
        const step = event.shiftKey ? 15 : 3;
        event.preventDefault();
        moveTo(centre.x + move[0] * step, centre.y + move[1] * step);
      }}
    >
      <svg
        ref={svg}
        aria-hidden="true"
        className={styles.overlay}
        viewBox={`0 0 600 ${height}`}
      >
        <g
          transform={`translate(${centre.x} ${centre.y}) scale(1 ${cartoucheScale(height)})`}
        >
          <path className={styles.focus} d={cartouchePath} />
          <path className={styles.hit} d={cartouchePath} />
        </g>
      </svg>
    </div>
  );
}
