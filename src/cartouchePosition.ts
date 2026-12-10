export type CartouchePosition = { x: number; y: number };

export const centreCartouche: CartouchePosition = { x: 0.5, y: 0.5 };

export const cartouchePath =
  "M-146-52C-84-52-66-64 0-64S84-52 146-52H184Q204-52 204-37Q223-37 223-21Q235-19 242 0Q235 19 223 21Q223 37 204 37Q204 46 184 46H146C84 46 66 54 0 54S-84 46-146 46H-184Q-204 46-204 37Q-223 37-223 21Q-235 19-242 0Q-235-19-223-21Q-223-37-204-37Q-204-52-184-52Z";

export function cartoucheScale(height: number) {
  return Math.min(1, height / 600);
}

export function cartoucheCentre(height: number, position: CartouchePosition) {
  const scale = cartoucheScale(height);
  const border = 1;
  // The plaque scales vertically only and extends further above the title baseline.
  return {
    x: Math.min(600 - 242 - border, Math.max(242 + border, position.x * 600)),
    y: Math.min(
      height - 54 * scale - border,
      Math.max(64 * scale + border, position.y * height),
    ),
  };
}
