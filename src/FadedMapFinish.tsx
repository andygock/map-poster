import { useId } from "react";
import type { Theme } from "./palette";
import type { MapBox } from "./printLayouts";

export function FadedMapFinish({
  box,
  height,
  showMapBorder,
  hardEdge = false,
  theme,
}: {
  box: MapBox;
  height: number;
  showMapBorder: boolean;
  hardEdge?: boolean;
  theme: Pick<Theme, "ink" | "paper">;
}) {
  const fade = useId();
  const s = Math.min(1, height / 600);
  const gap = 7 * s;
  const { x, y, width } = box;
  const fadeHeight = 0.26 * box.height;
  // Opaque paper straddles the map edge to cover antialiased pixels there.
  const overlap = 3 * s;
  const paperOffset = (fadeHeight - overlap) / (fadeHeight + overlap);
  // Extend the rules around the caption while fading only the foot of the map.
  return (
    <g>
      {!hardEdge && (
        <>
          <defs>
            <linearGradient id={fade} x2="0" y2="1">
              <stop offset="0" stopColor={theme.paper} stopOpacity="0" />
              <stop offset="0.38" stopColor={theme.paper} stopOpacity="0.16" />
              <stop offset="0.7" stopColor={theme.paper} stopOpacity="0.72" />
              <stop offset={paperOffset} stopColor={theme.paper} />
            </linearGradient>
          </defs>
          <rect
            data-pdf-fade={fade}
            x={x}
            y={y + 0.74 * box.height}
            width={width}
            height={fadeHeight + overlap}
            fill={`url(#${fade})`}
          />
        </>
      )}
      {showMapBorder && (
        <g fill="none" stroke={theme.ink}>
          <rect
            x={x - gap}
            y={y - gap}
            width={width + 2 * gap}
            height={height - 2 * (y - gap)}
            strokeWidth={3.2 * s}
          />
          <rect
            x={x}
            y={y}
            width={width}
            height={height - 2 * y}
            strokeWidth={1.6 * s}
          />
        </g>
      )}
    </g>
  );
}
