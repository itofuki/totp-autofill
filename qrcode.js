/**
 * Minimal QR Code encoder — Byte mode only, ECC Level M, Version 1-10
 * Renders to a <canvas> element.
 *
 * Usage:
 *   const ok = drawQRCode(canvas, "otpauth://totp/...", { scale: 5, margin: 2 });
 *   Returns true on success, false if text is too long (> 154 bytes).
 */
"use strict";

(function (global) {

// ---------------------------------------------------------------------------
// GF(256) — generator polynomial for Reed-Solomon
// ---------------------------------------------------------------------------

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(function () {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a] + GF_LOG[b]) % 255];
}

function rsGeneratorPoly(degree) {
  let p = [1];
  for (let i = 0; i < degree; i++) {
    const factor = [1, GF_EXP[i]];
    const out = new Array(p.length + factor.length - 1).fill(0);
    for (let j = 0; j < p.length; j++)
      for (let k = 0; k < factor.length; k++)
        out[j + k] ^= gfMul(p[j], factor[k]);
    p = out;
  }
  return p;
}

function rsEncode(data, nEcc) {
  const gen = rsGeneratorPoly(nEcc);
  const msg = [...data, ...new Array(nEcc).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = msg[i];
    if (lead !== 0)
      for (let j = 0; j < gen.length; j++)
        msg[i + j] ^= gfMul(gen[j], lead);
  }
  return msg.slice(data.length);
}

// ---------------------------------------------------------------------------
// QR version tables (ECC Level M)
// ---------------------------------------------------------------------------

// [totalDataCW, ecCW-per-block, g1-count, g1-dataCW, g2-count, g2-dataCW]
const VERSION_M = [
  null,
  [16,  10, 1, 16, 0,  0],  // v1
  [28,  16, 1, 28, 0,  0],  // v2
  [44,  26, 1, 44, 0,  0],  // v3
  [64,  18, 2, 32, 0,  0],  // v4
  [86,  24, 2, 43, 0,  0],  // v5
  [108, 16, 4, 27, 0,  0],  // v6
  [124, 18, 4, 31, 0,  0],  // v7
  [154, 22, 2, 38, 2, 39],  // v8
  [182, 22, 3, 36, 2, 37],  // v9
  [216, 26, 4, 43, 1, 44],  // v10
];

// Byte-mode capacity for ECC-M (index = version), accounting for the
// 4-bit mode indicator + character-count indicator overhead (8 bits for
// versions 1-9, 16 bits for version 10+) that encodeDataCW adds before
// the raw data bits.
const CAPACITY_M = [0, 14, 26, 42, 62, 84, 106, 122, 152, 180, 213];

