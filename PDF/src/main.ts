import './style.css';
import { PDFManager } from './pdfManager';
import { AnnotationManager } from './annotationManager';
import { TrueEditManager } from './trueEditManager';
import { PDFEditorUI } from './ui';
import { getAssetUrl } from './utils';

async function readHandoffPdf(key: string): Promise<{ bytes: Uint8Array; fileName: string } | null> {
  if (typeof indexedDB !== 'undefined') {
    try {
      const record = await new Promise<any>((resolve, reject) => {
        const req = indexedDB.open('slw_pdf_handoff_db', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('pending_pdfs')) {
            db.createObjectStore('pending_pdfs');
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('pending_pdfs', 'readonly');
          const getReq = tx.objectStore('pending_pdfs').get(key);
          getReq.onsuccess = () => {
            const val = getReq.result;
            db.close();
            resolve(val || null);
          };
          getReq.onerror = () => {
            db.close();
            reject(getReq.error);
          };
        };
        req.onerror = () => reject(req.error);
      });
      if (record && record.bytes) {
        const u8 = record.bytes instanceof Uint8Array ? record.bytes : new Uint8Array(record.bytes);
        return { bytes: u8, fileName: String(record.fileName || 'Booking_Confirmation.pdf') };
      }
    } catch (err) {
      console.warn('IndexedDB handoff read warning:', err);
    }
  }
  try {
    const raw = localStorage.getItem('SLW_PDF_EDITOR_HANDOFF_V1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.base64) {
        const bin = window.atob(parsed.base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return { bytes, fileName: String(parsed.fileName || 'Booking_Confirmation.pdf') };
      }
    }
  } catch (err) {
    console.warn('localStorage handoff read warning:', err);
  }
  return null;
}

async function initApp() {
  try {
    const pdfManager = new PDFManager();
    const annotationManager = new AnnotationManager();
    const trueEditManager = new TrueEditManager();

    const editorUI = new PDFEditorUI(
      'app',
      pdfManager,
      annotationManager,
      trueEditManager
    );

    // Auto-load sample PDF or direct handoff PDF from Booking Confirmation Studio (?handoff=slw_voucher)
    const params = new URLSearchParams(window.location.search);
    const handoffKey = params.get('handoff');
    if (handoffKey) {
      try {
        const handed = await readHandoffPdf(handoffKey);
        if (handed && handed.bytes.byteLength > 0) {
          const buf = handed.bytes.buffer.slice(handed.bytes.byteOffset, handed.bytes.byteOffset + handed.bytes.byteLength) as ArrayBuffer;
          await editorUI.loadPDFBuffer(buf, handed.fileName);
        }
      } catch (err) {
        console.warn('Could not auto-load handoff PDF:', err);
      }
    } else if (params.get('sample') === 'true') {
      try {
        const resp = await fetch(getAssetUrl('sample.pdf'));
        const buffer = await resp.arrayBuffer();
        await editorUI.loadPDFBuffer(buffer, 'Sample_Business_Report.pdf');
      } catch (err) {
        console.warn('Could not auto-load sample PDF:', err);
      }
    }

    // Global window drag and drop: allow dropping any PDF anywhere onto the editor at any time
    window.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    });
    window.addEventListener('drop', async (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
        await editorUI.handleFile(file);
      }
    });
  } catch (error) {
    console.error('Error initializing PDF Editor:', error);
  }
}

// Ensure execution whether DOM is still loading or already parsed
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
