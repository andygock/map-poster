/** Foreshortening of north–south ground distances in the artwork. */
export const reliefGroundY = 0.58;
const radians = Math.PI / 180;
export const defaultReliefPitch = Math.acos(reliefGroundY) / radians;

export function reliefProjection(bearing: number, pitch: number) {
  const heading = (bearing % 360) * radians;
  const tilt = pitch * radians;
  return {
    east: Math.cos(heading),
    south: Math.sin(heading),
    ground: Math.cos(tilt),
    rise: Math.sin(tilt),
  };
}

/** Convert artwork displacement to local east and south at ground level. */
export function reliefPan(
  dx: number,
  dy: number,
  bearing: number,
  pitch: number,
) {
  const { east, south, ground } = reliefProjection(bearing, pitch);
  const depth = dy / ground;
  return { x: east * dx - south * depth, y: south * dx + east * depth };
}
