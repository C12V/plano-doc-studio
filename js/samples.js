(function (global) {
  'use strict';

  function createCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function renderFlatContract() {
    const w = 640;
    const h = 900;
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#F7F4EC';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#2A2825';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, w - 72, h - 72);

    ctx.fillStyle = '#181715';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText('CONTRATO DE LOCAÇÃO', 64, 96);

    ctx.fillStyle = '#524D45';
    ctx.font = '14px ui-monospace, monospace';
    ctx.fillText('INSTRUMENTO PARTICULAR · REF. 2026/0418-B', 64, 122);

    ctx.strokeStyle = '#8B7D6B';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(64, 138);
    ctx.lineTo(w - 64, 138);
    ctx.stroke();

    const paragraphs = [
      'CLÁUSULA 1ª — DO OBJETO',
      'O LOCADOR cede ao LOCATÁRIO o uso do imóvel residencial',
      'situado em endereço comercial demonstrativo, destinado',
      'exclusivamente para fins de moradia urbana regular.',
      '',
      'CLÁUSULA 2ª — DO PRAZO E VIGÊNCIA',
      'A presente locação vigorará pelo prazo determinado de 30',
      '(trinta) meses, contados a partir da entrega das chaves,',
      'respeitadas as disposições legais de renovação e aviso.',
      '',
      'CLÁUSULA 3ª — DO VALOR E REAJUSTE',
      'O aluguel mensal será pago até o quinto dia útil de cada',
      'mês subsequente, com atualização anual segundo índice',
      'oficial pactuado entre as partes neste instrumento.',
      '',
      'CLÁUSULA 4ª — DA CONSERVAÇÃO',
      'O LOCATÁRIO obriga-se a manter o imóvel em boas condições',
      'de higiene, pintura e funcionamento hidráulico/elétrico,',
      'conforme laudo fotográfico de vistoria anexo.',
      '',
      'CLÁUSULA 5ª — DAS DESPESAS ORDINÁRIAS',
      'Correrão por conta do LOCATÁRIO as tarifas individuais de',
      'energia elétrica, água, gás encanado e cota condominial',
      'ordinária referente ao período efetivo de ocupação.'
    ];

    let y = 182;
    for (let i = 0; i < paragraphs.length; i++) {
      const line = paragraphs[i];
      if (!line) {
        y += 14;
        continue;
      }
      if (line.indexOf('CLÁUSULA') === 0) {
        ctx.fillStyle = '#181715';
        ctx.font = 'bold 16px Georgia, serif';
        ctx.fillText(line, 64, y);
        y += 24;
      } else {
        ctx.fillStyle = '#2B2926';
        ctx.font = '15px Georgia, serif';
        ctx.fillText(line, 64, y);
        y += 22;
      }
    }

    // Blue administrative rubber stamp.
    ctx.save();
    ctx.translate(458, 728);
    ctx.rotate(-0.14);
    ctx.strokeStyle = '#1D4ED8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 47, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#1D4ED8';
    ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CONFERIDO', 0, -9);
    ctx.font = '10.5px ui-monospace, monospace';
    ctx.fillText('VIA ORIGINAL', 0, 7);
    ctx.fillText('31/12/2026', 0, 23);
    ctx.restore();

    // Red protocol seal.
    ctx.strokeStyle = '#B91C1C';
    ctx.lineWidth = 2;
    ctx.strokeRect(64, 704, 178, 50);
    ctx.fillStyle = '#B91C1C';
    ctx.font = 'bold 13px ui-monospace, monospace';
    ctx.fillText('PROT. 009482-SP', 78, 726);
    ctx.font = '11px ui-monospace, monospace';
    ctx.fillText('REGISTRO EXEMPLO', 78, 744);

    ctx.strokeStyle = '#1F1E1C';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(64, 822);
    ctx.lineTo(270, 822);
    ctx.moveTo(350, 822);
    ctx.lineTo(w - 64, 822);
    ctx.stroke();

    ctx.fillStyle = '#4A4640';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('LOCADOR (EXEMPLO)', 98, 840);
    ctx.fillText('LOCATÁRIO (EXEMPLO)', 386, 840);

    return c;
  }

  function renderFlatReceipt() {
    const w = 340;
    const h = 840;
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#F2EFE6';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#383430';
    ctx.textAlign = 'center';
    ctx.font = 'bold 19px ui-monospace, monospace';
    ctx.fillText('MERCADO CENTRAL', w * 0.5, 48);
    ctx.font = '12px ui-monospace, monospace';
    ctx.fillText('CUPOM FISCAL DEMONSTRATIVO', w * 0.5, 70);
    ctx.fillText('DATA: 31/12/2026  18:42:11', w * 0.5, 92);

    ctx.textAlign = 'left';
    ctx.fillText('--------------------------------', 22, 118);

    const items = [
      ['001 CAFE TORRADO 500G', '19,90'],
      ['002 ARROZ TIPO 1 5KG', '27,50'],
      ['003 FEIJAO CARIOCA 1KG', '8,40'],
      ['004 AZEITE OLIVA 500ML', '34,90'],
      ['005 LEITE INTEGRAL 1L', '5,60'],
      ['006 PAO FRANCES 0,42KG', '6,30'],
      ['007 TOMATE ITALIANO', '9,80'],
      ['008 CEBOLA NACIONAL', '4,90'],
      ['009 BANANA PRATA', '7,20'],
      ['010 QUEIJO PRATO 300G', '16,50'],
      ['011 MANTEIGA 200G', '11,40'],
      ['012 SABONETE NEUTRO', '4,20'],
      ['013 DETERGENTE 500ML', '3,10'],
      ['014 PAPEL TOALHA 2RL', '6,90']
    ];

    let y = 148;
    ctx.font = '12.5px ui-monospace, monospace';
    for (let i = 0; i < items.length; i++) {
      // Simulate faded thermal print on alternating rows.
      ctx.fillStyle = i % 3 === 1 ? '#6A655D' : '#3E3A35';
      ctx.fillText(items[i][0], 22, y);
      ctx.textAlign = 'right';
      ctx.fillText(items[i][1], w - 22, y);
      ctx.textAlign = 'left';
      y += 28;
    }

    ctx.fillStyle = '#3A3631';
    ctx.fillText('--------------------------------', 22, y + 10);
    ctx.font = 'bold 16px ui-monospace, monospace';
    ctx.fillText('TOTAL R$', 22, y + 40);
    ctx.textAlign = 'right';
    ctx.fillText('166,60', w - 22, y + 40);
    ctx.textAlign = 'left';

    ctx.font = '12px ui-monospace, monospace';
    ctx.fillText('PAGAMENTO: DEBITO', 22, y + 70);
    ctx.fillText('NSU: 00482910  AUT: DEMO', 22, y + 92);

    // Barcode strip.
    let bx = 38;
    const by = y + 128;
    for (let i = 0; i < 42; i++) {
      const bw = (i * 7 + 3) % 4 === 0 ? 4 : 2;
      if (i % 2 === 0 || i % 5 === 0) {
        ctx.fillStyle = '#2B2825';
        ctx.fillRect(bx, by, bw, 76);
      }
      bx += bw + 2;
      if (bx > w - 38) break;
    }
    ctx.textAlign = 'center';
    ctx.font = '11px ui-monospace, monospace';
    ctx.fillText('3526 1200 0048 2910 0001 5900', w * 0.5, by + 96);

    return c;
  }

  function renderFlatWhiteboard() {
    const w = 960;
    const h = 540;
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#F2F4F2';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#D5DBD6';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 48) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 48) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    ctx.fillStyle = '#161A1D';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('PIPELINE DE RETIFICAÇÃO PROJETIVA', 54, 68);

    ctx.strokeStyle = '#1D4ED8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(54, 82);
    ctx.lineTo(640, 82);
    ctx.stroke();

    const boxes = [
      { x: 56, y: 150, w: 185, h: 98, col: '#1D4ED8', title: '1. Sobel + RDP', sub: 'quad (m1..m4)' },
      { x: 288, y: 150, w: 195, h: 98, col: '#0F766E', title: '2. Hartley DLT', sub: 'H = Td^-1 Hn Ts' },
      { x: 530, y: 150, w: 185, h: 98, col: '#B91C1C', title: '3. Zhang & He', sub: 'r1^T r2 = 0 -> w/h' },
      { x: 756, y: 150, w: 154, h: 98, col: '#1E293B', title: '4. Guided', sub: 'O(N) + Sauvola' }
    ];

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      ctx.strokeStyle = b.col;
      ctx.lineWidth = 4;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = b.col;
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(b.title, b.x + 14, b.y + 42);
      ctx.fillStyle = '#2B3036';
      ctx.font = '16px ui-monospace, monospace';
      ctx.fillText(b.sub, b.x + 14, b.y + 74);

      if (i < boxes.length - 1) {
        const ax = b.x + b.w + 4;
        const nx = boxes[i + 1].x - 6;
        const ay = b.y + b.h * 0.5;
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(nx, ay);
        ctx.lineTo(nx - 10, ay - 7);
        ctx.moveTo(nx, ay);
        ctx.lineTo(nx - 10, ay + 7);
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#B91C1C';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText('T(x,y) = m(x,y) · [ 1 + k · ( s(x,y)/R - 1 ) ]', 64, 344);

    ctx.fillStyle = '#1D4ED8';
    ctx.font = 'bold 22px ui-monospace, monospace';
    ctx.fillText('f² = - (n2x·n3x + n2y·n3y) / (n2z·n3z)', 64, 396);

    ctx.fillStyle = '#15803D';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText('Saída: PDF 1.4 binário (xref exato, zero EXIF)', 64, 456);

    ctx.strokeStyle = '#15803D';
    ctx.lineWidth = 3;
    ctx.strokeRect(54, 424, 510, 48);

    // Small schematic icon on right.
    ctx.strokeStyle = '#B91C1C';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(680, 320);
    ctx.lineTo(860, 300);
    ctx.lineTo(890, 468);
    ctx.lineTo(652, 444);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#1D4ED8';
    ctx.font = 'bold 14px ui-monospace, monospace';
    ctx.fillText('w/h = 1.78', 725, 394);

    return c;
  }

  function composeWarpedScene(flatCanvas, dstQuad, sceneW, sceneH, bgStyle, shadowFn) {
    const geom = global.PlanoDocStudio.Geometry;
    const out = createCanvas(sceneW, sceneH);
    const ctx = out.getContext('2d');

    bgStyle(ctx, sceneW, sceneH);

    const flatCtx = flatCanvas.getContext('2d');
    const sw = flatCanvas.width;
    const sh = flatCanvas.height;
    const srcImg = flatCtx.getImageData(0, 0, sw, sh);
    const bgImg = ctx.getImageData(0, 0, sceneW, sceneH);

    const flatQuad = [
      { x: 0, y: 0 },
      { x: sw - 1, y: 0 },
      { x: sw - 1, y: sh - 1 },
      { x: 0, y: sh - 1 }
    ];
    const HdstToSrc = geom.computeHomography(dstQuad, flatQuad);
    const h0 = HdstToSrc[0], h1 = HdstToSrc[1], h2 = HdstToSrc[2];
    const h3 = HdstToSrc[3], h4 = HdstToSrc[4], h5 = HdstToSrc[5];
    const h6 = HdstToSrc[6], h7 = HdstToSrc[7], h8 = HdstToSrc[8];

    const sData = srcImg.data;
    const bData = bgImg.data;
    for (let y = 0; y < sceneH; y++) {
      for (let x = 0; x < sceneW; x++) {
        const z = h6 * x + h7 * y + h8;
        if (Math.abs(z) < 1e-8) continue;
        const sx = (h0 * x + h1 * y + h2) / z;
        const sy = (h3 * x + h4 * y + h5) / z;
        if (sx >= 0 && sx < sw - 1 && sy >= 0 && sy < sh - 1) {
          const x0 = Math.floor(sx);
          const y0 = Math.floor(sy);
          const fx = sx - x0;
          const fy = sy - y0;
          const i00 = (y0 * sw + x0) * 4;
          const i10 = i00 + 4;
          const i01 = i00 + sw * 4;
          const i11 = i01 + 4;
          const w00 = (1 - fx) * (1 - fy);
          const w10 = fx * (1 - fy);
          const w01 = (1 - fx) * fy;
          const w11 = fx * fy;
          const o = (y * sceneW + x) * 4;
          let r = sData[i00] * w00 + sData[i10] * w10 + sData[i01] * w01 + sData[i11] * w11;
          let g = sData[i00 + 1] * w00 + sData[i10 + 1] * w10 + sData[i01 + 1] * w01 + sData[i11 + 1] * w11;
          let b = sData[i00 + 2] * w00 + sData[i10 + 2] * w10 + sData[i01 + 2] * w01 + sData[i11 + 2] * w11;
          if (shadowFn) {
            const mult = shadowFn(x, y, sceneW, sceneH);
            r *= mult[0];
            g *= mult[1];
            b *= mult[2];
          }
          bData[o] = r;
          bData[o + 1] = g;
          bData[o + 2] = b;
          bData[o + 3] = 255;
        }
      }
    }

    ctx.putImageData(bgImg, 0, 0);
    return out;
  }

  function woodDesk(ctx, w, h) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#5B4330');
    grad.addColorStop(0.5, '#4A3525');
    grad.addColorStop(1, '#362519');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(20, 12, 6, 0.22)';
    ctx.lineWidth = 2;
    for (let y = 12; y < h; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.35, y + 7, w * 0.65, y - 6, w, y + 3);
      ctx.stroke();
    }
  }

  function slateCounter(ctx, w, h) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2C3034');
    grad.addColorStop(1, '#1A1C1F');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  function wallBg(ctx, w, h) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#3C3934');
    grad.addColorStop(1, '#262421');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  function buildSample(id) {
    const sceneW = 920;
    const sceneH = 680;
    const Exif = global.PlanoDocStudio.Exif;
    const PdfWriter = global.PlanoDocStudio.PdfWriter;

    if (id === 'cupom') {
      const flat = renderFlatReceipt();
      const quad = [
        { x: 325, y: 58 },
        { x: 552, y: 74 },
        { x: 598, y: 616 },
        { x: 288, y: 604 }
      ];
      const canvas = composeWarpedScene(flat, quad, sceneW, sceneH, slateCounter, function (x, y) {
        const lamp = 0.56 + 0.52 * Math.exp(-(((x - 360) * (x - 360) + (y - 160) * (y - 160)) / (2 * 290 * 290)));
        return [lamp * 1.04, lamp * 0.96, lamp * 0.80];
      });
      return {
        id: 'cupom',
        label: 'Cupom Fiscal Térmico',
        recommendedMode: 'sauvola',
        recommendedAspect: 'auto',
        canvas,
        groundTruthQuad: quad,
        trueRatio: 340 / 840,
        rawFileBytes: null
      };
    }

    if (id === 'lousa') {
      const flat = renderFlatWhiteboard();
      const quad = [
        { x: 112, y: 122 },
        { x: 822, y: 84 },
        { x: 856, y: 492 },
        { x: 96, y: 534 }
      ];
      const canvas = composeWarpedScene(flat, quad, sceneW, sceneH, wallBg, function (x, y) {
        const glare = 0.90 + 0.18 * Math.exp(-(((x - 620) * (x - 620) + (y - 210) * (y - 210)) / (2 * 150 * 150)));
        const falloff = 1 - 0.18 * (y / sceneH);
        const m = glare * falloff;
        return [m, m, m * 1.02];
      });
      return {
        id: 'lousa',
        label: 'Lousa Técnica (16:9)',
        recommendedMode: 'whiteboard',
        recommendedAspect: 'auto',
        canvas,
        groundTruthQuad: quad,
        trueRatio: 960 / 540,
        rawFileBytes: null
      };
    }

    const flat = renderFlatContract();
    const quad = [
      { x: 248, y: 66 },
      { x: 642, y: 98 },
      { x: 716, y: 612 },
      { x: 186, y: 586 }
    ];
    const canvas = composeWarpedScene(flat, quad, sceneW, sceneH, woodDesk, function (x, y) {
      // Strong diagonal shadow across the lower-right corner.
      const diag = (x * 0.72 + y * 0.85) - 675;
      const shadow = diag > 0 ? Math.max(0.42, 1 - Math.min(1, diag / 48) * 0.54) : 1.0;
      const warm = 0.98;
      return [shadow * warm, shadow * 0.96, shadow * 0.91];
    });

    const rawJpeg = PdfWriter.dataUrlToUint8(canvas.toDataURL('image/jpeg', 0.88));
    const withExif = Exif.buildSyntheticJpegWithExif(rawJpeg, {
      make: 'PlanoDemo',
      model: 'SampleCam S1',
      software: 'DemoCapture 1.0',
      dateTime: '2026:12:31 14:22:05'
    });

    return {
      id: 'contrato',
      label: 'Contrato c/ Sombra',
      recommendedMode: 'guided',
      recommendedAspect: 'auto',
      canvas,
      groundTruthQuad: quad,
      trueRatio: 640 / 900,
      rawFileBytes: withExif
    };
  }

  global.PlanoDocStudio = global.PlanoDocStudio || {};
  global.PlanoDocStudio.Samples = {
    buildSample
  };
})(window);
