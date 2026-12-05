/**
 * First-arrival times on a coarse sheet of paper. A fast sweeping Eikonal
 * solve lets ink take faster paths around resistant areas. The source sits
 * exactly on a grid node, including when the button is between CSS pixels.
 */
export function travelTime(
  width: number,
  height: number,
  x: number,
  y: number,
) {
  const cell = Math.max(10, Math.max(width, height) / 112);
  const margin = 64;
  const sx = Math.ceil((x + margin) / cell);
  const sy = Math.ceil((y + margin) / cell);
  const cols = sx + Math.ceil((width - x + margin) / cell) + 1;
  const rows = sy + Math.ceil((height - y + margin) / cell) + 1;
  const size = cols * rows;
  const distant = 1e7;
  const time = new Float32Array(size).fill(distant);
  const costX = new Float32Array(size);
  const costY = new Float32Array(size);
  const grainSize = Math.max(68, Math.min(width, height) * 0.18);
  const source = sy * cols + sx;
  time[source] = 0;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const u = ((col - sx) * cell) / grainSize;
      const v = ((row - sy) * cell) / grainSize;
      const i = row * cols + col;
      // The two sets of wet channels cross at different angles and widths.
      costX[i] =
        cell *
        (0.88 +
          0.34 * Math.sin(0.8 * u + 2.3 * v + Math.sin(u)) +
          0.12 * Math.cos(3.1 * v - u));
      costY[i] =
        cell *
        (1.04 +
          0.37 * Math.cos(1.8 * u - v + Math.sin(v)) +
          0.14 * Math.sin(2.7 * u + v));
    }
  }

  // Each ordered pass propagates arrivals through an entire quadrant.
  // Revisiting all four directions also admits paths that double back.
  for (let pass = 0; pass < 12; pass++) {
    const right = (pass & 1) === 0;
    const down = (pass & 2) === 0;
    for (let j = 0; j < rows; j++) {
      const row = down ? j : rows - 1 - j;
      for (let k = 0; k < cols; k++) {
        const col = right ? k : cols - 1 - k;
        const i = row * cols + col;
        if (i === source) continue;
        const a = Math.min(
          col > 0 ? time[i - 1] : distant,
          col + 1 < cols ? time[i + 1] : distant,
        );
        const b = Math.min(
          row > 0 ? time[i - cols] : distant,
          row + 1 < rows ? time[i + cols] : distant,
        );
        const dx = costX[i],
          dy = costY[i];
        let next = Math.min(a + dx, b + dy);
        if (next > Math.max(a, b)) {
          const sum = dx * dx + dy * dy;
          next =
            (a * dy * dy +
              b * dx * dx +
              dx * dy * Math.sqrt(sum - (a - b) ** 2)) /
            sum;
        }
        time[i] = Math.min(time[i], next);
      }
    }
  }

  let latest = 0;
  for (const value of time) latest = Math.max(latest, value);
  const pixels = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const packed = Math.round((time[i] / latest) * 65025);
    pixels[i * 4] = Math.floor(packed / 255);
    pixels[i * 4 + 1] = packed % 255;
    pixels[i * 4 + 3] = 255;
  }
  return { cols, rows, pixels, cell, sx, sy };
}
