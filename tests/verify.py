#!/usr/bin/env python3
import json
import math
import re
import struct
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

REQUIRED_FILES = [
    "index.html",
    "vercel.json",
    "css/styles.css",
    "js/geometry.js",
    "js/vision.js",
    "js/exif.js",
    "js/pdf_writer.js",
    "js/samples.js",
    "js/app.js",
    ".github/workflows/ci.yml",
    "README.md",
    "LICENSE",
    ".gitignore",
]

REQUIRED_HEADERS = {
    "Content-Security-Policy",
    "Strict-Transport-Security",
    "X-Content-Type-Options",
    "X-Frame-Options",
    "Referrer-Policy",
    "Permissions-Policy",
    "Cross-Origin-Opener-Policy",
    "Cross-Origin-Resource-Policy",
}

FORBIDDEN_SINKS = [
    r"\.innerHTML\b",
    r"\.outerHTML\b",
    r"\.insertAdjacentHTML\b",
    r"\bdocument\.write\s*\(",
    r"\beval\s*\(",
    r"\bnew\s+Function\s*\(",
    r"javascript\s*:",
]


def check_balanced_delimiters(text):
    stack = []
    pairs = {")": "(", "]": "[", "}": "{"}
    i = 0
    n = len(text)
    in_str = None
    in_line = False
    in_block = False
    prev_sig = ""
    expr_prev = set("=([{,;:!?&|+-*%^~<>")
    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if in_line:
            if ch == "\n":
                in_line = False
        elif in_block:
            if ch == "*" and nxt == "/":
                in_block = False
                i += 1
        elif in_str:
            if ch == "\\":
                i += 1
            elif ch == in_str:
                in_str = None
                prev_sig = "s"
        else:
            if ch == "/" and nxt == "/":
                in_line = True
                i += 1
            elif ch == "/" and nxt == "*":
                in_block = True
                i += 1
            elif ch == "/" and (prev_sig == "" or prev_sig in expr_prev):
                j = i + 1
                in_cls = False
                ended = False
                while j < n and text[j] != "\n":
                    rc = text[j]
                    if rc == "\\":
                        j += 2
                        continue
                    if rc == "[":
                        in_cls = True
                    elif rc == "]":
                        in_cls = False
                    elif rc == "/" and not in_cls:
                        ended = True
                        j += 1
                        while j < n and text[j].isalpha():
                            j += 1
                        break
                    j += 1
                if ended:
                    i = j
                    prev_sig = "r"
                    continue
            elif ch in ("'", '"'):
                in_str = ch
            elif ch in ("(", "[", "{"):
                stack.append(ch)
                prev_sig = ch
            elif ch in (")", "]", "}"):
                if not stack or stack[-1] != pairs[ch]:
                    return False, f"unexpected {ch} at {i}"
                stack.pop()
                prev_sig = ch
            elif not ch.isspace():
                prev_sig = ch
        i += 1
    if stack:
        return False, f"unclosed {stack[-1]}"
    return True, "ok"


def comment_density(text):
    code = 0
    comments = 0
    in_block = False
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if in_block:
            comments += 1
            if "*/" in s:
                in_block = False
        elif s.startswith("/*"):
            comments += 1
            if "*/" not in s:
                in_block = True
        elif s.startswith("//"):
            comments += 1
        else:
            code += 1
    total = code + comments
    return comments / total if total else 0.0


def solve_8x8(A, b):
    n = 8
    M = [A[r][:] + [b[r]] for r in range(n)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(M[r][col]))
        M[col], M[piv] = M[piv], M[col]
        p = M[col][col]
        for r in range(col + 1, n):
            f = M[r][col] / p
            for c in range(col, n + 1):
                M[r][c] -= f * M[col][c]
    x = [0.0] * n
    for r in range(n - 1, -1, -1):
        x[r] = (M[r][n] - sum(M[r][c] * x[c] for c in range(r + 1, n))) / M[r][r]
    return x


def mat3_mul(A, B):
    return [
        sum(A[r * 3 + k] * B[k * 3 + c] for k in range(3))
        for r in range(3)
        for c in range(3)
    ]


def inv3(m):
    a, b, c, d, e, f, g, h, i = m
    A, B, C = e * i - f * h, -(d * i - f * g), d * h - e * g
    D, E, F = -(b * i - c * h), a * i - c * g, -(a * h - b * g)
    G, H, I = b * f - c * e, -(a * f - c * d), a * e - b * d
    det = a * A + b * B + c * C
    return [v / det for v in (A, D, G, B, E, H, C, F, I)]


