import {
  defaultCoordinates,
  defaultMapBorder,
  type Template,
  templates,
} from "./artwork";
import { type CartouchePosition, centreCartouche } from "./cartouchePosition";
import { type City, cities } from "./maps";
import {
  homeView,
  limitPanY,
  type MapView,
  mapProjection,
  maximumZoom,
  minimumZoom,
} from "./mapView";
import { formats, themes } from "./palette";
import { maximumHeightScale, maximumReliefPitch } from "./reliefProjection";
import {
  type Camera,
  homeCamera,
  narrowestRelief,
  reliefHomeWidth,
  widestRelief,
} from "./useBuildingView";

export type PosterConfig = {
  city: City;
  theme: number;
  format: number;
  template: Template;
  cartouchePosition: CartouchePosition;
  showHeaderRule: boolean;
  showMapBorder: boolean;
  showCoordinates: boolean;
  landscape: boolean;
  camera: Camera;
  orbiting: boolean;
  angled: boolean;
  wireframe: boolean;
  reliefWidth: number;
  heightScale: number;
  terrainScale: number;
  view: MapView;
  caption: string;
  filetype: string;
  outlineFonts: boolean;
};

export const maximumTitleLength = 50;
const defaultTemplate = "Cityline";
export const defaultPoster: PosterConfig = {
  city: cities[0],
  theme: themes.findIndex(({ name }) => name === "Carbon"),
  format: 0,
  template: defaultTemplate,
  cartouchePosition: centreCartouche,
  showHeaderRule: false,
  showMapBorder: defaultMapBorder(defaultTemplate),
  showCoordinates: defaultCoordinates(defaultTemplate),
  landscape: false,
  camera: homeCamera,
  orbiting: true,
  angled: false,
  wireframe: false,
  reliefWidth: reliefHomeWidth,
  heightScale: 1,
  terrainScale: 0,
  view: homeView,
  caption: "",
  filetype: "PNG",
  outlineFonts: false,
};

function readNumber(
  params: URLSearchParams,
  key: string,
  minimum: number,
  maximum: number,
) {
  const raw = params.get(key);
  if (!raw?.trim()) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= minimum && value <= maximum
    ? value
    : undefined;
}

function readToggle(value: string | null, fallback: boolean) {
  if (value === "1") return true;
  if (value === "0") return false;
  return fallback;
}

function readCity(params: URLSearchParams): City {
  const id = params.get("city");
  const bundled = cities.find((city) => city.id === id);
  if (bundled) return bundled;
  const city = params.get("name");
  const country = params.get("country") ?? "";
  const region = params.get("region") ?? undefined;
  // Both tile renderers cap Web Mercator latitude at 85°.
  const lat = readNumber(params, "lat", -85, 85);
  const lon = readNumber(params, "lon", -180, 180);
  return id && city?.trim() && lat !== undefined && lon !== undefined
    ? { id, city, country, region, lat, lon }
    : defaultPoster.city;
}