// Alignment pattern row/col centers for version 2-10 (index = version-1)
const ALIGN = [
  null,
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

// Pre-computed 15-bit format info words: ECC-M, masks 0-7 (with XOR mask 101010000010010)
const FORMAT_WORDS = [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0];

// ---------------------------------------------------------------------------
// Matrix helpers
// ---------------------------------------------------------------------------

function makeMatrix(size) {
  // 0 = light, 1 = dark, -1 = unset, -2 = reserved (format/timing/finder)
  return Array.from({ length: size }, () => new Int8Array(size).fill(-1));
}

function reserve(m, r, c, val) {
  m[r][c] = val < 0 ? -2 : (val === 0 ? -2 : -2); // mark reserved regardless of value
  // We'll store actual value separately; keep matrix value as reserved marker
  // Actually: store value directly but mark as reserved via a separate flag
}

// We use: -2 = reserved-dark(1), -3 = reserved-light(0)
// After all structure is placed, data fills -1 cells.
// Mask only applies to data cells.

function setFixed(m, r, c, v) {
  m[r][c] = v === 1 ? -2 : -3; // reserved
}

function readModule(m, r, c) {
  const v = m[r][c];
  if (v === -2) return 1;
  if (v === -3) return 0;
  return v; // 0 or 1 (data)
}

function placeFinder(m, tr, tc) {
  const pat = [
    [1,1,1,1,1,1,1],
    [1,0,0,0,0,0,1],
    [1,0,1,1,1,0,1],
    [1,0,1,1,1,0,1],
    [1,0,1,1,1,0,1],
    [1,0,0,0,0,0,1],
    [1,1,1,1,1,1,1],
  ];
  for (let r = 0; r < 7; r++)
    for (let c = 0; c < 7; c++)
      setFixed(m, tr + r, tc + c, pat[r][c]);
}

function placeSeparator(m, size) {
  // Light border around each finder
  for (let i = 0; i < 8; i++) {
    // Top-left
    if (m[7][i] === -1) setFixed(m, 7, i, 0);
    if (m[i][7] === -1) setFixed(m, i, 7, 0);
    // Top-right
    if (m[7][size - 1 - i] === -1) setFixed(m, 7, size - 1 - i, 0);
    if (m[i][size - 8]     === -1) setFixed(m, i, size - 8, 0);
    // Bottom-left
    if (m[size - 8][i]     === -1) setFixed(m, size - 8, i, 0);
    if (m[size - 1 - i][7] === -1) setFixed(m, size - 1 - i, 7, 0);
  }
}

function placeTiming(m, size) {
  for (let i = 8; i < size - 8; i++) {
    if (m[6][i] === -1) setFixed(m, 6, i, i % 2 === 0 ? 1 : 0);
    if (m[i][6] === -1) setFixed(m, i, 6, i % 2 === 0 ? 1 : 0);
  }
}

function placeAlignment(m, cr, cc) {
  const pat = [
    [1,1,1,1,1],
    [1,0,0,0,1],
    [1,0,1,0,1],
    [1,0,0,0,1],
    [1,1,1,1,1],
  ];
  for (let dr = -2; dr <= 2; dr++)
    for (let dc = -2; dc <= 2; dc++)
      if (m[cr + dr][cc + dc] === -1)
        setFixed(m, cr + dr, cc + dc, pat[dr + 2][dc + 2]);
}

function reserveFormatArea(m, size) {
  // Around top-left finder
  for (let i = 0; i <= 8; i++) {
    if (m[8][i] === -1) setFixed(m, 8, i, 0);
    if (m[i][8] === -1) setFixed(m, i, 8, 0);
  }
  // Top-right / bottom-left
  for (let i = 0; i < 8; i++) {
    if (m[8][size - 1 - i] === -1) setFixed(m, 8, size - 1 - i, 0);
    if (m[size - 1 - i][8] === -1) setFixed(m, size - 1 - i, 8, 0);
  }
  // Dark module (always dark)
  setFixed(m, 4 * /* version set later, use placeholder */ 1 + 9, 8, 1);
}

function writeFormatInfo(m, size, maskId, version) {
  const fw = FORMAT_WORDS[maskId];
  // i[0] = bit14 (MSB) ... i[14] = bit0 (LSB)
  const i = [];
  for (let b = 14; b >= 0; b--) i.push((fw >> b) & 1);

  // Primary copy, per ISO/IEC 18004 format-info placement table
  const primary = [
    [8,0], [8,1], [8,2], [8,3], [8,4], [8,5], [8,7], [8,8],
    [7,8], [5,8], [4,8], [3,8], [2,8], [1,8], [0,8],
  ];
  // Mirrored copy (top-right / bottom-left)
  const N = size;
  const mirror = [
    [N-1,8], [N-2,8], [N-3,8], [N-4,8], [N-5,8], [N-6,8], [N-7,8],
    [8,N-8], [8,N-7], [8,N-6], [8,N-5], [8,N-4], [8,N-3], [8,N-2], [8,N-1],
  ];

  for (let idx = 0; idx < 15; idx++) {
    const [r1, c1] = primary[idx];
    setFixed(m, r1, c1, i[idx]);
    const [r2, c2] = mirror[idx];
    setFixed(m, r2, c2, i[idx]);
  }

  // Dark module
  setFixed(m, 4 * version + 9, 8, 1);
}

// Pre-computed 18-bit version info (BCH) for versions 7-10 — only versions
// 7+ carry this extra metadata block (ISO/IEC 18004 Annex D).
const VERSION_INFO = {
  7: 0x07C94,
  8: 0x085BC,
  9: 0x09A99,
  10: 0x0A4D3,
};

function writeVersionInfo(m, size, version) {
  if (version < 7) return; // not present below version 7

  const vi = VERSION_INFO[version];
  const i = [];
  for (let b = 17; b >= 0; b--) i.push((vi >> b) & 1);

  // Bottom-left block: cols 0-5, rows (size-11)..(size-9).
  // Traversal: col outer (5->0), row inner (2->0, i.e. bottom-to-top).
  let idx = 0;
  for (let c = 5; c >= 0; c--) {
    for (let rOff = 2; rOff >= 0; rOff--) {
      setFixed(m, size - 11 + rOff, c, i[idx++]);
    }
  }

  // Top-right block: rows 0-5, cols (size-11)..(size-9).
  // Traversal: row outer (5->0, bottom-to-top), col inner (2->0).
  idx = 0;
  for (let r = 5; r >= 0; r--) {
    for (let cOff = 2; cOff >= 0; cOff--) {
      setFixed(m, r, size - 11 + cOff, i[idx++]);
    }
  }
}

// ---------------------------------------------------------------------------
// Data encoding (byte mode)
// ---------------------------------------------------------------------------

function encodeDataCW(text, version) {
  const bytes = new TextEncoder().encode(text);
  const [totalCW] = VERSION_M[version];

  const bits = [];
  const push = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  push(0b0100, 4);          // mode indicator: byte
  // Byte-mode character-count indicator is 8 bits for versions 1-9,
  // 16 bits for versions 10-26 (and beyond, up to 40).
  push(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) push(b, 8);

  // Terminator
  for (let i = 0; i < 4 && bits.length < totalCW * 8; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  // Padding codewords
  const PAD = [0xEC, 0x11];
  let pi = 0;
  while (bits.length < totalCW * 8) {
    push(PAD[pi++ % 2], 8);
  }

  const cw = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    cw.push(b);
  }
  return cw;
}

// ---------------------------------------------------------------------------
// Interleave blocks + append ECC
// ---------------------------------------------------------------------------

function buildMessage(dataCW, version) {
  const [, ecPerBlock, g1cnt, g1data, g2cnt, g2data] = VERSION_M[version];

  const blocks = [];
  let off = 0;
  for (let i = 0; i < g1cnt; i++) {
    const d = dataCW.slice(off, off + g1data); off += g1data;
    blocks.push({ d, e: rsEncode(d, ecPerBlock) });
  }
  for (let i = 0; i < g2cnt; i++) {
    const d = dataCW.slice(off, off + g2data); off += g2data;
    blocks.push({ d, e: rsEncode(d, ecPerBlock) });
  }

  const result = [];
  const maxD = Math.max(g1data, g2data || 0);
  for (let i = 0; i < maxD; i++)
    for (const b of blocks) if (i < b.d.length) result.push(b.d[i]);
  for (let i = 0; i < ecPerBlock; i++)
    for (const b of blocks) result.push(b.e[i]);

  return result;
}

// ---------------------------------------------------------------------------
// Place data bits (zigzag scan)
// ---------------------------------------------------------------------------

function placeData(m, size, cw) {
  const bits = [];
  for (const c of cw)
    for (let i = 7; i >= 0; i--) bits.push((c >> i) & 1);

  let bi = 0;
  let goUp = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5; // skip timing column
    for (let row = 0; row < size; row++) {
      const r = goUp ? size - 1 - row : row;
      for (let d = 0; d < 2; d++) {
        const c = col - d;
        if (m[r][c] === -1) {
          m[r][c] = bi < bits.length ? bits[bi++] : 0;
        }
      }
    }
    goUp = !goUp;
  }
}

