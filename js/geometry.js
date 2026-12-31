(function (global) {
  'use strict';

  function orderQuadCorners(pts) {
    if (!Array.isArray(pts) || pts.length !== 4) {
      return pts;
    }
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < 4; i++) {
      cx += pts[i].x;
      cy += pts[i].y;
    }
    cx *= 0.25;
    cy *= 0.25;

    const sorted = pts.slice().sort(function (a, b) {
      return Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx);
    });

    let tlIdx = 0;
    let bestSum = Infinity;
    for (let i = 0; i < 4; i++) {
      const s = sorted[i].x + sorted[i].y;
      if (s < bestSum) {
        bestSum = s;
        tlIdx = i;
      }
    }

    return [
      { x: sorted[tlIdx].x, y: sorted[tlIdx].y },
      { x: sorted[(tlIdx + 1) % 4].x, y: sorted[(tlIdx + 1) % 4].y },
      { x: sorted[(tlIdx + 2) % 4].x, y: sorted[(tlIdx + 2) % 4].y },
      { x: sorted[(tlIdx + 3) % 4].x, y: sorted[(tlIdx + 3) % 4].y }
    ];
  }

  function mat3Mul(A, B) {
    const out = new Float64Array(9);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        out[r * 3 + c] =
          A[r * 3] * B[c] +
          A[r * 3 + 1] * B[3 + c] +
          A[r * 3 + 2] * B[6 + c];
      }
    }
    return out;
  }

  function invert3x3(m) {
    const a = m[0], b = m[1], c = m[2];
    const d = m[3], e = m[4], f = m[5];
    const g = m[6], h = m[7], i = m[8];

    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const D = -(b * i - c * h);
    const E = a * i - c * g;
    const F = -(a * h - b * g);
    const G = b * f - c * e;
    const H = -(a * f - c * d);
    const I = a * e - b * d;

    const det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-14) {
      return null;
    }
    const invDet = 1 / det;
    return new Float64Array([
      A * invDet, D * invDet, G * invDet,
      B * invDet, E * invDet, H * invDet,
      C * invDet, F * invDet, I * invDet
    ]);
  }

  function normalizePointsHartley(pts) {
    const n = pts.length;
    let mx = 0;
    let my = 0;
    for (let i = 0; i < n; i++) {
      mx += pts[i].x;
      my += pts[i].y;
    }
    mx /= n;
    my /= n;

    let meanDist = 0;
    for (let i = 0; i < n; i++) {
      meanDist += Math.hypot(pts[i].x - mx, pts[i].y - my);
    }
    meanDist /= n;
    const scale = meanDist > 1e-9 ? Math.SQRT2 / meanDist : 1;

    const T = new Float64Array([
      scale, 0, -scale * mx,
      0, scale, -scale * my,
      0, 0, 1
    ]);

    const normPts = new Array(n);
    for (let i = 0; i < n; i++) {
      normPts[i] = {
        x: (pts[i].x - mx) * scale,
        y: (pts[i].y - my) * scale
      };
    }

    return { T, pts: normPts };
  }

  function solveLinear8(A, b) {
    const n = 8;
    const M = new Float64Array(n * (n + 1));
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        M[r * 9 + c] = A[r * n + c];
      }
      M[r * 9 + 8] = b[r];
    }

    for (let col = 0; col < n; col++) {
      let pivotRow = col;
      let maxVal = Math.abs(M[col * 9 + col]);
      for (let r = col + 1; r < n; r++) {
        const v = Math.abs(M[r * 9 + col]);
        if (v > maxVal) {
          maxVal = v;
          pivotRow = r;
        }
      }
      if (maxVal < 1e-12) return null;

      if (pivotRow !== col) {
        for (let c = col; c <= n; c++) {
          const tmp = M[col * 9 + c];
          M[col * 9 + c] = M[pivotRow * 9 + c];
          M[pivotRow * 9 + c] = tmp;
        }
      }

      const piv = M[col * 9 + col];
      for (let r = col + 1; r < n; r++) {
        const factor = M[r * 9 + col] / piv;
        M[r * 9 + col] = 0;
        for (let c = col + 1; c <= n; c++) {
          M[r * 9 + c] -= factor * M[col * 9 + c];
        }
      }
    }

    const x = new Float64Array(n);
    for (let r = n - 1; r >= 0; r--) {
      let sum = M[r * 9 + 8];
      for (let c = r + 1; c < n; c++) {
        sum -= M[r * 9 + c] * x[c];
      }
      x[r] = sum / M[r * 9 + r];
    }
    return x;
  }

  function computeHomography(srcPts, dstPts) {
    if (!srcPts || !dstPts || srcPts.length !== 4 || dstPts.length !== 4) {
      return null;
    }

    const ns = normalizePointsHartley(srcPts);
    const nd = normalizePointsHartley(dstPts);
    const A = new Float64Array(64);
    const b = new Float64Array(8);

    for (let i = 0; i < 4; i++) {
      const sx = ns.pts[i].x;
      const sy = ns.pts[i].y;
      const dx = nd.pts[i].x;
      const dy = nd.pts[i].y;
      const r0 = i * 2;
      const r1 = r0 + 1;

      A[r0 * 8 + 0] = sx;
      A[r0 * 8 + 1] = sy;
      A[r0 * 8 + 2] = 1;
      A[r0 * 8 + 6] = -dx * sx;
      A[r0 * 8 + 7] = -dx * sy;
      b[r0] = dx;

      A[r1 * 8 + 3] = sx;
      A[r1 * 8 + 4] = sy;
      A[r1 * 8 + 5] = 1;
      A[r1 * 8 + 6] = -dy * sx;
      A[r1 * 8 + 7] = -dy * sy;
      b[r1] = dy;
    }

    const h = solveLinear8(A, b);
    if (!h) return null;

    const Hnorm = new Float64Array([
      h[0], h[1], h[2],
      h[3], h[4], h[5],
      h[6], h[7], 1
    ]);

    const invTd = invert3x3(nd.T);
    if (!invTd) return null;

    const H = mat3Mul(mat3Mul(invTd, Hnorm), ns.T);
    if (Math.abs(H[8]) > 1e-12) {
      const inv = 1 / H[8];
      for (let i = 0; i < 9; i++) H[i] *= inv;
    }
    return H;
  }

  function applyHomography(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    if (Math.abs(w) < 1e-12) return { x: 0, y: 0 };
    return {
      x: (H[0] * x + H[1] * y + H[2]) / w,
      y: (H[3] * x + H[4] * y + H[5]) / w
    };
  }

  function reprojectionError(H, srcPts, dstPts) {
    let maxErr = 0;
    for (let i = 0; i < srcPts.length; i++) {
      const p = applyHomography(H, srcPts[i].x, srcPts[i].y);
      const err = Math.hypot(p.x - dstPts[i].x, p.y - dstPts[i].y);
      if (err > maxErr) maxErr = err;
    }
    return maxErr;
  }

  function cross3(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function dot3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function euclideanQuadRatio(q) {
    const wTop = Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y);
    const wBot = Math.hypot(q[2].x - q[3].x, q[2].y - q[3].y);
    const hLeft = Math.hypot(q[3].x - q[0].x, q[3].y - q[0].y);
    const hRight = Math.hypot(q[2].x - q[1].x, q[2].y - q[1].y);
    const avgW = (wTop + wBot) * 0.5;
    const avgH = Math.max(1, (hLeft + hRight) * 0.5);
    return avgW / avgH;
  }

  function estimateAspectRatioZhangHe(quad, imgW, imgH) {
    const q = orderQuadCorners(quad);
    const u0 = imgW * 0.5;
    const v0 = imgH * 0.5;

    // Zhang & He corner order: m1=TL, m2=TR, m3=BL, m4=BR.
    const m1 = [q[0].x - u0, q[0].y - v0, 1];
    const m2 = [q[1].x - u0, q[1].y - v0, 1];
    const m3 = [q[3].x - u0, q[3].y - v0, 1];
    const m4 = [q[2].x - u0, q[2].y - v0, 1];

    const fallbackRatio = euclideanQuadRatio(q);
    const c14 = cross3(m1, m4);
    const c24 = cross3(m2, m4);
    const c34 = cross3(m3, m4);

    const den2 = dot3(c24, m3);
    const den3 = dot3(c34, m2);
    if (Math.abs(den2) < 1e-9 || Math.abs(den3) < 1e-9) {
      return { ratio: fallbackRatio, focalPx: null, method: 'euclidean' };
    }

    const k2 = dot3(c14, m3) / den2;
    const k3 = dot3(c14, m2) / den3;
    const n2 = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 - 1];
    const n3 = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 - 1];

    const denomF = n2[2] * n3[2];
    const maxDim = Math.max(imgW, imgH);
    if (Math.abs(denomF) < 1e-5) {
      return { ratio: fallbackRatio, focalPx: null, method: 'euclidean' };
    }

    const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / denomF;
    if (!Number.isFinite(f2) || f2 < (0.28 * maxDim) * (0.28 * maxDim) || f2 > (7.5 * maxDim) * (7.5 * maxDim)) {
      return { ratio: fallbackRatio, focalPx: null, method: 'euclidean' };
    }

    const numW = n2[0] * n2[0] + n2[1] * n2[1] + f2 * n2[2] * n2[2];
    const numH = n3[0] * n3[0] + n3[1] * n3[1] + f2 * n3[2] * n3[2];
    if (numW <= 0 || numH <= 0) {
      return { ratio: fallbackRatio, focalPx: null, method: 'euclidean' };
    }

    const ratio = Math.sqrt(numW / numH);
    if (!Number.isFinite(ratio) || ratio < 0.2 || ratio > 4.5) {
      return { ratio: fallbackRatio, focalPx: null, method: 'euclidean' };
    }

    return {
      ratio,
      focalPx: Math.sqrt(f2),
      method: 'zhang-he'
    };
  }

  function computeOutputDimensions(quad, imgW, imgH, aspectPreset, maxEdge) {
    const q = orderQuadCorners(quad);
    const limit = maxEdge || 1300;
    const est = estimateAspectRatioZhangHe(q, imgW, imgH);

    let ratio = est.ratio;
    if (aspectPreset === 'a4') {
      ratio = ratio > 1 ? 297 / 210 : 210 / 297;
    } else if (aspectPreset === 'letter') {
      ratio = ratio > 1 ? 11 / 8.5 : 8.5 / 11;
    } else if (aspectPreset === 'receipt') {
      ratio = Math.min(0.46, Math.max(0.28, ratio));
    } else if (aspectPreset === '16:9') {
      ratio = 16 / 9;
    }

    const wTop = Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y);
    const wBot = Math.hypot(q[2].x - q[3].x, q[2].y - q[3].y);
    const hLeft = Math.hypot(q[3].x - q[0].x, q[3].y - q[0].y);
    const hRight = Math.hypot(q[2].x - q[1].x, q[2].y - q[1].y);
    const baseSpan = Math.max(wTop, wBot, hLeft, hRight, 320);
    const clampedLong = Math.min(limit, Math.max(420, Math.round(baseSpan)));

    let dstW;
    let dstH;
    if (ratio >= 1) {
      dstW = clampedLong;
      dstH = Math.max(120, Math.round(dstW / ratio));
    } else {
      dstH = clampedLong;
      dstW = Math.max(120, Math.round(dstH * ratio));
    }

    return {
      width: dstW,
      height: dstH,
      ratio,
      focalPx: est.focalPx,
      method: aspectPreset === 'auto' ? est.method : aspectPreset
    };
  }

  function catmullRomWeights(t, out) {
    const t2 = t * t;
    const t3 = t2 * t;
    out[0] = 0.5 * (-t + 2 * t2 - t3);
    out[1] = 0.5 * (2 - 5 * t2 + 3 * t3);
    out[2] = 0.5 * (t + 4 * t2 - 3 * t3);
    out[3] = 0.5 * (-t2 + t3);
  }

  function clampInt(v, lo, hi) {
    if (!Number.isFinite(v)) return lo;
    return v < lo ? lo : v > hi ? hi : v;
  }

  function warpPerspectiveBicubic(srcData, sw, sh, dstW, dstH, HdstToSrc, fastBilinear) {
    const dst = new Uint8ClampedArray(dstW * dstH * 4);
    const h0 = HdstToSrc[0], h1 = HdstToSrc[1], h2 = HdstToSrc[2];
    const h3 = HdstToSrc[3], h4 = HdstToSrc[4], h5 = HdstToSrc[5];
    const h6 = HdstToSrc[6], h7 = HdstToSrc[7], h8 = HdstToSrc[8];
    const maxX = sw - 1;
    const maxY = sh - 1;
    const wx = new Float64Array(4);
    const wy = new Float64Array(4);

    for (let y = 0; y < dstH; y++) {
      let sxNum = h1 * y + h2;
      let syNum = h4 * y + h5;
      let szDen = h7 * y + h8;
      let dstOff = y * dstW * 4;

      for (let x = 0; x < dstW; x++) {
        if (Math.abs(szDen) < 1e-9) {
          dst[dstOff] = 248;
          dst[dstOff + 1] = 246;
          dst[dstOff + 2] = 240;
          dst[dstOff + 3] = 255;
          sxNum += h0;
          syNum += h3;
          szDen += h6;
          dstOff += 4;
          continue;
        }
        const invZ = 1 / szDen;
        const sx = sxNum * invZ;
        const sy = syNum * invZ;
        sxNum += h0;
        syNum += h3;
        szDen += h6;

        if (!Number.isFinite(sx) || !Number.isFinite(sy)) {
          dst[dstOff] = 248;
          dst[dstOff + 1] = 246;
          dst[dstOff + 2] = 240;
          dst[dstOff + 3] = 255;
          dstOff += 4;
          continue;
        }

        if (fastBilinear) {
          const x0 = clampInt(Math.floor(sx), 0, maxX);
          const y0 = clampInt(Math.floor(sy), 0, maxY);
          const x1 = clampInt(x0 + 1, 0, maxX);
          const y1 = clampInt(y0 + 1, 0, maxY);
          const fx = Math.max(0, Math.min(1, sx - x0));
          const fy = Math.max(0, Math.min(1, sy - y0));
          const i00 = (y0 * sw + x0) * 4;
          const i10 = (y0 * sw + x1) * 4;
          const i01 = (y1 * sw + x0) * 4;
          const i11 = (y1 * sw + x1) * 4;
          const w00 = (1 - fx) * (1 - fy);
          const w10 = fx * (1 - fy);
          const w01 = (1 - fx) * fy;
          const w11 = fx * fy;
          dst[dstOff] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
          dst[dstOff + 1] = srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
          dst[dstOff + 2] = srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
          dst[dstOff + 3] = 255;
        } else {
          const ix = Math.floor(sx);
          const iy = Math.floor(sy);
          catmullRomWeights(sx - ix, wx);
          catmullRomWeights(sy - iy, wy);

          let rr = 0;
          let gg = 0;
          let bb = 0;
          for (let j = 0; j < 4; j++) {
            const py = clampInt(iy + j - 1, 0, maxY);
            const rowOff = py * sw;
            const wyj = wy[j];
            for (let i = 0; i < 4; i++) {
              const px = clampInt(ix + i - 1, 0, maxX);
              const off = (rowOff + px) * 4;
              const wt = wyj * wx[i];
              rr += srcData[off] * wt;
              gg += srcData[off + 1] * wt;
              bb += srcData[off + 2] * wt;
            }
          }
          dst[dstOff] = rr;
          dst[dstOff + 1] = gg;
          dst[dstOff + 2] = bb;
          dst[dstOff + 3] = 255;
        }

        dstOff += 4;
      }
    }

    return dst;
  }

  global.PlanoDocStudio = global.PlanoDocStudio || {};
  global.PlanoDocStudio.Geometry = {
    orderQuadCorners,
    mat3Mul,
    invert3x3,
    normalizePointsHartley,
    computeHomography,
    applyHomography,
    reprojectionError,
    estimateAspectRatioZhangHe,
    computeOutputDimensions,
    warpPerspectiveBicubic
  };
})(window);
