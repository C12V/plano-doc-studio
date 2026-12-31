(function (global) {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function buildIntegralFloat64(src, w, h) {
    const stride = w + 1;
    const sum = new Float64Array(stride * (h + 1));
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      const srcRow = y * w;
      const curRow = (y + 1) * stride;
      const prevRow = y * stride;
      for (let x = 0; x < w; x++) {
        rowSum += src[srcRow + x];
        sum[curRow + x + 1] = sum[prevRow + x + 1] + rowSum;
      }
    }
    return sum;
  }

  function buildIntegralSqFloat64(src, w, h) {
    const stride = w + 1;
    const sumSq = new Float64Array(stride * (h + 1));
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      const srcRow = y * w;
      const curRow = (y + 1) * stride;
      const prevRow = y * stride;
      for (let x = 0; x < w; x++) {
        const v = src[srcRow + x];
        rowSum += v * v;
        sumSq[curRow + x + 1] = sumSq[prevRow + x + 1] + rowSum;
      }
    }
    return sumSq;
  }

  function boxFilterIntegral(integral, w, h, radius, out) {
    const stride = w + 1;
    const dst = out || new Float64Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = y - radius < 0 ? 0 : y - radius;
      const y1 = y + radius >= h ? h - 1 : y + radius;
      const r0 = y0 * stride;
      const r1 = (y1 + 1) * stride;
      const dy = y1 - y0 + 1;
      const dstRow = y * w;
      for (let x = 0; x < w; x++) {
        const x0 = x - radius < 0 ? 0 : x - radius;
        const x1 = x + radius >= w ? w - 1 : x + radius;
        const area = (x1 - x0 + 1) * dy;
        const total = integral[r1 + x1 + 1] - integral[r0 + x1 + 1] - integral[r1 + x0] + integral[r0 + x0];
        dst[dstRow + x] = total / area;
      }
    }
    return dst;
  }

  function toGrayscale(rgba, w, h) {
    const gray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      gray[i] = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
    }
    return gray;
  }

  function downscaleRgba(rgba, sw, sh, maxDim) {
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const dw = Math.max(24, Math.round(sw * scale));
    const dh = Math.max(24, Math.round(sh * scale));
    if (dw === sw && dh === sh) {
      return { gray: toGrayscale(rgba, sw, sh), w: sw, h: sh, scale: 1 };
    }
    const gray = new Float32Array(dw * dh);
    const rx = sw / dw;
    const ry = sh / dh;
    for (let y = 0; y < dh; y++) {
      const sy0 = Math.floor(y * ry);
      const sy1 = Math.min(sh - 1, Math.floor((y + 1) * ry));
      for (let x = 0; x < dw; x++) {
        const sx0 = Math.floor(x * rx);
        const sx1 = Math.min(sw - 1, Math.floor((x + 1) * rx));
        let sum = 0;
        let cnt = 0;
        for (let sy = sy0; sy <= sy1; sy++) {
          for (let sx = sx0; sx <= sx1; sx++) {
            const o = (sy * sw + sx) * 4;
            sum += 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
            cnt++;
          }
        }
        gray[y * dw + x] = sum / Math.max(1, cnt);
      }
    }
    return { gray, w: dw, h: dh, scale };
  }

  function gaussianBlur5x5(src, w, h) {
    const k = [1, 4, 6, 4, 1];
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);

    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let d = -2; d <= 2; d++) {
          const px = clamp(x + d, 0, w - 1);
          sum += src[row + px] * k[d + 2];
        }
        tmp[row + x] = sum * 0.0625;
      }
    }

    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let d = -2; d <= 2; d++) {
          const py = clamp(y + d, 0, h - 1);
          sum += tmp[py * w + x] * k[d + 2];
        }
        out[row + x] = sum * 0.0625;
      }
    }
    return out;
  }

  function sobelEdges(gray, w, h) {
    const mag = new Float32Array(w * h);
    const dir = new Uint8Array(w * h);
    let maxMag = 0;
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const a = gray[row - w + x - 1], b = gray[row - w + x], c = gray[row - w + x + 1];
        const d = gray[row + x - 1], f = gray[row + x + 1];
        const g = gray[row + w + x - 1], hb = gray[row + w + x], ic = gray[row + w + x + 1];
        const gx = -a + c - 2 * d + 2 * f - g + ic;
        const gy = -a - 2 * b - c + g + 2 * hb + ic;
        const m = Math.hypot(gx, gy);
        mag[row + x] = m;
        if (m > maxMag) maxMag = m;
        let ang = (Math.atan2(gy, gx) * 180) / Math.PI;
        if (ang < 0) ang += 180;
        if (ang < 22.5 || ang >= 157.5) dir[row + x] = 0;
        else if (ang < 67.5) dir[row + x] = 1;
        else if (ang < 112.5) dir[row + x] = 2;
        else dir[row + x] = 3;
      }
    }

    const nms = new Float32Array(w * h);
    const hist = new Uint32Array(256);
    const norm = maxMag > 1e-6 ? 255 / maxMag : 1;
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        const m = mag[idx];
        let p1 = 0;
        let p2 = 0;
        const d = dir[idx];
        if (d === 0) { p1 = mag[idx - 1]; p2 = mag[idx + 1]; }
        else if (d === 1) { p1 = mag[idx - w + 1]; p2 = mag[idx + w - 1]; }
        else if (d === 2) { p1 = mag[idx - w]; p2 = mag[idx + w]; }
        else { p1 = mag[idx - w - 1]; p2 = mag[idx + w + 1]; }
        if (m >= p1 && m >= p2) {
          nms[idx] = m;
          const bin = Math.min(255, Math.floor(m * norm));
          if (bin > 4) hist[bin]++;
        }
      }
    }

    let totalNonZero = 0;
    for (let i = 5; i < 256; i++) totalNonZero += hist[i];
    let acc = 0;
    let hiBin = 90;
    for (let i = 5; i < 256; i++) {
      acc += hist[i];
      if (acc >= totalNonZero * 0.72) {
        hiBin = i;
        break;
      }
    }
    const hiThresh = Math.max(24, hiBin / norm);
    const loThresh = hiThresh * 0.42;

    const edges = new Uint8Array(w * h);
    const stack = [];
    for (let i = 0; i < w * h; i++) {
      if (nms[i] >= hiThresh) {
        edges[i] = 255;
        stack.push(i);
      } else if (nms[i] >= loThresh) {
        edges[i] = 1;
      }
    }

    while (stack.length > 0) {
      const idx = stack.pop();
      const x = idx % w;
      const y = (idx - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const nIdx = ny * w + nx;
          if (edges[nIdx] === 1) {
            edges[nIdx] = 255;
            stack.push(nIdx);
          }
        }
      }
    }
    for (let i = 0; i < w * h; i++) {
      if (edges[i] !== 255) edges[i] = 0;
    }

    return { edges, mag };
  }

  function dilate3x3(bin, w, h) {
    const out = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        let on = 0;
        for (let dy = -1; dy <= 1 && !on; dy++) {
          const r = (y + dy) * w;
          for (let dx = -1; dx <= 1; dx++) {
            if (bin[r + x + dx]) { on = 1; break; }
          }
        }
        out[row + x] = on ? 255 : 0;
      }
    }
    return out;
  }

  function erode3x3(bin, w, h) {
    const out = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        let all = 1;
        for (let dy = -1; dy <= 1 && all; dy++) {
          const r = (y + dy) * w;
          for (let dx = -1; dx <= 1; dx++) {
            if (!bin[r + x + dx]) { all = 0; break; }
          }
        }
        out[row + x] = all ? 255 : 0;
      }
    }
    return out;
  }

  function traceMooreBoundary(mask, w, h) {
    let startX = -1;
    let startY = -1;
    for (let y = 1; y < h - 1 && startX === -1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        if (mask[row + x]) {
          startX = x;
          startY = y;
          break;
        }
      }
    }
    if (startX === -1) return [];

    // 8-neighbor clockwise offsets starting west.
    const dirs = [
      [-1, 0], [-1, -1], [0, -1], [1, -1],
      [1, 0], [1, 1], [0, 1], [-1, 1]
    ];
    const contour = [];
    let cx = startX;
    let cy = startY;
    let backDir = 0;
    const maxSteps = w * h * 2;

    for (let step = 0; step < maxSteps; step++) {
      contour.push({ x: cx, y: cy });
      let found = false;
      for (let k = 1; k <= 8; k++) {
        const d = (backDir + k) & 7;
        const nx = cx + dirs[d][0];
        const ny = cy + dirs[d][1];
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && mask[ny * w + nx]) {
          cx = nx;
          cy = ny;
          backDir = (d + 4) & 7;
          found = true;
          break;
        }
      }
      if (!found || (cx === startX && cy === startY && step > 4)) {
        break;
      }
    }
    return contour;
  }

  function convexHull(pts) {
    if (pts.length < 3) return pts.slice();
    const sorted = pts.slice().sort(function (a, b) {
      return a.x === b.x ? a.y - b.y : a.x - b.x;
    });
    function cross(o, a, b) {
      return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    }
    const lower = [];
    for (let i = 0; i < sorted.length; i++) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], sorted[i]) <= 0) {
        lower.pop();
      }
      lower.push(sorted[i]);
    }
    const upper = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], sorted[i]) <= 0) {
        upper.pop();
      }
      upper.push(sorted[i]);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
  }

  function simplifyRDPClosed(pts, eps) {
    if (pts.length <= 4) return pts.slice();
    function rdpOpen(arr, e) {
      if (arr.length <= 2) return arr;
      let maxD = 0;
      let idx = 0;
      const a = arr[0];
      const b = arr[arr.length - 1];
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const len = Math.hypot(vx, vy) || 1;
      for (let i = 1; i < arr.length - 1; i++) {
        const d = Math.abs((arr[i].x - a.x) * vy - (arr[i].y - a.y) * vx) / len;
        if (d > maxD) {
          maxD = d;
          idx = i;
        }
      }
      if (maxD > e) {
        const left = rdpOpen(arr.slice(0, idx + 1), e);
        const right = rdpOpen(arr.slice(idx), e);
        return left.slice(0, -1).concat(right);
      }
      return [a, b];
    }

    const half = Math.floor(pts.length / 2);
    const s1 = rdpOpen(pts.slice(0, half + 1), eps);
    const s2 = rdpOpen(pts.slice(half).concat([pts[0]]), eps);
    return s1.slice(0, -1).concat(s2.slice(0, -1));
  }

  function polygonArea(pts) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area += a.x * b.y - b.x * a.y;
    }
    return Math.abs(area) * 0.5;
  }

  function findLargestEdgeMask(closedEdges, w, h) {
    const visited = new Uint8Array(w * h);
    let bestMask = null;
    let bestSize = 0;
    const stack = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const start = y * w + x;
        if (!closedEdges[start] || visited[start]) continue;
        visited[start] = 1;
        stack.push(start);
        const comp = [];
        let minX = x, maxX = x, minY = y, maxY = y;
        while (stack.length > 0) {
          const idx = stack.pop();
          comp.push(idx);
          const cx = idx % w;
          const cy = (idx - cx) / w;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy;
            if (ny < 0 || ny >= h) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx;
              if (nx < 0 || nx >= w) continue;
              const nIdx = ny * w + nx;
              if (closedEdges[nIdx] && !visited[nIdx]) {
                visited[nIdx] = 1;
                stack.push(nIdx);
              }
            }
          }
        }
        const boxArea = (maxX - minX) * (maxY - minY);
        if (comp.length > 60 && boxArea > bestSize && boxArea < w * h * 0.96) {
          bestSize = boxArea;
          bestMask = comp;
        }
      }
    }
    if (!bestMask) return null;
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < bestMask.length; i++) mask[bestMask[i]] = 255;
    return mask;
  }

  function quadFromHull(hull) {
    if (hull.length <= 4) return hull;
    // Extreme-diagonal reduction keeps the 4 corners that maximize quadrilateral area.
    const pts = hull.slice();
    while (pts.length > 4) {
      let minDrop = Infinity;
      let dropIdx = 0;
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[(i - 1 + pts.length) % pts.length];
        const curr = pts[i];
        const next = pts[(i + 1) % pts.length];
        const tri = Math.abs((curr.x - prev.x) * (next.y - prev.y) - (curr.y - prev.y) * (next.x - prev.x));
        if (tri < minDrop) {
          minDrop = tri;
          dropIdx = i;
        }
      }
      pts.splice(dropIdx, 1);
    }
    return pts;
  }

  function fallbackQuad(w, h) {
    const px = w * 0.07;
    const py = h * 0.07;
    return [
      { x: px, y: py },
      { x: w - px, y: py },
      { x: w - px, y: h - py },
      { x: px, y: h - py }
    ];
  }

  function scoreQuad(q, w, h) {
    const areaRatio = polygonArea(q) / (w * h);
    if (areaRatio < 0.09 || areaRatio > 0.96) return -1;
    let anglePenalty = 0;
    for (let i = 0; i < 4; i++) {
      const prev = q[(i + 3) % 4];
      const curr = q[i];
      const next = q[(i + 1) % 4];
      const v1x = prev.x - curr.x;
      const v1y = prev.y - curr.y;
      const v2x = next.x - curr.x;
      const v2y = next.y - curr.y;
      const l1 = Math.hypot(v1x, v1y) || 1;
      const l2 = Math.hypot(v2x, v2y) || 1;
      const cosA = clamp((v1x * v2x + v1y * v2y) / (l1 * l2), -1, 1);
      const deg = (Math.acos(cosA) * 180) / Math.PI;
      if (deg < 35 || deg > 152) return -1;
      anglePenalty += Math.abs(deg - 90) / 90;
    }
    return areaRatio * 10 - anglePenalty * 0.8;
  }

  function detectDocumentQuad(rgba, w, h) {
    const geom = global.PlanoDocStudio.Geometry;
    const ds = downscaleRgba(rgba, w, h, 360);
    const blurred = gaussianBlur5x5(ds.gray, ds.w, ds.h);
    const edgeRes = sobelEdges(blurred, ds.w, ds.h);
    const closed = erode3x3(dilate3x3(dilate3x3(edgeRes.edges, ds.w, ds.h), ds.w, ds.h), ds.w, ds.h);
    const compMask = findLargestEdgeMask(closed, ds.w, ds.h);

    let bestQuad = null;
    if (compMask) {
      const boundary = traceMooreBoundary(compMask, ds.w, ds.h);
      if (boundary.length >= 20) {
        const hull = convexHull(boundary);
        const simp = simplifyRDPClosed(hull, Math.max(4, Math.min(ds.w, ds.h) * 0.025));
        const candidate = quadFromHull(simp.length >= 4 ? simp : hull);
        if (candidate.length === 4) {
          const ordered = geom.orderQuadCorners(candidate);
          if (scoreQuad(ordered, ds.w, ds.h) > 0) {
            const sx = w / ds.w;
            const sy = h / ds.h;
            const mapped = ordered.map(function (p) {
              return {
                x: clamp(p.x * sx, 0, w - 1),
                y: clamp(p.y * sy, 0, h - 1)
              };
            });
            const cx = (mapped[0].x + mapped[1].x + mapped[2].x + mapped[3].x) * 0.25;
            const cy = (mapped[0].y + mapped[1].y + mapped[2].y + mapped[3].y) * 0.25;
            const minSpan = Math.min(
              Math.hypot(mapped[1].x - mapped[0].x, mapped[1].y - mapped[0].y),
              Math.hypot(mapped[3].x - mapped[0].x, mapped[3].y - mapped[0].y)
            );
            // Small inward inset trims the morphological dilation rim along dark backgrounds.
            const inset = minSpan > 200 ? 4.0 : 0;
            bestQuad = mapped.map(function (p) {
              const dx = cx - p.x;
              const dy = cy - p.y;
              const len = Math.hypot(dx, dy) || 1;
              return {
                x: clamp(p.x + (dx / len) * inset, 0, w - 1),
                y: clamp(p.y + (dy / len) * inset, 0, h - 1)
              };
            });
          }
        }
      }
    }

    if (!bestQuad) {
      return { quad: fallbackQuad(w, h), confidence: 0, method: 'fallback' };
    }
    return {
      quad: bestQuad,
      confidence: Math.min(0.99, polygonArea(bestQuad) / (w * h) + 0.25),
      method: 'contour-rdp'
    };
  }

  function estimateWhitePoint(illum, n) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) {
      const b = clamp(Math.round(illum[i] * 255), 0, 255);
      hist[b]++;
    }
    let acc = 0;
    const target = n * 0.92;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= target) return Math.max(0.45, i / 255);
    }
    return 0.95;
  }

  function computeGuidedIllumination(gray01, w, h, radius, eps) {
    const n = w * h;
    const intI = buildIntegralFloat64(gray01, w, h);
    const meanI = boxFilterIntegral(intI, w, h, radius);

    const sqI = new Float64Array(n);
    for (let i = 0; i < n; i++) sqI[i] = gray01[i] * gray01[i];
    const intII = buildIntegralFloat64(sqI, w, h);
    const meanII = boxFilterIntegral(intII, w, h, radius);

    // Self-guided filter (p = I) isolates smooth background lighting while preserving text edges.
    const a = new Float64Array(n);
    const b = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const m = meanI[i];
      const varI = Math.max(0, meanII[i] - m * m);
      const ai = varI / (varI + eps);
      a[i] = ai;
      b[i] = m - ai * m;
    }

    const meanA = boxFilterIntegral(buildIntegralFloat64(a, w, h), w, h, radius);
    const meanB = boxFilterIntegral(buildIntegralFloat64(b, w, h), w, h, radius);
    const q = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      q[i] = clamp(meanA[i] * gray01[i] + meanB[i], 0.08, 1);
    }
    return q;
  }

  function guidedFilterShadowRemoval(rgba, w, h, radius, eps) {
    const n = w * h;
    const r = Math.max(4, Math.min(48, Math.round(radius || 18)));
    const e = Math.max(0.002, Math.min(0.4, Number(eps) || 0.04));
    const gray01 = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      gray01[i] = (0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]) / 255;
    }

    const localBg = computeGuidedIllumination(gray01, w, h, r, e);
    // Secondary broad pass estimates the slowly varying shadow envelope without pulling ink down.
    const shadowEnv = boxFilterIntegral(buildIntegralFloat64(localBg, w, h), w, h, Math.max(12, Math.round(r * 1.6)));
    const whiteRef = estimateWhitePoint(shadowEnv, n);
    const out = new Uint8ClampedArray(n * 4);

    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const denom = Math.max(0.18, shadowEnv[i]);
      const gain = Math.min(2.6, (whiteRef * 1.06) / denom);
      let cr = rgba[o] * gain;
      let cg = rgba[o + 1] * gain;
      let cb = rgba[o + 2] * gain;
      const lum = (0.299 * cr + 0.587 * cg + 0.114 * cb) / 255;
      if (lum > 0.86) {
        const lift = (lum - 0.86) / 0.14;
        const mix = clamp(lift * 0.65, 0, 0.72);
        cr = cr + (252 - cr) * mix;
        cg = cg + (251 - cg) * mix;
        cb = cb + (248 - cb) * mix;
      }
      out[o] = cr;
      out[o + 1] = cg;
      out[o + 2] = cb;
      out[o + 3] = 255;
    }
    return out;
  }

  function sauvolaBinarizeIntegral(rgba, w, h, winSize, k, useWolf) {
    const n = w * h;
    const gray = new Float64Array(n);
    let minVal = 255;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const g = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
      gray[i] = g;
      if (g < minVal) minVal = g;
    }

    const radius = Math.max(5, Math.min(40, Math.floor((winSize || 31) / 2)));
    const kk = typeof k === 'number' ? clamp(k, 0.05, 0.6) : 0.22;
    const intS = buildIntegralFloat64(gray, w, h);
    const intS2 = buildIntegralSqFloat64(gray, w, h);
    const mean = boxFilterIntegral(intS, w, h, radius);
    const meanSq = boxFilterIntegral(intS2, w, h, radius);

    const std = new Float64Array(n);
    let maxStd = 1;
    for (let i = 0; i < n; i++) {
      const v = Math.max(0, meanSq[i] - mean[i] * mean[i]);
      const s = Math.sqrt(v);
      std[i] = s;
      if (s > maxStd) maxStd = s;
    }

    const out = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      const m = mean[i];
      const s = std[i];
      const t = useWolf
        ? (1 - kk) * m + kk * minVal + kk * (s / maxStd) * (m - minVal)
        : m * (1 + kk * (s / 128 - 1));
      const v = gray[i] <= t ? 18 : 252;
      const o = i * 4;
      out[o] = v;
      out[o + 1] = v;
      out[o + 2] = v;
      out[o + 3] = 255;
    }
    return out;
  }

  function whiteboardChromaBoost(rgba, w, h, radius, eps) {
    const clean = guidedFilterShadowRemoval(rgba, w, h, Math.max(16, radius || 22), eps || 0.05);
    const n = w * h;
    const out = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const r = clean[o] / 255;
      const g = clean[o + 1] / 255;
      const b = clean[o + 2] / 255;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 1e-4 ? (maxC - minC) / maxC : 0;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      if (sat < 0.16 && lum > 0.72) {
        out[o] = 252;
        out[o + 1] = 252;
        out[o + 2] = 250;
      } else if (sat >= 0.16) {
        const boost = 1.65;
        out[o] = clamp((lum + (r - lum) * boost) * 255 * 0.92, 0, 255);
        out[o + 1] = clamp((lum + (g - lum) * boost) * 255 * 0.92, 0, 255);
        out[o + 2] = clamp((lum + (b - lum) * boost) * 255 * 0.92, 0, 255);
      } else {
        const dark = clamp((lum - 0.12) * 1.15, 0, 1);
        out[o] = clean[o] * dark;
        out[o + 1] = clean[o + 1] * dark;
        out[o + 2] = clean[o + 2] * dark;
      }
      out[o + 3] = 255;
    }
    return out;
  }

  function applySharpness(rgba, w, h, amount) {
    const amt = clamp(Number(amount) || 0, 0, 2);
    if (amt < 0.02) return rgba;
    const out = new Uint8ClampedArray(rgba.length);
    for (let y = 0; y < h; y++) {
      const yU = y > 0 ? y - 1 : 0;
      const yD = y < h - 1 ? y + 1 : h - 1;
      for (let x = 0; x < w; x++) {
        const xL = x > 0 ? x - 1 : 0;
        const xR = x < w - 1 ? x + 1 : w - 1;
        const o = (y * w + x) * 4;
        const oU = (yU * w + x) * 4;
        const oD = (yD * w + x) * 4;
        const oL = (y * w + xL) * 4;
        const oR = (y * w + xR) * 4;
        for (let c = 0; c < 3; c++) {
          const avg = (rgba[oU + c] + rgba[oD + c] + rgba[oL + c] + rgba[oR + c]) * 0.25;
          out[o + c] = rgba[o + c] + (rgba[o + c] - avg) * amt;
        }
        out[o + 3] = 255;
      }
    }
    return out;
  }

  global.PlanoDocStudio = global.PlanoDocStudio || {};
  global.PlanoDocStudio.Vision = {
    buildIntegralFloat64,
    buildIntegralSqFloat64,
    boxFilterIntegral,
    detectDocumentQuad,
    guidedFilterShadowRemoval,
    sauvolaBinarizeIntegral,
    whiteboardChromaBoost,
    applySharpness
  };
})(window);
