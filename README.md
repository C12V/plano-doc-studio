# plano-doc-studio

[![CI](https://github.com/C12V/plano-doc-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/C12V/plano-doc-studio/actions/workflows/ci.yml)

Bancada de reprografia e digitalização de documentos executada localmente no navegador, com retificação projetiva, remoção de sombras por Guided Filter, binarização Sauvola/Wolf por imagem integral, inspeção/remoção binária de EXIF/GPS e geração nativa de PDF 1.4 multipágina. Sem bibliotecas externas, sem uploads e sem CDNs.

## Pipeline técnico

- **Homografia DLT normalizada (`js/geometry.js`)**: normalização isotrópica de Hartley sobre os 4 cantos, resolução linear 8×8 por eliminação gaussiana com pivoteamento parcial e reamostragem projetiva inversa bicúbica Catmull-Rom 4×4 (com modo bilinear rápido durante o arraste dos vértices).
- **Recuperação de proporção física Zhang & He (`js/geometry.js`)**: estima a razão de aspecto real `w/h` e a distância focal `f` a partir dos 4 vértices observados em perspectiva (ortogonalidade `r1^T r2 = 0`), com fallback automático para razão euclidiana média quando o plano é quase fronto-paralelo.
- **Detecção automática de bordas (`js/vision.js`)**: redução de escala, suavização gaussiana 5×5, gradiente Sobel com supressão de não máximos e histerese adaptativa, fechamento morfológico, rastreamento de contorno Moore-Neighbor, simplificação Ramer-Douglas-Peucker e seleção do quadrilátero convexo de maior pontuação geométrica.
- **Guided Filter O(N) (`js/vision.js`)**: tabelas de área somada em `Float64Array` estimam o campo suave de iluminação preservando bordas de texto e carimbos, normalizando sombras diagonais e reflexos sem perder cor.
- **Sauvola e Wolf-Jolion O(1) por pixel (`js/vision.js`)**: imagens integrais `∑I` e `∑I²` para binarização adaptativa rápida em contratos e cupons fiscais térmicos de baixo contraste.
- **Privacidade EXIF/GPS binária (`js/exif.js`)**: parser de segmentos JPEG (`APP1 Exif` com TIFF little/big-endian, IFD0, ExifIFD, GPSIFD, `APP1 XMP`, `APP2 ICC`, `COM`) e chunks PNG (`eXIf`, `tEXt`, `iTXt`, `zTXt`), além de remoção cirúrgica na saída.
- **Escritor PDF 1.4 binário (`js/pdf_writer.js`)**: gera `%PDF-1.4` multipágina com objetos `DCTDecode` (JPEG direto) ou `FlateDecode` (RFC 1950 zlib), `MediaBox` em `auto`, `A4` ou `Carta`, tabela `xref` com offsets exatos de 10 dígitos e `trailer`/`%%EOF`.
- **Amostras procedurais offline (`js/samples.js`)**: Contrato com sombra diagonal e metadados EXIF/GPS demonstrativos, Cupom Fiscal térmico e Lousa Técnica 16:9 com reflexo.

## Segurança e CSP

- `vercel.json` define os 8 cabeçalhos HTTP de segurança (`Content-Security-Policy` com `default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP e CORP).
- Sem `<script>` inline, sem `<style>` inline, sem atributos `style=""`, sem handlers `on*=`, sem `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` ou `new Function`.

## Execução local e verificação

```bash
python3 -m http.server 8080
```

Suíte de segurança, integridade e espelhos matemáticos:

```bash
python3 -B tests/verify.py
```

## Licença

Apache License 2.0 — Copyright (c) 2026 Carlos (C12V). Consulte [LICENSE](LICENSE) e [NOTICE](NOTICE).
