/** Foreshortening of north–south ground distances in the artwork. */
export const reliefGroundY = 0.58;
const radians = Math.PI / 180;
export const defaultReliefPitch = Math.acos(reliefGroundY) / radians;

export const maximumReliefPitch = 85;
export const maximumHeightScale = 3;

/** The relief is an orthographic drawing. Limit its ground strip in map
 * units so approaching a horizontal sight line cannot expose infinite tiles.
 * Shift the target down when the foreground exceeds its depth budget.
 * Beyond detailed buildings, project a longer strip of coarse geography
 * into a shorter band. Both projections meet at the same ground coordinate.
 */
export function reliefFraming(height: number, ground: number) {
  const originY = Math.max(height / 2, height - 2.5 * height * ground);
  const horizon = Math.max(0, originY - 1.5 * height * ground);
  const skyline = horizon * 0.32;
  const distanceScale = 0.35;
  return {
    originY,
    horizon,
    skyline,
    distantGround: ground * distanceScale,
    distantOriginY: horizon + (originY - horizon) * distanceScale,
  };
}

/** A continuous wash crosses the tile-detail boundary and clears in the foreground. */
export function horizonStops(height: number, horizon: number, skyline: number) {
  const strength = Math.min(1, horizon / (height * 0.08));
  return [
    { name: "zenith", y: 0, sky: true, opacity: 0.16 * strength },
    { name: "sky", y: skyline / height, sky: true, opacity: 0 },
    { name: "horizon", y: skyline / height, sky: false, opacity: strength },
    {
      name: "district",
      y: horizon / height,
      sky: false,
      opacity: 0.52 * strength,
    },
    {
      name: "foreground",
      y: Math.min(1, horizon / height + 0.27),
      sky: false,
      opacity: 0,
    },
  ];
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

// Size overview tiles for the most foreshortened ground, including polar views.
export function distanceZoom(
  detailZoom: number,
  circumference: number,
  widthMetres: number,
) {
  return Math.min(
    detailZoom - 1,
    13,
    Math.floor(Math.log2(circumference / (widthMetres * 3))),
  );
}
