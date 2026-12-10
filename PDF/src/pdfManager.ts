import * as pdfjsLib from 'pdfjs-dist';
import type { ExtractedTextItem, PageMetadata, PageSizeDetail, PageSizeSummary } from './types';
import { getAssetUrl } from './utils';

// Set up the PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = getAssetUrl('pdf.worker.min.js');

const STANDARD_PAPER_SIZES: Array<{ name: string; width: number; height: number }> = [
  { name: 'A4', width: 595.28, height: 841.89 },
  { name: 'Letter', width: 612, height: 792 },
  { name: 'Legal', width: 612, height: 1008 },
  { name: 'A3', width: 841.89, height: 1190.55 },
  { name: 'A5', width: 419.53, height: 595.28 },
  { name: 'B5', width: 498.90, height: 708.66 },
  { name: 'Tabloid', width: 792, height: 1224 },
];

export class PDFManager {
  private pdfDocument: pdfjsLib.PDFDocumentProxy | null = null;
  private pdfBytes: ArrayBuffer | null = null;
  private fileName: string = 'document.pdf';
  private pagesMeta: PageMetadata[] = [];
  private extractedTexts: Map<number, ExtractedTextItem[]> = new Map();
  private textExtractPromises: Map<number, Promise<ExtractedTextItem[]>> = new Map();
  private thumbnailDataUrls: Map<number, string> = new Map();
  private docSessionId: number = 0;
  private hasStructuralEdits: boolean = false;

  getSessionId(): number {
    return this.docSessionId;
  }