// ---------------------------------------------------------------------------
// Mask + penalty scoring
// ---------------------------------------------------------------------------

function maskCondition(maskId, r, c) {
  switch (maskId) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function applyMask(m, size, maskId) {
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      // Only mask data modules (value 0 or 1, not reserved)
      if (m[r][c] === 0 || m[r][c] === 1) {
        if (maskCondition(maskId, r, c)) m[r][c] ^= 1;
      }
    }
  }
}

function penaltyScore(m, size) {
  let score = 0;
  const get = (r, c) => readModule(m, r, c);

  // Rule 1: 5+ in a row
  for (let r = 0; r < size; r++) {
    for (let isRow of [true, false]) {
      let run = 1;
      for (let i = 1; i < size; i++) {
        const prev = isRow ? get(r, i-1) : get(i-1, r);
        const cur  = isRow ? get(r, i)   : get(i, r);
        if (cur === prev) run++;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
      if (run >= 5) score += run - 2;
    }
  }

  // Rule 2: 2×2 blocks
  for (let r = 0; r < size - 1; r++)
    for (let c = 0; c < size - 1; c++) {
      const v = get(r, c);
      if (v === get(r+1, c) && v === get(r, c+1) && v === get(r+1, c+1))
        score += 3;
    }

  // Rule 3: finder-like patterns 1:1:3:1:1 with 4 light on either side
  const p1 = [1,0,1,1,1,0,1,0,0,0,0];
  const p2 = [0,0,0,0,1,0,1,1,1,0,1];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c <= size - 11; c++) {
      let a = true, b = true;
      for (let k = 0; k < 11; k++) {
        if (get(r, c+k) !== p1[k]) a = false;
        if (get(r, c+k) !== p2[k]) b = false;
      }
      if (a || b) score += 40;
      a = true; b = true;
      for (let k = 0; k < 11; k++) {
        if (get(c+k, r) !== p1[k]) a = false;
        if (get(c+k, r) !== p2[k]) b = false;
      }
      if (a || b) score += 40;
    }
  }

  // Rule 4: dark ratio deviation
  let dark = 0;
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++)
      if (readModule(m, r, c) === 1) dark++;
  const pct = dark / (size * size) * 100;
  const prev5 = Math.floor(pct / 5) * 5;
  const next5 = prev5 + 5;
  score += Math.min(Math.abs(prev5 - 50), Math.abs(next5 - 50)) / 5 * 10;

  return score;
}