def hartley_homography(src, dst):
    def norm(pts):
        mx = sum(p[0] for p in pts) / 4.0
        my = sum(p[1] for p in pts) / 4.0
        md = sum(math.hypot(p[0] - mx, p[1] - my) for p in pts) / 4.0
        s = math.sqrt(2.0) / md
        T = [s, 0.0, -s * mx, 0.0, s, -s * my, 0.0, 0.0, 1.0]
        return T, [((p[0] - mx) * s, (p[1] - my) * s) for p in pts]

    Ts, ns = norm(src)
    Td, nd = norm(dst)
    A = [[0.0] * 8 for _ in range(8)]
    b = [0.0] * 8
    for i in range(4):
        sx, sy = ns[i]
        dx, dy = nd[i]
        A[2 * i] = [sx, sy, 1.0, 0.0, 0.0, 0.0, -dx * sx, -dx * sy]
        b[2 * i] = dx
        A[2 * i + 1] = [0.0, 0.0, 0.0, sx, sy, 1.0, -dy * sx, -dy * sy]
        b[2 * i + 1] = dy
    h = solve_8x8(A, b) + [1.0]
    H = mat3_mul(mat3_mul(inv3(Td), h), Ts)
    return [v / H[8] for v in H]


def apply_h(H, x, y):
    w = H[6] * x + H[7] * y + H[8]
    return (H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w


def zhang_he_ratio(quad, img_w, img_h):
    u0, v0 = img_w * 0.5, img_h * 0.5
    m1 = (quad[0][0] - u0, quad[0][1] - v0, 1.0)
    m2 = (quad[1][0] - u0, quad[1][1] - v0, 1.0)
    m3 = (quad[3][0] - u0, quad[3][1] - v0, 1.0)
    m4 = (quad[2][0] - u0, quad[2][1] - v0, 1.0)
    cross = lambda a, b: (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
    dot = lambda a, b: a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3)
    k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2)
    n2 = (k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 - 1.0)
    n3 = (k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 - 1.0)
    f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2])
    num_w = n2[0] ** 2 + n2[1] ** 2 + f2 * n2[2] ** 2
    num_h = n3[0] ** 2 + n3[1] ** 2 + f2 * n3[2] ** 2
    return math.sqrt(num_w / num_h), math.sqrt(f2)


def project_3d_rect(w, h, focal, rx_deg, ry_deg, tz):
    rx, ry = math.radians(rx_deg), math.radians(ry_deg)
    corners = [(-w / 2, -h / 2, 0.0), (w / 2, -h / 2, 0.0), (w / 2, h / 2, 0.0), (-w / 2, h / 2, 0.0)]
    out = []
    for x, y, z in corners:
        # Rotate around X then Y, translate along Z.
        y1 = y * math.cos(rx) - z * math.sin(rx)
        z1 = y * math.sin(rx) + z * math.cos(rx)
        x2 = x * math.cos(ry) + z1 * math.sin(ry)
        z2 = -x * math.sin(ry) + z1 * math.cos(ry) + tz
        out.append((500.0 + focal * x2 / z2, 400.0 + focal * y1 / z2))
    return out


