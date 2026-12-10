import { cartouchePath, cartoucheScale } from "./cartouchePosition";
import type { Theme } from "./palette";
import type { PrintLayout, printDesign } from "./printLayouts";

const fadeTitleTracking = 0.16;
const fadeLocationTracking = 0.22;
const plaqueTitleTracking = 0.2;
const plaqueLocationTracking = 0.36;
export const plaqueFamily = "Arial,Helvetica,sans-serif";

type Props = {
  fontFamily?: string;
  layout: PrintLayout;
  design: ReturnType<typeof printDesign>;
  height: number;
  showHeaderRule: boolean;
  showPlaqueBorder?: boolean;
  theme: Pick<Theme, "ink" | "paper">;
  caption: string;
  location: string;
  coordinates?: string;
  captionWidth: number;
  locationWidth: number;
};

function CartouchePlaque({
  x,
  y,
  scale,
  ink,
  paper,
}: {
  x: number;
  y: number;
  scale: number;
  ink: string;
  paper: string;
}) {
  // Keep the plaque at full width for long titles while scaling its height with the lettering.
  return (
    <g transform={`translate(${x} ${y}) scale(1 ${scale})`}>
      <path d={cartouchePath} fill={paper} stroke={ink} strokeWidth="1.5" />
      <g fill="none" stroke={ink} strokeWidth=".8">
        <path d="M-146-47C-84-47-66-59 0-59S84-47 146-47H184Q198-47 199-32Q217-32 218-17Q230-15 236 0Q230 15 218 17Q217 32 200 32Q198 41 184 41H146C84 41 66 49 0 49S-84 41-146 41H-184Q-198 41-200 32Q-217 32-218 17Q-230 15-236 0Q-230-15-218-17Q-217-32-199-32Q-198-47-184-47Z" />
        {[-1, 1].map((side) => (
          <g key={side} transform={`scale(${side} 1)`}>
            <path d="M178-39C193-40 188-20 202-18C212-17 217-9 214-3C210 5 199 3 200-3C201-7 207-7 207-3 M178 34C193 35 188 18 202 16C210 15 217 9 214 3 M184-22C198-15 187-8 195-1C188 6 195 14 184 18" />
            <path d="M212-3 217 0 212 3 207 0Z M1-48C9-49 13-54 22-53C31-52 33-48 26-47C23-47 22-49 24-50 M1 39C9 40 13 44 22 43C31 42 33 38 26 37C23 37 22 39 24 40" />
          </g>
        ))}
        <path d="M0-53 3-49 0-45-3-49Z M0 35 3 39 0 43-3 39Z" fill={ink} />
      </g>
    </g>
  );
}

export function PrintLettering({
  fontFamily = "Georgia,serif",
  layout,
  design,
  height,
  showHeaderRule,
  showPlaqueBorder,
  theme,
  caption,
  location,
  coordinates,
  captionWidth,
  locationWidth,
}: Props) {
  const { box, lettering: l } = design;
  const s = Math.min(1, height / 600);
  const { ink, paper } = theme;
  if (layout === "Plaque") {
    const lineWidth = l.width - 24 * s;
    // Collapse the coordinate row while keeping the plaque's bottom inset.
    const removedRow = coordinates ? 0 : 24 * s;
    const titleY = l.y + removedRow;
    const titleWidth =
      captionWidth + plaqueTitleTracking * Array.from(caption).length;
    const subtitleWidth =
      locationWidth + plaqueLocationTracking * Array.from(location).length;
    return (
      <g fill={ink} fontFamily={plaqueFamily} textAnchor="middle">
        <rect
          x={l.x - l.width / 2}
          y={titleY - 34 * s}
          width={l.width}
          height={100 * s - removedRow}
          fill={paper}
          stroke={showPlaqueBorder ? ink : undefined}
          strokeWidth={0.85 * s}
        />
        <text
          x={l.x}
          y={titleY}
          fontSize={Math.min(l.size, lineWidth / titleWidth)}
          fontWeight="700"
          letterSpacing={`${plaqueTitleTracking}em`}
        >
          {caption}
        </text>
        <text
          x={l.x}
          y={titleY + 26 * s}
          fontSize={Math.min(12 * s, lineWidth / subtitleWidth)}
          letterSpacing={`${plaqueLocationTracking}em`}
        >
          {location}
        </text>
        {coordinates && (
          <text
            x={l.x}
            y={l.y + 50 * s}
            fontSize={11 * s}
            fillOpacity=".62"
            letterSpacing=".05em"
          >
            {coordinates}
          </text>
        )}
      </g>
    );
  }
  if (layout === "Fade") {
    const titleWidth =
      captionWidth + fadeTitleTracking * Array.from(caption).length;
    const subtitleWidth =
      locationWidth + fadeLocationTracking * Array.from(location).length;
    return (
      <g fill={ink} fontFamily={fontFamily} textAnchor="middle">
        {coordinates && (
          <text
            x={l.x}
            y={l.y - 44 * s}
            fontSize={13 * s}
            letterSpacing={`${fadeLocationTracking}em`}
          >
            {coordinates}
          </text>
        )}
        <text
          x={l.x}
          y={l.y}
          fontSize={Math.min(l.size, l.width / titleWidth)}
          letterSpacing={`${fadeTitleTracking}em`}
        >
          {caption}
        </text>
        <text
          x={l.x}
          y={l.y + 27 * s}
          fontSize={Math.min(13 * s, l.width / subtitleWidth)}
          letterSpacing={`${fadeLocationTracking}em`}
        >
          {location}
        </text>
      </g>
    );
  }
  return (
    <g fill={ink} fontFamily={fontFamily}>
      {layout === "Headpiece" && showHeaderRule && (
        <path d={`M0 ${box.y - 9 * s}H600`} stroke={ink} />
      )}
      {layout === "Cartouche" && (
        <CartouchePlaque
          x={l.x}
          y={l.y}
          scale={cartoucheScale(height)}
          ink={ink}
          paper={paper}
        />
      )}
      <g transform={`translate(${l.x} ${l.y})`} textAnchor="middle">
        <text
          fontStyle={layout === "Cartouche" ? "italic" : undefined}
          fontSize={Math.min(l.size, l.width / captionWidth)}
        >
          {caption}
        </text>
        <text y={23 * s} fontSize={Math.min(12 * s, l.width / locationWidth)}>
          {location}
        </text>
      </g>
    </g>
  );
}
