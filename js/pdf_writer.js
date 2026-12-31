(function (global) {
  'use strict';

  function asciiBytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      out[i] = str.charCodeAt(i) & 0xFF;
    }
    return out;
  }

  function adler32(data) {
    let a = 1;
    let b = 0;
    const mod = 65521;
    for (let i = 0; i < data.length; i++) {
      a = (a + data[i]) % mod;
      b = (b + a) % mod;
    }
    return ((b << 16) | a) >>> 0;
  }

  function zlibStore(raw) {
    const maxBlock = 65535;
    const numBlocks = Math.max(1, Math.ceil(raw.length / maxBlock));
    const totalLen = 2 + numBlocks * 5 + raw.length + 4;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    out[pos++] = 0x78;
    out[pos++] = 0x01;

    let srcPos = 0;
    for (let b = 0; b < numBlocks; b++) {
      const remaining = raw.length - srcPos;
      const len = Math.min(maxBlock, remaining);
      const isLast = b === numBlocks - 1 ? 1 : 0;
      const nlen = (~len) & 0xFFFF;
      out[pos++] = isLast;
      out[pos++] = len & 0xFF;
      out[pos++] = (len >> 8) & 0xFF;
      out[pos++] = nlen & 0xFF;
      out[pos++] = (nlen >> 8) & 0xFF;
      if (len > 0) {
        out.set(raw.subarray(srcPos, srcPos + len), pos);
        pos += len;
        srcPos += len;
      }
    }

    const chk = adler32(raw);
    out[pos++] = (chk >>> 24) & 0xFF;
    out[pos++] = (chk >>> 16) & 0xFF;
    out[pos++] = (chk >>> 8) & 0xFF;
    out[pos++] = chk & 0xFF;
    return out;
  }

  function computePageBox(widthPx, heightPx, mode) {
    const ratio = widthPx / Math.max(1, heightPx);
    if (mode === 'a4') {
      return ratio > 1 ? [841.89, 595.28] : [595.28, 841.89];
    }
    if (mode === 'letter') {
      return ratio > 1 ? [792.0, 612.0] : [612.0, 792.0];
    }
    if (ratio >= 1) {
      return [841.89, Math.max(180, 841.89 / ratio)];
    }
    return [595.28, Math.max(180, 595.28 / ratio)];
  }

  function fitImageIntoBox(imgW, imgH, boxW, boxH, marginPt) {
    const availW = Math.max(20, boxW - marginPt * 2);
    const availH = Math.max(20, boxH - marginPt * 2);
    const scale = Math.min(availW / Math.max(1, imgW), availH / Math.max(1, imgH));
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const x = (boxW - drawW) * 0.5;
    const y = (boxH - drawH) * 0.5;
    return { x, y, w: drawW, h: drawH };
  }

  function concatChunks(chunks) {
    let total = 0;
    for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], pos);
      pos += chunks[i].length;
    }
    return out;
  }

  function buildMultiPagePdf(pages, options) {
    if (!Array.isArray(pages) || pages.length === 0) {
      throw new Error('Nenhuma página fornecida para exportação PDF.');
    }
    const opts = options || {};
    const pageSizeMode = opts.pageSize || 'auto';

    // Binary comment line marks PDF as containing non-ASCII bytes per PDF 1.4 spec.
    const header = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34, 0x0A, 0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]);
    const chunks = [header];
    let offset = header.length;

    const offsets = [0];
    function writeObj(objNum, bodyParts) {
      offsets[objNum] = offset;
      const open = asciiBytes(objNum + ' 0 obj\n');
      const close = asciiBytes('\nendobj\n');
      chunks.push(open);
      offset += open.length;
      for (let i = 0; i < bodyParts.length; i++) {
        chunks.push(bodyParts[i]);
        offset += bodyParts[i].length;
      }
      chunks.push(close);
      offset += close.length;
    }

    const pageObjNums = [];
    const prepared = [];
    let nextObj = 3;
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const imgNum = nextObj++;
      const contentNum = nextObj++;
      const pageNum = nextObj++;
      pageObjNums.push(pageNum);
      prepared.push({ p, imgNum, contentNum, pageNum });
    }

    writeObj(1, [asciiBytes('<< /Type /Catalog /Pages 2 0 R >>')]);
    const kids = pageObjNums.map(function (n) { return n + ' 0 R'; }).join(' ');
    writeObj(2, [asciiBytes('<< /Type /Pages /Kids [' + kids + '] /Count ' + pages.length + ' >>')]);

    for (let i = 0; i < prepared.length; i++) {
      const item = prepared[i];
      const p = item.p;
      if (!Number.isFinite(p.widthPx) || !Number.isFinite(p.heightPx) || p.widthPx <= 0 || p.heightPx <= 0) {
        throw new Error('Dimensões de página inválidas na página ' + (i + 1) + '.');
      }
      const w = Math.max(1, Math.round(p.widthPx));
      const h = Math.max(1, Math.round(p.heightPx));
      const pMode = p.pageSize || pageSizeMode;
      const pMargin = pMode === 'auto' ? 0 : (typeof opts.marginPt === 'number' ? opts.marginPt : 18);
      const box = computePageBox(w, h, pMode);
      const fit = fitImageIntoBox(w, h, box[0], box[1], pMargin);

      let imgData;
      let filter;
      if (p.jpegBytes && p.jpegBytes.length > 0) {
        imgData = p.jpegBytes instanceof Uint8Array ? p.jpegBytes : new Uint8Array(p.jpegBytes);
        filter = '/DCTDecode';
      } else if (p.rgbBytes && p.rgbBytes.length === w * h * 3) {
        imgData = zlibStore(p.rgbBytes instanceof Uint8Array ? p.rgbBytes : new Uint8Array(p.rgbBytes));
        filter = '/FlateDecode';
      } else {
        throw new Error('Dados de imagem ausentes ou inválidos na página ' + (i + 1) + '.');
      }

      const imgDict =
        '<< /Type /XObject /Subtype /Image /Width ' + w +
        ' /Height ' + h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter ' + filter +
        ' /Length ' + imgData.length + ' >>\nstream\n';
      writeObj(item.imgNum, [asciiBytes(imgDict), imgData, asciiBytes('\nendstream')]);

      const streamStr =
        'q ' + fit.w.toFixed(2) + ' 0 0 ' + fit.h.toFixed(2) + ' ' +
        fit.x.toFixed(2) + ' ' + fit.y.toFixed(2) + ' cm /Im0 Do Q';
      const contentBytes = asciiBytes(streamStr);
      writeObj(item.contentNum, [
        asciiBytes('<< /Length ' + contentBytes.length + ' >>\nstream\n'),
        contentBytes,
        asciiBytes('\nendstream')
      ]);

      const pageDict =
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
        box[0].toFixed(2) + ' ' + box[1].toFixed(2) +
        '] /Resources << /XObject << /Im0 ' + item.imgNum +
        ' 0 R >> >> /Contents ' + item.contentNum + ' 0 R >>';
      writeObj(item.pageNum, [asciiBytes(pageDict)]);
    }

    const totalObjs = nextObj;
    const xrefOffset = offset;
    const xrefLines = ['xref\n0 ' + totalObjs + '\n', '0000000000 65535 f \n'];
    for (let objNum = 1; objNum < totalObjs; objNum++) {
      xrefLines.push(String(offsets[objNum]).padStart(10, '0') + ' 00000 n \n');
    }
    const trailer =
      'trailer\n<< /Size ' + totalObjs + ' /Root 1 0 R >>\n' +
      'startxref\n' + xrefOffset + '\n%%EOF\n';

    chunks.push(asciiBytes(xrefLines.join('')));
    chunks.push(asciiBytes(trailer));
    return concatChunks(chunks);
  }

  function dataUrlToUint8(dataUrl) {
    const idx = dataUrl.indexOf(',');
    const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  global.PlanoDocStudio = global.PlanoDocStudio || {};
  global.PlanoDocStudio.PdfWriter = {
    adler32,
    zlibStore,
    computePageBox,
    buildMultiPagePdf,
    dataUrlToUint8
  };
})(window);
