import { type Ref, useMemo } from "react";
import {
  type MapBox,
  mainRoadWidth,
  minorRoadWidth,
  printMargin,
  type Template,
} from "./artwork";
import { GroundPreview } from "./GroundPreview";
import type { City, MapGeometry } from "./maps";
import { PrintLettering } from "./PrintLettering";
import type { Theme } from "./palette";
import { isPrintLayout, printDesign } from "./printLayouts";
import type { Camera } from "./useBuildingView";

export function coordinates(c: City) {
  return [
    `${Math.abs(c.lat).toFixed(4)}° ${c.lat >= 0 ? "N" : "S"}`,
    `${Math.abs(c.lon).toFixed(4)}° ${c.lon >= 0 ? "E" : "W"}`,
  ];
}

function Streets({
  data,
  t,
  inkScale,
}: {
  data: MapGeometry;
  t: Theme;
  inkScale: number;
}) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d={data.parks} fill={t.parks} />
      <path d={data.water} fill={t.water} />
      {data.footprints && (
        <path d={data.footprints} fill={t.ink} opacity=".14" />
      )}
      <path
        d={data.minorRoads}
        fill="none"
        stroke={t.minor}
        strokeWidth={minorRoadWidth * inkScale}
      />
      <path
        d={data.mainRoads}
        fill="none"
        stroke={t.main}
        strokeWidth={mainRoadWidth * inkScale}
      />
    </g>
  );
}

type Props = {
  template: Template;
  detail: boolean;
  box: MapBox;
  raster?: string;
  inkScale: number;
  relief?: string;
  camera: Camera;
  reliefWidth: number;
  angled: boolean;
  caption: string;
  city: City;
  data?: MapGeometry;
  t: Theme;
  w: number;
  h: number;
  centre: City;
  viewBox: string;
  svgRef: Ref<SVGSVGElement>;
};

