    // ══════════════════════════════════════════════════════════════
    // 2-WAY GOOGLE SHEET -> TOUR COSTING SYNC & SELF-LEARNING ENGINE
    // Reads manual edits (Prices, Margins, ROE, Day Order, Text/Spelling)
    // from Google Sheets back into INQ Hub, Tour Costing & Learning Hub.
    // ══════════════════════════════════════════════════════════════

    function _pullEscHtml(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function _pullNormText(txt) {
        return String(txt || '')
            .replace(/<[^>]*>/g, ' ')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function _pullStripModeTag(txt) {
        return String(txt || '')
            .replace(/\s*\((private|join|shared|sic|ticket\s*only)[^)]*\)\s*$/i, '')
            .trim();
    }

    function _pullExtractModeTag(txt) {
        const m = String(txt || '').trim().match(/\((private|join|shared|sic|ticket\s*only)[^)]*\)\s*$/i);
        return m ? m[0].trim() : '';
    }

    function _pullWordSimilarity(a, b) {
        const wa = _pullNormText(_pullStripModeTag(a)).split(' ').filter(w => w.length >= 2);
        const wb = _pullNormText(_pullStripModeTag(b)).split(' ').filter(w => w.length >= 2);
        if (wa.length === 0 || wb.length === 0) return 0;
        const setA = new Set(wa);
        const setB = new Set(wb);
        let inter = 0;
        setA.forEach(w => {
            if (setB.has(w)) {
                inter++;
            } else {
                // Prefix match for typo fixes (e.g. "emarald" vs "emerald", "floting" vs "floating")
                for (const bw of setB) {
                    if (w.length >= 4 && bw.length >= 4 && (w.slice(0, 3) === bw.slice(0, 3)) && Math.abs(w.length - bw.length) <= 2) {
                        inter += 0.75;
                        break;
                    }
                }
            }
        });
        const union = setA.size + setB.size - Math.min(setA.size, Math.floor(inter));
        return union > 0 ? (inter / union) : 0;
    }

    function _pullParseNum(rawVal, dispVal) {
        if (typeof rawVal === 'number' && Number.isFinite(rawVal)) return rawVal;
        const src = (dispVal !== undefined && dispVal !== null && dispVal !== '') ? String(dispVal) : String(rawVal ?? '');
        const cleaned = src.replace(/,/g, '').replace(/[^0-9.\-]/g, '');
        if (!cleaned) return null;
        const n = parseFloat(cleaned);
        return Number.isFinite(n) ? n : null;
    }

    function _pullFormatLkrNum(num) {
        const rounded = Math.round(Number(num) || 0);
        return rounded > 0 ? rounded.toLocaleString('en-US') : '';
    }

    function _pullIsBoilerplateActivity(text) {
        const low = String(text || '').trim().toLowerCase();
        if (!low) return true;
        return /^breakfast\s+at\s+hotel/i.test(low) ||
            /^overnight\s+at\s+hotel/i.test(low) ||
            /^free\s+for\s+leisure/i.test(low) ||
            /^\d{1,2}[:.]\d{2}\s*(am|pm)?\s*check\s*(in|out)/i.test(low) ||
            /^check\s*(in|out)\b/i.test(low) ||
            /^tour\s+end/i.test(low);
    }

    function _pullExpectedTourSheetLabel(tour) {
        let name = String(tour?.name || '').trim();
        if (typeof cleanTourNameTags === 'function') name = cleanTourNameTags(name);
        const hasTag = typeof hasExistingTourTag === 'function'
            ? hasExistingTourTag(name)
            : /\((private|join|ticket)/i.test(name);
        if (!hasTag) {
            name += (Number(tour?.transferPrice) > 0) ? ' (Private Transfer)' : ' (Join Transfer)';
        }
        return typeof cleanTourNameTags === 'function' ? cleanTourNameTags(name) : name;
    }

    function _pullMatchTabForOption(tabs, pkg, slotIdx, totalPkgs, syncState) {
        if (!Array.isArray(tabs) || tabs.length === 0) return null;
        const syncOpts = Array.isArray(syncState?.options) ? syncState.options : [];
        const syncedEntry = syncOpts.find(o => o && pkg?.id && o.optionId === pkg.id)
            || syncOpts.find(o => o && pkg?.packageName && _slwNormOptLabel(o.packageName) === _slwNormOptLabel(pkg.packageName));

        // Check if there is a newer "Updated - <Package Name>" tab to the right, or exact synced gid
        const targetNorm = _slwNormOptLabel(pkg?.packageName || '');
        if (syncedEntry && syncedEntry.gid !== null && syncedEntry.gid !== undefined) {
            const byGidIdx = tabs.findIndex(t => Number(t.gid) === Number(syncedEntry.gid));
            if (byGidIdx !== -1) {
                // Check if user manually created an even newer tab matching same option name after byGidIdx
                for (let k = tabs.length - 1; k > byGidIdx; k--) {
                    const kn = _slwNormOptLabel(tabs[k].tabName || '').replace(/\s*\(\d+\)\s*$/, '').trim();
                    if (targetNorm && (kn === targetNorm || (kn.length >= 24 && targetNorm.startsWith(kn)))) {
                        return tabs[k];
                    }
                }
                return tabs[byGidIdx];
            }
        }

        if (targetNorm) {
            for (let k = tabs.length - 1; k >= 0; k--) {
                const kn = _slwNormOptLabel(tabs[k].tabName || '').replace(/\s*\(\d+\)\s*$/, '').trim();
                if (kn === targetNorm || (kn.length >= 24 && targetNorm.startsWith(kn))) {
                    return tabs[k];
                }
            }
        }

        if (totalPkgs === 1) {
            return tabs[tabs.length - 1];
        }
        return tabs[slotIdx] || null;
    }

    /**
     * Parse a single Google Sheet tab and compute full diff + updated costing/itinerary structures for one package option
     */
    function parseOptionTabChanges(tab, origPkg, parentDoc) {
        const rows = Array.isArray(tab?.rows) ? tab.rows : [];
        if (rows.length === 0) return null;

        const origCosting = origPkg.costing || parentDoc.costing || {};
        const origCities = JSON.parse(JSON.stringify((origCosting.availableCities || origPkg.cities || parentDoc.cities || [])));
        const origTours = JSON.parse(JSON.stringify((origCosting.availableTours || origPkg.tours || parentDoc.tours || [])));
        const origTransfers = JSON.parse(JSON.stringify((origCosting.availableTransfers || origPkg.transfers || parentDoc.transfers || [])));
        const origAdj = JSON.parse(JSON.stringify(origCosting.pricingAdj || origPkg.pricingAdj || parentDoc.pricingAdj || { settings: {}, cardMarkups: {}, customFinalPriceOverrides: {}, renderedFinalPrices: {} }));
        if (!origAdj.settings) origAdj.settings = {};
        if (!origAdj.cardMarkups) origAdj.cardMarkups = {};
        if (!origAdj.customFinalPriceOverrides) origAdj.customFinalPriceOverrides = {};

        const selectedCities = origCities.filter(c => c && c.selected !== false);
        const selectedTours = origTours.filter(t => t && t.selected !== false);
        const selectedTransfers = origTransfers.filter(tr => tr && tr.selected !== false);

        const isTplActive = Boolean(origCosting.isTplActive ?? origPkg.isTplActive ?? origAdj.settings.isTplActive ?? parentDoc.isTplActive ?? false);
        const totalRoomsCount = isTplActive ? Math.max(1, Number(origCosting.totalRoomsCount ?? origPkg.totalRoomsCount ?? origAdj.settings.totalRoomsCount ?? parentDoc.totalRoomsCount) || 1) : 1;
        const tplRoomsCount = isTplActive ? Math.max(1, Number(origCosting.tplRoomsCount ?? origPkg.tplRoomsCount ?? origAdj.settings.tplRoomsCount ?? parentDoc.tplRoomsCount) || 1) : 0;

        const origRoe = parseFloat(origPkg.roe ?? origAdj.settings.lkrRate ?? parentDoc.roe) || 10.8;
        const origGlobalMarkup = parseFloat(origAdj.settings.markup ?? origPkg.markup3 ?? parentDoc.markup3) || 18;
        const origM3 = parseFloat(origPkg.markup3 ?? origAdj.cardMarkups['3star']?.adult?.pct) || origGlobalMarkup;
        const origMMix = parseFloat(origPkg.markupMix ?? origAdj.cardMarkups['mix']?.adult?.pct) || origGlobalMarkup;
        const origM4 = parseFloat(origPkg.markup4 ?? origAdj.cardMarkups['4star']?.adult?.pct) || origGlobalMarkup;

        const disp = (row, c) => String(row?.d?.[c] ?? '').trim();
        const raw = (row, c) => row?.v?.[c];
        const form = (row, c) => String(row?.f?.[c] ?? '').trim();
        const num = (row, c) => _pullParseNum(raw(row, c), disp(row, c));

        // Detect whether this tab has a Mix Hotel column (Col 9 = Mix, Col 10 = 4*) or only 3* & 4* (Col 8 = 3*, Col 9 = 4*)
        let sheetHasMix = false;
        for (const r of rows) {
            const c8 = disp(r, 8).toLowerCase();
            const c9 = disp(r, 9).toLowerCase();
            if (c8.includes('3*') && c9.includes('mix')) {
                sheetHasMix = true;
                break;
            }
            if (c8.includes('3*') && c9.includes('4*')) {
                sheetHasMix = false;
                break;
            }
        }
        const col3Idx = 8;
        const colMixIdx = sheetHasMix ? 9 : null;
        const col4Idx = sheetHasMix ? 10 : 9;

        const priceChanges = [];
        const textChanges = [];
        const orderChanges = [];

        // Baseline day schedule (to compare day/order movements!)
        let baselineDays = (origPkg.itinerary && Array.isArray(origPkg.itinerary.days) && origPkg.itinerary.days.length > 0)
            ? origPkg.itinerary.days
            : null;
        if ((!baselineDays || baselineDays.length === 0) && window.SlwExcelGenerator && typeof window.SlwExcelGenerator.generateSmartDays === 'function') {
            baselineDays = window.SlwExcelGenerator.generateSmartDays(selectedCities, selectedTours, selectedTransfers);
        }

        const baselineTourDayMap = new Map(); // selectedTourIndex -> { dayNum, posInCity }
        if (Array.isArray(baselineDays)) {
            const tempClaimed = new Set();
            baselineDays.forEach((d, dIdx) => {
                (d.activities || []).forEach((act, aIdx) => {
                    if (_pullIsBoilerplateActivity(act)) return;
                    let bestIdx = -1;
                    let bestSim = 0;
                    selectedTours.forEach((t, tIdx) => {
                        if (tempClaimed.has(tIdx)) return;
                        const sim = _pullWordSimilarity(act, t.name);
                        if (sim > bestSim) {
                            bestSim = sim;
                            bestIdx = tIdx;
                        }
                    });
                    if (bestIdx !== -1 && bestSim >= 0.55) {
                        tempClaimed.add(bestIdx);
                        baselineTourDayMap.set(bestIdx, { dayNum: dIdx + 1, actIdx: aIdx });
                    }
                });
            });
        }

        // Helper: map stay-night index (0-based) to selectedCities index
        function getCityIndexForNight(nightIdx) {
            let acc = 0;
            for (let i = 0; i < selectedCities.length; i++) {
                const c = selectedCities[i];
                const n = c.isSplit
                    ? ((Number(c.hotel3Nights) || 0) + (Number(c.hotel4Nights) || 0) + (Number(c.hotel5Nights) || 0))
                    : (Number(c.numberOfNights) || 1);
                if (nightIdx < acc + n) return i;
                acc += n;
            }
            return Math.max(0, selectedCities.length - 1);
        }

        // Locate end of Day-by-Day section (table summary header or Subtotal/Tour End/Inclusion)
        let dayTableEndRowNum = Infinity;
        for (const r of rows) {
            const c3 = disp(r, 3);
            const c6 = disp(r, 6).toLowerCase();
            const c7 = disp(r, 7).toLowerCase();
            const f7 = form(r, 7).toUpperCase();
            if (c3.trim() === 'Inclusion' || f7.startsWith('=SUM(G2:G')) {
                dayTableEndRowNum = Math.min(dayTableEndRowNum, r.r);
                break;
            }
            if (r.r > 5 && c3.toLowerCase().includes('tour end') && c6.includes('tour') && c7.includes('transfer')) {
                dayTableEndRowNum = Math.min(dayTableEndRowNum, r.r);
                break;
            }
        }

        // ── 1. WALK DAY-BY-DAY SECTION ──
        const parsedDays = [];
        let curDayObj = null;
        const claimedTourIndices = new Set();
        const claimedTransferIndices = new Set();
        const observedTourPlacements = [];
        const addedNewTours = [];
        const addedNewTransfers = [];
        const cityObservedRates3 = new Map();
        const cityObservedRates4 = new Map();
        const cityObservedRatesMix = new Map();

        let stayNightCursor = 0;
        let currentDayHadBaseHotel = false;

        for (const r of rows) {
            if (r.r >= dayTableEndRowNum) break;
            if (r.r <= 3) continue; // Skip title & INQ header rows

            const c3 = disp(r, 3);
            const c4 = disp(r, 4);
            const c6Disp = disp(r, 6);
            const c7Disp = disp(r, 7);
            const meta = r.m || null;

            const isDayHeader = (meta && typeof meta.dayHdr === 'number') ||
                (/^day[\s\-]*\d+/i.test(c3) && (c4.toLowerCase() === 'meal' || c6Disp.toLowerCase().includes('tour')));

            if (isDayHeader) {
                if (curDayObj && currentDayHadBaseHotel) {
                    stayNightCursor++;
                }
                currentDayHadBaseHotel = false;
                const dayNum = (meta && meta.dayHdr) ? Number(meta.dayHdr) : (parsedDays.length + 1);
                const cleanTitle = c3.replace(/-+\s*$/, '').trim() || `Day-${String(dayNum).padStart(2, '0')}`;
                curDayObj = {
                    id: dayNum,
                    title: cleanTitle,
                    meal: dayNum === 1 ? '(--/--/--)' : '(B/--/--)',
                    activities: [],
                    note: '',
                    images: []
                };
                parsedDays.push(curDayObj);
                continue;
            }

            if (!curDayObj) continue;

            // Skip summary header row if encountered right at end
            if (c6Disp.toLowerCase().includes('tour') && c7Disp.toLowerCase().includes('transfer')) {
                break;
            }

            if (c4 && /^\([B\-L\/D]+\)$/i.test(c4.replace(/\s+/g, ''))) {
                curDayObj.meal = c4.trim();
            }

            if (c3) {
                curDayObj.activities.push(c3);
            }

            const valF = (c6Disp !== '' && !/tour/i.test(c6Disp)) ? num(r, 6) : null;
            const valG = (c7Disp !== '' && !/transfer/i.test(c7Disp)) ? num(r, 7) : null;
            const valH3 = (disp(r, col3Idx) !== '' && !/hotel/i.test(disp(r, col3Idx))) ? num(r, col3Idx) : null;
            const valMix = (colMixIdx && disp(r, colMixIdx) !== '' && !/hotel/i.test(disp(r, colMixIdx))) ? num(r, colMixIdx) : null;
            const valH4 = (disp(r, col4Idx) !== '' && !/hotel/i.test(disp(r, col4Idx))) ? num(r, col4Idx) : null;

            // A) Match Hotel Nightly Base Rate (ignore 2nd TPL supplement row on same day)
            if (valH3 !== null && valH3 > 0 && !currentDayHadBaseHotel && !(meta && meta.tplCityIdx !== undefined && meta.hotelCityIdx === undefined)) {
                currentDayHadBaseHotel = true;
                const cIdx = (meta && typeof meta.hotelCityIdx === 'number' && selectedCities[meta.hotelCityIdx])
                    ? meta.hotelCityIdx
                    : getCityIndexForNight(stayNightCursor);
                if (selectedCities[cIdx]) {
                    const perRoom3 = Math.round((valH3 / totalRoomsCount) * 100) / 100;
                    cityObservedRates3.set(cIdx, perRoom3);
                    if (valH4 !== null && valH4 > 0) {
                        cityObservedRates4.set(cIdx, Math.round((valH4 / totalRoomsCount) * 100) / 100);
                    }
                    if (valMix !== null && valMix > 0) {
                        cityObservedRatesMix.set(cIdx, Math.round((valMix / totalRoomsCount) * 100) / 100);
                    }
                }
            }

            const isBoiler = _pullIsBoilerplateActivity(c3);

            // B) Match Tour Row
            let matchedTourIdx = -1;
            if (meta && typeof meta.tourIdx === 'number' && selectedTours[meta.tourIdx] && !claimedTourIndices.has(meta.tourIdx)) {
                matchedTourIdx = meta.tourIdx;
            } else if (!isBoiler && c3 && (valF !== null || !(valG !== null && valG > 0 && /airport|transfer\b/i.test(_pullStripModeTag(c3))))) {
                // Match against unclaimed selectedTours by similarity
                let bestSim = 0;
                selectedTours.forEach((t, idx) => {
                    if (claimedTourIndices.has(idx)) return;
                    const sim = _pullWordSimilarity(c3, t.name);
                    if (sim > bestSim) {
                        bestSim = sim;
                        matchedTourIdx = idx;
                    }
                });
                const threshold = (valF !== null && valF > 0) ? 0.45 : 0.68;
                if (bestSim < threshold) {
                    matchedTourIdx = -1;
                }
            }

            if (matchedTourIdx !== -1) {
                claimedTourIndices.add(matchedTourIdx);
                const targetTour = selectedTours[matchedTourIdx];
                const expectedLabel = _pullExpectedTourSheetLabel(targetTour);

                // 1. Check Tour Text / Spelling Edit
                if (c3 && c3 !== expectedLabel && _pullNormText(c3) !== _pullNormText(expectedLabel)) {
                    const oldBase = _pullStripModeTag(targetTour.name);
                    const newBase = _pullStripModeTag(c3);
                    const newTag = _pullExtractModeTag(c3);
                    const oldDisplay = targetTour.name;
                    const nextTourName = newTag ? `${newBase} ${newTag}` : newBase;
                    if (nextTourName && nextTourName !== oldDisplay) {
                        textChanges.push({
                            entityType: 'tour',
                            tourIdx: matchedTourIdx,
                            oldText: oldDisplay,
                            newText: nextTourName,
                            oldBase: oldBase,
                            newBase: newBase,
                            city: (window.SlwExcelGenerator && typeof window.SlwExcelGenerator.detectTourCity === 'function')
                                ? window.SlwExcelGenerator.detectTourCity(nextTourName, selectedCities)
                                : ''
                        });
                        targetTour.name = nextTourName;
                    }
                }

                // 2. Check Tour THB Ticket Price Change (Col F)
                const prevTourPrice = Number(targetTour.price ?? targetTour.pricePerPerson) || 0;
                if (valF !== null && Math.abs(valF - prevTourPrice) >= 0.5) {
                    priceChanges.push({
                        kind: 'tour_price',
                        tourIdx: matchedTourIdx,
                        label: `${_pullStripModeTag(targetTour.name)} (Ticket/Pax)`,
                        oldVal: `${prevTourPrice} THB`,
                        newVal: `${valF} THB`,
                        rawNewNum: valF
                    });
                    targetTour.price = valF;
                    if (targetTour.pricePerPerson !== undefined) targetTour.pricePerPerson = valF;
                }

                // 3. Check Tour Private Transfer Addon Price Change (Col G on Tour Row)
                const prevTrfAddon = Number(targetTour.transferPrice) || 0;
                const nextTrfAddon = (valG !== null && valG > 0) ? valG : (c7Disp === '' && prevTrfAddon > 0 && /join/i.test(c3) ? 0 : prevTrfAddon);
                if (valG !== null && Math.abs(valG - prevTrfAddon) >= 0.5) {
                    priceChanges.push({
                        kind: 'tour_transfer_price',
                        tourIdx: matchedTourIdx,
                        label: `${_pullStripModeTag(targetTour.name)} (Private Transfer)`,
                        oldVal: `${prevTrfAddon} THB`,
                        newVal: `${valG} THB`,
                        rawNewNum: valG
                    });
                    targetTour.transferPrice = valG;
                } else if (nextTrfAddon !== prevTrfAddon) {
                    targetTour.transferPrice = nextTrfAddon;
                }

                // 4. Record Day Placement
                observedTourPlacements.push({
                    tourIdx: matchedTourIdx,
                    tourName: targetTour.name,
                    dayNum: curDayObj.id,
                    actIndexInDay: curDayObj.activities.length - 1,
                    dayActivitiesSnapshot: curDayObj.activities
                });
                continue;
            }

            // If Col F has a positive tour price on an unmatched non-boilerplate row -> Brand New Tour added in Google Sheet!
            if (!isBoiler && c3 && valF !== null && valF > 0) {
                const newTourObj = {
                    name: c3,
                    price: valF,
                    transferPrice: (valG !== null && valG > 0) ? valG : 0,
                    selected: true
                };
                addedNewTours.push(newTourObj);
                priceChanges.push({
                    kind: 'tour_added',
                    label: `Added New Tour: ${_pullStripModeTag(c3)}`,
                    oldVal: 'Not in Costing',
                    newVal: `${valF} THB${newTourObj.transferPrice > 0 ? ` + ${newTourObj.transferPrice} Trf` : ''}`
                });
                continue;
            }

            // C) Match Transfer Row (non-tour row with meta.trfIdx or Col G price > 0)
            let matchedTrfIdx = -1;
            if (meta && typeof meta.trfIdx === 'number' && selectedTransfers[meta.trfIdx] && !claimedTransferIndices.has(meta.trfIdx)) {
                matchedTrfIdx = meta.trfIdx;
            } else if (!isBoiler && c3 && valG !== null && valG > 0) {
                let bestTrSim = 0;
                selectedTransfers.forEach((tr, idx) => {
                    if (claimedTransferIndices.has(idx)) return;
                    const sim = _pullWordSimilarity(c3, tr.name);
                    if (sim > bestTrSim) {
                        bestTrSim = sim;
                        matchedTrfIdx = idx;
                    }
                });
                if (bestTrSim < 0.45) matchedTrfIdx = -1;
            }

            if (matchedTrfIdx !== -1) {
                claimedTransferIndices.add(matchedTrfIdx);
                const targetTrf = selectedTransfers[matchedTrfIdx];
                if (c3 && c3 !== targetTrf.name && _pullNormText(c3) !== _pullNormText(targetTrf.name)) {
                    textChanges.push({
                        entityType: 'transfer',
                        trfIdx: matchedTrfIdx,
                        oldText: targetTrf.name,
                        newText: c3,
                        oldBase: targetTrf.name,
                        newBase: c3,
                        city: ''
                    });
                    targetTrf.name = c3;
                }
                const prevTrfPrice = Number(targetTrf.price ?? targetTrf.totalPrice) || 0;
                if (valG !== null && Math.abs(valG - prevTrfPrice) >= 0.5) {
                    priceChanges.push({
                        kind: 'transfer_price',
                        trfIdx: matchedTrfIdx,
                        label: `Transfer: ${targetTrf.name.substring(0, 38)}`,
                        oldVal: `${prevTrfPrice} THB`,
                        newVal: `${valG} THB`,
                        rawNewNum: valG
                    });
                    targetTrf.price = valG;
                    if (targetTrf.totalPrice !== undefined) targetTrf.totalPrice = valG;
                }
            } else if (!isBoiler && c3 && valG !== null && valG > 0) {
                const newTrfObj = { name: c3, price: valG, selected: true };
                addedNewTransfers.push(newTrfObj);
                priceChanges.push({
                    kind: 'transfer_added',
                    label: `Added New Transfer: ${c3.substring(0, 36)}`,
                    oldVal: 'Not in Costing',
                    newVal: `${valG} THB`
                });
            }
        }

        // Apply observed Hotel Nightly THB Rate changes back to selectedCities
        selectedCities.forEach((city, cIdx) => {
            if (cityObservedRates3.has(cIdx)) {
                const obs3 = cityObservedRates3.get(cIdx);
                const prev3 = Number(city.hotel3Price) || 0;
                if (Math.abs(obs3 - prev3) >= 0.5) {
                    priceChanges.push({
                        kind: 'hotel_price',
                        cityIdx: cIdx,
                        star: 3,
                        hotelName: city.hotel3Name,
                        label: `${city.name} 3★ Hotel Rate`,
                        oldVal: `${prev3} THB/nt`,
                        newVal: `${obs3} THB/nt`,
                        rawNewNum: obs3
                    });
                    city.hotel3Price = obs3;
                }
            }
            if (cityObservedRates4.has(cIdx)) {
                const obs4 = cityObservedRates4.get(cIdx);
                const prev4 = Number(city.hotel4Price) || 0;
                if (Math.abs(obs4 - prev4) >= 0.5) {
                    priceChanges.push({
                        kind: 'hotel_price',
                        cityIdx: cIdx,
                        star: 4,
                        hotelName: city.hotel4Name,
                        label: `${city.name} 4★ Hotel Rate`,
                        oldVal: `${prev4} THB/nt`,
                        newVal: `${obs4} THB/nt`,
                        rawNewNum: obs4
                    });
                    city.hotel4Price = obs4;
                }
            }
            if (cityObservedRatesMix.has(cIdx) && city.mixPref === '5') {
                const obs5 = cityObservedRatesMix.get(cIdx);
                const prev5 = Number(city.hotel5Price) || 0;
                if (Math.abs(obs5 - prev5) >= 0.5) {
                    priceChanges.push({
                        kind: 'hotel_price',
                        cityIdx: cIdx,
                        star: 5,
                        hotelName: city.hotel5Name,
                        label: `${city.name} 5★ Hotel Rate`,
                        oldVal: `${prev5} THB/nt`,
                        newVal: `${obs5} THB/nt`,
                        rawNewNum: obs5
                    });
                    city.hotel5Price = obs5;
                }
            }
        });

        // Evaluate Tour Day / Sequence Order changes
        const cityRankCounters = {};
        const transitionDaySet = new Set();
        let accNightsForTrans = 0;
        for (let i = 0; i < selectedCities.length - 1; i++) {
            const n = Number(selectedCities[i].numberOfNights) || 1;
            accNightsForTrans += n;
            transitionDaySet.add(accNightsForTrans + 1); // e.g. 2N Pattaya -> Day 3 is transition day
        }

        observedTourPlacements.forEach(obs => {
            const baseInfo = baselineTourDayMap.get(obs.tourIdx);
            const detectedCity = (window.SlwExcelGenerator && typeof window.SlwExcelGenerator.detectTourCity === 'function')
                ? window.SlwExcelGenerator.detectTourCity(obs.tourName, selectedCities)
                : (selectedCities[0]?.name || '');
            const cityKey = (detectedCity || 'general').toLowerCase();
            cityRankCounters[cityKey] = (cityRankCounters[cityKey] || 0) + 1;
            const rankInCity = cityRankCounters[cityKey];

            let timing = 'stay_day';
            if (obs.dayNum === 1) {
                const day1Obj = parsedDays.find(d => d.id === 1);
                const checkInPos = day1Obj ? day1Obj.activities.findIndex(a => /check\s*in/i.test(a)) : -1;
                if (checkInPos === -1 || obs.actIndexInDay < checkInPos) {
                    timing = 'day_1_en_route';
                }
            } else if (transitionDaySet.has(obs.dayNum)) {
                timing = 'transition_day';
            }

            if (baseInfo && baseInfo.dayNum !== obs.dayNum) {
                orderChanges.push({
                    tourIdx: obs.tourIdx,
                    tourName: _pullStripModeTag(obs.tourName),
                    city: detectedCity,
                    fromDay: baseInfo.dayNum,
                    toDay: obs.dayNum,
                    timing: timing,
                    priorityRank: rankInCity,
                    cityStayDayIndex: obs.dayNum
                });
            }
        });

        // Reorder selectedTours array itself to match the exact top-to-bottom sequence in the Google Sheet!
        const reorderedSelectedTours = [];
        const pushedTourSet = new Set();
        observedTourPlacements.forEach(obs => {
            if (selectedTours[obs.tourIdx] && !pushedTourSet.has(obs.tourIdx)) {
                pushedTourSet.add(obs.tourIdx);
                reorderedSelectedTours.push(selectedTours[obs.tourIdx]);
            }
        });
        // Check if relative order of tours changed even within the same days
        const sameDayOrderSwapped = reorderedSelectedTours.some((t, idx) => selectedTours.indexOf(t) !== idx);
        if (sameDayOrderSwapped && orderChanges.length === 0 && observedTourPlacements.length > 1) {
            observedTourPlacements.forEach((obs, idx) => {
                const detectedCity = (window.SlwExcelGenerator && typeof window.SlwExcelGenerator.detectTourCity === 'function')
                    ? window.SlwExcelGenerator.detectTourCity(obs.tourName, selectedCities)
                    : '';
                orderChanges.push({
                    tourIdx: obs.tourIdx,
                    tourName: _pullStripModeTag(obs.tourName),
                    city: detectedCity,
                    fromDay: obs.dayNum,
                    toDay: obs.dayNum,
                    timing: 'stay_day',
                    priorityRank: idx + 1,
                    cityStayDayIndex: obs.dayNum,
                    isSequenceSwap: true
                });
            });
        }
        selectedTours.forEach((t, idx) => {
            if (!pushedTourSet.has(idx)) reorderedSelectedTours.push(t);
        });
        addedNewTours.forEach(nt => reorderedSelectedTours.push(nt));

        const finalToursList = [
            ...reorderedSelectedTours,
            ...origTours.filter(t => t && t.selected === false)
        ];
        const finalTransfersList = [
            ...selectedTransfers,
            ...addedNewTransfers,
            ...origTransfers.filter(tr => tr && tr.selected === false)
        ];

        // ── 2. PARSE CALCULATIONS, MARKUPS, ROE, INCLUSIONS, EXCLUSIONS & SUMMARY CARDS ──
        let newM3 = origM3;
        let newMMix = origMMix;
        let newM4 = origM4;
        let newRoe = origRoe;
        let netRowValues = {};
        let bufferRowValues = {};
        const parsedInclusions = [];
        const parsedExclusions = [];
        let sectionState = 'before_inc'; // 'in_inc' | 'in_exc' | 'in_cards'

        const cardPrices = {
            h3: { adult: null, childExtra: null, childShare: null, isManualOverride: false },
            hMix: { adult: null, childExtra: null, childShare: null, isManualOverride: false },
            h4: { adult: null, childExtra: null, childShare: null, isManualOverride: false }
        };
        let activeCardTier = null;
        const cardHotelCounters = { h3: 0, hMix: 0, h4: 0 };

        const extractPctFromCellOrFormula = (row, labelCol, valCol, netVal) => {
            const fStr = form(row, valCol);
            // Case 1: Formula references $G$row (live percentage cell)
            if (fStr && /\(1\s*\+\s*\$?[A-Z]+\$?\d+\)/i.test(fStr)) {
                const rawLbl = raw(row, labelCol);
                const dispLbl = disp(row, labelCol);
                if (typeof rawLbl === 'number' && Number.isFinite(rawLbl)) {
                    return rawLbl <= 2 ? Math.round(rawLbl * 10000) / 100 : Math.round(rawLbl * 100) / 100;
                }
                if (dispLbl.includes('%')) {
                    const p = parseFloat(dispLbl.replace(/[^0-9.\-]/g, ''));
                    if (Number.isFinite(p)) return Math.round(p * 100) / 100;
                }
            }
            // Case 2: Formula has *115/100 or *1.15
            if (fStr) {
                const m100 = fStr.match(/\*\s*(\d+(?:\.\d+)?)\s*\/\s*100/);
                if (m100) {
                    const pct = parseFloat(m100[1]) - 100;
                    if (Number.isFinite(pct) && pct >= -50 && pct <= 300) return Math.round(pct * 100) / 100;
                }
                const mDec = fStr.match(/\*\s*(1\.\d+)/);
                if (mDec) {
                    const pct = (parseFloat(mDec[1]) - 1) * 100;
                    if (Number.isFinite(pct) && pct >= 0 && pct <= 300) return Math.round(pct * 100) / 100;
                }
            }
            // Case 3: Label cell G was edited directly (e.g. "15%")
            const dispLbl = disp(row, labelCol);
            if (dispLbl.includes('%')) {
                const p = parseFloat(dispLbl.replace(/[^0-9.\-]/g, ''));
                if (Number.isFinite(p)) return Math.round(p * 100) / 100;
            }
            // Case 4: User overwrote markup THB cell with a raw number
            const thbMarked = num(row, valCol);
            if (!fStr && thbMarked && netVal && netVal > 0) {
                const derived = ((thbMarked / netVal) - 1) * 100;
                if (Number.isFinite(derived) && derived >= -20 && derived <= 300) {
                    return Math.round(derived * 100) / 100;
                }
            }
            return null;
        };

        for (const r of rows) {
            if (r.r < dayTableEndRowNum) continue;
            const c3 = disp(r, 3);
            const c7 = disp(r, 7);
            const meta = r.m || null;

            if (c3.trim() === 'Inclusion') {
                sectionState = 'in_inc';
                netRowValues = {
                    h3: num(r, col3Idx),
                    hMix: colMixIdx ? num(r, colMixIdx) : null,
                    h4: num(r, col4Idx)
                };
                continue;
            }

            if (c3.trim() === 'Exclusion') {
                sectionState = 'in_exc';
                continue;
            }

            // Detect Markup Row
            const isMarkupRow = (meta && meta.calcRow === 'markup') ||
                (sectionState === 'in_inc' && (c7.includes('%') || (typeof raw(r, 7) === 'number' && raw(r, 7) > 0 && raw(r, 7) < 2) || /\*.*\/100|\*\(1\+/.test(form(r, col3Idx))));
            if (isMarkupRow) {
                const p3Pct = extractPctFromCellOrFormula(r, 7, col3Idx, netRowValues.h3);
                const pMixPct = colMixIdx ? extractPctFromCellOrFormula(r, 7, colMixIdx, netRowValues.hMix) : null;
                const p4Pct = extractPctFromCellOrFormula(r, 7, col4Idx, netRowValues.h4);
                if (p3Pct !== null) newM3 = p3Pct;
                if (pMixPct !== null) newMMix = pMixPct;
                if (p4Pct !== null) newM4 = p4Pct;
            }

            // Detect LKR / ROE Row
            const isLkrRow = (meta && meta.calcRow === 'lkr') || (c7.trim().toUpperCase() === 'LKR');
            if (isLkrRow) {
                const fLkr = form(r, col3Idx) || form(r, col4Idx);
                if (fLkr) {
                    const roeMatch = fLkr.match(/\*\s*(\d+(?:\.\d+)?)/);
                    if (roeMatch) {
                        const parsedRoe = parseFloat(roeMatch[1]);
                        if (Number.isFinite(parsedRoe) && parsedRoe > 1 && parsedRoe < 100) {
                            newRoe = Math.round(parsedRoe * 100) / 100;
                        }
                    }
                }
            }

            // Detect Final Buffer (+1000) Row
            const isBufferRow = (meta && meta.calcRow === 'buffer') ||
                (/\+\s*\d+/.test(form(r, col3Idx)) && !c3);
            if (isBufferRow) {
                bufferRowValues = {
                    h3: num(r, col3Idx),
                    hMix: colMixIdx ? num(r, colMixIdx) : null,
                    h4: num(r, col4Idx)
                };
            }

            // Detect Summary Quotation Cards
            if (/^with\s+(3\*|4\*|mix)\s+hotel\s+options/i.test(c3) || (meta && meta.cardHotel)) {
                sectionState = 'in_cards';
                let tier = meta?.cardHotel || 'h3';
                if (!meta?.cardHotel) {
                    if (/^with\s+mix/i.test(c3)) tier = 'hMix';
                    else if (/^with\s+4\*/i.test(c3)) tier = 'h4';
                    else tier = 'h3';
                }
                activeCardTier = tier;
                const cIdx = (meta && typeof meta.cityIdx === 'number') ? meta.cityIdx : cardHotelCounters[tier]++;

                // Check if user edited a 3* or 4* hotel name inside the bottom quotation card!
                if ((tier === 'h3' || tier === 'h4') && selectedCities[cIdx] && !selectedCities[cIdx].isSplit) {
                    const cityObj = selectedCities[cIdx];
                    let stripped = c3
                        .replace(/^with\s+(?:3\*|4\*|mix)\s+hotel\s+options\s+/i, '')
                        .replace(/\s*\(triple\s+room[^)]*\)/gi, '')
                        .replace(/(\s*,?\s*or\s+similar\s*(\d*\*?|\*)?)+/gi, '')
                        .trim();
                    const cityPrefixRx = new RegExp('^' + cityObj.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[-:]\\s*', 'i');
                    if (cityPrefixRx.test(stripped)) {
                        const extractedHotelName = stripped.replace(cityPrefixRx, '').replace(/,\s*$/, '').trim();
                        const propKey = tier === 'h3' ? 'hotel3Name' : 'hotel4Name';
                        const origHotelClean = String(cityObj[propKey] || '')
                            .replace(/(\s*,?\s*or\s+similar\s*(\d*\*?|\*)?)+/gi, '')
                            .replace(/,\s*$/, '')
                            .trim();
                        if (extractedHotelName && origHotelClean && extractedHotelName !== origHotelClean && _pullNormText(extractedHotelName) !== _pullNormText(origHotelClean)) {
                            textChanges.push({
                                entityType: 'hotel',
                                cityIdx: cIdx,
                                star: tier === 'h3' ? 3 : 4,
                                oldText: cityObj[propKey],
                                newText: extractedHotelName,
                                oldBase: origHotelClean,
                                newBase: extractedHotelName,
                                city: cityObj.name
                            });
                            cityObj[propKey] = extractedHotelName;
                        }
                    }
                }
                continue;
            }

            if ((sectionState === 'in_cards' || (meta && meta.cardPrice)) && /^lkr\s+[\d,]+/i.test(c3)) {
                const tier = meta?.cardPrice || activeCardTier || 'h3';
                const mAmt = c3.match(/^lkr\s+([\d,]+(?:\.\d+)?)/i);
                const amtVal = mAmt ? Math.round(parseFloat(mAmt[1].replace(/,/g, ''))) : null;
                if (amtVal && cardPrices[tier]) {
                    const role = meta?.role || (
                        /extra\s+bed/i.test(c3) ? 'childExtra'
                            : (/sharing|no\s+bed/i.test(c3) ? 'childShare' : 'adult')
                    );
                    cardPrices[tier][role] = amtVal;
                    if (role === 'adult') {
                        const hasFormula = Boolean(form(r, 3));
                        const calcBuf = bufferRowValues[tier];
                        if (!hasFormula && calcBuf && Math.abs(amtVal - calcBuf) > 50) {
                            cardPrices[tier].isManualOverride = true;
                        }
                    }
                }
                continue;
            }

            // Collect Inclusion / Exclusion text rows
            if (sectionState === 'in_inc' && c3 && !/^total$/i.test(c3)) {
                parsedInclusions.push(c3);
            } else if (sectionState === 'in_exc' && c3) {
                parsedExclusions.push(c3);
            }
        }

        // Record Margin & ROE changes
        if (Math.abs(newM3 - origM3) >= 0.05) {
            priceChanges.push({ kind: 'markup', tier: '3star', label: '3★ Margin / Markup %', oldVal: `${origM3}%`, newVal: `${newM3}%`, rawNewNum: newM3 });
        }
        if (sheetHasMix && Math.abs(newMMix - origMMix) >= 0.05) {
            priceChanges.push({ kind: 'markup', tier: 'mix', label: 'Mix Margin / Markup %', oldVal: `${origMMix}%`, newVal: `${newMMix}%`, rawNewNum: newMMix });
        }
        if (Math.abs(newM4 - origM4) >= 0.05) {
            priceChanges.push({ kind: 'markup', tier: '4star', label: '4★ Margin / Markup %', oldVal: `${origM4}%`, newVal: `${newM4}%`, rawNewNum: newM4 });
        }
        if (Math.abs(newRoe - origRoe) >= 0.01) {
            priceChanges.push({ kind: 'roe', label: 'Exchange Rate (ROE)', oldVal: String(origRoe), newVal: String(newRoe), rawNewNum: newRoe });
        }

        // Resolve updated final LKR rates (prefer Summary Card prices -> Buffer Row prices -> existing rates)
        const origRates = origPkg.rates || parentDoc.rates || {};
        const finalP3Num = cardPrices.h3.adult || bufferRowValues.h3 || _slwToLkrInt(origRates.p3);
        const finalPMixNum = sheetHasMix ? (cardPrices.hMix.adult || bufferRowValues.hMix || _slwToLkrInt(origRates.pMix)) : 0;
        const finalP4Num = cardPrices.h4.adult || bufferRowValues.h4 || _slwToLkrInt(origRates.p4);

        const prevP3Num = _slwToLkrInt(origRates.p3);
        const prevPMixNum = sheetHasMix ? _slwToLkrInt(origRates.pMix) : 0;
        const prevP4Num = _slwToLkrInt(origRates.p4);

        if (finalP3Num > 0 && Math.abs(finalP3Num - prevP3Num) >= 50) {
            priceChanges.push({
                kind: cardPrices.h3.isManualOverride ? 'final_override' : 'final_lkr',
                tier: '3star',
                label: `Final 3★ Package Rate${cardPrices.h3.isManualOverride ? ' (Manual Override)' : ''}`,
                oldVal: prevP3Num ? `LKR ${prevP3Num.toLocaleString('en-US')}` : '-',
                newVal: `LKR ${finalP3Num.toLocaleString('en-US')}`,
                rawNewNum: finalP3Num
            });
        }
        if (sheetHasMix && finalPMixNum > 0 && Math.abs(finalPMixNum - prevPMixNum) >= 50) {
            priceChanges.push({
                kind: cardPrices.hMix.isManualOverride ? 'final_override' : 'final_lkr',
                tier: 'mix',
                label: `Final Mix Package Rate${cardPrices.hMix.isManualOverride ? ' (Manual Override)' : ''}`,
                oldVal: prevPMixNum ? `LKR ${prevPMixNum.toLocaleString('en-US')}` : '-',
                newVal: `LKR ${finalPMixNum.toLocaleString('en-US')}`,
                rawNewNum: finalPMixNum
            });
        }
        if (finalP4Num > 0 && Math.abs(finalP4Num - prevP4Num) >= 50) {
            priceChanges.push({
                kind: cardPrices.h4.isManualOverride ? 'final_override' : 'final_lkr',
                tier: '4star',
                label: `Final 4★ Package Rate${cardPrices.h4.isManualOverride ? ' (Manual Override)' : ''}`,
                oldVal: prevP4Num ? `LKR ${prevP4Num.toLocaleString('en-US')}` : '-',
                newVal: `LKR ${finalP4Num.toLocaleString('en-US')}`,
                rawNewNum: finalP4Num
            });
        }

        // Check general day-by-day activity text differences (e.g. flight time note or custom activity wording)
        if (Array.isArray(baselineDays) && parsedDays.length > 0) {
            parsedDays.forEach((pd, dIdx) => {
                const bd = baselineDays[dIdx];
                if (!bd || !Array.isArray(bd.activities)) return;
                const bActsNorm = bd.activities.map(a => _pullNormText(a)).join(' | ');
                const pActsNorm = pd.activities.map(a => _pullNormText(a)).join(' | ');
                if (bActsNorm !== pActsNorm && orderChanges.length === 0 && textChanges.length === 0) {
                    textChanges.push({
                        entityType: 'day_activity',
                        dayNum: pd.id,
                        oldText: `${pd.title} (${bd.activities.length} items)`,
                        newText: `${pd.title} updated (${pd.activities.length} items)`,
                        oldBase: '',
                        newBase: '',
                        city: ''
                    });
                }
            });
        }

        // Update pricingAdj settings, cardMarkups & overrides
        origAdj.settings.lkrRate = newRoe;
        if (Math.abs(newM3 - newM4) < 0.01 && (!sheetHasMix || Math.abs(newM3 - newMMix) < 0.01)) {
            origAdj.settings.markup = newM3;
        }
        const ensureCardMarkup = (sfx, pctVal) => {
            if (!origAdj.cardMarkups[sfx]) origAdj.cardMarkups[sfx] = {};
            if (!origAdj.cardMarkups[sfx].adult) origAdj.cardMarkups[sfx].adult = { thb: '', pct: '', manual: false };
            origAdj.cardMarkups[sfx].adult.pct = String(pctVal);
            origAdj.cardMarkups[sfx].adult.manual = Math.abs(pctVal - (Number(origAdj.settings.markup) || 18)) >= 0.05;
        };
        ensureCardMarkup('3star', newM3);
        if (sheetHasMix) ensureCardMarkup('mix', newMMix);
        ensureCardMarkup('4star', newM4);

        if (cardPrices.h3.isManualOverride && finalP3Num > 0) {
            origAdj.customFinalPriceOverrides['adult_3star'] = finalP3Num;
        } else {
            delete origAdj.customFinalPriceOverrides['adult_3star'];
        }
        if (sheetHasMix && cardPrices.hMix.isManualOverride && finalPMixNum > 0) {
            origAdj.customFinalPriceOverrides['adult_mix'] = finalPMixNum;
        } else {
            delete origAdj.customFinalPriceOverrides['adult_mix'];
        }
        if (cardPrices.h4.isManualOverride && finalP4Num > 0) {
            origAdj.customFinalPriceOverrides['adult_4star'] = finalP4Num;
        } else {
            delete origAdj.customFinalPriceOverrides['adult_4star'];
        }

        const nextRates = {
            ...origRates,
            p3: _pullFormatLkrNum(finalP3Num) || origRates.p3 || '',
            pMix: sheetHasMix ? (_pullFormatLkrNum(finalPMixNum) || origRates.pMix || '') : '',
            p4: _pullFormatLkrNum(finalP4Num) || origRates.p4 || '',
            childExtra3: cardPrices.h3.childExtra ? _pullFormatLkrNum(cardPrices.h3.childExtra) : (origRates.childExtra3 || ''),
            childShare3: cardPrices.h3.childShare ? _pullFormatLkrNum(cardPrices.h3.childShare) : (origRates.childShare3 || ''),
            childExtraMix: (sheetHasMix && cardPrices.hMix.childExtra) ? _pullFormatLkrNum(cardPrices.hMix.childExtra) : (origRates.childExtraMix || ''),
            childShareMix: (sheetHasMix && cardPrices.hMix.childShare) ? _pullFormatLkrNum(cardPrices.hMix.childShare) : (origRates.childShareMix || ''),
            childExtra4: cardPrices.h4.childExtra ? _pullFormatLkrNum(cardPrices.h4.childExtra) : (origRates.childExtra4 || ''),
            childShare4: cardPrices.h4.childShare ? _pullFormatLkrNum(cardPrices.h4.childShare) : (origRates.childShare4 || '')
        };

        if (!origAdj.renderedFinalPrices) origAdj.renderedFinalPrices = {};
        if (nextRates.p3) origAdj.renderedFinalPrices['3star'] = { ...(origAdj.renderedFinalPrices['3star'] || {}), adult: 'LKR ' + nextRates.p3 };
        if (nextRates.pMix) origAdj.renderedFinalPrices['mix'] = { ...(origAdj.renderedFinalPrices['mix'] || {}), adult: 'LKR ' + nextRates.pMix };
        if (nextRates.p4) origAdj.renderedFinalPrices['4star'] = { ...(origAdj.renderedFinalPrices['4star'] || {}), adult: 'LKR ' + nextRates.p4 };

        // Rebuild updated cities array preserving unselected cities
        const finalCitiesList = [
            ...selectedCities,
            ...origCities.filter(c => c && c.selected === false)
        ];

        // Build updated itinerary & pricingSummary for this option
        const prevItin = origPkg.itinerary ? JSON.parse(JSON.stringify(origPkg.itinerary)) : (parentDoc.itinerary ? JSON.parse(JSON.stringify(parentDoc.itinerary)) : {});
        if (parsedDays.length > 0) prevItin.days = parsedDays;
        if (parsedInclusions.length > 0) prevItin.inclusions = parsedInclusions;
        if (parsedExclusions.length > 0) prevItin.exclusions = parsedExclusions;

        const prevSum = origPkg.pricingSummary ? JSON.parse(JSON.stringify(origPkg.pricingSummary)) : {};
        if (nextRates.p3) {
            prevSum.prices3Star = {
                ...(prevSum.prices3Star || {}),
                adult: 'LKR ' + nextRates.p3,
                childExtra: nextRates.childExtra3 ? ('LKR ' + nextRates.childExtra3) : (prevSum.prices3Star?.childExtra || null),
                childShare: nextRates.childShare3 ? ('LKR ' + nextRates.childShare3) : (prevSum.prices3Star?.childShare || null)
            };
        }
        if (sheetHasMix && nextRates.pMix) {
            prevSum.hasMix = true;
            prevSum.pricesMix = {
                ...(prevSum.pricesMix || {}),
                adult: 'LKR ' + nextRates.pMix,
                childExtra: nextRates.childExtraMix ? ('LKR ' + nextRates.childExtraMix) : (prevSum.pricesMix?.childExtra || null),
                childShare: nextRates.childShareMix ? ('LKR ' + nextRates.childShareMix) : (prevSum.pricesMix?.childShare || null)
            };
        }
        if (nextRates.p4) {
            prevSum.prices4Star = {
                ...(prevSum.prices4Star || {}),
                adult: 'LKR ' + nextRates.p4,
                childExtra: nextRates.childExtra4 ? ('LKR ' + nextRates.childExtra4) : (prevSum.prices4Star?.childExtra || null),
                childShare: nextRates.childShare4 ? ('LKR ' + nextRates.childShare4) : (prevSum.prices4Star?.childShare || null)
            };
        }

        const citiesSummary = selectedCities.map(c => `${c.numberOfNights || 1}N ${c.name}`).join(' + ');
        const fullSummary = `${citiesSummary} • ${reorderedSelectedTours.length} Tours • ${selectedTransfers.length + addedNewTransfers.length} Transfers`;

        const updatedPkg = {
            ...origPkg,
            roe: newRoe,
            markup3: newM3,
            markupMix: newMMix,
            markup4: newM4,
            cities: citiesSummary || origPkg.cities,
            summary: fullSummary,
            rates: nextRates,
            costing: {
                ...origCosting,
                hasMix: sheetHasMix,
                availableCities: finalCitiesList,
                availableTours: finalToursList,
                availableTransfers: finalTransfersList,
                pricingAdj: origAdj
            },
            itinerary: prevItin,
            pricingSummary: prevSum,
            updatedAt: new Date().toISOString()
        };

        const totalChangesCount = priceChanges.length + textChanges.length + orderChanges.length;

        return {
            tabName: tab.tabName,
            gid: tab.gid,
            optionId: origPkg.id,
            packageName: origPkg.packageName || 'Option 01',
            updatedPkg: updatedPkg,
            priceChanges: priceChanges,
            textChanges: textChanges,
            orderChanges: orderChanges,
            totalChangesCount: totalChangesCount
        };
    }

    /**
     * Apply permanent text fixes and/or optional base THB price updates into Master Database
     */
    async function _pullApplyMasterDbUpdates(parsedOptionResults, applyTextToDb, applyPricesToDb) {
        if ((!applyTextToDb && !applyPricesToDb) || typeof masterDb === 'undefined' || !masterDb) return 0;
        let dbTouchedCount = 0;

        parsedOptionResults.forEach(res => {
            if (applyTextToDb) {
                res.textChanges.forEach(tc => {
                    if (!tc.oldBase || !tc.newBase || tc.oldBase === tc.newBase) return;
                    if (tc.entityType === 'tour' && Array.isArray(masterDb.tours)) {
                        const oldClean = _pullNormText(tc.oldBase);
                        masterDb.tours.forEach(t => {
                            if (t && _pullNormText(t.name) === oldClean) {
                                t.name = tc.newBase;
                                dbTouchedCount++;
                            }
                        });
                    } else if (tc.entityType === 'hotel' && Array.isArray(masterDb.hotels)) {
                        const oldClean = _pullNormText(tc.oldBase);
                        masterDb.hotels.forEach(h => {
                            if (h && _pullNormText(h.name) === oldClean) {
                                h.name = tc.newBase;
                                dbTouchedCount++;
                            }
                        });
                    } else if (tc.entityType === 'transfer' && Array.isArray(masterDb.transfers)) {
                        const oldClean = _pullNormText(tc.oldBase);
                        masterDb.transfers.forEach(tr => {
                            if (tr && _pullNormText(tr.name) === oldClean) {
                                tr.name = tc.newBase;
                                dbTouchedCount++;
                            }
                        });
                    }
                });
            }

            if (applyPricesToDb) {
                res.priceChanges.forEach(pc => {
                    if (!Number.isFinite(pc.rawNewNum)) return;
                    if (pc.kind === 'hotel_price' && pc.hotelName && Array.isArray(masterDb.hotels)) {
                        const hClean = _pullNormText(pc.hotelName);
                        masterDb.hotels.forEach(h => {
                            if (h && _pullNormText(h.name) === hClean && (!pc.star || Number(h.star) === Number(pc.star))) {
                                h.price = pc.rawNewNum;
                                dbTouchedCount++;
                            }
                        });
                    } else if (pc.kind === 'tour_price' && Array.isArray(masterDb.tours)) {
                        const tourObj = res.updatedPkg?.costing?.availableTours?.[pc.tourIdx];
                        if (tourObj) {
                            const tClean = _pullNormText(_pullStripModeTag(tourObj.name));
                            masterDb.tours.forEach(t => {
                                if (t && _pullNormText(t.name) === tClean) {
                                    t.price = pc.rawNewNum;
                                    if (t.joinPrice !== null && t.joinPrice !== undefined) t.joinPrice = pc.rawNewNum;
                                    dbTouchedCount++;
                                }
                            });
                        }
                    } else if (pc.kind === 'transfer_price' && Array.isArray(masterDb.transfers)) {
                        const trfObj = res.updatedPkg?.costing?.availableTransfers?.[pc.trfIdx];
                        if (trfObj) {
                            const trClean = _pullNormText(trfObj.name);
                            masterDb.transfers.forEach(tr => {
                                if (tr && _pullNormText(tr.name) === trClean) {
                                    tr.price = pc.rawNewNum;
                                    dbTouchedCount++;
                                }
                            });
                        }
                    }
                });
            }
        });

        if (dbTouchedCount > 0 && typeof saveMasterDatabaseToFirebase === 'function') {
            await saveMasterDatabaseToFirebase(true);
        }
        return dbTouchedCount;
    }

    /**
     * Save pulled changes into INQ document (LocalStorage + Index + Firebase Cloud + Active Editor + Learning Engine)
     */
    async function commitPulledGoogleSheetChanges(inqKey, docData, sheetUrl, parsedResults, optionsFlags = {}) {
        const nowIso = new Date().toISOString();
        const learnText = Boolean(optionsFlags.learnText);
        const learnOrder = Boolean(optionsFlags.learnOrder);
        const updateMasterPrices = Boolean(optionsFlags.updateMasterPrices);
        const loadIntoEditor = Boolean(optionsFlags.loadIntoEditor);

        // 1. Update packages in docData
        const existingPkgs = (Array.isArray(docData.packages) && docData.packages.length > 0)
            ? [...docData.packages]
            : [{ id: docData.activePackageId || 'pkg_1', packageName: docData.packageName || 'Option 01 - Standard' }];

        parsedResults.forEach(res => {
            const pIdx = existingPkgs.findIndex(p => p.id === res.optionId) !== -1
                ? existingPkgs.findIndex(p => p.id === res.optionId)
                : existingPkgs.findIndex(p => _slwNormOptLabel(p.packageName) === _slwNormOptLabel(res.packageName));
            if (pIdx !== -1) {
                existingPkgs[pIdx] = res.updatedPkg;
            } else {
                existingPkgs.push(res.updatedPkg);
            }
        });

        const primaryPkg = existingPkgs.find(p => p.id === docData.activePackageId) || existingPkgs[0];
        docData.packages = existingPkgs;
        if (primaryPkg) {
            docData.rates = primaryPkg.rates || docData.rates;
            docData.costing = primaryPkg.costing || docData.costing;
            docData.itinerary = primaryPkg.itinerary || docData.itinerary;
            docData.pricingSummary = primaryPkg.pricingSummary || docData.pricingSummary;
            docData.cities = primaryPkg.cities || docData.cities;
            docData.summary = primaryPkg.summary || docData.summary;
            docData.roe = primaryPkg.roe || docData.roe;
        }
        docData.googleSheetUrl = stripSheetUrlHash(sheetUrl || docData.googleSheetUrl);
        docData.updatedAt = nowIso;

        // Refresh googleSheetSyncState hashes & gids so INQ and Sheet stay 100% aligned
        const syncedOpts = existingPkgs.map((pkg, idx) => {
            const matchedRes = parsedResults.find(r => r.optionId === pkg.id) || parsedResults[idx];
            return {
                slotIndex: idx,
                optionId: String(pkg.id || ('opt_' + (idx + 1))),
                packageName: String(pkg.packageName || (`Option ${String(idx + 1).padStart(2, '0')}`)).trim(),
                hash: computeCostingOptionFingerprint(pkg, docData),
                tabName: matchedRes?.tabName || pkg.packageName || 'Option 01',
                gid: matchedRes?.gid ?? null,
                syncedAt: nowIso
            };
        });
        docData.googleSheetSyncState = {
            sheetUrl: docData.googleSheetUrl,
            updatedAt: nowIso,
            options: syncedOpts
        };
        docData.sizeBytes = new Blob([JSON.stringify(docData)]).size;

        // 2. Save to LocalStorage & Sheet Registry (workspace-isolated)
        const targetWs = commitOptions.workspace || (typeof window.getLoadedOrActiveInqWorkspace === 'function' ? window.getLoadedOrActiveInqWorkspace() : 'slw');
        const cfg = (typeof window.getInqHubConfig === 'function')
            ? window.getInqHubConfig(targetWs)
            : { id: 'slw', collection: 'slw_quotations', indexDoc: 'quotation_index', docPrefix: 'SLW_INQ_DOC_', indexStorageKey: 'SLW_INQ_QUOTATION_INDEX', legacyIndexStorageKey: 'slw_quotation_index' };

        const docPrefix = cfg.docPrefix;
        localStorage.setItem(docPrefix + inqKey, JSON.stringify(docData));
        rememberGoogleSheetUrl(inqKey, '', docData.googleSheetUrl, docData.googleSheetSyncState, cfg.id);

        // 3. Update Quotation Index
        const indexStorageKey = cfg.indexStorageKey;
        let workingIndex = (typeof inqQuotationIndex !== 'undefined' && Array.isArray(inqQuotationIndex) && (window.activeInqHubWorkspace || 'slw') === cfg.id)
            ? inqQuotationIndex
            : [];
        if (workingIndex.length === 0) {
            try {
                const rawIdx = localStorage.getItem(indexStorageKey);
                if (rawIdx) workingIndex = JSON.parse(rawIdx) || [];
            } catch (e) {}
        }
        if (Array.isArray(workingIndex)) {
            const variantSet = new Set(normalizeSheetInqVariants(inqKey));
            workingIndex.forEach(item => {
                if (item && normalizeSheetInqVariants(item.inq).some(v => variantSet.has(v))) {
                    item.rates = docData.rates;
                    item.cities = docData.cities;
                    item.updatedAt = nowIso;
                    item.sizeBytes = docData.sizeBytes;
                    item.googleSheetUrl = docData.googleSheetUrl;
                    item.packagesCount = existingPkgs.length;
                    item.packages = existingPkgs.map((p, pIdx) => ({
                        id: p.id || ('pkg_' + (pIdx + 1)),
                        packageName: p.packageName || ('Option ' + (pIdx + 1)),
                        title: p.title || docData.title,
                        cities: p.cities || docData.cities,
                        rates: p.rates || docData.rates
                    }));
                }
            });
            localStorage.setItem(indexStorageKey, JSON.stringify(workingIndex));
            if (cfg.legacyIndexStorageKey) localStorage.setItem(cfg.legacyIndexStorageKey, JSON.stringify(workingIndex));
        }

        // 4. Sync to Firebase Cloud
        if (typeof db !== 'undefined' && db) {
            try {
                const cloudDocId = docData.inq || inqKey;
                await db.collection(cfg.collection).doc(cloudDocId).set(docData, { merge: true });
                if (Array.isArray(workingIndex) && workingIndex.length > 0) {
                    await db.collection('slw_settings').doc(cfg.indexDoc).set({
                        items: workingIndex,
                        updatedAt: nowIso
                    }, { merge: true });
                }
            } catch (eCloud) {
                console.warn('Cloud sync warning after Sheet Pull:', eCloud);
            }
        }

        // 5. Self-Learning Engine & Master Database Permanent Fixes
        let learnedRulesCount = 0;
        if (window.SlwLearningEngine) {
            parsedResults.forEach(res => {
                if (learnText && typeof window.SlwLearningEngine.registerTextCorrection === 'function') {
                    res.textChanges.forEach(tc => {
                        if (tc.oldBase && tc.newBase && tc.oldBase !== tc.newBase) {
                            const r = window.SlwLearningEngine.registerTextCorrection(tc.oldBase, tc.newBase, {
                                entityType: tc.entityType,
                                city: tc.city,
                                inqKey: inqKey
                            });
                            if (r) learnedRulesCount++;
                        }
                    });
                }
                if (learnOrder && typeof window.SlwLearningEngine.registerTourOrderRule === 'function') {
                    res.orderChanges.forEach(oc => {
                        const r = window.SlwLearningEngine.registerTourOrderRule(
                            oc.tourName,
                            oc.city,
                            oc.timing,
                            oc.priorityRank,
                            oc.cityStayDayIndex,
                            inqKey
                        );
                        if (r) learnedRulesCount++;
                    });
                }
            });
        }

        const dbUpdatedCount = await _pullApplyMasterDbUpdates(parsedResults, learnText, updateMasterPrices);

        // 6. Refresh UI & Active Loaded Editor State
        if (typeof renderQuotationHubCards === 'function') renderQuotationHubCards();

        const isCurrentlyLoadedInEditor = (typeof activeLoadedInqKey !== 'undefined' && activeLoadedInqKey && inqReferencesMatch(activeLoadedInqKey, inqKey));
        if (isCurrentlyLoadedInEditor || loadIntoEditor) {
            activeLoadedInqKey = docData.inq || inqKey;
            activeLoadedInqData = docData;
            const activePkgToShow = existingPkgs.find(p => typeof activeLoadedPackageId !== 'undefined' && p.id === activeLoadedPackageId) || primaryPkg;
            if (activePkgToShow && activePkgToShow.costing) {
                availableCities = JSON.parse(JSON.stringify(activePkgToShow.costing.availableCities || []));
                availableTours = JSON.parse(JSON.stringify(activePkgToShow.costing.availableTours || []));
                availableTransfers = JSON.parse(JSON.stringify(activePkgToShow.costing.availableTransfers || []));
                if (activePkgToShow.costing.pricingAdj && typeof restoreAllPricingAdjustments === 'function') {
                    restoreAllPricingAdjustments(activePkgToShow.costing.pricingAdj);
                }
            }
            if (typeof loadMultiPackagesIntoCostingOptions === 'function' && existingPkgs.length >= 1) {
                loadMultiPackagesIntoCostingOptions(existingPkgs);
            }
            if (typeof renderAll === 'function') renderAll();
            if (typeof calculate === 'function') calculate();
            if (typeof updateActiveInqBanner === 'function') updateActiveInqBanner();
            if (loadIntoEditor && typeof closeModal === 'function') {
                closeModal('quotationHubModal');
            }
        }

        const extraNotes = [];
        if (learnedRulesCount > 0) extraNotes.push(`${learnedRulesCount} AI Rule(s) Learned`);
        if (dbUpdatedCount > 0) extraNotes.push(`${dbUpdatedCount} Master DB item(s) fixed`);
        const suffix = extraNotes.length > 0 ? ` (${extraNotes.join(' • ')})` : '';
        showNotification(`✅ Synced Google Sheet edits back into ${inqKey}!${suffix}`, false, 7000);
    }

    /**
     * Render Interactive Diff Preview & Self-Learning Modal
     */
    function showSheetPullReviewModal(inqKey, docData, sheetUrl, parsedResults, targetWs = 'slw') {
        const old = document.getElementById('slwSheetPullReviewModal');
        if (old) old.remove();

        const totalPrices = parsedResults.reduce((s, r) => s + r.priceChanges.length, 0);
        const totalOrders = parsedResults.reduce((s, r) => s + r.orderChanges.length, 0);
        const totalTexts = parsedResults.reduce((s, r) => s + r.textChanges.length, 0);
        const learnableTexts = parsedResults.reduce((s, r) => s + r.textChanges.filter(t => t.oldBase && t.newBase && t.oldBase !== t.newBase).length, 0);
        const hasBaseThbChanges = parsedResults.some(r => r.priceChanges.some(p => p.kind === 'hotel_price' || p.kind === 'tour_price' || p.kind === 'transfer_price'));
        const grandTotal = totalPrices + totalOrders + totalTexts;

        const overlay = document.createElement('div');
        overlay.id = 'slwSheetPullReviewModal';
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.68);z-index:2147483646;display:flex;align-items:center;justify-content:center;padding:16px;';

        const sectionsHtml = parsedResults.map(res => {
            const pRows = res.priceChanges.map(p => `
                <div class="flex items-center justify-between gap-2 text-xs py-1 border-b border-amber-100 last:border-0">
                    <span class="font-semibold text-gray-800 truncate">💰 ${_pullEscHtml(p.label)}</span>
                    <span class="shrink-0 font-mono text-[11px]"><s class="text-gray-400 mr-1">${_pullEscHtml(p.oldVal)}</s> <b class="text-emerald-700">→ ${_pullEscHtml(p.newVal)}</b></span>
                </div>
            `).join('');

            const oRows = res.orderChanges.map(o => `
                <div class="flex items-center justify-between gap-2 text-xs py-1 border-b border-indigo-100 last:border-0">
                    <span class="font-semibold text-gray-800 truncate">📅 ${_pullEscHtml(o.tourName)}</span>
                    <span class="shrink-0 font-bold text-[11px] text-indigo-700">${o.isSequenceSwap ? `Reordered (Slot #${o.priorityRank})` : `Day ${o.fromDay} → Day ${o.toDay}`}</span>
                </div>
            `).join('');

            const tRows = res.textChanges.map(t => `
                <div class="text-xs py-1 border-b border-purple-100 last:border-0 space-y-0.5">
                    <div class="text-[10px] font-bold uppercase text-purple-700">✏️ ${_pullEscHtml(t.entityType)} Text Updated${t.city ? ` (${_pullEscHtml(t.city)})` : ''}</div>
                    <div class="text-[11px] text-gray-500 line-through truncate">${_pullEscHtml(t.oldText)}</div>
                    <div class="text-[11px] font-bold text-gray-900 truncate">→ ${_pullEscHtml(t.newText)}</div>
                </div>
            `).join('');

            const emptyNote = res.totalChangesCount === 0
                ? `<div class="text-xs text-emerald-700 font-semibold py-1"><i class="fas fa-check-circle mr-1"></i>Matches Tour Costing (Day schedule &amp; rates verified)</div>`
                : '';

            return `
                <div class="rounded-xl border border-gray-200 bg-white p-3.5 space-y-2 shadow-2xs">
                    <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-gray-100">
                        <span class="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                            <i class="fas fa-file-alt text-teal-600"></i> ${_pullEscHtml(res.packageName)}
                            <span class="text-[10px] font-normal text-gray-400">(Tab: ${_pullEscHtml(res.tabName)})</span>
                        </span>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${res.totalChangesCount > 0 ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}">
                            ${res.totalChangesCount} Change${res.totalChangesCount === 1 ? '' : 's'}
                        </span>
                    </div>
                    ${emptyNote}
                    ${pRows ? `<div class="bg-amber-50/60 rounded-lg px-2.5 py-1.5 border border-amber-200/70">${pRows}</div>` : ''}
                    ${oRows ? `<div class="bg-indigo-50/60 rounded-lg px-2.5 py-1.5 border border-indigo-200/70">${oRows}</div>` : ''}
                    ${tRows ? `<div class="bg-purple-50/60 rounded-lg px-2.5 py-1.5 border border-purple-200/70">${tRows}</div>` : ''}
                </div>
            `;
        }).join('');

        overlay.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]">
                <div class="px-5 py-4 bg-gradient-to-r from-teal-800 via-emerald-800 to-slate-900 text-white flex items-center justify-between gap-3">
                    <div class="flex items-center gap-2.5">
                        <div class="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-lg shrink-0">
                            <i class="fas fa-cloud-download-alt text-emerald-300"></i>
                        </div>
                        <div>
                            <h4 class="text-base font-extrabold">Sync Google Sheet → Tour Costing (${_pullEscHtml(inqKey)})</h4>
                            <p class="text-[11px] text-emerald-200">${grandTotal > 0 ? `Detected ${grandTotal} manual edit(s) across ${parsedResults.length} tab(s)` : 'All values & schedules read from live Google Sheet'}</p>
                        </div>
                    </div>
                    <button type="button" id="slwPullCloseBtn" class="text-white/70 hover:text-white text-xl font-bold px-1">✕</button>
                </div>

                <div class="p-4 overflow-y-auto space-y-3 bg-slate-50 flex-1">
                    ${sectionsHtml}

                    ${(learnableTexts > 0 || totalOrders > 0 || hasBaseThbChanges) ? `
                    <div class="rounded-xl border-2 border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2.5">
                        <div class="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                            <span>🧠</span> <span>AI Self-Learning &amp; Future Error Prevention</span>
                        </div>
                        ${learnableTexts > 0 ? `
                        <label class="flex items-start gap-2 cursor-pointer text-xs text-gray-800">
                            <input type="checkbox" id="slwPullChkLearnText" checked class="mt-0.5 h-4 w-4 rounded text-indigo-600">
                            <span><b>Fix Text / Spelling Permanently (${learnableTexts}):</b> Update Master DB name &amp; auto-correct this text in all future quotations.</span>
                        </label>` : ''}
                        ${totalOrders > 0 ? `
                        <label class="flex items-start gap-2 cursor-pointer text-xs text-gray-800">
                            <input type="checkbox" id="slwPullChkLearnOrder" checked class="mt-0.5 h-4 w-4 rounded text-indigo-600">
                            <span><b>Remember Day / Tour Order (${totalOrders}):</b> Teach AI Learning Engine this tour order so similar packages auto-arrange correctly next time.</span>
                        </label>` : ''}
                        ${hasBaseThbChanges ? `
                        <label class="flex items-start gap-2 cursor-pointer text-xs text-gray-700">
                            <input type="checkbox" id="slwPullChkMasterPrices" class="mt-0.5 h-4 w-4 rounded text-amber-600">
                            <span><b>Also update Master DB base THB prices:</b> Leave unchecked if this price change is only a special discount/adjustment for ${_pullEscHtml(inqKey)}.</span>
                        </label>` : ''}
                    </div>` : ''}
                </div>

                <div class="p-4 bg-white border-t border-gray-200 flex flex-wrap items-center justify-end gap-2">
                    <button type="button" id="slwPullCancelBtn" class="py-2 px-3.5 rounded-xl border border-gray-300 text-gray-700 hover:bg-gray-50 font-bold text-xs transition">
                        Cancel
                    </button>
                    <button type="button" id="slwPullApplyLoadBtn" class="py-2 px-3.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold text-xs transition flex items-center gap-1.5">
                        <i class="fas fa-calculator"></i> <span>Sync &amp; Open in Costing</span>
                    </button>
                    <button type="button" id="slwPullApplySaveBtn" class="py-2 px-4 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-extrabold text-xs shadow transition flex items-center gap-1.5">
                        <i class="fas fa-check-circle"></i> <span>Apply &amp; Update Quotation</span>
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);
        overlay.addEventListener('click', (ev) => {
            if (ev.target === overlay) overlay.remove();
        });
        overlay.querySelector('#slwPullCloseBtn')?.addEventListener('click', () => overlay.remove());
        overlay.querySelector('#slwPullCancelBtn')?.addEventListener('click', () => overlay.remove());

        const runCommit = async (andLoadEditor, triggerBtn) => {
            const learnText = Boolean(overlay.querySelector('#slwPullChkLearnText')?.checked);
            const learnOrder = Boolean(overlay.querySelector('#slwPullChkLearnOrder')?.checked);
            const updateMasterPrices = Boolean(overlay.querySelector('#slwPullChkMasterPrices')?.checked);
            if (triggerBtn) {
                triggerBtn.disabled = true;
                triggerBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> <span>Applying...</span>';
            }
            try {
                await commitPulledGoogleSheetChanges(inqKey, docData, sheetUrl, parsedResults, {
                    learnText,
                    learnOrder,
                    updateMasterPrices,
                    loadIntoEditor: andLoadEditor,
                    workspace: targetWs
                });
                overlay.remove();
            } catch (err) {
                console.error('Commit Sheet Pull error:', err);
                showNotification('⚠️ Failed applying Sheet changes: ' + err.message, true);
                if (triggerBtn) triggerBtn.disabled = false;
            }
        };

        overlay.querySelector('#slwPullApplySaveBtn')?.addEventListener('click', function () {
            runCommit(false, this);
        });
        overlay.querySelector('#slwPullApplyLoadBtn')?.addEventListener('click', function () {
            runCommit(true, this);
        });
    }

    /**
     * Public Trigger: Read Google Sheet edits and open Review & Self-Learning Modal
     */
    async function pullChangesFromGoogleSheet(inqKey = null, btnEl = null, explicitWs = null) {
        const resolvedInq = (inqKey || (typeof activeLoadedInqKey !== 'undefined' ? activeLoadedInqKey : '') || document.getElementById('quickDetailsInqInput')?.value || '').trim();
        if (!resolvedInq) {
            showNotification('⚠️ Please load or save an INQ quotation first before pulling from Google Sheets.', true);
            return;
        }
        const resolvedWs = explicitWs || ((inqKey && typeof activeLoadedInqKey !== 'undefined' && inqKey === activeLoadedInqKey && window.activeLoadedInqWorkspace) ? window.activeLoadedInqWorkspace : (inqKey ? (window.activeInqHubWorkspace || 'slw') : (typeof window.getLoadedOrActiveInqWorkspace === 'function' ? window.getLoadedOrActiveInqWorkspace() : 'slw')));
        const cfg = (typeof window.getInqHubConfig === 'function')
            ? window.getInqHubConfig(resolvedWs)
            : { id: 'slw', shortLabel: 'BP Travel', collection: 'slw_quotations', docPrefix: 'SLW_INQ_DOC_', folderName: 'BP Travel Costings', filePrefix: '', secretToken: '' };

        setSheetButtonBusy(btnEl, true, 'Reading...');
        try {
            let docData = findLocalInqDocAnyVariant(resolvedInq, cfg.id);
            if (!docData && typeof db !== 'undefined' && db) {
                for (const v of normalizeSheetInqVariants(resolvedInq)) {
                    const snap = await db.collection(cfg.collection).doc(v).get();
                    if (snap.exists) {
                        docData = snap.data();
                        try {
                            localStorage.setItem(cfg.docPrefix + v, JSON.stringify(docData));
                        } catch (e) {}
                        break;
                    }
                }
            }

            if (!docData) {
                showNotification(`⚠️ Saved quotation [${resolvedInq}] not found in ${cfg.shortLabel} Hub. Save the quotation first!`, true);
                return;
            }

            const payloadForName = buildHubDocCostingPayload(docData, resolvedInq);
            const expectedRawName = (window.SlwExcelGenerator && typeof window.SlwExcelGenerator.buildCostingDocFilename === 'function')
                ? window.SlwExcelGenerator.buildCostingDocFilename(payloadForName)
                : '';
            const expectedFileName = (cfg.filePrefix && expectedRawName && !expectedRawName.toLowerCase().startsWith(cfg.filePrefix.trim().toLowerCase()))
                ? (cfg.filePrefix + expectedRawName)
                : expectedRawName;
            let sheetUrl = docData.googleSheetUrl || findExistingGoogleSheetUrl(resolvedInq, expectedFileName, cfg.id);
            if (!sheetUrl) {
                sheetUrl = await lookupGoogleSheetUrlFromCloud(resolvedInq, cfg.id);
            }

            const webhookUrl = getGoogleSheetsWebhookUrl(cfg.id);
            showNotification(`📥 Reading manual edits from ${cfg.shortLabel} Google Sheet (${resolvedInq})...`, false, 8000);

            const response = await fetch(webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify({
                    action: 'read_sheet_data',
                    sheetUrl: sheetUrl ? stripSheetUrlHash(sheetUrl) : null,
                    inq: resolvedInq,
                    fileName: expectedFileName || null,
                    folderName: cfg.folderName,
                    secret: cfg.secretToken || null
                })
            });

            if (!response.ok) {
                throw new Error(`Google Apps Script HTTP ${response.status}`);
            }
            const data = await response.json();
            if (!data || !data.success) {
                throw new Error(data?.error || 'Could not read Google Sheet. Make sure Apps Script v5.0 is deployed.');
            }
            if (!Array.isArray(data.tabs) || data.tabs.length === 0) {
                throw new Error('Google Sheet has no readable tabs.');
            }

            const pkgsList = (Array.isArray(docData.packages) && docData.packages.length > 0)
                ? docData.packages
                : [{
                    id: docData.activePackageId || 'pkg_1',
                    packageName: docData.packageName || ('Option 01 - ' + (docData.title || 'Standard')),
                    title: docData.title,
                    cities: docData.cities,
                    summary: docData.summary,
                    rates: docData.rates || {},
                    roe: docData.roe,
                    costing: docData.costing || {},
                    itinerary: docData.itinerary || {},
                    pricingSummary: docData.pricingSummary || {}
                }];

            const syncState = findExistingGoogleSheetSyncState(resolvedInq, docData, cfg.id);
            const parsedResults = [];

            pkgsList.forEach((pkg, idx) => {
                const matchedTab = _pullMatchTabForOption(data.tabs, pkg, idx, pkgsList.length, syncState);
                if (matchedTab) {
                    const parsed = parseOptionTabChanges(matchedTab, pkg, docData);
                    if (parsed) parsedResults.push(parsed);
                }
            });

            if (parsedResults.length === 0) {
                throw new Error('No matching option tabs found inside Google Sheet.');
            }

            showSheetPullReviewModal(resolvedInq, docData, data.sheetUrl || sheetUrl, parsedResults, cfg.id);
        } catch (err) {
            console.error('Pull from Google Sheet error:', err);
            showNotification('⚠️ Pull from Sheet error: ' + err.message, true, 8000);
        } finally {
            setSheetButtonBusy(btnEl, false);
        }
    }

    window.pullChangesFromGoogleSheet = pullChangesFromGoogleSheet;
    window.parseOptionTabChanges = parseOptionTabChanges;
