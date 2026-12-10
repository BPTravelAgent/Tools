import { ICONS } from './icons';
import { PDFManager } from './pdfManager';
import {
  AnnotationManager,
  computeEffectiveHighlightColor,
  computeHighlightBorderColor,
} from './annotationManager';
import { TrueEditManager } from './trueEditManager';
import { computeSmartTextMask, computeFallbackTightMask, type SmartMaskResult } from './smartMask';
import { ExportEngine } from './exportEngine';
import { fontManager, createSearchableFontPicker } from './fontManager';
import { PageSizeNormalizerModal } from './pageSizeNormalizer';
import { ExportCompressStudioModal } from './exportCompressStudio';
import { MultiMergeStudioModal } from './multiMergeStudio';
import { getAssetUrl } from './utils';
import confetti from 'canvas-confetti';
import type {
  EditorMode,
  ToolType,
  ShapeType,
  Annotation,
  TextAnnotation,
  ShapeAnnotation,
  ImageAnnotation,
  FreehandAnnotation,
  HighlightAnnotation,
  HighlightVariant,
  ExtractedTextItem,
  RichTextSpan,
  TrueEditTextChange,
} from './types';

const HIGHLIGHT_SWATCHES: Array<{ hex: string; name: string }> = [
  { hex: '#FDE047', name: 'Neon Yellow' },
  { hex: '#FEF08A', name: 'Pastel Lemon' },
  { hex: '#FACC15', name: 'Amber Gold' },
  { hex: '#FDBA74', name: 'Warm Orange' },
  { hex: '#FCA5A5', name: 'Coral Red' },
  { hex: '#FB7185', name: 'Rose Red' },
  { hex: '#F9A8D4', name: 'Neon Pink' },
  { hex: '#F472B6', name: 'Hot Pink' },
  { hex: '#D8B4FE', name: 'Soft Purple' },
  { hex: '#A78BFA', name: 'Violet' },
  { hex: '#7DD3FC', name: 'Sky Cyan' },
  { hex: '#60A5FA', name: 'Electric Blue' },
  { hex: '#86EFAC', name: 'Mint Green' },
  { hex: '#4ADE80', name: 'Lime Green' },
  { hex: '#5EEAD4', name: 'Teal Aqua' },
];

// Helper to normalize any color string (hex, rgb) to lowercase hex
function normalizeColorToHex(col: string): string {
  if (!col) return '#000000';
  col = col.trim().toLowerCase();
  if (col.startsWith('#')) {
    if (col.length === 4) {
      return `#${col[1]}${col[1]}${col[2]}${col[2]}${col[3]}${col[3]}`;
    }
    return col;
  }
  const match = col.match(/\d+/g);
  if (match && match.length >= 3) {
    const r = parseInt(match[0], 10).toString(16).padStart(2, '0');
    const g = parseInt(match[1], 10).toString(16).padStart(2, '0');
    const b = parseInt(match[2], 10).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }
  return '#000000';
}