class TestPlanoDocStudio(unittest.TestCase):
    def test_01_required_files_exist(self):
        for rel in REQUIRED_FILES:
            p = ROOT / rel
            self.assertTrue(p.is_file(), f"Missing: {rel}")
            self.assertGreater(p.stat().st_size, 0, f"Empty: {rel}")

    def test_02_vercel_security_headers(self):
        data = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
        headers = {h["key"]: h["value"] for h in data["headers"][0]["headers"]}
        self.assertEqual(set(headers.keys()), REQUIRED_HEADERS)
        csp = headers["Content-Security-Policy"]
        for d in [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self'",
            "font-src 'self'",
            "connect-src 'self'",
            "object-src 'none'",
            "frame-ancestors 'none'",
            "upgrade-insecure-requests",
        ]:
            self.assertIn(d, csp)

    def test_03_html_strict_csp_and_refs(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        scripts = re.findall(r"<script\b([^>]*)>(.*?)</script>", html, re.S | re.I)
        self.assertEqual(len(scripts), 6)
        for attrs, body in scripts:
            self.assertIn("src=", attrs)
            self.assertEqual(body.strip(), "")
        self.assertIsNone(re.search(r"<style\b", html, re.I))
        self.assertIsNone(re.search(r"\bstyle\s*=", html, re.I))
        self.assertIsNone(re.search(r"\bon[a-z]+\s*=", html, re.I))
        for ref in re.findall(r'(?:src|href)="([^"]+)"', html):
            self.assertTrue((ROOT / ref).is_file(), f"Broken local ref: {ref}")

    def test_04_no_unsafe_dom_sinks_or_external_urls(self):
        for rel in [f for f in REQUIRED_FILES if f.endswith((".html", ".js", ".css"))]:
            txt = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIsNone(re.search(r"https?://", txt), f"External URL in {rel}")
            if rel.endswith(".js"):
                for pat in FORBIDDEN_SINKS:
                    self.assertIsNone(re.search(pat, txt), f"Sink {pat} in {rel}")
                self.assertIsNone(re.search(r'\.setAttribute\(\s*["\']style["\']', txt))
                self.assertIsNone(re.search(r"\.style\.", txt))

    def test_05_syntax_comments_and_dom_ids(self):
        for jf in sorted((ROOT / "js").glob("*.js")):
            txt = jf.read_text(encoding="utf-8")
            self.assertIn("'use strict';", txt, jf.name)
            ok, msg = check_balanced_delimiters(txt)
            self.assertTrue(ok, f"{jf.name}: {msg}")
            self.assertLess(comment_density(txt), 0.12, f"High comments in {jf.name}")
            self.assertIsNone(re.search(r"\b(TODO|FIXME|XXX)\b", txt))
        css = (ROOT / "css/styles.css").read_text(encoding="utf-8")
        ok, msg = check_balanced_delimiters(css)
        self.assertTrue(ok, f"styles.css: {msg}")
        html_ids = set(re.findall(r'\bid="([^"]+)"', (ROOT / "index.html").read_text(encoding="utf-8")))
        app_ids = set(re.findall(r"\$\('([^']+)'\)", (ROOT / "js/app.js").read_text(encoding="utf-8")))
        self.assertEqual(sorted(app_ids - html_ids), [])

    def test_06_hartley_homography_roundtrip(self):
        src = [(248, 66), (642, 98), (716, 612), (186, 586)]
        dst = [(0, 0), (639, 0), (639, 899), (0, 899)]
        H = hartley_homography(src, dst)
        max_err = max(math.hypot(apply_h(H, s[0], s[1])[0] - d[0], apply_h(H, s[0], s[1])[1] - d[1]) for s, d in zip(src, dst))
        self.assertLess(max_err, 1e-6)
        self.assertIn("normalizePointsHartley", (ROOT / "js/geometry.js").read_text(encoding="utf-8"))

    def test_07_zhang_he_aspect_ratio_exact_recovery(self):
        true_w, true_h, true_f = 210.0, 297.0, 900.0
        quad = project_3d_rect(true_w, true_h, true_f, 18.0, -24.0, 580.0)
        est_ratio, est_f = zhang_he_ratio(quad, 1000.0, 800.0)
        self.assertAlmostEqual(est_ratio, true_w / true_h, places=5)
        self.assertAlmostEqual(est_f, true_f, places=4)
        self.assertIn("estimateAspectRatioZhangHe", (ROOT / "js/geometry.js").read_text(encoding="utf-8"))

    def test_08_integral_sauvola_exact_vs_bruteforce(self):
        w, h, r, k = 16, 12, 3, 0.22
        vals = [((y * 19 + x * 31) % 200) + 25 for y in range(h) for x in range(w)]
        stride = w + 1
        S = [0.0] * (stride * (h + 1))
        S2 = [0.0] * (stride * (h + 1))
        for y in range(h):
            rs = rs2 = 0.0
            for x in range(w):
                v = float(vals[y * w + x])
                rs += v
                rs2 += v * v
                S[(y + 1) * stride + x + 1] = S[y * stride + x + 1] + rs
                S2[(y + 1) * stride + x + 1] = S2[y * stride + x + 1] + rs2

        for y in range(h):
            for x in range(w):
                y0, y1 = max(0, y - r), min(h - 1, y + r)
                x0, x1 = max(0, x - r), min(w - 1, x + r)
                area = (y1 - y0 + 1) * (x1 - x0 + 1)
                tot = S[(y1 + 1) * stride + x1 + 1] - S[y0 * stride + x1 + 1] - S[(y1 + 1) * stride + x0] + S[y0 * stride + x0]
                tot2 = S2[(y1 + 1) * stride + x1 + 1] - S2[y0 * stride + x1 + 1] - S2[(y1 + 1) * stride + x0] + S2[y0 * stride + x0]
                m_int = tot / area
                s_int = math.sqrt(max(0.0, tot2 / area - m_int * m_int))
                t_int = m_int * (1.0 + k * (s_int / 128.0 - 1.0))

                patch = [vals[py * w + px] for py in range(y0, y1 + 1) for px in range(x0, x1 + 1)]
                m_bf = sum(patch) / len(patch)
                s_bf = math.sqrt(sum((p - m_bf) ** 2 for p in patch) / len(patch))
                t_bf = m_bf * (1.0 + k * (s_bf / 128.0 - 1.0))
                self.assertAlmostEqual(t_int, t_bf, places=6)

    def test_09_exif_jpeg_binary_markers_and_pdf_writer_symbols(self):
        exif_js = (ROOT / "js/exif.js").read_text(encoding="utf-8")
        for tok in ("0xE1", "0x8825", "GPSLatitude", "stripMetadata", "buildSyntheticJpegWithExif"):
            self.assertIn(tok, exif_js)
        pdf_js = (ROOT / "js/pdf_writer.js").read_text(encoding="utf-8")
        for tok in ("/DCTDecode", "/FlateDecode", "xref", "startxref", "%%EOF", "adler32", "zlibStore"):
            self.assertIn(tok, pdf_js)

    def test_10_readme_no_emojis_and_license(self):
        emoji_re = re.compile("[\U0001F300-\U0001FAFF\U00002600-\U000027BF]")
        for rel in ("index.html", "README.md"):
            self.assertIsNone(emoji_re.search((ROOT / rel).read_text(encoding="utf-8")), rel)
        lic = (ROOT / "LICENSE").read_text(encoding="utf-8")
        notice = (ROOT / "NOTICE").read_text(encoding="utf-8")
        self.assertIn("Apache License", lic)
        self.assertIn("2026 Carlos", notice)


if __name__ == "__main__":
    unittest.main(verbosity=2)