export function Poster({
  box,
  template,
  detail,
  raster,
  inkScale,
  relief,
  camera,
  reliefWidth,
  angled,
  caption,
  city,
  data,
  t,
  w,
  h,
  centre,
  viewBox,
  svgRef,
}: Props) {
  const height = (600 * h) / w,
    mapHeight = box.height,
    mapWidth = box.width,
    mapTop = box.y;
  const letteringScale = Math.min(1, height / 600);
  const right = 600 / letteringScale - printMargin;
  const [lat, lon] = coordinates(centre);
  const design = isPrintLayout(template)
    ? printDesign(template, height, detail)
    : undefined;
  const location = [city.country, lat, lon].filter(Boolean).join("  ·  ");
  const [captionWidth, locationWidth] = useMemo(() => {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx)
      return [Math.max(1, caption.length), Math.max(1, location.length)];
    ctx.font = "italic 100px Georgia,serif";
    const italic = ctx.measureText(caption).width;
    ctx.font = "100px Georgia,serif";
    return [
      Math.max(1, italic, ctx.measureText(caption).width) / 100,
      Math.max(1, ctx.measureText(location).width) / 100,
    ];
  }, [caption, location]);
  // Reserve the right-hand column for coordinates, even for wide or non-Latin titles.
  const titleSize = useMemo(() => {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return 48;
    ctx.font = "76px Baskerville, Georgia, serif";
    return Math.min(
      76,
      (76 * 397) / Math.max(1, ctx.measureText(caption).width),
    );
  }, [caption]);
  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 600 ${height}`}
      width={`${w}mm`}
      height={`${h}mm`}
      role="img"
      aria-label={`${city.city} ${angled ? "3D " : ""}map poster in ${t.name}`}
    >
      <title>{[city.city, city.country].filter(Boolean).join(", ")}</title>
      <metadata>
        Map data © OpenStreetMap contributors
        (https://www.openstreetmap.org/copyright), © OpenMapTiles, OpenFreeMap.
      </metadata>
      <defs>
        {design?.path && (
          <clipPath id="poster-map-window">
            <path d={design.path} transform={`translate(${box.x} ${box.y})`} />
          </clipPath>
        )}
        <linearGradient
          id="paper-transition"
          x1="0"
          y1="0"
          x2="0"
          y2="1"
          gradientUnits="objectBoundingBox"
        >
          <stop offset="0" stopColor={t.paper} stopOpacity="0" />
          <stop offset=".55" stopColor={t.paper} stopOpacity=".46" />
          <stop offset=".97" stopColor={t.paper} />
        </linearGradient>
      </defs>
      <rect width="600" height={height} fill={t.paper} />
      {template === "Gallery" && (
        <g fill="none" stroke={t.ink}>
          <rect
            x={box.x - 5}
            y={box.y - 5}
            width={box.width + 10}
            height={box.height + 10}
            strokeWidth=".85"
          />
        </g>
      )}
      <g clipPath={design?.path ? "url(#poster-map-window)" : undefined}>
        <rect
          x={box.x}
          y={mapTop}
          width={mapWidth}
          height={mapHeight}
          fill={t.land}
        />
        {angled ? (
          <svg
            aria-hidden="true"
            x={box.x}
            y={mapTop}
            width={mapWidth}
            height={mapHeight}
            viewBox={`0 0 1000 ${(1000 * mapHeight) / mapWidth}`}
          >
            <GroundPreview
              centre={centre}
              camera={camera}
              widthMetres={reliefWidth}
              height={(1000 * mapHeight) / mapWidth}
              theme={t}
            />
            {relief && (
              <image
                data-relief-image=""
                href={relief}
                width="1000"
                height={(1000 * mapHeight) / mapWidth}
              />
            )}
          </svg>
        ) : (
          <svg
            aria-hidden="true"
            x={box.x}
            y={mapTop}
            width={mapWidth}
            height={mapHeight}
            viewBox={viewBox}
            preserveAspectRatio="xMidYMid slice"
          >
            <g data-vector-map="" display={raster ? "none" : undefined}>
              {data && <Streets data={data} t={t} inkScale={inkScale} />}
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
        )}
      </g>
      {template === "Gallery" && (
        <rect
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          fill="none"
          stroke={t.ink}
          strokeWidth=".7"
        />
      )}
      {design && isPrintLayout(template) && (
        <PrintLettering
          layout={template}
          design={design}
          height={height}
          detail={detail}
          theme={t}
          caption={caption}
          location={location}
          captionWidth={captionWidth}
          locationWidth={locationWidth}
        />
      )}
      {template === "Editorial" && (
        <>
          {" "}
          <rect
            x="0"
            y={mapHeight - 108 * letteringScale}
            width="600"
            height={108 * letteringScale + 1}
            fill="url(#paper-transition)"
          />
          <g
            fill={t.ink}
            transform={`translate(0 ${height * (1 - letteringScale)}) scale(${letteringScale})`}
          >
            <text
              x={printMargin}
              y={height - 139}
              fontFamily="Georgia,serif"
              fontSize="11.2"
              letterSpacing="2.8"
            >
              {city.country.toLocaleUpperCase()}
            </text>
            <text
              x={printMargin - 2}
              y={height - 62}
              fontFamily="Baskerville, Georgia, serif"
              fontSize={titleSize}
              letterSpacing="-.045em"
            >
              {caption}
            </text>
            <g
              fontFamily="monospace"
              fontSize="8.6"
              letterSpacing="1.25"
              textAnchor="end"
            >
              <text x={right} y={height - 76}>
                {lat}
              </text>
              <text x={right} y={height - 62}>
                {lon}
              </text>
            </g>
            <path
              d={`M${printMargin} ${height - 45}H${right}`}
              stroke={t.ink}
              strokeWidth=".7"
            />
            <text
              x={printMargin}
              y={height - 27}
              fontFamily="Georgia,serif"
              fontSize="8.4"
              fontStyle="italic"
            >
              {angled ? "Architectural relief" : "Street plan"}
            </text>
          </g>
        </>
      )}
      {(template === "Gallery" || template === "Cityline") && (
        <g
          fontFamily="Arial,Helvetica,sans-serif"
          textAnchor="middle"
          fill={t.ink}
        >
          <text
            x="300"
            y={height - (template === "Gallery" ? 64 : 43) * letteringScale}
            fontSize={Math.min(
              31 * letteringScale,
              680 / Math.max(1, Array.from(caption).length),
            )}
            fontWeight="600"
            letterSpacing={template === "Gallery" ? "0.115em" : ".19em"}
          >
            {caption.toLocaleUpperCase()}
          </text>
          <text
            x="300"
            y={height - (template === "Gallery" ? 42 : 21) * letteringScale}
            fontSize={(template === "Gallery" ? 16 : 11.5) * letteringScale}
            letterSpacing={template === "Gallery" ? ".19em" : ".08em"}
          >
            {city.country.toLocaleUpperCase()}
          </text>
          {template === "Gallery" && (
            <text
              x="300"
              y={height - 22 * letteringScale}
              fontSize={11.5 * letteringScale}
              letterSpacing=".095em"
              fill={t.ink}
              opacity=".51"
            >
              {lat} / {lon}
            </text>
          )}
        </g>
      )}
      {template === "Masthead" && (
        <g fill={t.ink} transform={`scale(${letteringScale})`}>
          <text
            x={printMargin}
            y="34"
            fontFamily="Georgia,serif"
            letterSpacing="2.6"
            fontSize="10.5"
          >
            {city.country.toLocaleUpperCase()}
          </text>
          <text
            x={printMargin - 2}
            y="107"
            fontFamily="Georgia,serif"
            fontSize={titleSize}
            letterSpacing="-.04em"
          >
            {caption}
          </text>
          <g
            textAnchor="end"
            fontFamily="monospace"
            fontSize="9"
            letterSpacing="1"
          >
            <text x={right} y="91">
              {lat}
            </text>
            <text x={right} y="107">
              {lon}
            </text>
          </g>
          <path
            d={`M${printMargin} 126H${right}`}
            stroke={t.ink}
            strokeWidth=".65"
          />
        </g>
      )}
    </svg>
  );
}
