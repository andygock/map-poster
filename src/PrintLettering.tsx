import type { Theme } from "./palette";
import type { PrintLayout, printDesign } from "./printLayouts";

type Props = {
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

export function PrintLettering({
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
  const { box, path, lettering: l } = design;
  const s = Math.min(1, height / 600);
  const { ink, paper } = theme;
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  return (
    <g fill={ink} fontFamily="Georgia,serif">
      {layout === "Meridian" &&
        detail &&
        Array.from({ length: 48 }, (_, i) => (
          <path
            key={i.toString()}
            transform={`rotate(${i * 7.5} ${cx} ${cy})`}
            d={`M${cx} ${box.y - 3 * s}v-${(i % 4 === 0 ? 12 : 5) * s}`}
            stroke={ink}
            strokeWidth={s}
          />
        ))}
      {layout === "Portico" && detail && (
        <path
          d={path}
          transform={`translate(${box.x} ${box.y})`}
          fill="none"
          stroke={ink}
          strokeWidth={3 * s}
        />
      )}
      {layout === "Spine" && detail && (
        <path d={`M${box.x - 9 * s} 0V${height}`} stroke={ink} />
      )}
      {layout === "Postcard" && (
        <>
          <path
            d={`M357 ${24 * s}V${height - 24 * s} M376 ${height * 0.71}H570 M376 ${height * 0.77}H570 M376 ${height * 0.83}H570`}
            fill="none"
            stroke={ink}
            strokeWidth={s}
            opacity=".6"
          />
          {detail && (
            <g
              transform={`translate(568 ${32 * s}) scale(${s})`}
              fill="none"
              stroke={ink}
            >
              <rect
                x="-61"
                width="61"
                height="75"
                strokeDasharray="4 3"
                strokeWidth="3"
              />
              <rect x="-54" y="7" width="47" height="61" />
              <circle cx="-30.5" cy="37.5" r="13" />
              <path d="M-50 52l13-16 10 10 8-7 9 13" />
            </g>
          )}
        </>
      )}
      {layout === "Filmstrip" &&
        [box.y - 31 * s, box.y + box.height].map((y) => (
          <g key={y}>
            <rect y={y} width="600" height={31 * s} />
            {detail &&
              Array.from({ length: 21 }, (_, i) => (
                <rect
                  key={i.toString()}
                  x={8 + i * 28}
                  y={y + 9 * s}
                  width="13"
                  height={13 * s}
                  rx={3 * s}
                  fill={paper}
                />
              ))}
          </g>
        ))}
      {layout === "Ticket" && detail && (
        <path
          d={`M${box.x} ${box.y + box.height + 21 * s}h${box.width}`}
          stroke={ink}
          strokeDasharray={`${7 * s} ${5 * s}`}
        />
      )}
      {layout === "Cartouche" && (
        <g transform={`translate(300 ${height / 2})`}>
          <rect
            x="-198"
            y={-56 * s}
            width="396"
            height={101 * s}
            fill={paper}
          />
          {detail && (
            <rect
              x="-192"
              y={-50 * s}
              width="384"
              height={89 * s}
              fill="none"
              stroke={ink}
            />
          )}
        </g>
      )}
      {layout === "Honeycomb" && detail && (
        <path
          d={path}
          transform={`translate(${box.x + box.width * 0.025} ${box.y + box.height * 0.025}) scale(.95)`}
          fill="none"
          stroke={paper}
          strokeWidth={3 * s}
        />
      )}
      <g
        transform={`translate(${l.x} ${l.y}) rotate(${l.angle})`}
        textAnchor={l.align}
      >
        <text
          fontStyle={
            layout === "Postcard" || layout === "Cartouche"
              ? "italic"
              : undefined
          }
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
