export interface SmartMaskResult {
  maskX: number;
  maskY: number;
  maskWidth: number;
  maskHeight: number;
  backgroundColor: string;
}

export interface MaskTargetMetrics {
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  baselineY?: number;
  text?: string;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const h = (v: number) => clamp(v).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

/**
 * Character-aware tight ascender/descender fallback when canvas pixels are unavailable.
 * Avoids over-extending below baseline on digits/uppercase text inside tight table cells.
 */
export function computeFallbackPdfDescenderAscender(
  fontSize: number,
  originalText?: string
): { ascender: number; descender: number } {
  const fs = Math.max(6, fontSize || 10);
  const txt = (originalText || '').trim();
  const hasDeepDescender = /[gjpqy_;\(\)\[\]\{\}\|çÇ§]/.test(txt);
  const hasCommaDescender = /[,]/.test(txt);

  const descender = hasDeepDescender
    ? Math.max(1.8, fs * 0.26)
    : hasCommaDescender
      ? Math.max(1.2, fs * 0.16)
      : Math.max(0.8, fs * 0.08);
  const ascender = Math.max(4.5, fs * 0.78);

  return { ascender, descender };
}

/**
 * Fallback tight mask in top-down PDF points when no rendered canvas is available.
 */
export function computeFallbackTightMask(params: {
  origX: number;
  origY: number;
  origWidth: number;
  origHeight: number;
  fontSize: number;
  origBaselineY?: number;
  originalText?: string;
}): { maskX: number; maskY: number; maskWidth: number; maskHeight: number } {
  const fs = Math.max(6, params.fontSize || 10);
  const baseY = params.origBaselineY ?? params.origY + fs * 0.88;
  const { ascender, descender } = computeFallbackPdfDescenderAscender(fs, params.originalText);

  const padX = 0.8;
  const topY = Math.max(0, Math.min(params.origY, baseY - ascender));
  const botY = Math.max(topY + 4, baseY + descender);

  return {
    maskX: Math.max(0, params.origX - padX),
    maskY: topY,
    maskWidth: Math.max(6, params.origWidth + padX * 2),
    maskHeight: Math.max(4, botY - topY),
  };
}

/**
 * Pixel-exact, border-aware smart mask analyzer.
 *
 * Inspects the rendered PDF page canvas around an original text item to:
 * 1. Sample the true dominant cell/background color (works on white, tinted, or dark cells).
 * 2. Detect adjacent horizontal & vertical table borders / rules so the mask NEVER erases them.
 * 3. Shrink/fit the mask tightly around the actual glyph ink pixels with a border-clamped micro-margin.
 */
export function computeSmartTextMask(
  canvas: HTMLCanvasElement | null | undefined,
  item: MaskTargetMetrics,
  pxPerPtX: number,
  pxPerPtY: number
): SmartMaskResult | null {
  if (!canvas || canvas.width < 4 || canvas.height < 4) return null;
  if (!Number.isFinite(pxPerPtX) || !Number.isFinite(pxPerPtY) || pxPerPtX <= 0.1 || pxPerPtY <= 0.1) {
    return null;
  }

  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    const fs = Math.max(6, item.fontSize || 10);
    const basePtY = item.baselineY ?? item.y + fs * 0.88;

    const nomLeftAbs = item.x * pxPerPtX;
    const nomTopAbs = item.y * pxPerPtY;
    const nomRightAbs = (item.x + Math.max(4, item.width)) * pxPerPtX;
    const nomBottomAbs = (item.y + Math.max(4, item.height)) * pxPerPtY;
    const baseAbsY = basePtY * pxPerPtY;
    const fsPxY = fs * pxPerPtY;
    const fsPxX = fs * pxPerPtX;

    // Inspection margins wide enough to distinguish extending table lines from text strokes
    const hMarginPx = Math.ceil(Math.max(10, fs * 0.9) * pxPerPtX);
    const vTopMarginPx = Math.ceil(Math.max(6, fs * 0.55) * pxPerPtY);
    const vBotMarginPx = Math.ceil(Math.max(7, fs * 0.65) * pxPerPtY);

    const winX = Math.max(0, Math.floor(nomLeftAbs) - hMarginPx);
    const winY = Math.max(0, Math.floor(nomTopAbs) - vTopMarginPx);
    const winRight = Math.min(canvas.width, Math.ceil(nomRightAbs) + hMarginPx);
    const winBottom = Math.min(canvas.height, Math.ceil(nomBottomAbs) + vBotMarginPx);
    const winW = winRight - winX;
    const winH = winBottom - winY;
    if (winW < 4 || winH < 4) return null;

    const imgData = ctx.getImageData(winX, winY, winW, winH);
    const data = imgData.data;

    // Nominal box in window-local pixel coordinates
    const nomL = Math.max(0, Math.min(winW - 1, Math.floor(nomLeftAbs - winX)));
    const nomR = Math.max(nomL, Math.min(winW - 1, Math.ceil(nomRightAbs - winX)));
    const nomT = Math.max(0, Math.min(winH - 1, Math.floor(nomTopAbs - winY)));
    const nomB = Math.max(nomT, Math.min(winH - 1, Math.ceil(nomBottomAbs - winY)));
    const baseY = Math.max(0, Math.min(winH - 1, Math.round(baseAbsY - winY)));
    const nomW = Math.max(1, nomR - nomL + 1);
    const nomH = Math.max(1, nomB - nomT + 1);

    // 1. Dominant background color via weighted quantized color mode:
    //    Combine interior pixels (weight 1) with a tight 1.5pt halo around the nominal box (weight 2)
    //    so even heavy/bold glyphs covering >50% of their tight box NEVER win over the true cell background,
    //    while staying inside shaded cells/badges and remaining immune to thin dark table borders.
    const buckets = new Map<number, { weight: number; count: number; r: number; g: number; b: number }>();
    const haloX = Math.max(2, Math.round(1.5 * pxPerPtX));
    const haloY = Math.max(2, Math.round(1.5 * pxPerPtY));
    const sampleL = Math.max(0, nomL - haloX);
    const sampleR = Math.min(winW - 1, nomR + haloX);
    const sampleT = Math.max(0, nomT - haloY);
    const sampleB = Math.min(winH - 1, nomB + haloY);

    for (let py = sampleT; py <= sampleB; py++) {
      const rowOff = py * winW;
      const inVertCore = py >= nomT && py <= nomB;
      for (let px = sampleL; px <= sampleR; px++) {
        const idx = (rowOff + px) * 4;
        if (data[idx + 3] < 60) continue;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const inCore = inVertCore && px >= nomL && px <= nomR;
        const w = inCore ? 1 : 2;
        const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        const cur = buckets.get(key);
        if (cur) {
          cur.weight += w;
          cur.count++;
          cur.r += r;
          cur.g += g;
          cur.b += b;
        } else {
          buckets.set(key, { weight: w, count: 1, r, g, b });
        }
      }
    }

    let bgR = 255;
    let bgG = 255;
    let bgB = 255;
    let bestWeight = 0;
    for (const bucket of buckets.values()) {
      if (bucket.weight > bestWeight) {
        bestWeight = bucket.weight;
        bgR = Math.round(bucket.r / bucket.count);
        bgG = Math.round(bucket.g / bucket.count);
        bgB = Math.round(bucket.b / bucket.count);
      }
    }

    // Snap pure/near-pure white cleanly to #ffffff while preserving subtle gray/tinted shading (e.g. #f2f2f2)
    if (bgR >= 250 && bgG >= 250 && bgB >= 250) {
      bgR = 255;
      bgG = 255;
      bgB = 255;
    }

    // 2. Build binary ink mask (threshold 20 catches anti-aliased edges while ignoring faint JPEG noise)
    const ink = new Uint8Array(winW * winH);
    const inkThreshSq = 20 * 20;
    for (let i = 0, p = 0; p < ink.length; i += 4, p++) {
      if (data[i + 3] < 60) continue;
      const dr = data[i] - bgR;
      const dg = data[i + 1] - bgG;
      const db = data[i + 2] - bgB;
      if (dr * dr + dg * dg + db * db > inkThreshSq) {
        ink[p] = 1;
      }
    }

    // 3. Detect VERTICAL border lines to the left and right of the text
    const isVerticalBorderCol = (px: number): boolean => {
      let maxRun = 0;
      let curRun = 0;
      let bestStart = 0;
      let bestEnd = 0;
      let curStart = 0;
      for (let py = 0; py < winH; py++) {
        if (ink[py * winW + px]) {
          if (curRun === 0) curStart = py;
          curRun++;
          if (curRun > maxRun) {
            maxRun = curRun;
            bestStart = curStart;
            bestEnd = py;
          }
        } else {
          curRun = 0;
        }
      }
      if (maxRun >= winH * 0.78) return true;
      const extAbove = bestStart <= nomT - 2.2 * pxPerPtY;
      const extBelow = bestEnd >= nomB + 2.2 * pxPerPtY;
      return maxRun >= nomH * 0.85 && (extAbove || extBelow);
    };

    let safeLeft = 0;
    let foundLeftBorder = false;
    const leftScanStart = Math.min(winW - 1, Math.max(0, nomL + Math.round(0.5 * pxPerPtX)));
    for (let px = leftScanStart; px >= 0; px--) {
      if (isVerticalBorderCol(px)) {
        safeLeft = Math.min(winW - 1, px + 1);
        foundLeftBorder = true;
        break;
      }
    }

    let safeRight = winW - 1;
    let foundRightBorder = false;
    const rightScanStart = Math.max(0, Math.min(winW - 1, nomR - Math.round(0.5 * pxPerPtX)));
    for (let px = rightScanStart; px < winW; px++) {
      if (isVerticalBorderCol(px)) {
        safeRight = Math.max(safeLeft, px - 1);
        foundRightBorder = true;
        break;
      }
    }

    // 4. Detect HORIZONTAL border lines / rules above and below the text
    const isOnlyHorizontalGlyphs = /^[_—–\-=]+$/.test((item.text || '').trim());
    const cellSpanW = foundLeftBorder && foundRightBorder ? Math.max(1, safeRight - safeLeft + 1) : 0;

    const isHorizontalBorderRow = (py: number, isBottomZone: boolean): boolean => {
      const rowOff = py * winW;
      let maxRun = 0;
      let curRun = 0;
      let bestStart = 0;
      let bestEnd = 0;
      let curStart = 0;

      for (let px = 0; px < winW; px++) {
        if (ink[rowOff + px]) {
          if (curRun === 0) curStart = px;
          curRun++;
          if (curRun > maxRun) {
            maxRun = curRun;
            bestStart = curStart;
            bestEnd = px;
          }
        } else {
          curRun = 0;
        }
      }

      if (maxRun >= winW * 0.78) return true;

      const extLeft = bestStart <= nomL - 2.2 * pxPerPtX;
      const extRight = bestEnd >= nomR + 2.2 * pxPerPtX;
      if (maxRun >= Math.max(nomW * 0.85, 8 * pxPerPtX) && (extLeft || extRight)) {
        return true;
      }

      // Tight narrow table cell bounded by vertical borders on both sides
      if (cellSpanW >= 6 * pxPerPtX && !isOnlyHorizontalGlyphs) {
        let cellMaxRun = 0;
        let cellCurRun = 0;
        for (let px = safeLeft; px <= safeRight; px++) {
          if (ink[rowOff + px]) {
            cellCurRun++;
            if (cellCurRun > cellMaxRun) cellMaxRun = cellCurRun;
          } else {
            cellCurRun = 0;
          }
        }
        if (cellMaxRun >= cellSpanW * 0.88) return true;
      }

      // Solid unbroken horizontal rule/underline strictly below baseline under multi-char text
      if (
        isBottomZone &&
        !isOnlyHorizontalGlyphs &&
        nomW >= 1.2 * fsPxX &&
        py >= baseY + Math.max(1, Math.round(0.05 * fsPxY)) &&
        maxRun >= nomW * 0.92
      ) {
        return true;
      }

      return false;
    };

    const coreUpperMid = Math.max(0, Math.min(winH - 1, Math.round(baseY - 0.35 * fsPxY)));
    let safeTop = 0;
    let foundTopBorder = false;
    for (let py = coreUpperMid; py >= 0; py--) {
      if (isHorizontalBorderRow(py, false)) {
        safeTop = Math.min(winH - 1, py + 1);
        foundTopBorder = true;
        break;
      }
    }

    const bottomScanStart = Math.max(safeTop, Math.min(winH - 1, Math.round(baseY - 0.04 * fsPxY)));
    let safeBottom = winH - 1;
    let foundBottomBorder = false;
    for (let py = bottomScanStart; py < winH; py++) {
      if (isHorizontalBorderRow(py, true)) {
        safeBottom = Math.max(safeTop, py - 1);
        foundBottomBorder = true;
        break;
      }
    }

    // 5. Find exact tight ink bounds STRICTLY inside [safeLeft..safeRight, safeTop..safeBottom]
    const coreL = Math.max(safeLeft, Math.floor(nomL - 1.0 * pxPerPtX));
    const coreR = Math.min(safeRight, Math.ceil(nomR + 1.0 * pxPerPtX));

    const rowHasInkInCore = (py: number): boolean => {
      const rowOff = py * winW;
      for (let px = coreL; px <= coreR; px++) {
        if (ink[rowOff + px]) return true;
      }
      return false;
    };

    // Seed vertical ink range from inside nominal box (handles quotes at top, hyphens in middle, commas at bottom)
    const seedTop = Math.max(safeTop, nomT);
    const seedBot = Math.min(safeBottom, nomB);
    let inkTop = winH;
    let inkBottom = -1;

    for (let py = seedTop; py <= seedBot; py++) {
      if (rowHasInkInCore(py)) {
        if (py < inkTop) inkTop = py;
        if (py > inkBottom) inkBottom = py;
      }
    }

    // Probe DOWNWARD below nominal box for descenders (g, j, p, q, y, comma), stopping at blank gap or border
    const maxDownY = Math.min(safeBottom, Math.ceil(baseY + 0.42 * fsPxY));
    const downBlankLimit = Math.max(2, Math.round(1.1 * pxPerPtY));
    let downBlanks = 0;
    const probeDownStart = Math.max(safeTop, Math.min(seedBot + 1, Math.floor(baseY)));
    for (let py = probeDownStart; py <= maxDownY; py++) {
      if (rowHasInkInCore(py)) {
        if (py > inkBottom) inkBottom = py;
        if (py < inkTop) inkTop = py;
        downBlanks = 0;
      } else if (py > baseY + 0.04 * fsPxY) {
        downBlanks++;
        if (downBlanks >= downBlankLimit) break;
      }
    }

    // Probe UPWARD above nominal box for tall ascenders/diacritics, stopping at blank gap or border
    const minUpY = Math.max(safeTop, Math.floor(nomT - 0.28 * fsPxY));
    const upBlankLimit = Math.max(3, Math.round(0.22 * fsPxY));
    let upBlanks = 0;
    for (let py = seedTop - 1; py >= minUpY; py--) {
      if (rowHasInkInCore(py)) {
        if (py < inkTop) inkTop = py;
        if (py > inkBottom) inkBottom = py;
        upBlanks = 0;
      } else {
        upBlanks++;
        if (upBlanks >= upBlankLimit) break;
      }
    }

    // If no ink pixels were detected at all, fall back to nominal box clamped to border-safe region
    if (inkBottom < inkTop) {
      inkTop = Math.max(safeTop, nomT);
      inkBottom = Math.min(safeBottom, nomB);
    }

    // Find tight horizontal ink bounds within [inkTop..inkBottom]
    const colHasInk = (px: number): boolean => {
      for (let py = inkTop; py <= inkBottom; py++) {
        if (ink[py * winW + px]) return true;
      }
      return false;
    };

    let inkLeft = winW;
    let inkRight = -1;
    for (let px = coreL; px <= coreR; px++) {
      if (colHasInk(px)) {
        if (px < inkLeft) inkLeft = px;
        if (px > inkRight) inkRight = px;
      }
    }

    // Probe slightly outside coreL/coreR for contiguous italic/bold overhang (stop immediately on blank column)
    const maxLeftProbe = Math.max(safeLeft, Math.floor(nomL - 2.5 * pxPerPtX));
    if (inkLeft <= coreL + 1) {
      for (let px = coreL - 1; px >= maxLeftProbe; px--) {
        if (colHasInk(px)) inkLeft = px;
        else break;
      }
    }
    const maxRightProbe = Math.min(safeRight, Math.ceil(nomR + 2.5 * pxPerPtX));
    if (inkRight >= coreR - 1) {
      for (let px = coreR + 1; px <= maxRightProbe; px++) {
        if (colHasInk(px)) inkRight = px;
        else break;
      }
    }

    if (inkRight < inkLeft) {
      inkLeft = Math.max(safeLeft, nomL);
      inkRight = Math.min(safeRight, nomR);
    }

    // 6. Apply micro-margin (0.65pt) strictly clamped inside border-safe bounds & never touching neighboring ink
    const microPadX = Math.max(1, Math.round(0.75 * pxPerPtX));
    const microPadY = Math.max(1, Math.round(0.6 * pxPerPtY));

    // Only expand into pure background pixels, keeping a 1px protective cushion before any detected border
    const padLimitTop = foundTopBorder ? Math.min(inkTop, safeTop + 1) : safeTop;
    const padLimitBottom = foundBottomBorder ? Math.max(inkBottom, safeBottom - 1) : safeBottom;
    const padLimitLeft = foundLeftBorder ? Math.min(inkLeft, safeLeft + 1) : safeLeft;
    const padLimitRight = foundRightBorder ? Math.max(inkRight, safeRight - 1) : safeRight;

    let finalTop = inkTop;
    for (let step = 0; step < microPadY && finalTop > padLimitTop; step++) {
      if (isHorizontalBorderRow(finalTop - 1, false)) break;
      finalTop--;
    }

    let finalBottom = inkBottom;
    for (let step = 0; step < microPadY && finalBottom < padLimitBottom; step++) {
      if (isHorizontalBorderRow(finalBottom + 1, true)) break;
      finalBottom++;
    }

    let finalLeft = inkLeft;
    for (let step = 0; step < microPadX && finalLeft > padLimitLeft; step++) {
      if (isVerticalBorderCol(finalLeft - 1)) break;
      finalLeft--;
    }

    let finalRight = inkRight;
    for (let step = 0; step < microPadX && finalRight < padLimitRight; step++) {
      if (isVerticalBorderCol(finalRight + 1)) break;
      finalRight++;
    }

    const maskX = (winX + finalLeft) / pxPerPtX;
    const maskY = (winY + finalTop) / pxPerPtY;
    const maskWidth = Math.max(2, (finalRight - finalLeft + 1) / pxPerPtX);
    const maskHeight = Math.max(2, (finalBottom - finalTop + 1) / pxPerPtY);

    return {
      maskX: Math.round(maskX * 100) / 100,
      maskY: Math.round(maskY * 100) / 100,
      maskWidth: Math.round(maskWidth * 100) / 100,
      maskHeight: Math.round(maskHeight * 100) / 100,
      backgroundColor: rgbToHex(bgR, bgG, bgB),
    };
  } catch (_) {
    return null;
  }
}
