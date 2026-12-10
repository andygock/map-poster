import { useId } from "react";
import { mainRoadWidth, minorRoadWidth } from "./artwork";
import type { MapGeometry } from "./maps";
import type { Theme } from "./palette";

// Build each print screen as a single vector path and clip it to the actual
// feature. The PDF and SVG then share the same marks without a raster filter.
const dotRows = Array.from(
  { length: 201 },
  (_, i) => `M${i % 2 ? -2 : 0} ${i * 4}h1004`,
).join("");
const waves = Array.from(
  { length: 68 },
  (_, i) => `M-12 ${i * 12}${"q6 -7 12 0t12 0".repeat(43)}`,
).join("");

export function PrintmakingMap({
  data,
  t,
  inkScale,
}: {
  data: MapGeometry;
  t: Theme;
  inkScale: number;
}) {
  const clip = useId();
  const overprint = t.finish === "overprint";
  const stitch = t.finish === "stitch";
  const cut = t.finish === "cut";
  const minor = minorRoadWidth * inkScale,
    major = mainRoadWidth * inkScale;
  const shadow = `translate(${1.2 * inkScale} ${1.7 * inkScale})`;
  const stitchDash = `${2.8 * inkScale} ${1.6 * inkScale}`;
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      {cut && (
        <path d={data.parks} transform={shadow} fill={t.ink} opacity=".48" />
      )}
      <path d={data.parks} fill={t.parks} />
      <path d={data.water} fill={cut ? t.ink : t.water} />
      {cut && data.water && (
        <g>
          <defs>
            <clipPath id={clip}>
              <path d={data.water} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clip})`}>
            <path d={data.water} transform={shadow} fill={t.water} />
          </g>
        </g>
      )}
      {(stitch || overprint) && (
        <g>
          <defs>
            <clipPath id={clip}>
              <path d={stitch ? data.water : data.parks} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clip})`} fill="none">
            {overprint ? (
              <path
                d={dotRows}
                stroke={t.main}
                strokeWidth="1.35"
                strokeDasharray=".1 3.9"
                opacity=".8"
              />
            ) : (
              <path
                d={waves}
                stroke={t.minor}
                strokeWidth=".72"
                strokeDasharray="2.6 1.6"
                opacity=".72"
              />
            )}
          </g>
        </g>
      )}
      {data.footprints && (
        <g>
          {cut && (
            <path
              d={data.footprints}
              transform={shadow}
              fill={t.ink}
              opacity=".48"
            />
          )}
          <path
            d={data.footprints}
            fill={t.footprint}
            opacity={cut ? 1 : 0.68}
          />
        </g>
      )}
      <g fill="none">
        <path
          d={data.minorRoads}
          stroke={t.minor}
          strokeWidth={minor}
          strokeDasharray={stitch ? stitchDash : undefined}
        />
        {cut && (
          <path
            d={data.mainRoads}
            transform={shadow}
            stroke={t.ink}
            strokeWidth={major * 1.85}
            opacity=".55"
          />
        )}
        {overprint && (
          <path
            d={data.mainRoads}
            transform={`translate(${inkScale} ${0.65 * inkScale})`}
            stroke={t.water}
            strokeWidth={major * 1.5}
          />
        )}
        {stitch && (
          <path d={data.mainRoads} stroke={t.water} strokeWidth={major * 2.2} />
        )}
        <path
          d={data.mainRoads}
          stroke={t.main}
          strokeWidth={major * (cut ? 1.85 : 1.35)}
          strokeDasharray={stitch ? stitchDash : undefined}
        />
      </g>
    </g>
  );
}
