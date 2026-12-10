import { cartouchePath, cartoucheScale } from "./cartouchePosition";
import type { Theme } from "./palette";
import type { PrintLayout, printDesign } from "./printLayouts";

type Props = {
  fontFamily?: string;
  layout: PrintLayout;
  design: ReturnType<typeof printDesign>;
  height: number;
  detail: boolean;
  theme: Pick<Theme, "ink" | "paper">;
  caption: string;
  location: string;
  captionWidth: number;
  locationWidth: number;
};

function CartouchePlaque({
  x,
  y,
  scale,
  ink,
  paper,
  detail,
}: {
  x: number;
  y: number;
  scale: number;
  ink: string;
  paper: string;
  detail: boolean;
}) {
  // Keep the plaque at full width for long titles while scaling its height with the lettering.
  return (
    <g transform={`translate(${x} ${y}) scale(1 ${scale})`}>
      <path
        d={cartouchePath}
        fill={paper}
        stroke={detail ? ink : undefined}
        strokeWidth="1.5"
      />
      {detail && (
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
      )}
    </g>
  );
}

function SurveyRules({
  x,
  height,
  scale,
  ink,
  detail,
}: {
  x: number;
  height: number;
  scale: number;
  ink: string;
  detail: boolean;
}) {
  const right = 600 - x;
  return (
    <g fill="none" stroke={ink}>
      <path
        d={`M${x} ${height - 86 * scale}H${right}`}
        strokeWidth={1.35 * scale}
      />
      <path
        d={`M${x} ${height - 82 * scale}H${right} M${x} ${height - 15 * scale}H${right}`}
        strokeWidth={0.65 * scale}
      />
      {detail && (
        <g
          transform={`translate(${right} ${height}) scale(${scale})`}
          strokeWidth=".8"
        >
          <path d="M-72 -90V-11 M0 -90V-78 M0 -19V-11" />
          <g transform="translate(-36 -48.5)">
            <path d="M-29 0H-12 M12 0H29 M0 -27V-12 M0 12V27" />
            <circle r="9" />
            <path d="M-5 0H5 M0 -5V5" strokeWidth="1.2" />
          </g>
        </g>
      )}
    </g>
  );
}

export function PrintLettering({
  fontFamily = "Georgia,serif",
  layout,
  design,
  detail,
  height,
  theme,
  caption,
  location,
  captionWidth,
  locationWidth,
}: Props) {
  const { box, lettering: l } = design;
  const s = Math.min(1, height / 600);
  const { ink, paper } = theme;
  return (
    <g fill={ink} fontFamily={fontFamily}>
      {layout === "Headpiece" && detail && (
        <path d={`M0 ${box.y - 9 * s}H600`} stroke={ink} />
      )}
      {layout === "Cartouche" && (
        <CartouchePlaque
          x={l.x}
          y={l.y}
          scale={cartoucheScale(height)}
          ink={ink}
          paper={paper}
          detail={detail}
        />
      )}
      {layout === "Survey sheet" && (
        <SurveyRules
          x={l.x}
          height={height}
          scale={s}
          ink={ink}
          detail={detail}
        />
      )}
      <g transform={`translate(${l.x} ${l.y})`} textAnchor={l.align}>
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
