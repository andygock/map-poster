import { artworkBox, type Template, templates } from "./artwork";
import { FadedMapFinish } from "./FadedMapFinish";
import { PrintLettering } from "./PrintLettering";
import { isPrintLayout, printDesign } from "./printLayouts";
import styles from "./studio.module.css";

function PrintIcon({ layout }: { layout: Template }) {
  const height = 792;
  const box = artworkBox(height, layout);
  const pattern = `swatch-${layout.replaceAll(" ", "-")}`;
  const theme = { ink: "#333", paper: "#fff" };
  const faded = layout === "Fade";
  const uppercase = faded || layout === "Plaque";
  return (
    <svg
      className={styles.templateIcon}
      viewBox={`0 0 600 ${height}`}
      aria-hidden="true"
    >
      <defs>
        <pattern
          id={pattern}
          width="116"
          height="104"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-22)"
        >
          <rect width="116" height="104" fill="#d8d8d6" />
          <path
            d="M0 0H116M0 50H116M0 0V104M68 0V104"
            fill="none"
            stroke="#999"
            strokeWidth="8"
          />
        </pattern>
      </defs>
      <rect
        width="600"
        height={height}
        fill="white"
        stroke="#aaa"
        strokeWidth="15"
      />
      <rect
        x={box.x}
        y={box.y}
        width={box.width}
        height={box.height}
        fill={`url(#${pattern})`}
      />
      {faded && (
        <FadedMapFinish box={box} height={height} showMapBorder theme={theme} />
      )}
      {isPrintLayout(layout) ? (
        <PrintLettering
          layout={layout}
          design={printDesign(layout, height)}
          height={height}
          showHeaderRule={false}
          theme={theme}
          caption={uppercase ? "PARIS" : "Paris"}
          location={uppercase ? "STREET PLAN" : "Street plan"}
          coordinates={
            faded
              ? "48.8566° N / 2.3522° E"
              : uppercase
                ? "48.857°N / 2.352°E"
                : undefined
          }
          captionWidth={2.5}
          locationWidth={5}
        />
      ) : (
        layout !== "Map only" && (
          <path
            d="M175 744h250m-184 29h118"
            fill="none"
            stroke="#333"
            strokeWidth="15"
          />
        )
      )}
    </svg>
  );
}

export function TemplatePicker({
  value,
  onChange,
}: {
  value: Template;
  onChange: (value: Template) => void;
}) {
  return (
    <div className={styles.templates}>
      {templates.map((name) => (
        <button
          type="button"
          key={name}
          aria-pressed={name === value}
          onClick={() => onChange(name)}
        >
          <PrintIcon layout={name} />
          {name}
        </button>
      ))}
    </div>
  );
}