  async loadPDF(data: ArrayBuffer, fileName: string = 'document.pdf'): Promise<void> {
    this.docSessionId++;
    this.pdfBytes = data.slice(0); // clone buffer cleanly before pdf.js worker transfer
    this.fileName = fileName;
    this.hasStructuralEdits = false;
    this.extractedTexts.clear();
    this.textExtractPromises.clear();
    this.thumbnailDataUrls.clear();

    const standardFontDataUrl = getAssetUrl('standard_fonts/');
    const cMapUrl = getAssetUrl('cmaps/');

    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(this.pdfBytes.slice(0)),
      cMapUrl,
      cMapPacked: true,
      standardFontDataUrl,
    });

    this.pdfDocument = await loadingTask.promise;
    const numPages = this.pdfDocument.numPages;
    this.pagesMeta = new Array(numPages);

    // Fetch page dimensions in fast parallel batches (text is extracted lazily on demand)
    const BATCH = 8;
    for (let start = 1; start <= numPages; start += BATCH) {
      const batch: Promise<void>[] = [];
      for (let i = start; i < start + BATCH && i <= numPages; i++) {
        const pageNum = i;
        batch.push(
          this.pdfDocument.getPage(pageNum).then((page) => {
            const viewport = page.getViewport({ scale: 1.0 });
            this.pagesMeta[pageNum - 1] = {
              pageIndex: pageNum - 1,
              originalPageNumber: pageNum,
              rotation: 0,
              width: viewport.width,
              height: viewport.height,
              scale: 1.0,
            };
          })
        );
      }
      await Promise.all(batch);
    }
  }

  /**
   * Guarantees extracted text items are available for a given page index.
   * Deduplicates concurrent extraction requests and caches results lazily.
   */
  async ensurePageTextExtracted(pageIndex: number): Promise<ExtractedTextItem[]> {
    const existing = this.extractedTexts.get(pageIndex);
    if (existing !== undefined) {
      return existing;
    }
    const inflight = this.textExtractPromises.get(pageIndex);
    if (inflight) {
      return inflight;
    }
    if (!this.pdfDocument) return [];
    const meta = this.pagesMeta[pageIndex];
    if (!meta || meta.isBlankPage || meta.isImagePage || meta.originalPageNumber <= 0) return [];

    const sessionAtStart = this.docSessionId;
    const promise = (async () => {
      try {
        const page = await this.pdfDocument!.getPage(meta.originalPageNumber);
        if (this.docSessionId !== sessionAtStart) return [];
        const viewport = page.getViewport({ scale: 1.0 });
        await this.extractPageText(pageIndex, page, viewport);
      } catch (err) {
        console.warn(`Text extraction failed for page ${pageIndex}:`, err);
      } finally {
        this.textExtractPromises.delete(pageIndex);
      }
      return this.extractedTexts.get(pageIndex) || [];
    })();

    this.textExtractPromises.set(pageIndex, promise);
    return promise;
  }

  private async extractPageText(
    pageIndex: number,
    page: pdfjsLib.PDFPageProxy,
    viewport: pdfjsLib.PageViewport
  ): Promise<void> {
    const textContent = await page.getTextContent();
    const rawItems: ExtractedTextItem[] = [];

    // Query font metrics from page.commonObjs when available
    try {
      await page.getOperatorList();
    } catch (_) {}

    const fontCache = new Map<string, { name: string; bold: boolean }>();
    if ((page as any).commonObjs) {
      const fontPromises: Promise<void>[] = [];
      for (let i = 0; i < textContent.items.length; i++) {
        const item = textContent.items[i] as any;
        if (!item.fontName || fontCache.has(item.fontName)) continue;
        if ((page as any).commonObjs.has(item.fontName)) {
          fontPromises.push(
            new Promise<void>((resolve) => {
              const timer = setTimeout(resolve, 150);
              try {
                (page as any).commonObjs.get(item.fontName, (fontObj: any) => {
                  clearTimeout(timer);
                  try {
                    if (fontObj) {
                      const name = fontObj.name || fontObj.loadedName || '';
                      const bold = !!(
                        fontObj.bold ||
                        fontObj.black ||
                        (typeof fontObj.weight === 'number' && fontObj.weight >= 600) ||
                        /bold|black|heavy|w[7-9]|semibold|medium/i.test(name)
                      );
                      fontCache.set(item.fontName, { name, bold });
                    }
                  } catch (_) {}
                  resolve();
                });
              } catch (_) {
                clearTimeout(timer);
                resolve();
              }
            })
          );
        }
      }
      if (fontPromises.length > 0) {
        try {
          await Promise.all(fontPromises);
        } catch (_) {}
      }
    }

    for (let i = 0; i < textContent.items.length; i++) {
      const item = textContent.items[i] as any;
      if (!item.str || item.str.replace(/[\s\u0000-\u0020\u00a0\u2000-\u200f\ufeff]/g, '').length === 0) continue;

      const style = textContent.styles ? (textContent.styles as any)[item.fontName] : null;
      const cached = fontCache.get(item.fontName);
      const fontName = cached?.name || style?.fontFamily || item.fontName || 'Helvetica';
      const isBold = cached?.bold ?? /bold|black|heavy|w[7-9]|semibold|medium/i.test(fontName + ' ' + (item.fontName || ''));

      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontSize = Math.sqrt(item.transform[0] * item.transform[0] + item.transform[1] * item.transform[1]);
      
      // Calculate bounding box in PDF points (top-left origin relative to page viewport)
      const x = tx[4];
      const y = tx[5] - fontSize * 0.88;
      const width = item.width || Math.max(10, item.str.length * fontSize * 0.55);
      const height = item.height || fontSize * 1.1;
      const pdfX = item.transform[4];
      const pdfBaselineY = item.transform[5];

      rawItems.push({
        id: `text-${pageIndex}-${i}`,
        pageIndex,
        text: item.str,
        x,
        y,
        width,
        height,
        fontSize: Math.round(fontSize),
        fontName,
        bold: isBold,
        pdfX: Math.round(pdfX * 10) / 10,
        pdfBaselineY: Math.round(pdfBaselineY * 10) / 10,
        baselineY: Math.round(tx[5] * 100) / 100,
      });
    }

    // Deduplicate occluded / superseded background layers (painter's model).
    // When a PDF has been repeatedly edited or layered, multiple text elements may exist at the
    // exact same coordinates, with later stream elements visually painted on top of earlier ones.
    const activeRawItems: ExtractedTextItem[] = [];
    for (let i = 0; i < rawItems.length; i++) {
      const it = rawItems[i];
      const isOccludedByLater = rawItems.some((later, j) => {
        if (j <= i) return false;
        // Same horizontal line (within 4 PDF points)
        if (Math.abs(later.y - it.y) > 4) return false;

        // Check horizontal overlap
        const startOverlap = Math.max(it.x, later.x);
        const endOverlap = Math.min(it.x + it.width, later.x + later.width);
        const overlapWidth = endOverlap - startOverlap;
        const minW = Math.min(it.width, later.width);

        // If they start at almost the same x (within 8px), or have substantial horizontal overlap (>= 50%),
        // according to the PDF painter's model, the later item is drawn on top and supersedes the earlier one
        if (Math.abs(later.x - it.x) <= 8) return true;
        if (minW > 10 && overlapWidth > minW * 0.5) return true;

        return false;
      });

      if (!isOccludedByLater) {
        activeRawItems.push(it);
      }
    }

    // Sort active items by y, then x
    activeRawItems.sort((a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x));

    const merged: ExtractedTextItem[] = [];
    let curr: ExtractedTextItem | null = null;

    for (let idx = 0; idx < activeRawItems.length; idx++) {
      const item = activeRawItems[idx];
      if (!curr) {
        curr = { ...item, id: `text-block-s${this.docSessionId}-${pageIndex}-${idx}` };
        continue;
      }

      const sameLine = Math.abs(item.y - curr.y) <= 4;
      const gap = item.x - (curr.x + curr.width);
      // Only merge if the item follows the current item in reading flow (gap >= -3px for kerning)
      // and is within word-spacing distance (gap <= 16px or 1.2 * fontSize).
      // If gap < -3px, they overlap horizontally and are separate elements.
      const adjacent = gap >= -3 && gap <= Math.max(16, curr.fontSize * 1.2);
      const sameSize = Math.abs(item.fontSize - curr.fontSize) <= 3;

      if (sameLine && adjacent && sameSize) {
        const needsSpace = gap > curr.fontSize * 0.2;
        curr.text += (needsSpace ? ' ' : '') + item.text;
        curr.width = Math.max(curr.width, (item.x + item.width) - curr.x);
        curr.height = Math.max(curr.height, item.height);
        curr.bold = curr.bold || item.bold;
      } else {
        if (curr.text.replace(/[\s\u0000-\u0020\u00a0\u2000-\u200f\ufeff]/g, '').length > 0) {
          merged.push(curr);
        }
        curr = { ...item, id: `text-block-s${this.docSessionId}-${pageIndex}-${idx}` };
      }
    }
    if (curr && curr.text.replace(/[\s\u0000-\u0020\u00a0\u2000-\u200f\ufeff]/g, '').length > 0) {
      merged.push(curr);
    }

    this.extractedTexts.set(pageIndex, merged);
  }

  async renderPageToCanvas(
    pageIndex: number,
    canvas: HTMLCanvasElement,
    scale: number = 1.0,
    explicitDpr?: number
  ): Promise<{ width: number; height: number }> {
    if (!this.pdfDocument) throw new Error('No PDF document loaded');

    const meta = this.pagesMeta[pageIndex];
    if (!meta) throw new Error(`Page index ${pageIndex} not found`);

    const dpr = explicitDpr !== undefined ? Math.max(0.5, explicitDpr) : Math.max(2, window.devicePixelRatio || 1);

    // If page has an active cropBox, render uncropped page offscreen and blit cropped region
    if (meta.cropBox) {
      const cropW = meta.cropBox.width * scale;
      const cropH = meta.cropBox.height * scale;
      canvas.width = Math.floor(cropW * dpr);
      canvas.height = Math.floor(cropH * dpr);
      canvas.style.width = `${Math.floor(cropW)}px`;
      canvas.style.height = `${Math.floor(cropH)}px`;

      const offscreen = document.createElement('canvas');
      const savedCrop = meta.cropBox;
      meta.cropBox = undefined;
      await this.renderPageToCanvas(pageIndex, offscreen, scale, explicitDpr);
      meta.cropBox = savedCrop;

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const sx = Math.floor(savedCrop.x * scale * dpr);
        const sy = Math.floor(savedCrop.y * scale * dpr);
        const sw = Math.floor(savedCrop.width * scale * dpr);
        const sh = Math.floor(savedCrop.height * scale * dpr);
        ctx.drawImage(offscreen, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      }
      return { width: cropW, height: cropH };
    }

    // If page is an embedded Image Page
    if (meta.isImagePage && meta.imageSrc) {
      const cssWidth = meta.width * scale;
      const cssHeight = meta.height * scale;
      canvas.width = Math.floor(cssWidth * dpr);
      canvas.height = Math.floor(cssHeight * dpr);
      canvas.style.width = `${Math.floor(cssWidth)}px`;
      canvas.style.height = `${Math.floor(cssHeight)}px`;

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        await new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            ctx.save();
            if (meta.rotation !== 0) {
              ctx.translate(canvas.width / 2, canvas.height / 2);
              ctx.rotate((meta.rotation * Math.PI) / 180);
              const drawW = (meta.rotation % 180 === 0 ? canvas.width : canvas.height);
              const drawH = (meta.rotation % 180 === 0 ? canvas.height : canvas.width);
              ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
            } else {
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            }
            ctx.restore();
            resolve();
          };
          img.onerror = () => resolve();
          img.src = meta.imageSrc!;
        });
      }
      return { width: cssWidth, height: cssHeight };
    }

    if (meta.isBlankPage) {
      const cssWidth = meta.width * scale;
      const cssHeight = meta.height * scale;
      canvas.width = Math.floor(cssWidth * dpr);
      canvas.height = Math.floor(cssHeight * dpr);
      canvas.style.width = `${Math.floor(cssWidth)}px`;
      canvas.style.height = `${Math.floor(cssHeight)}px`;

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      return { width: cssWidth, height: cssHeight };
    }

    const page = await this.pdfDocument.getPage(meta.originalPageNumber);
    const rotation = (page.rotate + meta.rotation) % 360;

    // Retina / High-DPI supersampling (at least 2x or devicePixelRatio) for crystal-clear sharp text
    const viewport = page.getViewport({ scale, rotation });

    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get canvas context');

    // High quality canvas anti-aliasing
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Draw white background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const transform = dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null;

    const renderContext: any = {
      canvasContext: ctx,
      transform: transform,
      viewport: viewport,
      background: '#ffffff',
    };

    await page.render(renderContext).promise;

    return { width: viewport.width, height: viewport.height };
  }

  async generateThumbnail(pageIndex: number): Promise<string> {
    if (this.thumbnailDataUrls.has(pageIndex)) {
      return this.thumbnailDataUrls.get(pageIndex)!;
    }

    const offscreen = document.createElement('canvas');
    await this.renderPageToCanvas(pageIndex, offscreen, 0.28, 1);
    const dataUrl = offscreen.toDataURL('image/jpeg', 0.82);
    this.thumbnailDataUrls.set(pageIndex, dataUrl);
    return dataUrl;
  }

  rotatePage(pageIndex: number, deltaDeg: number): void {
    const meta = this.pagesMeta[pageIndex];
    if (meta) {
      meta.rotation = (meta.rotation + deltaDeg + 360) % 360;
      if (Math.abs(deltaDeg) % 180 !== 0) {
        const tmp = meta.width;
        meta.width = meta.height;
        meta.height = tmp;
      }
      this.hasStructuralEdits = true;
      // Invalidate thumbnail
      this.thumbnailDataUrls.delete(pageIndex);
    }
  }

  rotateAllPages(deltaDeg: number): void {
    this.pagesMeta.forEach((meta, idx) => {
      meta.rotation = (meta.rotation + deltaDeg + 360) % 360;
      if (Math.abs(deltaDeg) % 180 !== 0) {
        const tmp = meta.width;
        meta.width = meta.height;
        meta.height = tmp;
      }
      this.thumbnailDataUrls.delete(idx);
    });
    if (this.pagesMeta.length > 0) this.hasStructuralEdits = true;
  }

  setPageCrop(pageIndex: number, cropBox: { x: number; y: number; width: number; height: number } | null): void {
    const meta = this.pagesMeta[pageIndex];
    if (meta) {
      meta.cropBox = cropBox ? { ...cropBox } : undefined;
      this.hasStructuralEdits = true;
      this.thumbnailDataUrls.delete(pageIndex);
    }
  }

  setAllPagesCrop(cropBox: { x: number; y: number; width: number; height: number } | null): void {
    if (this.pagesMeta.length > 0) this.hasStructuralEdits = true;
    if (!cropBox) {
      this.pagesMeta.forEach((meta, idx) => {
        meta.cropBox = undefined;
        this.thumbnailDataUrls.delete(idx);
      });
      return;
    }
    const refMeta = this.pagesMeta[0];
    const leftRatio = refMeta ? cropBox.x / refMeta.width : 0;
    const topRatio = refMeta ? cropBox.y / refMeta.height : 0;
    const widthRatio = refMeta ? cropBox.width / refMeta.width : 1;
    const heightRatio = refMeta ? cropBox.height / refMeta.height : 1;

    this.pagesMeta.forEach((meta, idx) => {
      meta.cropBox = {
        x: Math.round(meta.width * leftRatio),
        y: Math.round(meta.height * topRatio),
        width: Math.round(meta.width * widthRatio),
        height: Math.round(meta.height * heightRatio),
      };
      this.thumbnailDataUrls.delete(idx);
    });
  }

  addImagePage(imageSrc: string, naturalWidth: number, naturalHeight: number, afterPageIndex?: number): number {
    const insertIdx = afterPageIndex !== undefined ? afterPageIndex + 1 : this.pagesMeta.length;
    // Standard conversion: 96 DPI screen pixels to 72 DPI PDF points (0.75x ratio)
    const ptWidth = Math.max(100, Math.round(naturalWidth * 0.75));
    const ptHeight = Math.max(100, Math.round(naturalHeight * 0.75));

    const newMeta: PageMetadata = {
      pageIndex: insertIdx,
      originalPageNumber: -1,
      rotation: 0,
      width: ptWidth,
      height: ptHeight,
      scale: 1.0,
      isImagePage: true,
      imageSrc,
    };

    this.pagesMeta.splice(insertIdx, 0, newMeta);
    this.pagesMeta.forEach((m, idx) => {
      m.pageIndex = idx;
    });
    this.hasStructuralEdits = true;

    const newExtracted = new Map<number, ExtractedTextItem[]>();
    for (const [pIdx, items] of this.extractedTexts.entries()) {
      const targetIdx = pIdx >= insertIdx ? pIdx + 1 : pIdx;
      items.forEach((item) => { item.pageIndex = targetIdx; });
      newExtracted.set(targetIdx, items);
    }
    newExtracted.set(insertIdx, []);
    this.extractedTexts = newExtracted;
    this.thumbnailDataUrls.clear();
    return insertIdx;
  }

  deletePage(pageIndex: number): void {
    if (this.pagesMeta.length <= 1) {
      throw new Error('A PDF must contain at least one page.');
    }
    this.pagesMeta.splice(pageIndex, 1);
    // re-index
    this.pagesMeta.forEach((m, idx) => {
      m.pageIndex = idx;
    });
    this.hasStructuralEdits = true;

    const newExtracted = new Map<number, ExtractedTextItem[]>();
    for (const [pIdx, items] of this.extractedTexts.entries()) {
      if (pIdx === pageIndex) continue;
      const targetIdx = pIdx > pageIndex ? pIdx - 1 : pIdx;
      items.forEach((item) => { item.pageIndex = targetIdx; });
      newExtracted.set(targetIdx, items);
    }
    this.extractedTexts = newExtracted;
    this.thumbnailDataUrls.clear();
  }

  addBlankPage(afterPageIndex: number = this.pagesMeta.length - 1): number {
    const standardWidth = 595.28; // A4 standard points
    const standardHeight = 841.89;

    const newIndex = afterPageIndex + 1;
    const newMeta: PageMetadata = {
      pageIndex: newIndex,
      originalPageNumber: -1,
      rotation: 0,
      width: standardWidth,
      height: standardHeight,
      scale: 1.0,
      isBlankPage: true,
    };

    this.pagesMeta.splice(newIndex, 0, newMeta);
    this.pagesMeta.forEach((m, idx) => {
      m.pageIndex = idx;
    });
    this.hasStructuralEdits = true;

    const newExtracted = new Map<number, ExtractedTextItem[]>();
    for (const [pIdx, items] of this.extractedTexts.entries()) {
      const targetIdx = pIdx >= newIndex ? pIdx + 1 : pIdx;
      items.forEach((item) => { item.pageIndex = targetIdx; });
      newExtracted.set(targetIdx, items);
    }
    newExtracted.set(newIndex, []);
    this.extractedTexts = newExtracted;
    this.thumbnailDataUrls.clear();
    return newIndex;
  }

  duplicatePage(pageIndex: number): number {
    const orig = this.pagesMeta[pageIndex];
    if (!orig) return pageIndex;

    const newIndex = pageIndex + 1;
    const copyMeta: PageMetadata = {
      ...orig,
      pageIndex: newIndex,
    };

    this.pagesMeta.splice(newIndex, 0, copyMeta);
    this.pagesMeta.forEach((m, idx) => {
      m.pageIndex = idx;
    });
    this.hasStructuralEdits = true;

    const newExtracted = new Map<number, ExtractedTextItem[]>();
    for (const [pIdx, items] of this.extractedTexts.entries()) {
      const targetIdx = pIdx >= newIndex ? pIdx + 1 : pIdx;
      items.forEach((item) => { item.pageIndex = targetIdx; });
      newExtracted.set(targetIdx, items);
    }
    const origItems = this.extractedTexts.get(pageIndex) || [];
    newExtracted.set(newIndex, origItems.map((item, idx) => ({
      ...item,
      id: `text-block-s${this.docSessionId}-${newIndex}-${idx}`,
      pageIndex: newIndex,
    })));
    this.extractedTexts = newExtracted;
    this.thumbnailDataUrls.clear();
    return newIndex;
  }

  movePage(fromIndex: number, toIndex: number): void {
    if (toIndex < 0 || toIndex >= this.pagesMeta.length || fromIndex === toIndex) return;
    const [moved] = this.pagesMeta.splice(fromIndex, 1);
    this.pagesMeta.splice(toIndex, 0, moved);
    this.pagesMeta.forEach((m, idx) => {
      m.pageIndex = idx;
    });
    this.hasStructuralEdits = true;

    const extractedList: ExtractedTextItem[][] = [];
    for (let i = 0; i < this.pagesMeta.length; i++) {
      extractedList.push(this.extractedTexts.get(i) || []);
    }
    const [movedExtracted] = extractedList.splice(fromIndex, 1);
    extractedList.splice(toIndex, 0, movedExtracted);

    const newExtracted = new Map<number, ExtractedTextItem[]>();
    extractedList.forEach((items, idx) => {
      items.forEach((item) => { item.pageIndex = idx; });
      newExtracted.set(idx, items);
    });
    this.extractedTexts = newExtracted;
    this.thumbnailDataUrls.clear();
  }

  hasStructuralModifications(): boolean {
    return this.hasStructuralEdits;
  }

  getEffectivePageSize(pageIndex: number): { width: number; height: number } {
    const meta = this.pagesMeta[pageIndex];
    if (!meta) return { width: 595.28, height: 841.89 };
    return {
      width: meta.cropBox ? meta.cropBox.width : meta.width,
      height: meta.cropBox ? meta.cropBox.height : meta.height,
    };
  }

  static identifyPaperSize(width: number, height: number): string {
    const tol = 5.5;
    for (const s of STANDARD_PAPER_SIZES) {
      if (Math.abs(width - s.width) <= tol && Math.abs(height - s.height) <= tol) {
        return `${s.name} Portrait`;
      }
      if (Math.abs(width - s.height) <= tol && Math.abs(height - s.width) <= tol) {
        return `${s.name} Landscape`;
      }
    }
    return `${Math.round(width)} × ${Math.round(height)} pt`;
  }

  analyzePageSizes(): PageSizeSummary {
    const totalPages = this.pagesMeta.length;
    const pageDetails: PageSizeDetail[] = [];
    const buckets: Array<{ width: number; height: number; count: number; label: string }> = [];

    let hasPortrait = false;
    let hasLandscape = false;
    let largest = { width: 595.28, height: 841.89, label: 'A4 Portrait', area: 0 };
    let smallest = { width: 595.28, height: 841.89, label: 'A4 Portrait', area: Infinity };

    for (let i = 0; i < totalPages; i++) {
      const meta = this.pagesMeta[i];
      const { width, height } = this.getEffectivePageSize(i);
      const orientation: 'portrait' | 'landscape' | 'square' =
        Math.abs(width - height) <= 2 ? 'square' : width > height ? 'landscape' : 'portrait';

      if (orientation === 'portrait') hasPortrait = true;
      if (orientation === 'landscape') hasLandscape = true;

      const label = PDFManager.identifyPaperSize(width, height);
      pageDetails.push({
        pageIndex: i,
        width,
        height,
        orientation,
        label,
        isCropped: !!meta.cropBox,
        rotation: meta.rotation,
      });

      const area = width * height;
      if (area > largest.area) {
        largest = { width, height, label, area };
      }
      if (area < smallest.area) {
        smallest = { width, height, label, area };
      }

      const existing = buckets.find(
        (b) => Math.abs(b.width - width) <= 2.5 && Math.abs(b.height - height) <= 2.5
      );
      if (existing) {
        existing.count++;
      } else {
        buckets.push({ width, height, count: 1, label });
      }
    }

    buckets.sort((a, b) => b.count - a.count);
    const mostCommon = buckets[0] || { width: 595.28, height: 841.89, count: 0, label: 'A4 Portrait' };

    return {
      totalPages,
      uniqueSizeCount: buckets.length,
      hasMixedSizes: buckets.length > 1,
      hasMixedOrientations: hasPortrait && hasLandscape,
      pageDetails,
      mostCommonSize: mostCommon,
      largestSize: { width: largest.width, height: largest.height, label: largest.label },
      smallestSize: { width: smallest.width, height: smallest.height, label: smallest.label },
    };
  }

  getPagesMeta(): PageMetadata[] {
    return this.pagesMeta;
  }

  getPageMeta(index: number): PageMetadata | undefined {
    return this.pagesMeta[index];
  }

  getPageCount(): number {
    return this.pagesMeta.length;
  }

  getExtractedTexts(pageIndex: number): ExtractedTextItem[] {
    return this.extractedTexts.get(pageIndex) || [];
  }

  getOriginalBytes(): ArrayBuffer | null {
    return this.pdfBytes;
  }

  getFileName(): string {
    return this.fileName;
  }
}
