/**
 * Official Vietnamese Visa Application Form — Mẫu (Form) NA1
 * Exact 1:1 Vector Layout & PDF-Lib Export Engine (Black & White, Bold Filled Text, Vector Checkmarks)
 * Works identically in Browser (SVG Live A4 Preview + PDF Download) and Node.js (Verification).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.NA1Engine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PAGE_W = 595.32;
  const PAGE_H = 841.92;
  const LEFT_X = 85.10;
  const RIGHT_X = 539.00;
  const LINE_H = 13.80;
  const P1_BOTTOM_LIMIT = 48.20; // Exact Word 1.7cm bottom margin threshold

  // Default blank form state
  function createEmptyFormData() {
    return {
      // 1. Full name (in Capital letters)
      fullName: '',
      // 2. Sex: 'M' | 'F' | ''
      sex: '',
      // 3. Date of birth
      dobDay: '',
      dobMonth: '',
      dobYear: '',
      // 4. Place of birth
      placeOfBirth: '',
      // 5 & 6. Nationality
      nationalityAtBirth: '',
      currentNationality: '',
      // 7 & 8. Religion & Occupation
      religion: '',
      occupation: '',
      // 9. Employer and business address
      employerAddress: '',
      // 10. Permanent residential address & Telephone/Email
      permanentAddress1: '',
      permanentAddress2: '',
      phoneEmail: '',
      // 11. Family members (up to 7 rows)
      familyMembers: [],
      // 12. Passport details
      // passportPlacement: 'official' (số: PassportNo, (4): PassportType) | 'sample' (số: dots, (4): PassportNo)
      passportNo: '',
      passportType: '',
      passportPlacement: 'official',
      issuingAuthority: '',
      expiryDate: '', // DD/MM/YYYY
      // 13. Date of previous entry into Viet Nam (if any)
      previousEntry: '',
      // 14. Intended date of entry & length of stay
      intendedEntryDate: '', // DD/MM/YYYY
      intendedStayDays: '',
      // 15. Purpose of entry
      purposeOfEntry: '',
      // 16. Intended temporary residential address in Viet Nam
      vnTempAddress: '',
      // 17. Hosting organisation / individual in Viet Nam
      hostingOrgName: '',
      hostingOrgAddress: '',
      hostingIndName: '',
      hostingIndAddress: '',
      hostingIndRelation: '',
      // 18. Accompanying children under 14 (up to 2 rows)
      childrenUnder14: [],
      // 19. Applying for a Visa: 'single' | 'multiple' | ''
      visaEntries: '',
      visaValidFrom: '', // DD/MM/YYYY
      visaValidTo: '',   // DD/MM/YYYY
      // 20. Other requests (if any)
      otherRequests: '',
      // Declaration: Done at & date & optional printed name
      doneAtPlace: '',
      doneDateDay: '',
      doneDateMonth: '',
      doneDateYear: '',
      printApplicantNameBelowSig: false,
      // Custom manual free-placed bold texts & ticks directly on Page 1 / Page 2
      customTexts: [], // [{ id, page: 0|1, x, y, text, size }]
      customTicks: [], // [{ id, page: 0|1, x, y, size }]
      // Options
      showTopPageNumbers: true,
      tickStyle: 'check' // 'check' (✓) | 'solid' (■)
    };
  }

  // Exact sample data matching NA1-Sample.pdf
  function createSampleFormData() {
    const d = createEmptyFormData();
    d.fullName = 'SITTA BRAHMANA HERATH MUDIYANSELAGE WALAWWE BUDDIKA TAMINDA BANDARA ELLEPOLA';
    d.sex = 'M';
    d.dobDay = '12';
    d.dobMonth = '11';
    d.dobYear = '1980';
    d.placeOfBirth = 'Colombo';
    d.nationalityAtBirth = 'Sri Lankan';
    d.currentNationality = 'Sri Lankan';
    d.religion = 'Buddhism';
    d.occupation = 'Director';
    d.employerAddress = 'Auto Harbour (pvt) ltd- 187, Puttalam Road, Kurunegala.';
    d.permanentAddress1 = 'No 05, Lake Round, Bamunugedara Road,';
    d.permanentAddress2 = 'Kurunegala.';
    d.phoneEmail = '+94 718322290';
    d.passportNo = 'P1295555';
    d.passportType = 'Ordinary';
    d.passportPlacement = 'official';
    d.issuingAuthority = 'Sri Lanka';
    d.expiryDate = '09/09/2036';
    d.intendedEntryDate = '02/11/2026';
    d.intendedStayDays = '12';
    d.purposeOfEntry = 'Travel Purpose';
    d.vnTempAddress = 'Super Candle Hotel - 301 Đội Cấn, Ngọc Hà, Hà Nội, Vietnam';
    d.hostingOrgName = 'Silk Vietnam Travel';
    d.hostingOrgAddress = 'Adjacent 14-28, Tu Hiep Resettlement Area, Thanh Tri, Hanoi.';
    d.visaEntries = 'single';
    d.visaValidFrom = '01/11/2026';
    d.visaValidTo = '14/11/2026';
    return d;
  }

  // Word-wrap helper using exact font width measurement
  function wrapTextToLines(text, style, size, firstLineMaxWidth, nextLineMaxWidth, measureWidth) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const words = clean.split(' ');
    const lines = [];
    let currentLine = '';
    let maxW = firstLineMaxWidth;

    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const candidate = currentLine ? currentLine + ' ' + word : word;
      if (measureWidth(candidate, style, size) <= maxW) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          maxW = nextLineMaxWidth;
          // Check if single word itself exceeds maxW
          if (measureWidth(word, style, size) <= maxW) {
            currentLine = word;
          } else {
            // Character-level split for ultra-long unbroken tokens
            let chunk = '';
            for (const ch of word) {
              if (measureWidth(chunk + ch, style, size) <= maxW) {
                chunk += ch;
              } else {
                if (chunk) lines.push(chunk);
                chunk = ch;
              }
            }
            currentLine = chunk;
          }
        } else {
          // Word on empty first line exceeds firstLineMaxWidth
          if (lines.length === 0 && measureWidth(word, style, size) <= nextLineMaxWidth) {
            lines.push('');
            maxW = nextLineMaxWidth;
            currentLine = word;
          } else {
            let chunk = '';
            for (const ch of word) {
              if (measureWidth(chunk + ch, style, size) <= maxW) {
                chunk += ch;
              } else {
                if (chunk) lines.push(chunk);
                maxW = nextLineMaxWidth;
                chunk = ch;
              }
            }
            currentLine = chunk;
          }
        }
      }
    }
    if (currentLine) lines.push(currentLine);
    return lines;
  }

  /**
   * Computes exact 2-page A4 layout instructions.
   * Coordinates use PDF coordinate space: origin (0,0) at bottom-left, y increasing upwards.
   * @param {Object} rawData - Form data object
   * @param {Function} measureWidth - (text, style: 'regular'|'bold'|'italic'|'boldItalic', sizePt) => widthPt
   */
  function computeNA1Layout(rawData, measureWidth) {
    const d = Object.assign(createEmptyFormData(), rawData || {});
    const pages = [
      { width: PAGE_W, height: PAGE_H, texts: [], rects: [], checkboxes: [], hotspots: [], customTicks: [], customTexts: [] },
      { width: PAGE_W, height: PAGE_H, texts: [], rects: [], checkboxes: [], hotspots: [], customTicks: [], customTexts: [] }
    ];

    function addHotspot(pageIdx, key, label, x, yBaseline, w, h, opts) {
      pages[pageIdx].hotspots.push(Object.assign({
        key,
        label,
        x,
        y: yBaseline - 2.8,
        w: Math.max(18, w),
        h: h || 14.2,
        fontSize: 12,
        uppercase: false,
        multiline: false
      }, opts || {}));
    }

    function addText(pageIdx, x, y, text, style, size) {
      if (text === undefined || text === null || text === '') return;
      pages[pageIdx].texts.push({ x, y, text: String(text), style: style || 'regular', size: size || 12 });
    }

    function addCenteredText(pageIdx, centerX, y, text, style, size) {
      if (!text) return;
      const w = measureWidth(String(text), style || 'regular', size || 12);
      addText(pageIdx, centerX - w / 2, y, text, style, size);
    }

    function addRightAlignedText(pageIdx, rightX, y, text, style, size) {
      if (!text) return;
      const w = measureWidth(String(text), style || 'regular', size || 12);
      addText(pageIdx, rightX - w, y, text, style, size);
    }

    function addRect(pageIdx, x, y, w, h, lineWidth) {
      pages[pageIdx].rects.push({ x, y, w, h, lineWidth: lineWidth || 0.5 });
    }

    function addCheckbox(pageIdx, id, x, yBaseline, checked) {
      // Exact Wingdings checkbox size & baseline alignment in 12pt Times New Roman
      const size = 9.0;
      const y = yBaseline - 0.35;
      pages[pageIdx].checkboxes.push({
        id,
        x,
        y,
        size,
        checked: !!checked,
        tickStyle: d.tickStyle || 'check'
      });
    }

    // ── Top Page Numbers (6 and 7) ──
    if (d.showTopPageNumbers !== false) {
      addText(0, 308.40, 793.25, '6', 'regular', 14);
      addText(1, 308.40, 793.25, '7', 'regular', 14);
    }

    // ══════════════════════════════════════════════════════════════════
    // PAGE 1 HEADER: 4x6cm Photo Box + Circular Ref + Form Title
    // ══════════════════════════════════════════════════════════════════
    // Photo box: x=79.67, y=689.63, w=69.20, h=86.07
    addRect(0, 79.67, 689.63, 69.20, 86.07, 0.5);
    const photoBoxCenterX = 79.67 + 69.20 / 2;
    addCenteredText(0, photoBoxCenterX, 746.90, 'Ảnh - photo', 'regular', 12);
    addCenteredText(0, photoBoxCenterX, 733.10, '4x6 cm', 'regular', 12);
    addCenteredText(0, photoBoxCenterX, 719.28, 'See notes', 'regular', 12);
    addCenteredText(0, photoBoxCenterX, 705.48, '(2)', 'regular', 12);

    // Top-right form identifier
    addRightAlignedText(0, 538.70, 766.46, 'Mẫu (Form)NA1', 'bold', 10);
    addRightAlignedText(0, 538.70, 755.22, 'Ban hành kèm theo thông tư số 04/2015/TT-BCA', 'regular', 10);
    addRightAlignedText(0, 538.70, 743.72, 'ngày 05 tháng 01 năm 2015', 'regular', 10);

    // Title block centered in right header column (x=149.13 .. 544.21 => center 346.42)
    addCenteredText(0, 346.42, 722.60, 'TỜ KHAI ĐỀ NGHỊ CẤP THỊ THỰC VIỆT NAM (1)', 'bold', 13);
    addCenteredText(0, 346.42, 707.98, 'VIETNAMESE VISA APPLICATION FORM', 'italic', 13);
    addCenteredText(0, 346.42, 693.04, '(Dùng cho người nước ngoài - For foreigners)', 'regular', 13);

    // Flow cursor that smoothly overflows from Page 1 bottom (< 48.20pt) to Page 2 top (765.46pt)
    let curPage = 0;
    let curY = 664.78;

    function nextLine(step) {
      curY -= (step !== undefined ? step : LINE_H);
      if (curPage === 0 && curY < P1_BOTTOM_LIMIT) {
        curPage = 1;
        curY = 765.46;
      }
    }

    // ── ITEM 1: Full name (in Capital letters) ──
    const lbl1 = '1- Họ tên (chữ in hoa): ';
    addText(curPage, LEFT_X, curY, lbl1, 'regular', 12);
    const x1Val = 198.20;
    const item1StartPage = curPage;
    const item1StartY = curY;
    const fullNameUpper = String(d.fullName || '').toUpperCase().trim();
    if (fullNameUpper) {
      const nameLines = wrapTextToLines(fullNameUpper, 'bold', 12, RIGHT_X - x1Val, RIGHT_X - LEFT_X, measureWidth);
      if (nameLines[0]) {
        addText(curPage, x1Val, curY, nameLines[0], 'bold', 12);
      }
      for (let i = 1; i < nameLines.length; i++) {
        nextLine();
        addText(curPage, LEFT_X, curY, nameLines[i], 'bold', 12);
      }
      const extraLines = Math.max(0, nameLines.length - 1);
      addHotspot(item1StartPage, 'fullName', '1. Full Name (CAPS)', extraLines > 0 ? LEFT_X : x1Val, curY, extraLines > 0 ? (RIGHT_X - LEFT_X) : (RIGHT_X - x1Val), 14.2 + extraLines * LINE_H, { uppercase: true, multiline: extraLines > 0 });
    } else {
      addText(curPage, 198.33, curY, '…………………………………………………………………………', 'regular', 12);
      addHotspot(item1StartPage, 'fullName', '1. Full Name (CAPS)', x1Val, item1StartY, RIGHT_X - x1Val, 14.2, { uppercase: true });
    }
    nextLine();
    // Exact NA1 quirk: "Full name " is Regular, "(in Capital letters)" is Italic
    addText(curPage, LEFT_X, curY, 'Full name', 'regular', 12);
    addText(curPage, 136.43, curY, '(in Capital letters)', 'italic', 12);
    nextLine();

    // ── ITEM 2: Sex & ITEM 3: Date of birth ──
    addText(curPage, LEFT_X, curY, '2- Giới tính:', 'regular', 12);
    addText(curPage, 166.95, curY, 'Nam', 'regular', 12);
    addCheckbox(curPage, 'sex_M', 193.35, curY, d.sex === 'M');
    addText(curPage, 236.80, curY, 'Nữ', 'regular', 12);
    addCheckbox(curPage, 'sex_F', 255.10, curY, d.sex === 'F');

    const dd = String(d.dobDay || '').trim();
    const mm = String(d.dobMonth || '').trim();
    const yy = String(d.dobYear || '').trim();
    if (dd || mm || yy) {
      let cx = 341.40;
      const p1 = '3- Sinh ngày ';
      addText(curPage, cx, curY, p1, 'regular', 12);
      cx += measureWidth(p1, 'regular', 12);

      const ddStr = dd || '….';
      const ddStyle = dd ? 'bold' : 'regular';
      const ddW = measureWidth(ddStr, ddStyle, 12);
      addText(curPage, cx, curY, ddStr, ddStyle, 12);
      addHotspot(curPage, 'dobDay', '3. Birth Day (DD)', cx - 2, curY, Math.max(20, ddW + 4), 14.2);
      cx += ddW;

      const p2 = (dd ? '. tháng ' : ' tháng ');
      addText(curPage, cx, curY, p2, 'regular', 12);
      cx += measureWidth(p2, 'regular', 12);

      const mmStr = mm || '….';
      const mmStyle = mm ? 'bold' : 'regular';
      const mmW = measureWidth(mmStr, mmStyle, 12);
      addText(curPage, cx, curY, mmStr, mmStyle, 12);
      addHotspot(curPage, 'dobMonth', '3. Birth Month (MM)', cx - 2, curY, Math.max(20, mmW + 4), 14.2);
      cx += mmW;

      const p3 = ' năm ';
      addText(curPage, cx, curY, p3, 'regular', 12);
      cx += measureWidth(p3, 'regular', 12);

      const yyStr = yy || '…….......';
      const yyStyle = yy ? 'bold' : 'regular';
      const yyW = measureWidth(yyStr, yyStyle, 12);
      addText(curPage, cx, curY, yyStr, yyStyle, 12);
      addHotspot(curPage, 'dobYear', '3. Birth Year (YYYY)', cx - 2, curY, Math.max(36, yyW + 8), 14.2);
    } else {
      addText(curPage, 341.15, curY, '3- Sinh ngày …. tháng …. năm…….......', 'regular', 12);
      addHotspot(curPage, 'dobDay', '3. Birth Day (DD)', 404.0, curY, 20, 14.2);
      addHotspot(curPage, 'dobMonth', '3. Birth Month (MM)', 451.0, curY, 20, 14.2);
      addHotspot(curPage, 'dobYear', '3. Birth Year (YYYY)', 491.0, curY, 46, 14.2);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Sex', 'italic', 12);
    addText(curPage, 166.95, curY, 'Male', 'italic', 12);
    addText(curPage, 236.80, curY, 'Female', 'italic', 12);
    addText(curPage, 341.40, curY, 'Date of birth (Day, Month, Year)', 'italic', 12);
    nextLine();

    // ── ITEM 4: Place of birth ──
    addText(curPage, LEFT_X, curY, '4- Nơi sinh:', 'regular', 12);
    const pob = String(d.placeOfBirth || '').trim();
    addHotspot(curPage, 'placeOfBirth', '4. Place of Birth', 145.73, curY, RIGHT_X - 145.73, 14.2);
    if (pob) {
      const pobLines = wrapTextToLines(pob, 'bold', 12, RIGHT_X - 145.80, RIGHT_X - LEFT_X, measureWidth);
      if (pobLines[0]) addText(curPage, 145.80, curY, pobLines[0], 'bold', 12);
      for (let i = 1; i < pobLines.length; i++) {
        nextLine();
        addText(curPage, LEFT_X, curY, pobLines[i], 'bold', 12);
      }
    } else {
      addText(curPage, 145.73, curY, '…………………………………………………………………………………….', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Place of birth', 'italic', 12);
    nextLine();

    // ── ITEM 5 & ITEM 6: Nationality at birth & Current nationality ──
    const natBirth = String(d.nationalityAtBirth || '').trim();
    const natCurr = String(d.currentNationality || '').trim();
    addText(curPage, LEFT_X, curY, '5- Quốc tịch gốc:', 'regular', 12);
    const xItem6 = (natBirth || natCurr) ? 317.35 : 330.75;
    addHotspot(curPage, 'nationalityAtBirth', '5. Nationality at Birth', 168.67, curY, xItem6 - 172.0, 14.2);
    if (natBirth) {
      addText(curPage, 171.60, curY, natBirth, 'bold', 12);
    } else {
      addText(curPage, 168.67, curY, '…………………………………..', 'regular', 12);
    }
    addText(curPage, xItem6, curY, '6- Quốc tịch hiện nay:', 'regular', 12);
    const x6ValStart = xItem6 + measureWidth('6- Quốc tịch hiện nay: ', 'regular', 12);
    addHotspot(curPage, 'currentNationality', '6. Current Nationality', x6ValStart - 2, curY, RIGHT_X - x6ValStart + 2, 14.2);
    if (natCurr) {
      addText(curPage, x6ValStart, curY, natCurr, 'bold', 12);
    } else {
      const x6Dots = xItem6 + measureWidth('6- Quốc tịch hiện nay:', 'regular', 12);
      addText(curPage, x6Dots, curY, '……………………', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Nationality at birth', 'italic', 12);
    addText(curPage, 312.75, curY, 'Current nationality:', 'italic', 12);
    nextLine();

    // ── ITEM 7 & ITEM 8: Religion & Occupation ──
    const rel = String(d.religion || '').trim();
    const occ = String(d.occupation || '').trim();
    addText(curPage, LEFT_X, curY, '7- Tôn giáo:', 'regular', 12);
    const xItem8 = (rel || occ) ? 314.23 : 330.45;
    addHotspot(curPage, 'religion', '7. Religion', 144.37, curY, xItem8 - 148.0, 14.2);
    if (rel) {
      addText(curPage, 147.38, curY, rel, 'bold', 12);
    } else {
      addText(curPage, 144.37, curY, '………………………………………..', 'regular', 12);
    }
    addText(curPage, xItem8, curY, '8- Nghề nghiệp:', 'regular', 12);
    const x8ValStart = xItem8 + measureWidth('8- Nghề nghiệp: ', 'regular', 12);
    addHotspot(curPage, 'occupation', '8. Occupation', x8ValStart - 2, curY, RIGHT_X - x8ValStart + 2, 14.2);
    if (occ) {
      addText(curPage, x8ValStart, curY, occ, 'bold', 12);
    } else {
      const x8Dots = xItem8 + measureWidth('8- Nghề nghiệp:', 'regular', 12);
      addText(curPage, x8Dots, curY, '…………………………', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Religion', 'italic', 12);
    addText(curPage, 314.85, curY, 'Occupation', 'italic', 12);
    nextLine();

    // ── ITEM 9: Employer and business address ──
    addText(curPage, LEFT_X, curY, '9- Nơi làm việc:', 'regular', 12);
    const emp = String(d.employerAddress || '').trim();
    addHotspot(curPage, 'employerAddress', '9. Employer & Business Address', 166.70, curY, RIGHT_X - 166.70, 14.2);
    if (emp) {
      const empLines = wrapTextToLines(emp, 'bold', 12, RIGHT_X - 166.70, RIGHT_X - LEFT_X, measureWidth);
      if (empLines[0]) addText(curPage, 166.70, curY, empLines[0], 'bold', 12);
      for (let i = 1; i < empLines.length; i++) {
        nextLine();
        addText(curPage, LEFT_X, curY, empLines[i], 'bold', 12);
      }
    } else {
      addText(curPage, 166.72, curY, '………………………………………………………………………………', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Employer and business address', 'italic', 12);
    nextLine();

    // ── ITEM 10: Permanent residential address & Telephone/Email ──
    addText(curPage, LEFT_X, curY, '10- Địa chỉ thường trú:', 'regular', 12);
    let addr1 = String(d.permanentAddress1 || '').trim();
    let addr2 = String(d.permanentAddress2 || '').trim();
    const phone = String(d.phoneEmail || '').trim();

    if (addr1 && !addr2) {
      const autoLines = wrapTextToLines(addr1, 'bold', 12, RIGHT_X - 198.90, 280.0 - LEFT_X, measureWidth);
      if (autoLines.length > 1) {
        addr1 = autoLines[0];
        addr2 = autoLines.slice(1).join(' ');
      }
    }

    addHotspot(curPage, 'permanentAddress1', '10. Permanent Address (Line 1)', 198.90, curY, RIGHT_X - 198.90, 14.2);
    if (addr1) {
      addText(curPage, 198.90, curY, addr1, 'bold', 12);
    } else {
      addText(curPage, 198.93, curY, '…………………………………………………………………………', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Permanent residential address', 'italic', 12);
    nextLine();

    const xPhoneLbl = (addr1 || addr2 || phone) ? 284.45 : 292.15;
    addHotspot(curPage, 'permanentAddress2', '10b. City / Address Line 2', LEFT_X, curY, xPhoneLbl - LEFT_X - 4, 14.2);
    if (addr2) {
      addText(curPage, LEFT_X, curY, addr2, 'bold', 12);
    } else if (!addr1) {
      addText(curPage, LEFT_X, curY, '…………………………………………….', 'regular', 12);
    }

    addText(curPage, xPhoneLbl, curY, 'Số điện thoại/Email:', 'regular', 12);
    const xPhoneVal = xPhoneLbl + measureWidth('Số điện thoại/Email: ', 'regular', 12);
    addHotspot(curPage, 'phoneEmail', '10. Telephone / Email', xPhoneVal - 2, curY, RIGHT_X - xPhoneVal + 2, 14.2);
    if (phone) {
      addText(curPage, xPhoneVal, curY, phone, 'bold', 12);
    } else {
      const xPhoneDots = xPhoneLbl + measureWidth('Số điện thoại/Email:', 'regular', 12);
      addText(curPage, xPhoneDots, curY, '………………………………', 'regular', 12);
    }
    nextLine();
    const xPhoneSub = (addr1 || addr2 || phone) ? 289.13 : 334.15;
    addText(curPage, xPhoneSub, curY, 'Telephone/Emai.', 'italic', 12);
    nextLine();

    // ── ITEM 11: Family members table ──
    addText(curPage, LEFT_X, curY, '11- Thân nhân', 'regular', 12);
    addText(curPage, 158.00, curY, 'Family members', 'italic', 12);
    addText(curPage, 238.40, curY, ':', 'regular', 12);

    // Exact 6-column table from NA1.pdf
    const t11Cols = [
      { x: 63.75,  w: 94.13 },
      { x: 157.88, w: 100.02 },
      { x: 257.90, w: 39.90 },
      { x: 297.80, w: 106.33 },
      { x: 404.13, w: 63.80 },
      { x: 467.93, w: 99.22 }
    ];
    const t11Left = 63.75;
    const t11TotalW = 503.40;
    const t11HeaderH = 41.90;
    const t11RowH = 14.30;
    const fam = Array.isArray(d.familyMembers) ? d.familyMembers : [];
    const t11Rows = Math.max(7, fam.length);
    const t11Top = curY - 3.50;
    const t11Bottom = t11Top - t11HeaderH - t11Rows * t11RowH;

    // Outer & grid lines for Table 11
    addRect(curPage, t11Left, t11Bottom, t11TotalW, t11HeaderH + t11Rows * t11RowH, 0.5);
    // Horizontal dividers
    let ry = t11Top - t11HeaderH;
    addRect(curPage, t11Left, ry, t11TotalW, 0.01, 0.5);
    for (let r = 1; r < t11Rows; r++) {
      ry -= t11RowH;
      addRect(curPage, t11Left, ry, t11TotalW, 0.01, 0.5);
    }
    // Vertical dividers
    for (let c = 1; c < t11Cols.length; c++) {
      addRect(curPage, t11Cols[c].x, t11Bottom, 0.01, t11HeaderH + t11Rows * t11RowH, 0.5);
    }

    // Table 11 Headers
    const h1Y = t11Top - 10.80;
    const h2Y = h1Y - 13.80;
    const h3Y = h2Y - 13.80;
    addCenteredText(curPage, t11Cols[0].x + t11Cols[0].w / 2, h1Y, 'Quan hệ (3)', 'regular', 12);
    addCenteredText(curPage, t11Cols[0].x + t11Cols[0].w / 2, h2Y, 'Relationship', 'italic', 12);

    addCenteredText(curPage, t11Cols[1].x + t11Cols[1].w / 2, h1Y, 'Họ tên (chữ in hoa)', 'regular', 12);
    addCenteredText(curPage, t11Cols[1].x + t11Cols[1].w / 2, h2Y, 'Full name', 'italic', 12);
    addCenteredText(curPage, t11Cols[1].x + t11Cols[1].w / 2, h3Y, '(in Capital letters)', 'italic', 12);

    addCenteredText(curPage, t11Cols[2].x + t11Cols[2].w / 2, h1Y, 'Giới', 'regular', 12);
    addCenteredText(curPage, t11Cols[2].x + t11Cols[2].w / 2, h2Y, 'tính', 'regular', 12);
    addCenteredText(curPage, t11Cols[2].x + t11Cols[2].w / 2, h3Y, 'Sex', 'italic', 12);

    addCenteredText(curPage, t11Cols[3].x + t11Cols[3].w / 2, h1Y, 'Ngày tháng năm sinh', 'regular', 12);
    addCenteredText(curPage, t11Cols[3].x + t11Cols[3].w / 2, h2Y, 'Date of birth', 'italic', 12);
    addCenteredText(curPage, t11Cols[3].x + t11Cols[3].w / 2, h3Y, '(Day, Month, Year)', 'italic', 12);

    addCenteredText(curPage, t11Cols[4].x + t11Cols[4].w / 2, h1Y, 'Quốc tịch', 'regular', 12);
    addCenteredText(curPage, t11Cols[4].x + t11Cols[4].w / 2, h2Y, 'Nationality', 'italic', 12);

    addCenteredText(curPage, t11Cols[5].x + t11Cols[5].w / 2, h1Y, 'Địa chỉ thường trú', 'regular', 12);
    addCenteredText(curPage, t11Cols[5].x + t11Cols[5].w / 2, h2Y, 'Permanent', 'italic', 12);
    addCenteredText(curPage, t11Cols[5].x + t11Cols[5].w / 2, h3Y, 'residential address', 'italic', 12);

    // Table 11 Data Rows + Interactive Cell Hotspots (all rows clickable directly on form!)
    const t11FieldKeys = ['relationship', 'fullName', 'sex', 'dob', 'nationality', 'address'];
    const t11FieldLabels = ['Relationship', 'Full Name (CAPS)', 'Sex', 'DOB', 'Nationality', 'Address'];
    for (let r = 0; r < t11Rows; r++) {
      const row = fam[r] || {};
      const rowTopY = t11Top - t11HeaderH - r * t11RowH;
      const rowBaseY = rowTopY - 10.60;
      const cells = [
        String(row.relationship || '').trim(),
        String(row.fullName || '').toUpperCase().trim(),
        String(row.sex || '').trim(),
        String(row.dob || '').trim(),
        String(row.nationality || '').trim(),
        String(row.address || '').trim()
      ];
      t11Cols.forEach((col, cIdx) => {
        pages[curPage].hotspots.push({
          key: `family.${r}.${t11FieldKeys[cIdx]}`,
          label: `11. Row ${r + 1} ${t11FieldLabels[cIdx]}`,
          x: col.x + 0.5,
          y: rowTopY - t11RowH + 0.5,
          w: col.w - 1.0,
          h: t11RowH - 1.0,
          fontSize: 10.5,
          uppercase: cIdx === 1,
          multiline: false
        });
      });
      cells.forEach((val, cIdx) => {
        if (!val) return;
        const col = t11Cols[cIdx];
        const maxCellW = col.w - 6;
        let sz = 10.5;
        while (sz > 6.5 && measureWidth(val, 'bold', sz) > maxCellW) sz -= 0.5;
        if (cIdx === 2 || cIdx === 3) {
          addCenteredText(curPage, col.x + col.w / 2, rowBaseY, val, 'bold', sz);
        } else {
          addText(curPage, col.x + 3, rowBaseY, val, 'bold', sz);
        }
      });
    }

    // Position cursor below Table 11 (298.45 -> 287.65 = 10.80pt)
    curY = t11Bottom - 10.80;

    // ── ITEM 12: Passport details ──
    const passNo = String(d.passportNo || '').toUpperCase().trim();
    const passType = String(d.passportType || '').trim();
    const useSamplePos = d.passportPlacement === 'sample';

    const valOnSo = useSamplePos ? '' : passNo;
    const valOn4 = useSamplePos ? (passNo || passType) : passType;

    addText(curPage, LEFT_X, curY, '12- Hộ chiếu/giấy tờ có giá trị đi lại quốc tế số:', 'regular', 12);
    let xAfterSo = 312.40;
    addHotspot(curPage, useSamplePos ? 'passportNo_switchOfficial' : 'passportNo', '12. Passport Number (số:)', xAfterSo, curY, 100.0, 14.2, { uppercase: true });
    if (valOnSo) {
      addText(curPage, xAfterSo + 3, curY, valOnSo, 'bold', 12);
      const soW = Math.max(102.05, measureWidth(valOnSo, 'bold', 12) + 12);
      addText(curPage, xAfterSo + soW, curY, 'loại', 'regular', 12);
    } else {
      addText(curPage, xAfterSo, curY, '……………………..', 'regular', 12);
      addText(curPage, 414.45, curY, 'loại', 'regular', 12);
    }
    nextLine();

    addText(curPage, LEFT_X, curY, '(4):', 'regular', 12);
    addHotspot(curPage, useSamplePos ? 'passportNo' : 'passportType', useSamplePos ? '12. Passport Number ((4): Sample Pos)' : '12(4). Passport Type', 103.0, curY, 140.0, 14.2, { uppercase: useSamplePos });
    if (valOn4) {
      addText(curPage, 105.38, curY, valOn4, 'bold', 12);
    } else {
      addText(curPage, 102.42, curY, '……………………..', 'regular', 12);
    }
    nextLine();

    addText(curPage, LEFT_X, curY, 'Passport or International Travel Document number', 'italic', 12);
    addText(curPage, 400.10, curY, 'Type', 'italic', 12);
    nextLine();

    const issAuth = String(d.issuingAuthority || '').trim();
    addText(curPage, LEFT_X, curY, 'Cơ quan cấp:', 'regular', 12);
    addHotspot(curPage, 'issuingAuthority', '12. Issuing Authority', 151.70, curY, 145.0, 14.2);
    if (issAuth) {
      addText(curPage, 151.70, curY, issAuth, 'bold', 12);
      const xCoGia = 151.70 + measureWidth(issAuth, 'bold', 12) + 3.0;
      addText(curPage, xCoGia, curY, 'có giá trị đến', 'regular', 12);
    } else {
      addText(curPage, 151.73, curY, '………………………………..', 'regular', 12);
      addText(curPage, 301.85, curY, 'có giá trị đến', 'regular', 12);
    }
    nextLine();

    const expDate = String(d.expiryDate || '').trim();
    addHotspot(curPage, 'expiryDate', '12. Expiry Date (DD/MM/YYYY)', 112.0, curY, 158.0, 14.2);
    if (expDate) {
      addText(curPage, 88.10, curY, 'ngày:', 'regular', 12);
      addText(curPage, 114.62, curY, expDate, 'bold', 12);
    } else {
      addText(curPage, LEFT_X, curY, 'ngày:……./………./………………….', 'regular', 12);
    }
    nextLine();

    addText(curPage, LEFT_X, curY, 'Issuing authority', 'italic', 12);
    addText(curPage, 166.75, curY, ':', 'regular', 12);
    addText(curPage, 245.10, curY, 'Expiry date (Day, Month, Year)', 'italic', 12);
    nextLine();

    // ── ITEM 13: Previous entry into Viet Nam ──
    addText(curPage, LEFT_X, curY, '13- Ngày nhập cảnh Việt Nam gần nhất (nếu', 'regular', 12);
    nextLine();
    const prevEnt = String(d.previousEntry || '').trim();
    addHotspot(curPage, 'previousEntry', '13. Previous Entry into Viet Nam', 105.0, curY, 240.0, 14.2);
    if (prevEnt) {
      addText(curPage, LEFT_X, curY, 'có):', 'regular', 12);
      addText(curPage, 107.00, curY, prevEnt, 'bold', 12);
    } else {
      addText(curPage, LEFT_X, curY, 'có):……………………………………………….', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Date of the previous entry into Viet Nam (if any)', 'italic', 12);
    nextLine();

    // ── ITEM 14: Intended date of entry & length of stay ──
    const entDate = String(d.intendedEntryDate || '').trim();
    const stayDays = String(d.intendedStayDays || '').trim();
    if (entDate || stayDays) {
      let cx = LEFT_X;
      const s1 = '14- Dự kiến nhập cảnh Việt Nam ngày: ';
      addText(curPage, cx, curY, s1, 'regular', 12);
      cx += measureWidth(s1, 'regular', 12);

      const entVal = entDate || '…../.…../……….';
      const entStyle = entDate ? 'bold' : 'regular';
      const entW = measureWidth(entVal, entStyle, 12);
      addText(curPage, cx, curY, entVal, entStyle, 12);
      addHotspot(curPage, 'intendedEntryDate', '14. Intended Entry Date (DD/MM/YYYY)', cx - 2, curY, Math.max(68, entW + 4), 14.2);
      cx += entW;

      const s2 = ';  tạm trú ở Việt Nam ';
      addText(curPage, cx, curY, s2, 'regular', 12);
      cx += measureWidth(s2, 'regular', 12);

      const daysVal = stayDays || '………';
      const daysStyle = stayDays ? 'bold' : 'regular';
      const daysW = measureWidth(daysVal, daysStyle, 12);
      addText(curPage, cx, curY, daysVal, daysStyle, 12);
      addHotspot(curPage, 'intendedStayDays', '14. Length of Stay (Days)', cx - 2, curY, Math.max(30, daysW + 6), 14.2);
      cx += daysW;

      addText(curPage, cx + 3.0, curY, 'ngày', 'regular', 12);
    } else {
      addText(curPage, LEFT_X, curY, '14- Dự kiến nhập cảnh Việt Nam ngày:…../.…../……….; tạm trú ở Việt Nam………ngày', 'regular', 12);
      addHotspot(curPage, 'intendedEntryDate', '14. Intended Entry Date (DD/MM/YYYY)', 276.0, curY, 82.0, 14.2);
      addHotspot(curPage, 'intendedStayDays', '14. Length of Stay (Days)', 454.0, curY, 40.0, 14.2);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Intended date of entry (Day, Month, Year)', 'italic', 12);
    const xLenSub = (entDate || stayDays) ? 329.83 : 311.75;
    const xDaysSub = (entDate || stayDays) ? 514.90 : 496.78;
    addText(curPage, xLenSub, curY, 'Intended length of stay in Viet Nam', 'italic', 12);
    addText(curPage, xDaysSub, curY, 'days', 'italic', 12);
    nextLine();

    // ── ITEM 15: Purpose of entry ──
    addText(curPage, LEFT_X, curY, '15- Mục đích nhập cảnh:', 'regular', 12);
    const purp = String(d.purposeOfEntry || '').trim();
    addHotspot(curPage, 'purposeOfEntry', '15. Purpose of Entry', 210.0, curY, RIGHT_X - 210.0, 14.2);
    if (purp) {
      addText(curPage, 211.13, curY, purp, 'bold', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Purpose of entry', 'italic', 12);
    nextLine();

    // ── ITEM 16: Intended temporary residential address in Viet Nam ──
    addText(curPage, LEFT_X, curY, '16- Dự kiến địa chỉ tạm trú ở Việt Nam:', 'regular', 12);
    nextLine();
    const vnAddr = String(d.vnTempAddress || '').trim();
    addHotspot(curPage, 'vnTempAddress', '16. Hotel / Temporary Address in Viet Nam', LEFT_X, curY, RIGHT_X - LEFT_X, 14.2);
    if (vnAddr) {
      const vnLines = wrapTextToLines(vnAddr, 'bold', 12, RIGHT_X - LEFT_X, RIGHT_X - LEFT_X, measureWidth);
      for (let i = 0; i < vnLines.length; i++) {
        if (i > 0) nextLine();
        addText(curPage, LEFT_X, curY, vnLines[i], 'bold', 12);
      }
    } else {
      addText(curPage, LEFT_X, curY, '…………………………………………………………...', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Intended temporary residential address in Viet Nam', 'italic', 12);
    nextLine();

    // ── ITEM 17: Hosting organisation / Individual in Viet Nam ──
    addText(curPage, LEFT_X, curY, '17- Cơ quan, tổ chức hoặc cá nhân tại Việt Nam mời, bảo lãnh', 'regular', 12);
    nextLine();
    addText(curPage, LEFT_X, curY, 'Hosting organisation/Individual in Vìet Nam', 'italic', 12);

    // Ensure Hosting Org details always appear on Page 2 (just like NA1.pdf & NA1-Sample.pdf)
    if (curPage === 0) {
      curPage = 1;
      curY = 765.40;
    } else {
      nextLine();
    }

    const hostOrg = String(d.hostingOrgName || '').trim();
    if (hostOrg) {
      addText(curPage, LEFT_X, curY, 'Cơ quan, tổ chức:', 'regular', 12);
      addHotspot(curPage, 'hostingOrgName', '17. Name of Hosting Organisation', 173.50, curY, RIGHT_X - 173.50, 14.2);
      const hoLines = wrapTextToLines(hostOrg, 'bold', 12, RIGHT_X - 173.54, RIGHT_X - LEFT_X, measureWidth);
      if (hoLines[0]) addText(curPage, 173.54, curY, hoLines[0], 'bold', 12);
      for (let i = 1; i < hoLines.length; i++) {
        nextLine();
        addText(curPage, LEFT_X, curY, hoLines[i], 'bold', 12);
      }
    } else {
      addText(curPage, LEFT_X, curY, 'Cơ quan, tổ chức:', 'regular', 12);
      nextLine();
      addText(curPage, LEFT_X, curY, '…………………………………………………………………………………...', 'regular', 12);
      addHotspot(curPage, 'hostingOrgName', '17. Name of Hosting Organisation', LEFT_X, curY, RIGHT_X - LEFT_X, 14.2);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Name of hosting organisation', 'italic', 12);
    nextLine();

    const hostOrgAddr = String(d.hostingOrgAddress || '').trim();
    addText(curPage, LEFT_X, curY, 'Địa chỉ:', 'regular', 12);
    addHotspot(curPage, 'hostingOrgAddress', '17. Hosting Organisation Address', 126.32, curY, RIGHT_X - 126.32, 14.2);
    if (hostOrgAddr) {
      const haLines = wrapTextToLines(hostOrgAddr, 'bold', 12, RIGHT_X - 126.32, RIGHT_X - LEFT_X, measureWidth);
      if (haLines[0]) addText(curPage, 126.32, curY, haLines[0], 'bold', 12);
      for (let i = 1; i < haLines.length; i++) {
        nextLine();
        addText(curPage, LEFT_X, curY, haLines[i], 'bold', 12);
      }
    } else {
      addText(curPage, 126.32, curY, '…………………………………………………………………………………………', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Address', 'italic', 12);
    nextLine();

    const hostInd = String(d.hostingIndName || '').trim();
    addText(curPage, LEFT_X, curY, 'Cá nhân (họ tên)', 'regular', 12);
    addHotspot(curPage, 'hostingIndName', '17. Hosting Individual (Full Name)', 168.33, curY, RIGHT_X - 168.33, 14.2);
    if (hostInd) {
      addText(curPage, 168.33, curY, hostInd, 'bold', 12);
    } else {
      addText(curPage, 168.33, curY, '………………………………………………………………………………..', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Hosting individual (full name)', 'italic', 12);
    nextLine();

    const hostIndAddr = String(d.hostingIndAddress || '').trim();
    addText(curPage, LEFT_X, curY, 'Địa chỉ', 'regular', 12);
    addHotspot(curPage, 'hostingIndAddress', '17. Hosting Individual Address', 123.02, curY, RIGHT_X - 123.02, 14.2);
    if (hostIndAddr) {
      const hiaLines = wrapTextToLines(hostIndAddr, 'bold', 12, RIGHT_X - 123.02, RIGHT_X - LEFT_X, measureWidth);
      if (hiaLines[0]) addText(curPage, 123.02, curY, hiaLines[0], 'bold', 12);
      for (let i = 1; i < hiaLines.length; i++) {
        nextLine();
        addText(curPage, LEFT_X, curY, hiaLines[i], 'bold', 12);
      }
    } else {
      addText(curPage, 123.02, curY, '………………………………………………………………………………………….', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Address', 'italic', 12);
    nextLine();

    const hostRel = String(d.hostingIndRelation || '').trim();
    addText(curPage, LEFT_X, curY, 'Quan hệ với bản thân', 'regular', 12);
    addHotspot(curPage, 'hostingIndRelation', '17. Relationship to Applicant', 191.13, curY, RIGHT_X - 191.13, 14.2);
    if (hostRel) {
      addText(curPage, 191.13, curY, hostRel, 'bold', 12);
    } else {
      addText(curPage, 191.13, curY, '…………………………………………………………………………', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Relationship to the applicant', 'italic', 12);

    // ── ITEM 18: Accompanying children under 14 + Two 4x6cm photo boxes ──
    curY -= 14.30; // Exact spacing to Item 18 top row
    const item18TextY = curY;
    addText(curPage, LEFT_X, item18TextY, '18- Trẻ em dưới 14 tuổi đi cùng hộ chiếu (nếu có):', 'regular', 12);
    addText(curPage, LEFT_X, item18TextY - LINE_H, 'Accompanying child(ren) under 14 years old included in your', 'italic', 12);
    addText(curPage, LEFT_X, item18TextY - 2 * LINE_H, 'passport (if any)', 'italic', 12);

    // Two child photo boxes: top = item18TextY + 10.80, height = 83.30
    const cBoxTop = item18TextY + 10.80;
    const cBoxH = 83.30;
    const cBoxBottom = cBoxTop - cBoxH;
    const cBoxes = [
      { x: 382.83, w: 77.95 },
      { x: 475.02, w: 77.93 }
    ];
    cBoxes.forEach((b) => {
      addRect(curPage, b.x, cBoxBottom, b.w, cBoxH, 0.5);
      const cx = b.x + b.w / 2;
      addCenteredText(curPage, cx, item18TextY, 'Ảnh - photo', 'regular', 12);
      addCenteredText(curPage, cx, item18TextY - LINE_H, '4x6 cm', 'regular', 12);
      addCenteredText(curPage, cx, item18TextY - 2 * LINE_H, '(under 14 years', 'regular', 12);
      addCenteredText(curPage, cx, item18TextY - 3 * LINE_H, 'old)', 'regular', 12);
      addCenteredText(curPage, cx, item18TextY - 4 * LINE_H, 'See notes', 'regular', 12);
      addCenteredText(curPage, cx, item18TextY - 5 * LINE_H, '(2)', 'regular', 12);
    });

    // Item 18 4-column table (14.30pt gap below photo boxes)
    const t18Top = cBoxBottom - 14.30;
    const t18HeaderH = 28.10;
    const t18RowH = 14.30;
    const kids = Array.isArray(d.childrenUnder14) ? d.childrenUnder14 : [];
    const t18Rows = Math.max(2, kids.length);
    const t18Cols = [
      { x: 84.78,  w: 63.10 },
      { x: 147.88, w: 162.12 },
      { x: 310.00, w: 96.13 },
      { x: 406.13, w: 146.82 }
    ];
    const t18Left = 84.78;
    const t18TotalW = 468.17;
    const t18Bottom = t18Top - t18HeaderH - t18Rows * t18RowH;

    addRect(curPage, t18Left, t18Bottom, t18TotalW, t18HeaderH + t18Rows * t18RowH, 0.5);
    addRect(curPage, t18Left, t18Top - t18HeaderH, t18TotalW, 0.01, 0.5);
    for (let r = 1; r < t18Rows; r++) {
      addRect(curPage, t18Left, t18Top - t18HeaderH - r * t18RowH, t18TotalW, 0.01, 0.5);
    }
    for (let c = 1; c < t18Cols.length; c++) {
      addRect(curPage, t18Cols[c].x, t18Bottom, 0.01, t18HeaderH + t18Rows * t18RowH, 0.5);
    }

    const c18H1 = t18Top - 10.80;
    const c18H2 = c18H1 - 13.80;
    addCenteredText(curPage, t18Cols[0].x + t18Cols[0].w / 2, c18H1, 'Số TT', 'regular', 12);
    addCenteredText(curPage, t18Cols[0].x + t18Cols[0].w / 2, c18H2, 'No', 'italic', 12);

    addCenteredText(curPage, t18Cols[1].x + t18Cols[1].w / 2, c18H1, 'Họ tên (chữ in hoa)', 'regular', 12);
    addCenteredText(curPage, t18Cols[1].x + t18Cols[1].w / 2, c18H2, 'Full name (in Capital letters)', 'italic', 12);

    addCenteredText(curPage, t18Cols[2].x + t18Cols[2].w / 2, c18H1, 'Giới tính', 'regular', 12);
    addCenteredText(curPage, t18Cols[2].x + t18Cols[2].w / 2, c18H2, '(Sex)', 'italic', 12);

    addCenteredText(curPage, t18Cols[3].x + t18Cols[3].w / 2, c18H1, 'Ngày tháng năm sinh', 'regular', 12);
    addCenteredText(curPage, t18Cols[3].x + t18Cols[3].w / 2, c18H2, 'Date of birth', 'italic', 12);

    const t18Keys = ['no', 'fullName', 'sex', 'dob'];
    const t18Labels = ['No', 'Child Full Name (CAPS)', 'Sex', 'Date of Birth'];
    for (let r = 0; r < t18Rows; r++) {
      const k = kids[r] || {};
      const rowTopY = t18Top - t18HeaderH - r * t18RowH;
      const rowY = rowTopY - 10.60;
      t18Cols.forEach((col, cIdx) => {
        pages[curPage].hotspots.push({
          key: `child.${r}.${t18Keys[cIdx]}`,
          label: `18. Child ${r + 1} ${t18Labels[cIdx]}`,
          x: col.x + 0.5,
          y: rowTopY - t18RowH + 0.5,
          w: col.w - 1.0,
          h: t18RowH - 1.0,
          fontSize: 11,
          uppercase: cIdx === 1,
          multiline: false
        });
      });
      const vals = [
        String(k.no || (k.fullName ? r + 1 : '')).trim(),
        String(k.fullName || '').toUpperCase().trim(),
        String(k.sex || '').trim(),
        String(k.dob || '').trim()
      ];
      vals.forEach((val, cIdx) => {
        if (!val) return;
        const col = t18Cols[cIdx];
        let sz = 11;
        while (sz > 7 && measureWidth(val, 'bold', sz) > col.w - 6) sz -= 0.5;
        if (cIdx === 1) {
          addText(curPage, col.x + 4, rowY, val, 'bold', sz);
        } else {
          addCenteredText(curPage, col.x + col.w / 2, rowY, val, 'bold', sz);
        }
      });
    }

    // ── ITEM 19: Applying for a Visa ──
    curY = t18Bottom - 10.80;
    addText(curPage, LEFT_X, curY, '19- Đề nghị cấp thị thực:', 'regular', 12);
    addText(curPage, 226.30, curY, 'một lần', 'regular', 12);
    addCheckbox(curPage, 'visa_single', 265.60, curY, d.visaEntries === 'single');
    addText(curPage, 295.65, curY, 'nhiều lần', 'regular', 12);
    addCheckbox(curPage, 'visa_multiple', 343.50, curY, d.visaEntries === 'multiple');

    nextLine();
    addText(curPage, LEFT_X, curY, 'Applying for a Visa', 'italic', 12);
    addText(curPage, 229.85, curY, 'Single', 'italic', 12);
    addText(curPage, 295.85, curY, 'Multiple', 'italic', 12);
    nextLine();

    const vFrom = String(d.visaValidFrom || '').trim();
    const vTo = String(d.visaValidTo || '').trim();
    if (vFrom || vTo) {
      let cx = LEFT_X;
      const t1 = 'từ ngày ';
      addText(curPage, cx, curY, t1, 'regular', 12);
      cx += measureWidth(t1, 'regular', 12);

      const fStr = vFrom || '……/…../……..';
      const fStyle = vFrom ? 'bold' : 'regular';
      const fW = measureWidth(fStr, fStyle, 12);
      addText(curPage, cx, curY, fStr, fStyle, 12);
      addHotspot(curPage, 'visaValidFrom', '19. Valid From (DD/MM/YYYY)', cx - 2, curY, Math.max(72, fW + 4), 14.2);
      cx += fW;

      const t2 = ' đến ngày ';
      addText(curPage, cx, curY, t2, 'regular', 12);
      cx += measureWidth(t2, 'regular', 12);

      const toStr = vTo || '……./……/………';
      const toStyle = vTo ? 'bold' : 'regular';
      const toW = measureWidth(toStr, toStyle, 12);
      addText(curPage, cx, curY, toStr, toStyle, 12);
      addHotspot(curPage, 'visaValidTo', '19. Valid To (DD/MM/YYYY)', cx - 2, curY, Math.max(76, toW + 4), 14.2);
    } else {
      addText(curPage, LEFT_X, curY, 'từ ngày: ……/…../……..đến ngày……./……/………', 'regular', 12);
      addHotspot(curPage, 'visaValidFrom', '19. Valid From (DD/MM/YYYY)', 126.0, curY, 78.0, 14.2);
      addHotspot(curPage, 'visaValidTo', '19. Valid To (DD/MM/YYYY)', 249.0, curY, 95.0, 14.2);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'valid from (Day, Month, Year) to (Day, Month, Year)', 'italic', 12);
    nextLine();

    // ── ITEM 20: Other requests (if any) ──
    addText(curPage, LEFT_X, curY, '20- Đề nghị khác liên quan việc cấp thị thực (nếu có):', 'regular', 12);
    const otherReq = String(d.otherRequests || '').trim();
    addHotspot(curPage, 'otherRequests', '20. Other Requests (if any)', 348.05, curY, RIGHT_X - 348.05, 14.2);
    let otherLine2 = '';
    if (otherReq) {
      const oLines = wrapTextToLines(otherReq, 'bold', 12, RIGHT_X - 348.05, RIGHT_X - LEFT_X, measureWidth);
      if (oLines[0]) addText(curPage, 348.05, curY, oLines[0], 'bold', 12);
      if (oLines.length > 1) otherLine2 = oLines.slice(1).join(' ');
    } else {
      addText(curPage, 348.05, curY, '................................................', 'regular', 12);
    }
    nextLine();
    addText(curPage, LEFT_X, curY, 'Other requests (if any)', 'italic', 12);
    nextLine();
    addHotspot(curPage, 'otherRequests', '20. Other Requests (if any)', 87.03, curY, 410.0, 14.2);
    if (otherLine2) {
      addText(curPage, LEFT_X, curY, otherLine2, 'bold', 12);
    } else {
      addText(curPage, 87.03, curY, '.......................................................................................................................................', 'regular', 12);
    }
    nextLine();

    // ── DECLARATION & APPLICANT SIGNATURE BLOCK ──
    addText(curPage, LEFT_X, curY, 'Tôi xin cam đoan những nội dung trên là đúng sự thật.', 'regular', 12);
    nextLine();
    addText(curPage, LEFT_X, curY, 'I declare to the best of my knowledge that all the above particulars are correct', 'italic', 12);
    nextLine();

    const donePlace = String(d.doneAtPlace || '').trim();
    const doneD = String(d.doneDateDay || '').trim();
    const doneM = String(d.doneDateMonth || '').trim();
    const doneY = String(d.doneDateYear || '').trim();
    if (donePlace || doneD || doneM || doneY) {
      let cx = 250.00;
      const l1 = 'Làm tại: ';
      addText(curPage, cx, curY, l1, 'regular', 12);
      cx += measureWidth(l1, 'regular', 12);

      const plStr = donePlace || '…………';
      const plSt = donePlace ? 'bold' : 'regular';
      const plW = measureWidth(plStr, plSt, 12);
      addText(curPage, cx, curY, plStr, plSt, 12);
      addHotspot(curPage, 'doneAtPlace', 'Done at (Place)', cx - 2, curY, Math.max(46, plW + 4), 14.2);
      cx += plW;

      const l2 = ' ngày ';
      addText(curPage, cx, curY, l2, 'regular', 12);
      cx += measureWidth(l2, 'regular', 12);

      const dStr = doneD || '…..';
      const dSt = doneD ? 'bold' : 'regular';
      const dW = measureWidth(dStr, dSt, 12);
      addText(curPage, cx, curY, dStr, dSt, 12);
      addHotspot(curPage, 'doneDateDay', 'Done Day (DD)', cx - 2, curY, Math.max(20, dW + 4), 14.2);
      cx += dW;

      const l3 = ' tháng ';
      addText(curPage, cx, curY, l3, 'regular', 12);
      cx += measureWidth(l3, 'regular', 12);

      const mStr = doneM || '….';
      const mSt = doneM ? 'bold' : 'regular';
      const mW = measureWidth(mStr, mSt, 12);
      addText(curPage, cx, curY, mStr, mSt, 12);
      addHotspot(curPage, 'doneDateMonth', 'Done Month (MM)', cx - 2, curY, Math.max(20, mW + 4), 14.2);
      cx += mW;

      const l4 = ' năm ';
      addText(curPage, cx, curY, l4, 'regular', 12);
      cx += measureWidth(l4, 'regular', 12);

      const yStr = doneY || '….';
      const ySt = doneY ? 'bold' : 'regular';
      const yW = measureWidth(yStr, ySt, 12);
      addText(curPage, cx, curY, yStr, ySt, 12);
      addHotspot(curPage, 'doneDateYear', 'Done Year (YYYY)', cx - 2, curY, Math.max(32, yW + 6), 14.2);
    } else {
      addText(curPage, 260.65, curY, 'Làm tại:…………ngày…..tháng….năm ….', 'regular', 12);
      addHotspot(curPage, 'doneAtPlace', 'Done at (Place)', 300.0, curY, 48.0, 14.2);
      addHotspot(curPage, 'doneDateDay', 'Done Day (DD)', 374.0, curY, 22.0, 14.2);
      addHotspot(curPage, 'doneDateMonth', 'Done Month (MM)', 423.0, curY, 20.0, 14.2);
      addHotspot(curPage, 'doneDateYear', 'Done Year (YYYY)', 463.0, curY, 34.0, 14.2);
    }
    nextLine();

    addText(curPage, 262.15, curY, 'Done at', 'italic', 12);
    addText(curPage, 351.45, curY, 'date (Day, Month, Year)', 'italic', 12);
    nextLine();

    // "Người đề nghị (" is Bold, "ký, ghi rõ họ tên)" is Regular
    const sigBold = 'Người đề nghị (';
    const sigReg = 'ký, ghi rõ họ tên)';
    addText(curPage, 284.45, curY, sigBold, 'bold', 12);
    addText(curPage, 284.45 + measureWidth(sigBold, 'bold', 12), curY, sigReg, 'regular', 12);
    nextLine();

    addText(curPage, 267.95, curY, 'The applicant ’s signature and full name', 'italic', 12);

    if (d.printApplicantNameBelowSig && fullNameUpper) {
      const sigNameY = Math.max(212.0, curY - 48.0);
      let sz = 10.5;
      while (sz > 7.5 && measureWidth(fullNameUpper, 'bold', sz) > 290) sz -= 0.5;
      addCenteredText(1, 365.50, sigNameY, fullNameUpper, 'bold', sz);
    }

    // ══════════════════════════════════════════════════════════════════
    // PAGE 2 BOTTOM NOTES (Ghi chú/Notes 1–4, 9pt, auto-shifts or overflows to Page 3 if many rows)
    // ══════════════════════════════════════════════════════════════════
    const nStep = 10.35;
    const notesBlockHeight = 12 * nStep;
    let notesPage = 1;
    let notesStart = 193.33;
    const minSpaceBelowSig = 38.0;
    if (curY - minSpaceBelowSig < notesStart) {
      notesStart = curY - minSpaceBelowSig;
    }
    if (notesStart - notesBlockHeight < 42.0) {
      // Not enough room on Page 2 — cleanly overflow Notes onto Page 3
      pages.push({ width: PAGE_W, height: PAGE_H, texts: [], rects: [], checkboxes: [], hotspots: [], customTicks: [], customTexts: [] });
      notesPage = 2;
      notesStart = 765.40;
    }
    let ny = notesStart;
    const g1 = 'Ghi chú';
    addText(notesPage, LEFT_X, ny, g1, 'bold', 9);
    const g1W = measureWidth(g1, 'bold', 9);
    addText(notesPage, LEFT_X + g1W, ny, '/', 'regular', 9);
    addText(notesPage, LEFT_X + g1W + measureWidth('/', 'regular', 9), ny, 'Notes:', 'italic', 9);

    const noteLines = [
      { t: '(1) Mỗi người khai 01 bản kèm hộ chiếu hoặc giấy tờ có giá trị đi lại quốc tế, nộp trực tiếp tại cơ quan đại diện Việt Nam ở', s: 'regular' },
      { t: 'nước ngoài hoặc đơn vị kiểm soát xuất nhập cảnh tại cửa khẩu quốc tế nơi nhận thị thực.', s: 'regular' },
      { t: 'Submit person one completed application form enclosed with passport or International Travel Document at the Vietnamese', s: 'italic' },
      { t: 'Diplomatic Mission abroad or at the international border checkpoint immigration office where the Visa is issued.', s: 'italic' },
      { t: '(2) Kèm 02 ảnh mới chụp, cỡ 4x6cm, phông nền trắng, mặt nhìn thẳng, đầu để trần, không đeo kính mầu (01 ảnh dán vào tờ', s: 'regular' },
      { t: 'khai, 01 ảnh để rời).', s: 'regular' },
      { t: 'Enclose 2 recently taken photos in 4x6 cm size, with white background, front view, bare head, without sunglasses (one on the', s: 'italic' },
      { t: 'form and the other separate).', s: 'italic' },
      { t: '(3) Ghi rõ bố, mẹ, vợ, chồng, con, anh, chị, em ruột (nếu có).', s: 'regular' },
      { t: 'State clearly the information about parents, spouse, children and siblings (if any).', s: 'italic' },
      { t: '(4) Ghi rõ loại hộ chiếu phổ thông công vụ, ngoại giao hoặc giấy tờ có giá trị đi lại quốc tế.', s: 'regular' },
      { t: 'Specify type of passport whether it is Ordinary, Official or Diplomatic or specify name of the International Travel Document.', s: 'italic' }
    ];

    for (const nl of noteLines) {
      ny -= nStep;
      addText(notesPage, LEFT_X, ny, nl.t, nl.s, 9);
    }

    // ── Custom Manual Free-Placed Bold Texts & Ticks (Page 1 & Page 2) ──
    if (Array.isArray(d.customTexts)) {
      for (const ct of d.customTexts) {
        const p = ct && (ct.page === 1 ? 1 : 0);
        const txt = String((ct && ct.text) || '').trim();
        if (!txt) continue;
        const sz = Number(ct.size) || 12;
        pages[p].customTexts.push({ id: ct.id, x: Number(ct.x) || 85, y: Number(ct.y) || 700, text: txt, size: sz });
      }
    }
    if (Array.isArray(d.customTicks)) {
      for (const ck of d.customTicks) {
        if (!ck) continue;
        const p = ck.page === 1 ? 1 : 0;
        const sz = Number(ck.size) || 9.5;
        pages[p].customTicks.push({ id: ck.id, x: Number(ck.x) || 100, y: Number(ck.y) || 700, size: sz });
      }
    }

    return pages;
  }

  /**
   * Renders one or more passenger formData records into a single pure-vector PDF (Uint8Array)
   * using pdf-lib + fontkit + embedded Tinos TTF bytes.
   */
  async function generateVectorPDFBytes(PDFLib, fontkit, fontBuffers, passengersList) {
    const { PDFDocument, rgb, LineCapStyle } = PDFLib;
    const pdfDoc = await PDFDocument.create();
    pdfDoc.registerFontkit(fontkit);
    pdfDoc.setTitle('Vietnamese Visa Application Form (Form NA1)');
    pdfDoc.setCreator('BP Travel Tools — Vietnam VISA Form Studio');
    pdfDoc.setProducer('BP Travel Tools Vector Engine');

    const fonts = {
      regular: await pdfDoc.embedFont(fontBuffers.regular),
      bold: await pdfDoc.embedFont(fontBuffers.bold),
      italic: await pdfDoc.embedFont(fontBuffers.italic)
    };
    fonts.boldItalic = fontBuffers.boldItalic
      ? await pdfDoc.embedFont(fontBuffers.boldItalic)
      : fonts.bold;

    const black = rgb(0, 0, 0);
    const white = rgb(1, 1, 1);

    function measureWidth(text, style, size) {
      const f = fonts[style] || fonts.regular;
      return f.widthOfTextAtSize(String(text || ''), size);
    }

    const records = Array.isArray(passengersList) ? passengersList : [passengersList];
    for (const rec of records) {
      const layoutPages = computeNA1Layout(rec, measureWidth);
      for (const lp of layoutPages) {
        const page = pdfDoc.addPage([lp.width, lp.height]);

        // Draw borders & table grids (pure black 0.5pt)
        for (const r of lp.rects) {
          if (r.h <= 0.05) {
            page.drawLine({
              start: { x: r.x, y: r.y },
              end: { x: r.x + r.w, y: r.y },
              thickness: r.lineWidth,
              color: black
            });
          } else if (r.w <= 0.05) {
            page.drawLine({
              start: { x: r.x, y: r.y },
              end: { x: r.x, y: r.y + r.h },
              thickness: r.lineWidth,
              color: black
            });
          } else {
            page.drawRectangle({
              x: r.x,
              y: r.y,
              width: r.w,
              height: r.h,
              borderColor: black,
              borderWidth: r.lineWidth
            });
          }
        }

        // Draw checkboxes & crisp black vector checkmark (✓)
        for (const cb of lp.checkboxes) {
          page.drawRectangle({
            x: cb.x,
            y: cb.y,
            width: cb.size,
            height: cb.size,
            color: white,
            borderColor: black,
            borderWidth: 0.75
          });
          if (cb.checked) {
            if (cb.tickStyle === 'solid') {
              page.drawRectangle({
                x: cb.x + 1.4,
                y: cb.y + 1.4,
                width: cb.size - 2.8,
                height: cb.size - 2.8,
                color: black
              });
            } else {
              // Crisp bold black vector tick mark (✓) inside the box
              const x1 = cb.x + cb.size * 0.17;
              const y1 = cb.y + cb.size * 0.48;
              const x2 = cb.x + cb.size * 0.41;
              const y2 = cb.y + cb.size * 0.20;
              const x3 = cb.x + cb.size * 0.86;
              const y3 = cb.y + cb.size * 0.84;
              page.drawLine({
                start: { x: x1, y: y1 },
                end: { x: x2, y: y2 },
                thickness: 1.45,
                color: black,
                lineCap: LineCapStyle ? LineCapStyle.Round : undefined
              });
              page.drawLine({
                start: { x: x2, y: y2 },
                end: { x: x3, y: y3 },
                thickness: 1.45,
                color: black,
                lineCap: LineCapStyle ? LineCapStyle.Round : undefined
              });
            }
          }
        }

        // Draw all vector text (100% pure black)
        for (const t of lp.texts) {
          const f = fonts[t.style] || fonts.regular;
          page.drawText(t.text, {
            x: t.x,
            y: t.y,
            size: t.size,
            font: f,
            color: black
          });
        }

        // Draw any manual free-placed bold texts (100% pure black bold)
        for (const ct of (lp.customTexts || [])) {
          page.drawText(ct.text, {
            x: ct.x,
            y: ct.y,
            size: ct.size || 12,
            font: fonts.bold,
            color: black
          });
        }

        // Draw any manual free-placed ticks (✓)
        for (const ck of (lp.customTicks || [])) {
          const s = ck.size || 9.5;
          const x1 = ck.x + s * 0.12;
          const y1 = ck.y + s * 0.48;
          const x2 = ck.x + s * 0.40;
          const y2 = ck.y + s * 0.16;
          const x3 = ck.x + s * 0.90;
          const y3 = ck.y + s * 0.88;
          page.drawLine({
            start: { x: x1, y: y1 },
            end: { x: x2, y: y2 },
            thickness: 1.55,
            color: black,
            lineCap: LineCapStyle ? LineCapStyle.Round : undefined
          });
          page.drawLine({
            start: { x: x2, y: y2 },
            end: { x: x3, y: y3 },
            thickness: 1.55,
            color: black,
            lineCap: LineCapStyle ? LineCapStyle.Round : undefined
          });
        }
      }
    }

    return await pdfDoc.save();
  }

  return {
    PAGE_W,
    PAGE_H,
    createEmptyFormData,
    createSampleFormData,
    computeNA1Layout,
    generateVectorPDFBytes
  };
});
