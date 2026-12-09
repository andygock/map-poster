import { Hand, Orbit, RotateCcw } from "lucide-react";
import { defaultReliefPitch } from "./relief";
import styles from "./studio.module.css";
import type { Camera } from "./useBuildingView";

type Props = {
  camera: Camera;
  setCamera: (c: Camera) => void;
  orbiting: boolean;
  setOrbiting: (orbiting: boolean) => void;
  setDragging: (value: boolean) => void;
};
export const homeCamera: Camera = {
  bearing: 0,
  pitch: Math.round(defaultReliefPitch),
};
export function CameraControls({
  camera,
  setCamera,
  orbiting,
  setOrbiting,
  setDragging,
}: Props) {
  return (
    <section className={styles.camera}>
      <div className={styles.cameraHead}>
        <h2>3D camera</h2>
        <button
          type="button"
          title="Reset camera angles"
          aria-label="Reset camera angles"
          onClick={() => setCamera(homeCamera)}
        >
          <RotateCcw size={14} />
        </button>
      </div>
      <fieldset className={styles.choice}>
        <legend>Drag behaviour</legend>
        <button
          type="button"
          aria-pressed={orbiting}
          onClick={() => setOrbiting(true)}
        >
          <Orbit size={14} />
          Orbit
        </button>
        <button
          type="button"
          aria-pressed={!orbiting}
          onClick={() => setOrbiting(false)}
        >
          <Hand size={14} />
          Pan
        </button>
      </fieldset>
      {(["bearing", "pitch"] as const).map((key) => (
        <label key={key} className={styles.angle}>
          <span>{key === "bearing" ? "Rotation" : "Tilt"}</span>
          <input
            type="range"
            min={key === "bearing" ? 0 : 15}
            max={key === "bearing" ? 359 : 70}
            value={camera[key]}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
            }}
            onLostPointerCapture={() => setDragging(false)}
            onChange={(e) =>
              setCamera({ ...camera, [key]: Number(e.target.value) })
            }
          />
          <span>{Math.round(camera[key])}°</span>
        </label>
      ))}
    </section>
  );
}
