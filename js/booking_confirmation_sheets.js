// ═══════════════════════════════════════════════════════════════════════════
// SUN LEISURE WORLD — BOOKING CONFIRMATION GOOGLE SHEETS 2-WAY SYNC ENGINE
// Builds exact SLW Booking Confirmation .xlsx via ExcelJS (with logos, colors,
// A4 print setup & hidden Col Z metadata) and syncs bidirectionally with
// Google Sheets via the live BP Travel Google Apps Script Webhook!
// ═══════════════════════════════════════════════════════════════════════════

(function () {
  'use strict';

  const DEFAULT_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbxt1wGx6SaS8a3fDKjO6eP05KOd3XeNHmGqraCXh2TBkKwEaWHdxsd7DpyxRqHGkKaoog/exec';
  // Dedicated isolated Delete Webhook (100% separate from BP Travel Sheets API / Tour Costing!)
  const DEFAULT_DELETE_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbxi2loniid1mleJchUX-3U8F4uQP-cO-N_lQCMJ0jq6yAFfdXiQVbJ7AyWjRYT1fgHM/exec';
  const VOUCHER_WEBHOOK_STORAGE_KEY = 'slw_voucher_sheets_webhook_url';
  // Uses the already-shared "BP Travel Costings" folder so team accounts (e.g. sunleisuretravels@gmail.com)
  // automatically inherit Editor access with zero "You need access" prompts!
  const SHEETS_FOLDER_NAME = 'BP Travel Costings';

  function getWebhookUrl() {
    // Prefer dedicated Booking Confirmation webhook if configured (100% isolated from Tour Costing!),
    // otherwise fall back seamlessly to the shared BP Travel Sheets webhook.
    return (localStorage.getItem(VOUCHER_WEBHOOK_STORAGE_KEY) || '').trim()
      || (localStorage.getItem('bp_sheets_webhook_url') || '').trim()
      || DEFAULT_WEBHOOK_URL;
  }

  window.copyCleanAppsScriptCode = async function () {
    try {
      const resp = await fetch('./google_apps_script_engine.js?t=' + Date.now());
      if (!resp.ok) throw new Error('Could not fetch script file');
      const code = await resp.text();
      await navigator.clipboard.writeText(code);
      if (typeof window.slwShowToast === 'function') {
        window.slwShowToast('Copied 100% clean Apps Script code! Paste (Ctrl+V) in script.google.com');
      }
    } catch (err) {
      if (typeof window.slwShowToast === 'function') {
        window.slwShowToast('Copy failed: ' + err.message, 'error');
      }
    }
  };

  window.configureVoucherWebhookUrl = function () {
    const currentDedicated = (localStorage.getItem(VOUCHER_WEBHOOK_STORAGE_KEY) || '').trim();
    const input = prompt(
      'Optional Dedicated Apps Script URL (100% separate from Tour Costing):\n\n' +
      '• Paste a new Web App "/exec" URL here so Booking Confirmation uses its own separate Apps Script project without touching Tour Costing at all.\n' +
      '• Or leave blank to use the default shared BP Travel Sheets API.',
      currentDedicated
    );
    if (input === null) return;
    const clean = input.trim();
    if (!clean) {
      localStorage.removeItem(VOUCHER_WEBHOOK_STORAGE_KEY);
      if (typeof window.slwShowToast === 'function') window.slwShowToast('Using default BP Travel Sheets API');
      return;
    }
    if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/i.test(clean)) {
      if (typeof window.slwShowToast === 'function') window.slwShowToast('URL must be a Google Apps Script /exec Web App link', 'error');
      return;
    }
    localStorage.setItem(VOUCHER_WEBHOOK_STORAGE_KEY, clean);
    if (typeof window.slwShowToast === 'function') window.slwShowToast('Saved dedicated Booking Confirmation Apps Script URL!');
  };

  function stripDataUriPrefix(dataUrl) {
    if (!dataUrl) return '';
    const idx = dataUrl.indexOf('base64,');
    return idx !== -1 ? dataUrl.slice(idx + 7) : dataUrl;
  }

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return window.btoa(binary);
  }

  function isoToDisp(val) {
    if (!val) return '';
    const s = String(val).trim();
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return s;
  }

  function dispToIso(val) {
    if (!val) return '';
    const s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
    if (m) {
      const y = m[3].length === 2 ? ('20' + m[3]) : m[3];
      return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    // Handle JS Date strings like "Sat Dec 12 2026 ..." or ISO timestamps
    const parsed = Date.parse(s);
    if (!isNaN(parsed) && /[a-zA-Z]{3}/.test(s)) {
      const d = new Date(parsed);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    return s;
  }

  function buildRichTextFromBoldMarkup(text, fontBase) {
    const str = String(text || '');
    if (!/\*\*.+?\*\*/.test(str)) return str;
    const parts = [];
    const re = /\*\*(.+?)\*\*(?!\*)/g;
    let last = 0;
    let match;
    while ((match = re.exec(str)) !== null) {
      if (match.index > last) {
        parts.push({ text: str.slice(last, match.index), font: Object.assign({}, fontBase, { bold: false }) });
      }
      parts.push({ text: match[1], font: Object.assign({}, fontBase, { bold: true }) });
      last = re.lastIndex;
    }
    if (last < str.length) {
      parts.push({ text: str.slice(last), font: Object.assign({}, fontBase, { bold: false }) });
    }
    return parts.length > 0 ? { richText: parts } : str;
  }

  function extractSpreadsheetIdFromUrl(url) {
    if (!url) return '';
    const m = String(url).match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    return m ? m[1] : (/^[a-zA-Z0-9-_]{20,}$/.test(String(url).trim()) ? String(url).trim() : '');
  }

  function buildSheetFileName(state) {
    const inv = (state.invoiceNumber || 'SLW').replace(/[\\/:*?"<>|]/g, '').trim();
    const lead = (state.customerNames?.find(n => n && n.trim()) || 'Booking')
      .replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 32);
    const dest = (state.destinations || '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 24);
    // Ends with "Voucher" so Apps Script's trailing-digit INQ matcher never collides with Tour Costing sheets in the same shared folder
    return ['Booking Confirmation', inv, dest, lead, 'Voucher'].filter(Boolean).join(' - ');
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. EXCELJS WORKBOOK BUILDER (PIXEL-EXACT SLW VOUCHER + COL Z METADATA)
  // ═══════════════════════════════════════════════════════════════════════════
  async function buildVoucherExcelBuffer(state) {
    if (typeof ExcelJS === 'undefined') {
      throw new Error('ExcelJS library not loaded. Please refresh the page.');
    }
    const s = state;
    const t = s.template || {};
    const assets = window.SLW_VOUCHER_ASSETS || {};

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Sun Leisure World — Booking Confirmation Studio';
    wb.created = new Date();

    const ws = wb.addWorksheet('Booking Confirmation', {
      views: [{ showGridLines: false }],
      pageSetup: {
        paperSize: 9, // A4
        orientation: 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
        horizontalCentered: true,
        verticalCentered: false,
        margins: { left: 0.2, right: 0.2, top: 0.35, bottom: 0.25, header: 0, footer: 0 }
      }
    });

    // Unified 9-column grid matching Booking Confirmation.pdf proportions exactly
    // Plus hidden Column Z (Col 26) for lossless 2-way metadata tags!
    ws.columns = [
      { key: 'A', width: 15 },
      { key: 'B', width: 15 },
      { key: 'C', width: 26 },
      { key: 'D', width: 18 },
      { key: 'E', width: 19 },
      { key: 'F', width: 12 },
      { key: 'G', width: 12 },
      { key: 'H', width: 18 },
      { key: 'I', width: 29 }
    ];
    ws.getColumn(26).hidden = true;
    ws.getColumn(26).width = 4;

    const F_BODY = { name: 'Calibri', size: 10, color: { argb: 'FF000000' } };
    const F_BOLD = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF000000' } };
    const F_ITALIC = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF000000' } };
    const FILL_GREEN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFA8D08D' } };
    const FILL_GRAY = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F3F3' } };
    const FILL_DARK_GREEN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF274E13' } };

    function tagRow(rowIdx, meta) {
      ws.getCell(rowIdx, 26).value = JSON.stringify(meta);
    }

    function fillRange(r, c1, c2, fill) {
      for (let c = c1; c <= c2; c++) {
        ws.getCell(r, c).fill = fill;
      }
    }

    // ── ROWS 1-4: TOP HEADER (LOGO + COMPANY INFO) ──
    ws.getRow(1).height = 24;
    ws.getRow(2).height = 16;
    ws.getRow(3).height = 16;
    ws.getRow(4).height = 16;

    ws.mergeCells('C1:I1');
    ws.getCell('C1').value = t.companyName || 'SUN LEISURE WORLD CORPORATION';
    ws.getCell('C1').font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FF000000' } };
    ws.getCell('C1').alignment = { horizontal: 'right', vertical: 'middle' };

    ws.mergeCells('C2:I2');
    ws.getCell('C2').value = {
      richText: [
        { text: 'GSTIN No :- ', font: F_BOLD },
        { text: (t.gstin || '0105554069478') + ', ', font: F_BODY },
        { text: 'TAT License Number :- ', font: F_BOLD },
        { text: (t.tatLicense || '14/0275') + ', ', font: F_BODY },
        { text: 'SHA Plus ID:- ', font: F_BOLD },
        { text: (t.shaPlusId || 'E0186'), font: F_BODY }
      ]
    };
    ws.getCell('C2').alignment = { horizontal: 'right', vertical: 'middle' };

    ws.mergeCells('C3:I3');
    ws.getCell('C3').value = {
      richText: [
        { text: 'Address: ', font: F_BOLD },
        { text: t.companyAddress || '', font: F_BODY }
      ]
    };
    ws.getCell('C3').alignment = { horizontal: 'right', vertical: 'middle' };

    ws.mergeCells('A4:B4');
    ws.getCell('A4').value = t.nominatedText || 'Nominated for 2014-2024';
    ws.getCell('A4').font = F_ITALIC;
    ws.getCell('A4').alignment = { horizontal: 'center', vertical: 'middle' };
    tagRow(4, { k: 'nominated' });

    ws.mergeCells('C4:I4');
    ws.getCell('C4').value = `Email :- ${t.companyEmail || 'rsvn@sunleisureworld.com'}, website:- ${t.companyWebsite || 'www.sunleisureworld.com'}`;
    ws.getCell('C4').font = { name: 'Calibri', size: 10, underline: true, color: { argb: 'FF1155CC' } };
    ws.getCell('C4').alignment = { horizontal: 'right', vertical: 'middle' };

    // Embed SLW Logo in A1:B3
    if (assets.SLW_LOGO) {
      try {
        const logoId = wb.addImage({ base64: stripDataUriPrefix(assets.SLW_LOGO), extension: 'png' });
        ws.addImage(logoId, { tl: { col: 0.1, row: 0.08 }, ext: { width: 150, height: 66 } });
      } catch (e) {}
    }

    // ── ROW 5: WORLD TRAVEL AWARDS + GRAY "BOOKING CONFIRMATION" BANNER ──
    ws.getRow(5).height = 36;
    ws.mergeCells('C5:I5');
    fillRange(5, 3, 9, FILL_GRAY);
    ws.getCell('C5').value = t.bannerTitle || 'Booking Confirmation';
    ws.getCell('C5').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF000000' } };
    ws.getCell('C5').alignment = { horizontal: 'center', vertical: 'middle' };
    tagRow(5, { k: 'banner' });

    if (assets.WTA_BADGE) {
      try {
        const wtaId = wb.addImage({ base64: stripDataUriPrefix(assets.WTA_BADGE), extension: 'png' });
        ws.addImage(wtaId, { tl: { col: 0.12, row: 4.18 }, ext: { width: 64, height: 28 } });
        ws.addImage(wtaId, { tl: { col: 1.05, row: 4.18 }, ext: { width: 62, height: 28 } });
      } catch (e) {}
    }

    // Blank spacing row
    let r = 6;
    ws.getRow(r).height = 10;
    r++;

    // ── CUSTOMER NAMES (1 ROW PER GUEST FOR EFFORTLESS SHEET EDITING!) ──
    const names = (s.customerNames && s.customerNames.length > 0) ? s.customerNames : [''];
    const paxStartRow = r;
    names.forEach((guestName, idx) => {
      ws.getRow(r).height = 17;
      if (idx === 0) {
        ws.getCell(r, 1).value = 'Customer Name(s):-';
        ws.getCell(r, 1).font = F_BOLD;
        ws.getCell(r, 1).alignment = { horizontal: 'right', vertical: 'middle' };
        ws.getCell(r, 5).value = 'Issued Date:-';
        ws.getCell(r, 5).font = F_BOLD;
        ws.getCell(r, 5).alignment = { horizontal: 'left', vertical: 'middle' };
        ws.mergeCells(r, 6, r, 7);
        ws.getCell(r, 6).value = isoToDisp(s.issuedDate);
        ws.getCell(r, 6).font = F_BODY;
        ws.getCell(r, 6).alignment = { horizontal: 'left', vertical: 'middle' };
      }
      ws.mergeCells(r, 2, r, 4);
      ws.getCell(r, 2).value = guestName || '';
      ws.getCell(r, 2).font = F_BODY;
      ws.getCell(r, 2).alignment = { horizontal: 'left', vertical: 'middle' };
      tagRow(r, { k: 'pax', i: idx });
      r++;
    });
    if (names.length > 1) {
      ws.mergeCells(paxStartRow, 1, r - 1, 1);
      ws.mergeCells(paxStartRow, 5, r - 1, 5);
    }

    // Spacer row between Customer Names and Address
    ws.getRow(r).height = 10;
    r++;

    // ── BOOKING METADATA ROWS ──
    const metaRows = [
      ['Address:-', s.address || '', 'Issued By:-', s.issuedBy || '', 'meta_address_issuedby'],
      ['Source:-', s.source || '', 'File Number:-', s.fileNumber || '', 'meta_source_fileno'],
      ['Tel:-', s.tel || '-', 'Payment Type:-', s.paymentType || '-', 'meta_tel_payment'],
      ['Email:-', s.email || '-', 'Due Date:-', s.dueDate || '-', 'meta_email_duedate']
    ];
    metaRows.forEach(([lLbl, lVal, rLbl, rVal, key]) => {
      ws.getRow(r).height = 16;
      ws.getCell(r, 1).value = lLbl;
      ws.getCell(r, 1).font = F_BOLD;
      ws.getCell(r, 1).alignment = { horizontal: 'right', vertical: 'middle' };

      ws.mergeCells(r, 2, r, 4);
      ws.getCell(r, 2).value = lVal;
      ws.getCell(r, 2).font = F_BODY;
      ws.getCell(r, 2).alignment = { horizontal: 'left', vertical: 'middle' };

      ws.getCell(r, 5).value = rLbl;
      ws.getCell(r, 5).font = F_BOLD;
      ws.getCell(r, 5).alignment = { horizontal: 'left', vertical: 'middle' };

      ws.mergeCells(r, 6, r, 7);
      ws.getCell(r, 6).value = rVal;
      ws.getCell(r, 6).font = F_BODY;
      ws.getCell(r, 6).alignment = { horizontal: 'left', vertical: 'middle' };

      tagRow(r, { k: key });
      r++;
    });

    // ── INVOICE NUMBER ROW ──
    ws.getRow(r).height = 17;
    ws.mergeCells(r, 7, r, 9);
    ws.getCell(r, 7).value = `Invoice Number - ${s.invoiceNumber || ''}`;
    ws.getCell(r, 7).font = F_BOLD;
    ws.getCell(r, 7).alignment = { horizontal: 'right', vertical: 'middle' };
    tagRow(r, { k: 'invoice' });
    r++;

    // ── PACKAGE SUMMARY STRIP ──
    ws.getRow(r).height = 18;
    ws.getCell(r, 1).value = 'No of Person';
    ws.getCell(r, 1).font = F_BOLD;
    ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 2).value = s.noOfPerson || '';
    ws.getCell(r, 2).font = F_BOLD;
    ws.getCell(r, 2).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 3).value = 'Destinations';
    ws.getCell(r, 3).font = F_BOLD;
    ws.getCell(r, 3).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(r, 4, r, 5);
    ws.getCell(r, 4).value = s.destinations || '';
    ws.getCell(r, 4).font = F_BOLD;
    ws.getCell(r, 4).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(r, 6, r, 7);
    ws.getCell(r, 6).value = 'Duration of Package';
    ws.getCell(r, 6).font = F_BOLD;
    ws.getCell(r, 6).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(r, 8, r, 9);
    ws.getCell(r, 8).value = s.duration || '';
    ws.getCell(r, 8).font = F_BOLD;
    ws.getCell(r, 8).alignment = { horizontal: 'center', vertical: 'middle' };
    tagRow(r, { k: 'summary' });
    r++;

    // ── HOTEL BLOCKS ──
    (s.hotels || []).forEach((h, hIdx) => {
      // Green City Banner
      ws.getRow(r).height = 18;
      ws.mergeCells(r, 1, r, 9);
      fillRange(r, 1, 9, FILL_GREEN);
      ws.getCell(r, 1).value = h.city || '';
      ws.getCell(r, 1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
      ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };
      tagRow(r, { k: 'hotel_city', h: hIdx });
      r++;

      // Green Hotel Name Bar
      ws.getRow(r).height = 17;
      ws.mergeCells(r, 1, r, 9);
      fillRange(r, 1, 9, FILL_GREEN);
      ws.getCell(r, 1).value = `Hotel Name: ${h.hotelName || ''}`;
      ws.getCell(r, 1).font = F_BOLD;
      ws.getCell(r, 1).alignment = { horizontal: 'left', vertical: 'middle' };
      tagRow(r, { k: 'hotel_name', h: hIdx });
      r++;

      // 2-row Table Headers
      const hdrTop = r;
      const hdrSub = r + 1;
      ws.getRow(hdrTop).height = 16;
      ws.getRow(hdrSub).height = 16;

      const singleHeaders = [
        [1, 'C/I Date'],
        [2, 'C/O Date'],
        [3, 'Hotel Name'],
        [4, 'Room Category'],
        [5, 'SGL/DBL/TPL']
      ];
      singleHeaders.forEach(([col, label]) => {
        ws.mergeCells(hdrTop, col, hdrSub, col);
        ws.getCell(hdrTop, col).value = label;
        ws.getCell(hdrTop, col).font = F_BOLD;
        ws.getCell(hdrTop, col).alignment = { horizontal: 'center', vertical: 'middle' };
      });
      ws.mergeCells(hdrTop, 6, hdrTop, 7);
      ws.getCell(hdrTop, 6).value = 'Room Type';
      ws.getCell(hdrTop, 6).font = F_BOLD;
      ws.getCell(hdrTop, 6).alignment = { horizontal: 'center', vertical: 'middle' };

      ws.getCell(hdrSub, 6).value = 'Adult';
      ws.getCell(hdrSub, 6).font = F_BOLD;
      ws.getCell(hdrSub, 6).alignment = { horizontal: 'center', vertical: 'middle' };

      ws.getCell(hdrSub, 7).value = 'Child';
      ws.getCell(hdrSub, 7).font = F_BOLD;
      ws.getCell(hdrSub, 7).alignment = { horizontal: 'center', vertical: 'middle' };

      ws.mergeCells(hdrTop, 8, hdrSub, 9);
      ws.getCell(hdrTop, 8).value = 'Remarks';
      ws.getCell(hdrTop, 8).font = F_BOLD;
      ws.getCell(hdrTop, 8).alignment = { horizontal: 'center', vertical: 'middle' };
      tagRow(hdrTop, { k: 'hotel_hdr', h: hIdx });
      r += 2;

      // Room Data Rows
      (h.rooms || []).forEach((rm, rIdx) => {
        ws.getRow(r).height = 24;
        const confText = rm.confirmationNo && rm.confirmationNo.trim()
          ? (/^confirmation\s*no/i.test(rm.confirmationNo.trim()) ? rm.confirmationNo.trim() : `Confirmation No. - ${rm.confirmationNo.trim()}`)
          : '';
        const vals = [
          isoToDisp(rm.ciDate),
          isoToDisp(rm.coDate),
          h.hotelName || '',
          rm.roomCategory || '',
          rm.roomPlan || '',
          rm.adult !== '' && !isNaN(Number(rm.adult)) ? Number(rm.adult) : (rm.adult || ''),
          rm.child !== '' && !isNaN(Number(rm.child)) ? Number(rm.child) : (rm.child || ''),
          rm.customRemarks ? rm.customRemarks : (rm.status || ''),
          rm.customRemarks ? '' : confText
        ];
        vals.forEach((v, idx) => {
          const cell = ws.getCell(r, idx + 1);
          cell.value = v;
          cell.font = idx === 8 ? F_BOLD : F_BODY;
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        });
        tagRow(r, { k: 'hotel_room', h: hIdx, r: rIdx });
        r++;
      });

      // Small visual breathing gap after each hotel
      ws.getRow(r).height = 6;
      r++;
    });

    // ── DAY WISE EXPERIENCE SECTION ──
    ws.getRow(r).height = 18;
    ws.mergeCells(r, 1, r, 9);
    fillRange(r, 1, 9, FILL_GREEN);
    ws.getCell(r, 1).value = 'Day wise Experience Booked via Sun Leisure World';
    ws.getCell(r, 1).font = F_BOLD;
    ws.getCell(r, 1).alignment = { horizontal: 'left', vertical: 'middle' };
    tagRow(r, { k: 'exp_section' });
    r++;

    // Experience Column Headers
    ws.getRow(r).height = 18;
    ws.getCell(r, 1).value = 'Date';
    ws.getCell(r, 1).font = F_BOLD;
    ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(r, 2, r, 5);
    ws.getCell(r, 2).value = 'Particular';
    ws.getCell(r, 2).font = F_BOLD;
    ws.getCell(r, 2).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 6).value = 'Type';
    ws.getCell(r, 6).font = F_BOLD;
    ws.getCell(r, 6).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 7).value = 'Time';
    ws.getCell(r, 7).font = F_BOLD;
    ws.getCell(r, 7).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells(r, 8, r, 9);
    ws.getCell(r, 8).value = 'Remarks';
    ws.getCell(r, 8).font = F_BOLD;
    ws.getCell(r, 8).alignment = { horizontal: 'center', vertical: 'middle' };
    tagRow(r, { k: 'exp_hdr' });
    r++;

    // Experience Data Rows
    (s.experiences || []).forEach((e, idx) => {
      ws.getRow(r).height = 22;
      ws.getCell(r, 1).value = isoToDisp(e.date);
      ws.getCell(r, 1).font = F_BODY;
      ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };

      ws.mergeCells(r, 2, r, 5);
      ws.getCell(r, 2).value = e.particular || '';
      ws.getCell(r, 2).font = F_BODY;
      ws.getCell(r, 2).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

      ws.getCell(r, 6).value = e.type || '';
      ws.getCell(r, 6).font = (idx === 0 || idx === s.experiences.length - 1) && /^pvt$/i.test(e.type || '') ? F_BOLD : F_BODY;
      ws.getCell(r, 6).alignment = { horizontal: 'center', vertical: 'middle' };

      ws.getCell(r, 7).value = e.time || '-';
      ws.getCell(r, 7).font = (e.time && e.time !== '-' && /transfer|airport/i.test(e.particular || '')) ? F_BOLD : F_BODY;
      ws.getCell(r, 7).alignment = { horizontal: 'center', vertical: 'middle' };

      ws.mergeCells(r, 8, r, 9);
      ws.getCell(r, 8).value = e.remarks || '';
      ws.getCell(r, 8).font = F_BOLD;
      ws.getCell(r, 8).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

      tagRow(r, { k: 'exp_row', i: idx });
      r++;
    });

    // ── INCLUSION / EXCLUSION SECTION ──
    ws.getRow(r).height = 17;
    ws.mergeCells(r, 1, r, 4);
    ws.mergeCells(r, 5, r, 9);
    fillRange(r, 1, 9, FILL_GREEN);
    ws.getCell(r, 1).value = 'Inclusion :-';
    ws.getCell(r, 1).font = F_BOLD;
    ws.getCell(r, 1).alignment = { horizontal: 'left', vertical: 'middle' };
    ws.getCell(r, 5).value = 'Exclusion :-';
    ws.getCell(r, 5).font = F_BOLD;
    ws.getCell(r, 5).alignment = { horizontal: 'left', vertical: 'middle' };
    tagRow(r, { k: 'incexc_hdr' });
    r++;

    const incArr = (s.inclusions || []).filter(x => String(x || '').trim() !== '');
    const excArr = (s.exclusions || []).filter(x => String(x || '').trim() !== '');
    const maxIE = Math.max(incArr.length, excArr.length, 1);
    for (let i = 0; i < maxIE; i++) {
      ws.getRow(r).height = 16;
      ws.mergeCells(r, 1, r, 4);
      ws.mergeCells(r, 5, r, 9);
      if (incArr[i]) {
        ws.getCell(r, 1).value = buildRichTextFromBoldMarkup(incArr[i], F_BODY);
        ws.getCell(r, 1).font = F_BODY;
        ws.getCell(r, 1).alignment = { horizontal: 'left', vertical: 'middle' };
      }
      if (excArr[i]) {
        ws.getCell(r, 5).value = buildRichTextFromBoldMarkup(excArr[i], F_BODY);
        ws.getCell(r, 5).font = F_BODY;
        ws.getCell(r, 5).alignment = { horizontal: 'left', vertical: 'middle' };
      }
      tagRow(r, { k: 'inc_exc', i });
      r++;
    }

    // Blank spacer before Footer
    ws.getRow(r).height = 16;
    const sigAnchorRow = r; // 1-based; 0-based for addImage is sigAnchorRow - 1
    r++;

    // ── FOOTER: CUSTOMER SERVICE + ASSISTANCE + DARK GREEN COMPANY BAR + SIGNATURE ──
    ws.getRow(r).height = 18;
    ws.mergeCells(r, 1, r, 4);
    ws.getCell(r, 1).value = `Customer Service :- ${t.customerService || '+66814409926'}`;
    ws.getCell(r, 1).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFF0000' } };
    ws.getCell(r, 1).alignment = { horizontal: 'left', vertical: 'middle' };
    tagRow(r, { k: 'footer_cs' });
    r++;

    ws.getRow(r).height = 18;
    ws.mergeCells(r, 1, r, 4);
    ws.getCell(r, 1).value = t.assistanceText || 'For any assistance regarding your tour package';
    ws.getCell(r, 1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF2F5496' } };
    ws.getCell(r, 1).alignment = { horizontal: 'left', vertical: 'middle' };
    tagRow(r, { k: 'footer_assist' });
    r++;

    ws.getRow(r).height = 24;
    ws.mergeCells(r, 1, r, 4);
    fillRange(r, 1, 4, FILL_DARK_GREEN);
    ws.getCell(r, 1).value = t.footerCompany || 'SUN LEISURE WORLD CORPORATION CO.,LTD';
    ws.getCell(r, 1).font = { name: 'Verdana', size: 8, bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };
    tagRow(r, { k: 'footer_company' });
    r++;

    // Authorize Signature Label
    ws.getRow(r).height = 16;
    ws.mergeCells(r, 6, r, 8);
    ws.getCell(r, 6).value = t.authorizeLabel || 'Authorize Signature';
    ws.getCell(r, 6).font = { name: 'Calibri', size: 9, color: { argb: 'FF000000' } };
    ws.getCell(r, 6).alignment = { horizontal: 'center', vertical: 'middle' };
    tagRow(r, { k: 'footer_sig' });

    if (assets.SLW_SIGNATURE) {
      try {
        const sigId = wb.addImage({ base64: stripDataUriPrefix(assets.SLW_SIGNATURE), extension: 'png' });
        ws.addImage(sigId, { tl: { col: 5.2, row: sigAnchorRow - 0.6 }, ext: { width: 195, height: 102 } });
      } catch (e) {}
    }
    r++;

    // ── SPECIAL NOTE ──
    ws.getRow(r).height = 18;
    ws.mergeCells(r, 1, r, 5);
    ws.getCell(r, 1).value = t.specialNoteTitle || 'Special Note:-';
    ws.getCell(r, 1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFF0000' } };
    ws.getCell(r, 1).alignment = { horizontal: 'left', vertical: 'middle' };
    tagRow(r, { k: 'special_note_title' });
    r++;

    ws.getRow(r).height = 46;
    ws.mergeCells(r, 1, r, 5);
    ws.getCell(r, 1).value = t.specialNote || '';
    ws.getCell(r, 1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFF0000' } };
    ws.getCell(r, 1).alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
    tagRow(r, { k: 'special_note_body' });

    return await wb.xlsx.writeBuffer();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. PUSH / CREATE GOOGLE SHEET VIA LIVE APPS SCRIPT WEBHOOK
  // ═══════════════════════════════════════════════════════════════════════════
  async function pushVoucherToGoogleSheet(state, options) {
    const opts = options || {};
    const buffer = await buildVoucherExcelBuffer(state);
    const base64 = arrayBufferToBase64(buffer);
    const fileName = buildSheetFileName(state);
    const webhookUrl = getWebhookUrl();

    // If the previously linked sheet was created in the old unshared folder, create a fresh shared one
    const isOldUnsharedFolder = Boolean(state.googleSheetId && state.googleSheetFolder !== SHEETS_FOLDER_NAME);
    const shouldCreateFresh = Boolean(opts.forceNew || isOldUnsharedFolder);

    const payload = {
      action: 'sync',
      base64: base64,
      fileName: fileName,
      folderName: SHEETS_FOLDER_NAME,
      inq: null,
      sheetId: shouldCreateFresh ? null : (state.googleSheetId || null),
      sheetUrl: shouldCreateFresh ? null : (state.googleSheetUrl || null),
      updateMode: 'replace_all',
      sheetDirectives: [{ desiredTabName: 'Booking Confirmation', mode: 'modified' }]
    };

    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload)
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status} from Google Sheets webhook`);
    const result = await resp.json();
    if (!result || !result.success) {
      throw new Error((result && result.error) || 'Google Sheets sync failed');
    }
    return {
      fileId: result.fileId,
      sheetUrl: String(result.sheetUrl || result.tabUrl || '').split('#')[0],
      tabUrl: result.tabUrl || result.sheetUrl,
      folderUrl: result.folderUrl || '',
      folderName: SHEETS_FOLDER_NAME,
      fileName: result.fileName || fileName,
      isUpdated: Boolean(result.isUpdated)
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. PULL & PARSE LIVE GOOGLE SHEET EDITS BACK INTO VOUCHER STATE
  //    Hybrid parser: Uses Col Z tags AND structural section scanning so even
  //    brand-new inserted rows, deleted rows, new hotels, or new tours sync!
  // ═══════════════════════════════════════════════════════════════════════════
  function parseSheetRowsIntoVoucherPatch(rows, baseState) {
    const patch = {
      customerNames: [],
      address: baseState.address,
      source: baseState.source,
      tel: baseState.tel,
      email: baseState.email,
      issuedDate: baseState.issuedDate,
      issuedBy: baseState.issuedBy,
      fileNumber: baseState.fileNumber,
      paymentType: baseState.paymentType,
      dueDate: baseState.dueDate,
      invoiceNumber: baseState.invoiceNumber,
      noOfPerson: baseState.noOfPerson,
      destinations: baseState.destinations,
      duration: baseState.duration,
      hotels: [],
      experiences: [],
      inclusions: [],
      exclusions: [],
      template: Object.assign({}, baseState.template || {})
    };

    let section = 'top'; // top | pax | meta | hotels | exp | incexc | footer
    let curHotel = null;
    // Dynamic column maps (auto-adapts to BOTH 9-col Studio sheets AND older 15-25 col manual Google Sheets!)
    let hotelCols = { ci: 1, co: 2, name: 3, cat: 4, plan: 5, adult: 6, child: 7, rem: 8 };
    let expCols = { date: 1, part: 2, type: 6, time: 7, rem: 8 };
    let excStartCol = 5;
    let rightMetaSplitCol = 5;

    const getCell = (row, col) => {
      const d = row.d && row.d[col] !== undefined ? String(row.d[col]) : '';
      return d.trim();
    };
    const getPopulatedEntries = (row) => {
      if (!row.d) return [];
      return Object.keys(row.d)
        .map(k => ({ col: Number(k), val: String(row.d[k] || '').trim() }))
        .filter(e => e.val !== '')
        .sort((a, b) => a.col - b.col);
    };
    const rangeText = (row, cStart, cEnd) => {
      const out = [];
      for (let c = cStart; c <= cEnd; c++) {
        const v = getCell(row, c);
        if (v) out.push(v);
      }
      return out.join(' ').trim();
    };
    const valueAfterCol = (entries, minColExclusive, maxColInclusive) => {
      for (const e of entries) {
        if (e.col > minColExclusive && e.col <= maxColInclusive) return e.val;
      }
      return '';
    };
    const firstNonEmpty = (row, cols) => {
      for (let i = 0; i < cols.length; i++) {
        const v = getCell(row, cols[i]);
        if (v) return v;
      }
      return '';
    };
    const joinAllText = (row) => {
      return getPopulatedEntries(row).map(e => e.val).join(' ');
    };

    const sortedRows = (rows || []).slice().sort((a, b) => (a.r || 0) - (b.r || 0));

    for (let i = 0; i < sortedRows.length; i++) {
      const row = sortedRows[i];
      const meta = row.m || null;
      const mk = meta && meta.k ? String(meta.k) : '';
      const entries = getPopulatedEntries(row);
      const c1 = getCell(row, 1);
      const c2 = getCell(row, 2);
      const c3 = getCell(row, 3);
      const c4 = getCell(row, 4);
      const c5 = getCell(row, 5);
      const c6 = getCell(row, 6);
      const c7 = getCell(row, 7);
      const c8 = getCell(row, 8);
      const c9 = getCell(row, 9);
      const allTxt = joinAllText(row);

      // ── Detect structural section headers (works across ANY column layout!) ──
      if (mk === 'nominated') {
        if (c1) patch.template.nominatedText = c1;
        continue;
      }
      if (mk === 'banner' || entries.some(e => /^booking\s+confirmation$/i.test(e.val))) {
        const bEntry = entries.find(e => /^booking\s+confirmation$/i.test(e.val));
        if (bEntry) patch.template.bannerTitle = bEntry.val;
        section = 'pax';
        continue;
      }

      // Check right-side metadata labels anywhere in the row (Issued Date / Issued By / File Number / Payment Type / Due Date)
      const rightLabelEntry = entries.find(e => /^(issued\s*date|issued\s*by|file\s*number|payment\s*type|due\s*date)\s*[:-]/i.test(e.val));
      if (rightLabelEntry) rightMetaSplitCol = rightLabelEntry.col;

      if (rightLabelEntry) {
        const rl = rightLabelEntry.val;
        const rv = valueAfterCol(entries, rightLabelEntry.col, 25);
        if (/^issued\s*date/i.test(rl) && rv) patch.issuedDate = dispToIso(rv);
        else if (/^issued\s*by/i.test(rl)) patch.issuedBy = rv;
        else if (/^file\s*number/i.test(rl)) patch.fileNumber = rv;
        else if (/^payment\s*type/i.test(rl)) patch.paymentType = rv || '-';
        else if (/^due\s*date/i.test(rl)) patch.dueDate = rv || '-';
      }

      const custLblEntry = entries.find(e => /^customer\s*name/i.test(e.val));
      if (custLblEntry || mk === 'pax') {
        section = 'pax';
        const minC = custLblEntry ? custLblEntry.col : 1;
        const gName = valueAfterCol(entries, minC, rightMetaSplitCol - 1);
        if (gName) patch.customerNames.push(gName);
        if (!rightLabelEntry && mk === 'pax' && meta.i === 0) {
          const idt = firstNonEmpty(row, [6, 7]);
          if (idt) patch.issuedDate = dispToIso(idt);
        }
        continue;
      }

      const addrLbl = entries.find(e => /^address\s*[:-]/i.test(e.val) && e.col < rightMetaSplitCol);
      if (addrLbl || mk === 'meta_address_issuedby') {
        section = 'meta';
        patch.address = valueAfterCol(entries, addrLbl ? addrLbl.col : 1, rightMetaSplitCol - 1);
        if (!rightLabelEntry) {
          const ib = firstNonEmpty(row, [6, 7]);
          if (ib) patch.issuedBy = ib;
        }
        continue;
      }

      const srcLbl = entries.find(e => /^source\s*[:-]/i.test(e.val) && e.col < rightMetaSplitCol);
      if (srcLbl || mk === 'meta_source_fileno') {
        section = 'meta';
        patch.source = valueAfterCol(entries, srcLbl ? srcLbl.col : 1, rightMetaSplitCol - 1);
        if (!rightLabelEntry) patch.fileNumber = firstNonEmpty(row, [6, 7]);
        continue;
      }

      const telLbl = entries.find(e => /^tel\s*[:-]/i.test(e.val) && e.col < rightMetaSplitCol);
      if (telLbl || mk === 'meta_tel_payment') {
        section = 'meta';
        patch.tel = valueAfterCol(entries, telLbl ? telLbl.col : 1, rightMetaSplitCol - 1) || '-';
        if (!rightLabelEntry) patch.paymentType = firstNonEmpty(row, [6, 7]) || '-';
        continue;
      }

      const emLbl = entries.find(e => /^email\s*[:-]/i.test(e.val) && e.col < rightMetaSplitCol && !/@sunleisureworld/i.test(e.val));
      if (emLbl || mk === 'meta_email_duedate') {
        section = 'meta';
        patch.email = valueAfterCol(entries, emLbl ? emLbl.col : 1, rightMetaSplitCol - 1) || '-';
        if (!rightLabelEntry) patch.dueDate = firstNonEmpty(row, [6, 7]) || '-';
        continue;
      }

      if (rightLabelEntry && section !== 'pax') continue;

      if (/invoice\s*number/i.test(allTxt) || mk === 'invoice') {
        const mInv = allTxt.match(/invoice\s*number\s*[-:]+\s*(.+)$/i);
        if (mInv) patch.invoiceNumber = mInv[1].trim();
        continue;
      }

      const nopEntry = entries.find(e => /^no\s+of\s+person/i.test(e.val));
      if (nopEntry || mk === 'summary') {
        const destLbl = entries.find(e => /^destinations$/i.test(e.val));
        const durLbl = entries.find(e => /^duration\s+of\s+package$/i.test(e.val));
        const paxVal = valueAfterCol(entries, nopEntry ? nopEntry.col : 1, destLbl ? destLbl.col - 1 : 2);
        if (paxVal) patch.noOfPerson = paxVal;
        const destVal = destLbl ? valueAfterCol(entries, destLbl.col, durLbl ? durLbl.col - 1 : 25) : firstNonEmpty(row, [4, 5]);
        if (destVal) patch.destinations = destVal;
        const durVal = durLbl ? valueAfterCol(entries, durLbl.col, 25) : firstNonEmpty(row, [8, 9]);
        if (durVal) patch.duration = durVal;
        section = 'hotels';
        continue;
      }

      // Experience section start
      if (/day\s*wise\s*experience/i.test(allTxt) || mk === 'exp_section') {
        section = 'exp';
        curHotel = null;
        continue;
      }
      if (mk === 'exp_hdr' || (section === 'exp' && entries.some(e => /^date$/i.test(e.val)) && entries.some(e => /^par?t?icular$/i.test(e.val)))) {
        section = 'exp';
        // Dynamically learn Experience column numbers from this sheet's actual header row!
        const dCol = entries.find(e => /^date$/i.test(e.val));
        const pCol = entries.find(e => /^par?t?icular$/i.test(e.val));
        const tyCol = entries.find(e => /^type$/i.test(e.val));
        const tmCol = entries.find(e => /^time$/i.test(e.val));
        const rmCol = entries.find(e => /^remarks$/i.test(e.val));
        expCols = {
          date: dCol ? dCol.col : 1,
          part: pCol ? pCol.col : 2,
          type: tyCol ? tyCol.col : 6,
          time: tmCol ? tmCol.col : 7,
          rem: rmCol ? rmCol.col : 8
        };
        continue;
      }

      // Inclusion / Exclusion section start
      const incHdr = entries.find(e => /^inclusion\s*[:-]/i.test(e.val));
      const excHdr = entries.find(e => /^exclusion\s*[:-]/i.test(e.val));
      if (incHdr || mk === 'incexc_hdr') {
        section = 'incexc';
        if (excHdr) excStartCol = excHdr.col;
        continue;
      }

      // Footer & Special Note
      if (/^customer\s*service/i.test(allTxt) || mk === 'footer_cs') {
        section = 'footer';
        const mCs = allTxt.match(/customer\s*service\s*[:-]+\s*(.+)$/i);
        if (mCs) patch.template.customerService = mCs[1].trim();
        continue;
      }
      if (mk === 'footer_assist' || /for\s+any\s+assistance/i.test(allTxt)) {
        section = 'footer';
        if (entries[0]) patch.template.assistanceText = entries[0].val;
        continue;
      }
      if (mk === 'footer_company' || /sun\s+leisure\s+world.*co\.?,?\s*ltd/i.test(allTxt)) {
        section = 'footer';
        if (entries[0]) patch.template.footerCompany = entries[0].val;
        continue;
      }
      if (mk === 'footer_sig' || /^authorize\s+signature$/i.test(allTxt)) {
        section = 'footer';
        continue;
      }
      if (mk === 'special_note_title' || /^special\s*note\s*[:-]/i.test(allTxt)) {
        section = 'footer';
        if (entries[0]) patch.template.specialNoteTitle = entries[0].val;
        continue;
      }
      if (mk === 'special_note_body' || (section === 'footer' && /^\*/.test(allTxt))) {
        section = 'footer';
        if (allTxt) patch.template.specialNote = allTxt;
        continue;
      }

      // ── SECTION-SPECIFIC ROW PARSING (WORKS FOR BOTH 9-COL & LEGACY MULTI-COL SHEETS!) ──
      if (section === 'pax') {
        const extraGuest = valueAfterCol(entries, 1, rightMetaSplitCol - 1);
        if (extraGuest && !/^customer\s*name/i.test(c1)) {
          patch.customerNames.push(extraGuest);
        }
        continue;
      }

      if (section === 'hotels') {
        const hNameEntry = entries.find(e => /^hotel\s*name\s*:/i.test(e.val));
        if (mk === 'hotel_name' || hNameEntry) {
          const rawHn = hNameEntry ? hNameEntry.val : c1;
          const hn = rawHn.replace(/^hotel\s*name\s*:\s*/i, '').trim() || valueAfterCol(entries, hNameEntry ? hNameEntry.col : 1, 25);
          if (!curHotel) {
            curHotel = { id: 'h_gs_' + patch.hotels.length, city: '', hotelName: hn, rooms: [] };
            patch.hotels.push(curHotel);
          } else {
            curHotel.hotelName = hn;
          }
          continue;
        }
        // Learn Hotel table columns dynamically from header row ("C/I Date ... Room Category ... Remarks" + subrow "Adult | Child")
        if (mk === 'hotel_hdr' || entries.some(e => /^c\/i\s*date$/i.test(e.val))) {
          const fCol = (re, def) => { const x = entries.find(e => re.test(e.val)); return x ? x.col : def; };
          hotelCols.ci = fCol(/^c\/i\s*date$/i, 1);
          hotelCols.co = fCol(/^c\/o\s*date$/i, 2);
          hotelCols.name = fCol(/^hotel\s*name$/i, 3);
          hotelCols.cat = fCol(/^room\s*category$/i, 4);
          hotelCols.plan = fCol(/sgl\/dbl/i, 5);
          const rtCol = fCol(/^room\s*type$/i, 6);
          hotelCols.adult = rtCol;
          hotelCols.child = rtCol + 1;
          hotelCols.rem = fCol(/^remarks$/i, 8);
          continue;
        }
        if (entries.some(e => /^adult$/i.test(e.val)) && entries.some(e => /^child$/i.test(e.val))) {
          const adC = entries.find(e => /^adult$/i.test(e.val));
          const chC = entries.find(e => /^child$/i.test(e.val));
          if (adC) hotelCols.adult = adC.col;
          if (chC) hotelCols.child = chC.col;
          continue;
        }
        // Standalone City row (1 single non-date text entry right before Hotel Name:)
        if (mk === 'hotel_city' || (entries.length === 1 && !/\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(entries[0].val))) {
          curHotel = {
            id: 'h_gs_' + patch.hotels.length + '_' + Date.now().toString(36).slice(-3),
            city: entries[0] ? entries[0].val : c1,
            hotelName: '',
            rooms: []
          };
          patch.hotels.push(curHotel);
          continue;
        }
        // Hotel Room Data Row
        if (mk === 'hotel_room' || (curHotel && entries.length >= 2)) {
          const vCi = rangeText(row, hotelCols.ci, hotelCols.co - 1) || getCell(row, hotelCols.ci);
          const vCo = rangeText(row, hotelCols.co, hotelCols.name - 1) || getCell(row, hotelCols.co);
          const vName = rangeText(row, hotelCols.name, hotelCols.cat - 1) || getCell(row, hotelCols.name);
          const vCat = rangeText(row, hotelCols.cat, hotelCols.plan - 1) || getCell(row, hotelCols.cat);
          const vPlan = rangeText(row, hotelCols.plan, hotelCols.adult - 1) || getCell(row, hotelCols.plan);
          const vAdult = rangeText(row, hotelCols.adult, hotelCols.child - 1) || getCell(row, hotelCols.adult);
          const vChild = rangeText(row, hotelCols.child, hotelCols.rem - 1) || getCell(row, hotelCols.child);
          const fullRem = rangeText(row, hotelCols.rem, 25);

          if (!curHotel) {
            curHotel = { id: 'h_gs_' + patch.hotels.length, city: '', hotelName: vName, rooms: [] };
            patch.hotels.push(curHotel);
          }
          if (vName && !curHotel.hotelName) curHotel.hotelName = vName;
          if (vName && curHotel.rooms.length === 0 && vName !== curHotel.hotelName) {
            const prevH = baseState.hotels && baseState.hotels[patch.hotels.length - 1];
            if (prevH && curHotel.hotelName === prevH.hotelName && vName !== prevH.hotelName) {
              curHotel.hotelName = vName;
            }
          }

          let status = '';
          let confNo = '';
          if (hotelCols.rem === 8 && c8 && c9) {
            status = c8;
            confNo = c9;
          } else if (fullRem) {
            const cm = fullRem.match(/^(.*?)\bConfirmation\s*No\.?\s*[-:]?\s*(.+)$/i);
            if (cm) {
              status = cm[1].trim();
              confNo = cm[2].trim();
            } else {
              status = fullRem;
            }
          }
          confNo = confNo.replace(/^confirmation\s*no\.?\s*[-:]?\s*/i, '').trim();

          curHotel.rooms.push({
            id: 'r_gs_' + patch.hotels.length + '_' + curHotel.rooms.length,
            ciDate: dispToIso(vCi),
            coDate: dispToIso(vCo),
            roomCategory: vCat,
            roomPlan: vPlan,
            adult: vAdult || '0',
            child: vChild || '0',
            status: status || 'Confirmed',
            confirmationNo: confNo,
            customRemarks: ''
          });
        }
        continue;
      }

      if (section === 'exp') {
        const vDate = rangeText(row, 1, Math.max(1, expCols.part - 1)) || getCell(row, expCols.date);
        const vPart = rangeText(row, expCols.part, Math.max(expCols.part, expCols.type - 1));
        const vType = rangeText(row, expCols.type, Math.max(expCols.type, expCols.time - 1)) || getCell(row, expCols.type);
        const vTime = rangeText(row, expCols.time, Math.max(expCols.time, expCols.rem - 1)) || getCell(row, expCols.time);
        const vRem = rangeText(row, expCols.rem, 25);
        if (mk === 'exp_row' || vDate || vPart) {
          patch.experiences.push({
            id: 'e_gs_' + patch.experiences.length + '_' + Date.now().toString(36).slice(-3),
            date: dispToIso(vDate),
            particular: vPart,
            type: vType || 'Join',
            time: vTime || '-',
            remarks: vRem
          });
        }
        continue;
      }

      if (section === 'incexc') {
        const incTxt = rangeText(row, 1, Math.max(1, excStartCol - 1));
        const excTxt = rangeText(row, excStartCol, 25);
        if (incTxt) {
          const cleanInc = incTxt.includes('**') ? incTxt : incTxt.replace(/\bBreakfast\*/g, '**Breakfast***');
          patch.inclusions.push(cleanInc);
        }
        if (excTxt) patch.exclusions.push(excTxt);
        continue;
      }
    }

    // Preserve fallback arrays if completely empty
    if (patch.customerNames.length === 0) patch.customerNames = (baseState.customerNames || ['']).slice();
    if (patch.hotels.length === 0) patch.hotels = baseState.hotels || [];
    if (patch.inclusions.length === 0) patch.inclusions = baseState.inclusions || [];
    if (patch.exclusions.length === 0) patch.exclusions = baseState.exclusions || [];

    return patch;
  }

  function summarizeVoucherDiff(oldS, newS) {
    const changes = [];
    if (JSON.stringify(oldS.customerNames) !== JSON.stringify(newS.customerNames)) changes.push('Customer Name(s)');
    if (oldS.invoiceNumber !== newS.invoiceNumber) changes.push('Invoice No.');
    if (oldS.issuedDate !== newS.issuedDate) changes.push('Issued Date');
    if (oldS.issuedBy !== newS.issuedBy) changes.push('Issued By');
    if (oldS.fileNumber !== newS.fileNumber) changes.push('File No.');
    if (oldS.noOfPerson !== newS.noOfPerson || oldS.destinations !== newS.destinations || oldS.duration !== newS.duration) {
      changes.push('Package Summary');
    }
    const normHotels = (arr) => (arr || []).map(h => ({
      city: h.city, hotelName: h.hotelName,
      rooms: (h.rooms || []).map(r => [r.ciDate, r.coDate, r.roomCategory, r.roomPlan, String(r.adult), String(r.child), r.status, r.confirmationNo])
    }));
    if (JSON.stringify(normHotels(oldS.hotels)) !== JSON.stringify(normHotels(newS.hotels))) {
      changes.push(`Hotels (${newS.hotels.length})`);
    }
    const normExps = (arr) => (arr || []).map(e => [e.date, e.particular, e.type, e.time, e.remarks]);
    if (JSON.stringify(normExps(oldS.experiences)) !== JSON.stringify(normExps(newS.experiences))) {
      changes.push(`Tours/Transfers (${newS.experiences.length})`);
    }
    if (JSON.stringify(oldS.inclusions) !== JSON.stringify(newS.inclusions) || JSON.stringify(oldS.exclusions) !== JSON.stringify(newS.exclusions)) {
      changes.push('Inclusions/Exclusions');
    }
    if (JSON.stringify(oldS.template) !== JSON.stringify(newS.template)) {
      changes.push('Contact/Note');
    }
    return changes;
  }

  async function pullVoucherFromGoogleSheet(state, explicitUrl) {
    const webhookUrl = getWebhookUrl();
    const targetUrl = explicitUrl || state.googleSheetUrl || null;
    const targetId = extractSpreadsheetIdFromUrl(targetUrl) || state.googleSheetId || null;
    const fileName = state.googleSheetFileName || buildSheetFileName(state);

    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        action: 'read_sheet_data',
        sheetId: targetId,
        sheetUrl: targetUrl ? String(targetUrl).split('#')[0] : null,
        inq: null,
        fileName: fileName,
        folderName: SHEETS_FOLDER_NAME
      })
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status} reading Google Sheet`);
    const result = await resp.json();
    if (!result || !result.success || !result.exists) {
      throw new Error((result && result.error) || 'Linked Google Sheet not found in Drive');
    }

    const tabs = Array.isArray(result.tabs) ? result.tabs : [];
    if (tabs.length === 0) throw new Error('Google Sheet has no readable tabs');

    // Honor explicit #gid=... in pasted URL first, then tab name, then tab containing "Booking Confirmation" cells!
    const gidMatch = String(targetUrl || '').match(/[#?&]gid=(\d+)/i);
    const requestedGid = gidMatch ? Number(gidMatch[1]) : null;
    const tabHasVoucherCells = (tb) => (tb.rows || []).some(rw =>
      rw.d && Object.values(rw.d).some(v => /booking\s+confirmation|day\s*wise\s*experience/i.test(String(v || '')))
    );
    const tab = (requestedGid !== null && tabs.find(tb => Number(tb.gid) === requestedGid))
      || tabs.find(tb => /booking\s*confirmation|voucher/i.test(tb.tabName || ''))
      || tabs.find(tabHasVoucherCells)
      || tabs[tabs.length - 1];
    const patch = parseSheetRowsIntoVoucherPatch(tab.rows || [], state);
    const diff = summarizeVoucherDiff(state, patch);

    return {
      patch,
      diff,
      fileId: result.fileId,
      sheetUrl: String(result.sheetUrl || targetUrl || '').split('#')[0],
      fileName: result.fileName || fileName,
      tabName: tab.tabName
    };
  }

  async function trashVoucherGoogleSheet(sheetInfo) {
    const targetUrl = (sheetInfo && sheetInfo.googleSheetUrl) || '';
    const targetId = extractSpreadsheetIdFromUrl(targetUrl) || (sheetInfo && sheetInfo.googleSheetId) || '';
    const fileName = (sheetInfo && sheetInfo.googleSheetFileName) || '';
    const folderName = (sheetInfo && sheetInfo.googleSheetFolder) || SHEETS_FOLDER_NAME;

    if (!targetId && !fileName) {
      return { trashed: false, skipped: true, reason: 'No linked Google Sheet' };
    }

    const deleteWebhookUrl = (localStorage.getItem('slw_voucher_delete_webhook_url') || '').trim() || DEFAULT_DELETE_WEBHOOK_URL;
    const resp = await fetch(deleteWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        action: 'delete_sheet',
        sheetId: targetId || null,
        sheetUrl: targetUrl ? String(targetUrl).split('#')[0] : null,
        fileName: fileName || null,
        folderName: folderName
      })
    });
    if (!resp.ok) {
      return { trashed: false, needsScriptRedeploy: true, error: `HTTP ${resp.status}`, sheetUrl: targetUrl };
    }
    const result = await resp.json();
    if (result && result.success && (result.trashed || result.alreadyGone)) {
      return {
        trashed: Boolean(result.trashed),
        alreadyGone: Boolean(result.alreadyGone),
        fileId: result.fileId || targetId,
        fileName: result.fileName || fileName
      };
    }
    // Older deployed Apps Script (v5.0) doesn't know action === 'delete_sheet' yet
    return {
      trashed: false,
      needsScriptRedeploy: true,
      error: (result && result.error) || 'Apps Script needs v5.1 deploy for auto-trash',
      sheetUrl: targetUrl || (targetId ? `https://docs.google.com/spreadsheets/d/${targetId}/edit` : '')
    };
  }

  async function downloadVoucherExcelFile(state) {
    const buffer = await buildVoucherExcelBuffer(state);
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildSheetFileName(state) + '.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return a.download;
  }

  window.SLW_VOUCHER_SHEETS = {
    getWebhookUrl,
    extractSpreadsheetIdFromUrl,
    buildSheetFileName,
    buildVoucherExcelBuffer,
    pushVoucherToGoogleSheet,
    pullVoucherFromGoogleSheet,
    parseSheetRowsIntoVoucherPatch,
    summarizeVoucherDiff,
    trashVoucherGoogleSheet,
    downloadVoucherExcelFile
  };
})();
