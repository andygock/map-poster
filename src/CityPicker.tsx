import { ChevronDown, MapPin, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { startActivity } from "./ActivityStatus";
import { searchPlaces } from "./liveMaps";
import { type City, cities } from "./maps";
import styles from "./studio.module.css";

export function CityPicker({
  city,
  onChange,
}: {
  city: City;
  onChange: (city: City) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<City[] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef<AbortController | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    searchField.current?.focus();
    const dismiss = (e: PointerEvent) => {
      if (!container.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      request.current?.abort();
    };
  }, [open]);
  function changeQuery(value: string) {
    request.current?.abort();
    setPending(false);
    setQuery(value);
    setResults(null);
    setError(false);
  }
  async function search() {
    if (query.trim().length < 2 || pending) return;
    const task = startActivity("Finding places", query.trim(), 1);
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError(false);
    try {
      let origin = "";
      const matches = await searchPlaces(
        query.trim(),
        controller.signal,
        (source) => {
          origin = {
            bundled: "Bundled index",
            memory: "Reused search",
            network: "Online search",
          }[source];
          task.update(
            query.trim(),
            {
              bundled: "Searching bundled places",
              memory: "Reusing place search",
              network: "Searching for places online",
            }[source],
          );
        },
      );
      if (!controller.signal.aborted) {
        setResults(matches);
        task.finish(
          "Search complete",
          `${matches.length} ${matches.length === 1 ? "place" : "places"} found · ${origin}`,
        );
      }
    } catch {
      if (!controller.signal.aborted) {
        setError(true);
        task.finish("Search unavailable", "Try again");
      }
    } finally {
      task.finish();
      if (!controller.signal.aborted) setPending(false);
    }
  }
  const local = cities.filter((c) =>
    `${c.city} ${c.country}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const pair = query
    .trim()
    .match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  const coordinate =
    pair && Math.abs(Number(pair[1])) <= 85 && Math.abs(Number(pair[2])) <= 180
      ? {
          id: `coord-${pair[1]}-${pair[2]}`,
          city: "Custom location",
          country: "",
          lat: Number(pair[1]),
          lon: Number(pair[2]),
          region: query.trim(),
        }
      : null;
  const options = coordinate ? [coordinate] : (results ?? local);
  return (
    <div className={styles.picker} ref={container}>
      <button
        type="button"
        ref={trigger}
        className={styles.select}
        aria-expanded={open}
        onClick={() => {
          changeQuery("");
          setOpen(!open);
        }}
      >
        <MapPin size={16} />
        <span>{[city.city, city.country].filter(Boolean).join(", ")}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <form
          aria-label="Find a location"
          onBlur={(e) => {
            if (
              e.relatedTarget &&
              !container.current?.contains(e.relatedTarget)
            )
              setOpen(false);
          }}
          className={styles.pop}
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              trigger.current?.focus();
            }
          }}
        >
          <label>
            <Search size={15} />
            <input
              ref={searchField}
              aria-label="Search cities"
              placeholder="City or latitude, longitude"
              value={query}
              onChange={(e) => changeQuery(e.target.value)}
            />
          </label>
          {options.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onChange(c);
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <span>{c.city}</span>
              <small>{[c.region, c.country].filter(Boolean).join(", ")}</small>
            </button>
          ))}
          {!coordinate && query.trim().length >= 2 && (
            <button
              type="submit"
              className={styles.worldSearch}
              disabled={pending}
            >
              <Search size={13} />
              {pending ? "Searching…" : "Search worldwide"}
            </button>
          )}
          {error && (
            <p role="alert">
              Online search unavailable. Try again or choose a bundled city.
            </p>
          )}
          {results?.length === 0 && (
            <p role="status">No places found. Try another spelling.</p>
          )}
        </form>
      )}
    </div>
  );
}