// Parse rich contenteditable DOM tree into plain text and individual styled spans
function serializeRichContent(
  container: HTMLElement,
  defaultFont: string,
  defaultSize: number,
  defaultColor: string,
  defaultBold: boolean,
  defaultItalic: boolean
): { plainText: string; spans: RichTextSpan[] } {
  const spans: RichTextSpan[] = [];
  let plainText = '';

  function walk(node: Node, currentStyle: { fontFamily: string; fontSize: number; color: string; bold: boolean; italic: boolean }) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || '';
      if (text.length > 0) {
        plainText += text;
        spans.push({
          text,
          ...currentStyle,
        });
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (tag === 'br') {
        plainText += '\n';
        spans.push({
          text: '\n',
          ...currentStyle,
        });
        return;
      }

      const style = { ...currentStyle };
      if (tag === 'b' || tag === 'strong' || el.style.fontWeight === 'bold' || parseInt(el.style.fontWeight, 10) >= 600) {
        style.bold = true;
      } else if (el.style.fontWeight === 'normal' || parseInt(el.style.fontWeight, 10) === 400) {
        style.bold = false;
      }

      if (tag === 'i' || tag === 'em' || el.style.fontStyle === 'italic') {
        style.italic = true;
      } else if (el.style.fontStyle === 'normal') {
        style.italic = false;
      }

      if (el.style.color) {
        style.color = normalizeColorToHex(el.style.color);
      }

      if (el.style.fontSize) {
        const parsed = parseInt(el.style.fontSize, 10);
        if (!isNaN(parsed) && parsed > 0) style.fontSize = parsed;
      }

      if (el.style.fontFamily) {
        style.fontFamily = el.style.fontFamily.replace(/['"]/g, '');
      }

      const isBlock = (tag === 'div' || tag === 'p') && el !== container;
      if (isBlock && plainText.length > 0 && !plainText.endsWith('\n')) {
        plainText += '\n';
        spans.push({ text: '\n', ...style });
      }

      for (let i = 0; i < el.childNodes.length; i++) {
        walk(el.childNodes[i], style);
      }
    }
  }

  const baseStyle = {
    fontFamily: defaultFont,
    fontSize: defaultSize,
    color: defaultColor,
    bold: defaultBold,
    italic: defaultItalic,
  };

  for (let i = 0; i < container.childNodes.length; i++) {
    walk(container.childNodes[i], baseStyle);
  }

  // Merge adjacent spans with identical formatting
  const merged: RichTextSpan[] = [];
  for (const s of spans) {
    if (s.text === '') continue;
    const last = merged[merged.length - 1];
    if (
      last &&
      last.text !== '\n' &&
      s.text !== '\n' &&
      last.color === s.color &&
      last.fontFamily === s.fontFamily &&
      last.fontSize === s.fontSize &&
      last.bold === s.bold &&
      last.italic === s.italic
    ) {
      last.text += s.text;
    } else {
      merged.push({ ...s });
    }
  }

  return { plainText, spans: merged };
}

export class PDFEditorUI {
  private pdfManager: PDFManager;
  private annotationManager: AnnotationManager;
  private trueEditManager: TrueEditManager;

  private currentMode: EditorMode = 'annotate';
  private currentTool: ToolType = 'select';
  private currentScale: number = 1.0;
  private activePageIndex: number = 0;
  private isDrawingFreehand: boolean = false;
  private isDrawingHighlight: boolean = false;
  private activeDrawingPageIndex: number = -1;
  private highlightDragStart: { x: number; y: number } | null = null;
  private suppressSubmenuRebuild: boolean = false;
  private currentFreehandPoints: { x: number; y: number }[] = [];
  private activeCropState: { pageIndex: number; x: number; y: number; width: number; height: number } | null = null;
  private editingAnnotationId: string | null = null;

  // Document size and advanced operations state
  private currentFileSize: number = 0;
  private draggedThumbnailIndex: number | null = null;
  private pageSizeModal!: PageSizeNormalizerModal;
  private exportCompressModal!: ExportCompressStudioModal;
  private multiMergeModal!: MultiMergeStudioModal;
  private preNormalizeSnapshot: { bytes: Uint8Array; fileName: string; activePageIndex: number } | null = null;
  private dismissedMixedBannerForSession: boolean = false;
  private activeToastTimer: any = null;
  private renderSessionId: number = 0;
  private thumbSessionId: number = 0;

  // Cached DOM elements
  private root: HTMLElement;
  private previewPagesContainer!: HTMLElement;
  private layersContainer!: HTMLElement;
  private subMenuContainer!: HTMLElement;
  private uploaderContainer!: HTMLElement;
  private pagesWrapper!: HTMLElement;

  constructor(
    rootId: string,
    pdfManager: PDFManager,
    annotationManager: AnnotationManager,
    trueEditManager: TrueEditManager
  ) {
    const el = document.getElementById(rootId);
    if (!el) throw new Error(`Root element #${rootId} not found`);
    this.root = el;
    this.pdfManager = pdfManager;
    this.annotationManager = annotationManager;
    this.trueEditManager = trueEditManager;

    fontManager.init().catch((err) => console.warn('fontManager init error:', err));

    this.initLayout();
    this.initPageSizeModal();
    this.initExportAndMergeStudios();
    this.setupEventListeners();
  }

  private initLayout() {
    this.root.innerHTML = `
      <div class="ilovepdf-app">
        <!-- Top Navigation Bar -->
        <header class="app-header">
          <div class="header-left">
            <a href="../../index.html" id="btnBackToPortal" class="btn btn-outline btn-portal" title="Back to Main Portal" style="text-decoration: none; display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; font-size: 13px; font-weight: 600; color: #1e7829; border: 1.5px solid rgba(30, 120, 41, 0.25); background: #f4fcf6; border-radius: 6px;">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
              Main Portal
            </a>
            <div class="brand">
              ${ICONS.logo}
            </div>
          </div>
          <div class="header-right">
            <!-- Live File Size Badge -->
            <div id="fileSizeBadge" class="file-size-badge" title="Document Size in KB / MB" style="display: none; align-items: center; gap: 5px; font-size: 12px; font-weight: 600; padding: 5px 9px; border-radius: 6px; background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1;">
              <span>📄</span>
              <span id="fileSizeText">0 KB</span>
            </div>

            <!-- Multi-PDF Merge & Organizer Button -->
            <button id="btnHeaderMergePDF" class="btn btn-outline" title="Merge multiple PDFs & organize pages" style="display: inline-flex; align-items: center; gap: 6px;">
              ${ICONS.mergeMulti}
              <span>Merge PDFs</span>
            </button>

            <!-- Compress PDF Button -->
            <button id="btnHeaderCompress" class="btn btn-outline" title="Compress PDF & control file size (KB / MB)" style="display: none; align-items: center; gap: 6px;">
              ${ICONS.compress}
              <span>Compress &amp; Size</span>
            </button>

            <!-- Save as Images Button -->
            <button id="btnHeaderExportImages" class="btn btn-outline" title="Save selected or all pages as PNG/JPG or ZIP" style="display: none; align-items: center; gap: 6px;">
              ${ICONS.image}
              <span>Save as Images</span>
            </button>

            <button id="btnHeaderOpenPDF" class="btn btn-outline btn-open-doc" title="Open another PDF document (clears previous document edits)" style="display: inline-flex; align-items: center; gap: 6px;">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/></svg>
              <span>Open PDF</span>
            </button>
            <button id="btnHeaderImagesToPdf" class="btn btn-outline" title="Create a new PDF from one or more images" style="display: inline-flex; align-items: center; gap: 6px;">
              ${ICONS.image}
              <span>Images to PDF</span>
            </button>
            <button id="btnLoadSample" class="btn btn-outline" title="Try editing with preloaded sample PDF">
              Try Sample PDF
            </button>
            <button id="btnSavePDF" class="btn btn-primary btn-save" title="Save, Compress & Download PDF">
              ${ICONS.download} Save / Download
            </button>
          </div>
        </header>

        <!-- Main Workspace Area -->
        <div class="app-body">
          <!-- Left Thumbnails Sidebar -->
          <aside class="sidebar-thumbnails" id="sidebarThumbnails">
            <div class="thumbnails-header">
              <span>Pages</span>
              <div style="display: flex; align-items: center; gap: 4px;">
                <button id="btnSidebarNormalizePages" class="btn-icon" title="Unify & Resize Page Sizes">
                  ${ICONS.pageSize}
                </button>
                <button id="btnSidebarMergePDF" class="btn-icon" title="Merge multiple PDFs & organize pages">
                  ${ICONS.mergeMulti}
                </button>
                <button id="btnAddBlankPage" class="btn-icon" title="Add blank page">
                  ${ICONS.plus}
                </button>
                <button id="btnAddImagePage" class="btn-icon" title="Add Image as New Page">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                </button>
              </div>
            </div>
            <div class="thumbnails-list" id="thumbnailsList"></div>
            <div class="thumbnails-toggle" id="thumbnailsToggle" title="Toggle page previews">
              ${ICONS.chevronLeft}
            </div>
          </aside>

          <!-- Center Workspace -->
          <main class="main-workarea" id="mainWorkarea">
            <!-- Top Toolbar Ribbon -->
            <div class="toolbar-ribbon" id="toolbarRibbon">
              <!-- Mode Switcher (Annotate vs TrueEdit Pro) -->
              <div class="mode-switcher-container">
                <div class="mode-toggle" id="modeToggle">
                  <button class="mode-btn active" data-mode="annotate" title="Standard Annotations mode">
                    ${ICONS.annotateMode} Annotate
                  </button>
                  <button class="mode-btn mode-pro" data-mode="trueedit" title="Edit existing text directly in the PDF">
                    ${ICONS.editMode} Edit ${ICONS.crown}
                  </button>
                </div>
              </div>

              <div class="toolbar-divider"></div>

              <!-- Main Tools -->
              <div class="tool-group" id="mainToolGroup">
                <button class="tool-btn" data-tool="hand" title="Pan / Hand tool">
                  ${ICONS.hand}
                </button>
                <button class="tool-btn active" data-tool="select" title="Select / Move elements">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 3 7 18 3-7 7-3z"/></svg>
                </button>
                <button class="tool-btn" data-tool="text" title="Add new text">
                  ${ICONS.text}
                </button>
                <button class="tool-btn" data-tool="img" id="btnUploadImage" title="Insert image or stamp">
                  ${ICONS.image}
                </button>
                <button class="tool-btn" data-tool="freehand" title="Freehand drawing / Signature">
                  ${ICONS.freehand}
                </button>
                <div class="dropdown-wrapper">
                  <button class="tool-btn tool-btn-highlight" data-tool="highlight" id="btnHighlightDropdown" title="Highlighter Studio Pro (Text, Box, Circle, Pen, Line)">
                    ${ICONS.highlighter}
                    <span class="hl-btn-swatch" id="hlToolbarSwatch" style="background: #FDE047;"></span>
                    <span class="hl-caret" id="btnHighlightCaret" title="Choose Highlighter Mode">${ICONS.chevronDown}</span>
                  </button>
                  <div class="highlight-menu" id="highlightMenu">
                    <div class="hl-menu-header">Highlighter Studio</div>
                    <div class="hl-mode-option" data-hl-mode="text">✨ Smart Text Snap <small>Auto-align to text lines</small></div>
                    <div class="hl-mode-option active" data-hl-mode="box">▭ Highlight Box <small>Translucent rectangle</small></div>
                    <div class="hl-mode-option" data-hl-mode="circle">◯ Circle / Oval <small>Encircle items &amp; figures</small></div>
                    <div class="hl-mode-option" data-hl-mode="pen">🖍️ Marker Pen <small>Freehand · Shift = straight</small></div>
                    <div class="hl-mode-option" data-hl-mode="underline">▁ Straight Line / Bar <small>Horizontal marker strip</small></div>
                  </div>
                </div>
                <div class="dropdown-wrapper">
                  <button class="tool-btn" data-tool="shapes" id="btnShapesDropdown" title="Add shapes and symbols">
                    ${ICONS.shapes} ${ICONS.chevronDown}
                  </button>
                  <div class="shapes-menu" id="shapesMenu">
                    <div class="shape-option" data-shape="rectangle">Rectangle</div>
                    <div class="shape-option" data-shape="ellipse">Circle / Ellipse</div>
                    <div class="shape-option" data-shape="line">Line</div>
                    <div class="shape-option" data-shape="arrow">Arrow</div>
                    <div class="shape-divider"></div>
                    <div class="shape-option" data-shape="check">Checkmark (✓)</div>
                    <div class="shape-option" data-shape="cross">Cross (✕)</div>
                  </div>
                </div>
                <button class="tool-btn" data-tool="eraser" title="Eraser (Click any text, drawing, or element to erase)">
                  ${ICONS.eraser}
                </button>
                <button class="tool-btn" data-tool="whiteout" title="Whiteout / Redact section">
                  ${ICONS.whiteout}
                </button>
                <button class="tool-btn" data-tool="snip" id="btnSnipArea" title="Snip & Clone (Photoshop-style: Drag to capture any area/image on PDF and paste/move anywhere)">
                  ${ICONS.snip}
                </button>
                <button class="tool-btn" data-tool="crop" id="btnToolCrop" title="Crop Page (Trim margins, crop to box, or auto-trim borders)">
                  ${ICONS.crop}
                </button>
                <div class="dropdown-wrapper">
                  <button class="tool-btn" id="btnRotateDropdown" title="Rotate Page / Document">
                    ${ICONS.rotateCw} ${ICONS.chevronDown}
                  </button>
                  <div class="rotate-menu" id="rotateMenu">
                    <div class="rotate-option" data-rotate="cw-page">${ICONS.rotateCw} Rotate Page Right (90°)</div>
                    <div class="rotate-option" data-rotate="ccw-page">${ICONS.rotateCcw} Rotate Page Left (90°)</div>
                    <div class="rotate-option" data-rotate="180-page">⟲ Rotate Page 180°</div>
                    <div class="shape-divider"></div>
                    <div class="rotate-option" data-rotate="cw-all">${ICONS.rotateCw} Rotate All Pages Right (90°)</div>
                    <div class="rotate-option" data-rotate="ccw-all">${ICONS.rotateCcw} Rotate All Pages Left (90°)</div>
                  </div>
                </div>
                <button class="tool-btn" id="btnNormalizePages" title="Unify & Resize Page Sizes (Make all pages the same layout & size)">
                  ${ICONS.pageSize}
                  <span class="mixed-size-dot hidden" id="mixedSizeDot"></span>
                </button>
              </div>

              <div class="toolbar-divider"></div>

              <!-- Undo / Redo -->
              <div class="tool-group">
                <button class="tool-btn btn-history" id="btnUndo" title="Undo (Ctrl+Z)">
                  ${ICONS.undo}
                </button>
                <button class="tool-btn btn-history" id="btnRedo" title="Redo (Ctrl+Y)">
                  ${ICONS.redo}
                </button>
              </div>
            </div>

            <!-- Submenu Context Toolbar (Property Bar) -->
            <div class="submenu-ribbon" id="submenuRibbon">
              <div class="submenu-content" id="submenuContent">
                <!-- Dynamically populated based on active tool / selected element -->
              </div>
            </div>

            <!-- Floating Toast Notification -->
            <div class="editor-toast hidden" id="editorToast"></div>

            <!-- Scrollable Pages Viewport -->
            <div class="viewport-scroller" id="viewportScroller">
              <!-- Empty State / Uploader Screen -->
              <div class="uploader-screen" id="uploaderScreen">
                <div class="uploader-card">
                  <h1 class="uploader-title">PDF Editor</h1>
                  <p class="uploader-subtitle">
                    Edit PDF documents with professional tools. Add text, images, shapes, crop margins, rotate pages, or 
                    use <strong>TrueEdit™ Pro</strong> to modify existing text directly!
                  </p>
                  
                  <div class="uploader-dropzone" id="uploaderDropzone">
                    <input type="file" id="pdfFileInput" accept="application/pdf,image/*" multiple style="display:none;" />
                    <div style="display: flex; gap: 12px; justify-content: center; flex-wrap: wrap;">
                      <button class="btn btn-crimson btn-large" id="btnSelectFile">
                        ${ICONS.upload} Select PDF file
                      </button>
                      <button class="btn btn-large btn-merge-multi" id="btnSelectMergeMulti">
                        ${ICONS.mergeMulti} Merge PDFs
                      </button>
                      <button class="btn btn-large btn-images-to-pdf" id="btnSelectImages">
                        ${ICONS.image} Images to PDF
                      </button>
                    </div>
                    <div class="drop-text">or drop PDF or Images (JPG, PNG, WebP) here</div>
                    <button class="btn btn-link" id="btnSampleInside">
                      Or click here to test with Sample Document
                    </button>
                  </div>
                </div>
              </div>

              <!-- Active Document Pages Container -->
              <div class="document-pages-wrapper hidden" id="documentPagesWrapper"></div>
            </div>

            <!-- Floating Viewbar / Zoom Controls -->
            <div class="floating-viewbar" id="floatingViewbar">
              <button class="viewbar-btn" id="btnPrevPage" title="Previous page">
                ${ICONS.chevronLeft}
              </button>
              <span class="viewbar-page-info" id="viewbarPageInfo">Page 1 of 1</span>
              <button class="viewbar-btn" id="btnNextPage" title="Next page">
                ${ICONS.chevronRight}
              </button>
              <div class="viewbar-sep"></div>
              <button class="viewbar-btn" id="btnViewbarMoveUp" title="Move page up (earlier in document)">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"/></svg>
              </button>
              <button class="viewbar-btn" id="btnViewbarMoveDown" title="Move page down (later in document)">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
              </button>
              <div class="viewbar-sep"></div>
              <button class="viewbar-btn" id="btnZoomOut" title="Zoom out">
                ${ICONS.zoomOut}
              </button>
              <span class="viewbar-zoom-text" id="viewbarZoomText">100%</span>
              <button class="viewbar-btn" id="btnZoomIn" title="Zoom in">
                ${ICONS.zoomIn}
              </button>
              <button class="viewbar-btn" id="btnFitWidth" title="Fit to width">
                ${ICONS.fitWidth}
              </button>
              <button class="viewbar-btn" id="btnFitPage" title="Fit to page">
                ${ICONS.fitPage}
              </button>
              <div class="viewbar-sep"></div>
              <button class="viewbar-btn" id="btnViewbarRotateLeft" title="Rotate Current Page Left (90°)">
                ${ICONS.rotateCcw}
              </button>
              <button class="viewbar-btn" id="btnViewbarRotateRight" title="Rotate Current Page Right (90°)">
                ${ICONS.rotateCw}
              </button>
            </div>
          </main>

          <!-- Right Sidebar (Layers / Elements & TrueEdit Diffs) -->
          <aside class="sidebar-layers" id="sidebarLayers">
            <div class="layers-header">
              <span id="layersPanelTitle">Elements</span>
              <button class="btn-text-danger" id="btnRemoveAllLayers">Remove all</button>
            </div>
            <div class="layers-list" id="layersList"></div>
            <div class="layers-empty-info" id="layersEmptyInfo">
              Use the toolbar to modify or add text, upload images, and annotate with ease.
            </div>
          </aside>
        </div>

        <!-- Hidden input for image uploads -->
        <input type="file" id="imageFileInput" accept="image/*" style="display:none;" />
        <input type="file" id="imagesToPdfInput" accept="image/*" multiple style="display:none;" />
        <input type="file" id="addImagePageInput" accept="image/*" multiple style="display:none;" />

        <!-- Processing Modal -->
        <div class="modal-backdrop hidden" id="processingModal">
          <div class="modal-card">
            <div class="modal-spinner"></div>
            <h2 class="modal-title" id="processingTitle">Editing PDF...</h2>
            <p class="modal-desc" id="processingDesc">
              Do not close your browser. Wait until your changes are compiled into the PDF.
            </p>
            <div class="progress-bar-container">
              <div class="progress-bar-fill" id="progressBarFill" style="width: 0%"></div>
            </div>
          </div>
        </div>

        <!-- Export Pages to Image Modal (With Compression & Size Control) -->
        <div class="modal-backdrop hidden" id="exportImagesModal">
          <div class="modal-card modal-card-wide">
            <div class="modal-header-custom">
              <div style="display:flex; align-items:center; gap:8px;">
                <span style="font-size:20px;">🖼️</span>
                <h2 class="modal-title" style="margin:0; font-size:18px;">Export & Compress Page Images</h2>
              </div>
              <button class="modal-close-btn" id="btnCloseExportImagesModal">&times;</button>
            </div>
            <div class="modal-body-custom">
              <!-- Live Estimated Size Banner -->
              <div class="current-size-banner" style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px; padding:10px 14px; background:#f8fafc; border:1.5px solid #e2e8f0; border-radius:8px;">
                <div>
                  <span style="font-size:11px; font-weight:600; color:#64748b; text-transform:uppercase; letter-spacing:0.5px; display:block;">Estimated Image File Size:</span>
                  <strong id="exportImgEstSizeBadge" style="font-size:17px; color:#0f172a;">~400 KB per page</strong>
                </div>
                <div id="exportImgCompressionPill" style="font-size:12px; font-weight:700; padding:4px 10px; border-radius:12px; background:#dcfce7; color:#15803d;">
                  📄 Balanced Compression
                </div>
              </div>

              <!-- Quick Compression Presets -->
              <div class="merge-option-group" style="margin-bottom:14px;">
                <label class="merge-label">⚡ Compression & File Size Presets:</label>
                <div class="img-presets-grid" style="display:grid; grid-template-columns: repeat(3, 1fr); gap:10px;">
                  <button type="button" class="img-preset-btn" data-preset="small">
                    <span class="preset-name">⚡ Small File (&lt; 300 KB)</span>
                    <span class="preset-sub">WhatsApp / Email (Max Comp.)</span>
                  </button>
                  <button type="button" class="img-preset-btn active" data-preset="balanced">
                    <span class="preset-name">📄 Balanced (~600 KB)</span>
                    <span class="preset-sub">Crisp Text (Recommended)</span>
                  </button>
                  <button type="button" class="img-preset-btn" data-preset="high">
                    <span class="preset-name">💎 High Res (~1.5 MB+)</span>
                    <span class="preset-sub">Print & Archive Quality</span>
                  </button>
                </div>
              </div>

              <!-- Format & Resolution Grid -->
              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px; margin-bottom:14px;">
                <div class="merge-option-group">
                  <label class="merge-label">Format:</label>
                  <div style="display:flex; gap:6px;">
                    <label class="radio-card" style="flex:1; padding:6px 8px; font-size:12px;">
                      <input type="radio" name="exportImgFormat" value="jpeg" checked />
                      <span>JPEG (Small)</span>
                    </label>
                    <label class="radio-card" style="flex:1; padding:6px 8px; font-size:12px;">
                      <input type="radio" name="exportImgFormat" value="webp" />
                      <span>WebP</span>
                    </label>
                    <label class="radio-card" style="flex:1; padding:6px 8px; font-size:12px;">
                      <input type="radio" name="exportImgFormat" value="png" />
                      <span>PNG</span>
                    </label>
                  </div>
                </div>

                <div class="merge-option-group">
                  <label class="merge-label">Resolution / Scale (MB Size Control):</label>
                  <select id="exportImgDpiSelect" class="custom-select" style="width:100%; padding:7px 10px; border-radius:6px; border:1.5px solid #cbd5e1; font-size:13px; outline:none; background:#fff; cursor:pointer;">
                    <option value="0.75">0.75x (Ultra Low MB - Draft/Scanned)</option>
                    <option value="1.0">1.0x (Standard Web - Low MB)</option>
                    <option value="1.5" selected>1.5x (Sharp Reading - Balanced MB)</option>
                    <option value="2.0">2.0x (Ultra HD 300 DPI - High MB)</option>
                  </select>
                </div>
              </div>

              <!-- Quality / Compression Slider (For JPEG & WebP) -->
              <div class="merge-option-group" id="imgQualitySliderGroup" style="margin-bottom:14px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                  <label class="merge-label" style="margin-bottom:0; font-size:12px;">Compression & Quality Slider (MB Control):</label>
                  <span id="imgQualityValueText" style="font-size:13px; font-weight:700; color:#E5322D;">75% Quality</span>
                </div>
                <input type="range" id="imgQualitySlider" min="15" max="100" value="75" step="5" style="width:100%; accent-color:#E5322D; cursor:pointer;" />
                <div style="display:flex; justify-content:space-between; font-size:11px; color:#94a3b8; margin-top:3px;">
                  <span>High Compression (Low KB)</span>
                  <span>Balanced (75%)</span>
                  <span>Maximum Quality (Higher MB)</span>
                </div>
              </div>

              <!-- Pages to Export -->
              <div class="merge-option-group">
                <label class="merge-label">Pages to Export:</label>
                <div class="radio-card-wrap">
                  <label class="radio-card">
                    <input type="radio" name="exportImgScope" value="current" checked />
                    <span>Current Page only (Page <span id="exportImgCurrentPage">1</span>)</span>
                  </label>
                  <label class="radio-card">
                    <input type="radio" name="exportImgScope" value="all" />
                    <span>All Pages (1 to <span id="exportImgTotalPages">1</span>)</span>
                  </label>
                  <label class="radio-card">
                    <input type="radio" name="exportImgScope" value="custom" />
                    <span>Custom Range:</span>
                  </label>
                  <input type="text" id="exportImgCustomRange" class="custom-range-input" placeholder="e.g. 1, 3 or 1-2" disabled />
                </div>
              </div>

              <div style="font-size:12px; color:#64748b; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:8px 12px; margin-top:14px;">
                💡 <em>Single page will download directly as an image. Multiple pages will be bundled into a ZIP archive.</em>
              </div>

              <!-- Export Image Progress -->
              <div id="exportImgProgressSection" class="hidden" style="margin-top:14px;">
                <div style="font-size:13px; font-weight:600; margin-bottom:8px; color:#1e293b;" id="exportImgStatusText">Rendering pages...</div>
                <div class="progress-bar-container">
                  <div class="progress-bar-fill" id="exportImgProgressBarFill" style="width: 0%"></div>
                </div>
              </div>
            </div>
            <div class="modal-footer-custom">
              <button type="button" class="btn btn-outline" id="btnCancelExportImages">Cancel</button>
              <button type="button" class="btn btn-crimson" id="btnStartExportImages">🖼️ Download Image(s)</button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Cache elements
    this.previewPagesContainer = document.getElementById('thumbnailsList')!;
    this.layersContainer = document.getElementById('layersList')!;
    this.subMenuContainer = document.getElementById('submenuContent')!;
    this.uploaderContainer = document.getElementById('uploaderScreen')!;
    this.pagesWrapper = document.getElementById('documentPagesWrapper')!;

    // Register manager update callbacks
    this.annotationManager.setOnChange(() => {
      this.renderCurrentPageAnnotations();
      this.renderLayersSidebar();
      if (!this.suppressSubmenuRebuild) {
        this.updateSubmenu();
      }
      this.syncHighlightModeIndicators();
    });

    this.trueEditManager.setOnChange(() => {
      this.renderTrueEditOverlays();
      this.renderLayersSidebar();
    });
  }

  private setupEventListeners() {
    // 1. File Uploading
    const fileInput = document.getElementById('pdfFileInput') as HTMLInputElement;
    const btnSelectFile = document.getElementById('btnSelectFile');
    btnSelectFile?.addEventListener('click', () => {
      fileInput.value = '';
      fileInput.click();
    });

    const btnHeaderOpenPDF = document.getElementById('btnHeaderOpenPDF');
    btnHeaderOpenPDF?.addEventListener('click', () => {
      fileInput.value = '';
      fileInput.click();
    });

    fileInput.addEventListener('change', async (e) => {
      const files = Array.from((e.target as HTMLInputElement).files || []);
      if (files.length === 0) return;
      const pdfFile = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
      if (pdfFile) {
        await this.handleFile(pdfFile);
      } else {
        const imageFiles = files.filter((f) => f.type.startsWith('image/'));
        if (imageFiles.length > 0) {
          await this.handleImagesToPDF(imageFiles);
        }
      }
    });

    // Images to PDF Buttons and Input
    const imagesToPdfInput = document.getElementById('imagesToPdfInput') as HTMLInputElement;
    document.getElementById('btnSelectImages')?.addEventListener('click', () => {
      imagesToPdfInput.value = '';
      imagesToPdfInput.click();
    });
    document.getElementById('btnHeaderImagesToPdf')?.addEventListener('click', () => {
      imagesToPdfInput.value = '';
      imagesToPdfInput.click();
    });
    imagesToPdfInput?.addEventListener('change', async (e) => {
      const files = Array.from((e.target as HTMLInputElement).files || []);
      if (files.length > 0) {
        await this.handleImagesToPDF(files);
      }
    });

    // Add Image as New Page
    const addImagePageInput = document.getElementById('addImagePageInput') as HTMLInputElement;
    document.getElementById('btnAddImagePage')?.addEventListener('click', () => {
      addImagePageInput.value = '';
      addImagePageInput.click();
    });
    addImagePageInput?.addEventListener('change', async (e) => {
      const files = Array.from((e.target as HTMLInputElement).files || []);
      if (files.length > 0) {
        await this.handleAddImagePages(files);
      }
    });

    // Drag and drop PDF or Images
    const dropzone = document.getElementById('uploaderDropzone');
    dropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
    dropzone?.addEventListener('dragleave', () => {
      dropzone.classList.remove('drag-over');
    });
    dropzone?.addEventListener('drop', async (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length === 0) return;
      const pdfFile = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
      if (pdfFile) {
        await this.handleFile(pdfFile);
      } else {
        const imageFiles = files.filter((f) => f.type.startsWith('image/'));
        if (imageFiles.length > 0) {
          await this.handleImagesToPDF(imageFiles);
        }
      }
    });

    // Back to portal button
    const backBtn = document.getElementById('btnBackToPortal');
    if (backBtn) {
      backBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const isDist = window.location.pathname.includes('/dist/');
        window.location.href = isDist ? '../../index.html' : '../index.html';
      });
    }

    // Sample PDF buttons
    const loadSample = async () => {
      try {
        const resp = await fetch(getAssetUrl('sample.pdf'));
        const buffer = await resp.arrayBuffer();
        await this.loadPDFBuffer(buffer, 'Sample_Business_Report.pdf');
      } catch (err) {
        console.error('Error loading sample PDF:', err);
        alert('Could not load sample PDF.');
      }
    };
    document.getElementById('btnLoadSample')?.addEventListener('click', loadSample);
    document.getElementById('btnSampleInside')?.addEventListener('click', loadSample);

    // Image Uploading
    const imgInput = document.getElementById('imageFileInput') as HTMLInputElement;
    document.getElementById('btnUploadImage')?.addEventListener('click', () => {
      imgInput.value = ''; // Reset file input so re-selecting same file works
      imgInput.click();
    });
    imgInput.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = () => {
          const rawDataUrl = reader.result as string;
          const img = new Image();
          img.onload = () => {
            const natW = img.naturalWidth || img.width || 300;
            const natH = img.naturalHeight || img.height || 300;

            // Normalize image to high-fidelity RGBA PNG via offscreen canvas
            // to ensure 100% compatibility across all browsers and pdf-lib export
            let cleanPngUrl = rawDataUrl;
            try {
              const offscreen = document.createElement('canvas');
              offscreen.width = natW;
              offscreen.height = natH;
              const ctx = offscreen.getContext('2d');
              if (ctx) {
                ctx.drawImage(img, 0, 0);
                cleanPngUrl = offscreen.toDataURL('image/png');
              }
            } catch (convErr) {
              console.warn('Canvas conversion fallback to raw data URL:', convErr);
            }

            // Target the currently visible page in the viewport
            const targetPage = this.getVisiblePageIndex();
            this.activePageIndex = targetPage;
            this.updateViewbar();

            // Center image horizontally on the currently active page
            const meta = this.pdfManager.getPageMeta(targetPage);
            const pageWidth = meta ? meta.width : 595;
            const defaultW = Math.min(260, Math.round(natW));
            const spawnX = Math.max(20, Math.round((pageWidth - defaultW) / 2));
            const spawnY = 80;

            this.annotationManager.addImage(
              targetPage,
              spawnX,
              spawnY,
              cleanPngUrl,
              natW,
              natH
            );
            this.setTool('select');
          };
          img.src = rawDataUrl;
        };
        reader.readAsDataURL(file);
      }
    });

    // 2. Mode Switching (Annotate vs TrueEdit Pro)
    const modeBtns = document.querySelectorAll('.mode-btn');
    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-mode') as EditorMode;
        this.setMode(mode);
      });
    });

    // 3. Tool Selection
    const toolBtns = document.querySelectorAll('.tool-btn[data-tool]');
    toolBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const tool = btn.getAttribute('data-tool') as ToolType;
        if (tool === 'shapes') {
          document.getElementById('highlightMenu')?.classList.remove('active');
          const menu = document.getElementById('shapesMenu');
          menu?.classList.toggle('active');
          return;
        }
        if (tool === 'highlight') {
          e.stopPropagation();
          document.getElementById('shapesMenu')?.classList.remove('active');
          const menu = document.getElementById('highlightMenu');
          const clickedCaret = !!(e.target as HTMLElement | null)?.closest('.hl-caret');
          if (clickedCaret || this.currentTool === 'highlight') {
            menu?.classList.toggle('active');
          } else {
            menu?.classList.remove('active');
          }
          if (this.currentTool !== 'highlight') {
            this.setTool('highlight');
          }
          return;
        }
        document.getElementById('shapesMenu')?.classList.remove('active');
        document.getElementById('highlightMenu')?.classList.remove('active');
        this.setTool(tool);
      });
    });

    // Highlighter mode dropdown selection
    document.querySelectorAll('.hl-mode-option').forEach((opt) => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const mode = opt.getAttribute('data-hl-mode') as HighlightVariant;
        if (mode) {
          this.annotationManager.currentHighlightVariant = mode;
        }
        document.getElementById('highlightMenu')?.classList.remove('active');
        this.setTool('highlight');
        this.syncHighlightModeIndicators();
      });
    });

    // Shapes dropdown selection
    const shapeOptions = document.querySelectorAll('.shape-option');
    shapeOptions.forEach((opt) => {
      opt.addEventListener('click', () => {
        const shape = opt.getAttribute('data-shape') as ShapeType;
        this.annotationManager.currentShapeType = shape;
        document.getElementById('shapesMenu')?.classList.remove('active');
        this.setTool('shapes');
        const targetPage = this.getVisiblePageIndex();
        this.activePageIndex = targetPage;
        this.updateViewbar();
        // Add shape to active visible page centered
        this.annotationManager.addShape(targetPage, 100, 150, shape);
        this.setTool('select');
      });
    });

    // Rotate dropdown toggle
    const btnRotateDropdown = document.getElementById('btnRotateDropdown');
    const rotateMenu = document.getElementById('rotateMenu');
    btnRotateDropdown?.addEventListener('click', (e) => {
      e.stopPropagation();
      rotateMenu?.classList.toggle('active');
    });

    // Rotate options selection
    const rotateOptions = document.querySelectorAll('.rotate-option');
    rotateOptions.forEach((opt) => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = opt.getAttribute('data-rotate');
        rotateMenu?.classList.remove('active');
        if (action === 'cw-page') {
          this.rotateCurrentPage(90);
        } else if (action === 'ccw-page') {
          this.rotateCurrentPage(-90);
        } else if (action === '180-page') {
          this.rotateCurrentPage(180);
        } else if (action === 'cw-all') {
          this.rotateAllPages(90);
        } else if (action === 'ccw-all') {
          this.rotateAllPages(-90);
        }
      });
    });

    // Viewbar quick rotate buttons
    document.getElementById('btnViewbarRotateLeft')?.addEventListener('click', () => {
      this.rotateCurrentPage(-90);
    });
    document.getElementById('btnViewbarRotateRight')?.addEventListener('click', () => {
      this.rotateCurrentPage(90);
    });

    // Close dropdown on outside click
    document.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.dropdown-wrapper')) {
        document.getElementById('shapesMenu')?.classList.remove('active');
        document.getElementById('rotateMenu')?.classList.remove('active');
        document.getElementById('highlightMenu')?.classList.remove('active');
      }
    });

    // Undo / Redo
    document.getElementById('btnUndo')?.addEventListener('click', () => {
      this.annotationManager.undo();
    });
    document.getElementById('btnRedo')?.addEventListener('click', () => {
      this.annotationManager.redo();
    });

    // Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      // Ignore if user is typing in an input or contenteditable
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isEditable = document.activeElement?.getAttribute('contenteditable') === 'true';
      if (activeTag === 'input' || activeTag === 'textarea' || isEditable) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.annotationManager.redo();
        else this.annotationManager.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.annotationManager.redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const copied = this.annotationManager.copySelectedAnnotation();
        if (copied) {
          e.preventDefault();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        const targetPage = this.getVisiblePageIndex();
        const pasted = this.annotationManager.pasteAnnotation(targetPage);
        if (pasted) {
          e.preventDefault();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        const selId = this.annotationManager.getSelectedId();
        if (selId) {
          e.preventDefault();
          this.annotationManager.duplicateAnnotation(selId);
        }
      } else if (e.key === 'Enter') {
        const sel = this.annotationManager.getSelectedAnnotation();
        if (sel && sel.type === 'text' && !this.editingAnnotationId) {
          e.preventDefault();
          this.startInlineAnnotationTextEdit(sel.id);
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        const selId = this.annotationManager.getSelectedId();
        if (selId) {
          e.preventDefault();
          this.annotationManager.deleteAnnotation(selId);
          return;
        }

        const selectedPatch = document.querySelector('.trueedit-modified-patch.selected') as HTMLElement | null;
        if (selectedPatch) {
          e.preventDefault();
          const changeId = selectedPatch.getAttribute('data-id');
          if (changeId) {
            const curChange = this.trueEditManager.getChange(changeId);
            const targetPageIdx = curChange ? curChange.pageIndex : this.activePageIndex;
            const item = this.pdfManager.getExtractedTexts(targetPageIdx).find((t) => t.id === changeId);
            if (item) {
              this.trueEditManager.startOrUpdateEdit(item, '', 'DM Sans', item.fontSize, '#000000', true);
            } else {
              const change = curChange || this.trueEditManager.getChange(changeId);
              if (change) {
                change.deleted = true;
                change.newText = '';
                change.spans = [];
                this.trueEditManager.notify();
              }
            }
          }
          return;
        }
      }
    });

    // 4. Viewbar Controls
    document.getElementById('btnPrevPage')?.addEventListener('click', () => {
      if (this.activePageIndex > 0) {
        this.scrollToPage(this.activePageIndex - 1);
      }
    });
    document.getElementById('btnNextPage')?.addEventListener('click', () => {
      if (this.activePageIndex < this.pdfManager.getPageCount() - 1) {
        this.scrollToPage(this.activePageIndex + 1);
      }
    });

    document.getElementById('btnZoomIn')?.addEventListener('click', () => {
      this.setScale(Math.min(2.5, this.currentScale + 0.25));
    });
    document.getElementById('btnZoomOut')?.addEventListener('click', () => {
      this.setScale(Math.max(0.5, this.currentScale - 0.25));
    });
    document.getElementById('btnFitWidth')?.addEventListener('click', () => {
      this.fitToWidth();
    });
    document.getElementById('btnFitPage')?.addEventListener('click', () => {
      this.fitToPage();
    });

    // Sidebar Toggle
    document.getElementById('thumbnailsToggle')?.addEventListener('click', () => {
      const sidebar = document.getElementById('sidebarThumbnails');
      sidebar?.classList.toggle('collapsed');
      const icon = document.getElementById('thumbnailsToggle');
      if (icon) {
        icon.innerHTML = sidebar?.classList.contains('collapsed')
          ? ICONS.chevronRight
          : ICONS.chevronLeft;
      }
    });

    // Add Blank Page
    document.getElementById('btnAddBlankPage')?.addEventListener('click', () => {
      const newIdx = this.pdfManager.addBlankPage(this.activePageIndex);
      this.renderDocumentPages();
      this.renderThumbnails();
      this.updateMixedSizeIndicators();
      this.updateSubmenu();
      this.scrollToPage(newIdx);
    });

    // Remove All Layers
    document.getElementById('btnRemoveAllLayers')?.addEventListener('click', () => {
      if (this.currentMode === 'annotate') {
        if (confirm('Are you sure you want to remove all annotations on this page?')) {
          this.annotationManager.clearAll(this.activePageIndex);
        }
      } else {
        if (confirm('Are you sure you want to revert all text edits on this page?')) {
          const changes = this.trueEditManager.getChangesForPage(this.activePageIndex);
          changes.forEach((c) => this.trueEditManager.revertChange(c.id));
        }
      }
    });

    // Save PDF
    document.getElementById('btnSavePDF')?.addEventListener('click', () => {
      this.handleExport();
    });

    // Viewport Scroll Tracker (keeps activePageIndex accurately in sync with user scrolling)
    const scroller = document.getElementById('viewportScroller');
    if (scroller) {
      let scrollTimer: any = null;
      scroller.addEventListener('scroll', () => {
        if (scrollTimer) clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          const scrollerRect = scroller.getBoundingClientRect();
          const targetY = scrollerRect.top + scrollerRect.height * 0.4;
          const pageCount = this.pdfManager.getPageCount();
          for (let p = 0; p < pageCount; p++) {
            const pageEl = document.getElementById(`pageContainer-${p}`);
            if (pageEl) {
              const rect = pageEl.getBoundingClientRect();
              if (rect.top <= targetY && rect.bottom >= targetY) {
                if (this.activePageIndex !== p) {
                  this.activePageIndex = p;
                  this.updateViewbar();
                  this.renderLayersSidebar();
                  if (!this.annotationManager.getSelectedAnnotation() && (this.currentTool === 'select' || this.currentTool === 'hand')) {
                    this.updateSubmenu();
                  }
                  document.querySelectorAll('.thumb-item').forEach((item, idx) => {
                    item.classList.toggle('active', idx === p);
                  });
                }
                break;
              }
            }
          }
        }, 80);
      }, { passive: true });
    }
    // Viewbar Move Page Up / Down
    document.getElementById('btnViewbarMoveUp')?.addEventListener('click', async () => {
      if (this.activePageIndex > 0) {
        await this.movePage(this.activePageIndex, this.activePageIndex - 1);
      }
    });

    document.getElementById('btnViewbarMoveDown')?.addEventListener('click', async () => {
      if (this.activePageIndex < this.pdfManager.getPageCount() - 1) {
        await this.movePage(this.activePageIndex, this.activePageIndex + 1);
      }
    });

    // Multi-PDF Merge & Page Organizer Studio
    const openMultiMerge = () => {
      void this.multiMergeModal.open();
    };
    document.getElementById('btnSelectMergeMulti')?.addEventListener('click', openMultiMerge);
    document.getElementById('btnHeaderMergePDF')?.addEventListener('click', openMultiMerge);
    document.getElementById('btnSidebarMergePDF')?.addEventListener('click', openMultiMerge);

    // Download & Compression Studio (Compress mode)
    document.getElementById('btnHeaderCompress')?.addEventListener('click', () => {
      if (this.pdfManager.getPageCount() === 0) {
        alert('Please open a PDF document first.');
        return;
      }
      this.exportCompressModal.open('compress');
    });

    // Export Images Modal
    document.getElementById('btnHeaderExportImages')?.addEventListener('click', () => {
      this.openExportImagesModal();
    });
    document.getElementById('btnCloseExportImagesModal')?.addEventListener('click', () => {
      document.getElementById('exportImagesModal')?.classList.add('hidden');
    });
    document.getElementById('btnCancelExportImages')?.addEventListener('click', () => {
      document.getElementById('exportImagesModal')?.classList.add('hidden');
    });

    // Image Compression Presets selection
    document.querySelectorAll('.img-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.img-preset-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const preset = btn.getAttribute('data-preset');
        const dpiSelect = document.getElementById('exportImgDpiSelect') as HTMLSelectElement | null;
        const slider = document.getElementById('imgQualitySlider') as HTMLInputElement | null;
        const valText = document.getElementById('imgQualityValueText');

        if (preset === 'small') {
          // Small File: JPEG, scale 1.0, quality 50%
          const jpegRadio = document.querySelector('input[name="exportImgFormat"][value="jpeg"]') as HTMLInputElement | null;
          if (jpegRadio) jpegRadio.checked = true;
          if (dpiSelect) dpiSelect.value = '1.0';
          if (slider) slider.value = '50';
          if (valText) valText.innerText = '50% Quality (High Comp.)';
        } else if (preset === 'balanced') {
          // Balanced: JPEG, scale 1.5, quality 75%
          const jpegRadio = document.querySelector('input[name="exportImgFormat"][value="jpeg"]') as HTMLInputElement | null;
          if (jpegRadio) jpegRadio.checked = true;
          if (dpiSelect) dpiSelect.value = '1.5';
          if (slider) slider.value = '75';
          if (valText) valText.innerText = '75% Quality (Balanced)';
        } else if (preset === 'high') {
          // High Res: JPEG, scale 2.0, quality 90%
          const jpegRadio = document.querySelector('input[name="exportImgFormat"][value="jpeg"]') as HTMLInputElement | null;
          if (jpegRadio) jpegRadio.checked = true;
          if (dpiSelect) dpiSelect.value = '2.0';
          if (slider) slider.value = '90';
          if (valText) valText.innerText = '90% Quality (Ultra HD)';
        }
        this.updateImageSizeEstimation();
      });
    });

    // Format radio changes
    document.querySelectorAll('input[name="exportImgFormat"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        this.updateImageSizeEstimation();
      });
    });

    // DPI Select change
    document.getElementById('exportImgDpiSelect')?.addEventListener('change', () => {
      this.updateImageSizeEstimation();
    });

    // Quality slider input
    const imgSlider = document.getElementById('imgQualitySlider') as HTMLInputElement | null;
    imgSlider?.addEventListener('input', () => {
      const val = imgSlider.value;
      const valText = document.getElementById('imgQualityValueText');
      if (valText) valText.innerText = `${val}% Quality`;
      // deselect presets when user manually slides
      document.querySelectorAll('.img-preset-btn').forEach((b) => b.classList.remove('active'));
      this.updateImageSizeEstimation();
    });

    document.querySelectorAll('input[name="exportImgScope"]').forEach((radio) => {
      radio.addEventListener('change', (e) => {
        const val = (e.target as HTMLInputElement).value;
        const customInput = document.getElementById('exportImgCustomRange') as HTMLInputElement;
        if (customInput) {
          customInput.disabled = val !== 'custom';
          if (val === 'custom') customInput.focus();
        }
      });
    });

    document.getElementById('btnStartExportImages')?.addEventListener('click', async () => {
      await this.executeExportImages();
    });

    // Normalize / Resize Page Sizes Modal Triggers
    const openNormModal = () => this.pageSizeModal.open();
    document.getElementById('btnNormalizePages')?.addEventListener('click', openNormModal);
    document.getElementById('btnSidebarNormalizePages')?.addEventListener('click', openNormModal);
  }

  private getVisiblePageIndex(): number {
    const scroller = document.getElementById('viewportScroller');
    if (!scroller) return this.activePageIndex;
    const scrollerRect = scroller.getBoundingClientRect();
    const targetY = scrollerRect.top + scrollerRect.height * 0.4;
    const pageCount = this.pdfManager.getPageCount();
    for (let p = 0; p < pageCount; p++) {
      const pageEl = document.getElementById(`pageContainer-${p}`);
      if (pageEl) {
        const rect = pageEl.getBoundingClientRect();
        if (rect.top <= targetY && rect.bottom >= targetY) {
          return p;
        }
      }
    }
    return this.activePageIndex;
  }

  public async handleFile(file: File) {
    const buffer = await file.arrayBuffer();
    await this.loadPDFBuffer(buffer, file.name);
  }

  async loadPDFBuffer(
    buffer: ArrayBuffer,
    fileName: string,
    options?: { preservePreNormalizeSnapshot?: boolean; restorePageIndex?: number }
  ) {
    try {
      this.showProcessingModal('Opening PDF...', 'Loading and parsing pages...');

      if (!options?.preservePreNormalizeSnapshot) {
        this.preNormalizeSnapshot = null;
        this.hideEditorToast();
      }
      this.dismissedMixedBannerForSession = false;

      // CRITICAL FIX: Reset all previous document edits, TrueEdit modifications, and annotations
      // so changes from previous PDF sessions never bleed into or overlap with the new document!
      this.trueEditManager.clearAll();
      this.annotationManager.clearAll();

      // Dismiss any open popovers or inline editors
      document.querySelectorAll('.trueedit-popover').forEach((el) => el.remove());
      document.querySelectorAll('.trueedit-inline-input').forEach((el) => el.remove());
      document.querySelectorAll('.font-picker-dropdown').forEach((el) => el.remove());

      const sourceByteSize = buffer.byteLength;
      await this.pdfManager.loadPDF(buffer, fileName);
      this.updateFileSizeBadge(this.pdfManager.getOriginalBytes()?.byteLength || sourceByteSize);
      this.hideProcessingModal();

      // Reset file input value so selecting the same file again triggers change event
      const fileInput = document.getElementById('pdfFileInput') as HTMLInputElement | null;
      if (fileInput) fileInput.value = '';

      // Show document area, hide empty uploader
      this.uploaderContainer.classList.add('hidden');
      this.pagesWrapper.classList.remove('hidden');

      const totalPages = this.pdfManager.getPageCount();
      this.activePageIndex =
        options?.restorePageIndex !== undefined
          ? Math.max(0, Math.min(options.restorePageIndex, Math.max(0, totalPages - 1)))
          : 0;
      await this.renderDocumentPages();
      await this.renderThumbnails();
      this.updateMixedSizeIndicators();
      this.updateViewbar();
      this.updateSubmenu();
      this.renderLayersSidebar();
      if (options?.restorePageIndex !== undefined && this.activePageIndex > 0) {
        this.scrollToPage(this.activePageIndex);
      }
    } catch (err) {
      this.hideProcessingModal();
      console.error('Failed to load PDF:', err);
      alert('Error loading PDF file: ' + (err as Error).message);
    }
  }

  private setMode(mode: EditorMode) {
    this.currentMode = mode;
    document.querySelectorAll('.mode-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-mode') === mode);
    });

    // In TrueEdit Pro mode, highlight text boxes for direct inline editing
    const body = document.querySelector('.ilovepdf-app');
    if (mode === 'trueedit') {
      body?.classList.add('mode-trueedit-active');
      this.setTool('select');
      document.getElementById('layersPanelTitle')!.textContent = 'TrueEdit™ Pro Edits';
    } else {
      body?.classList.remove('mode-trueedit-active');
      document.getElementById('layersPanelTitle')!.textContent = 'Elements';
    }

    this.renderTrueEditOverlays();
    this.renderLayersSidebar();
    this.updateSubmenu();
  }

  private setTool(tool: ToolType) {
    this.currentTool = tool;
    document.querySelectorAll('.tool-btn[data-tool]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tool') === tool);
    });

    const body = document.querySelector('.ilovepdf-app');
    body?.classList.toggle('tool-eraser-active', tool === 'eraser' || tool === 'whiteout');
    body?.classList.toggle('tool-snip-active', tool === 'snip');
    body?.classList.toggle('tool-freehand-active', tool === 'freehand');
    body?.classList.toggle('tool-highlight-active', tool === 'highlight');

    const scroller = document.getElementById('viewportScroller');
    if (scroller) {
      scroller.classList.remove('cursor-hand', 'cursor-text', 'cursor-crosshair');
      if (tool === 'hand') {
        scroller.classList.add('cursor-hand');
      } else if (tool === 'text') {
        scroller.classList.add('cursor-text');
      } else if (
        tool === 'freehand' ||
        tool === 'highlight' ||
        tool === 'eraser' ||
        tool === 'whiteout' ||
        tool === 'snip' ||
        tool === 'crop'
      ) {
        scroller.classList.add('cursor-crosshair');
      }
    }

    if (tool === 'crop') {
      this.renderCropOverlay(this.activePageIndex);
    } else {
      this.removeCropOverlay();
    }

    if (tool === 'highlight') {
      void this.pdfManager.ensurePageTextExtracted(this.activePageIndex);
    }

    this.syncHighlightModeIndicators();
    this.updateSubmenu();
  }

  private syncHighlightModeIndicators() {
    const mode = this.annotationManager.currentHighlightVariant;
    document.querySelectorAll('.hl-mode-option').forEach((opt) => {
      opt.classList.toggle('active', opt.getAttribute('data-hl-mode') === mode);
    });
    const swatch = document.getElementById('hlToolbarSwatch');
    if (swatch) {
      swatch.style.backgroundColor = computeEffectiveHighlightColor(
        this.annotationManager.currentHighlightColor,
        this.annotationManager.currentHighlightIntensity
      );
      swatch.style.opacity = Math.max(0.35, this.annotationManager.currentHighlightOpacity).toString();
    }
  }

  private async renderDocumentPages() {
    const sessionId = ++this.renderSessionId;
    this.pagesWrapper.innerHTML = '';
    const pagesMeta = this.pdfManager.getPagesMeta();
    const total = pagesMeta.length;
    if (total === 0) return;

    const fragment = document.createDocumentFragment();
    const pageEntries: Array<{
      index: number;
      canvas: HTMLCanvasElement;
      trueEditLayer: HTMLElement;
      annLayer: HTMLElement;
      freehandCanvas: HTMLCanvasElement;
    }> = [];

    // 1. Build all page wrappers synchronously with exact CSS dimensions so layout/scrollbars are instant
    for (let i = 0; i < total; i++) {
      const effSize = this.pdfManager.getEffectivePageSize(i);
      const cssWNum = Math.max(1, Math.floor(effSize.width * this.currentScale));
      const cssHNum = Math.max(1, Math.floor(effSize.height * this.currentScale));
      const cssWidth = `${cssWNum}px`;
      const cssHeight = `${cssHNum}px`;

      const pageContainer = document.createElement('div');
      pageContainer.className = 'pdf-page-container';
      pageContainer.id = `pageContainer-${i}`;
      pageContainer.setAttribute('data-page-index', i.toString());

      const canvas = document.createElement('canvas');
      canvas.className = 'pdf-canvas';
      canvas.id = `pdfCanvas-${i}`;
      canvas.style.width = cssWidth;
      canvas.style.height = cssHeight;

      const trueEditLayer = document.createElement('div');
      trueEditLayer.className = 'trueedit-layer';
      trueEditLayer.id = `trueEditLayer-${i}`;
      trueEditLayer.style.width = cssWidth;
      trueEditLayer.style.height = cssHeight;

      const annLayer = document.createElement('div');
      annLayer.className = 'annotation-layer';
      annLayer.id = `annLayer-${i}`;
      annLayer.style.width = cssWidth;
      annLayer.style.height = cssHeight;

      const freehandCanvas = document.createElement('canvas');
      freehandCanvas.className = 'freehand-canvas';
      freehandCanvas.id = `freehandCanvas-${i}`;
      freehandCanvas.style.width = cssWidth;
      freehandCanvas.style.height = cssHeight;
      freehandCanvas.width = cssWNum;
      freehandCanvas.height = cssHNum;

      pageContainer.appendChild(canvas);
      pageContainer.appendChild(trueEditLayer);
      pageContainer.appendChild(annLayer);
      pageContainer.appendChild(freehandCanvas);
      fragment.appendChild(pageContainer);

      this.setupPageInteraction(i, pageContainer, freehandCanvas);
      pageEntries.push({ index: i, canvas, trueEditLayer, annLayer, freehandCanvas });
    }

    this.pagesWrapper.appendChild(fragment);

    const renderSinglePage = async (entry: (typeof pageEntries)[number], extractTextToo: boolean) => {
      if (sessionId !== this.renderSessionId) return;
      await this.pdfManager.renderPageToCanvas(entry.index, entry.canvas, this.currentScale);
      if (sessionId !== this.renderSessionId) return;

      const cssWidth = entry.canvas.style.width || `${Math.floor(entry.canvas.width / (window.devicePixelRatio || 1))}px`;
      const cssHeight = entry.canvas.style.height || `${Math.floor(entry.canvas.height / (window.devicePixelRatio || 1))}px`;
      entry.trueEditLayer.style.width = cssWidth;
      entry.trueEditLayer.style.height = cssHeight;
      entry.annLayer.style.width = cssWidth;
      entry.annLayer.style.height = cssHeight;
      entry.freehandCanvas.style.width = cssWidth;
      entry.freehandCanvas.style.height = cssHeight;
      entry.freehandCanvas.width = parseInt(cssWidth, 10) || entry.canvas.width;
      entry.freehandCanvas.height = parseInt(cssHeight, 10) || entry.canvas.height;

      if (extractTextToo) {
        let pageTextItems = this.pdfManager.getExtractedTexts(entry.index);
        if (!pageTextItems || pageTextItems.length === 0) {
          pageTextItems = await this.pdfManager.ensurePageTextExtracted(entry.index);
        }
        if (this.currentMode === 'trueedit') {
          for (const tItem of pageTextItems) {
            if (!tItem.color) {
              tItem.color = this.sampleTextColorFromCanvas(
                entry.canvas,
                tItem.x,
                tItem.y,
                tItem.width,
                tItem.height
              );
            }
          }
        }
      }
    };

    // 2. Render visible priority pages immediately so editor is responsive right away
    const prioritySet = new Set<number>();
    const clampedActive = Math.max(0, Math.min(this.activePageIndex, total - 1));
    prioritySet.add(clampedActive);
    prioritySet.add(0);
    if (clampedActive + 1 < total) prioritySet.add(clampedActive + 1);

    await Promise.all(
      Array.from(prioritySet).map((idx) => renderSinglePage(pageEntries[idx], true))
    );
    if (sessionId !== this.renderSessionId) return;

    this.renderCurrentPageAnnotations();
    await this.renderTrueEditOverlays();

    // 3. Progressive viewport-prioritized rendering of remaining offscreen pages in background
    const remaining = new Set<number>();
    for (let i = 0; i < total; i++) {
      if (!prioritySet.has(i)) remaining.add(i);
    }
    if (remaining.size > 0) {
      void (async () => {
        while (remaining.size > 0) {
          if (sessionId !== this.renderSessionId) return;
          // Yield 100% worker bandwidth if user opened Export/Compress or Processing modal
          const expOpen = !document.getElementById('exportDownloadModal')?.classList.contains('hidden');
          const procOpen = !document.getElementById('processingModal')?.classList.contains('hidden');
          if (expOpen || procOpen) {
            await new Promise((r) => setTimeout(r, 150));
            continue;
          }
          // Pick pages closest to current visible scroll position first!
          const curVis = this.getVisiblePageIndex();
          const ordered = Array.from(remaining).sort((a, b) => Math.abs(a - curVis) - Math.abs(b - curVis));
          const batch = ordered.slice(0, 2);
          batch.forEach((idx) => remaining.delete(idx));
          await Promise.all(
            batch.map((idx) => renderSinglePage(pageEntries[idx], this.currentMode === 'trueedit'))
          );
          if (sessionId !== this.renderSessionId) return;
          if (this.currentMode === 'trueedit') {
            await this.renderTrueEditOverlays();
          }
          await new Promise((r) => setTimeout(r, 8));
        }
      })();
    }
  }

  private setupPageInteraction(pageIndex: number, pageContainer: HTMLElement, freehandCanvas: HTMLCanvasElement) {
    // 1. Click to add Text / Shape / Whiteout / Erase
    pageContainer.addEventListener('mousedown', (e) => {
      const target = e.target as HTMLElement;

      // Update active page index
      this.activePageIndex = pageIndex;
      this.updateViewbar();

      // Handle Eraser / Whiteout tool
      if (this.currentTool === 'eraser' || this.currentTool === 'whiteout') {
        // 1. If clicked an annotation item, erase it immediately!
        const annItem = target.closest('.annotation-item') as HTMLElement | null;
        if (annItem) {
          e.preventDefault();
          e.stopPropagation();
          const annId = annItem.getAttribute('data-id');
          if (annId) this.annotationManager.deleteAnnotation(annId);
          return;
        }

        // 2. If clicked an active TrueEdit modified text patch, erase it immediately!
        const modPatch = target.closest('.trueedit-modified-patch') as HTMLElement | null;
        if (modPatch) {
          e.preventDefault();
          e.stopPropagation();
          const changeId = modPatch.getAttribute('data-id');
          if (changeId) {
            const origItem = this.pdfManager.getExtractedTexts(pageIndex).find((t) => t.id === changeId);
            if (origItem) {
              this.trueEditManager.startOrUpdateEdit(origItem, '', 'DM Sans', origItem.fontSize, '#000000', true);
            } else {
              const curChange = this.trueEditManager.getChange(changeId);
              if (curChange) {
                curChange.deleted = true;
                curChange.newText = '';
                curChange.spans = [];
                this.trueEditManager.notify();
              }
            }
          }
          return;
        }

        // 3. If clicked an unmodified TrueEdit text hover box, erase it immediately!
        const hoverBox = target.closest('.trueedit-hover-box') as HTMLElement | null;
        if (hoverBox) {
          e.preventDefault();
          e.stopPropagation();
          const itemId = hoverBox.getAttribute('data-id');
          const item = this.pdfManager.getExtractedTexts(pageIndex).find((t) => t.id === itemId);
          if (item) {
            this.trueEditManager.startOrUpdateEdit(item, '', 'DM Sans', item.fontSize, '#000000', true);
          }
          return;
        }

        // 4. Click or drag on page canvas to whiteout an area
        const rect = pageContainer.getBoundingClientRect();
        const startX = (e.clientX - rect.left) / this.currentScale;
        const startY = (e.clientY - rect.top) / this.currentScale;

        const previewBox = document.createElement('div');
        previewBox.className = 'whiteout-drag-preview';
        previewBox.style.left = `${startX * this.currentScale}px`;
        previewBox.style.top = `${startY * this.currentScale}px`;
        previewBox.style.width = '0px';
        previewBox.style.height = '0px';
        pageContainer.appendChild(previewBox);

        let hasDragged = false;
        const onDragMove = (moveEv: MouseEvent) => {
          hasDragged = true;
          const curX = (moveEv.clientX - rect.left) / this.currentScale;
          const curY = (moveEv.clientY - rect.top) / this.currentScale;
          const left = Math.min(startX, curX);
          const top = Math.min(startY, curY);
          const width = Math.abs(curX - startX);
          const height = Math.abs(curY - startY);

          previewBox.style.left = `${left * this.currentScale}px`;
          previewBox.style.top = `${top * this.currentScale}px`;
          previewBox.style.width = `${width * this.currentScale}px`;
          previewBox.style.height = `${height * this.currentScale}px`;
        };

        const onDragUp = (upEv: MouseEvent) => {
          window.removeEventListener('mousemove', onDragMove);
          window.removeEventListener('mouseup', onDragUp);
          document.querySelectorAll('.whiteout-drag-preview').forEach((p) => p.remove());

          const endX = (upEv.clientX - rect.left) / this.currentScale;
          const endY = (upEv.clientY - rect.top) / this.currentScale;
          const finalLeft = Math.min(startX, endX);
          const finalTop = Math.min(startY, endY);
          const finalWidth = Math.abs(endX - startX);
          const finalHeight = Math.abs(endY - startY);

          const eraseW = (hasDragged && finalWidth > 8) ? finalWidth : 120;
          const eraseH = (hasDragged && finalHeight > 8) ? finalHeight : 26;
          const eraseX = (hasDragged && finalWidth > 8) ? finalLeft : startX;
          const eraseY = (hasDragged && finalHeight > 8) ? finalTop : startY;

          // 1. Mark all original text items inside this erased rectangle as deleted in TrueEdit
          const pageTexts = this.pdfManager.getExtractedTexts(pageIndex);
          for (const txt of pageTexts) {
            const overlapX = txt.x < eraseX + eraseW && txt.x + txt.width > eraseX;
            const overlapY = txt.y < eraseY + eraseH && txt.y + txt.height > eraseY;
            if (overlapX && overlapY) {
              this.trueEditManager.startOrUpdateEdit(txt, '', 'DM Sans', txt.fontSize, '#000000', true);
            }
          }

          // 2. If using eraser mode and an annotation was completely boxed inside the drag rectangle, erase it
          if (this.currentTool === 'eraser') {
            const pageAnns = this.annotationManager.getAnnotations(pageIndex);
            for (const a of pageAnns) {
              if (a.type === 'whiteout') continue;
              const fullyEnclosed =
                eraseX <= a.x &&
                eraseY <= a.y &&
                eraseX + eraseW >= a.x + a.width &&
                eraseY + eraseH >= a.y + a.height;
              if (fullyEnclosed) {
                this.annotationManager.deleteAnnotation(a.id);
              }
            }
          }

          // 3. Add clean solid whiteout covering the area
          this.annotationManager.addWhiteout(pageIndex, eraseX, eraseY, eraseW, eraseH);
          this.annotationManager.setSelectedId(null);
        };

        window.addEventListener('mousemove', onDragMove);
        window.addEventListener('mouseup', onDragUp);
        return;
      }

      // Handle Snip & Clone Tool (Photoshop-style marquee area copy & paste)
      if (this.currentTool === 'snip') {
        e.preventDefault();
        e.stopPropagation();

        const rect = pageContainer.getBoundingClientRect();
        const startX = (e.clientX - rect.left) / this.currentScale;
        const startY = (e.clientY - rect.top) / this.currentScale;

        const previewBox = document.createElement('div');
        previewBox.className = 'snip-drag-preview';
        previewBox.style.left = `${startX * this.currentScale}px`;
        previewBox.style.top = `${startY * this.currentScale}px`;
        previewBox.style.width = '0px';
        previewBox.style.height = '0px';

        const dimBadge = document.createElement('div');
        dimBadge.className = 'snip-dim-badge';
        dimBadge.textContent = '0 × 0';
        previewBox.appendChild(dimBadge);
        pageContainer.appendChild(previewBox);

        let hasDragged = false;
        const onSnipMove = (moveEv: MouseEvent) => {
          hasDragged = true;
          const curX = (moveEv.clientX - rect.left) / this.currentScale;
          const curY = (moveEv.clientY - rect.top) / this.currentScale;
          const left = Math.min(startX, curX);
          const top = Math.min(startY, curY);
          const width = Math.abs(curX - startX);
          const height = Math.abs(curY - startY);

          previewBox.style.left = `${left * this.currentScale}px`;
          previewBox.style.top = `${top * this.currentScale}px`;
          previewBox.style.width = `${width * this.currentScale}px`;
          previewBox.style.height = `${height * this.currentScale}px`;
          dimBadge.textContent = `${Math.round(width)} × ${Math.round(height)}`;
        };

        const onSnipUp = (upEv: MouseEvent) => {
          window.removeEventListener('mousemove', onSnipMove);
          window.removeEventListener('mouseup', onSnipUp);
          document.querySelectorAll('.snip-drag-preview').forEach((p) => p.remove());

          if (!hasDragged) return;

          const endX = (upEv.clientX - rect.left) / this.currentScale;
          const endY = (upEv.clientY - rect.top) / this.currentScale;
          const finalLeft = Math.min(startX, endX);
          const finalTop = Math.min(startY, endY);
          const finalWidth = Math.abs(endX - startX);
          const finalHeight = Math.abs(endY - startY);

          if (finalWidth < 8 || finalHeight < 8) return;

          const canvas = document.getElementById(`pdfCanvas-${pageIndex}`) as HTMLCanvasElement | null;
          if (!canvas) return;

          const cssW = parseFloat(canvas.style.width) || canvas.width;
          const cssH = parseFloat(canvas.style.height) || canvas.height;
          const scaleX = canvas.width / cssW;
          const scaleY = canvas.height / cssH;

          const sX = Math.max(0, Math.floor(finalLeft * this.currentScale * scaleX));
          const sY = Math.max(0, Math.floor(finalTop * this.currentScale * scaleY));
          const sW = Math.max(4, Math.min(canvas.width - sX, Math.floor(finalWidth * this.currentScale * scaleX)));
          const sH = Math.max(4, Math.min(canvas.height - sY, Math.floor(finalHeight * this.currentScale * scaleY)));

          const offCanvas = document.createElement('canvas');
          offCanvas.width = sW;
          offCanvas.height = sH;
          const offCtx = offCanvas.getContext('2d');
          if (!offCtx) return;

          // 1. Draw base PDF canvas pixels
          offCtx.drawImage(canvas, sX, sY, sW, sH, 0, 0, sW, sH);

          // 2. Overlay any freehand drawing on top
          const fhCanvas = document.getElementById(`freehandCanvas-${pageIndex}`) as HTMLCanvasElement | null;
          if (fhCanvas) {
            const fhCssW = parseFloat(fhCanvas.style.width) || fhCanvas.width;
            const fhCssH = parseFloat(fhCanvas.style.height) || fhCanvas.height;
            const fhScaleX = fhCanvas.width / fhCssW;
            const fhScaleY = fhCanvas.height / fhCssH;
            const fhSX = Math.max(0, Math.floor(finalLeft * this.currentScale * fhScaleX));
            const fhSY = Math.max(0, Math.floor(finalTop * this.currentScale * fhScaleY));
            const fhSW = Math.max(4, Math.min(fhCanvas.width - fhSX, Math.floor(finalWidth * this.currentScale * fhScaleX)));
            const fhSH = Math.max(4, Math.min(fhCanvas.height - fhSY, Math.floor(finalHeight * this.currentScale * fhScaleY)));
            offCtx.drawImage(fhCanvas, fhSX, fhSY, fhSW, fhSH, 0, 0, sW, sH);
          }

          const dataUrl = offCanvas.toDataURL('image/png');

          // Place the cloned image onto the document (offset slightly by +15px)
          const placeX = Math.round(finalLeft + 15);
          const placeY = Math.round(finalTop + 15);
          const newImgAnn = this.annotationManager.addImage(
            pageIndex,
            placeX,
            placeY,
            dataUrl,
            Math.round(finalWidth),
            Math.round(finalHeight)
          );

          // Switch back to 'select' tool and select newly cloned item
          this.setTool('select');
          this.annotationManager.setSelectedId(newImgAnn.id);
          this.annotationManager.copySelectedAnnotation();

          // Copy to OS clipboard as image PNG (if browser supports ClipboardItem)
          try {
            offCanvas.toBlob((blob) => {
              if (blob && navigator.clipboard && (window as any).ClipboardItem) {
                navigator.clipboard.write([
                  new (window as any).ClipboardItem({ 'image/png': blob })
                ]).catch(() => {});
              }
            });
          } catch (_) {}

          // Show floating action pill for Whiteout Original
          this.showSnipActionPill(pageIndex, finalLeft, finalTop, finalWidth, finalHeight, newImgAnn.id);
        };

        window.addEventListener('mousemove', onSnipMove);
        window.addEventListener('mouseup', onSnipUp);
        return;
      }

      // If clicking inside an existing annotation, handle, or trueedit box, skip creation
      if (
        target.closest('.annotation-item') ||
        target.closest('.transform-handle') ||
        target.closest('.trueedit-hover-box') ||
        target.closest('.trueedit-modified-patch') ||
        target.closest('.trueedit-inline-input')
      ) {
        return;
      }

      const rect = pageContainer.getBoundingClientRect();
      const clickX = (e.clientX - rect.left) / this.currentScale;
      const clickY = (e.clientY - rect.top) / this.currentScale;

      if (this.currentTool === 'text') {
        const newAnn = this.annotationManager.addText(pageIndex, clickX, clickY, 'Type text here...');
        this.setTool('select');
        // Immediately activate inline text editing with focus so the user can start typing right away
        setTimeout(() => {
          this.startInlineAnnotationTextEdit(newAnn.id);
        }, 50);
      } else if (this.currentTool === 'select') {
        // Deselect if clicking on empty space
        this.annotationManager.setSelectedId(null);
      }
    });

    // 2. Freehand Drawing & Highlighter Studio Pro
    const ctx = freehandCanvas.getContext('2d');
    if (!ctx) return;

    const toPageCoords = (clientX: number, clientY: number) => {
      const rect = freehandCanvas.getBoundingClientRect();
      const pageMeta = this.pdfManager.getPageMeta(pageIndex);
      const maxW = pageMeta ? pageMeta.width : rect.width / this.currentScale;
      const maxH = pageMeta ? pageMeta.height : rect.height / this.currentScale;
      const rawX = (clientX - rect.left) / this.currentScale;
      const rawY = (clientY - rect.top) / this.currentScale;
      return {
        x: Math.max(0, Math.min(maxW, rawX)),
        y: Math.max(0, Math.min(maxH, rawY)),
      };
    };

    freehandCanvas.addEventListener('mousedown', (e) => {
      if (this.currentTool !== 'freehand' && this.currentTool !== 'highlight') return;

      // In highlight mode, let users immediately grab transform handles or move the currently selected highlight
      if (this.currentTool === 'highlight') {
        const selectedAnn = this.annotationManager.getSelectedAnnotation();
        if (selectedAnn && selectedAnn.type === 'highlight' && selectedAnn.pageIndex === pageIndex) {
          const hitEls = document.elementsFromPoint(e.clientX, e.clientY);
          const handleEl = hitEls.find((el) => el.classList.contains('transform-handle')) as HTMLElement | undefined;
          if (handleEl) {
            const parentAnn = handleEl.closest('.annotation-item') as HTMLElement | null;
            if (parentAnn?.getAttribute('data-id') === selectedAnn.id) {
              const handle = handleEl.getAttribute('data-handle');
              if (handle) {
                e.preventDefault();
                e.stopPropagation();
                this.startTransformingAnnotation(e, selectedAnn, handle);
                return;
              }
            }
          }
          const annEl = hitEls.find((el) => el.classList.contains('annotation-highlight')) as HTMLElement | undefined;
          if (annEl?.getAttribute('data-id') === selectedAnn.id) {
            e.preventDefault();
            e.stopPropagation();
            this.startDraggingAnnotation(e, selectedAnn);
            return;
          }
        }
        if (this.annotationManager.getSelectedId()) {
          this.annotationManager.setSelectedId(null);
        }
      }

      e.preventDefault();
      e.stopPropagation();

      this.activeDrawingPageIndex = pageIndex;
      this.activePageIndex = pageIndex;
      this.updateViewbar();

      const pt = toPageCoords(e.clientX, e.clientY);

      if (this.currentTool === 'freehand') {
        this.isDrawingFreehand = true;
        this.currentFreehandPoints = [pt];
        freehandCanvas.style.mixBlendMode = 'normal';

        ctx.save();
        ctx.clearRect(0, 0, freehandCanvas.width, freehandCanvas.height);
        ctx.strokeStyle = this.annotationManager.currentBrushColor;
        ctx.lineWidth = this.annotationManager.currentBrushWidth * this.currentScale;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pt.x * this.currentScale, pt.y * this.currentScale);
        return;
      }

      // Highlight tool start
      this.isDrawingHighlight = true;
      this.highlightDragStart = pt;
      this.currentFreehandPoints = [pt];
      if (this.annotationManager.currentHighlightVariant === 'text') {
        void this.pdfManager.ensurePageTextExtracted(pageIndex);
      }
      freehandCanvas.style.mixBlendMode =
        this.annotationManager.currentHighlightBlendMode === 'normal' ? 'normal' : 'multiply';
      this.drawLiveHighlightPreview(
        ctx,
        freehandCanvas,
        pageIndex,
        this.annotationManager.currentHighlightVariant,
        pt,
        pt,
        this.currentFreehandPoints,
        e.shiftKey
      );
    });

    window.addEventListener('mousemove', (e) => {
      if (this.activeDrawingPageIndex !== pageIndex) return;

      if (this.isDrawingFreehand && this.currentTool === 'freehand') {
        const pt = toPageCoords(e.clientX, e.clientY);
        this.currentFreehandPoints.push(pt);
        ctx.lineTo(pt.x * this.currentScale, pt.y * this.currentScale);
        ctx.stroke();
        return;
      }

      if (this.isDrawingHighlight && this.currentTool === 'highlight' && this.highlightDragStart) {
        const pt = toPageCoords(e.clientX, e.clientY);
        const variant = this.annotationManager.currentHighlightVariant;
        if (variant === 'pen' && !e.shiftKey) {
          const last = this.currentFreehandPoints[this.currentFreehandPoints.length - 1];
          if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2) {
            this.currentFreehandPoints.push(pt);
          }
        }
        this.drawLiveHighlightPreview(
          ctx,
          freehandCanvas,
          pageIndex,
          variant,
          this.highlightDragStart,
          pt,
          this.currentFreehandPoints,
          e.shiftKey
        );
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (this.activeDrawingPageIndex !== pageIndex) return;
      this.activeDrawingPageIndex = -1;

      if (this.isDrawingFreehand) {
        this.isDrawingFreehand = false;
        ctx.clearRect(0, 0, freehandCanvas.width, freehandCanvas.height);
        ctx.restore();

        if (this.currentFreehandPoints.length > 2) {
          this.annotationManager.addFreehand(pageIndex, this.currentFreehandPoints);
        }
        this.currentFreehandPoints = [];
        return;
      }

      if (this.isDrawingHighlight) {
        this.isDrawingHighlight = false;
        ctx.clearRect(0, 0, freehandCanvas.width, freehandCanvas.height);
        freehandCanvas.style.mixBlendMode = 'normal';

        const start = this.highlightDragStart;
        const end = toPageCoords(e.clientX, e.clientY);
        const variant = this.annotationManager.currentHighlightVariant;
        const points = this.currentFreehandPoints.slice();

        this.highlightDragStart = null;
        this.currentFreehandPoints = [];

        if (!start) return;
        void this.commitHighlightInteraction(pageIndex, variant, start, end, points, e.shiftKey);
      }
    });
  }

  private computeHighlightDragBox(
    start: { x: number; y: number },
    cur: { x: number; y: number },
    variant: HighlightVariant,
    shiftKey: boolean
  ): { x: number; y: number; width: number; height: number } {
    let dx = cur.x - start.x;
    let dy = cur.y - start.y;
    if (shiftKey && (variant === 'box' || variant === 'circle')) {
      const size = Math.max(Math.abs(dx), Math.abs(dy));
      dx = (dx >= 0 ? 1 : -1) * size;
      dy = (dy >= 0 ? 1 : -1) * size;
    }
    const endX = start.x + dx;
    const endY = start.y + dy;
    return {
      x: Math.min(start.x, endX),
      y: Math.min(start.y, endY),
      width: Math.abs(endX - start.x),
      height: Math.abs(endY - start.y),
    };
  }

  private snapEndpointAngle(
    start: { x: number; y: number },
    cur: { x: number; y: number },
    shiftKey: boolean
  ): { x: number; y: number } {
    const dx = cur.x - start.x;
    const dy = cur.y - start.y;
    if (shiftKey) {
      const angle = Math.atan2(dy, dx);
      const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      return {
        x: start.x + Math.cos(snappedAngle) * len,
        y: start.y + Math.sin(snappedAngle) * len,
      };
    }
    // Gentle auto-level horizontal snap for straight highlighter strips
    if (Math.abs(dy) <= Math.max(7, Math.abs(dx) * 0.08)) {
      return { x: cur.x, y: start.y };
    }
    return cur;
  }

  private getHighlightedTextLineRects(
    pageIndex: number,
    left: number,
    top: number,
    width: number,
    height: number
  ): Array<{ x: number; y: number; width: number; height: number }> {
    const right = left + Math.max(1, width);
    const bottom = top + Math.max(1, height);
    const items = this.pdfManager.getExtractedTexts(pageIndex) || [];
    const intersecting = items.filter((item) => {
      if (!item.text || !item.text.trim()) return false;
      const ir = item.x + item.width;
      const ib = item.y + item.height;
      return item.x < right && ir > left && item.y < bottom && ib > top;
    });

    if (intersecting.length === 0) return [];

    // Group intersecting text chunks by line Y so multi-line drags create crisp uniform strips
    const sorted = intersecting.slice().sort((a, b) => a.y - b.y || a.x - b.x);
    const rows: ExtractedTextItem[][] = [];

    for (const item of sorted) {
      const cy = item.y + item.height / 2;
      let targetRow = rows.find((row) => {
        const first = row[0];
        const rowCy = first.y + first.height / 2;
        return Math.abs(cy - rowCy) <= Math.max(5, Math.min(first.height, item.height) * 0.6);
      });
      if (!targetRow) {
        targetRow = [];
        rows.push(targetRow);
      }
      targetRow.push(item);
    }

    const dragIsTiny = width < 8 && height < 8;
    const lineRects: Array<{ x: number; y: number; width: number; height: number }> = [];

    for (const row of rows) {
      let minX = Infinity;
      let maxR = -Infinity;
      let minY = Infinity;
      let maxB = -Infinity;

      for (const it of row) {
        let ix = it.x;
        let ir = it.x + it.width;
        // If single extracted line item is much wider than user's horizontal drag, clip gently to drag span
        if (!dragIsTiny && it.width > Math.max(90, width * 1.6)) {
          ix = Math.max(it.x, left);
          ir = Math.min(it.x + it.width, right);
        }
        if (ix < minX) minX = ix;
        if (ir > maxR) maxR = ir;
        if (it.y < minY) minY = it.y;
        if (it.y + it.height > maxB) maxB = it.y + it.height;
      }

      if (maxR > minX && maxB > minY) {
        lineRects.push({
          x: Math.max(0, Math.round(minX - 2)),
          y: Math.max(0, Math.round(minY - 1)),
          width: Math.max(10, Math.round(maxR - minX + 4)),
          height: Math.max(10, Math.round(maxB - minY + 3)),
        });
      }
    }

    return lineRects;
  }

  private drawLiveHighlightPreview(
    ctx: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
    pageIndex: number,
    variant: HighlightVariant,
    start: { x: number; y: number },
    cur: { x: number; y: number },
    points: { x: number; y: number }[],
    shiftKey: boolean
  ) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const am = this.annotationManager;
    const effColor = computeEffectiveHighlightColor(am.currentHighlightColor, am.currentHighlightIntensity);
    const borderColor = computeHighlightBorderColor(effColor);
    const op = am.currentHighlightOpacity;
    const borderOp = am.currentHighlightFillEnabled ? Math.min(0.95, op + 0.35) : op;
    const s = this.currentScale;

    ctx.save();
    if (variant === 'pen' || variant === 'underline') {
      const drawPts =
        variant === 'underline'
          ? [start, this.snapEndpointAngle(start, cur, shiftKey)]
          : shiftKey
          ? [start, cur]
          : points;

      ctx.globalAlpha = op;
      ctx.strokeStyle = effColor;
      ctx.fillStyle = effColor;
      ctx.lineWidth = am.currentHighlightStrokeWidth * s;
      ctx.lineCap = am.currentHighlightLineCap;
      ctx.lineJoin = 'round';

      if (drawPts.length === 1) {
        ctx.beginPath();
        ctx.arc(drawPts[0].x * s, drawPts[0].y * s, (am.currentHighlightStrokeWidth * s) / 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (drawPts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(drawPts[0].x * s, drawPts[0].y * s);
        for (let i = 1; i < drawPts.length; i++) {
          ctx.lineTo(drawPts[i].x * s, drawPts[i].y * s);
        }
        ctx.stroke();
      }
    } else if (variant === 'circle') {
      const box = this.computeHighlightDragBox(start, cur, variant, shiftKey);
      ctx.beginPath();
      ctx.ellipse(
        (box.x + box.width / 2) * s,
        (box.y + box.height / 2) * s,
        Math.max(2, (box.width * s) / 2),
        Math.max(2, (box.height * s) / 2),
        0,
        0,
        Math.PI * 2
      );
      if (am.currentHighlightFillEnabled) {
        ctx.globalAlpha = op;
        ctx.fillStyle = effColor;
        ctx.fill();
      }
      ctx.globalAlpha = borderOp;
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = Math.max(1.5, am.currentHighlightBorderWidth || 1.5) * s;
      ctx.stroke();
    } else {
      const box = this.computeHighlightDragBox(start, cur, variant, shiftKey);
      const drawBox = (bx: number, by: number, bw: number, bh: number, radiusPx: number) => {
        const r = Math.max(0, Math.min(radiusPx * s, (bw * s) / 2, (bh * s) / 2));
        ctx.beginPath();
        if (r <= 0.25) {
          ctx.rect(bx * s, by * s, bw * s, bh * s);
        } else {
          ctx.moveTo(bx * s + r, by * s);
          ctx.lineTo((bx + bw) * s - r, by * s);
          ctx.quadraticCurveTo((bx + bw) * s, by * s, (bx + bw) * s, by * s + r);
          ctx.lineTo((bx + bw) * s, (by + bh) * s - r);
          ctx.quadraticCurveTo((bx + bw) * s, (by + bh) * s, (bx + bw) * s - r, (by + bh) * s);
          ctx.lineTo(bx * s + r, (by + bh) * s);
          ctx.quadraticCurveTo(bx * s, (by + bh) * s, bx * s, (by + bh) * s - r);
          ctx.lineTo(bx * s, by * s + r);
          ctx.quadraticCurveTo(bx * s, by * s, bx * s + r, by * s);
          ctx.closePath();
        }
        if (am.currentHighlightFillEnabled) {
          ctx.globalAlpha = op;
          ctx.fillStyle = effColor;
          ctx.fill();
        }
        if (am.currentHighlightBorderWidth > 0 || !am.currentHighlightFillEnabled) {
          ctx.globalAlpha = borderOp;
          ctx.strokeStyle = borderColor;
          ctx.lineWidth = (am.currentHighlightBorderWidth > 0 ? am.currentHighlightBorderWidth : 2) * s;
          ctx.stroke();
        }
      };

      if (variant === 'text') {
        const snapped = this.getHighlightedTextLineRects(pageIndex, box.x, box.y, box.width, box.height);
        if (snapped.length > 0) {
          for (const lr of snapped) {
            drawBox(lr.x, lr.y, lr.width, lr.height, am.currentHighlightBorderRadius);
          }
          // Light selection guide frame
          ctx.globalAlpha = 0.65;
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = borderColor;
          ctx.lineWidth = 1;
          ctx.strokeRect(box.x * s, box.y * s, box.width * s, box.height * s);
        } else {
          drawBox(box.x, box.y, box.width, box.height, am.currentHighlightBorderRadius);
        }
      } else {
        drawBox(box.x, box.y, box.width, box.height, am.currentHighlightBorderRadius);
      }
    }
    ctx.restore();
  }

  private async commitHighlightInteraction(
    pageIndex: number,
    variant: HighlightVariant,
    start: { x: number; y: number },
    end: { x: number; y: number },
    points: { x: number; y: number }[],
    shiftKey: boolean
  ) {
    if (variant === 'text' && (this.pdfManager.getExtractedTexts(pageIndex) || []).length === 0) {
      await this.pdfManager.ensurePageTextExtracted(pageIndex);
    }
    const dist = Math.hypot(end.x - start.x, end.y - start.y);

    if (variant === 'pen') {
      const finalPts = shiftKey && dist >= 4 ? [start, end] : points.length > 0 ? points : [start];
      this.annotationManager.addHighlight(pageIndex, {
        variant: 'pen',
        x: start.x,
        y: start.y,
        width: 24,
        height: 24,
        points: finalPts,
      });
      return;
    }

    if (variant === 'underline') {
      const snappedEnd = dist < 5 ? { x: start.x + 150, y: start.y } : this.snapEndpointAngle(start, end, shiftKey);
      const finalStart = dist < 5 ? { x: Math.max(0, start.x - 75), y: start.y } : start;
      const finalEnd = dist < 5 ? { x: finalStart.x + 150, y: start.y } : snappedEnd;
      this.annotationManager.addHighlight(pageIndex, {
        variant: 'underline',
        x: Math.min(finalStart.x, finalEnd.x),
        y: Math.min(finalStart.y, finalEnd.y),
        width: Math.max(16, Math.abs(finalEnd.x - finalStart.x)),
        height: 20,
        points: [finalStart, finalEnd],
      });
      return;
    }

    if (dist < 5) {
      if (variant === 'text') {
        const lineRects = this.getHighlightedTextLineRects(pageIndex, start.x - 2, start.y - 2, 4, 4);
        if (lineRects.length > 0) {
          this.annotationManager.addHighlightsBatch(
            pageIndex,
            lineRects.map((r) => ({ variant: 'text', ...r }))
          );
          return;
        }
      }
      const defW = variant === 'circle' ? 80 : 150;
      const defH = variant === 'circle' ? 80 : 26;
      this.annotationManager.addHighlight(pageIndex, {
        variant,
        x: Math.max(0, Math.round(start.x - defW / 2)),
        y: Math.max(0, Math.round(start.y - defH / 2)),
        width: defW,
        height: defH,
      });
      return;
    }

    const box = this.computeHighlightDragBox(start, end, variant, shiftKey);
    if (variant === 'text') {
      const lineRects = this.getHighlightedTextLineRects(pageIndex, box.x, box.y, box.width, box.height);
      if (lineRects.length > 0) {
        this.annotationManager.addHighlightsBatch(
          pageIndex,
          lineRects.map((r) => ({ variant: 'text', ...r }))
        );
        return;
      }
    }

    this.annotationManager.addHighlight(pageIndex, {
      variant,
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.max(10, Math.round(box.width)),
      height: Math.max(10, Math.round(box.height)),
    });
  }

  private isItemOccluded(item: ExtractedTextItem, changes: TrueEditTextChange[], pageIdx: number): boolean {
    const itemCx = item.x + item.width / 2;
    const itemCy = item.y + item.height / 2;

    for (const change of changes) {
      if (change.deleted) continue;

      const rawLines = (change.newText || '').split('\n');
      const numLines = Math.max(1, rawLines.length);
      const lineHeight = change.fontSize * 1.25;
      const changeHeight = Math.max(change.height, change.fontSize * 1.08 + (numLines - 1) * lineHeight);
      const changeWidth = Math.max(change.width, 40);

      const inX = itemCx >= change.x - 3 && itemCx <= change.x + changeWidth + 8;
      const inY = itemCy >= change.y - 3 && itemCy <= change.y + changeHeight + 4;

      if (inX && inY) {
        return true;
      }
    }

    // Check if covered by any whiteout annotation
    const pageAnns = this.annotationManager.getAnnotations(pageIdx);
    for (const ann of pageAnns) {
      if (ann.type === 'whiteout') {
        const inX = itemCx >= ann.x - 2 && itemCx <= ann.x + ann.width + 2;
        const inY = itemCy >= ann.y - 2 && itemCy <= ann.y + ann.height + 2;
        if (inX && inY) {
          return true;
        }
      }
    }

    return false;
  }

  // Render TrueEdit Overlays (Pro direct text editing on existing PDF content!)
  private async renderTrueEditOverlays() {
    const pagesMeta = this.pdfManager.getPagesMeta();

    for (let pageIdx = 0; pageIdx < pagesMeta.length; pageIdx++) {
      try {
        const container = document.getElementById(`trueEditLayer-${pageIdx}`);
        if (!container) continue;

        container.innerHTML = '';
        const rawChanges = this.trueEditManager.getChangesForPage(pageIdx);
        if (this.currentMode !== 'trueedit' && rawChanges.length === 0) {
          continue;
        }
        let textItems = this.pdfManager.getExtractedTexts(pageIdx);
        if (!textItems || textItems.length === 0) {
          textItems = await this.pdfManager.ensurePageTextExtracted(pageIdx);
        }
        // Guard against stale changes whose originalText no longer matches the current document elements
        const changes: TrueEditTextChange[] = [];
        for (const ch of rawChanges) {
          const matchedItem = textItems.find((t) => t.id === ch.id);
          if (matchedItem && ch.originalText && matchedItem.text && ch.originalText !== matchedItem.text) {
            this.trueEditManager.revertChange(ch.id);
            continue;
          }
          changes.push(ch);
        }

      // Helper to resolve or lazily compute a pixel-exact, border-safe mask for any TrueEdit change
      const pageCanvas = document.getElementById(`pdfCanvas-${pageIdx}`) as HTMLCanvasElement | null;
      const resolveMaskRect = (change: TrueEditTextChange): SmartMaskResult => {
        if (
          change.maskX !== undefined &&
          change.maskY !== undefined &&
          change.maskWidth !== undefined &&
          change.maskHeight !== undefined
        ) {
          return {
            maskX: change.maskX,
            maskY: change.maskY,
            maskWidth: change.maskWidth,
            maskHeight: change.maskHeight,
            backgroundColor: change.backgroundColor || '#ffffff',
          };
        }

        const origX = change.origX !== undefined ? change.origX : change.x;
        const origY = change.origY !== undefined ? change.origY : change.y;
        const origW = change.origWidth !== undefined ? change.origWidth : change.width;
        const origH = change.origHeight !== undefined ? change.origHeight : change.height;
        const origFs = change.origFontSize ?? change.fontSize;

        if (pageCanvas && pageCanvas.width > 0 && pageCanvas.height > 0) {
          const cssW = parseFloat(pageCanvas.style.width) || pageCanvas.width;
          const cssH = parseFloat(pageCanvas.style.height) || pageCanvas.height;
          const pxPerPtX = (pageCanvas.width / cssW) * this.currentScale;
          const pxPerPtY = (pageCanvas.height / cssH) * this.currentScale;
          const computed = computeSmartTextMask(
            pageCanvas,
            {
              x: origX,
              y: origY,
              width: origW,
              height: origH,
              fontSize: origFs,
              baselineY: change.origBaselineY,
              text: change.originalText,
            },
            pxPerPtX,
            pxPerPtY
          );
          if (computed) {
            this.trueEditManager.cacheMaskInfo(change.id, computed);
            return computed;
          }
        }

        const fallback = computeFallbackTightMask({
          origX,
          origY,
          origWidth: origW,
          origHeight: origH,
          fontSize: origFs,
          origBaselineY: change.origBaselineY,
          originalText: change.originalText,
        });
        return {
          ...fallback,
          backgroundColor: change.backgroundColor || '#ffffff',
        };
      };

      // 1. Render deleted patches FIRST (border-safe background masks at exact original ink bounds)
      for (const change of changes) {
        if (!change.deleted) continue;
        const mask = document.createElement('div');
        mask.className = 'trueedit-deleted-patch';
        mask.setAttribute('data-id', change.id);
        const m = resolveMaskRect(change);

        mask.style.position = 'absolute';
        mask.style.display = 'block';
        mask.style.backgroundColor = m.backgroundColor;
        mask.style.left = `${m.maskX * this.currentScale}px`;
        mask.style.top = `${m.maskY * this.currentScale}px`;
        mask.style.width = `${m.maskWidth * this.currentScale}px`;
        mask.style.height = `${m.maskHeight * this.currentScale}px`;
        mask.style.zIndex = '10';
        mask.style.pointerEvents = 'none';
        container.appendChild(mask);
      }

      // 2. Render active modified text patches:
      //    PASS A: Border-safe original ink mask (z-index 10) at exact original coordinates
      //    PASS B: Transparent replacement text overlay (z-index 40) so borders/lines are NEVER covered!
      for (const change of changes) {
        if (change.deleted) continue;

        const m = resolveMaskRect(change);
        const origMask = document.createElement('div');
        origMask.className = 'trueedit-orig-mask';
        origMask.style.position = 'absolute';
        origMask.style.display = 'block';
        origMask.style.backgroundColor = m.backgroundColor;
        origMask.style.left = `${m.maskX * this.currentScale}px`;
        origMask.style.top = `${m.maskY * this.currentScale}px`;
        origMask.style.width = `${m.maskWidth * this.currentScale}px`;
        origMask.style.height = `${m.maskHeight * this.currentScale}px`;
        container.appendChild(origMask);

        const patch = document.createElement('div');
        patch.className = 'trueedit-modified-patch';
        patch.setAttribute('data-id', change.id);
        patch.style.left = `${change.x * this.currentScale}px`;
        patch.style.top = `${change.y * this.currentScale}px`;
        patch.style.minWidth = `${change.width * this.currentScale}px`;
        patch.style.width = 'max-content';
        patch.style.textAlign = change.align || 'left';

        // Add Drag Handle: ⠿ Move
        if (this.currentMode === 'trueedit') {
          const dragHandle = document.createElement('div');
          dragHandle.className = 'trueedit-drag-handle';
          dragHandle.innerHTML = '<span style="font-size: 13px; line-height: 1;">⠿</span> Move';
          dragHandle.title = 'Click and drag to move text block anywhere on page';

          let startMouseX = 0;
          let startMouseY = 0;
          let startChangeX = change.x;
          let startChangeY = change.y;
          let hasMoved = false;

          dragHandle.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            startMouseX = e.clientX;
            startMouseY = e.clientY;
            startChangeX = change.x;
            startChangeY = change.y;
            hasMoved = false;

            patch.classList.add('is-dragging');
            document.body.style.cursor = 'grabbing';

            const onMouseMove = (moveEv: MouseEvent) => {
              hasMoved = true;
              const deltaX = (moveEv.clientX - startMouseX) / this.currentScale;
              const deltaY = (moveEv.clientY - startMouseY) / this.currentScale;

              patch.style.left = `${(startChangeX + deltaX) * this.currentScale}px`;
              patch.style.top = `${(startChangeY + deltaY) * this.currentScale}px`;
            };

            const onMouseUp = (upEv: MouseEvent) => {
              document.removeEventListener('mousemove', onMouseMove);
              document.removeEventListener('mouseup', onMouseUp);
              patch.classList.remove('is-dragging');
              document.body.style.cursor = '';

              if (hasMoved) {
                const deltaX = (upEv.clientX - startMouseX) / this.currentScale;
                const deltaY = (upEv.clientY - startMouseY) / this.currentScale;

                const newX = Math.round((startChangeX + deltaX) * 10) / 10;
                const newY = Math.round((startChangeY + deltaY) * 10) / 10;

                let newPdfX = change.pdfX;
                let newPdfBaselineY = change.pdfBaselineY;

                if (change.origPdfX !== undefined && change.origX !== undefined) {
                  newPdfX = Math.round((change.origPdfX + (newX - change.origX)) * 10) / 10;
                } else if (newPdfX !== undefined) {
                  newPdfX = Math.round((newPdfX + deltaX) * 10) / 10;
                }

                if (change.origPdfBaselineY !== undefined && change.origY !== undefined) {
                  newPdfBaselineY = Math.round((change.origPdfBaselineY - (newY - change.origY)) * 10) / 10;
                } else if (newPdfBaselineY !== undefined) {
                  newPdfBaselineY = Math.round((newPdfBaselineY - deltaY) * 10) / 10;
                }

                this.trueEditManager.updatePosition(change.id, newX, newY, newPdfX, newPdfBaselineY);
              }
            };

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
          });

          patch.appendChild(dragHandle);
        }

        const textContentContainer = document.createElement('div');
        textContentContainer.className = 'trueedit-patch-content';
        const tightLineH = change.fontSize * 1.05 * this.currentScale;
        const interLineGap = change.fontSize * 0.2 * this.currentScale;

        if (change.spans && change.spans.length > 0) {
          let lineIdx = 0;
          let currentLineDiv = document.createElement('div');
          currentLineDiv.style.lineHeight = `${tightLineH}px`;
          currentLineDiv.style.whiteSpace = 'pre';
          currentLineDiv.style.textAlign = change.align || 'left';

          for (const span of change.spans) {
            const parts = span.text.split('\n');
            for (let p = 0; p < parts.length; p++) {
              if (p > 0) {
                textContentContainer.appendChild(currentLineDiv);
                lineIdx++;
                currentLineDiv = document.createElement('div');
                currentLineDiv.style.lineHeight = `${tightLineH}px`;
                currentLineDiv.style.marginTop = `${interLineGap}px`;
                currentLineDiv.style.whiteSpace = 'pre';
                currentLineDiv.style.textAlign = change.align || 'left';
              }
              if (parts[p].length > 0) {
                const spanEl = document.createElement('span');
                spanEl.innerText = parts[p];
                spanEl.style.fontSize = `${(span.fontSize || change.fontSize) * this.currentScale}px`;
                spanEl.style.fontFamily = span.fontFamily || change.fontFamily || 'DM Sans';
                spanEl.style.fontWeight = span.bold ? 'bold' : 'normal';
                spanEl.style.fontStyle = span.italic ? 'italic' : 'normal';
                spanEl.style.color = span.color || change.color || '#000000';
                currentLineDiv.appendChild(spanEl);
              }
            }
          }
          if (lineIdx >= 0) {
            textContentContainer.appendChild(currentLineDiv);
          }
        } else {
          const lines = (change.newText || '').split('\n');
          for (let l = 0; l < lines.length; l++) {
            const lineDiv = document.createElement('div');
            lineDiv.innerText = lines[l] || ' ';
            lineDiv.style.fontSize = `${change.fontSize * this.currentScale}px`;
            lineDiv.style.fontFamily = change.fontFamily || 'DM Sans';
            lineDiv.style.fontWeight = change.bold ? 'bold' : 'normal';
            lineDiv.style.fontStyle = change.italic ? 'italic' : 'normal';
            lineDiv.style.color = change.color || '#000000';
            lineDiv.style.lineHeight = `${tightLineH}px`;
            if (l > 0) {
              lineDiv.style.marginTop = `${interLineGap}px`;
            }
            lineDiv.style.whiteSpace = 'pre';
            lineDiv.style.textAlign = change.align || 'left';
            textContentContainer.appendChild(lineDiv);
          }
        }
        patch.appendChild(textContentContainer);

        patch.addEventListener('mousedown', (e) => {
          if (this.currentTool === 'eraser' || this.currentTool === 'whiteout') {
            e.preventDefault();
            e.stopPropagation();
            const origItem = textItems.find((t) => t.id === change.id);
            if (origItem) {
              this.trueEditManager.startOrUpdateEdit(origItem, '', 'DM Sans', origItem.fontSize, '#000000', true);
            } else {
              change.deleted = true;
              change.newText = '';
              change.spans = [];
              this.trueEditManager.notify();
            }
          }
        });

        // Click to select and re-edit
        patch.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (this.currentTool === 'eraser' || this.currentTool === 'whiteout') return;
          document.querySelectorAll('.trueedit-modified-patch').forEach((p) => p.classList.remove('selected'));
          patch.classList.add('selected');

          const origItem = textItems.find((t) => t.id === change.id);
          if (origItem) {
            this.openInlineTrueEdit(origItem, patch);
          } else {
            const syntheticItem: ExtractedTextItem = {
              id: change.id,
              pageIndex: change.pageIndex,
              text: change.originalText,
              x: change.x,
              y: change.y,
              width: change.width,
              height: change.height,
              fontSize: change.fontSize,
              fontName: change.fontFamily,
              color: change.color,
              bold: change.bold,
              pdfX: change.pdfX,
              pdfBaselineY: change.pdfBaselineY,
            };
            this.openInlineTrueEdit(syntheticItem, patch);
          }
        });

        container.appendChild(patch);
      }

      // 3. Render hover boxes for unmodified text items
      if (this.currentMode === 'trueedit') {
        for (const item of textItems) {
          // If already modified or deleted, don't duplicate a hover box over it
          if (changes.some((c) => c.id === item.id)) continue;

          // If empty text or zero dimensions, skip
          if (!item.text || item.text.trim().length === 0 || item.width < 3 || item.height < 3) continue;

          // Check if this item is covered/occluded by an active modified patch or whiteout
          try {
            if (this.isItemOccluded(item, changes, pageIdx)) continue;
          } catch (_) {}

          const box = document.createElement('div');
          box.className = 'trueedit-hover-box';
          box.setAttribute('data-id', item.id);
          box.title = `Click to edit: "${item.text}"`;
          box.style.left = `${item.x * this.currentScale}px`;
          box.style.top = `${item.y * this.currentScale}px`;
          box.style.width = `${Math.max(16, (item.width || 20) * this.currentScale)}px`;
          box.style.height = `${Math.max(12, (item.height || 14) * this.currentScale)}px`;

          box.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (this.currentTool === 'eraser' || this.currentTool === 'whiteout') {
              this.trueEditManager.startOrUpdateEdit(item, '', 'DM Sans', item.fontSize, '#000000', true);
              return;
            }
            this.openInlineTrueEdit(item, box);
          });
          box.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
          });

          container.appendChild(box);
        }
      }
    } catch (pageErr) {
      console.error(`Failed rendering TrueEdit overlay for page ${pageIdx}:`, pageErr);
    }
  }
}

  private sampleTextColorFromCanvas(
    canvas: HTMLCanvasElement,
    x: number,
    y: number,
    width: number,
    height: number
  ): string {
    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return '#000000';

      const cssW = parseFloat(canvas.style.width) || canvas.width;
      const cssH = parseFloat(canvas.style.height) || canvas.height;
      const scaleX = canvas.width / cssW;
      const scaleY = canvas.height / cssH;

      const padX = Math.round(2 * scaleX);
      const padY = Math.round(2 * scaleY);
      const startX = Math.max(0, Math.floor(x * this.currentScale * scaleX) - padX);
      const startY = Math.max(0, Math.floor(y * this.currentScale * scaleY) - padY);
      const boxW = Math.max(4, Math.min(canvas.width - startX, Math.floor(width * this.currentScale * scaleX) + padX * 2));
      const boxH = Math.max(4, Math.min(canvas.height - startY, Math.floor(height * this.currentScale * scaleY) + padY * 2));

      const imgData = ctx.getImageData(startX, startY, boxW, boxH);
      const data = imgData.data;

      // 1. Sample perimeter pixels to establish the true background color
      let sumBgR = 0, sumBgG = 0, sumBgB = 0, bgCount = 0;
      for (let px = 0; px < boxW; px++) {
        const topIdx = (0 * boxW + px) * 4;
        if (data[topIdx + 3] > 80) {
          sumBgR += data[topIdx];
          sumBgG += data[topIdx + 1];
          sumBgB += data[topIdx + 2];
          bgCount++;
        }
        const botIdx = ((boxH - 1) * boxW + px) * 4;
        if (data[botIdx + 3] > 80) {
          sumBgR += data[botIdx];
          sumBgG += data[botIdx + 1];
          sumBgB += data[botIdx + 2];
          bgCount++;
        }
      }
      for (let py = 1; py < boxH - 1; py++) {
        const leftIdx = (py * boxW + 0) * 4;
        if (data[leftIdx + 3] > 80) {
          sumBgR += data[leftIdx];
          sumBgG += data[leftIdx + 1];
          sumBgB += data[leftIdx + 2];
          bgCount++;
        }
        const rightIdx = (py * boxW + (boxW - 1)) * 4;
        if (data[rightIdx + 3] > 80) {
          sumBgR += data[rightIdx];
          sumBgG += data[rightIdx + 1];
          sumBgB += data[rightIdx + 2];
          bgCount++;
        }
      }

      const bgR = bgCount > 0 ? Math.round(sumBgR / bgCount) : 255;
      const bgG = bgCount > 0 ? Math.round(sumBgG / bgCount) : 255;
      const bgB = bgCount > 0 ? Math.round(sumBgB / bgCount) : 255;

      // 2. Measure max color distance from background across all pixels inside box
      let maxDist = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 80) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
        if (dist > maxDist) maxDist = dist;
      }

      // If no significant contrast from background, default to black (or white if dark bg)
      if (maxDist < 25) {
        const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
        return bgLum < 128 ? '#ffffff' : '#000000';
      }

      // 3. Average the core text pixels (top 25% contrast from background to avoid anti-aliasing blur)
      const threshold = maxDist * 0.75;
      let sumTextR = 0, sumTextG = 0, sumTextB = 0, textCount = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 80) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
        if (dist >= threshold) {
          sumTextR += r;
          sumTextG += g;
          sumTextB += b;
          textCount++;
        }
      }

      if (textCount > 0) {
        const finalR = Math.round(sumTextR / textCount);
        const finalG = Math.round(sumTextG / textCount);
        const finalB = Math.round(sumTextB / textCount);

        // Snap near-black neutral text to clean #000000
        const isNeutral = Math.abs(finalR - finalG) <= 12 && Math.abs(finalG - finalB) <= 12 && Math.abs(finalR - finalB) <= 12;
        if (isNeutral && finalR < 48 && finalG < 48 && finalB < 48) return '#000000';
        // Snap near-white text to clean #ffffff
        if (finalR > 240 && finalG > 240 && finalB > 240) return '#ffffff';

        const hex = (v: number) => v.toString(16).padStart(2, '0');
        return `#${hex(finalR)}${hex(finalG)}${hex(finalB)}`;
      }
    } catch (_) {}
    return '#000000';
  }

  private openInlineTrueEdit(item: ExtractedTextItem, boxEl: HTMLElement) {
    // Remove any existing inline popovers or inputs
    document.querySelectorAll('.trueedit-popover').forEach((el) => el.remove());
    document.querySelectorAll('.trueedit-inline-input').forEach((el) => el.remove());
    document.querySelectorAll('.font-picker-dropdown').forEach((el) => el.remove());

    const existingChange = this.trueEditManager.getChange(item.id);
    // CRITICAL GUARD: Only accept existingChange if it legitimately belongs to this exact item.
    // If originalText does not match item.text, the change is stale (from a previous session or mismatched ID).
    const isChangeValid = !!(existingChange && (!existingChange.originalText || existingChange.originalText === item.text));
    if (existingChange && !isChangeValid) {
      this.trueEditManager.revertChange(item.id);
    }
    const activeChange = isChangeValid ? existingChange : undefined;
    const initialText = activeChange ? activeChange.newText : item.text;

    // Detect original font style and weight
    let isBold = activeChange ? activeChange.bold : (item.bold ?? false);
    const fn = (item.fontName || '').toLowerCase();
    if (!isBold && /bold|black|heavy|w[7-9]|semibold|medium/i.test(fn)) {
      isBold = true;
    }
    let isItalic = activeChange ? activeChange.italic : /italic|oblique/i.test(fn);

    // Precise font family detection (check sans-serif first to prevent false match on "sans-serif")
    const isSans =
      fn.includes('sans') ||
      fn.includes('arial') ||
      fn.includes('helvetica') ||
      fn.includes('graphik') ||
      fn.includes('dm') ||
      fn.includes('roboto') ||
      fn.includes('inter') ||
      fn.includes('calibri') ||
      fn.includes('segoe') ||
      fn.includes('tahoma') ||
      fn.includes('verdana');

    const isSerif =
      !isSans &&
      (fn.includes('serif') ||
        fn.includes('times') ||
        fn.includes('roman') ||
        fn.includes('baskerville') ||
        fn.includes('georgia') ||
        fn.includes('minion') ||
        fn.includes('garamond') ||
        fn.includes('cambria'));

    const isMono = fn.includes('mono') || fn.includes('courier') || fn.includes('consolas') || fn.includes('menlo');

    let detectedFont = 'Arial';
    if (activeChange) {
      detectedFont = activeChange.fontFamily;
    } else if (isMono) {
      detectedFont = 'Courier';
    } else if (isSerif) {
      detectedFont = 'Libre Baskerville';
    } else if (isSans || fn.includes('arial') || fn.includes('helvetica') || fn.includes('sans')) {
      detectedFont = 'Arial';
    } else {
      detectedFont = 'Arial';
    }

    let currentFontSize = activeChange ? activeChange.fontSize : item.fontSize;
    let currentAlign: 'left' | 'center' | 'right' = activeChange?.align || 'left';

    // Sample exact color from canvas or extracted item
    const pageCanvas = document.getElementById(`pdfCanvas-${item.pageIndex}`) as HTMLCanvasElement | null;
    let detectedColor = activeChange ? activeChange.color : (item.color || '#000000');
    if (!activeChange) {
      if (item.color) {
        detectedColor = item.color;
      } else if (pageCanvas) {
        detectedColor = this.sampleTextColorFromCanvas(pageCanvas, item.x, item.y, item.width, item.height);
        item.color = detectedColor;
      }
    }

    // Create interactive popover
    const popover = document.createElement('div');
    popover.className = 'trueedit-popover';
    popover.style.position = 'absolute';

    const boxTop = parseInt(boxEl.style.top, 10) || 0;
    const boxLeft = parseInt(boxEl.style.left, 10) || 0;
    const boxHeight = parseInt(boxEl.style.height, 10) || 24;
    const parentContainer = boxEl.parentElement;
    const parentW = parentContainer ? parentContainer.clientWidth : window.innerWidth;

    // Smart vertical positioning: above text, or below if close to top edge
    let popTop = boxTop - 104;
    if (popTop < 8) {
      popTop = boxTop + boxHeight + 8;
    }

    // Smart horizontal positioning: prevent overflow past container/page
    let popLeft = Math.max(8, boxLeft - 4);
    const estimatedPopWidth = 460;
    if (popLeft + estimatedPopWidth > parentW - 12) {
      popLeft = Math.max(8, parentW - estimatedPopWidth - 12);
    }

    popover.style.left = `${popLeft}px`;
    popover.style.top = `${popTop}px`;
    popover.style.zIndex = '99999';

    // Drag bar for popover
    const popDragBar = document.createElement('div');
    popDragBar.className = 'trueedit-popover-drag-bar';
    popDragBar.innerHTML = '<span>⠿ Drag editor window</span>';
    let pStartX = 0, pStartY = 0, pInitLeft = 0, pInitTop = 0;
    popDragBar.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      pStartX = e.clientX;
      pStartY = e.clientY;
      pInitLeft = parseInt(popover.style.left, 10) || 0;
      pInitTop = parseInt(popover.style.top, 10) || 0;
      const onMove = (mv: MouseEvent) => {
        const newLeft = Math.max(4, Math.min(parentW - 140, pInitLeft + (mv.clientX - pStartX)));
        const newTop = Math.max(4, pInitTop + (mv.clientY - pStartY));
        popover.style.left = `${newLeft}px`;
        popover.style.top = `${newTop}px`;
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
    popover.appendChild(popDragBar);

    // Row 1: Contenteditable multiline rich input and primary actions
    const row1 = document.createElement('div');
    row1.className = 'trueedit-pop-row';

    const editorInput = document.createElement('div');
    editorInput.className = 'trueedit-rich-editor';
    editorInput.contentEditable = 'true';
    editorInput.spellcheck = false;
    const estimatedWidth = Math.max(260, parseInt(boxEl.style.width || '160', 10) + 40);
    editorInput.style.minWidth = `${estimatedWidth}px`;
    editorInput.style.fontFamily = detectedFont;
    editorInput.style.fontWeight = isBold ? 'bold' : 'normal';
    editorInput.style.fontStyle = isItalic ? 'italic' : 'normal';
    editorInput.style.color = detectedColor;
    editorInput.style.fontSize = `${currentFontSize}px`;
    editorInput.style.textAlign = currentAlign;

    // Populate editor with existing spans or text
    if (activeChange && activeChange.spans && activeChange.spans.length > 0) {
      editorInput.innerHTML = '';
      for (const sp of activeChange.spans) {
        const parts = sp.text.split('\n');
        for (let p = 0; p < parts.length; p++) {
          if (p > 0) editorInput.appendChild(document.createElement('br'));
          if (parts[p].length > 0) {
            const s = document.createElement('span');
            s.innerText = parts[p];
            if (sp.color) s.style.color = sp.color;
            if (sp.fontFamily) s.style.fontFamily = sp.fontFamily;
            if (sp.fontSize) s.style.fontSize = `${sp.fontSize}px`;
            if (sp.bold !== undefined) s.style.fontWeight = sp.bold ? 'bold' : 'normal';
            if (sp.italic !== undefined) s.style.fontStyle = sp.italic ? 'italic' : 'normal';
            editorInput.appendChild(s);
          }
        }
      }
    } else {
      editorInput.innerHTML = '';
      const parts = initialText.split('\n');
      for (let p = 0; p < parts.length; p++) {
        if (p > 0) editorInput.appendChild(document.createElement('br'));
        if (parts[p].length > 0) {
          const s = document.createElement('span');
          s.innerText = parts[p];
          s.style.color = detectedColor;
          s.style.fontFamily = detectedFont;
          s.style.fontSize = `${currentFontSize}px`;
          s.style.fontWeight = isBold ? 'bold' : 'normal';
          s.style.fontStyle = isItalic ? 'italic' : 'normal';
          editorInput.appendChild(s);
        }
      }
    }

    // Helper to get current formatting at a selection range
    const getRangeCurrentStyle = (range: Range) => {
      let node: Node | null = range.startContainer;
      let el: HTMLElement | null =
        node.nodeType === Node.ELEMENT_NODE
          ? (node as HTMLElement)
          : node.parentElement;

      let color = detectedColor;
      let fontFamily = detectedFont;
      let fontSize = currentFontSize;
      let bold = isBold;
      let italic = isItalic;

      while (el && el !== editorInput.parentElement) {
        if (el.style && el.style.color) {
          color = normalizeColorToHex(el.style.color);
        }
        if (el.style && el.style.fontFamily) {
          fontFamily = el.style.fontFamily.replace(/['"]/g, '');
        }
        if (el.style && el.style.fontSize) {
          const sz = parseInt(el.style.fontSize, 10);
          if (!isNaN(sz) && sz > 0) fontSize = sz;
        }
        if (el.style && (el.style.fontWeight === 'bold' || parseInt(el.style.fontWeight, 10) >= 600) || el.tagName === 'B' || el.tagName === 'STRONG') {
          bold = true;
        } else if (el.style && (el.style.fontWeight === 'normal' || parseInt(el.style.fontWeight, 10) === 400)) {
          bold = false;
        }
        if (el.style && el.style.fontStyle === 'italic' || el.tagName === 'I' || el.tagName === 'EM') {
          italic = true;
        } else if (el.style && el.style.fontStyle === 'normal') {
          italic = false;
        }
        if (el === editorInput) break;
        el = el.parentElement;
      }

      return { color, fontFamily, fontSize, bold, italic };
    };

    // Helper to update toolbar controls to reflect style of current selection or caret
    const updateToolbarIndicators = (st: { color: string; fontFamily: string; fontSize: number; bold: boolean; italic: boolean }) => {
      sizeVal.innerText = `${st.fontSize}px`;
      btnBold.classList.toggle('active', st.bold);
      btnItalic.classList.toggle('active', st.italic);
      (fontPickerEl as any)?.setCurrentFont?.(st.fontFamily);
      colorPicker.value = st.color.startsWith('#') && st.color.length === 7 ? st.color : '#000000';
      quickColors.querySelectorAll('.trueedit-dot-color').forEach((el) => {
        const btn = el as HTMLButtonElement;
        const btnHex = normalizeColorToHex(btn.style.backgroundColor);
        btn.classList.toggle('active', btnHex === st.color.toLowerCase());
      });
    };

    // Selection tracking for selective formatting
    let savedRange: Range | null = null;
    const saveCurrentRange = () => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (editorInput.contains(range.commonAncestorContainer)) {
          if (!range.collapsed) {
            savedRange = range.cloneRange();
          } else {
            savedRange = null;
          }
          updateToolbarIndicators(getRangeCurrentStyle(range));
        }
      }
    };

    editorInput.addEventListener('keyup', saveCurrentRange);
    editorInput.addEventListener('mouseup', saveCurrentRange);
    editorInput.addEventListener('input', saveCurrentRange);

    const onDocSelectionChange = () => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (editorInput.contains(range.commonAncestorContainer)) {
          if (!range.collapsed) {
            savedRange = range.cloneRange();
          } else {
            savedRange = null;
          }
          updateToolbarIndicators(getRangeCurrentStyle(range));
        }
      }
    };
    document.addEventListener('selectionchange', onDocSelectionChange);

    const applyStyleUpdate = (updates: { color?: string; fontFamily?: string; fontSize?: number; bold?: boolean; italic?: boolean }) => {
      saveCurrentRange();
      const sel = window.getSelection();
      let hasAppliedSelection = false;

      if (savedRange && !savedRange.collapsed && editorInput.contains(savedRange.commonAncestorContainer)) {
        sel?.removeAllRanges();
        sel?.addRange(savedRange);

        const curStyle = getRangeCurrentStyle(savedRange);
        const targetColor = updates.color ?? curStyle.color;
        const targetFont = updates.fontFamily ?? curStyle.fontFamily;
        const targetSize = updates.fontSize ?? curStyle.fontSize;
        const targetBold = updates.bold !== undefined ? updates.bold : curStyle.bold;
        const targetItalic = updates.italic !== undefined ? updates.italic : curStyle.italic;

        const fragment = savedRange.extractContents();

        // Strip matching inline styles from children so wrapper styles cascade cleanly
        const children = fragment.querySelectorAll('*');
        children.forEach((child) => {
          const ch = child as HTMLElement;
          if (updates.color) ch.style.color = '';
          if (updates.fontFamily) ch.style.fontFamily = '';
          if (updates.fontSize) ch.style.fontSize = '';
          if (updates.bold !== undefined) {
            ch.style.fontWeight = '';
            if (ch.tagName === 'B' || ch.tagName === 'STRONG') {
              if (!targetBold) ch.style.fontWeight = 'normal';
            }
          }
          if (updates.italic !== undefined) {
            ch.style.fontStyle = '';
            if (ch.tagName === 'I' || ch.tagName === 'EM') {
              if (!targetItalic) ch.style.fontStyle = 'normal';
            }
          }
        });

        const span = document.createElement('span');
        span.style.color = targetColor;
        span.style.fontFamily = targetFont;
        span.style.fontSize = `${targetSize}px`;
        span.style.fontWeight = targetBold ? 'bold' : 'normal';
        span.style.fontStyle = targetItalic ? 'italic' : 'normal';
        span.appendChild(fragment);

        savedRange.insertNode(span);

        // Keep the formatted span selected so user can chain multiple formatting actions
        const newR = document.createRange();
        newR.selectNodeContents(span);
        sel?.removeAllRanges();
        sel?.addRange(newR);
        savedRange = newR.cloneRange();
        hasAppliedSelection = true;

        updateToolbarIndicators({
          color: targetColor,
          fontFamily: targetFont,
          fontSize: targetSize,
          bold: targetBold,
          italic: targetItalic,
        });
      }

      if (!hasAppliedSelection) {
        if (updates.color) {
          detectedColor = updates.color;
          editorInput.style.color = updates.color;
          editorInput.querySelectorAll('span').forEach((s) => {
            s.style.color = updates.color!;
          });
        }
        if (updates.fontFamily) {
          detectedFont = updates.fontFamily;
          editorInput.style.fontFamily = updates.fontFamily;
          editorInput.querySelectorAll('span').forEach((s) => {
            s.style.fontFamily = updates.fontFamily!;
          });
        }
        if (updates.fontSize) {
          currentFontSize = updates.fontSize;
          editorInput.style.fontSize = `${updates.fontSize}px`;
          editorInput.querySelectorAll('span').forEach((s) => {
            s.style.fontSize = `${updates.fontSize}px`;
          });
        }
        if (updates.bold !== undefined) {
          isBold = updates.bold;
          editorInput.style.fontWeight = isBold ? 'bold' : 'normal';
          editorInput.querySelectorAll('span').forEach((s) => {
            s.style.fontWeight = isBold ? 'bold' : 'normal';
          });
        }
        if (updates.italic !== undefined) {
          isItalic = updates.italic;
          editorInput.style.fontStyle = isItalic ? 'italic' : 'normal';
          editorInput.querySelectorAll('span').forEach((s) => {
            s.style.fontStyle = isItalic ? 'italic' : 'normal';
          });
        }

        updateToolbarIndicators({
          color: detectedColor,
          fontFamily: detectedFont,
          fontSize: currentFontSize,
          bold: isBold,
          italic: isItalic,
        });
      }
    };

    const preventFocusLoss = (btn: HTMLElement) => {
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        saveCurrentRange();
      });
    };

    const btnSave = document.createElement('button');
    btnSave.type = 'button';
    btnSave.className = 'trueedit-pop-btn trueedit-btn-save';
    btnSave.innerText = '✓ Save';
    btnSave.title = 'Save text changes (Ctrl+Enter)';

    const btnReset = document.createElement('button');
    btnReset.type = 'button';
    btnReset.className = 'trueedit-pop-btn trueedit-btn-reset';
    btnReset.innerText = '↺ Original';
    btnReset.title = 'Revert to original PDF text';

    const btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.className = 'trueedit-pop-btn trueedit-btn-delete';
    btnDelete.innerText = '🗑';
    btnDelete.title = 'Delete / Erase this text';

    const btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.className = 'trueedit-pop-btn trueedit-btn-cancel';
    btnCancel.innerText = '✕';
    btnCancel.title = 'Cancel (Esc)';

    row1.appendChild(editorInput);
    row1.appendChild(btnSave);
    row1.appendChild(btnReset);
    row1.appendChild(btnDelete);
    row1.appendChild(btnCancel);

    // Row 2: Formatting controls (Font, Size, Alignment, Bold, Italic, Color)
    const row2 = document.createElement('div');
    row2.className = 'trueedit-pop-row';

    // Searchable Font Family Picker (with Search & Add Font options)
    const fontPickerEl = createSearchableFontPicker({
      currentFont: detectedFont,
      compact: true,
      onSelect: (selectedFont) => {
        saveCurrentRange();
        detectedFont = selectedFont;
        applyStyleUpdate({ fontFamily: detectedFont });
      },
    });
    fontPickerEl.querySelector('.font-picker-btn')?.addEventListener('mousedown', () => {
      saveCurrentRange();
    });

    // Font Size Controls (- / +)
    const sizeGroup = document.createElement('div');
    sizeGroup.className = 'trueedit-size-group';

    const btnSizeDec = document.createElement('button');
    btnSizeDec.type = 'button';
    btnSizeDec.className = 'trueedit-size-btn';
    btnSizeDec.innerText = '-';
    btnSizeDec.title = 'Decrease font size';
    preventFocusLoss(btnSizeDec);

    const sizeVal = document.createElement('span');
    sizeVal.className = 'trueedit-size-val';
    sizeVal.innerText = `${currentFontSize}px`;

    const btnSizeInc = document.createElement('button');
    btnSizeInc.type = 'button';
    btnSizeInc.className = 'trueedit-size-btn';
    btnSizeInc.innerText = '+';
    btnSizeInc.title = 'Increase font size';
    preventFocusLoss(btnSizeInc);

    btnSizeDec.addEventListener('click', (e) => {
      e.stopPropagation();
      let curSz = currentFontSize;
      if (savedRange && !savedRange.collapsed && editorInput.contains(savedRange.commonAncestorContainer)) {
        curSz = getRangeCurrentStyle(savedRange).fontSize;
      }
      if (curSz > 6) {
        applyStyleUpdate({ fontSize: curSz - 1 });
      }
    });

    btnSizeInc.addEventListener('click', (e) => {
      e.stopPropagation();
      let curSz = currentFontSize;
      if (savedRange && !savedRange.collapsed && editorInput.contains(savedRange.commonAncestorContainer)) {
        curSz = getRangeCurrentStyle(savedRange).fontSize;
      }
      if (curSz < 72) {
        applyStyleUpdate({ fontSize: curSz + 1 });
      }
    });

    sizeGroup.appendChild(btnSizeDec);
    sizeGroup.appendChild(sizeVal);
    sizeGroup.appendChild(btnSizeInc);

    // Alignment controls
    const alignGroup = document.createElement('div');
    alignGroup.className = 'trueedit-align-group';

    const btnAlignLeft = document.createElement('button');
    btnAlignLeft.type = 'button';
    btnAlignLeft.className = 'trueedit-btn-align' + (currentAlign === 'left' ? ' active' : '');
    btnAlignLeft.innerHTML = ICONS.alignLeft;
    btnAlignLeft.title = 'Align Left';
    preventFocusLoss(btnAlignLeft);
    btnAlignLeft.addEventListener('click', (e) => {
      e.stopPropagation();
      currentAlign = 'left';
      editorInput.style.textAlign = 'left';
      alignGroup.querySelectorAll('.trueedit-btn-align').forEach((b) => b.classList.remove('active'));
      btnAlignLeft.classList.add('active');
    });

    const btnAlignCenter = document.createElement('button');
    btnAlignCenter.type = 'button';
    btnAlignCenter.className = 'trueedit-btn-align' + (currentAlign === 'center' ? ' active' : '');
    btnAlignCenter.innerHTML = ICONS.alignCenter;
    btnAlignCenter.title = 'Align Center';
    preventFocusLoss(btnAlignCenter);
    btnAlignCenter.addEventListener('click', (e) => {
      e.stopPropagation();
      currentAlign = 'center';
      editorInput.style.textAlign = 'center';
      alignGroup.querySelectorAll('.trueedit-btn-align').forEach((b) => b.classList.remove('active'));
      btnAlignCenter.classList.add('active');
    });

    const btnAlignRight = document.createElement('button');
    btnAlignRight.type = 'button';
    btnAlignRight.className = 'trueedit-btn-align' + (currentAlign === 'right' ? ' active' : '');
    btnAlignRight.innerHTML = ICONS.alignRight;
    btnAlignRight.title = 'Align Right';
    preventFocusLoss(btnAlignRight);
    btnAlignRight.addEventListener('click', (e) => {
      e.stopPropagation();
      currentAlign = 'right';
      editorInput.style.textAlign = 'right';
      alignGroup.querySelectorAll('.trueedit-btn-align').forEach((b) => b.classList.remove('active'));
      btnAlignRight.classList.add('active');
    });

    alignGroup.appendChild(btnAlignLeft);
    alignGroup.appendChild(btnAlignCenter);
    alignGroup.appendChild(btnAlignRight);

    // Bold button
    const btnBold = document.createElement('button');
    btnBold.type = 'button';
    btnBold.className = 'trueedit-pop-btn trueedit-btn-bold' + (isBold ? ' active' : '');
    btnBold.innerHTML = '<b>B</b>';
    btnBold.title = 'Toggle Bold (Selection or All)';
    preventFocusLoss(btnBold);
    btnBold.addEventListener('click', (e) => {
      e.stopPropagation();
      let b = isBold;
      if (savedRange && !savedRange.collapsed && editorInput.contains(savedRange.commonAncestorContainer)) {
        b = getRangeCurrentStyle(savedRange).bold;
      }
      applyStyleUpdate({ bold: !b });
    });

    // Italic button
    const btnItalic = document.createElement('button');
    btnItalic.type = 'button';
    btnItalic.className = 'trueedit-pop-btn trueedit-btn-italic' + (isItalic ? ' active' : '');
    btnItalic.innerHTML = '<i>I</i>';
    btnItalic.title = 'Toggle Italic (Selection or All)';
    preventFocusLoss(btnItalic);
    btnItalic.addEventListener('click', (e) => {
      e.stopPropagation();
      let it = isItalic;
      if (savedRange && !savedRange.collapsed && editorInput.contains(savedRange.commonAncestorContainer)) {
        it = getRangeCurrentStyle(savedRange).italic;
      }
      applyStyleUpdate({ italic: !it });
    });

    // Color controls
    const colorWrap = document.createElement('div');
    colorWrap.className = 'trueedit-color-picker-wrap';

    const colorPicker = document.createElement('input');
    colorPicker.type = 'color';
    colorPicker.className = 'trueedit-color-picker';
    colorPicker.value = detectedColor.startsWith('#') && detectedColor.length === 7 ? detectedColor : '#000000';
    colorPicker.title = 'Custom text color';
    colorPicker.addEventListener('mousedown', () => {
      saveCurrentRange();
    });

    const quickColors = document.createElement('div');
    quickColors.className = 'trueedit-quick-colors';
    const presets = [
      { color: '#000000', title: 'Black' },
      { color: '#0055ff', title: 'Dark Blue' },
      { color: '#75767a', title: 'Gray' },
      { color: '#007aff', title: 'Blue' },
      { color: '#dc2626', title: 'Red' },
      { color: '#067e41', title: 'Green' },
    ];
    // If detected original color is not in presets, prepend it as "Original"
    const hasPreset = presets.some((p) => p.color.toLowerCase() === detectedColor.toLowerCase());
    if (!hasPreset && detectedColor.startsWith('#') && detectedColor.length === 7) {
      presets.unshift({ color: detectedColor, title: `Original (${detectedColor})` });
    }
    for (const p of presets) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'trueedit-dot-color' + (p.color.toLowerCase() === detectedColor.toLowerCase() ? ' active' : '');
      dot.style.backgroundColor = p.color;
      dot.title = p.title;
      preventFocusLoss(dot);
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        applyStyleUpdate({ color: p.color });
      });
      quickColors.appendChild(dot);
    }

    colorPicker.addEventListener('input', () => {
      detectedColor = colorPicker.value;
      applyStyleUpdate({ color: detectedColor });
    });

    colorWrap.appendChild(colorPicker);

    // Position nudge controls (Move text box)
    const nudgeGroup = document.createElement('div');
    nudgeGroup.className = 'trueedit-nudge-group';
    nudgeGroup.title = 'Move text position (Left, Right, Up, Down)';

    const btnNudgeLeft = document.createElement('button');
    btnNudgeLeft.type = 'button';
    btnNudgeLeft.className = 'trueedit-nudge-btn';
    btnNudgeLeft.innerText = '←';
    btnNudgeLeft.title = 'Move left (2px)';
    preventFocusLoss(btnNudgeLeft);

    const btnNudgeRight = document.createElement('button');
    btnNudgeRight.type = 'button';
    btnNudgeRight.className = 'trueedit-nudge-btn';
    btnNudgeRight.innerText = '→';
    btnNudgeRight.title = 'Move right (2px)';
    preventFocusLoss(btnNudgeRight);

    const btnNudgeUp = document.createElement('button');
    btnNudgeUp.type = 'button';
    btnNudgeUp.className = 'trueedit-nudge-btn';
    btnNudgeUp.innerText = '↑';
    btnNudgeUp.title = 'Move up (2px)';
    preventFocusLoss(btnNudgeUp);

    const btnNudgeDown = document.createElement('button');
    btnNudgeDown.type = 'button';
    btnNudgeDown.className = 'trueedit-nudge-btn';
    btnNudgeDown.innerText = '↓';
    btnNudgeDown.title = 'Move down (2px)';
    preventFocusLoss(btnNudgeDown);

    const applyNudge = (dx: number, dy: number) => {
      const curChange = this.trueEditManager.getChange(item.id);
      const curX = curChange ? curChange.x : item.x;
      const curY = curChange ? curChange.y : item.y;
      const newX = Math.round((curX + dx) * 10) / 10;
      const newY = Math.round((curY + dy) * 10) / 10;
      
      let newPdfX = curChange?.pdfX ?? item.pdfX;
      let newPdfBaselineY = curChange?.pdfBaselineY ?? item.pdfBaselineY;
      if (newPdfX !== undefined) newPdfX = Math.round((newPdfX + dx) * 10) / 10;
      if (newPdfBaselineY !== undefined) newPdfBaselineY = Math.round((newPdfBaselineY - dy) * 10) / 10;

      if (curChange) {
        this.trueEditManager.updatePosition(item.id, newX, newY, newPdfX, newPdfBaselineY);
      }
      boxEl.style.left = `${newX * this.currentScale}px`;
      boxEl.style.top = `${newY * this.currentScale}px`;
      popover.style.left = `${Math.max(4, parseInt(popover.style.left, 10) + dx * this.currentScale)}px`;
      popover.style.top = `${Math.max(4, parseInt(popover.style.top, 10) + dy * this.currentScale)}px`;
    };

    btnNudgeLeft.addEventListener('click', (e) => { e.stopPropagation(); applyNudge(-2, 0); });
    btnNudgeRight.addEventListener('click', (e) => { e.stopPropagation(); applyNudge(2, 0); });
    btnNudgeUp.addEventListener('click', (e) => { e.stopPropagation(); applyNudge(0, -2); });
    btnNudgeDown.addEventListener('click', (e) => { e.stopPropagation(); applyNudge(0, 2); });

    nudgeGroup.appendChild(btnNudgeLeft);
    nudgeGroup.appendChild(btnNudgeRight);
    nudgeGroup.appendChild(btnNudgeUp);
    nudgeGroup.appendChild(btnNudgeDown);

    row2.appendChild(fontPickerEl);
    row2.appendChild(sizeGroup);
    row2.appendChild(alignGroup);
    row2.appendChild(btnBold);
    row2.appendChild(btnItalic);
    row2.appendChild(colorWrap);
    row2.appendChild(quickColors);
    row2.appendChild(nudgeGroup);

    popover.appendChild(row1);
    popover.appendChild(row2);

    // Stop click events inside popover from bubbling
    popover.addEventListener('mousedown', (e) => e.stopPropagation());
    popover.addEventListener('click', (e) => e.stopPropagation());

    let isCommitted = false;
    let onOutsideClick: ((e: MouseEvent) => void) | null = null;

    const closePopover = () => {
      document.removeEventListener('selectionchange', onDocSelectionChange);
      if (onOutsideClick) {
        document.removeEventListener('mousedown', onOutsideClick);
        onOutsideClick = null;
      }
      popover.remove();
    };

    const finishEdit = () => {
      if (isCommitted) return;
      isCommitted = true;
      const { plainText, spans } = serializeRichContent(
        editorInput,
        detectedFont,
        currentFontSize,
        detectedColor,
        isBold,
        isItalic
      );
      const computeMaskInfo = (): SmartMaskResult | undefined => {
        if (!pageCanvas || pageCanvas.width <= 0 || pageCanvas.height <= 0) return undefined;
        const cssW = parseFloat(pageCanvas.style.width) || pageCanvas.width;
        const cssH = parseFloat(pageCanvas.style.height) || pageCanvas.height;
        const pxPerPtX = (pageCanvas.width / cssW) * this.currentScale;
        const pxPerPtY = (pageCanvas.height / cssH) * this.currentScale;
        return computeSmartTextMask(pageCanvas, item, pxPerPtX, pxPerPtY) || undefined;
      };

      const isDeleted = plainText.trim().length === 0;
      this.trueEditManager.startOrUpdateEdit(
        item,
        plainText,
        detectedFont,
        currentFontSize,
        detectedColor,
        isDeleted,
        isBold,
        spans,
        currentAlign,
        isItalic,
        computeMaskInfo()
      );
      closePopover();
    };

    btnSave.addEventListener('click', (e) => {
      e.stopPropagation();
      finishEdit();
    });

    btnReset.addEventListener('click', (e) => {
      e.stopPropagation();
      this.trueEditManager.revertChange(item.id);
      isCommitted = true;
      closePopover();
    });

    btnDelete.addEventListener('click', (e) => {
      e.stopPropagation();
      isCommitted = true;
      let delMask: SmartMaskResult | undefined;
      if (pageCanvas && pageCanvas.width > 0 && pageCanvas.height > 0) {
        const cssW = parseFloat(pageCanvas.style.width) || pageCanvas.width;
        const cssH = parseFloat(pageCanvas.style.height) || pageCanvas.height;
        delMask =
          computeSmartTextMask(
            pageCanvas,
            item,
            (pageCanvas.width / cssW) * this.currentScale,
            (pageCanvas.height / cssH) * this.currentScale
          ) || undefined;
      }
      this.trueEditManager.startOrUpdateEdit(
        item,
        '',
        detectedFont,
        currentFontSize,
        detectedColor,
        true,
        false,
        [],
        'left',
        false,
        delMask
      );
      closePopover();
    });

    btnCancel.addEventListener('click', (e) => {
      e.stopPropagation();
      isCommitted = true;
      closePopover();
    });

    editorInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        finishEdit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        isCommitted = true;
        closePopover();
      }
    });

    // Close on outside click after small delay
    setTimeout(() => {
      onOutsideClick = (e: MouseEvent) => {
        if (!popover.contains(e.target as Node)) {
          finishEdit();
        }
      };
      document.addEventListener('mousedown', onOutsideClick);
    }, 150);

    boxEl.parentElement?.appendChild(popover);

    // Focus with small timeout to ensure DOM registration
    setTimeout(() => {
      editorInput.focus();
    }, 50);
  }

  // Render User Added Annotations (Text, Shapes, Drawings, Images)
  private renderCurrentPageAnnotations() {
    const pagesMeta = this.pdfManager.getPagesMeta();

    for (let pageIdx = 0; pageIdx < pagesMeta.length; pageIdx++) {
      const container = document.getElementById(`annLayer-${pageIdx}`);
      if (!container) continue;

      container.innerHTML = '';
      const list = this.annotationManager.getAnnotations(pageIdx);
      const selectedId = this.annotationManager.getSelectedId();

      for (const ann of list) {
        if (ann.hidden) continue;

        const el = document.createElement('div');
        el.className = `annotation-item annotation-${ann.type}`;
        el.setAttribute('data-id', ann.id);
        el.setAttribute('data-type', ann.type);
        if (ann.id === selectedId && ann.type !== 'whiteout') el.classList.add('selected');

        el.style.left = `${ann.x * this.currentScale}px`;
        el.style.top = `${ann.y * this.currentScale}px`;
        el.style.width = `${ann.width * this.currentScale}px`;
        el.style.height = `${ann.height * this.currentScale}px`;
        el.style.zIndex = ann.type === 'whiteout' ? '1' : Math.max(12, (ann.zIndex || 1) + 11).toString();
        if (ann.type === 'highlight') {
          const h = ann as HighlightAnnotation;
          el.setAttribute('data-hl-variant', h.variant);
          el.style.opacity = '1';
          el.style.mixBlendMode = h.blendMode === 'normal' ? 'normal' : 'multiply';
        } else {
          el.style.opacity = ann.opacity.toString();
        }
        el.style.transform = `rotate(${ann.rotation}deg)`;

        // Render specific inner content
        if (ann.type === 'text') {
          const t = ann as TextAnnotation;
          const textSpan = document.createElement('div');
          textSpan.className = 'annotation-text-inner';
          textSpan.innerText = t.text;
          textSpan.style.fontSize = `${t.fontSize * this.currentScale}px`;
          textSpan.style.fontFamily = t.fontFamily;
          textSpan.style.color = t.color;
          textSpan.style.backgroundColor = t.backgroundColor;
          textSpan.style.fontWeight = t.bold ? 'bold' : 'normal';
          textSpan.style.fontStyle = t.italic ? 'italic' : 'normal';
          textSpan.style.textDecoration = t.underline ? 'underline' : 'none';
          textSpan.style.textAlign = t.align;
          el.appendChild(textSpan);

          // Double click text to edit inline (supports both native dblclick and quick 2-click timer)
          let lastClickTime = 0;
          el.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            this.editAnnotationTextInline(t, textSpan);
          });
          el.addEventListener('click', (e) => {
            if (this.editingAnnotationId === ann.id) return;
            const now = Date.now();
            if (now - lastClickTime < 350) {
              e.stopPropagation();
              e.preventDefault();
              this.editAnnotationTextInline(t, textSpan);
            }
            lastClickTime = now;
          });
        } else if (ann.type === 'shape') {
          const s = ann as ShapeAnnotation;
          el.innerHTML = this.renderShapeSVG(s);
        } else if (ann.type === 'image') {
          const imgAnn = ann as ImageAnnotation;
          const img = document.createElement('img');
          img.src = imgAnn.src;
          img.style.width = '100%';
          img.style.height = '100%';
          img.style.objectFit = 'contain';
          img.draggable = false;
          el.appendChild(img);
        } else if (ann.type === 'whiteout') {
          el.style.backgroundColor = '#ffffff';
          el.style.border = 'none';
          el.style.outline = 'none';
          el.style.boxShadow = 'none';
        } else if (ann.type === 'freehand') {
          const f = ann as FreehandAnnotation;
          el.appendChild(this.renderFreehandSVG(f));
        } else if (ann.type === 'highlight') {
          const h = ann as HighlightAnnotation;
          el.appendChild(this.renderHighlightSVG(h));
        }

        // Selection & Drag Handles (hidden when actively editing inline)
        if (ann.id === selectedId && ann.type !== 'whiteout' && this.editingAnnotationId !== ann.id) {
          this.attachTransformHandles(el, ann);
        }

        // Drag to move or erase
        el.addEventListener('mousedown', (e) => {
          if ((e.target as HTMLElement).classList.contains('transform-handle')) return;
          if (this.editingAnnotationId === ann.id) return; // Allow normal text selection/typing when editing
          e.stopPropagation();
          if (this.currentTool === 'eraser' || this.currentTool === 'whiteout') {
            this.annotationManager.deleteAnnotation(ann.id);
            return;
          }
          this.annotationManager.setSelectedId(ann.id);
          this.startDraggingAnnotation(e, ann);
        });

        container.appendChild(el);
      }
    }
  }

  private renderShapeSVG(s: ShapeAnnotation): string {
    const stroke = s.strokeColor;
    const strokeWidth = s.strokeWidth * this.currentScale;
    const fill = s.fillColor && s.fillColor !== 'transparent' ? s.fillColor : 'none';

    if (s.shape === 'rectangle') {
      return `
        <svg width="100%" height="100%" style="overflow:visible;">
          <rect x="0" y="0" width="100%" height="100%" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />
        </svg>
      `;
    } else if (s.shape === 'ellipse') {
      return `
        <svg width="100%" height="100%" style="overflow:visible;">
          <ellipse cx="50%" cy="50%" rx="48%" ry="48%" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />
        </svg>
      `;
    } else if (s.shape === 'line') {
      return `
        <svg width="100%" height="100%" style="overflow:visible;">
          <line x1="0" y1="50%" x2="100%" y2="50%" stroke="${stroke}" stroke-width="${strokeWidth}" />
        </svg>
      `;
    } else if (s.shape === 'arrow') {
      return `
        <svg width="100%" height="100%" style="overflow:visible;">
          <defs>
            <marker id="arr-${s.id}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="${stroke}" />
            </marker>
          </defs>
          <line x1="0" y1="50%" x2="92%" y2="50%" stroke="${stroke}" stroke-width="${strokeWidth}" marker-end="url(#arr-${s.id})" />
        </svg>
      `;
    } else if (s.shape === 'check') {
      return `
        <svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${Math.max(3, strokeWidth)}">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      `;
    } else if (s.shape === 'cross') {
      return `
        <svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${Math.max(3, strokeWidth)}">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      `;
    }
    return '';
  }

  private renderFreehandSVG(f: FreehandAnnotation): SVGElement {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.style.overflow = 'visible';

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    let d = '';
    for (let i = 0; i < f.points.length; i++) {
      const pt = f.points[i];
      const relX = (pt.x - f.x) * this.currentScale;
      const relY = (pt.y - f.y) * this.currentScale;
      d += i === 0 ? `M ${relX} ${relY}` : ` L ${relX} ${relY}`;
    }

    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', f.strokeColor);
    path.setAttribute('stroke-width', (f.strokeWidth * this.currentScale).toString());
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');

    svg.appendChild(path);
    return svg;
  }

  private renderHighlightSVG(h: HighlightAnnotation): SVGElement {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.style.overflow = 'visible';
    svg.style.display = 'block';

    const effColor = computeEffectiveHighlightColor(h.color, h.intensity ?? 1.0);
    const borderColor = computeHighlightBorderColor(effColor);
    const op = Math.max(0.05, Math.min(0.95, h.opacity ?? 0.38));
    const borderOp = h.fillEnabled ? Math.min(0.95, op + 0.35) : op;
    const bw = (h.borderWidth > 0 ? h.borderWidth : !h.fillEnabled ? 2 : 0) * this.currentScale;

    if (h.variant === 'box' || h.variant === 'text') {
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', '0');
      rect.setAttribute('y', '0');
      rect.setAttribute('width', '100%');
      rect.setAttribute('height', '100%');
      const r = (h.borderRadius || 0) * this.currentScale;
      if (r > 0) {
        rect.setAttribute('rx', r.toString());
        rect.setAttribute('ry', r.toString());
      }
      rect.setAttribute('fill', h.fillEnabled ? effColor : 'none');
      rect.setAttribute('fill-opacity', op.toString());
      if (bw > 0) {
        rect.setAttribute('stroke', borderColor);
        rect.setAttribute('stroke-width', bw.toString());
        rect.setAttribute('stroke-opacity', borderOp.toString());
      }
      svg.appendChild(rect);
      return svg;
    }

    if (h.variant === 'circle') {
      const ell = document.createElementNS(ns, 'ellipse');
      ell.setAttribute('cx', '50%');
      ell.setAttribute('cy', '50%');
      ell.setAttribute('rx', '49.5%');
      ell.setAttribute('ry', '49.5%');
      ell.setAttribute('fill', h.fillEnabled ? effColor : 'none');
      ell.setAttribute('fill-opacity', op.toString());
      if (bw > 0) {
        ell.setAttribute('stroke', borderColor);
        ell.setAttribute('stroke-width', bw.toString());
        ell.setAttribute('stroke-opacity', borderOp.toString());
      }
      svg.appendChild(ell);
      return svg;
    }

    // 'pen' or 'underline': wrap path inside <g opacity="..."> so self-intersections blend uniformly
    const pts = h.points || [];
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('opacity', op.toString());
    const sw = Math.max(2, h.strokeWidth || 18) * this.currentScale;
    const cap = h.lineCap === 'square' ? 'square' : 'round';

    if (pts.length === 1) {
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', ((pts[0].x - h.x) * this.currentScale).toString());
      c.setAttribute('cy', ((pts[0].y - h.y) * this.currentScale).toString());
      c.setAttribute('r', (sw / 2).toString());
      c.setAttribute('fill', effColor);
      g.appendChild(c);
    } else if (pts.length >= 2) {
      const path = document.createElementNS(ns, 'path');
      let d = '';
      for (let i = 0; i < pts.length; i++) {
        const relX = (pts[i].x - h.x) * this.currentScale;
        const relY = (pts[i].y - h.y) * this.currentScale;
        d += i === 0 ? `M ${relX} ${relY}` : ` L ${relX} ${relY}`;
      }
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', effColor);
      path.setAttribute('stroke-width', sw.toString());
      path.setAttribute('stroke-linecap', cap);
      path.setAttribute('stroke-linejoin', 'round');
      g.appendChild(path);
    }

    svg.appendChild(g);
    return svg;
  }

  private attachTransformHandles(el: HTMLElement, ann: Annotation) {
    const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'rot'];
    for (const h of handles) {
      const handleEl = document.createElement('div');
      handleEl.className = `transform-handle handle-${h}`;
      handleEl.setAttribute('data-handle', h);

      handleEl.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        this.startTransformingAnnotation(e, ann, h);
      });

      el.appendChild(handleEl);
    }
  }

  private startDraggingAnnotation(e: MouseEvent, ann: Annotation) {
    const startMouseX = e.clientX;
    const startMouseY = e.clientY;
    const startAnnX = ann.x;
    const startAnnY = ann.y;
    const origPoints =
      'points' in ann && Array.isArray(ann.points)
        ? ann.points.map((pt) => ({ x: pt.x, y: pt.y }))
        : null;
    let hasMoved = false;

    const onMouseMove = (moveEvt: MouseEvent) => {
      const dx = (moveEvt.clientX - startMouseX) / this.currentScale;
      const dy = (moveEvt.clientY - startMouseY) / this.currentScale;

      if (Math.hypot(dx, dy) > 2) {
        hasMoved = true;
      }
      if (!hasMoved) return;

      const rx = Math.round(dx);
      const ry = Math.round(dy);
      const updates: any = {
        x: Math.round(startAnnX + rx),
        y: Math.round(startAnnY + ry),
      };
      if (origPoints) {
        updates.points = origPoints.map((pt) => ({ x: pt.x + rx, y: pt.y + ry }));
      }
      this.annotationManager.updateAnnotation(
        ann.id,
        updates,
        false // don't push undo stack on every pixel
      );
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      // Only record undo history / re-render if actually dragged to a new position!
      if (hasMoved) {
        this.annotationManager.updateAnnotation(ann.id, {}, true);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  private startTransformingAnnotation(e: MouseEvent, ann: Annotation, handle: string) {
    const startMouseX = e.clientX;
    const startMouseY = e.clientY;
    const startX = ann.x;
    const startY = ann.y;
    const startW = ann.width;
    const startH = ann.height;
    const origPoints =
      'points' in ann && Array.isArray(ann.points)
        ? ann.points.map((pt) => ({ x: pt.x, y: pt.y }))
        : null;
    let hasTransformed = false;

    const onMouseMove = (moveEvt: MouseEvent) => {
      const dx = (moveEvt.clientX - startMouseX) / this.currentScale;
      const dy = (moveEvt.clientY - startMouseY) / this.currentScale;

      if (Math.hypot(dx, dy) > 2) {
        hasTransformed = true;
      }
      if (!hasTransformed) return;

      if (handle === 'rot') {
        const center = {
          x: (startX + startW / 2) * this.currentScale,
          y: (startY + startH / 2) * this.currentScale,
        };
        const angleRad = Math.atan2(moveEvt.clientY - center.y, moveEvt.clientX - center.x);
        let angleDeg = Math.round((angleRad * 180) / Math.PI) + 90;
        this.annotationManager.updateAnnotation(ann.id, { rotation: angleDeg }, false);
        return;
      }

      let newW = startW;
      let newH = startH;
      let newX = startX;
      let newY = startY;

      if (handle.includes('e')) newW = Math.max(20, startW + dx);
      if (handle.includes('s')) newH = Math.max(16, startH + dy);
      if (handle.includes('w')) {
        const diff = Math.min(dx, startW - 20);
        newX = startX + diff;
        newW = startW - diff;
      }
      if (handle.includes('n')) {
        const diff = Math.min(dy, startH - 16);
        newY = startY + diff;
        newH = startH - diff;
      }

      const rx = Math.round(newX);
      const ry = Math.round(newY);
      const rw = Math.round(newW);
      const rh = Math.round(newH);
      const updates: any = {
        x: rx,
        y: ry,
        width: rw,
        height: rh,
      };
      if (origPoints && startW > 0 && startH > 0) {
        updates.points = origPoints.map((pt) => ({
          x: rx + ((pt.x - startX) / startW) * rw,
          y: ry + ((pt.y - startY) / startH) * rh,
        }));
      }

      this.annotationManager.updateAnnotation(
        ann.id,
        updates,
        false
      );
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (hasTransformed) {
        this.annotationManager.updateAnnotation(ann.id, {}, true);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  public startInlineAnnotationTextEdit(annId: string) {
    const ann = this.annotationManager.getSelectedAnnotation();
    const targetAnn = (ann && ann.id === annId ? ann : this.annotationManager.getAnnotations(this.activePageIndex).find((a) => a.id === annId)) as TextAnnotation | undefined;
    if (!targetAnn || targetAnn.type !== 'text') return;

    this.annotationManager.setSelectedId(targetAnn.id);
    const el = document.querySelector(`.annotation-item[data-id="${targetAnn.id}"]`) as HTMLElement | null;
    if (!el) return;
    const textSpan = el.querySelector('.annotation-text-inner') as HTMLElement | null;
    if (!textSpan) return;

    this.editAnnotationTextInline(targetAnn, textSpan);
  }

  private editAnnotationTextInline(ann: TextAnnotation, textSpan: HTMLElement) {
    if (this.editingAnnotationId === ann.id) return;
    this.editingAnnotationId = ann.id;

    const el = textSpan.closest('.annotation-item') as HTMLElement | null;
    el?.classList.add('is-editing');
    el?.querySelectorAll('.transform-handle').forEach((h) => ((h as HTMLElement).style.display = 'none'));

    textSpan.contentEditable = 'true';
    textSpan.spellcheck = false;
    textSpan.classList.add('inline-editing');

    textSpan.focus();

    // Select all contents so user can immediately type over placeholder or existing text
    try {
      const range = document.createRange();
      range.selectNodeContents(textSpan);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    } catch (_) {}

    // Auto-expand bounding box smoothly as user types
    const onInput = () => {
      if (!el) return;
      const scrollW = Math.ceil(textSpan.scrollWidth / this.currentScale);
      const scrollH = Math.ceil(textSpan.scrollHeight / this.currentScale);
      if (scrollW > ann.width || scrollH > ann.height) {
        const newW = Math.max(ann.width, scrollW + 16);
        const newH = Math.max(ann.height, scrollH + 8);
        el.style.width = `${newW * this.currentScale}px`;
        el.style.height = `${newH * this.currentScale}px`;
        ann.width = newW;
        ann.height = newH;
      }
    };
    textSpan.addEventListener('input', onInput);

    let isCommitted = false;
    let isCancelled = false;

    const finishEdit = () => {
      if (isCommitted) return;
      isCommitted = true;
      this.editingAnnotationId = null;

      textSpan.contentEditable = 'false';
      textSpan.classList.remove('inline-editing');
      el?.classList.remove('is-editing');
      textSpan.removeEventListener('input', onInput);
      textSpan.removeEventListener('keydown', onKeyDown);
      textSpan.removeEventListener('blur', finishEdit);

      if (isCancelled) {
        this.renderCurrentPageAnnotations();
        return;
      }

      const newText = textSpan.innerText.trim();
      if (!newText || newText === 'Type text here...' || newText === 'Double click to edit') {
        this.annotationManager.deleteAnnotation(ann.id);
      } else {
        const finalW = Math.max(60, Math.ceil(textSpan.scrollWidth / this.currentScale) + 12);
        const finalH = Math.max(24, Math.ceil(textSpan.scrollHeight / this.currentScale) + 6);
        this.annotationManager.updateAnnotation(ann.id, {
          text: newText,
          width: Math.max(ann.width, finalW),
          height: Math.max(ann.height, finalH),
        });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finishEdit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        isCancelled = true;
        textSpan.innerText = ann.text;
        finishEdit();
      }
    };

    textSpan.addEventListener('keydown', onKeyDown);
    textSpan.addEventListener('blur', finishEdit);
  }

  private showSnipActionPill(
    pageIndex: number,
    origX: number,
    origY: number,
    origW: number,
    origH: number,
    _clonedId?: string
  ) {
    document.querySelectorAll('.snip-action-pill').forEach((p) => p.remove());

    const pageContainer = document.getElementById(`pageContainer-${pageIndex}`);
    if (!pageContainer) return;

    const pill = document.createElement('div');
    pill.className = 'snip-action-pill';
    pill.style.left = `${origX * this.currentScale}px`;
    pill.style.top = `${Math.max(4, (origY - 38) * this.currentScale)}px`;
    pill.innerHTML = `
      <span class="snip-pill-label">✂️ Area Cloned</span>
      <button class="snip-btn-whiteout" title="Erase the original area underneath">Whiteout Original</button>
      <button class="snip-btn-close" title="Dismiss">✕</button>
    `;

    pill.querySelector('.snip-btn-whiteout')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.annotationManager.addWhiteout(pageIndex, Math.round(origX), Math.round(origY), Math.round(origW), Math.round(origH));
      pill.remove();
    });

    pill.querySelector('.snip-btn-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      pill.remove();
    });

    pageContainer.appendChild(pill);

    // Auto-remove pill after 10 seconds
    setTimeout(() => {
      pill.remove();
    }, 10000);
  }

  // Update Dynamic Submenu / Property Toolbar
  private updateSubmenu() {
    const sel = this.annotationManager.getSelectedAnnotation();
    const sub = this.subMenuContainer;
    sub.innerHTML = '';

    if (sel && sel.type === 'text') {
      const t = sel as TextAnnotation;
      sub.innerHTML = `
        <div class="prop-group">
          <button class="prop-btn btn-edit-text-active" id="btnEditText" title="Edit text (or double-click text box)">✏️ Edit Text</button>
        </div>
        <div class="prop-group" id="subFontPickerMount"></div>
        <div class="prop-group">
          <button class="prop-btn" id="btnFontDec">-</button>
          <span class="prop-val">${t.fontSize}px</span>
          <button class="prop-btn" id="btnFontInc">+</button>
        </div>
        <div class="prop-group">
          <button class="prop-btn ${t.bold ? 'active' : ''}" id="btnBold"><strong>B</strong></button>
          <button class="prop-btn ${t.italic ? 'active' : ''}" id="btnItalic"><em>I</em></button>
          <button class="prop-btn ${t.underline ? 'active' : ''}" id="btnUnderline"><u>U</u></button>
        </div>
        <div class="prop-group">
          <input type="color" id="pickerTextColor" value="${t.color}" title="Text color" />
          <input type="color" id="pickerTextBg" value="${t.backgroundColor === 'transparent' ? '#ffffff' : t.backgroundColor}" title="Highlight / Background color" />
        </div>
        <div class="prop-group">
          <button class="prop-btn" id="btnLayerUp" title="Bring to Front">${ICONS.layerUp}</button>
          <button class="prop-btn" id="btnLayerDown" title="Send to Back">${ICONS.layerDown}</button>
          <button class="prop-btn" id="btnDupElem" title="Duplicate">${ICONS.duplicate}</button>
          <button class="prop-btn btn-danger" id="btnDelElem" title="Delete">${ICONS.trash}</button>
        </div>
      `;

      // Mount Searchable Font Picker
      const fontMount = document.getElementById('subFontPickerMount');
      if (fontMount) {
        fontMount.appendChild(
          createSearchableFontPicker({
            currentFont: t.fontFamily || 'DM Sans',
            dropdownPosition: 'bottom',
            onSelect: (fontName) => {
              this.annotationManager.updateAnnotation(t.id, { fontFamily: fontName });
            },
          })
        );
      }

      // Handlers
      document.getElementById('btnEditText')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.startInlineAnnotationTextEdit(t.id);
      });
      document.getElementById('btnLayerUp')?.addEventListener('click', () => {
        this.annotationManager.bringToFront(t.id);
      });
      document.getElementById('btnLayerDown')?.addEventListener('click', () => {
        this.annotationManager.sendToBack(t.id);
      });
      document.getElementById('btnFontInc')?.addEventListener('click', () => {
        this.annotationManager.updateAnnotation(t.id, { fontSize: t.fontSize + 2 });
      });
      document.getElementById('btnFontDec')?.addEventListener('click', () => {
        this.annotationManager.updateAnnotation(t.id, { fontSize: Math.max(8, t.fontSize - 2) });
      });
      document.getElementById('btnBold')?.addEventListener('click', () => {
        this.annotationManager.updateAnnotation(t.id, { bold: !t.bold });
      });
      document.getElementById('btnItalic')?.addEventListener('click', () => {
        this.annotationManager.updateAnnotation(t.id, { italic: !t.italic });
      });
      document.getElementById('btnUnderline')?.addEventListener('click', () => {
        this.annotationManager.updateAnnotation(t.id, { underline: !t.underline });
      });
      document.getElementById('pickerTextColor')?.addEventListener('input', (e) => {
        this.annotationManager.updateAnnotation(t.id, {
          color: (e.target as HTMLInputElement).value,
        });
      });
      document.getElementById('pickerTextBg')?.addEventListener('input', (e) => {
        this.annotationManager.updateAnnotation(t.id, {
          backgroundColor: (e.target as HTMLInputElement).value,
        });
      });
      document.getElementById('btnDupElem')?.addEventListener('click', () => {
        this.annotationManager.duplicateAnnotation(t.id);
      });
      document.getElementById('btnDelElem')?.addEventListener('click', () => {
        this.annotationManager.deleteAnnotation(t.id);
      });
    } else if (sel && sel.type === 'shape') {
      const s = sel as ShapeAnnotation;
      sub.innerHTML = `
        <div class="prop-group">
          <label>Stroke:</label>
          <input type="color" id="pickerShapeStroke" value="${s.strokeColor}" />
          <input type="range" id="rangeStrokeWidth" min="1" max="16" value="${s.strokeWidth}" />
        </div>
        <div class="prop-group">
          <label>Fill:</label>
          <input type="color" id="pickerShapeFill" value="${s.fillColor === 'transparent' ? '#ffffff' : s.fillColor}" />
          <button class="prop-btn ${s.fillColor === 'transparent' ? 'active' : ''}" id="btnTransparentFill">No Fill</button>
        </div>
        <div class="prop-group">
          <label>Opacity:</label>
          <input type="range" id="rangeOpacity" min="10" max="100" value="${Math.round(s.opacity * 100)}" />
        </div>
        <div class="prop-group">
          <button class="prop-btn" id="btnShapeLayerUp" title="Bring to Front">${ICONS.layerUp}</button>
          <button class="prop-btn" id="btnShapeLayerDown" title="Send to Back">${ICONS.layerDown}</button>
          <button class="prop-btn" id="btnDupElem">${ICONS.duplicate}</button>
          <button class="prop-btn btn-danger" id="btnDelElem">${ICONS.trash}</button>
        </div>
      `;

      document.getElementById('btnShapeLayerUp')?.addEventListener('click', () => {
        this.annotationManager.bringToFront(s.id);
      });
      document.getElementById('btnShapeLayerDown')?.addEventListener('click', () => {
        this.annotationManager.sendToBack(s.id);
      });

      document.getElementById('pickerShapeStroke')?.addEventListener('input', (e) => {
        this.annotationManager.updateAnnotation(s.id, {
          strokeColor: (e.target as HTMLInputElement).value,
        });
      });
      document.getElementById('rangeStrokeWidth')?.addEventListener('input', (e) => {
        this.annotationManager.updateAnnotation(s.id, {
          strokeWidth: parseInt((e.target as HTMLInputElement).value, 10),
        });
      });
      document.getElementById('pickerShapeFill')?.addEventListener('input', (e) => {
        this.annotationManager.updateAnnotation(s.id, {
          fillColor: (e.target as HTMLInputElement).value,
        });
      });
      document.getElementById('btnTransparentFill')?.addEventListener('click', () => {
        this.annotationManager.updateAnnotation(s.id, { fillColor: 'transparent' });
      });
      document.getElementById('rangeOpacity')?.addEventListener('input', (e) => {
        this.annotationManager.updateAnnotation(s.id, {
          opacity: parseInt((e.target as HTMLInputElement).value, 10) / 100,
        });
      });
      document.getElementById('btnDupElem')?.addEventListener('click', () => {
        this.annotationManager.duplicateAnnotation(s.id);
      });
      document.getElementById('btnDelElem')?.addEventListener('click', () => {
        this.annotationManager.deleteAnnotation(s.id);
      });
    } else if (sel && sel.type === 'image') {
      const img = sel as ImageAnnotation;
      sub.innerHTML = `
        <div class="prop-group">
          <label>Opacity:</label>
          <input type="range" id="rangeImgOpacity" min="10" max="100" value="${Math.round((img.opacity ?? 1) * 100)}" />
        </div>
        <div class="prop-group">
          <button class="prop-btn" id="btnImgLayerUp" title="Bring to Front (Over Masks)">${ICONS.layerUp}</button>
          <button class="prop-btn" id="btnImgLayerDown" title="Send Backward">${ICONS.layerDown}</button>
          <button class="prop-btn" id="btnDupElem" title="Duplicate Image">${ICONS.duplicate}</button>
          <button class="prop-btn btn-danger" id="btnDelElem" title="Delete Image">${ICONS.trash}</button>
        </div>
      `;
      document.getElementById('rangeImgOpacity')?.addEventListener('input', (e) => {
        this.annotationManager.updateAnnotation(img.id, {
          opacity: parseInt((e.target as HTMLInputElement).value, 10) / 100,
        });
      });
      document.getElementById('btnImgLayerUp')?.addEventListener('click', () => {
        this.annotationManager.bringToFront(img.id);
      });
      document.getElementById('btnImgLayerDown')?.addEventListener('click', () => {
        this.annotationManager.sendToBack(img.id);
      });
      document.getElementById('btnDupElem')?.addEventListener('click', () => {
        this.annotationManager.duplicateAnnotation(img.id);
      });
      document.getElementById('btnDelElem')?.addEventListener('click', () => {
        this.annotationManager.deleteAnnotation(img.id);
      });
    } else if (sel && sel.type === 'highlight') {
      this.renderHighlightSubmenu(sel as HighlightAnnotation);
    } else if (this.currentTool === 'highlight') {
      this.renderHighlightSubmenu();
    } else if (this.currentTool === 'text') {
      sub.innerHTML = `
        <div class="prop-group">
          <label style="font-size: 12px; font-weight: 500; color: #4b5563;">Font:</label>
          <div id="defaultFontPickerMount"></div>
        </div>
        <div class="prop-group">
          <label style="font-size: 12px; font-weight: 500; color: #4b5563;">Size:</label>
          <button class="prop-btn" id="btnDefFontDec">-</button>
          <span class="prop-val">${this.annotationManager.currentFontSize}px</span>
          <button class="prop-btn" id="btnDefFontInc">+</button>
        </div>
        <span class="submenu-hint" style="margin-left: 10px;">
          Click anywhere on the PDF page to place new text.
        </span>
      `;
      const mount = document.getElementById('defaultFontPickerMount');
      if (mount) {
        mount.appendChild(
          createSearchableFontPicker({
            currentFont: this.annotationManager.currentFontFamily,
            dropdownPosition: 'bottom',
            onSelect: (font) => {
              this.annotationManager.currentFontFamily = font;
            },
          })
        );
      }
      document.getElementById('btnDefFontDec')?.addEventListener('click', () => {
        this.annotationManager.currentFontSize = Math.max(8, this.annotationManager.currentFontSize - 2);
        this.updateSubmenu();
      });
      document.getElementById('btnDefFontInc')?.addEventListener('click', () => {
        this.annotationManager.currentFontSize = Math.min(72, this.annotationManager.currentFontSize + 2);
        this.updateSubmenu();
      });
    } else if (this.currentTool === 'freehand') {
      sub.innerHTML = `
        <div class="prop-group">
          <label>Pen Color:</label>
          <input type="color" id="pickerPenColor" value="${this.annotationManager.currentBrushColor}" />
        </div>
        <div class="prop-group">
          <label>Width:</label>
          <input type="range" id="rangePenWidth" min="1" max="16" value="${this.annotationManager.currentBrushWidth}" />
        </div>
      `;
      document.getElementById('pickerPenColor')?.addEventListener('input', (e) => {
        this.annotationManager.currentBrushColor = (e.target as HTMLInputElement).value;
      });
      document.getElementById('rangePenWidth')?.addEventListener('input', (e) => {
        this.annotationManager.currentBrushWidth = parseInt((e.target as HTMLInputElement).value, 10);
      });
    } else if (this.currentTool === 'eraser' || this.currentTool === 'whiteout') {
      sub.innerHTML = `
        <span class="submenu-hint" style="color: #dc2626; font-weight: 600;">
          🧹 Eraser Mode: Click any text, drawing, or shape to erase it directly. Or click & drag on the page to redact / whiteout an area.
        </span>
      `;
    } else if (this.currentTool === 'crop') {
      const meta = this.pdfManager.getPagesMeta()[this.activePageIndex];
      const hasCrop = !!(meta && meta.cropBox);
      sub.innerHTML = `
        <div class="prop-group" style="align-items: center; gap: 8px;">
          <span style="display: inline-flex; align-items: center; gap: 5px; font-weight: 700; color: #0284c7; font-size: 13px;">
            ${ICONS.crop} Crop Page ${this.activePageIndex + 1}
          </span>
          <button class="btn btn-sm btn-primary" id="btnCropApply" style="padding: 4px 12px; font-size: 12px; display: inline-flex; align-items: center; gap: 4px;">
            ✓ Apply Crop
          </button>
          <button class="btn btn-sm btn-outline" id="btnCropApplyAll" style="padding: 4px 10px; font-size: 12px;" title="Apply this crop frame to all pages in document">
            Apply to All Pages
          </button>
          <button class="btn btn-sm btn-secondary" id="btnCropAutoTrim" style="padding: 4px 10px; font-size: 12px; background: #f0fdf4; color: #166534; border: 1px solid #bbf7d0;" title="Automatically detect content and trim empty white borders">
            🪄 Auto-Trim Margins
          </button>
          ${hasCrop ? `<button class="btn btn-sm btn-text-danger" id="btnCropReset" style="padding: 4px 8px; font-size: 12px;" title="Reset crop and restore full page">↺ Reset Margins</button>` : ''}
          <button class="btn btn-sm btn-text" id="btnCropCancel" style="padding: 4px 8px; font-size: 12px;">
            Cancel
          </button>
        </div>
      `;
      document.getElementById('btnCropApply')?.addEventListener('click', () => this.applyCrop(false));
      document.getElementById('btnCropApplyAll')?.addEventListener('click', () => this.applyCrop(true));
      document.getElementById('btnCropAutoTrim')?.addEventListener('click', () => this.autoTrimMargins(this.activePageIndex));
      document.getElementById('btnCropReset')?.addEventListener('click', () => this.resetCrop(this.activePageIndex));
      document.getElementById('btnCropCancel')?.addEventListener('click', () => this.setTool('select'));
    } else {
      const pageCount = this.pdfManager.getPageCount();
      if (pageCount > 0) {
        const summary = this.pdfManager.analyzePageSizes();
        const curSize = this.pdfManager.getEffectivePageSize(this.activePageIndex);
        const curLabel = PDFManager.identifyPaperSize(curSize.width, curSize.height);
        const defaultHint =
          this.currentMode === 'trueedit'
            ? 'TrueEdit™ Pro: Click on any existing text in the document to edit directly.'
            : 'Select a tool or click on any element to adjust its properties.';

        if ((summary.hasMixedSizes || summary.hasMixedOrientations) && !this.dismissedMixedBannerForSession) {
          sub.innerHTML = `
            <div class="submenu-page-size-bar mixed">
              <span class="submenu-mixed-badge">⚠️ Mixed Page Sizes (${summary.uniqueSizeCount} layouts)</span>
              <span class="submenu-size-detail">Current page: ${Math.round(curSize.width)} × ${Math.round(curSize.height)} pt (${curLabel}) · Smallest ${Math.round(summary.smallestSize.width)}×${Math.round(summary.smallestSize.height)} vs Largest ${Math.round(summary.largestSize.width)}×${Math.round(summary.largestSize.height)}</span>
              <button type="button" class="btn-submenu-unify" id="btnSubmenuUnifySizes">📐 Unify Page Sizes</button>
              <button type="button" class="btn-submenu-dismiss" id="btnDismissMixedNotice" title="Dismiss notice">×</button>
            </div>
          `;
          document.getElementById('btnSubmenuUnifySizes')?.addEventListener('click', () => {
            this.pageSizeModal.open();
          });
          document.getElementById('btnDismissMixedNotice')?.addEventListener('click', () => {
            this.dismissedMixedBannerForSession = true;
            this.updateSubmenu();
          });
        } else {
          sub.innerHTML = `
            <div class="submenu-default-row">
              <span class="submenu-hint">${defaultHint}</span>
              <div class="submenu-size-actions">
                <span class="submenu-dim-pill" title="Active page size">${Math.round(curSize.width)} × ${Math.round(curSize.height)} pt (${curLabel})</span>
                <button type="button" class="btn-submenu-resize" id="btnSubmenuUnifySizes" title="Resize or unify all pages to same layout &amp; size">📐 Page Size</button>
              </div>
            </div>
          `;
          document.getElementById('btnSubmenuUnifySizes')?.addEventListener('click', () => {
            this.pageSizeModal.open();
          });
        }
      } else {
        sub.innerHTML = `
          <span class="submenu-hint">
            ${this.currentMode === 'trueedit' ? 'TrueEdit™ Pro: Click on any existing text in the document to edit directly.' : 'Select a tool or click on any element to adjust its properties.'}
          </span>
        `;
      }
    }
  }

  private renderHighlightSubmenu(target?: HighlightAnnotation) {
    const sub = this.subMenuContainer;
    const am = this.annotationManager;

    const variant = target ? target.variant : am.currentHighlightVariant;
    const color = normalizeColorToHex(target ? target.color : am.currentHighlightColor);
    const opacity = target ? target.opacity : am.currentHighlightOpacity;
    const intensity = target ? target.intensity ?? 1.0 : am.currentHighlightIntensity;
    const blendMode = target ? target.blendMode : am.currentHighlightBlendMode;
    const fillEnabled = target ? target.fillEnabled : am.currentHighlightFillEnabled;
    const borderWidth = target ? target.borderWidth : am.currentHighlightBorderWidth;
    const borderRadius = target ? target.borderRadius : am.currentHighlightBorderRadius;
    const strokeWidth = target ? target.strokeWidth || 18 : am.currentHighlightStrokeWidth;
    const lineCap = target ? target.lineCap || 'round' : am.currentHighlightLineCap;
    const inHighlightTool = this.currentTool === 'highlight';
    const activeToolVariant = inHighlightTool ? am.currentHighlightVariant : variant;

    const isBoxOrCircle = variant === 'box' || variant === 'circle' || variant === 'text';
    const isStroke = variant === 'pen' || variant === 'underline';
    const curStyleMode = !fillEnabled ? 'outline' : borderWidth > 0 ? 'both' : 'fill';

    const modePillsHtml =
      target && !inHighlightTool
        ? target.variant === 'box' || target.variant === 'circle' || target.variant === 'text'
          ? `
            <div class="hl-sub-group">
              <span class="hl-sub-label">Shape:</span>
              <div class="hl-mode-pills">
                <button type="button" class="hl-pill-btn ${target.variant !== 'circle' ? 'active' : ''}" data-hl-shape="box">▭ Box</button>
                <button type="button" class="hl-pill-btn ${target.variant === 'circle' ? 'active' : ''}" data-hl-shape="circle">◯ Circle</button>
              </div>
            </div>
          `
          : `<div class="hl-sub-group"><span class="hl-val-badge">${target.variant === 'pen' ? '🖍️ Marker Pen' : '▁ Straight Line'}</span></div>`
        : `
          <div class="hl-sub-group">
            <div class="hl-mode-pills">
              <button type="button" class="hl-pill-btn ${activeToolVariant === 'text' ? 'active' : ''}" data-hl-v="text" title="Drag across PDF text to snap highlight bars cleanly per line">✨ Text</button>
              <button type="button" class="hl-pill-btn ${activeToolVariant === 'box' ? 'active' : ''}" data-hl-v="box" title="Drag a highlight rectangle anywhere">▭ Box</button>
              <button type="button" class="hl-pill-btn ${activeToolVariant === 'circle' ? 'active' : ''}" data-hl-v="circle" title="Drag a circle or oval highlight (Shift = perfect circle)">◯ Circle</button>
              <button type="button" class="hl-pill-btn ${activeToolVariant === 'pen' ? 'active' : ''}" data-hl-v="pen" title="Freehand marker pen (hold Shift for straight line)">🖍️ Pen</button>
              <button type="button" class="hl-pill-btn ${activeToolVariant === 'underline' ? 'active' : ''}" data-hl-v="underline" title="Straight marker strip / underline">▁ Line</button>
            </div>
          </div>
        `;

    const swatchesHtml = HIGHLIGHT_SWATCHES.map(
      (sw) => `
        <button
          type="button"
          class="hl-swatch-dot ${color.toLowerCase() === sw.hex.toLowerCase() ? 'active' : ''}"
          data-hl-color="${sw.hex}"
          title="${sw.name}"
          style="background-color: ${sw.hex};"
        ></button>
      `
    ).join('');

    const styleControlsHtml = isBoxOrCircle
      ? `
        <div class="hl-sub-group">
          <span class="hl-sub-label">Style:</span>
          <div class="hl-mode-pills">
            <button type="button" class="hl-pill-btn ${curStyleMode === 'fill' ? 'active' : ''}" data-hl-style="fill" title="Transparent filled highlight">Fill</button>
            <button type="button" class="hl-pill-btn ${curStyleMode === 'outline' ? 'active' : ''}" data-hl-style="outline" title="Hollow highlight frame / ring">Outline</button>
            <button type="button" class="hl-pill-btn ${curStyleMode === 'both' ? 'active' : ''}" data-hl-style="both" title="Transparent fill + glowing border">Both</button>
          </div>
          ${
            curStyleMode !== 'fill'
              ? `
                <select id="hlBorderWidthSel" class="hl-select-mini" title="Border thickness">
                  ${[1, 2, 3, 4, 6, 8]
                    .map((w) => `<option value="${w}" ${(borderWidth || 2) === w ? 'selected' : ''}>${w}px</option>`)
                    .join('')}
                </select>
              `
              : ''
          }
          ${
            variant === 'box' || variant === 'text'
              ? `
                <select id="hlRadiusSel" class="hl-select-mini" title="Box corner style">
                  <option value="0" ${borderRadius === 0 ? 'selected' : ''}>Sharp</option>
                  <option value="3" ${borderRadius > 0 && borderRadius < 10 ? 'selected' : ''}>Soft</option>
                  <option value="14" ${borderRadius >= 10 ? 'selected' : ''}>Pill</option>
                </select>
              `
              : ''
          }
        </div>
      `
      : '';

    const strokeControlsHtml = isStroke
      ? `
        <div class="hl-sub-group">
          <span class="hl-sub-label">Size:</span>
          <input type="range" class="hl-range" id="hlStrokeSlider" min="4" max="42" value="${Math.round(strokeWidth)}" title="Marker thickness" />
          <span class="hl-val-badge" id="hlStrokeVal">${Math.round(strokeWidth)}px</span>
          <button type="button" class="hl-toggle-btn ${lineCap === 'square' ? 'active' : ''}" id="btnHlLineCap" title="Toggle Round vs Chisel flat nib">
            ${lineCap === 'square' ? 'Chisel' : 'Round'}
          </button>
        </div>
      `
      : '';

    const tailActionsHtml = target
      ? `
        <div class="hl-sub-group">
          <button type="button" class="prop-btn" id="btnHlLayerUp" title="Bring Forward">${ICONS.layerUp}</button>
          <button type="button" class="prop-btn" id="btnHlLayerDown" title="Send Backward">${ICONS.layerDown}</button>
          <button type="button" class="prop-btn" id="btnHlDup" title="Duplicate Highlight">${ICONS.duplicate}</button>
          <button type="button" class="prop-btn btn-danger" id="btnHlDel" title="Delete Highlight">${ICONS.trash}</button>
          ${inHighlightTool ? `<button type="button" class="hl-toggle-btn" id="btnHlToSelect" title="Switch to Select mode to move or resize any element">✎ Move / Resize</button>` : ''}
        </div>
      `
      : `
        <div class="hl-sub-group">
          <button type="button" class="hl-toggle-btn" id="btnHlToSelect" title="Switch to Select mode to move, resize, or recolor existing highlights">✎ Move / Resize</button>
        </div>
      `;

    sub.innerHTML = `
      ${modePillsHtml}
      <div class="hl-sub-group">
        <div class="hl-swatches">${swatchesHtml}</div>
        <label class="hl-color-picker-btn" for="hlColorPicker" title="Choose any custom highlight color">
          <span class="hl-picker-dot" id="hlPickerDot" style="background-color: ${color};"></span>
          <span class="hl-picker-text">🎨 Color</span>
          <input type="color" class="hl-color-native" id="hlColorPicker" value="${color}" />
        </label>
      </div>
      <div class="hl-sub-group">
        <span class="hl-sub-label" title="Make color softer/lighter or richer/deeper">Tone:</span>
        <input type="range" class="hl-range" id="hlIntensitySlider" min="25" max="150" value="${Math.round(intensity * 100)}" title="Adjust color strength (Light ↔ Deep)" />
        <span class="hl-val-badge" id="hlIntensityVal">${Math.round(intensity * 100)}%</span>
      </div>
      <div class="hl-sub-group">
        <span class="hl-sub-label" title="Adjust transparency so text underneath stays visible">Opacity:</span>
        <input type="range" class="hl-range" id="hlOpacitySlider" min="10" max="90" value="${Math.round(opacity * 100)}" title="Adjust highlight transparency (10%–90%)" />
        <span class="hl-val-badge" id="hlOpacityVal">${Math.round(opacity * 100)}%</span>
      </div>
      ${styleControlsHtml}
      ${strokeControlsHtml}
      <div class="hl-sub-group">
        <button type="button" class="hl-toggle-btn ${blendMode === 'multiply' ? 'active' : ''}" id="btnHlBlend" title="Multiply blend keeps underlying dark text razor-sharp">
          ✨ Sharp Text
        </button>
      </div>
      ${tailActionsHtml}
    `;

    const applyUpdate = (updates: Partial<HighlightAnnotation>, saveHistory: boolean = true, rebuildMenu: boolean = true) => {
      if (!target || inHighlightTool) {
        if (updates.variant !== undefined && !target) am.currentHighlightVariant = updates.variant;
        if (updates.color !== undefined) am.currentHighlightColor = updates.color;
        if (updates.opacity !== undefined) am.currentHighlightOpacity = updates.opacity;
        if (updates.intensity !== undefined) am.currentHighlightIntensity = updates.intensity;
        if (updates.blendMode !== undefined) am.currentHighlightBlendMode = updates.blendMode;
        if (updates.fillEnabled !== undefined) am.currentHighlightFillEnabled = updates.fillEnabled;
        if (updates.borderWidth !== undefined) am.currentHighlightBorderWidth = updates.borderWidth;
        if (updates.borderRadius !== undefined) am.currentHighlightBorderRadius = updates.borderRadius;
        if (updates.strokeWidth !== undefined) am.currentHighlightStrokeWidth = updates.strokeWidth;
        if (updates.lineCap !== undefined) am.currentHighlightLineCap = updates.lineCap;
        this.syncHighlightModeIndicators();
      }
      if (target) {
        if (!rebuildMenu) this.suppressSubmenuRebuild = true;
        this.annotationManager.updateAnnotation(target.id, updates, saveHistory);
        this.suppressSubmenuRebuild = false;
      } else if (rebuildMenu) {
        this.updateSubmenu();
      }
    };

    // Variant switching (when creating new highlights)
    sub.querySelectorAll('[data-hl-v]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextV = btn.getAttribute('data-hl-v') as HighlightVariant;
        if (!nextV) return;
        am.currentHighlightVariant = nextV;
        if (nextV === 'text') {
          void this.pdfManager.ensurePageTextExtracted(this.activePageIndex);
        }
        if (target) {
          am.setSelectedId(null);
        }
        this.syncHighlightModeIndicators();
        this.updateSubmenu();
      });
    });

    // Shape conversion when editing existing box/circle highlight
    sub.querySelectorAll('[data-hl-shape]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextShape = btn.getAttribute('data-hl-shape') as 'box' | 'circle';
        if (nextShape) applyUpdate({ variant: nextShape }, true, true);
      });
    });

    // Swatch color clicks
    sub.querySelectorAll('[data-hl-color]').forEach((swBtn) => {
      swBtn.addEventListener('click', () => {
        const hex = swBtn.getAttribute('data-hl-color');
        if (!hex) return;
        applyUpdate({ color: hex }, true, true);
      });
    });

    // Custom color picker
    document.getElementById('hlColorPicker')?.addEventListener('input', (e) => {
      const hex = (e.target as HTMLInputElement).value;
      sub.querySelectorAll('.hl-swatch-dot').forEach((d) => d.classList.remove('active'));
      const dot = document.getElementById('hlPickerDot');
      if (dot) dot.style.backgroundColor = hex;
      applyUpdate({ color: hex }, false, false);
    });
    document.getElementById('hlColorPicker')?.addEventListener('change', () => {
      if (target) am.updateAnnotation(target.id, {}, true);
    });

    // Color Intensity / Strength slider
    const intSlider = document.getElementById('hlIntensitySlider') as HTMLInputElement | null;
    const intVal = document.getElementById('hlIntensityVal');
    intSlider?.addEventListener('input', () => {
      const val = Math.max(25, Math.min(150, parseInt(intSlider.value, 10) || 100));
      if (intVal) intVal.textContent = `${val}%`;
      applyUpdate({ intensity: val / 100 }, false, false);
    });
    intSlider?.addEventListener('change', () => {
      if (target) am.updateAnnotation(target.id, {}, true);
    });

    // Opacity / Transparency slider
    const opSlider = document.getElementById('hlOpacitySlider') as HTMLInputElement | null;
    const opVal = document.getElementById('hlOpacityVal');
    opSlider?.addEventListener('input', () => {
      const val = Math.max(10, Math.min(90, parseInt(opSlider.value, 10) || 38));
      if (opVal) opVal.textContent = `${val}%`;
      applyUpdate({ opacity: val / 100 }, false, false);
    });
    opSlider?.addEventListener('change', () => {
      if (target) am.updateAnnotation(target.id, {}, true);
    });

    // Style mode: Fill / Outline / Both
    sub.querySelectorAll('[data-hl-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-hl-style');
        if (mode === 'fill') {
          applyUpdate({ fillEnabled: true, borderWidth: 0 }, true, true);
        } else if (mode === 'outline') {
          applyUpdate({ fillEnabled: false, borderWidth: Math.max(2, borderWidth || 3) }, true, true);
        } else if (mode === 'both') {
          applyUpdate({ fillEnabled: true, borderWidth: Math.max(2, borderWidth || 2) }, true, true);
        }
      });
    });

    document.getElementById('hlBorderWidthSel')?.addEventListener('change', (e) => {
      const bw = parseInt((e.target as HTMLSelectElement).value, 10) || 2;
      applyUpdate({ borderWidth: bw }, true, true);
    });

    document.getElementById('hlRadiusSel')?.addEventListener('change', (e) => {
      const r = parseInt((e.target as HTMLSelectElement).value, 10);
      applyUpdate({ borderRadius: isNaN(r) ? 3 : r }, true, true);
    });

    // Pen / Underline stroke thickness slider
    const strokeSlider = document.getElementById('hlStrokeSlider') as HTMLInputElement | null;
    const strokeVal = document.getElementById('hlStrokeVal');
    strokeSlider?.addEventListener('input', () => {
      const sw = Math.max(4, Math.min(42, parseInt(strokeSlider.value, 10) || 18));
      if (strokeVal) strokeVal.textContent = `${sw}px`;
      applyUpdate({ strokeWidth: sw }, false, false);
    });
    strokeSlider?.addEventListener('change', () => {
      if (target) am.updateAnnotation(target.id, {}, true);
    });

    document.getElementById('btnHlLineCap')?.addEventListener('click', () => {
      applyUpdate({ lineCap: lineCap === 'square' ? 'round' : 'square' }, true, true);
    });

    document.getElementById('btnHlBlend')?.addEventListener('click', () => {
      applyUpdate({ blendMode: blendMode === 'multiply' ? 'normal' : 'multiply' }, true, true);
    });

    document.getElementById('btnHlToSelect')?.addEventListener('click', () => {
      this.setTool('select');
    });

    if (target) {
      document.getElementById('btnHlLayerUp')?.addEventListener('click', () => am.bringToFront(target.id));
      document.getElementById('btnHlLayerDown')?.addEventListener('click', () => am.sendToBack(target.id));
      document.getElementById('btnHlDup')?.addEventListener('click', () => am.duplicateAnnotation(target.id));
      document.getElementById('btnHlDel')?.addEventListener('click', () => am.deleteAnnotation(target.id));
    }
  }

  // Render Right Sidebar Layers / Elements
  private renderLayersSidebar() {
    const list = this.layersContainer;
    list.innerHTML = '';

    if (this.currentMode === 'trueedit') {
      const changes = this.trueEditManager.getChangesForPage(this.activePageIndex);
      const emptyInfo = document.getElementById('layersEmptyInfo');
      if (changes.length === 0) {
        if (emptyInfo) {
          emptyInfo.style.display = 'block';
          emptyInfo.innerText = 'No text changes on this page yet. Click any text on the page to edit it!';
        }
        return;
      }
      if (emptyInfo) emptyInfo.style.display = 'none';

      changes.forEach((change) => {
        const item = document.createElement('div');
        item.className = 'layer-item';
        const isDel = change.deleted || change.newText.trim().length === 0;
        const badgeText = isDel ? 'Deleted' : 'Text Edit';
        const badgeClass = isDel ? 'layer-badge layer-badge-deleted' : 'layer-badge';
        const displayLabel = isDel ? `Deleted: "${change.originalText}"` : change.newText.replace(/\n/g, ' ');

        item.innerHTML = `
          <div class="layer-info">
            <span class="${badgeClass}">${badgeText}</span>
            <span class="layer-name" title="${displayLabel}">${displayLabel}</span>
          </div>
          <div class="layer-actions">
            <button class="btn-icon btn-revert" title="${isDel ? 'Restore deleted text' : 'Revert to original text'}">${isDel ? 'Restore' : 'Revert'}</button>
          </div>
        `;
        item.querySelector('.btn-revert')?.addEventListener('click', () => {
          this.trueEditManager.revertChange(change.id);
        });
        list.appendChild(item);
      });
      return;
    }

    // Annotate mode: display layer list
    const annotations = this.annotationManager.getAnnotations(this.activePageIndex);
    const emptyInfo = document.getElementById('layersEmptyInfo');

    if (annotations.length === 0) {
      if (emptyInfo) {
        emptyInfo.style.display = 'block';
        emptyInfo.innerText = 'Use the toolbar to modify or add text, upload images, and annotate with ease.';
      }
      return;
    }
    if (emptyInfo) emptyInfo.style.display = 'none';

    // Show from top zIndex to bottom
    const sorted = annotations.slice().sort((a, b) => b.zIndex - a.zIndex);
    const selId = this.annotationManager.getSelectedId();

    sorted.forEach((ann) => {
      const item = document.createElement('div');
      item.className = `layer-item ${ann.id === selId ? 'active' : ''}`;

      let label = ann.type.toUpperCase();
      let swatchHtml = '';
      if (ann.type === 'text') {
        label = `Text: "${(ann as TextAnnotation).text.substring(0, 15)}..."`;
      } else if (ann.type === 'shape') {
        label = `Shape (${(ann as ShapeAnnotation).shape})`;
      } else if (ann.type === 'image') {
        label = `Image (${ann.width}x${ann.height})`;
      } else if (ann.type === 'whiteout') {
        label = `Whiteout`;
      } else if (ann.type === 'highlight') {
        const hl = ann as HighlightAnnotation;
        const effColor = computeEffectiveHighlightColor(hl.color, hl.intensity ?? 1.0);
        const pct = Math.round((hl.opacity ?? 0.38) * 100);
        const vMap: Record<HighlightVariant, string> = {
          text: 'Text',
          box: 'Box',
          circle: 'Circle',
          pen: 'Pen',
          underline: 'Line',
        };
        label = `Highlight (${vMap[hl.variant] || hl.variant} · ${pct}%)`;
        swatchHtml = `<span class="layer-color-swatch" style="background:${effColor}; opacity:${Math.max(0.35, hl.opacity ?? 0.38)};"></span>`;
      }

      item.innerHTML = `
        <div class="layer-info">
          <span class="layer-icon">${swatchHtml || ICONS.layers}</span>
          <span class="layer-name">${label}</span>
        </div>
        <div class="layer-actions">
          <button class="btn-layer-up" title="Bring Forward">${ICONS.layerUp}</button>
          <button class="btn-layer-down" title="Send Backward">${ICONS.layerDown}</button>
          <button class="btn-layer-del" title="Delete">${ICONS.trash}</button>
        </div>
      `;

      item.addEventListener('click', () => {
        this.annotationManager.setSelectedId(ann.id);
      });

      item.querySelector('.btn-layer-up')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.annotationManager.bringToFront(ann.id);
      });

      item.querySelector('.btn-layer-down')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.annotationManager.sendToBack(ann.id);
      });

      item.querySelector('.btn-layer-del')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.annotationManager.deleteAnnotation(ann.id);
      });

      list.appendChild(item);
    });
  }

  // Render Thumbnails in Left Sidebar
  private async renderThumbnails() {
    const thumbSession = ++this.thumbSessionId;
    this.previewPagesContainer.innerHTML = '';
    const pagesMeta = this.pdfManager.getPagesMeta();
    const sizeSummary = this.pdfManager.analyzePageSizes();
    const thumbFrag = document.createDocumentFragment();
    const thumbQueue: Array<{ pageIndex: number; img: HTMLImageElement }> = [];

    for (let i = 0; i < pagesMeta.length; i++) {
      const effSize = this.pdfManager.getEffectivePageSize(i);
      const isMismatch =
        sizeSummary.hasMixedSizes &&
        (Math.abs(effSize.width - sizeSummary.mostCommonSize.width) > 2.5 ||
          Math.abs(effSize.height - sizeSummary.mostCommonSize.height) > 2.5);
      const sizeLabel = PDFManager.identifyPaperSize(effSize.width, effSize.height);

      const thumbItem = document.createElement('div');
      thumbItem.className = `thumb-item ${i === this.activePageIndex ? 'active' : ''}`;
      thumbItem.id = `thumbItem-${i}`;
      thumbItem.title = `Page ${i + 1}: ${Math.round(effSize.width)} × ${Math.round(effSize.height)} pt (${sizeLabel})`;
      thumbItem.setAttribute('draggable', 'true');

      // Drag and drop events for reordering
      thumbItem.addEventListener('dragstart', (e) => {
        this.draggedThumbnailIndex = i;
        thumbItem.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', i.toString());
        }
      });

      thumbItem.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (this.draggedThumbnailIndex === null || this.draggedThumbnailIndex === i) return;
        const rect = thumbItem.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        thumbItem.classList.remove('drag-over-top', 'drag-over-bottom');
        if (e.clientY < midY) {
          thumbItem.classList.add('drag-over-top');
        } else {
          thumbItem.classList.add('drag-over-bottom');
        }
      });

      thumbItem.addEventListener('dragleave', () => {
        thumbItem.classList.remove('drag-over-top', 'drag-over-bottom');
      });

      thumbItem.addEventListener('drop', async (e) => {
        e.preventDefault();
        thumbItem.classList.remove('drag-over-top', 'drag-over-bottom');
        const fromIdx = this.draggedThumbnailIndex;
        if (fromIdx === null || fromIdx === i) return;

        const rect = thumbItem.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        let toIdx = e.clientY < midY ? i : i + 1;
        if (fromIdx < toIdx) toIdx--; // adjust for removal
        toIdx = Math.max(0, Math.min(toIdx, pagesMeta.length - 1));

        if (fromIdx !== toIdx) {
          await this.movePage(fromIdx, toIdx);
        }
      });

      thumbItem.addEventListener('dragend', () => {
        this.draggedThumbnailIndex = null;
        document.querySelectorAll('.thumb-item').forEach((el) => {
          el.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom');
        });
      });

      const img = document.createElement('img');
      img.className = 'thumb-img';
      img.alt = `Page ${i + 1}`;

      const metaRow = document.createElement('div');
      metaRow.className = 'thumb-meta-row';

      const pageNumber = document.createElement('span');
      pageNumber.className = 'thumb-number';
      pageNumber.innerText = (i + 1).toString();
      metaRow.appendChild(pageNumber);

      if (sizeSummary.hasMixedSizes || sizeSummary.hasMixedOrientations) {
        const sizeBadge = document.createElement('span');
        sizeBadge.className = `thumb-size-badge ${isMismatch ? 'mismatch' : ''}`;
        sizeBadge.innerText = `${Math.round(effSize.width)}×${Math.round(effSize.height)}`;
        sizeBadge.title = isMismatch
          ? `Different size from majority (${sizeLabel}) — click Page Size tool to unify`
          : sizeLabel;
        metaRow.appendChild(sizeBadge);
      }

      // Page action buttons overlay (Up, Down, Duplicate, Quick Image Export, Rotate Left/Right, Delete)
      const actions = document.createElement('div');
      actions.className = 'thumb-actions';
      actions.innerHTML = `
        <button class="thumb-act-btn" data-act="move-up" title="Move page up (earlier in document)" ${i === 0 ? 'disabled style="opacity:0.3;cursor:not-allowed;"' : ''}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"/></svg>
        </button>
        <button class="thumb-act-btn" data-act="move-down" title="Move page down (later in document)" ${i === pagesMeta.length - 1 ? 'disabled style="opacity:0.3;cursor:not-allowed;"' : ''}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
        <button class="thumb-act-btn" data-act="dup" title="Duplicate page">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        </button>
        <button class="thumb-act-btn" data-act="export-img" title="Download page as image (PNG)">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
        </button>
        <button class="thumb-act-btn" data-act="rot-ccw" title="Rotate left 90°">${ICONS.rotateCcw}</button>
        <button class="thumb-act-btn" data-act="rot-cw" title="Rotate right 90°">${ICONS.rotateCw}</button>
        <button class="thumb-act-btn thumb-act-del" data-act="del" title="Delete page">${ICONS.trash}</button>
      `;

      thumbItem.appendChild(img);
      thumbItem.appendChild(metaRow);
      thumbItem.appendChild(actions);
      thumbFrag.appendChild(thumbItem);

      // Queue throttled thumbnail generation
      thumbQueue.push({ pageIndex: i, img });

      // Click to scroll to page
      thumbItem.addEventListener('click', () => {
        this.scrollToPage(i);
      });

      // Actions
      actions.querySelector('[data-act="move-up"]')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (i > 0) {
          await this.movePage(i, i - 1);
        }
      });

      actions.querySelector('[data-act="move-down"]')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (i < this.pdfManager.getPageCount() - 1) {
          await this.movePage(i, i + 1);
        }
      });

      actions.querySelector('[data-act="dup"]')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        await this.duplicatePage(i);
      });

      actions.querySelector('[data-act="export-img"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openExportImagesModal(i);
      });

      actions.querySelector('[data-act="rot-ccw"]')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        this.pdfManager.rotatePage(i, -90);
        await this.renderDocumentPages();
        await this.renderThumbnails();
        this.updateMixedSizeIndicators();
        this.updateSubmenu();
      });

      actions.querySelector('[data-act="rot-cw"]')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        this.pdfManager.rotatePage(i, 90);
        await this.renderDocumentPages();
        await this.renderThumbnails();
        this.updateMixedSizeIndicators();
        this.updateSubmenu();
      });

      actions.querySelector('[data-act="del"]')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        await this.deletePage(i);
      });
    }

    this.previewPagesContainer.appendChild(thumbFrag);

    // Run throttled thumbnail renders (max 3 concurrent) without starving main PDF page rendering
    if (thumbQueue.length > 0) {
      let nextThumbIdx = 0;
      const workerCount = Math.min(3, thumbQueue.length);
      for (let w = 0; w < workerCount; w++) {
        void (async () => {
          while (nextThumbIdx < thumbQueue.length) {
            if (thumbSession !== this.thumbSessionId) return;
            const item = thumbQueue[nextThumbIdx++];
            try {
              const dataUrl = await this.pdfManager.generateThumbnail(item.pageIndex);
              if (thumbSession === this.thumbSessionId) {
                item.img.src = dataUrl;
              }
            } catch (_) {}
          }
        })();
      }
    }
  }

  // Page reordering, duplication & deletion methods
  async movePage(fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    const pageCount = this.pdfManager.getPageCount();
    if (fromIndex >= pageCount || toIndex >= pageCount) return;

    this.pdfManager.movePage(fromIndex, toIndex);
    this.annotationManager.movePage(fromIndex, toIndex);
    this.trueEditManager.movePage(fromIndex, toIndex);

    this.activePageIndex = toIndex;
    await this.renderDocumentPages();
    await this.renderThumbnails();
    this.updateMixedSizeIndicators();
    this.updateSubmenu();
    this.scrollToPage(toIndex);
    this.updateViewbar();
  }

  async duplicatePage(pageIndex: number) {
    const newIndex = this.pdfManager.duplicatePage(pageIndex);
    this.annotationManager.duplicatePage(pageIndex);
    this.trueEditManager.duplicatePage(pageIndex);

    this.activePageIndex = newIndex;
    await this.renderDocumentPages();
    await this.renderThumbnails();
    this.updateMixedSizeIndicators();
    this.updateSubmenu();
    this.scrollToPage(newIndex);
    this.updateViewbar();
  }

  async deletePage(pageIndex: number) {
    if (this.pdfManager.getPageCount() <= 1) {
      alert('A document must have at least one page.');
      return;
    }
    if (confirm(`Are you sure you want to delete page ${pageIndex + 1}?`)) {
      this.pdfManager.deletePage(pageIndex);
      this.annotationManager.removePage(pageIndex);
      this.trueEditManager.removePage(pageIndex);

      this.activePageIndex = Math.max(0, Math.min(pageIndex, this.pdfManager.getPageCount() - 1));
      await this.renderDocumentPages();
      await this.renderThumbnails();
      this.updateMixedSizeIndicators();
      this.updateSubmenu();
      this.scrollToPage(this.activePageIndex);
      this.updateViewbar();
    }
  }

  // Update live file size badge in header
  private updateFileSizeBadge(byteLength?: number) {
    if (byteLength !== undefined) {
      this.currentFileSize = byteLength;
    } else {
      const origBytes = this.pdfManager.getOriginalBytes();
      this.currentFileSize = origBytes ? origBytes.byteLength : 0;
    }

    const badge = document.getElementById('fileSizeBadge');
    const textEl = document.getElementById('fileSizeText');
    const btnMerge = document.getElementById('btnHeaderMergePDF');
    const btnCompress = document.getElementById('btnHeaderCompress');
    const btnExportImgs = document.getElementById('btnHeaderExportImages');

    if (btnMerge) btnMerge.style.display = 'inline-flex';

    if (badge && textEl) {
      if (this.currentFileSize > 0) {
        badge.style.display = 'inline-flex';
        textEl.textContent = this.formatBytes(this.currentFileSize);
        if (btnCompress) btnCompress.style.display = 'inline-flex';
        if (btnExportImgs) btnExportImgs.style.display = 'inline-flex';
      } else {
        badge.style.display = 'none';
        if (btnCompress) btnCompress.style.display = 'none';
        if (btnExportImgs) btnExportImgs.style.display = 'none';
      }
    }
  }

  private formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  private parsePageRange(rangeStr: string, totalPages: number): number[] {
    const indices = new Set<number>();
    const parts = rangeStr.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);

    for (const part of parts) {
      if (part.includes('-')) {
        const [startStr, endStr] = part.split('-');
        const start = parseInt(startStr, 10);
        const end = parseInt(endStr, 10);
        if (!isNaN(start) && !isNaN(end)) {
          const min = Math.max(1, Math.min(start, end));
          const max = Math.min(totalPages, Math.max(start, end));
          for (let p = min; p <= max; p++) {
            indices.add(p - 1);
          }
        }
      } else {
        const p = parseInt(part, 10);
        if (!isNaN(p) && p >= 1 && p <= totalPages) {
          indices.add(p - 1);
        }
      }
    }
    return Array.from(indices).sort((a, b) => a - b);
  }

  // Export Images modal logic (With full compression and file size control)
  private openExportImagesModal(targetPageIndex?: number) {
    if (this.pdfManager.getPageCount() === 0) {
      alert('Please open a PDF document first.');
      return;
    }
    const modal = document.getElementById('exportImagesModal');
    if (!modal) return;

    if (targetPageIndex !== undefined) {
      this.activePageIndex = targetPageIndex;
      const currentRadio = document.querySelector('input[name="exportImgScope"][value="current"]') as HTMLInputElement | null;
      if (currentRadio) currentRadio.checked = true;
      const customInput = document.getElementById('exportImgCustomRange') as HTMLInputElement | null;
      if (customInput) customInput.disabled = true;
    }

    const curPageEl = document.getElementById('exportImgCurrentPage');
    if (curPageEl) curPageEl.innerText = (this.activePageIndex + 1).toString();

    const totalEl = document.getElementById('exportImgTotalPages');
    if (totalEl) totalEl.innerText = this.pdfManager.getPageCount().toString();

    document.getElementById('exportImgProgressSection')?.classList.add('hidden');
    this.updateImageSizeEstimation();
    modal.classList.remove('hidden');
  }

  private updateImageSizeEstimation() {
    const formatRadio = document.querySelector('input[name="exportImgFormat"]:checked') as HTMLInputElement | null;
    const format = formatRadio?.value || 'jpeg';

    const dpiSelect = document.getElementById('exportImgDpiSelect') as HTMLSelectElement | null;
    const scale = parseFloat(dpiSelect?.value || '1.5');

    const slider = document.getElementById('imgQualitySlider') as HTMLInputElement | null;
    const quality = (slider ? parseInt(slider.value, 10) : 75) / 100;

    const sliderGroup = document.getElementById('imgQualitySliderGroup');
    if (sliderGroup) {
      sliderGroup.style.opacity = format === 'png' ? '0.5' : '1.0';
      sliderGroup.style.pointerEvents = format === 'png' ? 'none' : 'auto';
    }

    // Estimate file size based on page dimensions, scale, and format/quality
    const meta = this.pdfManager.getPageMeta(this.activePageIndex);
    const ptW = meta ? (meta.cropBox ? meta.cropBox.width : meta.width) : 595;
    const ptH = meta ? (meta.cropBox ? meta.cropBox.height : meta.height) : 842;
    const pixels = (ptW * scale) * (ptH * scale);

    let estBytes = 0;
    if (format === 'png') {
      estBytes = Math.round(pixels * 0.55);
    } else if (format === 'webp') {
      estBytes = Math.round(pixels * 0.11 * Math.max(0.2, quality));
    } else {
      estBytes = Math.round(pixels * 0.15 * Math.max(0.25, quality));
    }

    const badge = document.getElementById('exportImgEstSizeBadge');
    if (badge) {
      badge.innerText = `~${this.formatBytes(estBytes)} per page`;
    }

    const pill = document.getElementById('exportImgCompressionPill');
    if (pill) {
      if (estBytes < 350 * 1024) {
        pill.innerText = '⚡ High Compression (Small File)';
        pill.style.background = '#e0f2fe';
        pill.style.color = '#0369a1';
      } else if (estBytes < 1000 * 1024) {
        pill.innerText = '📄 Balanced Compression';
        pill.style.background = '#dcfce7';
        pill.style.color = '#15803d';
      } else {
        pill.innerText = '💎 High Quality / Larger Size';
        pill.style.background = '#fef3c7';
        pill.style.color = '#b45309';
      }
    }
  }

  private async executeExportImages() {
    const totalPages = this.pdfManager.getPageCount();
    const formatRadio = document.querySelector('input[name="exportImgFormat"]:checked') as HTMLInputElement | null;
    const format = (formatRadio?.value || 'jpeg') as 'png' | 'jpeg' | 'webp';

    const dpiSelect = document.getElementById('exportImgDpiSelect') as HTMLSelectElement | null;
    const scale = parseFloat(dpiSelect?.value || '1.5');

    const slider = document.getElementById('imgQualitySlider') as HTMLInputElement | null;
    const quality = (slider ? parseInt(slider.value, 10) : 75) / 100;

    const scopeRadio = document.querySelector('input[name="exportImgScope"]:checked') as HTMLInputElement | null;
    const scope = scopeRadio ? scopeRadio.value : 'current';

    let pageIndices: number[] = [];
    if (scope === 'current') {
      pageIndices = [this.activePageIndex];
    } else if (scope === 'all') {
      for (let i = 0; i < totalPages; i++) pageIndices.push(i);
    } else {
      const customInput = document.getElementById('exportImgCustomRange') as HTMLInputElement | null;
      const rangeStr = customInput?.value.trim() || '';
      pageIndices = this.parsePageRange(rangeStr, totalPages);
      if (pageIndices.length === 0) {
        alert(`Please enter valid page numbers between 1 and ${totalPages} (e.g. 1, 3).`);
        return;
      }
    }

    const progressSection = document.getElementById('exportImgProgressSection');
    const statusText = document.getElementById('exportImgStatusText');
    const barEl = document.getElementById('exportImgProgressBarFill');
    progressSection?.classList.remove('hidden');

    try {
      if (pageIndices.length === 1) {
        if (statusText) statusText.innerText = 'Generating compressed image...';
        if (barEl) barEl.style.width = '70%';
        await ExportEngine.exportSinglePageImage(
          this.pdfManager,
          this.annotationManager,
          this.trueEditManager,
          pageIndices[0],
          format,
          scale,
          quality,
          this.pdfManager.getFileName()
        );
      } else {
        await ExportEngine.exportPagesToZip(
          this.pdfManager,
          this.annotationManager,
          this.trueEditManager,
          pageIndices,
          format,
          scale,
          quality,
          this.pdfManager.getFileName(),
          (percent, status) => {
            if (barEl) barEl.style.width = `${percent}%`;
            if (statusText) statusText.innerText = status;
          }
        );
      }

      document.getElementById('exportImagesModal')?.classList.add('hidden');
      confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
    } catch (err) {
      progressSection?.classList.add('hidden');
      alert('Failed to export images: ' + (err as Error).message);
    }
  }

  private scrollToPage(pageIndex: number) {
    this.activePageIndex = pageIndex;
    const pageContainer = document.getElementById(`pageContainer-${pageIndex}`);
    if (pageContainer) {
      pageContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    this.updateViewbar();
    this.renderLayersSidebar();
    // Highlight thumbnail
    document.querySelectorAll('.thumb-item').forEach((item, idx) => {
      item.classList.toggle('active', idx === pageIndex);
    });
    this.renderTrueEditOverlays();
  }

  private updateViewbar() {
    const totalPages = this.pdfManager.getPageCount();
    const info = document.getElementById('viewbarPageInfo');
    if (info) {
      info.innerText = `Page ${this.activePageIndex + 1} of ${totalPages || 1}`;
    }
    const zoomText = document.getElementById('viewbarZoomText');
    if (zoomText) {
      zoomText.innerText = `${Math.round(this.currentScale * 100)}%`;
    }
  }

  private async setScale(newScale: number) {
    this.currentScale = Math.round(newScale * 100) / 100;
    await this.renderDocumentPages();
    this.updateViewbar();
  }

  private fitToWidth() {
    const scroller = document.getElementById('viewportScroller');
    const firstPage = this.pdfManager.getPageMeta(0);
    if (scroller && firstPage) {
      const availWidth = scroller.clientWidth - 80;
      const scale = availWidth / firstPage.width;
      this.setScale(scale);
    }
  }

  private fitToPage() {
    const scroller = document.getElementById('viewportScroller');
    const firstPage = this.pdfManager.getPageMeta(0);
    if (scroller && firstPage) {
      const availHeight = scroller.clientHeight - 80;
      const scale = availHeight / firstPage.height;
      this.setScale(scale);
    }
  }

  // Export PDF & Trigger Download (opens Download & Compression Studio)
  private handleExport() {
    if (this.pdfManager.getPageCount() === 0) {
      alert('Please open a PDF file first!');
      return;
    }
    this.exportCompressModal.open('vector');
  }

  private showProcessingModal(title: string, desc: string) {
    const modal = document.getElementById('processingModal');
    if (modal) {
      modal.classList.remove('hidden');
      document.getElementById('processingTitle')!.innerText = title;
      document.getElementById('processingDesc')!.innerText = desc;
      document.getElementById('progressBarFill')!.style.width = '10%';
    }
  }

  private updateProcessingProgress(percent: number, statusText: string) {
    const fill = document.getElementById('progressBarFill');
    const desc = document.getElementById('processingDesc');
    if (fill) fill.style.width = `${percent}%`;
    if (desc) desc.innerText = statusText;
  }

  private hideProcessingModal() {
    document.getElementById('processingModal')?.classList.add('hidden');
  }

  // Rotate current active page
  private async rotateCurrentPage(deltaDeg: number) {
    if (this.pdfManager.getPageCount() === 0) return;
    this.pdfManager.rotatePage(this.activePageIndex, deltaDeg);
    await this.renderDocumentPages();
    await this.renderThumbnails();
    this.updateMixedSizeIndicators();
    this.updateSubmenu();
    this.scrollToPage(this.activePageIndex);
  }

  // Rotate all pages in document
  private async rotateAllPages(deltaDeg: number) {
    if (this.pdfManager.getPageCount() === 0) return;
    this.pdfManager.rotateAllPages(deltaDeg);
    await this.renderDocumentPages();
    await this.renderThumbnails();
    this.updateMixedSizeIndicators();
    this.updateSubmenu();
    this.scrollToPage(this.activePageIndex);
  }

  // Convert multiple image files directly to a new PDF document
  private async handleImagesToPDF(files: File[]) {
    if (!files || files.length === 0) return;
    try {
      this.showProcessingModal('Converting Images to PDF...', 'Embedding images into high-resolution pages...');
      const pdfBytes = await ExportEngine.createPDFFromImages(files);
      const fileName = files.length === 1 
        ? files[0].name.replace(/\.[^/.]+$/, '') + '.pdf'
        : `Images_Document_${Date.now()}.pdf`;
      await this.loadPDFBuffer(pdfBytes.buffer as ArrayBuffer, fileName);
    } catch (err) {
      this.hideProcessingModal();
      console.error('Failed to convert images to PDF:', err);
      alert('Could not convert images to PDF: ' + (err as Error).message);
    }
  }

  // Add one or more images as new full pages in current PDF
  private async handleAddImagePages(files: File[]) {
    if (!files || files.length === 0) return;
    try {
      this.showProcessingModal('Adding Image Pages...', 'Processing image dimensions...');
      let lastIndex = this.activePageIndex;
      for (const file of files) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });

        const { natW, natH } = await new Promise<{ natW: number; natH: number }>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ natW: img.naturalWidth || img.width || 800, natH: img.naturalHeight || img.height || 1100 });
          img.onerror = () => resolve({ natW: 800, natH: 1100 });
          img.src = dataUrl;
        });

        lastIndex = this.pdfManager.addImagePage(dataUrl, natW, natH, lastIndex);
      }
      this.hideProcessingModal();
      await this.renderDocumentPages();
      await this.renderThumbnails();
      this.updateMixedSizeIndicators();
      this.updateSubmenu();
      this.scrollToPage(lastIndex);
    } catch (err) {
      this.hideProcessingModal();
      console.error('Failed to add image page:', err);
      alert('Could not add image page: ' + (err as Error).message);
    }
  }

  // Render Interactive Crop Overlay on Active Page
  private renderCropOverlay(pageIndex: number) {
    this.removeCropOverlay();
    const pageContainer = document.getElementById(`pageContainer-${pageIndex}`);
    if (!pageContainer) return;

    const meta = this.pdfManager.getPageMeta(pageIndex);
    if (!meta) return;

    const pageW = meta.width * this.currentScale;
    const pageH = meta.height * this.currentScale;

    let initX: number, initY: number, initW: number, initH: number;
    if (meta.cropBox) {
      initX = meta.cropBox.x * this.currentScale;
      initY = meta.cropBox.y * this.currentScale;
      initW = meta.cropBox.width * this.currentScale;
      initH = meta.cropBox.height * this.currentScale;
    } else {
      initW = Math.round(pageW * 0.9);
      initH = Math.round(pageH * 0.9);
      initX = Math.round((pageW - initW) / 2);
      initY = Math.round((pageH - initH) / 2);
    }

    this.activeCropState = {
      pageIndex,
      x: initX,
      y: initY,
      width: initW,
      height: initH,
    };

    const overlay = document.createElement('div');
    overlay.className = 'crop-overlay';
    overlay.id = 'activeCropOverlay';

    // 4 Shades around crop box
    const shadeTop = document.createElement('div');
    shadeTop.className = 'crop-shade';
    const shadeBottom = document.createElement('div');
    shadeBottom.className = 'crop-shade';
    const shadeLeft = document.createElement('div');
    shadeLeft.className = 'crop-shade';
    const shadeRight = document.createElement('div');
    shadeRight.className = 'crop-shade';

    // Crop box
    const box = document.createElement('div');
    box.className = 'crop-box';

    // Rule of thirds grid lines
    const gridH1 = document.createElement('div');
    gridH1.className = 'crop-grid-line horizontal';
    gridH1.style.top = '33.33%';
    const gridH2 = document.createElement('div');
    gridH2.className = 'crop-grid-line horizontal';
    gridH2.style.top = '66.66%';
    const gridV1 = document.createElement('div');
    gridV1.className = 'crop-grid-line vertical';
    gridV1.style.left = '33.33%';
    const gridV2 = document.createElement('div');
    gridV2.className = 'crop-grid-line vertical';
    gridV2.style.left = '66.66%';
    box.appendChild(gridH1);
    box.appendChild(gridH2);
    box.appendChild(gridV1);
    box.appendChild(gridV2);

    // Dimension badge
    const badge = document.createElement('div');
    badge.className = 'crop-badge';
    box.appendChild(badge);

    // 8 Resize handles
    const handlePositions = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
    handlePositions.forEach((pos) => {
      const h = document.createElement('div');
      h.className = `crop-handle handle-${pos}`;
      h.setAttribute('data-handle', pos);
      box.appendChild(h);
    });

    overlay.appendChild(shadeTop);
    overlay.appendChild(shadeBottom);
    overlay.appendChild(shadeLeft);
    overlay.appendChild(shadeRight);
    overlay.appendChild(box);
    pageContainer.appendChild(overlay);

    const updateBoxUI = () => {
      if (!this.activeCropState) return;
      const { x, y, width: w, height: h } = this.activeCropState;

      box.style.left = `${x}px`;
      box.style.top = `${y}px`;
      box.style.width = `${w}px`;
      box.style.height = `${h}px`;

      shadeTop.style.top = '0px';
      shadeTop.style.left = '0px';
      shadeTop.style.width = '100%';
      shadeTop.style.height = `${Math.max(0, y)}px`;

      shadeBottom.style.top = `${y + h}px`;
      shadeBottom.style.left = '0px';
      shadeBottom.style.width = '100%';
      shadeBottom.style.height = `${Math.max(0, pageH - (y + h))}px`;

      shadeLeft.style.top = `${y}px`;
      shadeLeft.style.left = '0px';
      shadeLeft.style.width = `${Math.max(0, x)}px`;
      shadeLeft.style.height = `${h}px`;

      shadeRight.style.top = `${y}px`;
      shadeRight.style.left = `${x + w}px`;
      shadeRight.style.width = `${Math.max(0, pageW - (x + w))}px`;
      shadeRight.style.height = `${h}px`;

      const ptW = Math.round(w / this.currentScale);
      const ptH = Math.round(h / this.currentScale);
      badge.innerText = `✂ ${ptW} × ${ptH} pt`;
    };

    updateBoxUI();

    // Box move / handle resize events
    let isDragging = false;
    let dragMode: 'move' | string = 'move';
    let startMouseX = 0;
    let startMouseY = 0;
    let startBox = { x: initX, y: initY, w: initW, h: initH };

    const onMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const handle = (e.target as HTMLElement).getAttribute('data-handle');
      dragMode = handle || 'move';
      isDragging = true;
      startMouseX = e.clientX;
      startMouseY = e.clientY;
      startBox = {
        x: this.activeCropState!.x,
        y: this.activeCropState!.y,
        w: this.activeCropState!.width,
        h: this.activeCropState!.height,
      };

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDragging || !this.activeCropState) return;
      const dx = e.clientX - startMouseX;
      const dy = e.clientY - startMouseY;
      const minSize = Math.max(30, 24 * this.currentScale);

      let newX = startBox.x;
      let newY = startBox.y;
      let newW = startBox.w;
      let newH = startBox.h;

      if (dragMode === 'move') {
        newX = Math.max(0, Math.min(pageW - startBox.w, startBox.x + dx));
        newY = Math.max(0, Math.min(pageH - startBox.h, startBox.y + dy));
      } else {
        if (dragMode.includes('e')) {
          newW = Math.max(minSize, Math.min(pageW - startBox.x, startBox.w + dx));
        }
        if (dragMode.includes('s')) {
          newH = Math.max(minSize, Math.min(pageH - startBox.y, startBox.h + dy));
        }
        if (dragMode.includes('w')) {
          const maxLeftShift = startBox.x + startBox.w - minSize;
          newX = Math.max(0, Math.min(maxLeftShift, startBox.x + dx));
          newW = startBox.w - (newX - startBox.x);
        }
        if (dragMode.includes('n')) {
          const maxTopShift = startBox.y + startBox.h - minSize;
          newY = Math.max(0, Math.min(maxTopShift, startBox.y + dy));
          newH = startBox.h - (newY - startBox.y);
        }
      }

      this.activeCropState.x = Math.round(newX);
      this.activeCropState.y = Math.round(newY);
      this.activeCropState.width = Math.round(newW);
      this.activeCropState.height = Math.round(newH);
      updateBoxUI();
    };

    const onMouseUp = () => {
      isDragging = false;
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    box.addEventListener('mousedown', onMouseDown);
  }

  // Remove crop overlay from document
  private removeCropOverlay() {
    this.activeCropState = null;
    document.querySelectorAll('.crop-overlay').forEach((el) => el.remove());
  }

  // Apply crop to current page or all pages
  private async applyCrop(applyToAll: boolean = false) {
    if (!this.activeCropState) return;

    const pdfCropX = Math.max(0, Math.round(this.activeCropState.x / this.currentScale));
    const pdfCropY = Math.max(0, Math.round(this.activeCropState.y / this.currentScale));
    const pdfCropW = Math.max(20, Math.round(this.activeCropState.width / this.currentScale));
    const pdfCropH = Math.max(20, Math.round(this.activeCropState.height / this.currentScale));

    const cropBox = { x: pdfCropX, y: pdfCropY, width: pdfCropW, height: pdfCropH };

    if (applyToAll) {
      this.pdfManager.setAllPagesCrop(cropBox);
    } else {
      this.pdfManager.setPageCrop(this.activeCropState.pageIndex, cropBox);
    }

    this.removeCropOverlay();
    this.setTool('select');
    await this.renderDocumentPages();
    await this.renderThumbnails();
    this.updateMixedSizeIndicators();
    this.updateSubmenu();
  }

  // Reset / remove crop on active page
  private async resetCrop(pageIndex: number) {
    this.pdfManager.setPageCrop(pageIndex, null);
    this.removeCropOverlay();
    this.setTool('select');
    await this.renderDocumentPages();
    await this.renderThumbnails();
    this.updateMixedSizeIndicators();
    this.updateSubmenu();
  }

  // Auto-Trim Margins by inspecting canvas pixels
  private autoTrimMargins(pageIndex: number) {
    const canvas = document.getElementById(`pdfCanvas-${pageIndex}`) as HTMLCanvasElement | null;
    if (!canvas || !this.activeCropState) return;

    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;

      let minX = w, minY = h, maxX = 0, maxY = 0;
      const step = 2; // high-speed 2-pixel stride
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const idx = (y * w + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const a = data[idx + 3];

          // Pixel has content if not transparent and not white
          if (a > 30 && (r < 240 || g < 240 || b < 240)) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      const meta = this.pdfManager.getPageMeta(pageIndex);
      const pageW = (meta ? meta.width : 595) * this.currentScale;
      const pageH = (meta ? meta.height : 842) * this.currentScale;

      if (maxX > minX && maxY > minY) {
        const dprX = w / pageW;
        const dprY = h / pageH;
        const pad = 16 * this.currentScale; // 16px comfortable padding

        const cropX = Math.max(0, Math.round((minX / dprX) - pad));
        const cropY = Math.max(0, Math.round((minY / dprY) - pad));
        const cropW = Math.min(pageW - cropX, Math.round(((maxX - minX) / dprX) + pad * 2));
        const cropH = Math.min(pageH - cropY, Math.round(((maxY - minY) / dprY) + pad * 2));

        this.activeCropState.x = cropX;
        this.activeCropState.y = cropY;
        this.activeCropState.width = Math.max(40, cropW);
        this.activeCropState.height = Math.max(40, cropH);

        // Re-render crop overlay with the trimmed box
        this.renderCropOverlay(pageIndex);
      }
    } catch (err) {
      console.warn('Auto-trim margins error:', err);
    }
  }

  private initPageSizeModal() {
    this.pageSizeModal = new PageSizeNormalizerModal({
      getPDFManager: () => this.pdfManager,
      getAnnotationManager: () => this.annotationManager,
      getTrueEditManager: () => this.trueEditManager,
      getActivePageIndex: () => this.activePageIndex,
      parsePageRange: (rangeStr, totalPages) => this.parsePageRange(rangeStr, totalPages),
      showProcessing: (title, desc) => this.showProcessingModal(title, desc),
      updateProcessing: (percent, statusText) => this.updateProcessingProgress(percent, statusText),
      hideProcessing: () => this.hideProcessingModal(),
      onNormalized: async (newBytes, preNormalizeBytes, resizedCount, targetLabel, restorePageIndex) => {
        const currentFileName = this.pdfManager.getFileName();
        this.preNormalizeSnapshot = {
          bytes: preNormalizeBytes.slice(),
          fileName: currentFileName,
          activePageIndex: restorePageIndex,
        };
        await this.loadPDFBuffer(newBytes.slice().buffer as ArrayBuffer, currentFileName, {
          preservePreNormalizeSnapshot: true,
          restorePageIndex,
        });
        confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
        this.showNormalizeSuccessToast(resizedCount, targetLabel);
      },
    });
    const appEl = this.root.querySelector('.ilovepdf-app') as HTMLElement | null;
    if (appEl) {
      this.pageSizeModal.mount(appEl);
    }
  }

  private initExportAndMergeStudios() {
    const appEl = this.root.querySelector('.ilovepdf-app') as HTMLElement | null;

    this.exportCompressModal = new ExportCompressStudioModal({
      getPDFManager: () => this.pdfManager,
      getAnnotationManager: () => this.annotationManager,
      getTrueEditManager: () => this.trueEditManager,
      getActivePageIndex: () => this.activePageIndex,
      getCurrentFileSize: () => this.currentFileSize,
      parsePageRange: (rangeStr, totalPages) => this.parsePageRange(rangeStr, totalPages),
      formatBytes: (bytes) => this.formatBytes(bytes),
      onLoadBytesIntoEditor: async (bytes, fileName) => {
        await this.loadPDFBuffer(bytes.slice().buffer as ArrayBuffer, fileName);
      },
      onDownloadSuccess: () => {
        confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
      },
    });

    this.multiMergeModal = new MultiMergeStudioModal({
      getPDFManager: () => this.pdfManager,
      getAnnotationManager: () => this.annotationManager,
      getTrueEditManager: () => this.trueEditManager,
      parsePageRange: (rangeStr, totalPages) => this.parsePageRange(rangeStr, totalPages),
      formatBytes: (bytes) => this.formatBytes(bytes),
      showProcessing: (title, desc) => this.showProcessingModal(title, desc),
      updateProcessing: (percent, statusText) => this.updateProcessingProgress(percent, statusText),
      hideProcessing: () => this.hideProcessingModal(),
      onOpenMergedInEditor: async (bytes, fileName, openCompressAfter) => {
        await this.loadPDFBuffer(bytes.slice().buffer as ArrayBuffer, fileName);
        confetti({ particleCount: 80, spread: 60, origin: { y: 0.6 } });
        if (openCompressAfter) {
          this.exportCompressModal.open('compress');
        }
      },
      onDownloadSuccess: () => {
        confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
      },
    });

    if (appEl) {
      this.exportCompressModal.mount(appEl);
      this.multiMergeModal.mount(appEl);
    }
  }

  private updateMixedSizeIndicators() {
    const dot = document.getElementById('mixedSizeDot');
    if (!dot) return;
    if (this.pdfManager.getPageCount() <= 1) {
      dot.classList.add('hidden');
      return;
    }
    const summary = this.pdfManager.analyzePageSizes();
    if (summary.hasMixedSizes || summary.hasMixedOrientations) {
      dot.classList.remove('hidden');
    } else {
      dot.classList.add('hidden');
    }
  }

  private showNormalizeSuccessToast(resizedCount: number, targetLabel: string) {
    const toast = document.getElementById('editorToast');
    if (!toast) return;
    if (this.activeToastTimer) clearTimeout(this.activeToastTimer);

    toast.innerHTML = `
      <span>✅ Unified ${resizedCount} page${resizedCount === 1 ? '' : 's'} to ${targetLabel}</span>
      <button type="button" class="editor-toast-btn" id="btnUndoNormalizeToast">↺ Undo Resize</button>
      <button type="button" class="editor-toast-close" id="btnCloseEditorToast" title="Dismiss">&times;</button>
    `;
    toast.classList.remove('hidden');

    document.getElementById('btnUndoNormalizeToast')?.addEventListener('click', async () => {
      const snap = this.preNormalizeSnapshot;
      if (!snap) return;
      this.preNormalizeSnapshot = null;
      this.hideEditorToast();
      await this.loadPDFBuffer(snap.bytes.slice().buffer as ArrayBuffer, snap.fileName, {
        restorePageIndex: snap.activePageIndex,
      });
    });

    document.getElementById('btnCloseEditorToast')?.addEventListener('click', () => {
      this.hideEditorToast();
    });

    this.activeToastTimer = setTimeout(() => {
      this.hideEditorToast();
    }, 15000);
  }

  private hideEditorToast() {
    if (this.activeToastTimer) {
      clearTimeout(this.activeToastTimer);
      this.activeToastTimer = null;
    }
    document.getElementById('editorToast')?.classList.add('hidden');
  }
}

