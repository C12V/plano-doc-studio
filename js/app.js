(function (global) {
  'use strict';

  const P = global.PlanoDocStudio;
  const Geom = P.Geometry;
  const Vision = P.Vision;
  const Exif = P.Exif;
  const PdfWriter = P.PdfWriter;
  const Samples = P.Samples;

  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function fmtMs(v) {
    return Number(v || 0).toFixed(1).replace('.', ',') + ' ms';
  }

  const state = {
    theme: 'light',
    sampleId: 'contrato',
    sourceCanvas: null,
    sourceData: null,
    sourceW: 0,
    sourceH: 0,
    quad: null,
    detectInfo: null,
    rawFileBytes: null,
    exifReport: null,
    mode: 'guided',
    aspect: 'auto',
    pdfPageSize: 'auto',
    sauvolaK: 0.22,
    sauvolaWin: 31,
    guidedRadius: 18,
    guidedEps: 0.04,
    sharpness: 0.35,
    splitPos: 0.52,
    compareFullscreen: false,
    draggingCorner: -1,
    hoverCorner: -1,
    draggingSplit: false,
    pointerImgPos: null,
    rectCanvas: null,
    rectOrigCanvas: null,
    latencies: { detect: 0, homography: 0, restore: 0, total: 0, aspect: null },
    queue: [],
    stream: null,
    nextPageId: 1
  };

  function showToast(msg, isError) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    t.className = 'toast' + (isError ? ' is-error' : '');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(function () {
      t.hidden = true;
    }, 3200);
  }

  function setTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    $('btn-theme').textContent = state.theme === 'dark' ? 'Papel' : 'Câmara Escura';
    drawSourceCanvas();
    drawResultCanvas();
  }

  function canvasMetrics(canvas, imgW, imgH) {
    const rect = canvas.getBoundingClientRect();
    const cw = Math.max(120, Math.round(rect.width));
    const ch = Math.max(120, Math.round(rect.height));
    const pad = 16;
    const scale = Math.min((cw - pad * 2) / Math.max(1, imgW), (ch - pad * 2) / Math.max(1, imgH));
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const ox = (cw - drawW) * 0.5;
    const oy = (ch - drawH) * 0.5;
    return { cw, ch, scale, ox, oy, drawW, drawH };
  }

  function ensureCanvasSize(canvas, cw, ch) {
    const dpr = global.devicePixelRatio || 1;
    const targetW = Math.round(cw * dpr);
    const targetH = Math.round(ch * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function drawSourceCanvas() {
    const canvas = $('source-canvas');
    if (!canvas || !state.sourceCanvas) return;
    const m = canvasMetrics(canvas, state.sourceW, state.sourceH);
    const ctx = ensureCanvasSize(canvas, m.cw, m.ch);
    const isDark = state.theme === 'dark';

    ctx.fillStyle = isDark ? '#1B1B18' : '#E7E2D6';
    ctx.fillRect(0, 0, m.cw, m.ch);

    ctx.drawImage(state.sourceCanvas, m.ox, m.oy, m.drawW, m.drawH);

    if (state.quad && state.quad.length === 4) {
      const pts = state.quad.map(function (p) {
        return { x: m.ox + p.x * m.scale, y: m.oy + p.y * m.scale };
      });

      // Dim outside region softly via even-odd clip path.
      ctx.save();
      ctx.beginPath();
      ctx.rect(m.ox, m.oy, m.drawW, m.drawH);
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(20, 18, 15, 0.34)';
      ctx.fill('evenodd');
      ctx.restore();

      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.stroke();

      const labels = ['TL', 'TR', 'BR', 'BL'];
      for (let i = 0; i < 4; i++) {
        const active = i === state.draggingCorner || i === state.hoverCorner;
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, active ? 10 : 7.5, 0, Math.PI * 2);
        ctx.fillStyle = active ? '#B45309' : '#FAF7F0';
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = active ? '#FAF7F0' : '#B45309';
        ctx.stroke();

        ctx.fillStyle = active ? '#FAF7F0' : '#171715';
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labels[i], pts[i].x, pts[i].y + 0.5);
      }

      // 3x circular zoom loupe while dragging or hovering a corner handle.
      const loupeIdx = state.draggingCorner >= 0 ? state.draggingCorner : state.hoverCorner;
      if (loupeIdx >= 0) {
        const gp = state.quad[loupeIdx];
        const sp = pts[loupeIdx];
        const r = 52;
        const zoom = 3;
        const lx = sp.x + (sp.x > m.cw * 0.68 ? -76 : 76);
        const ly = sp.y + (sp.y < m.ch * 0.32 ? 76 : -76);
        const clampedX = Math.max(r + 6, Math.min(m.cw - r - 6, lx));
        const clampedY = Math.max(r + 6, Math.min(m.ch - r - 6, ly));

        ctx.save();
        ctx.beginPath();
        ctx.arc(clampedX, clampedY, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = '#171715';
        ctx.fillRect(clampedX - r, clampedY - r, r * 2, r * 2);
        const srcSpan = (r * 2) / zoom;
        ctx.drawImage(
          state.sourceCanvas,
          gp.x - srcSpan * 0.5, gp.y - srcSpan * 0.5, srcSpan, srcSpan,
          clampedX - r, clampedY - r, r * 2, r * 2
        );
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(clampedX - 12, clampedY);
        ctx.lineTo(clampedX + 12, clampedY);
        ctx.moveTo(clampedX, clampedY - 12);
        ctx.lineTo(clampedX, clampedY + 12);
        ctx.stroke();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(clampedX, clampedY, r, 0, Math.PI * 2);
        ctx.strokeStyle = '#B45309';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
  }

  function drawResultCanvas() {
    const canvas = $('result-canvas');
    if (!canvas || !state.rectCanvas || !state.rectOrigCanvas) return;
    const imgW = state.rectCanvas.width;
    const imgH = state.rectCanvas.height;
    const m = canvasMetrics(canvas, imgW, imgH);
    const ctx = ensureCanvasSize(canvas, m.cw, m.ch);
    const isDark = state.theme === 'dark';

    ctx.fillStyle = isDark ? '#1B1B18' : '#E7E2D6';
    ctx.fillRect(0, 0, m.cw, m.ch);

    const splitX = m.ox + m.drawW * state.splitPos;

    // Right side: restored document.
    ctx.drawImage(state.rectCanvas, m.ox, m.oy, m.drawW, m.drawH);

    // Left side: original rectified before enhancement.
    if (state.mode !== 'original') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(m.ox, m.oy, Math.max(0, splitX - m.ox), m.drawH);
      ctx.clip();
      ctx.drawImage(state.rectOrigCanvas, m.ox, m.oy, m.drawW, m.drawH);
      ctx.restore();

      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(splitX, m.oy);
      ctx.lineTo(splitX, m.oy + m.drawH);
      ctx.stroke();

      const cy = m.oy + m.drawH * 0.5;
      ctx.fillStyle = '#B45309';
      ctx.beginPath();
      ctx.arc(splitX, cy, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FAF7F0';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#FAF7F0';
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('<>', splitX, cy + 0.5);

      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(23, 23, 21, 0.78)';
      ctx.fillRect(m.ox + 8, m.oy + 8, 52, 18);
      ctx.fillRect(m.ox + m.drawW - 64, m.oy + 8, 56, 18);
      ctx.fillStyle = '#FAF7F0';
      ctx.fillText('ANTES', m.ox + 34, m.oy + 17.5);
      ctx.fillText('DEPOIS', m.ox + m.drawW - 36, m.oy + 17.5);
    }
  }

  function processPipeline(fastPreview) {
    if (!state.sourceData || !state.quad) return;
    const tStart = performance.now();
    const q = Geom.orderQuadCorners(state.quad);
    if (!fastPreview) {
      state.quad = q;
    }

    const dims = Geom.computeOutputDimensions(q, state.sourceW, state.sourceH, state.aspect, fastPreview ? 640 : 1040);
    const dstQuad = [
      { x: 0, y: 0 },
      { x: dims.width - 1, y: 0 },
      { x: dims.width - 1, y: dims.height - 1 },
      { x: 0, y: dims.height - 1 }
    ];

    const tH0 = performance.now();
    const HdstToSrc = Geom.computeHomography(dstQuad, q);
    if (!HdstToSrc) return;
    const origPixels = Geom.warpPerspectiveBicubic(
      state.sourceData.data,
      state.sourceW,
      state.sourceH,
      dims.width,
      dims.height,
      HdstToSrc,
      Boolean(fastPreview)
    );
    const tH1 = performance.now();

    const origCanvas = document.createElement('canvas');
    origCanvas.width = dims.width;
    origCanvas.height = dims.height;
    origCanvas.getContext('2d').putImageData(new ImageData(origPixels, dims.width, dims.height), 0, 0);

    const tR0 = performance.now();
    let restored = origPixels;
    if (state.mode === 'guided') {
      restored = Vision.guidedFilterShadowRemoval(origPixels, dims.width, dims.height, state.guidedRadius, state.guidedEps);
    } else if (state.mode === 'sauvola') {
      restored = Vision.sauvolaBinarizeIntegral(origPixels, dims.width, dims.height, state.sauvolaWin, state.sauvolaK, false);
    } else if (state.mode === 'wolf') {
      restored = Vision.sauvolaBinarizeIntegral(origPixels, dims.width, dims.height, state.sauvolaWin, state.sauvolaK, true);
    } else if (state.mode === 'whiteboard') {
      restored = Vision.whiteboardChromaBoost(origPixels, dims.width, dims.height, state.guidedRadius, state.guidedEps);
    }

    if (state.mode !== 'sauvola' && state.mode !== 'wolf' && state.sharpness > 0.02 && !fastPreview) {
      restored = Vision.applySharpness(restored, dims.width, dims.height, state.sharpness);
    }
    const tR1 = performance.now();

    const resCanvas = document.createElement('canvas');
    resCanvas.width = dims.width;
    resCanvas.height = dims.height;
    resCanvas.getContext('2d').putImageData(new ImageData(restored, dims.width, dims.height), 0, 0);

    state.rectOrigCanvas = origCanvas;
    state.rectCanvas = resCanvas;
    state.latencies.homography = tH1 - tH0;
    state.latencies.restore = tR1 - tR0;
    state.latencies.total = state.latencies.detect + (performance.now() - tStart);
    state.latencies.aspect = dims;

    updateTelemetry();
    drawSourceCanvas();
    drawResultCanvas();
  }

  function updateTelemetry() {
    $('lat-detect').textContent = fmtMs(state.latencies.detect);
    $('lat-homog').textContent = fmtMs(state.latencies.homography);
    $('lat-restore').textContent = fmtMs(state.latencies.restore);
    $('lat-total').textContent = fmtMs(state.latencies.total);

    const a = state.latencies.aspect;
    if (a) {
      $('ratio-readout').textContent =
        a.width + '×' + a.height + ' px · w/h ' + a.ratio.toFixed(2) +
        (a.focalPx ? ' · f ' + Math.round(a.focalPx) + 'px' : '') +
        ' (' + a.method + ')';
    }
  }

  function renderExifPanel() {
    const box = $('exif-box');
    if (!box) return;
    box.replaceChildren();
    const rep = state.exifReport;

    const status = el('div', 'exif-status ' + (rep && rep.metadataBytes > 0 ? 'has-meta' : 'clean'));
    if (!rep || rep.metadataBytes === 0) {
      status.textContent = 'Entrada sem EXIF/GPS · 0 bytes na saída';
    } else {
      status.textContent =
        rep.format + ': ' + rep.metadataBytes + ' bytes detectados' +
        (rep.hasGps ? ' (contém GPS)' : '') + ' · 0 bytes EXIF na saída';
    }
    box.appendChild(status);

    if (rep && rep.tags.length > 0) {
      const list = el('div', 'exif-list');
      const limit = Math.min(8, rep.tags.length);
      for (let i = 0; i < limit; i++) {
        const tg = rep.tags[i];
        const row = el('div', 'exif-row');
        row.appendChild(el('span', 'exif-key', tg.section + ' · ' + tg.tag));
        row.appendChild(el('span', 'exif-val', tg.value));
        list.appendChild(row);
      }
      box.appendChild(list);
    }
  }

  function loadImageFromCanvas(canvas, rawBytes, presetMode, presetAspect) {
    state.sourceCanvas = canvas;
    state.sourceW = canvas.width;
    state.sourceH = canvas.height;
    state.sourceData = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    state.rawFileBytes = rawBytes || null;
    state.exifReport = rawBytes ? Exif.inspectMetadata(rawBytes) : { format: 'CANVAS', metadataBytes: 0, hasGps: false, tags: [] };

    if (presetMode) {
      state.mode = presetMode;
      $('mode-select').value = presetMode;
    }
    if (presetAspect) {
      state.aspect = presetAspect;
      $('aspect-select').value = presetAspect;
    }

    const t0 = performance.now();
    const det = Vision.detectDocumentQuad(state.sourceData.data, state.sourceW, state.sourceH);
    state.latencies.detect = performance.now() - t0;
    state.detectInfo = det;
    state.quad = det.quad;

    syncSliderVisibility();
    renderExifPanel();
    processPipeline(false);
  }

  function loadSample(id) {
    state.sampleId = id;
    const sample = Samples.buildSample(id);
    loadImageFromCanvas(sample.canvas, sample.rawFileBytes, sample.recommendedMode, sample.recommendedAspect);
    showToast('Amostra carregada: ' + sample.label);
  }

  function syncSliderVisibility() {
    const isBin = state.mode === 'sauvola' || state.mode === 'wolf';
    $('sauvola-controls').hidden = !isBin;
    $('guided-controls').hidden = isBin || state.mode === 'original';
  }

  function rotateCanvas90(srcCanvas) {
    const out = document.createElement('canvas');
    out.width = srcCanvas.height;
    out.height = srcCanvas.width;
    const ctx = out.getContext('2d');
    ctx.translate(out.width * 0.5, out.height * 0.5);
    ctx.rotate(Math.PI * 0.5);
    ctx.drawImage(srcCanvas, -srcCanvas.width * 0.5, -srcCanvas.height * 0.5);
    return out;
  }

  function addCurrentPageToQueue() {
    if (!state.rectCanvas) return;
    const copy = document.createElement('canvas');
    copy.width = state.rectCanvas.width;
    copy.height = state.rectCanvas.height;
    copy.getContext('2d').drawImage(state.rectCanvas, 0, 0);

    const jpgUrl = copy.toDataURL('image/jpeg', 0.9);
    const jpgBytes = Exif.stripMetadata(PdfWriter.dataUrlToUint8(jpgUrl));

    state.queue.push({
      id: 'pg-' + state.nextPageId++,
      label: 'Página ' + (state.queue.length + 1),
      canvas: copy,
      jpegBytes: jpgBytes,
      widthPx: copy.width,
      heightPx: copy.height
    });
    renderQueue();
    showToast('Página adicionada à fila (' + state.queue.length + ').');
  }

  function renderQueue() {
    const list = $('queue-list');
    const expBtn = $('btn-export-pdf');
    const count = state.queue.length;
    expBtn.textContent = 'Exportar PDF (' + (count > 0 ? count : 1) + ')';
    list.replaceChildren();

    if (count === 0) {
      list.appendChild(el('p', 'queue-empty', 'Fila vazia — exportar PDF usará a página atual.'));
      return;
    }

    for (let i = 0; i < count; i++) {
      const item = state.queue[i];
      const row = el('div', 'queue-item');
      const thumb = el('img', 'queue-thumb');
      thumb.alt = item.label;
      thumb.src = item.canvas.toDataURL('image/jpeg', 0.5);
      row.appendChild(thumb);

      const meta = el('div', 'queue-meta');
      meta.appendChild(el('strong', '', 'Pág. ' + (i + 1)));
      meta.appendChild(el('span', 'queue-dim', item.widthPx + '×' + item.heightPx));
      row.appendChild(meta);

      const btns = el('div', 'queue-actions');
      const up = el('button', 'btn btn-xs', 'Subir');
      up.type = 'button';
      up.disabled = i === 0;
      up.addEventListener('click', (function (idx) {
        return function () {
          const tmp = state.queue[idx - 1];
          state.queue[idx - 1] = state.queue[idx];
          state.queue[idx] = tmp;
          renderQueue();
        };
      })(i));

      const rot = el('button', 'btn btn-xs', '90°');
      rot.type = 'button';
      rot.addEventListener('click', (function (idx) {
        return function () {
          const pg = state.queue[idx];
          const rotated = rotateCanvas90(pg.canvas);
          pg.canvas = rotated;
          pg.widthPx = rotated.width;
          pg.heightPx = rotated.height;
          pg.jpegBytes = Exif.stripMetadata(PdfWriter.dataUrlToUint8(rotated.toDataURL('image/jpeg', 0.9)));
          renderQueue();
        };
      })(i));

      const del = el('button', 'btn btn-xs btn-danger-ghost', 'Remover');
      del.type = 'button';
      del.addEventListener('click', (function (idx) {
        return function () {
          state.queue.splice(idx, 1);
          renderQueue();
        };
      })(i));

      btns.appendChild(up);
      btns.appendChild(rot);
      btns.appendChild(del);
      row.appendChild(btns);
      list.appendChild(row);
    }
  }

  function downloadBlob(bytes, mime, filename) {
    const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportPdf() {
    let pages = state.queue.map(function (pg) {
      return {
        jpegBytes: pg.jpegBytes,
        widthPx: pg.widthPx,
        heightPx: pg.heightPx,
        pageSize: state.pdfPageSize
      };
    });

    if (pages.length === 0 && state.rectCanvas) {
      const jpgUrl = state.rectCanvas.toDataURL('image/jpeg', 0.92);
      const cleanJpg = Exif.stripMetadata(PdfWriter.dataUrlToUint8(jpgUrl));
      pages = [{
        jpegBytes: cleanJpg,
        widthPx: state.rectCanvas.width,
        heightPx: state.rectCanvas.height,
        pageSize: state.pdfPageSize
      }];
    }

    if (pages.length === 0) {
      showToast('Nenhuma página disponível para exportar.', true);
      return;
    }

    const pdfBytes = PdfWriter.buildMultiPagePdf(pages, { pageSize: state.pdfPageSize });
    downloadBlob(pdfBytes, 'application/pdf', 'plano-doc-studio-' + pages.length + 'p.pdf');
    showToast('PDF 1.4 exportado (' + pages.length + ' pág., ' + Math.round(pdfBytes.length / 1024) + ' KB, 0 bytes EXIF).');
  }

  function exportSingleImage(format) {
    if (!state.rectCanvas) return;
    if (format === 'png') {
      const url = state.rectCanvas.toDataURL('image/png');
      const clean = Exif.stripMetadata(PdfWriter.dataUrlToUint8(url));
      downloadBlob(clean, 'image/png', 'documento-plano.png');
    } else {
      const url = state.rectCanvas.toDataURL('image/jpeg', 0.92);
      const clean = Exif.stripMetadata(PdfWriter.dataUrlToUint8(url));
      downloadBlob(clean, 'image/jpeg', 'documento-plano.jpg');
    }
    showToast('Imagem exportada sem metadados EXIF.');
  }

  function loadFileBlob(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      const buf = reader.result;
      const bytes = new Uint8Array(buf);
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: file.type || 'image/jpeg' }));
      const img = new Image();
      img.onload = function () {
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(blobUrl);
        loadImageFromCanvas(c, bytes);
        showToast('Imagem carregada (' + c.width + '×' + c.height + ' px).');
      };
      img.onerror = function () {
        URL.revokeObjectURL(blobUrl);
        showToast('Não foi possível decodificar esta imagem.', true);
      };
      img.src = blobUrl;
    };
    reader.readAsArrayBuffer(file);
  }

  function bindCanvasInteractions() {
    const srcCanvas = $('source-canvas');
    function hitCorner(ev) {
      if (!state.quad) return -1;
      const rect = srcCanvas.getBoundingClientRect();
      const px = ev.clientX - rect.left;
      const py = ev.clientY - rect.top;
      const m = canvasMetrics(srcCanvas, state.sourceW, state.sourceH);
      let best = -1;
      let bestD = 22;
      for (let i = 0; i < 4; i++) {
        const sx = m.ox + state.quad[i].x * m.scale;
        const sy = m.oy + state.quad[i].y * m.scale;
        const d = Math.hypot(px - sx, py - sy);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      return best;
    }

    srcCanvas.addEventListener('pointerdown', function (ev) {
      const idx = hitCorner(ev);
      if (idx >= 0) {
        srcCanvas.setPointerCapture(ev.pointerId);
        state.draggingCorner = idx;
        drawSourceCanvas();
      }
    });

    srcCanvas.addEventListener('pointermove', function (ev) {
      const rect = srcCanvas.getBoundingClientRect();
      const px = ev.clientX - rect.left;
      const py = ev.clientY - rect.top;
      if (state.draggingCorner >= 0) {
        const m = canvasMetrics(srcCanvas, state.sourceW, state.sourceH);
        const ix = Math.max(0, Math.min(state.sourceW - 1, (px - m.ox) / m.scale));
        const iy = Math.max(0, Math.min(state.sourceH - 1, (py - m.oy) / m.scale));
        state.quad[state.draggingCorner] = { x: ix, y: iy };
        processPipeline(true);
        return;
      }
      const hov = hitCorner(ev);
      if (hov !== state.hoverCorner) {
        state.hoverCorner = hov;
        drawSourceCanvas();
      }
    });

    function releaseSrc() {
      if (state.draggingCorner >= 0) {
        state.draggingCorner = -1;
        state.quad = Geom.orderQuadCorners(state.quad);
        processPipeline(false);
      }
    }
    srcCanvas.addEventListener('pointerup', releaseSrc);
    srcCanvas.addEventListener('pointercancel', releaseSrc);
    srcCanvas.addEventListener('pointerleave', function () {
      if (state.draggingCorner < 0 && state.hoverCorner >= 0) {
        state.hoverCorner = -1;
        drawSourceCanvas();
      }
    });

    const resCanvas = $('result-canvas');
    function updateSplitFromPointer(ev) {
      const rect = resCanvas.getBoundingClientRect();
      const m = canvasMetrics(resCanvas, state.rectCanvas.width, state.rectCanvas.height);
      const px = ev.clientX - rect.left;
      state.splitPos = Math.max(0.03, Math.min(0.97, (px - m.ox) / Math.max(1, m.drawW)));
      drawResultCanvas();
    }
    resCanvas.addEventListener('pointerdown', function (ev) {
      if (state.mode === 'original' || !state.rectCanvas) return;
      resCanvas.setPointerCapture(ev.pointerId);
      state.draggingSplit = true;
      updateSplitFromPointer(ev);
    });
    resCanvas.addEventListener('pointermove', function (ev) {
      if (state.draggingSplit) updateSplitFromPointer(ev);
    });
    resCanvas.addEventListener('pointerup', function () { state.draggingSplit = false; });
    resCanvas.addEventListener('pointercancel', function () { state.draggingSplit = false; });
  }

  function bindUI() {
    $('sample-select').addEventListener('change', function () {
      loadSample($('sample-select').value);
    });

    $('btn-upload').addEventListener('click', function () {
      $('file-input').value = '';
      $('file-input').click();
    });
    $('file-input').addEventListener('change', function () {
      const f = $('file-input').files && $('file-input').files[0];
      loadFileBlob(f);
    });

    document.addEventListener('paste', function (ev) {
      const items = ev.clipboardData && ev.clipboardData.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image/') === 0) {
          loadFileBlob(items[i].getAsFile());
          break;
        }
      }
    });

    $('btn-camera').addEventListener('click', async function () {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('Câmera não disponível neste ambiente.', true);
        return;
      }
      try {
        state.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        $('camera-video').srcObject = state.stream;
        $('dialog-camera').showModal();
      } catch (_err) {
        showToast('Permissão de câmera recusada ou ausente.', true);
      }
    });

    function closeCamera() {
      if (state.stream) {
        state.stream.getTracks().forEach(function (t) { t.stop(); });
        state.stream = null;
      }
      if ($('dialog-camera').open) $('dialog-camera').close();
    }

    $('dialog-camera').addEventListener('close', closeCamera);
    $('btn-camera-cancel').addEventListener('click', closeCamera);
    $('btn-camera-snap').addEventListener('click', function () {
      const v = $('camera-video');
      if (v.videoWidth > 0 && v.videoHeight > 0) {
        const c = document.createElement('canvas');
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        c.getContext('2d').drawImage(v, 0, 0);
        closeCamera();
        loadImageFromCanvas(c, null);
        showToast('Foto capturada localmente.');
      }
    });

    $('btn-detect-auto').addEventListener('click', function () {
      if (!state.sourceData) return;
      const t0 = performance.now();
      const det = Vision.detectDocumentQuad(state.sourceData.data, state.sourceW, state.sourceH);
      state.latencies.detect = performance.now() - t0;
      state.quad = det.quad;
      processPipeline(false);
      showToast('Bordas recalculadas (' + det.method + ').');
    });

    $('btn-toggle-compare').addEventListener('click', function () {
      state.compareFullscreen = !state.compareFullscreen;
      $('canvas-grid').classList.toggle('is-result-focus', state.compareFullscreen);
      $('btn-toggle-compare').textContent = state.compareFullscreen ? 'Lado a lado' : 'Foco Antes/Depois';
      drawSourceCanvas();
      drawResultCanvas();
    });

    $('mode-select').addEventListener('change', function () {
      state.mode = $('mode-select').value;
      syncSliderVisibility();
      processPipeline(false);
    });

    $('aspect-select').addEventListener('change', function () {
      state.aspect = $('aspect-select').value;
      processPipeline(false);
    });

    $('pdf-size-select').addEventListener('change', function () {
      state.pdfPageSize = $('pdf-size-select').value;
    });

    function bindRange(id, valId, key, fmtFn) {
      $(id).addEventListener('input', function () {
        const num = Number($(id).value);
        state[key] = num;
        $(valId).textContent = fmtFn(num);
      });
      $(id).addEventListener('change', function () {
        processPipeline(false);
      });
    }
    bindRange('rng-sauvola-k', 'val-sauvola-k', 'sauvolaK', function (v) { return v.toFixed(2); });
    bindRange('rng-sauvola-w', 'val-sauvola-w', 'sauvolaWin', function (v) { return Math.round(v) + ' px'; });
    bindRange('rng-guided-r', 'val-guided-r', 'guidedRadius', function (v) { return Math.round(v) + ' px'; });
    bindRange('rng-guided-eps', 'val-guided-eps', 'guidedEps', function (v) { return v.toFixed(3); });
    bindRange('rng-sharp', 'val-sharp', 'sharpness', function (v) { return v.toFixed(2); });

    $('btn-add-page').addEventListener('click', addCurrentPageToQueue);
    $('btn-export-pdf').addEventListener('click', exportPdf);
    $('btn-export-png').addEventListener('click', function () { exportSingleImage('png'); });
    $('btn-export-jpg').addEventListener('click', function () { exportSingleImage('jpeg'); });
    $('btn-theme').addEventListener('click', function () {
      setTheme(state.theme === 'dark' ? 'light' : 'dark');
    });

    global.addEventListener('resize', function () {
      drawSourceCanvas();
      drawResultCanvas();
    });
  }

  function boot() {
    setTheme('light');
    bindCanvasInteractions();
    bindUI();
    renderQueue();
    loadSample('contrato');
  }

  document.addEventListener('DOMContentLoaded', boot);
})(window);
