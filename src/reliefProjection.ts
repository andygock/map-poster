/** Foreshortening of north–south ground distances in the artwork. */
export const reliefGroundY = 0.58;
const radians = Math.PI / 180;
export const defaultReliefPitch = Math.acos(reliefGroundY) / radians;

export const maximumReliefPitch = 85;

/** The relief is an orthographic drawing. Limit its ground strip in map
 * units so approaching a horizontal sight line cannot expose infinite tiles.
 * At steep angles the far edge becomes the skyline; shift the target down
 * only when the foreground would also exceed its depth budget.
 */
export function reliefFraming(height: number, ground: number) {
  const originY = Math.max(height / 2, height - 2.5 * height * ground);
  const horizon = Math.max(0, originY - 1.5 * height * ground);
  return { originY, horizon };
}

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
