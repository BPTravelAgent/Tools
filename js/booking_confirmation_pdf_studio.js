// ═══════════════════════════════════════════════════════════════════════════
// SUN LEISURE WORLD — DOWNLOAD & COMPRESS PDF STUDIO + PDF EDITOR PRO HANDOFF
// Full parity with PDF Editor Pro's Export & Compress Studio:
//   1. Original HD PDF (3x / 288 DPI) + Vector Print shortcut
//   2. Compress & Resize MB (Extreme / Balanced / High presets, Quality %, DPI Scale, Grayscale)
//   3. Target Size Auto-Fit (100 KB / 200 KB / 500 KB / 1 MB / 2 MB / 5 MB / Custom KB-MB solver)
//   4. Live Quality & Exact KB/MB Size Inspector with Preview Canvas
//   5. 1-Click Direct Handoff -> Open Directly in PDF Editor Pro (via IndexedDB)
// ═══════════════════════════════════════════════════════════════════════════

(function () {
  'use strict';

  const HANDOFF_DB_NAME = 'slw_pdf_handoff_db';
  const HANDOFF_STORE = 'pending_pdfs';
  const HANDOFF_KEY = 'slw_voucher';

  let activeMode = 'hd'; // 'hd' | 'compress' | 'target'
  let cachedBytes = null;
  let cachedPreviewDataUrl = '';
  let cachedSignature = '';
  let cachedBaselineBytes = 0;
  let customFileNameTouched = false;
  let isCompiling = false;

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  }

  function getExportSettings() {
    const fileNameRaw = (document.getElementById('vpdf-filename')?.value || '').trim() || 'Booking Confirmation.pdf';
    const fileName = /\.pdf$/i.test(fileNameRaw) ? fileNameRaw : (fileNameRaw + '.pdf');
    const quality = Math.max(10, Math.min(100, parseInt(document.getElementById('vpdf-quality-slider')?.value, 10) || 75));
    const scale = Math.max(0.75, Math.min(3.0, parseFloat(document.getElementById('vpdf-scale-slider')?.value) || 2.0));
    const grayscale = Boolean(document.getElementById('vpdf-grayscale-chk')?.checked);
    const targetVal = Math.max(25, parseFloat(document.getElementById('vpdf-target-val')?.value) || 500);
    const targetUnit = document.getElementById('vpdf-target-unit')?.value === 'MB' ? 'MB' : 'KB';
    const targetBytes = Math.round(targetVal * (targetUnit === 'MB' ? 1024 * 1024 : 1024));
    const allowGrayFallback = Boolean(document.getElementById('vpdf-target-gray-chk')?.checked);
    return {
      mode: activeMode,
      fileName,
      quality,
      scale,
      grayscale,
      targetVal,
      targetUnit,
      targetBytes,
      allowGrayFallback
    };
  }

  function getSettingsSignature(s) {
    const sheet = document.getElementById('voucher-sheet');
    const contentLen = sheet ? sheet.innerHTML.length : 0;
    return [s.mode, s.quality, s.scale, s.grayscale, s.targetBytes, s.allowGrayFallback, contentLen].join('|');
  }

  function invalidateCalculation() {
    cachedBytes = null;
    cachedPreviewDataUrl = '';
    cachedSignature = '';
    updateEstimatedBanner();
  }

  function updateEstimatedBanner() {
    const origEl = document.getElementById('vpdf-orig-size');
    const outLblEl = document.getElementById('vpdf-out-label');
    const outEl = document.getElementById('vpdf-out-size');
    const pillEl = document.getElementById('vpdf-saved-pill');
    if (!origEl || !outEl || !pillEl) return;

    const s = getExportSettings();
    const baseEst = cachedBaselineBytes || 420 * 1024;
    origEl.textContent = cachedBaselineBytes ? formatBytes(cachedBaselineBytes) : '~420 KB (HD)';

    if (cachedBytes && cachedSignature === getSettingsSignature(s)) {
      if (outLblEl) outLblEl.textContent = 'Exact Output Size';
      outEl.textContent = formatBytes(cachedBytes.byteLength);
      if (cachedBaselineBytes > 0 && cachedBytes.byteLength < cachedBaselineBytes) {
        const pct = Math.max(1, Math.round((1 - cachedBytes.byteLength / cachedBaselineBytes) * 100));
        pillEl.className = 'px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200';
        pillEl.textContent = `-${pct}% Smaller`;
      } else {
        pillEl.className = 'px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-blue-100 text-blue-800 border border-blue-200';
        pillEl.textContent = s.mode === 'hd' ? 'HD Print Quality' : 'Exact Calculated';
      }
      return;
    }

    if (outLblEl) outLblEl.textContent = 'Estimated Output Size';
    if (s.mode === 'hd') {
      outEl.textContent = cachedBaselineBytes ? formatBytes(cachedBaselineBytes) : '~380–520 KB';
      pillEl.className = 'px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-blue-100 text-blue-800 border border-blue-200';
      pillEl.textContent = '288 DPI Sharp';
    } else if (s.mode === 'compress') {
      const dpiRatio = Math.pow(s.scale / 3.0, 1.45);
      const qRatio = 0.16 + 0.84 * Math.pow(s.quality / 100, 1.55);
      const grayRatio = s.grayscale ? 0.68 : 1.0;
      const est = Math.max(38 * 1024, Math.round(baseEst * dpiRatio * qRatio * grayRatio));
      outEl.textContent = '~' + formatBytes(est);
      const savePct = Math.round((1 - est / baseEst) * 100);
      pillEl.className = 'px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200';
      pillEl.textContent = savePct > 5 ? `~${savePct}% Smaller` : 'Custom Quality';
    } else {
      outEl.textContent = `≤ ${s.targetVal} ${s.targetUnit}`;
      pillEl.className = 'px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-purple-100 text-purple-800 border border-purple-200';
      pillEl.textContent = 'Auto-Fit Target';
    }
  }

  function applyGrayscaleToCanvas(srcCanvas) {
    const out = document.createElement('canvas');
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
    const ctx = out.getContext('2d');
    ctx.drawImage(srcCanvas, 0, 0);
    const imgData = ctx.getImageData(0, 0, out.width, out.height);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
    }
    ctx.putImageData(imgData, 0, 0);
    return out;
  }

  function buildPdfBytesFromCanvas(canvas, jpegQuality, grayscale) {
    const jsPDFCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (!jsPDFCtor) throw new Error('jsPDF library not loaded');

    const workCanvas = grayscale ? applyGrayscaleToCanvas(canvas) : canvas;
    const q = Math.max(0.1, Math.min(1.0, jpegQuality));
    const imgData = workCanvas.toDataURL('image/jpeg', q);

    const pdf = new jsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    // Embed lossless SLW_VOUCHER_V1 metadata inside PDF properties so even compressed raster PDFs re-import 100%!
    if (typeof pdf.setProperties === 'function' && typeof window.slwGetCurrentVoucherState === 'function') {
      try {
        const snap = Object.assign({}, window.slwGetCurrentVoucherState());
        delete snap.googleSheetId;
        delete snap.googleSheetUrl;
        const utf8B64 = window.btoa(unescape(encodeURIComponent(JSON.stringify(snap))));
        pdf.setProperties({
          title: document.title || 'Booking Confirmation',
          creator: 'Sun Leisure World Voucher Studio',
          subject: 'SLW_VOUCHER_B64:' + utf8B64
        });
      } catch (e) {}
    }
    const pageW = 210;
    const pageH = 297;
    const imgH = (workCanvas.height * pageW) / workCanvas.width;

    if (imgH <= pageH + 1.5) {
      pdf.addImage(imgData, 'JPEG', 0, 0, pageW, Math.min(pageH, imgH), undefined, 'FAST');
    } else {
      let heightLeft = imgH;
      let position = 0;
      pdf.addImage(imgData, 'JPEG', 0, position, pageW, imgH, undefined, 'FAST');
      heightLeft -= pageH;
      while (heightLeft > 1) {
        position = heightLeft - imgH;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, pageW, imgH, undefined, 'FAST');
        heightLeft -= pageH;
      }
    }

    const arrBuf = pdf.output('arraybuffer');
    return {
      bytes: new Uint8Array(arrBuf),
      previewDataUrl: imgData
    };
  }

  function setProgress(visible, text, pct) {
    const box = document.getElementById('vpdf-progress-box');
    const st = document.getElementById('vpdf-progress-status');
    const fill = document.getElementById('vpdf-progress-fill');
    if (box) box.classList.toggle('hidden', !visible);
    if (st && text) st.textContent = text;
    if (fill && typeof pct === 'number') fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  }

  function renderPreviewImage(dataUrl, metaText) {
    const ph = document.getElementById('vpdf-preview-placeholder');
    const img = document.getElementById('vpdf-preview-img');
    const meta = document.getElementById('vpdf-preview-meta');
    if (ph) ph.classList.add('hidden');
    if (img && dataUrl) {
      img.src = dataUrl;
      img.classList.remove('hidden');
    }
    if (meta && metaText) meta.textContent = metaText;
  }

  async function compileVoucherPdf(settings) {
    if (typeof window.slwRenderVoucherCanvas !== 'function') {
      throw new Error('Voucher renderer not initialized');
    }

    const sig = getSettingsSignature(settings);
    if (cachedBytes && cachedSignature === sig) {
      return { bytes: cachedBytes, previewDataUrl: cachedPreviewDataUrl, meta: 'Using cached calculation' };
    }

    setProgress(true, 'Rendering A4 voucher layout...', 15);

    if (settings.mode === 'hd') {
      const canvas = await window.slwRenderVoucherCanvas(3.0);
      setProgress(true, 'Building crisp 288 DPI PDF...', 70);
      const res = buildPdfBytesFromCanvas(canvas, 0.95, false);
      cachedBaselineBytes = res.bytes.byteLength;
      cachedBytes = res.bytes;
      cachedPreviewDataUrl = res.previewDataUrl;
      cachedSignature = sig;
      setProgress(false);
      const meta = `HD Print Quality • 3.0× (288 DPI) • 95% Quality • ${formatBytes(res.bytes.byteLength)}`;
      renderPreviewImage(res.previewDataUrl, meta);
      updateEstimatedBanner();
      return { bytes: res.bytes, previewDataUrl: res.previewDataUrl, meta };
    }

    if (settings.mode === 'compress') {
      const canvas = await window.slwRenderVoucherCanvas(settings.scale);
      setProgress(true, `Compressing at ${settings.quality}% quality${settings.grayscale ? ' (B&W)' : ''}...`, 72);
      const res = buildPdfBytesFromCanvas(canvas, settings.quality / 100, settings.grayscale);
      cachedBytes = res.bytes;
      cachedPreviewDataUrl = res.previewDataUrl;
      cachedSignature = sig;
      setProgress(false);
      const dpi = Math.round(settings.scale * 96);
      const meta = `${settings.scale.toFixed(2)}× (${dpi} DPI) • ${settings.quality}% Quality${settings.grayscale ? ' • Grayscale' : ''} • ${formatBytes(res.bytes.byteLength)}`;
      renderPreviewImage(res.previewDataUrl, meta);
      updateEstimatedBanner();
      return { bytes: res.bytes, previewDataUrl: res.previewDataUrl, meta };
    }

    // ── TARGET SIZE AUTO-FIT SOLVER (KB / MB) ──
    const targetBytes = settings.targetBytes;
    const candidateScales = [2.75, 2.25, 1.75, 1.4, 1.1, 0.85, 0.65];
    const candidateQualities = [0.92, 0.82, 0.70, 0.56, 0.42, 0.30, 0.20, 0.14];

    let bestResult = null;
    let bestLabel = '';
    const canvasCache = new Map();

    async function getCanvasForScale(sc) {
      if (!canvasCache.has(sc)) {
        canvasCache.set(sc, await window.slwRenderVoucherCanvas(sc));
      }
      return canvasCache.get(sc);
    }

    const passes = settings.allowGrayFallback ? [false, true] : [false];
    let stepCounter = 0;
    const totalEstimate = candidateScales.length * 3;

    outerLoop:
    for (const useGray of passes) {
      for (const sc of candidateScales) {
        stepCounter++;
        setProgress(true, `Auto-fitting under ${formatBytes(targetBytes)} (${sc}×${useGray ? ' B&W' : ''})...`, Math.min(92, Math.round((stepCounter / totalEstimate) * 85) + 10));
        const canvas = await getCanvasForScale(sc);

        // Quick check at lowest quality for this scale: if even lowest exceeds target, jump to smaller scale immediately!
        const lowTry = buildPdfBytesFromCanvas(canvas, candidateQualities[candidateQualities.length - 1], useGray);
        if (!bestResult || lowTry.bytes.byteLength < bestResult.bytes.byteLength) {
          bestResult = lowTry;
          bestLabel = `${sc}× (${Math.round(sc * 96)} DPI) • ${Math.round(candidateQualities[candidateQualities.length - 1] * 100)}%${useGray ? ' • B&W' : ''}`;
        }
        if (lowTry.bytes.byteLength > targetBytes) {
          continue; // Need lower DPI scale
        }

        // This scale CAN fit! Find highest quality that stays <= targetBytes
        for (const q of candidateQualities) {
          const attempt = buildPdfBytesFromCanvas(canvas, q, useGray);
          if (attempt.bytes.byteLength <= targetBytes) {
            bestResult = attempt;
            bestLabel = `${sc}× (${Math.round(sc * 96)} DPI) • ${Math.round(q * 100)}%${useGray ? ' • B&W' : ''}`;
            break outerLoop;
          }
        }
      }
    }

    cachedBytes = bestResult.bytes;
    cachedPreviewDataUrl = bestResult.previewDataUrl;
    cachedSignature = sig;
    setProgress(false);

    const met = bestResult.bytes.byteLength <= targetBytes;
    const meta = `${met ? '✅ Target Met' : '⚠️ Closest Possible'} • ${bestLabel} • ${formatBytes(bestResult.bytes.byteLength)}`;
    renderPreviewImage(bestResult.previewDataUrl, meta);
    updateEstimatedBanner();
    return { bytes: bestResult.bytes, previewDataUrl: bestResult.previewDataUrl, meta };
  }

  // ── INDEXEDDB DIRECT HANDOFF TO PDF EDITOR PRO ──
  function savePdfForEditorHandoff(bytes, fileName) {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        try {
          let bin = '';
          const chunk = 0x8000;
          for (let i = 0; i < bytes.length; i += chunk) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
          }
          localStorage.setItem('SLW_PDF_EDITOR_HANDOFF_V1', JSON.stringify({
            fileName,
            base64: window.btoa(bin),
            createdAt: Date.now()
          }));
          resolve('localStorage');
        } catch (e) {
          reject(e);
        }
        return;
      }

      const req = indexedDB.open(HANDOFF_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(HANDOFF_STORE)) {
          db.createObjectStore(HANDOFF_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(HANDOFF_STORE, 'readwrite');
          tx.objectStore(HANDOFF_STORE).put({
            bytes: bytes,
            fileName: fileName,
            createdAt: Date.now()
          }, HANDOFF_KEY);
          tx.oncomplete = () => {
            db.close();
            resolve('indexedDB');
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error || new Error('IndexedDB write failed'));
          };
        } catch (err) {
          reject(err);
        }
      };
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    });
  }

  // ── MODAL PUBLIC ACTIONS ──
  window.openPdfExportStudio = function () {
    const fnInput = document.getElementById('vpdf-filename');
    if (fnInput && !customFileNameTouched && typeof window.slwGetDefaultPdfFilename === 'function') {
      fnInput.value = window.slwGetDefaultPdfFilename();
    }
    invalidateCalculation();
    const ph = document.getElementById('vpdf-preview-placeholder');
    const img = document.getElementById('vpdf-preview-img');
    const meta = document.getElementById('vpdf-preview-meta');
    if (ph) ph.classList.remove('hidden');
    if (img) img.classList.add('hidden');
    if (meta) meta.textContent = 'Ready to export or open in PDF Editor Pro';
    setProgress(false);
    updateEstimatedBanner();
    if (typeof window.openModal === 'function') window.openModal('modal-pdf-studio');
  };

  window.setPdfExportMode = function (mode) {
    activeMode = mode;
    ['hd', 'compress', 'target'].forEach(m => {
      const tab = document.getElementById('vpdf-tab-' + m);
      const panel = document.getElementById('vpdf-panel-' + m);
      const isAct = m === mode;
      if (tab) {
        tab.className = isAct
          ? 'flex-1 p-2.5 rounded-xl border-2 border-rose-500 bg-rose-50/70 text-left transition'
          : 'flex-1 p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-left transition';
      }
      if (panel) panel.classList.toggle('hidden', !isAct);
    });
    invalidateCalculation();
  };

  window.applyPdfCompressPreset = function (preset) {
    const qSlider = document.getElementById('vpdf-quality-slider');
    const sSlider = document.getElementById('vpdf-scale-slider');
    const gChk = document.getElementById('vpdf-grayscale-chk');
    if (preset === 'extreme') {
      if (qSlider) qSlider.value = '45';
      if (sSlider) sSlider.value = '1.25';
    } else if (preset === 'balanced') {
      if (qSlider) qSlider.value = '75';
      if (sSlider) sSlider.value = '2';
      if (gChk) gChk.checked = false;
    } else if (preset === 'high') {
      if (qSlider) qSlider.value = '92';
      if (sSlider) sSlider.value = '2.75';
      if (gChk) gChk.checked = false;
    }
    ['extreme', 'balanced', 'high'].forEach(p => {
      const btn = document.getElementById('vpdf-preset-' + p);
      if (!btn) return;
      btn.className = p === preset
        ? 'flex-1 py-2 px-2 rounded-lg border-2 border-rose-500 bg-rose-50 text-rose-800 text-xs font-bold text-center transition'
        : 'flex-1 py-2 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold text-center transition';
    });
    window.onPdfSliderChange();
  };

  window.onPdfSliderChange = function () {
    const q = parseInt(document.getElementById('vpdf-quality-slider')?.value, 10) || 75;
    const sc = parseFloat(document.getElementById('vpdf-scale-slider')?.value) || 2.0;
    const qTxt = document.getElementById('vpdf-quality-text');
    const sTxt = document.getElementById('vpdf-scale-text');
    if (qTxt) qTxt.textContent = `${q}%`;
    if (sTxt) sTxt.textContent = `${sc.toFixed(2)}× (${Math.round(sc * 96)} DPI)`;
    invalidateCalculation();
  };

  window.applyPdfTargetChip = function (kb) {
    const valInp = document.getElementById('vpdf-target-val');
    const unitSel = document.getElementById('vpdf-target-unit');
    if (kb >= 1024) {
      if (valInp) valInp.value = String(kb / 1024);
      if (unitSel) unitSel.value = 'MB';
    } else {
      if (valInp) valInp.value = String(kb);
      if (unitSel) unitSel.value = 'KB';
    }
    document.querySelectorAll('[data-vpdf-target]').forEach(btn => {
      const act = Number(btn.getAttribute('data-vpdf-target')) === kb;
      btn.className = act
        ? 'px-2.5 py-1 rounded-lg border-2 border-purple-600 bg-purple-50 text-purple-800 text-xs font-extrabold transition'
        : 'px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition';
    });
    invalidateCalculation();
  };

  window.onPdfFilenameEdited = function () {
    customFileNameTouched = true;
  };

  window.calculateExactVoucherPdf = async function () {
    if (isCompiling) return;
    isCompiling = true;
    const btn = document.getElementById('vpdf-btn-calc');
    const oldHtml = btn ? btn.innerHTML : '';
    try {
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Calculating...';
      }
      const settings = getExportSettings();
      await compileVoucherPdf(settings);
    } catch (err) {
      console.error('Calculate exact PDF error:', err);
      if (typeof window.slwShowToast === 'function') window.slwShowToast('Calculation failed: ' + err.message, 'error');
    } finally {
      isCompiling = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = oldHtml;
      }
    }
  };

  window.executePdfStudioDownload = async function () {
    if (isCompiling) return;
    isCompiling = true;
    const btn = document.getElementById('vpdf-btn-download');
    const oldHtml = btn ? btn.innerHTML : '';
    try {
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1.5"></i>Building PDF...';
      }
      const settings = getExportSettings();
      const res = await compileVoucherPdf(settings);
      const blob = new Blob([res.bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = settings.fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      if (window.slwLogActivity) {
        window.slwLogActivity(`Downloaded Booking Confirmation PDF (${settings.mode}, ${formatBytes(res.bytes.byteLength)})`);
      }
      if (typeof window.slwShowToast === 'function') {
        window.slwShowToast(`Downloaded ${settings.fileName} (${formatBytes(res.bytes.byteLength)})`);
      }
    } catch (err) {
      console.error('PDF Studio download error:', err);
      if (typeof window.slwShowToast === 'function') window.slwShowToast('PDF download failed: ' + err.message, 'error');
    } finally {
      isCompiling = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = oldHtml;
      }
    }
  };

  window.openVoucherInPdfEditorPro = async function () {
    if (isCompiling) return;
    isCompiling = true;
    const btn = document.getElementById('vpdf-btn-open-editor');
    const oldHtml = btn ? btn.innerHTML : '';

    // Pre-open tab synchronously to prevent popup blocker
    let editorTab = null;
    try {
      editorTab = window.open('about:blank', '_blank');
      if (editorTab && editorTab.document) {
        editorTab.document.write('<html><body style="font-family:Inter,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;background:#0f172a;color:#f8fafc;"><div style="text-align:center;"><h2>Loading Voucher into PDF Editor Pro...</h2><p style="color:#94a3b8;">Compiling your Booking Confirmation PDF...</p></div></body></html>');
      }
    } catch (e) {}

    try {
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1.5"></i>Opening Editor...';
      }
      const settings = getExportSettings();
      const res = await compileVoucherPdf(settings);
      await savePdfForEditorHandoff(res.bytes, settings.fileName);

      const targetUrl = 'PDF/dist/index.html?handoff=' + encodeURIComponent(HANDOFF_KEY);
      if (editorTab && !editorTab.closed) {
        editorTab.location.href = targetUrl;
      } else {
        window.open(targetUrl, '_blank');
      }

      if (window.slwLogActivity) {
        window.slwLogActivity(`Opened Booking Confirmation directly in PDF Editor Pro (${settings.fileName})`);
      }
      if (typeof window.slwShowToast === 'function') {
        window.slwShowToast('Opened voucher directly in PDF Editor Pro!');
      }
      if (typeof window.closeModal === 'function') window.closeModal('modal-pdf-studio');
    } catch (err) {
      console.error('Open in PDF Editor error:', err);
      if (editorTab && !editorTab.closed) editorTab.close();
      if (typeof window.slwShowToast === 'function') window.slwShowToast('Could not hand off to PDF Editor: ' + err.message, 'error');
    } finally {
      isCompiling = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = oldHtml;
      }
    }
  };

  window.SLW_PDF_STUDIO = {
    formatBytes,
    getExportSettings,
    compileVoucherPdf,
    savePdfForEditorHandoff,
    invalidateCalculation
  };
})();
