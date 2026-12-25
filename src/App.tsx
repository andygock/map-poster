import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  CodeXml,
  Crosshair,
  Database,
  Globe2,
  Hand,
  Minus,
  Orbit,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  Scan,
  X,
} from "lucide-react";
import {
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "wouter";
import {
  ActivityStatus,
  startActivity,
  startMapActivity,
} from "./ActivityStatus";
import { embedAntiqueFont, waitForAntiqueFont } from "./antiqueFont";
import {
  artworkBox,
  defaultCoordinates,
  defaultMapBorder,
  printPalette,
} from "./artwork";
import terrainCreditsUrl from "./assets/terrain-credits.txt?url&no-inline";
import { CartoucheHandle } from "./CartoucheHandle";
import { CityPicker } from "./CityPicker";
import { centreCartouche } from "./cartouchePosition";
import { assetDataUrl } from "./exportAsset";
import { isHistoricTheme } from "./historicStyles";
import { MapGestures } from "./MapGestures";
import {
  loadCachedDetailedRoads,
  loadDetailedRoads,
  mapWidthMetres,
  type RoadFrame,
} from "./maps";
import {
  groundCircumference,
  homeView,
  type MapView,
  maximumZoom,
  minimumZoom,
  printRoadFrame,
  viewportZoomLevel,
} from "./mapView";
import { isPlateTheme } from "./PlateMap";
import { coordinates, Poster } from "./Poster";
import { formats, themes } from "./palette";
import {
  defaultPoster,
  maximumTitleLength,
  writePosterConfig,
} from "./posterConfig";
import { setPrintResolution } from "./printResolution";
import {
  maximumHeightScale,
  maximumReliefPitch,
  reliefPan,
} from "./reliefProjection";
import styles from "./studio.module.css";
import { TemplatePicker } from "./TemplatePicker";
import {
  homeCamera,
  narrowestRelief,
  reliefHomeWidth,
  useBuildingView,
  widestRelief,
} from "./useBuildingView";
import { useMapFrame } from "./useMapFrame";
import { usePosterConfig } from "./usePosterConfig";
import { useRasterProof } from "./useRasterProof";

const groundDistance = new Intl.NumberFormat("en-AU", {
  maximumFractionDigits: 2,
});

export default function App() {
  const [dragging, setDragging] = useState(false);
  const { config, setConfig, setField } = usePosterConfig(dragging);
  const {
    city,
    theme,
    format,
    template,
    cartouchePosition,
    showHeaderRule,
    showMapBorder,
    showCoordinates,
    landscape,
    camera,
    orbiting,
    angled,
    wireframe,
    reliefWidth,
    heightScale,
    terrainScale,
    view,
    caption,
    filetype,
    outlineFonts,
  } = config;
  const setView = useCallback(
    (next: SetStateAction<MapView>) => setField("view", next),
    [setField],
  );
  const frame = useMapFrame(city, view, setView, dragging, !angled);
  const data = frame.geometry,
    zoom = frame.zoom;
  const [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState(false);
  const [fetchingRoads, setFetchingRoads] = useState(false);
  const roadRequest = useRef<AbortController>(null);
  const [checkedRoadFrame, setCheckedRoadFrame] = useState<RoadFrame>();
  const [roadDetail, setRoadDetail] = useState<{
    key: string;
    roads: Awaited<ReturnType<typeof loadDetailedRoads>>;
  }>();
  const [highResolution, setHighResolution] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const [paperWidth, setPaperWidth] = useState(0);
  const showPoster = !!data || angled;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the paper mounts when the preview becomes visible.
  useEffect(() => {
    const preview = paper.current;
    if (!preview) return;
    const observer = new ResizeObserver(([entry]) =>
      setPaperWidth(entry.contentRect.width),
    );
    observer.observe(preview);
    return () => observer.disconnect();
  }, [showPoster]);
  const t = printPalette(themes[theme], template),
    stock = formats[format],
    size = landscape ? { ...stock, w: stock.h, h: stock.w } : stock;
  const orientation =
    size.w === size.h ? "Square" : size.w > size.h ? "Landscape" : "Portrait";
  const box = artworkBox(
    (600 * size.h) / size.w,
    template,
    showMapBorder,
    showCoordinates,
  );
  // Convert sheet-space ink widths into the currently loaded geometry's units.
  // Increase separation gently at street level, where fewer roads share the sheet.
  const closeDetail = Math.max(1, zoom ** 0.24);
  const inkScale =
    closeDetail *
    Math.min(
      frame.geometryWidth / box.width,
      (frame.geometryWidth * 0.8) / box.height,
    );
  const sketch = t.name === "Antique sketch";
  const raster = useRasterProof(
    angled ||
      sketch ||
      t.finish ||
      isHistoricTheme(t.name) ||
      isPlateTheme(t.name)
      ? undefined
      : data,
    t,
    inkScale,
  );
  const aspect = box.width / box.height;
  const flatViewport = useMemo(
    () =>
      angled ? undefined : printRoadFrame(city, view, frame.mapRect, aspect),
    [angled, city, view, frame.mapRect, aspect],
  );
  const groundWidth = flatViewport
    ? (flatViewport.right - flatViewport.left) *
      groundCircumference(frame.centre.lat)
    : reliefWidth;
  const mapZoom =
    paperWidth > 0
      ? viewportZoomLevel(
          (paperWidth * box.width) / 600,
          groundWidth,
          frame.centre.lat,
        ).toFixed(1)
      : "—";
  const groundWidthLabel =
    groundWidth < 1000
      ? `${groundDistance.format(Math.round(groundWidth))} m`
      : `${groundDistance.format(groundWidth / 1000)} km`;
  const roadFrame = zoom < homeView.zoom ? flatViewport : undefined;
  const roadKey = roadFrame ? JSON.stringify(roadFrame) : "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: changing the print area invalidates an in-flight road request.
  useEffect(() => () => roadRequest.current?.abort(), [roadKey]);
  const detailedRoads = roadDetail?.key === roadKey ? roadDetail.roads : null;
  const roadCachePending =
    !!roadFrame && checkedRoadFrame !== roadFrame && !detailedRoads;
  useEffect(() => {
    if (!roadFrame || !frame.ready || dragging || detailedRoads) return;
    const request = new AbortController();
    let task: ReturnType<typeof startMapActivity> | undefined;
    void loadCachedDetailedRoads(roadFrame, request.signal, (progress) => {
      task ??= startMapActivity(
        "Checking saved high detail",
        city.city,
        "Drawing detailed roads",
      );
      task.report(progress);
    })
      .catch(() => null)
      .then((roads) => {
        if (request.signal.aborted) return;
        if (roads) setRoadDetail({ key: roadKey, roads });
        setCheckedRoadFrame(roadFrame);
        task?.finish(roads ? "High detail ready" : undefined);
      });
    return () => {
      request.abort();
      task?.finish();
    };
  }, [roadFrame, roadKey, frame.ready, dragging, detailedRoads, city.city]);

  const pngDpi = !angled && (detailedRoads || highResolution) ? 600 : 300;
  const pngWidth = Math.round((size.w / 25.4) * pngDpi);
  const pngHeight = Math.round((size.h / 25.4) * pngDpi);
  const posterData = useMemo(
    () => (data && detailedRoads ? { ...data, ...detailedRoads } : data),
    [data, detailedRoads],
  );
  // Keep neighbouring streets legible as more roads share the same sheet.
  const posterInkScale = detailedRoads ? inkScale * Math.sqrt(zoom) : inkScale;
  const buildings = useBuildingView(
    angled,
    frame.centre,
    reliefWidth,
    heightScale,
    terrainScale,
    aspect,
    t,
    wireframe,
    camera,
    dragging,
  );
  const ready = angled ? buildings.ready : frame.ready;
  const zoomRelief = useCallback(
    (factor: number) =>
      setField("reliefWidth", (v) =>
        Math.max(narrowestRelief, Math.min(widestRelief, v / factor)),
      ),
    [setField],
  );
  const zoomBy = angled ? zoomRelief : frame.zoomBy;
  function pan(dx: number, dy: number) {
    if (!angled) {
      frame.pan(dx, dy);
      return;
    }
    const ratio =
      ((reliefWidth / mapWidthMetres(city)) *
        zoom *
        Math.cos((city.lat * Math.PI) / 180)) /
      Math.cos((frame.centre.lat * Math.PI) / 180);
    const ground = reliefPan(dx, dy, camera.bearing, camera.pitch);
    frame.pan(ground.x * ratio, ground.y * ratio);
  }
  function orbit(dx: number, dy: number) {
    setField("camera", (v) => ({
      bearing: (((v.bearing + dx * 0.31) % 360) + 360) % 360,
      pitch: Math.max(15, Math.min(maximumReliefPitch, v.pitch + dy * 0.21)),
    }));
  }
  function fit() {
    setConfig((current) => ({
      ...current,
      view: homeView,
      reliefWidth: reliefHomeWidth,
      camera: homeCamera,
    }));
  }

  const reset = () => {
    setConfig((current) => ({
      ...defaultPoster,
      filetype: current.filetype,
      outlineFonts: current.outlineFonts,
    }));
  };
  async function fetchHighDetail() {
    if (
      !roadFrame ||
      roadCachePending ||
      detailedRoads ||
      !ready ||
      dragging ||
      roadRequest.current
    )
      return;
    const request = new AbortController();
    roadRequest.current = request;
    setFetchingRoads(true);
    const task = startMapActivity(
      "Preparing high detail",
      city.city,
      "Drawing detailed roads",
    );
    try {
      const roads = await loadDetailedRoads(
        roadFrame,
        request.signal,
        task.report,
      );
      if (request.signal.aborted) task.finish();
      else {
        setRoadDetail({ key: roadKey, roads });
        task.finish("High detail ready");
      }
    } catch {
      if (request.signal.aborted) task.finish();
      else
        task.finish("High detail unavailable", "Retry to fetch detailed roads");
    } finally {
      if (roadRequest.current === request) {
        roadRequest.current = null;
        setFetchingRoads(false);
      }
    }
  }

  async function download() {
    const original = svgRef.current;
    if (!original || !ready || roadCachePending || exporting) return;
    setExporting(true);
    setExportError(false);
    const task = startActivity(
      "Exporting poster",
      `${filetype} · ${size.name}`,
      2,
    );
    let source = "";
    try {
      const hasLettering = template !== "Map only";
      const antiqueLettering = sketch && hasLettering && template !== "Plaque";
      const printable = original.cloneNode(true) as SVGSVGElement;
      if (antiqueLettering) await waitForAntiqueFont();
      const paper = printable.querySelector("[data-paper-texture]");
      const texture = paper?.getAttribute("href");
      if (paper && texture)
        paper.setAttribute("href", await assetDataUrl(texture));
      printable.querySelector("[data-preview-image]")?.remove();
      printable.querySelector("[data-ground-preview]")?.remove();
      printable.querySelector("[data-vector-map]")?.removeAttribute("display");
      if (angled && buildings.svg) {
        const reliefNode = printable.querySelector("[data-relief-image]");
        const art = new DOMParser().parseFromString(
          buildings.svg,
          "image/svg+xml",
        ).documentElement;
        art.setAttribute("width", "1000");
        art.setAttribute("height", String(1000 / aspect));
        reliefNode?.replaceWith(art);
      }
      if (
        hasLettering &&
        filetype !== "PNG" &&
        (outlineFonts || filetype === "PDF")
      ) {
        if (filetype === "PDF" && !outlineFonts) {
          const { positionPdfLettering } = await import("./posterPdf");
          positionPdfLettering(printable, original);
        }
        const { outlineLettering } = await import("./outlineLettering");
        // PDF's standard fonts cover Western lettering. Preserve other scripts
        // with the same browser-shaped contours used by the outline option.
        await outlineLettering(
          printable,
          original,
          (node) =>
            outlineFonts ||
            /[^\u0020-\u007e\u00a0-\u00ff]/u.test(node.textContent ?? ""),
          antiqueLettering ? embedAntiqueFont : undefined,
        );
      }
      let output: Blob;
      if (filetype === "PDF") {
        const { posterPdf } = await import("./posterPdf");
        output = await posterPdf(printable, size, antiqueLettering);
      } else {
        if (antiqueLettering && (filetype === "PNG" || !outlineFonts)) {
          await embedAntiqueFont(printable);
        }
        if (filetype === "PNG") {
          printable.setAttribute("width", String(pngWidth));
          printable.setAttribute("height", String(pngHeight));
          task.update(`${pngWidth} × ${pngHeight} px`);
        }
        output = new Blob([new XMLSerializer().serializeToString(printable)], {
          type: "image/svg+xml;charset=utf-8",
        });
        if (filetype === "PNG") {
          source = URL.createObjectURL(output);
          const img = new Image();
          img.src = source;
          await img.decode();
          // The export SVG already declares the final pixel dimensions.
          // Reject a size mismatch instead of scaling the decoded image.
          if (img.naturalWidth !== pngWidth || img.naturalHeight !== pngHeight)
            throw new Error(
              "Could not render PNG at the requested resolution.",
            );
          const canvas = document.createElement("canvas");
          canvas.width = pngWidth;
          canvas.height = pngHeight;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw Error();
          ctx.drawImage(img, 0, 0);
          output = await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob((b) => (b ? resolve(b) : reject()), "image/png"),
          );
          output = await setPrintResolution(
            output,
            pngDpi,
            angled && terrainScale > 0,
          );
        }
      }
      const url = URL.createObjectURL(output);
      const link = document.createElement("a");
      link.href = url;
      const slug =
        city.city
          .toLocaleLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, "-")
          .replace(/^-|-$/g, "") || "map";
      link.download = `${slug}${angled ? "-3d" : ""}-${t.name.toLowerCase()}-${template.toLowerCase()}-${size.name}${orientation === "Landscape" ? "-landscape" : ""}.${filetype.toLowerCase()}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      task.finish("Export ready", `${filetype} · ${size.name}`);
      dialog.current?.close();
    } catch {
      task.finish("Export failed", filetype);
      setExportError(true);
    } finally {
      if (source) URL.revokeObjectURL(source);
      setExporting(false);
    }
  }
  const studioLocation = new URL(window.location.href);
  studioLocation.search = writePosterConfig(
    studioLocation.searchParams,
    config,
  ).toString();
  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <img src={`${import.meta.env.BASE_URL}map-poster.svg`} alt="" />
          Map-Poster
        </div>
        <div className={styles.headerActions}>
          {roadFrame &&
            !roadCachePending &&
            (detailedRoads ? (
              <span className={styles.detailReady}>
                <Check size={14} /> High detail ready
              </span>
            ) : (
              <button
                type="button"
                className={styles.fetchDetail}
                disabled={fetchingRoads || !ready || dragging}
                onClick={fetchHighDetail}
              >
                {fetchingRoads ? "Preparing high detail…" : "Fetch high detail"}
              </button>
            ))}
          <Link
            href={`/cache${studioLocation.search}`}
            className={styles.headerLink}
            aria-label="Manage cached data"
            title="Manage cached data"
            onClick={() => {
              if (studioLocation.search !== window.location.search) {
                window.history.replaceState(
                  window.history.state,
                  "",
                  studioLocation,
                );
              }
              window.scrollTo(0, 0);
            }}
          >
            <Database size={16} />
            <span>Cache</span>
          </Link>
          <a
            className={styles.headerLink}
            href="https://github.com/andygock/map-poster"
            target="_blank"
            rel="noreferrer"
            aria-label="Map-Poster on GitHub"
            title="Map-Poster on GitHub"
          >
            <CodeXml size={16} />
            <span>GitHub</span>
          </a>
          <button
            type="button"
            className={styles.export}
            aria-label="Export poster"
            disabled={!ready || roadCachePending}
            onClick={() => {
              setExportError(false);
              dialog.current?.showModal();
            }}
          >
            <ArrowDownToLine size={16} />
            <span>
              Export<span className={styles.exportSuffix}> poster</span>
            </span>
          </button>
        </div>
      </header>
      <main className={styles.layout}>
        <aside className={styles.sidebar}>
          <div className={styles.settingsHead}>
            <h1>Poster settings</h1>
            <button
              type="button"
              onClick={reset}
              title="Reset poster settings"
              aria-label="Reset poster settings"
            >
              <RotateCcw size={16} />
            </button>
          </div>
          <section>
            <h2>
              <i>01</i>Location
            </h2>
            <CityPicker
              city={city}
              onChange={(next) =>
                setConfig((current) => ({
                  ...current,
                  city: next,
                  caption: "",
                  view: homeView,
                  reliefWidth: reliefHomeWidth,
                  camera: homeCamera,
                }))
              }
            />
            <div className={styles.coords}>
              <Crosshair size={12} />
              {coordinates(frame.centre).join("  ·  ")}
            </div>
          </section>
          <section>
            <h2>
              <i>02</i>Map style
            </h2>
            <div className={styles.themes}>
              {themes.map((v, i) => (
                <button
                  type="button"
                  className={styles.theme}
                  aria-pressed={i === theme}
                  key={v.name}
                  onClick={() => setField("theme", i)}
                >
                  <span className={styles.tile} style={{ background: v.land }}>
                    {v.preview ? (
                      <img
                        alt=""
                        src={`${import.meta.env.BASE_URL}style-previews/${v.preview}`}
                      />
                    ) : (
                      <svg
                        viewBox="0 0 120 70"
                        preserveAspectRatio="xMidYMid slice"
                        aria-hidden="true"
                      >
                        <g
                          transform="rotate(-21 60 35)"
                          fill="none"
                          stroke={v.minor}
                          strokeWidth="1.3"
                        >
                          <path
                            d={Array.from(
                              { length: 13 },
                              (_, j) =>
                                `M${j * 13 - 22} -30v130 M-35 ${j * 12 - 30}h200`,
                            ).join(" ")}
                          />
                        </g>
                        <path
                          d="M-12 73C17 75 23 23 55 33S81 6 130 0"
                          stroke={v.water}
                          strokeWidth="13"
                          fill="none"
                        />
                        <path
                          d="M-4 10 39 30 77 48 126 56 M51 -10 69 23 99 80 M18 86 54 42 72 25 126 13"
                          stroke={v.main}
                          strokeWidth="2.5"
                          fill="none"
                        />
                      </svg>
                    )}
                    {i === theme && (
                      <b>
                        <Check size={10} strokeWidth={3} />
                      </b>
                    )}
                  </span>
                  {v.name}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h2>
              <i>03</i>Poster layout
            </h2>
            <TemplatePicker
              value={template}
              onChange={(next) =>
                setConfig((current) =>
                  next === current.template
                    ? current
                    : {
                        ...current,
                        template: next,
                        showMapBorder: defaultMapBorder(next),
                        showCoordinates:
                          defaultCoordinates(next) ===
                          defaultCoordinates(current.template)
                            ? current.showCoordinates
                            : defaultCoordinates(next),
                      },
                )
              }
            />
            <label className={styles.layoutDetail}>
              <input
                type="checkbox"
                checked={showMapBorder}
                onChange={({ currentTarget }) =>
                  setField("showMapBorder", currentTarget.checked)
                }
              />
              {template === "Plaque"
                ? "Show map and plaque borders"
                : "Show map border"}
            </label>
            {template === "Cartouche" && (
              <div className={styles.plaqueControls}>
                <span>Drag the plaque to position it.</span>
                <button
                  type="button"
                  onClick={() => setField("cartouchePosition", centreCartouche)}
                >
                  Centre plaque
                </button>
              </div>
            )}
            {template === "Headpiece" && (
              <label className={styles.layoutDetail}>
                <input
                  type="checkbox"
                  checked={showHeaderRule}
                  onChange={({ currentTarget }) =>
                    setField("showHeaderRule", currentTarget.checked)
                  }
                />
                Show header rule
              </label>
            )}
            {(template === "Cityline" ||
              template === "Fade" ||
              template === "Plaque") && (
              <label className={styles.layoutDetail}>
                <input
                  type="checkbox"
                  checked={showCoordinates}
                  onChange={({ currentTarget }) =>
                    setField("showCoordinates", currentTarget.checked)
                  }
                />
                Show coordinates
              </label>
            )}
          </section>
          <section>
            <h2>
              <i>04</i>Print format
            </h2>
            <div className={styles.sizeSelect}>
              <select
                aria-label="Print format"
                value={format}
                onChange={(e) => setField("format", Number(e.target.value))}
              >
                {formats.map((f, i) => (
                  <option value={i} key={f.name}>
                    {f.name}　·　{landscape ? f.h : f.w} ×{" "}
                    {landscape ? f.w : f.h} mm
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
            </div>
            {stock.w !== stock.h && (
              <fieldset className={styles.choice}>
                <legend>Paper orientation</legend>
                <button
                  type="button"
                  aria-pressed={!landscape}
                  onClick={() => setField("landscape", false)}
                >
                  <RectangleVertical size={14} />
                  Portrait
                </button>
                <button
                  type="button"
                  aria-pressed={landscape}
                  onClick={() => setField("landscape", true)}
                >
                  <RectangleHorizontal size={14} />
                  Landscape
                </button>
              </fieldset>
            )}
          </section>
          {template !== "Map only" && (
            <details className={styles.lettering}>
              <summary>
                Poster lettering <ChevronDown size={14} />
              </summary>
              <label>
                Title
                <input
                  maxLength={maximumTitleLength}
                  placeholder={city.city}
                  value={caption}
                  onChange={(e) => setField("caption", e.target.value)}
                />
              </label>
            </details>
          )}
          <div className={styles.source}>
            <Globe2 size={15} />
            <div>
              Map data by{" "}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
              >
                OpenStreetMap
              </a>
              <small>© contributors · OpenMapTiles · OpenFreeMap</small>
              {angled && terrainScale > 0 && (
                <small>
                  Elevation from Mapzen ·{" "}
                  <a href={terrainCreditsUrl} target="_blank" rel="noreferrer">
                    Terrain data credits
                  </a>
                </small>
              )}
              <small>
                Place names from{" "}
                <a
                  href="https://www.geonames.org/"
                  target="_blank"
                  rel="noreferrer"
                >
                  GeoNames
                </a>
              </small>
            </div>
          </div>
        </aside>
        <div className={styles.workspace}>
          <div className={styles.previewHead}>
            <fieldset className={styles.mode}>
              <legend>Map view</legend>
              <button
                type="button"
                aria-pressed={!angled}
                onClick={() => setField("angled", false)}
              >
                2D
              </button>
              <button
                type="button"
                aria-pressed={angled}
                onClick={() => setField("angled", true)}
              >
                3D
              </button>
            </fieldset>
            {angled && (
              <label className={styles.wireframe}>
                <input
                  type="checkbox"
                  checked={wireframe}
                  onChange={(event) =>
                    setField("wireframe", event.currentTarget.checked)
                  }
                />
                Wireframe
              </label>
            )}
            {angled && (
              <label className={styles.heightScale}>
                Building height
                <input
                  type="range"
                  min="1"
                  max={maximumHeightScale}
                  step=".25"
                  value={heightScale}
                  aria-valuetext={`${heightScale} times mapped height`}
                  onChange={(event) =>
                    setField("heightScale", event.currentTarget.valueAsNumber)
                  }
                />
                <output>{heightScale}×</output>
              </label>
            )}
            {angled && (
              <label className={styles.terrainScale}>
                Terrain
                <select
                  value={terrainScale}
                  onChange={(event) =>
                    setField("terrainScale", Number(event.currentTarget.value))
                  }
                >
                  <option value={0}>Flat</option>
                  <option value={1}>1×</option>
                  <option value={2}>2×</option>
                  <option value={3}>3×</option>
                </select>
              </label>
            )}
            <span>
              {size.name} <em>/</em> {orientation}
            </span>
          </div>
          <div className={styles.stage}>
            {showPoster ? (
              <div
                className={styles.paper}
                ref={paper}
                style={{
                  aspectRatio: `${size.w}/${size.h}`,
                  width: `min(100%, var(--height) * ${size.w / size.h})`,
                }}
              >
                <Poster
                  template={template}
                  cartouchePosition={cartouchePosition}
                  showHeaderRule={showHeaderRule}
                  showMapBorder={showMapBorder}
                  showCoordinates={showCoordinates}
                  box={box}
                  angled={angled}
                  relief={buildings.image}
                  terrainScale={terrainScale}
                  camera={camera}
                  reliefWidth={reliefWidth}
                  inkScale={posterInkScale}
                  raster={dragging && !detailedRoads ? raster : undefined}
                  caption={caption.trim() || city.city}
                  city={city}
                  data={posterData}
                  t={t}
                  w={size.w}
                  h={size.h}
                  viewBox={frame.viewBox}
                  centre={frame.centre}
                  svgRef={svgRef}
                />
                <MapGestures
                  box={box}
                  angled={angled}
                  orbit={orbit}
                  orbiting={angled && orbiting}
                  pan={pan}
                  zoomBy={zoomBy}
                  setDragging={setDragging}
                  height={(600 * size.h) / size.w}
                />
                {template === "Cartouche" && (
                  <CartoucheHandle
                    height={(600 * size.h) / size.w}
                    position={cartouchePosition}
                    onChange={(point) => setField("cartouchePosition", point)}
                  />
                )}
              </div>
            ) : (
              <div role="status">
                {frame.failed ? (
                  <button type="button" onClick={frame.retry}>
                    Map unavailable · Retry
                  </button>
                ) : (
                  "Loading map…"
                )}
              </div>
            )}
          </div>
          {angled && (buildings.empty || buildings.error) && (
            <div className={styles.coverage} role="status">
              {buildings.error || "No 3D buildings mapped in this view."}{" "}
              {buildings.error && (
                <button type="button" onClick={buildings.retry}>
                  Retry
                </button>
              )}
              <button type="button" onClick={() => setField("angled", false)}>
                View in 2D
              </button>
            </div>
          )}
          {!angled && data && frame.failed && (
            <button
              type="button"
              className={styles.frameRetry}
              onClick={frame.retry}
            >
              Retry map loading
            </button>
          )}
          <div className={styles.toolbarRow}>
            <span className={styles.hint}>
              {angled && orbiting ? <Orbit size={12} /> : <Hand size={12} />}
              {angled && orbiting
                ? "Drag to orbit · Shift-drag to pan"
                : "Drag to pan"}
            </span>
            <div className={styles.tools}>
              <button
                type="button"
                disabled={
                  angled ? reliefWidth >= widestRelief : zoom <= minimumZoom
                }
                aria-label="Zoom map out"
                onClick={() => zoomBy(0.8)}
              >
                <Minus size={14} />
              </button>
              <output>
                {angled
                  ? `${Math.round(reliefWidth)} m`
                  : `${Math.round(zoom * 100)}%`}
              </output>
              <button
                type="button"
                disabled={
                  angled ? reliefWidth <= narrowestRelief : zoom >= maximumZoom
                }
                aria-label="Zoom map in"
                onClick={() => zoomBy(1.25)}
              >
                <Plus size={14} />
              </button>
              <button
                type="button"
                aria-label="Fit map to poster"
                title="Fit map to poster"
                onClick={fit}
              >
                <Scan size={15} />
              </button>
            </div>
          </div>
          <section className={styles.mapInfo} aria-label="Map information">
            <span>Zoom {mapZoom}</span>
            <span>Ground width {groundWidthLabel}</span>
            <span>{coordinates(frame.centre).join(", ")}</span>
          </section>
        </div>
      </main>
      <ActivityStatus />
      <dialog aria-label="Export poster" ref={dialog} className={styles.dialog}>
        {(fetchingRoads || exporting) && <ActivityStatus />}
        <div className={styles.dialogHead}>
          <h2>Export poster</h2>
          <button
            type="button"
            aria-label="Close export"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <p>
          {city.city} · {template} · {size.name} · {orientation}
        </p>
        <label>
          File format
          <select
            value={filetype}
            disabled={exporting}
            onChange={(e) => setField("filetype", e.target.value)}
          >
            <option value="PNG">PNG image</option>
            <option value="SVG">SVG vector</option>
            <option value="PDF">PDF document</option>
          </select>
        </label>
        {filetype === "PNG" && !angled && (
          <label className={styles.outlineOption}>
            <input
              type="checkbox"
              checked={pngDpi === 600}
              disabled={exporting || !!detailedRoads}
              onChange={(e) => setHighResolution(e.currentTarget.checked)}
            />
            {detailedRoads
              ? "600 dpi for high-detail roads"
              : "High resolution (600 dpi)"}
          </label>
        )}
        <small>
          {filetype === "PNG"
            ? `${pngWidth} × ${pngHeight} px`
            : `${size.w} × ${size.h} mm · Scalable vector`}
        </small>
        {filetype !== "PNG" && template !== "Map only" && (
          <label className={styles.outlineOption}>
            <input
              type="checkbox"
              checked={outlineFonts}
              disabled={exporting}
              onChange={(e) =>
                setField("outlineFonts", e.currentTarget.checked)
              }
            />
            Convert lettering to outlines
          </label>
        )}
        <a
          className={styles.creditLink}
          download="Map-Poster - map credit label.svg"
          href={`${import.meta.env.BASE_URL}credit-label.svg`}
        >
          Download map credit label
        </a>
        {angled && terrainScale > 0 && (
          <a
            className={styles.creditLink}
            href={terrainCreditsUrl}
            download="terrain-credits.txt"
          >
            Download terrain credits
          </a>
        )}
        {exportError && <p role="alert">Export failed. Please try again.</p>}
        <button
          type="button"
          className={styles.export}
          disabled={exporting || !ready || roadCachePending}
          onClick={download}
        >
          <ArrowDownToLine size={16} />
          {exporting ? "Preparing…" : `Download ${filetype}`}
        </button>
      </dialog>
    </div>
  );
}
