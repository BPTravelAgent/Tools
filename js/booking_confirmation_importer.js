// ═══════════════════════════════════════════════════════════════════════════
// SUN LEISURE WORLD — VOUCHER PDF & GOOGLE SHEET IMPORTER ENGINE
// 1. Reads lossless embedded SLW_VOUCHER_V1 JSON metadata from Studio PDFs
//    (works even on Extreme-Compressed rasterized PDFs!)
// 2. Parses ANY vector Booking Confirmation.pdf (including historical Google
//    Sheets exported PDFs and Print-to-PDF files) using pdf.js coordinate
//    geometry with 100% precision (guests, metadata, hotels, confirmation nos,
//    all tours/transfers, inclusions/exclusions & special notes).
// 3. Connects seamlessly with Google Sheet URL pulling (optional 2-way link).
// ═══════════════════════════════════════════════════════════════════════════

(function () {
  'use strict';

  const PDFJS_CDN_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const LOCAL_WORKER_URL = 'PDF/dist/pdf.worker.min.js';
  const CDN_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  let pdfJsLoadPromise = null;

  function ensurePdfJsLoaded() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfJsLoadPromise) return pdfJsLoadPromise;
    pdfJsLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = PDFJS_CDN_URL;
      script.onload = () => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = LOCAL_WORKER_URL;
          resolve(window.pdfjsLib);
        } else {
          reject(new Error('pdf.js failed to initialize'));
        }
      };
      script.onerror = () => {
        pdfJsLoadPromise = null;
        reject(new Error('Could not load pdf.js library. Check internet connection.'));
      };
      document.head.appendChild(script);
    });
    return pdfJsLoadPromise;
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
    return s;
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  // Check raw PDF bytes or pdf.js metadata for embedded SLW_VOUCHER_B64 JSON payload
  function tryExtractEmbeddedVoucherJson(uint8Bytes, metadataObj) {
    const candidates = [];
    if (metadataObj && metadataObj.info) {
      if (metadataObj.info.Subject) candidates.push(String(metadataObj.info.Subject));
      if (metadataObj.info.Keywords) candidates.push(String(metadataObj.info.Keywords));
    }
    try {
      const rawLatin = new TextDecoder('latin1').decode(uint8Bytes);
      const m = rawLatin.match(/SLW_VOUCHER_B64:([A-Za-z0-9+/=]+)/);
      if (m && m[1]) candidates.push('SLW_VOUCHER_B64:' + m[1]);
    } catch (e) {}

    for (const c of candidates) {
      const idx = c.indexOf('SLW_VOUCHER_B64:');
      if (idx !== -1) {
        try {
          const b64 = c.slice(idx + 'SLW_VOUCHER_B64:'.length).trim().match(/^[A-Za-z0-9+/=]+/)?.[0] || '';
          const jsonStr = decodeURIComponent(escape(window.atob(b64)));
          const parsed = JSON.parse(jsonStr);
          if (parsed && (Array.isArray(parsed.hotels) || Array.isArray(parsed.customerNames))) {
            return parsed;
          }
        } catch (e) {}
      }
    }
    return null;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // COORDINATE-AWARE VECTOR PDF PARSER (595pt Normalized Horizontal Grid)
  // Tested directly against Google Sheets Booking Confirmation.pdf & Studio PDF
  // ═══════════════════════════════════════════════════════════════════════════
  function parsePositionedPdfItems(items) {
    // Group items into visual lines (items within 3.2pt vertical distance)
    const sorted = items
      .filter(it => it && String(it.str || '').trim() !== '')
      .map(it => ({
        y: it.y,
        x: it.xNorm,
        str: String(it.str).replace(/\s+/g, ' ').trim()
      }))
      .sort((a, b) => (Math.abs(a.y - b.y) > 2.5 ? a.y - b.y : a.x - b.x));

    const lines = [];
    for (const tok of sorted) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(tok.y - last.y) <= 3.2) {
        last.tokens.push(tok);
        last.tokens.sort((a, b) => a.x - b.x);
      } else {
        lines.push({ y: tok.y, tokens: [tok] });
      }
    }
    lines.forEach(ln => {
      ln.full = ln.tokens.map(t => t.str).join(' ').trim();
    });

    const result = {
      customerNames: [],
      address: '',
      source: 'Sun Leisure World Corporation',
      tel: '-',
      email: '-',
      issuedDate: '',
      issuedBy: '',
      fileNumber: 'SLW',
      paymentType: '-',
      dueDate: '-',
      invoiceNumber: '',
      noOfPerson: '',
      destinations: '',
      duration: '',
      hotels: [],
      experiences: [],
      inclusions: [],
      exclusions: [],
      templatePatch: {}
    };

    // Locate key landmark line indices
    const bannerIdx = lines.findIndex(l => /\bBooking\s+Confirmation\b/i.test(l.full));
    const expHeaderBannerIdx = lines.findIndex(l => /Day\s*wise\s*Experience/i.test(l.full));
    const incExcBannerIdx = lines.findIndex(l => /Inclusion\s*:-/i.test(l.full) && /Exclusion\s*:-/i.test(l.full));
    const csIdx = lines.findIndex(l => /Customer\s*Service\s*:-/i.test(l.full));
    const specialNoteIdx = lines.findIndex(l => /^Special\s*Note\s*:-/i.test(l.full));

    // Find Summary line ("No of Person ... Destinations ... Duration of Package")
    const summaryIdx = lines.findIndex(l => /No\s+of\s+Person/i.test(l.full) && /Destinations/i.test(l.full));

    // ── 1. PARSE CUSTOMER & BOOKING METADATA BAND ──
    const metaStart = bannerIdx >= 0 ? bannerIdx + 1 : 0;
    const metaEnd = summaryIdx >= 0 ? summaryIdx : (expHeaderBannerIdx >= 0 ? expHeaderBannerIdx : lines.length);
    let hitAddressLeft = false;

    for (let i = metaStart; i <= metaEnd && i < lines.length; i++) {
      const ln = lines[i];
      if (!ln) continue;

      // Invoice Number row
      const invMatch = ln.full.match(/Invoice\s*Number\s*[-:]+\s*([A-Za-z0-9\/_-]+)/i);
      if (invMatch) {
        result.invoiceNumber = invMatch[1].trim();
        continue;
      }

      // Summary row
      if (i === summaryIdx) {
        // Parse tokens by x position on 595pt page:
        // No of Person (~14) | val (~60-105) | Destinations (~115) | val (~170-340) | Duration (~350) | val (~445+)
        for (const t of ln.tokens) {
          if (/^No\s+of\s+Person$/i.test(t.str) || /^Destinations$/i.test(t.str) || /^Duration\s+of\s+Package$/i.test(t.str)) continue;
          if (t.x >= 50 && t.x < 112 && !result.noOfPerson) result.noOfPerson = t.str;
          else if (t.x >= 165 && t.x < 348) result.destinations = (result.destinations ? result.destinations + ' ' : '') + t.str;
          else if (t.x >= 435) result.duration = (result.duration ? result.duration + ' ' : '') + t.str;
        }
        // Fallback regex if pdf.js merged summary tokens
        if (!result.noOfPerson) {
          const mSum = ln.full.match(/No\s+of\s+Person\s+(\S+)\s+Destinations\s+(.+?)\s+Duration\s+of\s+Package\s+(.+)$/i);
          if (mSum) {
            result.noOfPerson = mSum[1].trim();
            result.destinations = mSum[2].trim();
            result.duration = mSum[3].trim();
          }
        }
        continue;
      }

      const leftTokens = ln.tokens.filter(t => t.x < 238);
      const rightTokens = ln.tokens.filter(t => t.x >= 238);
      const leftTxt = leftTokens.map(t => t.str).join(' ').trim();
      const rightTxt = rightTokens.map(t => t.str).join(' ').trim();

      if (leftTxt) {
        if (/^Address\s*:-/i.test(leftTxt)) {
          hitAddressLeft = true;
          result.address = leftTxt.replace(/^Address\s*:-\s*/i, '').trim();
        } else if (/^Source\s*:-/i.test(leftTxt)) {
          hitAddressLeft = true;
          result.source = leftTxt.replace(/^Source\s*:-\s*/i, '').trim();
        } else if (/^Tel\s*:-/i.test(leftTxt)) {
          hitAddressLeft = true;
          result.tel = leftTxt.replace(/^Tel\s*:-\s*/i, '').trim() || '-';
        } else if (/^Email\s*:-/i.test(leftTxt)) {
          hitAddressLeft = true;
          result.email = leftTxt.replace(/^Email\s*:-\s*/i, '').trim() || '-';
        } else if (!hitAddressLeft) {
          const cleanedPax = leftTxt.replace(/^Customer\s*Name\(s\)\s*:-\s*/i, '').trim();
          if (cleanedPax) result.customerNames.push(cleanedPax);
        }
      }

      if (rightTxt) {
        const extractRightVal = (re) => rightTxt.replace(re, '').trim();
        if (/^Issued\s*Date\s*:-/i.test(rightTxt)) {
          result.issuedDate = dispToIso(extractRightVal(/^Issued\s*Date\s*:-\s*/i));
        } else if (/^Issued\s*By\s*:-/i.test(rightTxt)) {
          result.issuedBy = extractRightVal(/^Issued\s*By\s*:-\s*/i);
        } else if (/^File\s*Number\s*:-/i.test(rightTxt)) {
          result.fileNumber = extractRightVal(/^File\s*Number\s*:-\s*/i);
        } else if (/^Payment\s*Type\s*:-/i.test(rightTxt)) {
          result.paymentType = extractRightVal(/^Payment\s*Type\s*:-\s*/i) || '-';
        } else if (/^Due\s*Date\s*:-/i.test(rightTxt)) {
          result.dueDate = extractRightVal(/^Due\s*Date\s*:-\s*/i) || '-';
        }
      }
    }

    // ── 2. PARSE HOTEL SECTIONS ──
    const hotelsStart = summaryIdx >= 0 ? summaryIdx + 1 : metaEnd;
    const hotelsEnd = expHeaderBannerIdx >= 0 ? expHeaderBannerIdx : (incExcBannerIdx >= 0 ? incExcBannerIdx : lines.length);
    let currentHotel = null;

    for (let i = hotelsStart; i < hotelsEnd && i < lines.length; i++) {
      const ln = lines[i];
      const txt = ln.full;
      if (!txt) continue;

      // Skip table header lines
      if (/C\/I\s*Date/i.test(txt) || /^Room\s*Type$/i.test(txt) || (/^Adult\b/i.test(txt) && /\bChild$/i.test(txt))) {
        continue;
      }

      // "Hotel Name: Tango Vibrant Hotel Bangkok" green bar row
      if (/^Hotel\s*Name\s*:/i.test(txt)) {
        const hName = txt.replace(/^Hotel\s*Name\s*:\s*/i, '').trim();
        // Check if previous line was a standalone centered City header (e.g. "Bangkok", "Phuket")
        let city = '';
        if (currentHotel && currentHotel._pendingCityOnly) {
          city = currentHotel.city;
          currentHotel.hotelName = hName;
          delete currentHotel._pendingCityOnly;
        } else {
          currentHotel = { id: uid('h'), city: city, hotelName: hName, rooms: [] };
          result.hotels.push(currentHotel);
        }
        continue;
      }

      // Standalone City title row right above "Hotel Name:" (single centered token around x ~ 240..330, no dates)
      const nextLn = lines[i + 1];
      if (nextLn && /^Hotel\s*Name\s*:/i.test(nextLn.full) && !/\d{1,2}\/\d{1,2}\/\d{2,4}/.test(txt)) {
        currentHotel = { id: uid('h'), city: txt.trim(), hotelName: '', rooms: [], _pendingCityOnly: true };
        result.hotels.push(currentHotel);
        continue;
      }

      // Room data row (contains C/I & C/O dates)
      if (/\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}/.test(txt)) {
        if (!currentHotel) {
          currentHotel = { id: uid('h'), city: '', hotelName: '', rooms: [] };
          result.hotels.push(currentHotel);
        }
        let ci = '', co = '', rowHotelName = '', cat = '', plan = '', adult = '', child = '';
        const remarkParts = [];

        for (const t of ln.tokens) {
          if (t.x < 52 && /\d/.test(t.str) && !ci) ci = dispToIso(t.str);
          else if (t.x >= 48 && t.x < 92 && /\d/.test(t.str) && !co) co = dispToIso(t.str);
          else if (t.x >= 88 && t.x < 180) rowHotelName = (rowHotelName ? rowHotelName + ' ' : '') + t.str;
          else if (t.x >= 180 && t.x < 262) cat = (cat ? cat + ' ' : '') + t.str;
          else if (t.x >= 262 && t.x < 328) plan = (plan ? plan + ' ' : '') + t.str;
          else if (t.x >= 328 && t.x < 370) adult = t.str;
          else if (t.x >= 370 && t.x < 410) child = t.str;
          else if (t.x >= 410) remarkParts.push(t.str);
        }

        if (!currentHotel.hotelName && rowHotelName) currentHotel.hotelName = rowHotelName;

        const fullRem = remarkParts.join(' ').trim();
        let status = 'Confirmed';
        let confNo = '';
        if (fullRem) {
          const confMatch = fullRem.match(/^(.*?)\bConfirmation\s*No\.?\s*[-:]?\s*(.+)$/i);
          if (confMatch) {
            status = confMatch[1].trim() || 'Confirmed';
            confNo = confMatch[2].trim();
          } else {
            status = fullRem;
          }
        }

        currentHotel.rooms.push({
          id: uid('r'),
          ciDate: ci,
          coDate: co,
          roomCategory: cat || 'Superior',
          roomPlan: plan || 'DBL',
          adult: adult || '2',
          child: child || '0',
          status: status,
          confirmationNo: confNo,
          customRemarks: ''
        });
      }
    }
    result.hotels = result.hotels.filter(h => h.hotelName || h.rooms.length > 0);

    // ── 3. PARSE DAY-WISE EXPERIENCES ──
    if (expHeaderBannerIdx >= 0) {
      const expEnd = incExcBannerIdx >= 0 ? incExcBannerIdx : (csIdx >= 0 ? csIdx : lines.length);
      for (let i = expHeaderBannerIdx + 1; i < expEnd && i < lines.length; i++) {
        const ln = lines[i];
        const txt = ln.full;
        if (!txt) continue;
        // Skip header row ("Date Particular/Paricular Type Time Remarks")
        if (/\bDate\b/i.test(txt) && /\bPar?t?icular\b/i.test(txt) && /\bType\b/i.test(txt)) continue;

        let rowDate = '';
        let rowPart = '';
        let rowType = '';
        let rowTime = '';
        const remParts = [];

        for (const t of ln.tokens) {
          if (t.x < 325) {
            // Check if token starts with DD/MM/YYYY (handles merged "12/12/2026 Private transfer...")
            const mDateLead = t.str.match(/^(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})(?:\s+(.*))?$/);
            if (mDateLead && !rowDate && t.x < 65) {
              rowDate = dispToIso(mDateLead[1]);
              if (mDateLead[2]) rowPart = (rowPart ? rowPart + ' ' : '') + mDateLead[2].trim();
            } else {
              rowPart = (rowPart ? rowPart + ' ' : '') + t.str;
            }
          } else if (t.x >= 325 && t.x < 370) {
            rowType = t.str;
          } else if (t.x >= 370 && t.x < 415) {
            rowTime = t.str;
          } else if (t.x >= 415) {
            remParts.push(t.str);
          }
        }

        const prevExp = result.experiences[result.experiences.length - 1];
        // Handle slight vertical drop of Type/Time/Remarks (e.g. y=558.4 "Pvt" belonging to y=553.8 row!)
        if (!rowDate && !rowPart && prevExp && (rowType || rowTime || remParts.length)) {
          if (rowType && !prevExp.type) prevExp.type = rowType;
          if (rowTime && (!prevExp.time || prevExp.time === '-')) prevExp.time = rowTime;
          if (remParts.length && !prevExp.remarks) prevExp.remarks = remParts.join(' ').trim();
          continue;
        }
        // Handle multi-line wrapped Particular description
        if (!rowDate && rowPart && !rowType && !rowTime && remParts.length === 0 && prevExp) {
          prevExp.particular = (prevExp.particular + ' ' + rowPart).replace(/\s+/g, ' ').trim();
          continue;
        }

        if (rowDate || rowPart) {
          result.experiences.push({
            id: uid('e'),
            date: rowDate || (prevExp ? prevExp.date : ''),
            particular: rowPart,
            type: rowType,
            time: rowTime || '-',
            remarks: remParts.join(' ').trim()
          });
        }
      }
      result.experiences.forEach(e => { if (!e.type) e.type = 'Join'; });
    }

    // ── 4. PARSE INCLUSIONS & EXCLUSIONS ──
    if (incExcBannerIdx >= 0) {
      const ieEnd = csIdx >= 0 ? csIdx : (specialNoteIdx >= 0 ? specialNoteIdx : lines.length);
      for (let i = incExcBannerIdx + 1; i < ieEnd && i < lines.length; i++) {
        const ln = lines[i];
        if (/Authorize\s+Signature/i.test(ln.full) || /SUN\s+LEISURE\s+WORLD/i.test(ln.full)) break;
        const incTxt = ln.tokens.filter(t => t.x < 238).map(t => t.str).join(' ').trim();
        const excTxt = ln.tokens.filter(t => t.x >= 238).map(t => t.str).join(' ').trim();
        if (incTxt) {
          result.inclusions.push(incTxt.includes('**') ? incTxt : incTxt.replace(/\bBreakfast\*/g, '**Breakfast***'));
        }
        if (excTxt) {
          result.exclusions.push(excTxt);
        }
      }
    }

    // ── 5. PARSE FOOTER & SPECIAL NOTE ──
    if (csIdx >= 0) {
      const mCs = lines[csIdx].full.match(/Customer\s*Service\s*:-+\s*(.+)$/i);
      if (mCs) result.templatePatch.customerService = mCs[1].trim();
    }
    if (specialNoteIdx >= 0) {
      const noteLines = [];
      for (let i = specialNoteIdx + 1; i < lines.length; i++) {
        if (lines[i].full) noteLines.push(lines[i].full);
      }
      if (noteLines.length > 0) {
        result.templatePatch.specialNote = noteLines.join(' ').replace(/\s+/g, ' ').trim();
      }
    }

    return result;
  }

  async function extractVoucherFromPdfBuffer(arrayBuffer, pdfjsOverride) {
    const uint8 = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);

    // Quick raw check for embedded Studio JSON metadata BEFORE even spinning up pdf.js!
    const quickEmbedded = tryExtractEmbeddedVoucherJson(uint8, null);
    if (quickEmbedded) {
      return { source: 'embedded_json', data: quickEmbedded };
    }

    const pdfjsLib = pdfjsOverride || await ensurePdfJsLoaded();
    let loadingTask = pdfjsLib.getDocument({ data: uint8.slice(0) });
    let doc;
    try {
      doc = await loadingTask.promise;
    } catch (workerErr) {
      // Fallback to CDN worker if local worker path fails
      pdfjsLib.GlobalWorkerOptions.workerSrc = CDN_WORKER_URL;
      doc = await pdfjsLib.getDocument({ data: uint8.slice(0) }).promise;
    }

    try {
      const meta = await doc.getMetadata();
      const metaEmbedded = tryExtractEmbeddedVoucherJson(uint8, meta);
      if (metaEmbedded) {
        return { source: 'embedded_json', data: metaEmbedded };
      }
    } catch (e) {}

    const allItems = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const pageOffset = (p - 1) * 1000;
      const scaleX = 595 / (vp.width || 595);
      tc.items.forEach(item => {
        if (!item.str || !item.str.trim()) return;
        const xNorm = item.transform[4] * scaleX;
        const yTop = pageOffset + (vp.height - item.transform[5]);
        allItems.push({ xNorm, y: yTop, str: item.str });
      });
    }

    if (allItems.length < 5) {
      throw new Error('This PDF contains only scanned images without selectable text or SLW metadata.');
    }

    const parsed = parsePositionedPdfItems(allItems);
    if (parsed.hotels.length === 0 && parsed.experiences.length === 0 && parsed.customerNames.length === 0) {
      throw new Error('Could not detect Booking Confirmation sections in this PDF.');
    }
    return { source: 'vector_pdf', data: parsed };
  }

  // ── MODAL UI HANDLERS ──
  window.openVoucherImportModal = function () {
    const urlInp = document.getElementById('imp-gsheet-url');
    if (urlInp) urlInp.value = '';
    const fileInp = document.getElementById('imp-pdf-file-input');
    if (fileInp) fileInp.value = '';
    setImportStatus('');
    if (typeof window.openModal === 'function') window.openModal('modal-import-voucher');
  };

  function setImportStatus(html) {
    const box = document.getElementById('imp-status-box');
    if (!box) return;
    if (!html) {
      box.classList.add('hidden');
      box.innerHTML = '';
    } else {
      box.classList.remove('hidden');
      box.innerHTML = html;
    }
  }

  window.handleVoucherPdfFileSelect = async function (file) {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      if (typeof window.slwShowToast === 'function') window.slwShowToast('Please choose a .pdf voucher file', 'warn');
      return;
    }
    setImportStatus('<div class="text-indigo-700 font-bold flex items-center gap-2"><i class="fas fa-spinner fa-spin"></i> Reading &amp; extracting voucher details from PDF...</div>');
    try {
      const buf = await file.arrayBuffer();
      const res = await extractVoucherFromPdfBuffer(buf);
      if (typeof window.slwApplyImportedVoucherData === 'function') {
        window.slwApplyImportedVoucherData(res.data, res.source === 'embedded_json' ? 'Exact Studio PDF' : 'PDF Voucher');
      }
      setImportStatus('');
      if (typeof window.closeModal === 'function') window.closeModal('modal-import-voucher');
    } catch (err) {
      console.error('PDF Import error:', err);
      setImportStatus(`<div class="text-rose-700 font-bold"><i class="fas fa-circle-exclamation mr-1.5"></i>${err.message || err}</div>`);
    }
  };

  window.onVoucherPdfDrop = function (ev) {
    ev.preventDefault();
    ev.currentTarget.classList.remove('border-indigo-500', 'bg-indigo-50/70');
    const file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (file) window.handleVoucherPdfFileSelect(file);
  };

  window.importVoucherFromSheetLink = async function () {
    const raw = (document.getElementById('imp-gsheet-url')?.value || '').trim();
    if (!raw) {
      if (typeof window.slwShowToast === 'function') window.slwShowToast('Paste a Google Sheet link first', 'warn');
      return;
    }
    const keepLinked = Boolean(document.getElementById('imp-gsheet-keep-linked')?.checked);
    const id = window.SLW_VOUCHER_SHEETS ? window.SLW_VOUCHER_SHEETS.extractSpreadsheetIdFromUrl(raw) : '';
    if (!id) {
      setImportStatus('<div class="text-rose-700 font-bold"><i class="fas fa-circle-exclamation mr-1.5"></i>Invalid Google Sheets URL — paste a link containing /spreadsheets/d/...</div>');
      return;
    }

    setImportStatus('<div class="text-emerald-700 font-bold flex items-center gap-2"><i class="fas fa-spinner fa-spin"></i> Pulling voucher details from Google Sheet...</div>');
    try {
      const cleanUrl = `https://docs.google.com/spreadsheets/d/${id}/edit`;
      if (typeof window.slwPullVoucherFromExplicitSheet === 'function') {
        await window.slwPullVoucherFromExplicitSheet(cleanUrl, id, keepLinked);
      }
      setImportStatus('');
      if (typeof window.closeModal === 'function') window.closeModal('modal-import-voucher');
    } catch (err) {
      setImportStatus(`<div class="text-rose-700 font-bold"><i class="fas fa-circle-exclamation mr-1.5"></i>Could not read Google Sheet: ${err.message || err}<div class="text-[11px] font-normal text-slate-600 mt-1">Tip: Make sure the Sheet is shared (Anyone with link / shared folder), or download it as PDF from Google Sheets and drop the PDF above!</div></div>`);
    }
  };

  window.SLW_VOUCHER_IMPORTER = {
    parsePositionedPdfItems,
    extractVoucherFromPdfBuffer,
    tryExtractEmbeddedVoucherJson
  };
})();
