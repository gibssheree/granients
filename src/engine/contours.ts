export interface Contour {
  /** x0, y0, x1, y1, … in grid units (0..cols, 0..rows). */
  points: number[];
  closed: boolean;
}

/**
 * Trace the lines where a grid of values crosses `level` (marching squares), joined into
 * continuous polylines. `values` holds (cols + 1) × (rows + 1) samples, row by row.
 */
export function contourLines(values: ArrayLike<number>, cols: number, rows: number, level: number): Contour[] {
  const W = cols + 1;
  const hCount = cols * (rows + 1);
  const total = hCount + W * rows;
  const px = new Float32Array(total).fill(NaN);
  const py = new Float32Array(total);
  // Each crossing point joins at most two segments.
  const link = new Int32Array(total * 2).fill(-1);

  const connect = (a: number, b: number) => {
    if (link[a * 2] < 0) link[a * 2] = b;
    else link[a * 2 + 1] = b;
    if (link[b * 2] < 0) link[b * 2] = a;
    else link[b * 2 + 1] = a;
  };
  const cross = (a: number, b: number) => {
    const d = b - a;
    return Math.abs(d) < 1e-12 ? 0.5 : Math.min(1, Math.max(0, (level - a) / d));
  };

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const tl = values[j * W + i];
      const tr = values[j * W + i + 1];
      const br = values[(j + 1) * W + i + 1];
      const bl = values[(j + 1) * W + i];
      const index = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0);
      if (index === 0 || index === 15) continue;

      const top = j * cols + i;
      const bottom = (j + 1) * cols + i;
      const left = hCount + j * W + i;
      const right = hCount + j * W + i + 1;
      if (Number.isNaN(px[top])) {
        px[top] = i + cross(tl, tr);
        py[top] = j;
      }
      if (Number.isNaN(px[bottom])) {
        px[bottom] = i + cross(bl, br);
        py[bottom] = j + 1;
      }
      if (Number.isNaN(px[left])) {
        px[left] = i;
        py[left] = j + cross(tl, bl);
      }
      if (Number.isNaN(px[right])) {
        px[right] = i + 1;
        py[right] = j + cross(tr, br);
      }

      switch (index) {
        case 1:
        case 14:
          connect(left, bottom);
          break;
        case 2:
        case 13:
          connect(bottom, right);
          break;
        case 3:
        case 12:
          connect(left, right);
          break;
        case 4:
        case 11:
          connect(top, right);
          break;
        case 6:
        case 9:
          connect(top, bottom);
          break;
        case 7:
        case 8:
          connect(left, top);
          break;
        case 5:
        case 10: {
          // Saddle: the cell centre decides which pair of corners is joined.
          const centreHigh = (tl + tr + br + bl) / 4 > level;
          if ((index === 5) === centreHigh) {
            connect(left, top);
            connect(bottom, right);
          } else {
            connect(left, bottom);
            connect(top, right);
          }
          break;
        }
      }
    }
  }

  const used = new Uint8Array(total);
  const out: Contour[] = [];
  const walk = (start: number) => {
    const points: number[] = [];
    let prev = -1;
    let cur = start;
    let closed = false;
    while (cur >= 0 && !used[cur]) {
      used[cur] = 1;
      points.push(px[cur], py[cur]);
      const a = link[cur * 2];
      const b = link[cur * 2 + 1];
      const next = a !== prev && a >= 0 ? a : b !== prev ? b : -1;
      prev = cur;
      cur = next;
      if (cur === start) {
        closed = true;
        break;
      }
    }
    if (points.length >= 4) out.push({ points, closed });
  };
  // Open lines first (start at an end), then whatever remains are closed loops.
  for (let e = 0; e < total; e++) if (!used[e] && link[e * 2] >= 0 && link[e * 2 + 1] < 0) walk(e);
  for (let e = 0; e < total; e++) if (!used[e] && link[e * 2] >= 0) walk(e);
  return out;
}
