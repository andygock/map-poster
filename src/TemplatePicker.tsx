import { type Template, templates } from "./artwork";
import { PrintLettering } from "./PrintLettering";
import { isPrintLayout, type PrintLayout, printDesign } from "./printLayouts";
import styles from "./studio.module.css";

function PrintIcon({ layout }: { layout: PrintLayout }) {
  const height = 792;
  const design = printDesign(layout, height, true);
  const { box, path } = design;
  const pattern = `swatch-${layout}`;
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
      <g transform={`translate(${box.x} ${box.y})`} fill={`url(#${pattern})`}>
        {path ? (
          <path d={path} />
        ) : (
          <rect width={box.width} height={box.height} />
        )}
      </g>
      <PrintLettering
        layout={layout}
        design={design}
        height={height}
        detail
        theme={{ ink: "#333", paper: "#fff" }}
        caption="Atlas"
        location="Street plan"
        captionWidth={2.5}
        locationWidth={5}
      />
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
          {isPrintLayout(name) ? (
            <PrintIcon layout={name} />
          ) : (
            <svg
              className={styles.templateIcon}
              viewBox="0 0 25 33"
              aria-hidden="true"
            >
              <rect
                x=".5"
                y=".5"
                width="24"
                height="32"
                fill="white"
                stroke="#aaa"
              />
              <svg
                x={name === "Gallery" ? 3 : 1}
                y={name === "Masthead" ? 9 : name === "Gallery" ? 3 : 1}
                width={name === "Gallery" ? 19 : 23}
                height={name === "Gallery" ? 21 : name === "Masthead" ? 23 : 24}
                viewBox="0 0 24 24"
                preserveAspectRatio="xMidYMid slice"
                aria-hidden="true"
              >
                <rect width="24" height="24" fill="#ededeb" />
                <path
                  d="M-2 1L27 17M-1 7l27 13M-3 14l25 12M2 -2l9 31M8 -4l10 34M16 -3l10 31M0 24l24-22"
                  stroke="#9a9a98"
                  strokeWidth=".6"
                />
                <path
                  d="M-2 18Q7 9 11 14T27 5"
                  fill="none"
                  stroke="#565656"
                  strokeWidth="1.6"
                />
              </svg>
              <path
                d={
                  name === "Masthead"
                    ? "M3 4h12m-12 2h7"
                    : name === "Editorial"
                      ? "M3 27h12m-12 3h7"
                      : "M6 27h13m-10 3h7"
                }
                stroke="#333"
                strokeWidth="1.3"
              />
            </svg>
          )}
          {name}
        </button>
      ))}
    </div>
  );
}
