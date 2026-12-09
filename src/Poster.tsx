import type { Ref } from "react";
import type { City, MapGeometry } from "./maps";
import type { Theme } from "./palette";
export function coordinates(c: City) {
  return [
    `${Math.abs(c.lat).toFixed(4)}° ${c.lat >= 0 ? "N" : "S"}`,
    `${Math.abs(c.lon).toFixed(4)}° ${c.lon >= 0 ? "E" : "W"}`,
  ];
}

export function Streets({ data, t }: { data: MapGeometry; t: Theme }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d={data.parks} fill={t.parks} />
      <path d={data.water} fill={t.water} />
      <path
        d={data.minorRoads}
        fill="none"
        stroke={t.minor}
        strokeWidth={1.0}
      />
      <path d={data.mainRoads} fill="none" stroke={t.main} strokeWidth={2.6} />
    </g>
  );
}
export function Poster({
  raster,
  caption,
  city,
  data,
  t,
  w,
  h,
  centre,
  viewBox,
  svgRef,
}: {
  raster?: string;
  caption: string;
  city: City;
  data: MapGeometry;
  t: Theme;
  w: number;
  h: number;
  centre: City;
  viewBox: string;
  svgRef: Ref<SVGSVGElement>;
}) {
  const height = (600 * h) / w,
    margin = 23,
    mapHeight = height - 228;
  const [lat, lon] = coordinates(centre);
  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 600 ${height}`}
      width={`${w}mm`}
      height={`${h}mm`}
      role="img"
      aria-label={`${city.city} map poster in ${t.name}`}
    >
      <title>
        {city.city}, {city.country}
      </title>
      <metadata>
        Map data © OpenStreetMap contributors
        (https://www.openstreetmap.org/copyright), © OpenMapTiles, OpenFreeMap.
      </metadata>
      <rect width="600" height={height} fill={t.paper} />
      <svg
        aria-hidden="true"
        x={margin}
        y={margin}
        width={600 - margin * 2}
        height={mapHeight}
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid slice"
      >
        <rect width="1000" height="800" fill={t.land} />
        <g data-vector-map="" display={raster ? "none" : undefined}>
          <Streets data={data} t={t} />
        </g>
        {raster && (
          <image
            data-preview-image=""
            href={raster}
            width="1000"
            height="800"
          />
        )}
      </svg>
      <g transform="translate(544 60)" fill={t.ink} stroke={t.ink}>
        <circle r="23" fill={t.paper} strokeWidth=".85" />
        <text
          y="-8"
          fontSize="9"
          fontFamily="Georgia,serif"
          textAnchor="middle"
          stroke="none"
        >
          N
        </text>
        <path d="M0 -4L-6 13 0 9 6 13Z" fill={t.paper} strokeWidth="1" />
        <path d="M0 -4L-6 13 0 9Z" stroke="none" />
      </g>
      <g fill={t.ink} textAnchor="middle" fontFamily="Georgia,serif">
        <text
          x="300"
          y={height - 113}
          fontSize={Math.min(94, 825 / Math.max(1, caption.length))}
          letterSpacing="-.035em"
        >
          {caption}
        </text>
        <text x="300" y={height - 76} fontStyle="italic" fontSize="28">
          {city.country}
        </text>
      </g>
      <g stroke={t.ink} strokeWidth=".9">
        <path d={`M238 ${height - 51}h52m20 0h52`} />
        <path d={`M300 ${height - 55}l4 4-4 4-4-4z`} fill={t.ink} />
      </g>
      <text
        x="300"
        y={height - 26}
        textAnchor="middle"
        fontFamily="monospace"
        letterSpacing="1.6"
        fontSize="11"
        fill={t.ink}
      >
        {lat} · {lon}
      </text>
      <text
        x="300"
        y={height - 8}
        fontFamily="sans-serif"
        textAnchor="middle"
        fontSize="5.8"
        fill={t.ink}
      >
        © OpenStreetMap contributors · openstreetmap.org/copyright ·
        OpenMapTiles · OpenFreeMap
      </text>
    </svg>
  );
}