export function readPosterConfig(params: URLSearchParams): PosterConfig {
  const city = readCity(params);
  const restoreLayout = (name: string | null) =>
    name === "Spine" ? "Headpiece" : name;
  const legacyLayout = params.get("template");
  const layout =
    legacyLayout === "Gallery" ? "Cityline" : restoreLayout(legacyLayout);
  const template =
    templates.find((entry) => entry === layout) ?? defaultPoster.template;
  const theme = themes.findIndex((entry) => entry.name === params.get("theme"));
  const { originY, unit } = mapProjection(city);
  const y = readNumber(
    params,
    "y",
    -Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER,
  );
  return {
    city,
    cartouchePosition: {
      x: readNumber(params, "plaqueX", 0, 1) ?? centreCartouche.x,
      y: readNumber(params, "plaqueY", 0, 1) ?? centreCartouche.y,
    },
    theme: theme === -1 ? defaultPoster.theme : theme,
    format: Math.max(
      0,
      formats.findIndex((entry) => entry.name === params.get("format")),
    ),
    template,
    showHeaderRule: params.get("headerRule") === "1",
    showMapBorder: readToggle(params.get("border"), defaultMapBorder(template)),
    showCoordinates: readToggle(
      params.get("coordinates"),
      defaultCoordinates(template),
    ),
    landscape: params.get("landscape") === "1",
    camera: {
      bearing:
        (readNumber(params, "bearing", 0, 360) ?? homeCamera.bearing) % 360,
      pitch:
        readNumber(params, "pitch", 15, maximumReliefPitch) ?? homeCamera.pitch,
    },
    orbiting: params.get("drag") !== "pan",
    angled: params.get("view") === "3d",
    wireframe: params.has("wireframe")
      ? params.get("wireframe") === "1"
      : params.get("view") === "3d" && params.get("theme") === "Cyanotype",
    reliefWidth:
      readNumber(params, "width", narrowestRelief, widestRelief) ??
      reliefHomeWidth,
    terrainScale:
      [1, 2, 3].find((value) => String(value) === params.get("terrain")) ?? 0,
    heightScale:
      readNumber(params, "heights", 1, maximumHeightScale) ??
      defaultPoster.heightScale,
    view: {
      x:
        readNumber(
          params,
          "x",
          -Number.MAX_SAFE_INTEGER,
          Number.MAX_SAFE_INTEGER,
        ) ?? homeView.x,
      y: y ? limitPanY(y, originY, unit) : homeView.y,
      zoom:
        readNumber(params, "zoom", minimumZoom, maximumZoom) ?? homeView.zoom,
    },
    caption: (params.get("title") ?? "").slice(0, maximumTitleLength),
    filetype:
      ["PDF", "SVG"].find((format) => format === params.get("file")) ??
      defaultPoster.filetype,
    outlineFonts: params.get("outlines") === "1",
  };
}

export function writePosterConfig(
  params: URLSearchParams,
  config: PosterConfig,
): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete("plain");
  const { city, camera, view } = config;
  // Bundled locations need only an ID. Links for searched places carry enough
  // information to restore the same location without another search.
  const custom = !cities.some((entry) => entry.id === city.id);
  const fields = {
    city: city.id === defaultPoster.city.id ? undefined : city.id,
    name: custom ? city.city : undefined,
    country: custom ? city.country : undefined,
    region: custom ? city.region : undefined,
    lat: custom ? city.lat : undefined,
    lon: custom ? city.lon : undefined,
    theme:
      config.theme === defaultPoster.theme
        ? undefined
        : themes[config.theme].name,
    format:
      config.format === defaultPoster.format
        ? undefined
        : formats[config.format].name,
    template:
      config.template === defaultPoster.template ? undefined : config.template,
    headerRule: config.showHeaderRule ? 1 : undefined,
    border:
      config.showMapBorder === defaultMapBorder(config.template)
        ? undefined
        : Number(config.showMapBorder),
    coordinates:
      config.showCoordinates === defaultCoordinates(config.template)
        ? undefined
        : Number(config.showCoordinates),
    plaqueX:
      config.cartouchePosition.x === centreCartouche.x
        ? undefined
        : config.cartouchePosition.x,
    plaqueY:
      config.cartouchePosition.y === centreCartouche.y
        ? undefined
        : config.cartouchePosition.y,
    landscape: config.landscape ? 1 : undefined,
    bearing: camera.bearing === homeCamera.bearing ? undefined : camera.bearing,
    pitch: camera.pitch === homeCamera.pitch ? undefined : camera.pitch,
    drag: config.orbiting ? undefined : "pan",
    wireframe: config.wireframe ? 1 : undefined,
    view: config.angled ? "3d" : undefined,
    terrain: config.terrainScale || undefined,
    heights: config.heightScale === 1 ? undefined : config.heightScale,
    width:
      config.reliefWidth === reliefHomeWidth ? undefined : config.reliefWidth,
    x: view.x === homeView.x ? undefined : view.x,
    y: view.y === homeView.y ? undefined : view.y,
    zoom: view.zoom === homeView.zoom ? undefined : view.zoom,
    title: config.caption || undefined,
    outlines: config.outlineFonts ? 1 : undefined,
    file:
      config.filetype === defaultPoster.filetype ? undefined : config.filetype,
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) next.delete(key);
    else next.set(key, String(value));
  }
  return next;
}
