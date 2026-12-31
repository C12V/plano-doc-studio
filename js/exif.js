(function (global) {
  'use strict';

  const PNG_SIG = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

  const TIFF_TAGS = {
    0x010F: 'Make',
    0x0110: 'Model',
    0x0112: 'Orientation',
    0x0131: 'Software',
    0x0132: 'DateTime',
    0x8769: 'ExifIFD',
    0x8825: 'GPSIFD',
    0x9003: 'DateTimeOriginal',
    0x9004: 'DateTimeDigitized',
    0x0001: 'GPSLatitudeRef',
    0x0002: 'GPSLatitude',
    0x0003: 'GPSLongitudeRef',
    0x0004: 'GPSLongitude'
  };

  function readU16(bytes, off, le) {
    return le ? (bytes[off] | (bytes[off + 1] << 8)) : ((bytes[off] << 8) | bytes[off + 1]);
  }

  function readU32(bytes, off, le) {
    if (le) {
      return (bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16) | (bytes[off + 3] << 24)) >>> 0;
    }
    return ((bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3]) >>> 0;
  }

  function writeU16(arr, off, val, le) {
    if (le) {
      arr[off] = val & 0xFF;
      arr[off + 1] = (val >> 8) & 0xFF;
    } else {
      arr[off] = (val >> 8) & 0xFF;
      arr[off + 1] = val & 0xFF;
    }
  }

  function writeU32(arr, off, val, le) {
    const u = val >>> 0;
    if (le) {
      arr[off] = u & 0xFF;
      arr[off + 1] = (u >> 8) & 0xFF;
      arr[off + 2] = (u >> 16) & 0xFF;
      arr[off + 3] = (u >> 24) & 0xFF;
    } else {
      arr[off] = (u >> 24) & 0xFF;
      arr[off + 1] = (u >> 16) & 0xFF;
      arr[off + 2] = (u >> 8) & 0xFF;
      arr[off + 3] = u & 0xFF;
    }
  }

  function readAscii(bytes, off, len) {
    let out = '';
    const end = Math.min(bytes.length, off + len);
    for (let i = off; i < end; i++) {
      const c = bytes[i];
      if (c === 0) break;
      out += c >= 32 && c <= 126 ? String.fromCharCode(c) : ' ';
    }
    return out.trim();
  }

  function formatGpsCoord(bytes, off, le) {
    if (off + 24 > bytes.length) return '';
    const dN = readU32(bytes, off, le);
    const dD = readU32(bytes, off + 4, le) || 1;
    const mN = readU32(bytes, off + 8, le);
    const mD = readU32(bytes, off + 12, le) || 1;
    const sN = readU32(bytes, off + 16, le);
    const sD = readU32(bytes, off + 20, le) || 1;
    const deg = dN / dD + (mN / mD) / 60 + (sN / sD) / 3600;
    return deg.toFixed(4) + '°';
  }

  function parseIfd(bytes, tiffStart, ifdOffset, le, isGps, tagsOut, visited, depth) {
    if (depth > 4 || visited.has(ifdOffset)) return;
    visited.add(ifdOffset);
    const base = tiffStart + ifdOffset;
    if (base < 0 || base + 2 > bytes.length) return;
    const count = Math.min(80, readU16(bytes, base, le));
    let exifSub = 0;
    let gpsSub = 0;

    for (let i = 0; i < count; i++) {
      const entry = base + 2 + i * 12;
      if (entry + 12 > bytes.length) break;
      const tag = readU16(bytes, entry, le);
      const type = readU16(bytes, entry + 2, le);
      const cnt = readU32(bytes, entry + 4, le);
      const valOff = entry + 8;
      const rawOff = readU32(bytes, valOff, le);

      if (!isGps && tag === 0x8769) {
        exifSub = rawOff;
        continue;
      }
      if (!isGps && tag === 0x8825) {
        gpsSub = rawOff;
        continue;
      }

      const name = TIFF_TAGS[tag];
      if (!name) continue;
      if (isGps && tag !== 0x0001 && tag !== 0x0002 && tag !== 0x0003 && tag !== 0x0004) continue;

      let value = '';
      if (type === 2) {
        const ptr = cnt <= 4 ? valOff : tiffStart + rawOff;
        if (ptr >= 0 && ptr < bytes.length) {
          value = readAscii(bytes, ptr, Math.min(cnt, 96));
        }
      } else if (type === 3 && cnt === 1) {
        value = String(readU16(bytes, valOff, le));
      } else if (type === 5 && isGps && cnt >= 3) {
        const coordOff = tiffStart + rawOff;
        if (coordOff >= 0 && coordOff + 24 <= bytes.length) {
          value = formatGpsCoord(bytes, coordOff, le);
        }
      }

      if (value) {
        tagsOut.push({ section: isGps ? 'GPS' : 'EXIF', tag: name, value });
      }
    }

    if (exifSub > 0 && tiffStart + exifSub < bytes.length) {
      parseIfd(bytes, tiffStart, exifSub, le, false, tagsOut, visited, depth + 1);
    }
    if (gpsSub > 0 && tiffStart + gpsSub < bytes.length) {
      parseIfd(bytes, tiffStart, gpsSub, le, true, tagsOut, visited, depth + 1);
    }
  }

  function parseTiffExif(tiffBytes, tagsOut) {
    if (!tiffBytes || tiffBytes.length < 8) return;
    const endian = readAscii(tiffBytes, 0, 2);
    if (endian !== 'II' && endian !== 'MM') return;
    const le = endian === 'II';
    if (readU16(tiffBytes, 2, le) !== 42) return;
    const firstIfd = readU32(tiffBytes, 4, le);
    if (firstIfd >= tiffBytes.length) return;
    parseIfd(tiffBytes, 0, firstIfd, le, false, tagsOut, new Set(), 0);
  }

  function parseExifPayload(payload, tagsOut) {
    if (payload.length < 14) return;
    if (readAscii(payload, 0, 6) !== 'Exif') return;
    parseTiffExif(payload.subarray(6), tagsOut);
  }

  function isPng(bytes) {
    if (!bytes || bytes.length < 8) return false;
    for (let i = 0; i < 8; i++) {
      if (bytes[i] !== PNG_SIG[i]) return false;
    }
    return true;
  }

  function isJpeg(bytes) {
    return bytes && bytes.length >= 4 && bytes[0] === 0xFF && bytes[1] === 0xD8;
  }

  function inspectMetadata(uint8Array) {
    const bytes = uint8Array instanceof Uint8Array ? uint8Array : new Uint8Array(uint8Array || 0);
    const tags = [];
    let metadataBytes = 0;
    let format = 'unknown';

    if (isJpeg(bytes)) {
      format = 'JPEG';
      let off = 2;
      while (off < bytes.length) {
        if (bytes[off] !== 0xFF) break;
        // Per ITU-T T.81 B.1.1.2, any number of 0xFF fill bytes may precede a marker.
        while (off < bytes.length && bytes[off] === 0xFF) off++;
        if (off >= bytes.length) break;
        const marker = bytes[off];
        off++;
        if (marker === 0x00 || marker === 0xDA || marker === 0xD9) break;
        if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
          continue;
        }
        if (off + 2 > bytes.length) break;
        const segLen = readU16(bytes, off, false);
        if (segLen < 2 || off + segLen > bytes.length) break;
        const payload = bytes.subarray(off + 2, off + segLen);

        if (marker === 0xE1) {
          metadataBytes += segLen + 2;
          if (readAscii(payload, 0, 6) === 'Exif') {
            parseExifPayload(payload, tags);
          } else {
            const head = readAscii(payload, 0, 32);
            tags.push({ section: 'XMP', tag: 'APP1', value: head || (segLen + ' bytes') });
          }
        } else if (marker === 0xE2) {
          metadataBytes += segLen + 2;
          tags.push({ section: 'ICC', tag: 'APP2', value: segLen + ' bytes' });
        } else if (marker === 0xFE) {
          metadataBytes += segLen + 2;
          tags.push({ section: 'COM', tag: 'Comment', value: readAscii(payload, 0, 80) || (segLen + ' bytes') });
        } else if (marker >= 0xE3 && marker <= 0xEF) {
          metadataBytes += segLen + 2;
          tags.push({ section: 'APP', tag: '0xFF' + marker.toString(16).toUpperCase(), value: segLen + ' bytes' });
        }
        off += segLen;
      }
    } else if (isPng(bytes)) {
      format = 'PNG';
      let off = 8;
      while (off + 12 <= bytes.length) {
        const len = readU32(bytes, off, false);
        const type = readAscii(bytes, off + 4, 4);
        if (off + 12 + len > bytes.length) break;
        if (type === 'eXIf') {
          metadataBytes += len + 12;
          const payload = bytes.subarray(off + 8, off + 8 + len);
          const beforeCount = tags.length;
          parseTiffExif(payload, tags);
          if (tags.length === beforeCount) {
            tags.push({ section: 'PNG', tag: 'eXIf', value: len + ' bytes' });
          }
        } else if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
          metadataBytes += len + 12;
          const payload = bytes.subarray(off + 8, off + 8 + len);
          tags.push({
            section: 'PNG',
            tag: type,
            value: type === 'tEXt' ? readAscii(payload, 0, Math.min(len, 80)) : len + ' bytes'
          });
        }
        if (type === 'IEND') break;
        off += 12 + len;
      }
    }

    return {
      format,
      totalBytes: bytes.length,
      metadataBytes,
      hasGps: tags.some(function (t) { return t.section === 'GPS'; }),
      tags
    };
  }

  function stripMetadata(uint8Array) {
    const bytes = uint8Array instanceof Uint8Array ? uint8Array : new Uint8Array(uint8Array || 0);
    if (isJpeg(bytes)) {
      const chunks = [bytes.subarray(0, 2)];
      let off = 2;
      while (off < bytes.length) {
        if (bytes[off] !== 0xFF) {
          chunks.push(bytes.subarray(off));
          break;
        }
        const markerStart = off;
        while (off < bytes.length && bytes[off] === 0xFF) off++;
        if (off >= bytes.length) {
          chunks.push(bytes.subarray(markerStart));
          break;
        }
        const marker = bytes[off];
        off++;
        if (marker === 0x00 || marker === 0xDA) {
          chunks.push(bytes.subarray(markerStart));
          break;
        }
        if (marker === 0xD9) {
          chunks.push(bytes.subarray(markerStart, off));
          break;
        }
        if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
          chunks.push(bytes.subarray(markerStart, off));
          continue;
        }
        if (off + 2 > bytes.length) {
          chunks.push(bytes.subarray(markerStart));
          break;
        }
        const segLen = readU16(bytes, off, false);
        if (segLen < 2 || off + segLen > bytes.length) {
          chunks.push(bytes.subarray(markerStart));
          break;
        }
        const strip = (marker >= 0xE1 && marker <= 0xEF) || marker === 0xFE;
        if (!strip) {
          chunks.push(new Uint8Array([0xFF, marker]));
          chunks.push(bytes.subarray(off, off + segLen));
        }
        off += segLen;
      }
      return concatUint8(chunks);
    }

    if (isPng(bytes)) {
      const chunks = [bytes.subarray(0, 8)];
      let off = 8;
      while (off + 12 <= bytes.length) {
        const len = readU32(bytes, off, false);
        const type = readAscii(bytes, off + 4, 4);
        if (off + 12 + len > bytes.length) break;
        const drop = type === 'eXIf' || type === 'tEXt' || type === 'iTXt' || type === 'zTXt';
        if (!drop) {
          chunks.push(bytes.subarray(off, off + 12 + len));
        }
        off += 12 + len;
        if (type === 'IEND') break;
      }
      return concatUint8(chunks);
    }

    return bytes.slice();
  }

  function concatUint8(arrays) {
    let total = 0;
    for (let i = 0; i < arrays.length; i++) total += arrays[i].length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (let i = 0; i < arrays.length; i++) {
      out.set(arrays[i], pos);
      pos += arrays[i].length;
    }
    return out;
  }

  function buildSyntheticJpegWithExif(jpegBytes, meta) {
    if (!isJpeg(jpegBytes)) return jpegBytes;
    const m = meta || {};
    const make = (m.make || 'PlanoDemo').slice(0, 19);
    const model = (m.model || 'ReproCam 1.0').slice(0, 19);
    const software = (m.software || 'PlanoSample').slice(0, 19);
    const dateStr = (m.dateTime || '2026:12:31 14:22:05').slice(0, 19);

    function asciiBytes(s) {
      const b = new Uint8Array(s.length + 1);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0x7F;
      return b;
    }

    const strMake = asciiBytes(make);
    const strModel = asciiBytes(model);
    const strSoft = asciiBytes(software);
    const strDate = asciiBytes(dateStr);

    // TIFF header (8) + IFD0 (2 + 5*12 + 4 = 66) + strings + GPS IFD (2 + 4*12 + 4 = 54) + 2*24 rationals
    const ifd0Off = 8;
    const strOff = ifd0Off + 2 + 5 * 12 + 4;
    const makeOff = strOff;
    const modelOff = makeOff + strMake.length;
    const softOff = modelOff + strModel.length;
    const dateOff = softOff + strSoft.length;
    const gpsIfdOff = dateOff + strDate.length;
    const latOff = gpsIfdOff + 2 + 4 * 12 + 4;
    const lonOff = latOff + 24;
    const tiffLen = lonOff + 24;

    const payload = new Uint8Array(6 + tiffLen);
    payload[0] = 0x45; payload[1] = 0x78; payload[2] = 0x69; payload[3] = 0x66;
    const t = 6;
    // Little-endian TIFF marker "II" + 42.
    payload[t] = 0x49; payload[t + 1] = 0x49;
    writeU16(payload, t + 2, 42, true);
    writeU32(payload, t + 4, ifd0Off, true);

    const e = t + ifd0Off;
    writeU16(payload, e, 5, true);
    function putEntry(idx, tag, type, count, valOrOff) {
      const p = e + 2 + idx * 12;
      writeU16(payload, p, tag, true);
      writeU16(payload, p + 2, type, true);
      writeU32(payload, p + 4, count, true);
      writeU32(payload, p + 8, valOrOff, true);
    }
    putEntry(0, 0x010F, 2, strMake.length, makeOff);
    putEntry(1, 0x0110, 2, strModel.length, modelOff);
    putEntry(2, 0x0131, 2, strSoft.length, softOff);
    putEntry(3, 0x0132, 2, strDate.length, dateOff);
    putEntry(4, 0x8825, 4, 1, gpsIfdOff);
    writeU32(payload, e + 2 + 5 * 12, 0, true);

    payload.set(strMake, t + makeOff);
    payload.set(strModel, t + modelOff);
    payload.set(strSoft, t + softOff);
    payload.set(strDate, t + dateOff);

    const g = t + gpsIfdOff;
    writeU16(payload, g, 4, true);
    function putGps(idx, tag, type, count, valOrOff) {
      const p = g + 2 + idx * 12;
      writeU16(payload, p, tag, true);
      writeU16(payload, p + 2, type, true);
      writeU32(payload, p + 4, count, true);
      writeU32(payload, p + 8, valOrOff, true);
    }
    putGps(0, 0x0001, 2, 2, 0x0053);
    putGps(1, 0x0002, 5, 3, latOff);
    putGps(2, 0x0003, 2, 2, 0x0057);
    putGps(3, 0x0004, 5, 3, lonOff);
    writeU32(payload, g + 2 + 4 * 12, 0, true);

    // Demo São Paulo coordinates (23°33'02" S, 46°38'00" W).
    writeU32(payload, t + latOff, 23, true); writeU32(payload, t + latOff + 4, 1, true);
    writeU32(payload, t + latOff + 8, 33, true); writeU32(payload, t + latOff + 12, 1, true);
    writeU32(payload, t + latOff + 16, 2, true); writeU32(payload, t + latOff + 20, 1, true);
    writeU32(payload, t + lonOff, 46, true); writeU32(payload, t + lonOff + 4, 1, true);
    writeU32(payload, t + lonOff + 8, 38, true); writeU32(payload, t + lonOff + 12, 1, true);
    writeU32(payload, t + lonOff + 16, 0, true); writeU32(payload, t + lonOff + 20, 1, true);

    const seg = new Uint8Array(4 + payload.length);
    seg[0] = 0xFF; seg[1] = 0xE1;
    writeU16(seg, 2, payload.length + 2, false);
    seg.set(payload, 4);

    return concatUint8([jpegBytes.subarray(0, 2), seg, jpegBytes.subarray(2)]);
  }

  global.PlanoDocStudio = global.PlanoDocStudio || {};
  global.PlanoDocStudio.Exif = {
    inspectMetadata,
    stripMetadata,
    buildSyntheticJpegWithExif
  };
})(window);