// ---------------------------------------------------------------------------
// Main encode
// ---------------------------------------------------------------------------

function encodeQR(text) {
  const byteLen = new TextEncoder().encode(text).length;

  let version = -1;
  for (let v = 1; v <= 10; v++) {
    if (byteLen <= CAPACITY_M[v]) { version = v; break; }
  }
  if (version === -1) return null;

  const size = version * 4 + 17;
  const dataCW = encodeDataCW(text, version);
  const msgCW  = buildMessage(dataCW, version);

  let bestMask = 0, bestScore = Infinity, bestMatrix = null;

  for (let maskId = 0; maskId < 8; maskId++) {
    const m = makeMatrix(size);

    // --- Fixed structure ---
    placeFinder(m, 0, 0);
    placeFinder(m, 0, size - 7);
    placeFinder(m, size - 7, 0);
    placeSeparator(m, size);
    placeTiming(m, size);

    if (version >= 2) {
      const centers = ALIGN[version - 1];
      for (let ai = 0; ai < centers.length; ai++) {
        for (let aj = 0; aj < centers.length; aj++) {
          const cr = centers[ai], cc = centers[aj];
          // Skip positions that overlap finders
          if ((cr <= 8 && cc <= 8) ||
              (cr <= 8 && cc >= size - 9) ||
              (cr >= size - 9 && cc <= 8)) continue;
          placeAlignment(m, cr, cc);
        }
      }
    }

    // Reserve format info area (fills with placeholder 0 to mark reserved)
    writeFormatInfo(m, size, maskId, version);
    writeVersionInfo(m, size, version);

    // --- Data ---
    placeData(m, size, msgCW);

    // --- Mask (data modules only) ---
    applyMask(m, size, maskId);

    // Re-write format info after masking (mask doesn't affect it, but we
    // need to ensure it reflects the correct mask id)
    writeFormatInfo(m, size, maskId, version);
    writeVersionInfo(m, size, version);

    const s = penaltyScore(m, size);
    if (s < bestScore) {
      bestScore = s;
      bestMask = maskId;
      bestMatrix = m;
    }
  }

  return bestMatrix;
}

// ---------------------------------------------------------------------------
// Canvas renderer
// ---------------------------------------------------------------------------

function drawQRCode(canvas, text, opts) {
  const scale  = (opts && opts.scale)  || 4;
  const margin = (opts && opts.margin !== undefined) ? opts.margin : 2;

  const matrix = encodeQR(text);
  if (!matrix) return false;

  const size  = matrix.length;
  const total = (size + margin * 2) * scale;
  canvas.width  = total;
  canvas.height = total;

  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, total, total);
  ctx.fillStyle = "#000000";

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (readModule(matrix, r, c) === 1) {
        ctx.fillRect(
          (c + margin) * scale,
          (r + margin) * scale,
          scale, scale
        );
      }
    }
  }

  return true;
}

global.drawQRCode = drawQRCode;

})(typeof window !== "undefined" ? window : globalThis);
