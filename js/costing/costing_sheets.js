    // ══════════════════════════════════════════════════════════════
    // DYNAMIC TOUR COSTING EXCEL & GOOGLE SHEETS INTEGRATION
    // ══════════════════════════════════════════════════════════════
    const DEFAULT_GOOGLE_SHEETS_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbxt1wGx6SaS8a3fDKjO6eP05KOd3XeNHmGqraCXh2TBkKwEaWHdxsd7DpyxRqHGkKaoog/exec';
    const SLW_GOOGLE_SHEET_REGISTRY_KEY = 'SLW_GOOGLE_SHEET_REGISTRY';

    function _sheetsHubCfg(explicitWs = null) {
        const ws = explicitWs || (typeof window.getLoadedOrActiveInqWorkspace === 'function' ? window.getLoadedOrActiveInqWorkspace() : 'slw');
        if (typeof window.getInqHubConfig === 'function') {
            return window.getInqHubConfig(ws);
        }
        return {
            id: 'slw',
            label: 'Sun Leisure World (BP Travel)',
            shortLabel: 'BP Travel',
            collection: 'slw_quotations',
            indexDoc: 'quotation_index',
            indexStorageKey: 'SLW_INQ_QUOTATION_INDEX',
            legacyIndexStorageKey: 'slw_quotation_index',
            docPrefix: 'SLW_INQ_DOC_',
            sheetRegistryKey: SLW_GOOGLE_SHEET_REGISTRY_KEY,
            folderName: 'BP Travel Costings',
            filePrefix: '',
            webhookUrl: localStorage.getItem('bp_sheets_webhook_url') || DEFAULT_GOOGLE_SHEETS_WEBHOOK_URL,
            secretToken: ''
        };
    }

    function getGoogleSheetsWebhookUrl(explicitWs = null) {
        const cfg = _sheetsHubCfg(explicitWs);
        if (cfg.id === 'travanora') {
            const tnUrl = String(cfg.webhookUrl || '').trim();
            if (!tnUrl) {
                throw new Error('TravaNora Google Apps Script URL is not configured yet! Ask Admin to deploy google_apps_script_travanora.js under travanoratravel@gmail.com and paste the Web App URL in Admin Dashboard → TravaNora INQ Hub Settings.');
            }
            return tnUrl;
        }
        return localStorage.getItem('bp_sheets_webhook_url') || DEFAULT_GOOGLE_SHEETS_WEBHOOK_URL;
    }

    function buildTravaNoraMasterIndexMeta(payload, docData = null) {
        const rates = payload?.rates || docData?.rates || {};
        const userName = sessionStorage.getItem('slw_user_v3') || localStorage.getItem('slw_user_v3') || '';
        return {
            clientName: payload?.clientName || docData?.clientName || document.getElementById('saveQuotationClientInput')?.value?.trim() || '',
            title: payload?.title || docData?.title || '',
            paxText: payload?.paxText || docData?.paxText || '',
            travelPeriod: payload?.monthDate || docData?.travelMonthDate || '',
            rate3: rates.p3 || '',
            rateMix: rates.pMix || '',
            rate4: rates.p4 || '',
            updatedBy: userName
        };
    }

    function formatWorkspaceSheetFileName(baseName, cfg) {
        const clean = String(baseName || '').trim();
        if (!clean || !cfg?.filePrefix) return clean;
        return clean.toLowerCase().startsWith(cfg.filePrefix.trim().toLowerCase()) ? clean : (cfg.filePrefix + clean);
    }

    function isElementActuallyOpen(el) {
        if (!el) return false;
        if (el.classList && el.classList.contains('hidden')) return false;
        if (el.style && el.style.display === 'none') return false;
        try {
            return window.getComputedStyle(el).display !== 'none';
        } catch(e) {
            return true;
        }
    }

    function normalizeSheetInqVariants(rawInq) {
        const cleaned = String(rawInq || '').trim().toUpperCase().replace(/\s*-\s*/g, '-').replace(/\s+/g, '-').replace(/-+/g, '-');
        const set = new Set();
        if (cleaned) set.add(cleaned);
        const digitsMatch = cleaned.match(/\d+/);
        if (digitsMatch) {
            const fullDigits = digitsMatch[0];
            set.add(fullDigits);
            set.add('INQ-' + fullDigits);
            const noZero = fullDigits.replace(/^0+/, '');
            if (noZero && noZero.length >= 3) {
                set.add(noZero);
                set.add('INQ-' + noZero);
            }
        }
        return Array.from(set);
    }

    function inqReferencesMatch(a, b) {
        if (!a || !b) return false;
        const varsA = normalizeSheetInqVariants(a);
        const varsB = new Set(normalizeSheetInqVariants(b));
        return varsA.some(v => varsB.has(v));
    }

    function stripSheetUrlHash(url) {
        if (!url) return null;
        return String(url).split('#')[0].trim() || null;
    }

    function readSheetRegistry(explicitWs = null) {
        const cfg = _sheetsHubCfg(explicitWs);
        try {
            const raw = localStorage.getItem(cfg.sheetRegistryKey);
            const parsed = raw ? JSON.parse(raw) : null;
            return {
                byInq: (parsed && typeof parsed.byInq === 'object' && parsed.byInq) ? parsed.byInq : {},
                byFileName: (parsed && typeof parsed.byFileName === 'object' && parsed.byFileName) ? parsed.byFileName : {},
                syncByInq: (parsed && typeof parsed.syncByInq === 'object' && parsed.syncByInq) ? parsed.syncByInq : {}
            };
        } catch(e) {
            return { byInq: {}, byFileName: {}, syncByInq: {} };
        }
    }

    function rememberGoogleSheetUrl(inqRef, fileName, sheetUrl, syncState = null, explicitWs = null) {
        const cfg = _sheetsHubCfg(explicitWs);
        const cleanUrl = stripSheetUrlHash(sheetUrl);
        if (!cleanUrl && !syncState) return;
        try {
            const reg = readSheetRegistry(cfg.id);
            const variants = normalizeSheetInqVariants(inqRef);
            if (cleanUrl) {
                variants.forEach(k => {
                    reg.byInq[k] = cleanUrl;
                });
                if (fileName) {
                    const fKey = String(fileName).trim().toLowerCase();
                    if (fKey) reg.byFileName[fKey] = cleanUrl;
                }
            }
            if (syncState && typeof syncState === 'object') {
                variants.forEach(k => {
                    reg.syncByInq[k] = syncState;
                });
            }
            localStorage.setItem(cfg.sheetRegistryKey, JSON.stringify(reg));
        } catch(e) {}
    }

    // ── SMART PER-OPTION FINGERPRINT & DELTA SYNC ENGINE ──
    function _slwToNum(val, fallback = 0) {
        if (val === null || val === undefined || val === '') return fallback;
        const n = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, '').trim());
        return Number.isFinite(n) ? (Math.round(n * 100) / 100) : fallback;
    }

    function _slwToLkrInt(val) {
        if (val === null || val === undefined || val === '') return 0;
        const cleaned = typeof cleanLkrNumber === 'function'
            ? cleanLkrNumber(String(val))
            : String(val).replace(/[^0-9.]/g, '');
        const digits = String(cleaned || '').replace(/,/g, '').trim();
        const n = parseFloat(digits);
        return Number.isFinite(n) ? Math.round(n) : 0;
    }

    function _slwCanonicalizeValue(val) {
        if (val === null || val === undefined) return null;
        if (typeof val === 'boolean') return val;
        if (typeof val === 'number') return Number.isFinite(val) ? (Math.round(val * 100) / 100) : 0;
        if (typeof val === 'string') {
            const trimmed = val.trim();
            if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
                return Math.round(parseFloat(trimmed) * 100) / 100;
            }
            return trimmed.replace(/\s+/g, ' ');
        }
        if (Array.isArray(val)) {
            return val.map(_slwCanonicalizeValue);
        }
        if (typeof val === 'object') {
            const sorted = {};
            Object.keys(val).sort().forEach(k => {
                if (k === 'updatedAt' || k === 'createdAt' || k === '_excelTabLabel') return;
                const v = val[k];
                if (v !== undefined) {
                    sorted[k] = _slwCanonicalizeValue(v);
                }
            });
            return sorted;
        }
        return String(val);
    }

    function _slwHashStringHex(str) {
        let h1 = 0x811c9dc5;
        let h2 = 0x01000193;
        for (let i = 0; i < str.length; i++) {
            const ch = str.charCodeAt(i);
            h1 ^= ch;
            h1 = Math.imul(h1, 0x01000193);
            h2 ^= (ch + (i & 0xff));
            h2 = Math.imul(h2, 0x85ebca6b);
        }
        const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
        const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
        return 'fp_' + hex1 + hex2;
    }

    function computeCostingOptionFingerprint(optOrPkg, parentContext = null) {
        const opt = optOrPkg || {};
        const parent = parentContext || {};
        const optCosting = opt.costing || {};
        const parentCosting = parent.costing || {};

        const rawCities = Array.isArray(optCosting.availableCities) ? optCosting.availableCities
            : (Array.isArray(opt.availableCities) ? opt.availableCities
                : (Array.isArray(opt.cities) ? opt.cities
                    : (Array.isArray(parentCosting.availableCities) ? parentCosting.availableCities
                        : (Array.isArray(parent.cities) ? parent.cities : []))));
        const rawTours = Array.isArray(optCosting.availableTours) ? optCosting.availableTours
            : (Array.isArray(opt.availableTours) ? opt.availableTours
                : (Array.isArray(opt.tours) ? opt.tours
                    : (Array.isArray(parentCosting.availableTours) ? parentCosting.availableTours
                        : (Array.isArray(parent.tours) ? parent.tours : []))));
        const rawTransfers = Array.isArray(optCosting.availableTransfers) ? optCosting.availableTransfers
            : (Array.isArray(opt.availableTransfers) ? opt.availableTransfers
                : (Array.isArray(opt.transfers) ? opt.transfers
                    : (Array.isArray(parentCosting.availableTransfers) ? parentCosting.availableTransfers
                        : (Array.isArray(parent.transfers) ? parent.transfers : []))));

        const selectedCities = rawCities.filter(c => c && c.selected !== false).map(c => _slwCanonicalizeValue(c));
        const selectedTours = rawTours.filter(t => t && t.selected !== false).map(t => _slwCanonicalizeValue(t));
        const selectedTransfers = rawTransfers.filter(t => t && t.selected !== false).map(t => _slwCanonicalizeValue(t));

        const adj = optCosting.pricingAdj || opt.pricingAdj || parentCosting.pricingAdj || parent.pricingAdj || {};
        const adjS = adj.settings || {};
        const cards = adj.cardMarkups || {};
        const sum = opt.pricingSummary || parent.pricingSummary || {};
        const rates = opt.rates || optCosting.rates || parent.rates || {};

        const transferPax = _slwToNum(opt.transferPax ?? optCosting.transferPax ?? adjS.numPeopleTransfer ?? opt.pax ?? parent.transferPax ?? parent.pax, 2);
        const hotelDivisor = _slwToNum(opt.hotelDivisor ?? optCosting.hotelDivisor ?? adjS.numPeopleHotel ?? parent.hotelDivisor, 2);
        const roe = _slwToNum(opt.roe ?? adjS.lkrRate ?? parent.roe, 10.8);
        const defMarkup = _slwToNum(adjS.markup ?? opt.markup3 ?? parent.markup3, 18);
        const m3 = _slwToNum(opt.markup3 ?? cards['3star']?.adult?.pct ?? defMarkup, defMarkup);
        const mMix = _slwToNum(opt.markupMix ?? cards['mix']?.adult?.pct ?? defMarkup, defMarkup);
        const m4 = _slwToNum(opt.markup4 ?? cards['4star']?.adult?.pct ?? defMarkup, defMarkup);

        const isTpl = Boolean(opt.isTplActive ?? optCosting.isTplActive ?? adjS.isTplActive ?? parent.isTplActive ?? false);
        const tplTuple = isTpl ? [
            _slwToNum(opt.tplRoomsCount ?? optCosting.tplRoomsCount ?? adjS.tplRoomsCount ?? parent.tplRoomsCount, 1),
            _slwToNum(opt.totalRoomsCount ?? optCosting.totalRoomsCount ?? adjS.totalRoomsCount ?? parent.totalRoomsCount, 1),
            _slwToNum(opt.tplRate3 ?? optCosting.tplRate3 ?? adjS.tplRate3 ?? parent.tplRate3, 800),
            _slwToNum(opt.tplRate4 ?? optCosting.tplRate4 ?? adjS.tplRate4 ?? parent.tplRate4, 1000),
            _slwToNum(opt.tplRate5 ?? optCosting.tplRate5 ?? adjS.tplRate5 ?? parent.tplRate5, 1200)
        ] : null;

        const incExtra = Boolean(opt.includeChildExtraBed ?? optCosting.includeChildExtraBed ?? adjS.includeChildExtraBed ?? sum.includeChildExtraBed ?? parent.includeChildExtraBed ?? false);
        const incShare = Boolean(opt.includeChildSharingBed ?? optCosting.includeChildSharingBed ?? adjS.includeChildSharingBed ?? sum.includeChildSharingBed ?? parent.includeChildSharingBed ?? false);
        const hasMix = resolveSheetMixActive(
            { hasMix: optCosting.hasMix ?? opt.hasMix ?? (typeof sum.hasMix === 'boolean' ? sum.hasMix : undefined) },
            rates,
            rawCities
        );

        const canonicalPayload = {
            sheetFmtVer: 2,
            cities: selectedCities,
            tours: selectedTours,
            transfers: selectedTransfers,
            pax: [transferPax, hotelDivisor],
            roe: roe,
            markups: [m3, mMix, m4],
            extras: [
                _slwToNum(adjS.guidePricePerDay, 0), _slwToNum(adjS.guideDays, 0),
                _slwToNum(adjS.waterPricePerDay, 0), _slwToNum(adjS.waterDays, 0),
                _slwToNum(adjS.mealPricePerDay, 0), _slwToNum(adjS.mealDays, 0),
                _slwToNum(adjS.adultManualMarkup, 0),
                _slwToNum(adjS.childExtraBedManualMarkup, 0),
                _slwToNum(adjS.childSharingManualMarkup, 0)
            ],
            tpl: tplTuple,
            childBeds: [incExtra, incShare],
            hasMix: hasMix,
            overrides: _slwCanonicalizeValue(adj.customFinalPriceOverrides || {}),
            rates: {
                p3: _slwToLkrInt(rates.p3 || sum.prices3Star?.adult),
                pMix: hasMix ? _slwToLkrInt(rates.pMix || sum.pricesMix?.adult) : 0,
                p4: _slwToLkrInt(rates.p4 || sum.prices4Star?.adult),
                cExtra3: incExtra ? _slwToLkrInt(rates.childExtra3 || rates.p3ChildExtra || sum.prices3Star?.childExtra) : 0,
                cShare3: incShare ? _slwToLkrInt(rates.childShare3 || rates.p3ChildShare || sum.prices3Star?.childShare) : 0,
                cExtraMix: (hasMix && incExtra) ? _slwToLkrInt(rates.childExtraMix || rates.pMixChildExtra || sum.pricesMix?.childExtra) : 0,
                cShareMix: (hasMix && incShare) ? _slwToLkrInt(rates.childShareMix || rates.pMixChildShare || sum.pricesMix?.childShare) : 0,
                cExtra4: incExtra ? _slwToLkrInt(rates.childExtra4 || rates.p4ChildExtra || sum.prices4Star?.childExtra) : 0,
                cShare4: incShare ? _slwToLkrInt(rates.childShare4 || rates.p4ChildShare || sum.prices4Star?.childShare) : 0
            }
        };

        return _slwHashStringHex(JSON.stringify(canonicalPayload));
    }

    function buildSheetSyncBaselineFromPackages(packagesList, parentDoc = null, sheetUrl = null) {
        const cleanUrl = stripSheetUrlHash(sheetUrl || parentDoc?.googleSheetUrl);
        const nowIso = new Date().toISOString();
        let normList = [];
        if (Array.isArray(packagesList) && packagesList.length >= 1) {
            normList = packagesList.map((pkg, idx) => ({
                slotIndex: idx,
                optionId: String(pkg.id || ('opt_' + (idx + 1))),
                packageName: String(pkg.packageName || (`Option ${String(idx + 1).padStart(2, '0')}`)).trim(),
                hash: computeCostingOptionFingerprint(pkg, parentDoc),
                tabName: String(pkg.packageName || (`Option ${String(idx + 1).padStart(2, '0')}`)).trim(),
                gid: null,
                syncedAt: nowIso
            }));
        } else if (parentDoc) {
            const pName = String(parentDoc.packageName || parentDoc.title || 'Option 01 - Standard').trim();
            normList = [{
                slotIndex: 0,
                optionId: String(parentDoc.activePackageId || parentDoc.activeOptionId || 'opt_1'),
                packageName: pName,
                hash: computeCostingOptionFingerprint(parentDoc, parentDoc),
                tabName: pName,
                gid: null,
                syncedAt: nowIso
            }];
        }
        return {
            sheetUrl: cleanUrl || null,
            updatedAt: nowIso,
            options: normList
        };
    }

    function findExistingGoogleSheetSyncState(inqRef, docData = null, explicitWs = null) {
        const cfg = _sheetsHubCfg(explicitWs);
        if (docData && docData.googleSheetSyncState && Array.isArray(docData.googleSheetSyncState.options)) {
            return docData.googleSheetSyncState;
        }
        if (typeof activeLoadedInqData !== 'undefined' && activeLoadedInqData && activeLoadedInqData.googleSheetSyncState && (window.activeLoadedInqWorkspace || 'slw') === cfg.id) {
            if (!inqRef || inqReferencesMatch(activeLoadedInqData.inq, inqRef)) {
                return activeLoadedInqData.googleSheetSyncState;
            }
        }
        const variants = normalizeSheetInqVariants(inqRef);
        const docPrefix = cfg.docPrefix;
        for (const v of variants) {
            try {
                const raw = localStorage.getItem(docPrefix + v);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && parsed.googleSheetSyncState && Array.isArray(parsed.googleSheetSyncState.options)) {
                        return parsed.googleSheetSyncState;
                    }
                }
            } catch(e) {}
        }
        const reg = readSheetRegistry(cfg.id);
        for (const v of variants) {
            if (reg.syncByInq && reg.syncByInq[v] && Array.isArray(reg.syncByInq[v].options)) {
                return reg.syncByInq[v];
            }
        }
        return null;
    }

    function _slwNormOptLabel(name) {
        return String(name || '').trim().toLowerCase().replace(/^(updated|new)\s*-\s*/i, '').replace(/\s+/g, ' ');
    }

    function _slwBuildUpdatedTabName(rawOptName) {
        const cleanBase = String(rawOptName || 'Option').trim().replace(/^(updated|new)(\s*\(\d+\))?\s*-\s*/i, '').trim() || 'Option';
        return 'Updated - ' + cleanBase;
    }

    function _slwMatchLiveTabByName(liveTabs, candidateNames) {
        if (!Array.isArray(liveTabs) || liveTabs.length === 0) return null;
        const normCandidates = [];
        (candidateNames || []).forEach(raw => {
            const n = _slwNormOptLabel(raw).replace(/\s*\(\d+\)\s*$/, '').trim();
            if (n) {
                normCandidates.push(n);
                if (n.length > 31) normCandidates.push(n.substring(0, 31).trim());
            }
        });
        for (let i = liveTabs.length - 1; i >= 0; i--) {
            const tab = liveTabs[i];
            const tNorm = _slwNormOptLabel(tab?.tabName || '').replace(/\s*\(\d+\)\s*$/, '').trim();
            if (!tNorm) continue;
            for (const c of normCandidates) {
                if (tNorm === c || (tNorm.length >= 25 && c.startsWith(tNorm))) {
                    return tab;
                }
            }
        }
        return null;
    }

    function findLiveTabForSyncedOption(prevEntry, liveTabs, fallbackPackageName = '') {
        if (!Array.isArray(liveTabs)) return null;
        if (prevEntry && prevEntry.gid !== null && prevEntry.gid !== undefined && prevEntry.gid !== '') {
            const targetGid = Number(prevEntry.gid);
            const exactByGid = liveTabs.find(t => t && Number(t.gid) === targetGid);
            return exactByGid || null;
        }
        return _slwMatchLiveTabByName(liveTabs, [prevEntry?.tabName, prevEntry?.packageName, fallbackPackageName]);
    }

    async function inspectLiveGoogleSheetTabs(inqKey, sheetUrl, expectedFileName = '', explicitWs = null) {
        const cfg = _sheetsHubCfg(explicitWs);
        let webhookUrl = '';
        try {
            webhookUrl = getGoogleSheetsWebhookUrl(cfg.id);
        } catch (eUrl) {
            return null;
        }
        if (!webhookUrl) return null;
        try {
            const response = await fetch(webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify({
                    action: 'inspect_sheet',
                    sheetUrl: stripSheetUrlHash(sheetUrl),
                    inq: inqKey || null,
                    fileName: expectedFileName || null,
                    folderName: cfg.folderName,
                    secret: cfg.secretToken || null
                })
            });
            if (!response.ok) return null;
            const data = await response.json();
            if (!data || !data.success) return null;
            return {
                exists: Boolean(data.exists),
                fileId: data.fileId || null,
                sheetUrl: data.sheetUrl ? stripSheetUrlHash(data.sheetUrl) : null,
                tabs: Array.isArray(data.tabs) ? data.tabs : []
            };
        } catch (err) {
            console.warn('Live Google Sheet tab inspection skipped:', err);
            return null;
        }
    }

    function computeSheetSyncPlan(payload, existingSyncState, hasExistingSheetUrl, forceAll = false, liveInspection = null, selectedOptionIds = null) {
        const rawPackages = (Array.isArray(payload.packages) && payload.packages.length >= 1)
            ? payload.packages
            : [{
                id: payload.activeOptionId || payload.activePackageId || 'opt_1',
                packageName: payload.packageName || payload.title || 'Option 01 - Standard',
                title: payload.title,
                pax: payload.pax,
                transferPax: payload.transferPax,
                hotelDivisor: payload.hotelDivisor,
                paxText: payload.paxText,
                roe: payload.roe,
                hasMix: payload.hasMix,
                hasChildPrices: payload.hasChildPrices,
                includeChildExtraBed: payload.includeChildExtraBed,
                includeChildSharingBed: payload.includeChildSharingBed,
                isTplActive: payload.isTplActive,
                tplRoomsCount: payload.tplRoomsCount,
                totalRoomsCount: payload.totalRoomsCount,
                tplRate3: payload.tplRate3,
                tplRate4: payload.tplRate4,
                tplRate5: payload.tplRate5,
                markup3: payload.markup3,
                markupMix: payload.markupMix,
                markup4: payload.markup4,
                childExtraLabel: payload.childExtraLabel,
                childShareLabel: payload.childShareLabel,
                costing: {
                    hasMix: payload.hasMix,
                    availableCities: payload.cities || [],
                    availableTours: payload.tours || [],
                    availableTransfers: payload.transfers || [],
                    pricingAdj: payload.pricingAdj || null
                },
                rates: payload.rates || {}
            }];

        const normalizedOpts = rawPackages.map((pkg, idx) => {
            const fallbackLabel = rawPackages.length === 1 && !pkg.packageName
                ? (payload.title || 'Option 01 - Standard')
                : (`Option ${String(idx + 1).padStart(2, '0')}`);
            const pkgName = String(pkg.packageName || fallbackLabel).trim();
            return {
                slotIndex: idx,
                optionId: String(pkg.id || ('opt_' + (idx + 1))),
                packageName: pkgName,
                hash: computeCostingOptionFingerprint(pkg, payload),
                pkg: pkg
            };
        });

        const sheetWasTrashed = Boolean(hasExistingSheetUrl && liveInspection && liveInspection.exists === false);
        const effectiveHasSheet = Boolean(hasExistingSheetUrl && !sheetWasTrashed);
        const hasLiveTabs = Boolean(effectiveHasSheet && liveInspection && liveInspection.exists === true && Array.isArray(liveInspection.tabs));
        const liveTabs = hasLiveTabs ? liveInspection.tabs : null;

        // Case 1: Brand new Google Sheet (or previous Google Sheet file was trashed in Drive)
        if (!effectiveHasSheet) {
            const allNew = normalizedOpts.map(o => ({
                ...o,
                status: 'new',
                desiredTabName: o.packageName,
                prevEntry: null
            }));
            return {
                allOptions: allNew,
                toSync: allNew,
                unchanged: [],
                hasExistingSheetUrl: false,
                sheetWasTrashed: sheetWasTrashed,
                liveVerified: Boolean(liveInspection),
                isUpToDate: false,
                legacyCheckExistingTabs: false
            };
        }

        // Case 2: Explicit Force Re-generate All Tabs
        if (forceAll) {
            const allForced = normalizedOpts.map(o => ({
                ...o,
                status: 'modified',
                desiredTabName: _slwBuildUpdatedTabName(o.packageName),
                prevEntry: null
            }));
            return {
                allOptions: allForced,
                toSync: allForced,
                unchanged: [],
                hasExistingSheetUrl: true,
                sheetWasTrashed: false,
                liveVerified: hasLiveTabs,
                isUpToDate: false,
                legacyCheckExistingTabs: false
            };
        }

        const prevList = (existingSyncState && Array.isArray(existingSyncState.options)) ? existingSyncState.options : [];
        let evaluated = [];
        let legacyCheckExistingTabs = false;

        // Case 3: Legacy INQ that already had a Google Sheet URL before per-option tracking existed
        if (prevList.length === 0) {
            if (hasLiveTabs) {
                evaluated = normalizedOpts.map((opt, idx) => {
                    let matchedLive = _slwMatchLiveTabByName(liveTabs, [opt.packageName]);
                    if (!matchedLive && idx === 0 && normalizedOpts.length > 1 && liveTabs.length === 1) {
                        matchedLive = liveTabs[0];
                    }
                    if (matchedLive) {
                        return {
                            ...opt,
                            status: 'unchanged',
                            desiredTabName: matchedLive.tabName || opt.packageName,
                            prevEntry: {
                                slotIndex: idx,
                                optionId: opt.optionId,
                                packageName: opt.packageName,
                                hash: opt.hash,
                                tabName: matchedLive.tabName,
                                gid: matchedLive.gid,
                                syncedAt: new Date().toISOString()
                            }
                        };
                    }
                    return {
                        ...opt,
                        status: 'new',
                        desiredTabName: opt.packageName,
                        prevEntry: null
                    };
                });
            } else {
                legacyCheckExistingTabs = true;
                evaluated = normalizedOpts.map(o => ({
                    ...o,
                    status: 'new',
                    desiredTabName: o.packageName,
                    prevEntry: null
                }));
            }
        } else {
            // Case 4: Smart Per-Option Delta Matching (ID -> Normalized Name -> Single-to-Multi Slot 0)
            const claimedPrevIdx = new Set();
            const matchedPrevBySlot = new Array(normalizedOpts.length).fill(null);

            // Pass 1: Match by exact optionId
            normalizedOpts.forEach((opt, i) => {
                const foundIdx = prevList.findIndex((p, pIdx) => !claimedPrevIdx.has(pIdx) && p.optionId && opt.optionId && p.optionId === opt.optionId);
                if (foundIdx !== -1) {
                    claimedPrevIdx.add(foundIdx);
                    matchedPrevBySlot[i] = prevList[foundIdx];
                }
            });

            // Pass 2: Match by normalized packageName
            normalizedOpts.forEach((opt, i) => {
                if (matchedPrevBySlot[i]) return;
                const normTarget = _slwNormOptLabel(opt.packageName);
                if (!normTarget) return;
                const foundIdx = prevList.findIndex((p, pIdx) => !claimedPrevIdx.has(pIdx) && _slwNormOptLabel(p.packageName) === normTarget);
                if (foundIdx !== -1) {
                    claimedPrevIdx.add(foundIdx);
                    matchedPrevBySlot[i] = prevList[foundIdx];
                }
            });

            // Pass 3: Single-option INQ upgraded to Multi-option INQ (Option 01 at slot 0)
            if (!matchedPrevBySlot[0] && prevList.length === 1 && !claimedPrevIdx.has(0)) {
                claimedPrevIdx.add(0);
                matchedPrevBySlot[0] = prevList[0];
            }

            evaluated = normalizedOpts.map((opt, i) => {
                const prev = matchedPrevBySlot[i];
                if (prev) {
                    // Reconcile against live Google Sheet tabs: detect tabs manually deleted inside Google Sheets!
                    if (hasLiveTabs) {
                        const liveTab = findLiveTabForSyncedOption(prev, liveTabs, opt.packageName);
                        if (!liveTab) {
                            return {
                                ...opt,
                                status: 'deleted_in_sheet',
                                desiredTabName: opt.packageName,
                                prevEntry: null
                            };
                        }
                        const refreshedPrev = {
                            ...prev,
                            tabName: liveTab.tabName || prev.tabName,
                            gid: liveTab.gid
                        };
                        if (prev.hash === opt.hash) {
                            return {
                                ...opt,
                                status: 'unchanged',
                                desiredTabName: refreshedPrev.tabName || opt.packageName,
                                prevEntry: refreshedPrev
                            };
                        }
                        return {
                            ...opt,
                            status: 'modified',
                            desiredTabName: _slwBuildUpdatedTabName(opt.packageName),
                            prevEntry: refreshedPrev
                        };
                    }

                    if (prev.hash === opt.hash) {
                        return {
                            ...opt,
                            status: 'unchanged',
                            desiredTabName: prev.tabName || opt.packageName,
                            prevEntry: prev
                        };
                    }
                    return {
                        ...opt,
                        status: 'modified',
                        desiredTabName: _slwBuildUpdatedTabName(opt.packageName),
                        prevEntry: prev
                    };
                }
                return {
                    ...opt,
                    status: 'new',
                    desiredTabName: opt.packageName,
                    prevEntry: null
                };
            });
        }

        // Optional manual per-option selection from Sheet Dialog checkboxes
        if (Array.isArray(selectedOptionIds) && selectedOptionIds.length > 0) {
            const selectedSet = new Set(selectedOptionIds.map(String));
            evaluated = evaluated.map(item => {
                if (selectedSet.has(String(item.optionId))) {
                    if (item.status === 'unchanged') {
                        return {
                            ...item,
                            status: 'modified',
                            desiredTabName: _slwBuildUpdatedTabName(item.packageName)
                        };
                    }
                    return item;
                }
                return {
                    ...item,
                    status: 'unchanged'
                };
            });
            legacyCheckExistingTabs = false;
        }

        const toSync = evaluated.filter(e => e.status !== 'unchanged');
        const unchanged = evaluated.filter(e => e.status === 'unchanged');

        return {
            allOptions: evaluated,
            toSync: toSync,
            unchanged: unchanged,
            hasExistingSheetUrl: true,
            sheetWasTrashed: false,
            liveVerified: hasLiveTabs,
            isUpToDate: toSync.length === 0,
            legacyCheckExistingTabs: legacyCheckExistingTabs
        };
    }

    function buildNextSyncStateAfterExport(syncPlan, exportResult, cleanSheetUrl) {
        const nowIso = new Date().toISOString();
        const syncedTabsFromServer = Array.isArray(exportResult?.syncedTabs) ? exportResult.syncedTabs : [];
        const addedNamesFromServer = Array.isArray(exportResult?.addedTabNames) ? exportResult.addedTabNames : [];

        let syncCursor = 0;
        const nextOptions = [];
        syncPlan.allOptions.forEach(item => {
            if (item.status === 'unchanged') {
                // Keep prior synced entry untouched (preserve prior hash if user unchecked a modified option!)
                // If prevEntry is null (user unchecked a brand-new/deleted option), omit so it stays pending next time.
                if (item.prevEntry) {
                    nextOptions.push({
                        slotIndex: item.slotIndex,
                        optionId: item.optionId,
                        packageName: item.packageName,
                        hash: item.prevEntry.hash || item.hash,
                        tabName: item.prevEntry.tabName || item.packageName,
                        gid: item.prevEntry.gid ?? null,
                        syncedAt: item.prevEntry.syncedAt || nowIso
                    });
                }
                return;
            }
            const serverEntry = syncedTabsFromServer[syncCursor] || null;
            const resolvedTabName = serverEntry?.tabName || addedNamesFromServer[syncCursor] || item.desiredTabName || item.packageName;
            const resolvedGid = serverEntry?.gid ?? null;
            syncCursor++;
            nextOptions.push({
                slotIndex: item.slotIndex,
                optionId: item.optionId,
                packageName: item.packageName,
                hash: item.hash,
                tabName: resolvedTabName,
                gid: resolvedGid,
                syncedAt: nowIso
            });
        });

        return {
            sheetUrl: cleanSheetUrl,
            updatedAt: nowIso,
            options: nextOptions
        };
    }

    window.slwComputeCostingOptionFingerprint = computeCostingOptionFingerprint;
    window.slwBuildSheetSyncBaselineFromPackages = buildSheetSyncBaselineFromPackages;
    window.slwFindExistingGoogleSheetSyncState = findExistingGoogleSheetSyncState;

    function findExistingGoogleSheetUrl(inqRef, expectedFileName = '', explicitWs = null) {
        const cfg = _sheetsHubCfg(explicitWs);
        if (typeof activeLoadedInqData !== 'undefined' && activeLoadedInqData && activeLoadedInqData.googleSheetUrl && (window.activeLoadedInqWorkspace || 'slw') === cfg.id) {
            if (!inqRef || inqReferencesMatch(activeLoadedInqData.inq, inqRef)) {
                return stripSheetUrlHash(activeLoadedInqData.googleSheetUrl);
            }
        }
        const variants = normalizeSheetInqVariants(inqRef);
        const variantSet = new Set(variants);

        if (variants.length > 0 && typeof inqQuotationIndex !== 'undefined' && Array.isArray(inqQuotationIndex) && (window.activeInqHubWorkspace || 'slw') === cfg.id) {
            const foundIdx = inqQuotationIndex.find(item => item && item.googleSheetUrl && normalizeSheetInqVariants(item.inq).some(v => variantSet.has(v)));
            if (foundIdx && foundIdx.googleSheetUrl) {
                return stripSheetUrlHash(foundIdx.googleSheetUrl);
            }
        }

        const docPrefix = cfg.docPrefix;
        for (const v of variants) {
            try {
                const raw = localStorage.getItem(docPrefix + v);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && parsed.googleSheetUrl) {
                        return stripSheetUrlHash(parsed.googleSheetUrl);
                    }
                }
            } catch(e) {}
        }

        const reg = readSheetRegistry(cfg.id);
        for (const v of variants) {
            if (reg.byInq[v]) return stripSheetUrlHash(reg.byInq[v]);
        }
        if (expectedFileName) {
            const fKey = String(expectedFileName).trim().toLowerCase();
            if (fKey && reg.byFileName[fKey]) return stripSheetUrlHash(reg.byFileName[fKey]);
        }
        return null;
    }

    window.slwFindExistingGoogleSheetUrl = findExistingGoogleSheetUrl;
    window.slwRememberGoogleSheetUrl = rememberGoogleSheetUrl;
    window.slwNormalizeSheetInqVariants = normalizeSheetInqVariants;

    async function lookupGoogleSheetUrlFromCloud(inqRef, explicitWs = null) {
        const cfg = _sheetsHubCfg(explicitWs);
        if (typeof db === 'undefined' || !db || !inqRef) return null;
        const variants = normalizeSheetInqVariants(inqRef);
        for (const v of variants) {
            try {
                const snap = await db.collection(cfg.collection).doc(v).get();
                if (snap.exists) {
                    const d = snap.data();
                    if (d && d.googleSheetUrl) {
                        rememberGoogleSheetUrl(v, null, d.googleSheetUrl, d.googleSheetSyncState || null, cfg.id);
                        return stripSheetUrlHash(d.googleSheetUrl);
                    }
                }
            } catch(e) {}
        }
        return null;
    }

    function resolveSheetMixActive(costingObj, ratesObj, citiesList) {
        const activeCities = (Array.isArray(citiesList) ? citiesList : []).filter(c => c && c.selected !== false);
        const citiesSupportMix = activeCities.length > 0 && (
            activeCities.some(c => Boolean(c.isSplit)) ||
            (activeCities.length > 1 && new Set(activeCities.map(c => c.mixPref).filter(p => p && p !== 'none')).size > 1)
        ) && !activeCities.some(c => !c.isSplit && c.mixPref === 'none') && activeCities.every(c => {
            if (c.isSplit) return true;
            if (c.mixPref === '3') return Boolean(c.hotel3Name);
            if (c.mixPref === '4') return Boolean(c.hotel4Name);
            if (c.mixPref === '5') return Boolean(c.hotel5Name);
            return false;
        });

        // If cities are defined and don't genuinely configure a Mix option, never show Mix column
        if (activeCities.length > 0 && !citiesSupportMix) {
            return false;
        }
        if (typeof costingObj?.hasMix === 'boolean') {
            return costingObj.hasMix;
        }
        if (citiesSupportMix) {
            return true;
        }
        return Boolean(ratesObj && ratesObj.pMix && cleanLkrNumber(ratesObj.pMix) !== '0' && cleanLkrNumber(ratesObj.pMix) !== '');
    }

    function getCurrentCostingExcelPayload() {
        calculate();
        const transferPax = Math.max(1, Number(document.getElementById('num_people_transfer')?.value) || 2);
        const hotelDivisor = Math.max(1, Number(document.getElementById('num_people_hotel')?.value) || 2);
        const rawPax = transferPax;
        
        const isSaveModalOpen = isElementActuallyOpen(document.getElementById('saveQuotationModal'));
        const isExportModalOpen = isElementActuallyOpen(document.getElementById('itineraryExportModal'));

        const quickPaxEl = document.getElementById('quickDetailsPaxInput');
        const savePaxEl = document.getElementById('saveQuotationPaxInput');
        const expPaxEl = document.getElementById('exportItineraryPax');
        let paxText = (isSaveModalOpen ? savePaxEl?.value : (quickPaxEl?.value || (isExportModalOpen ? expPaxEl?.value : '') || expPaxEl?.value || savePaxEl?.value) || '').trim();
        if (!paxText) {
            paxText = String(transferPax).padStart(2, '0') + ' Pax';
        }

        const isNewInqModalMode = isSaveModalOpen && Boolean(document.getElementById('savePackageModeNewInq')?.checked);
        const saveInqEl = document.getElementById('saveQuotationInqInput');
        const saveNewInqEl = document.getElementById('saveQuotationNewInqInput');
        const quickInqEl = document.getElementById('quickDetailsInqInput');
        const expInqEl = document.getElementById('exportItineraryInq');
        const loadedInqRef = (typeof activeLoadedInqKey !== 'undefined' && activeLoadedInqKey) ? activeLoadedInqKey : '';
        const inqRawCandidate = isSaveModalOpen
            ? ((isNewInqModalMode ? saveNewInqEl?.value : saveInqEl?.value) || quickInqEl?.value || expInqEl?.value || loadedInqRef)
            : (quickInqEl?.value || loadedInqRef || expInqEl?.value || saveInqEl?.value);
        const inq = (String(inqRawCandidate || '').trim()) || ('INQ-' + Math.floor(10000 + Math.random() * 90000));
        
        let defaultTitle = '';
        if (typeof activeLoadedPresetKey !== 'undefined' && activeLoadedPresetKey && typeof costingPresets !== 'undefined' && costingPresets[activeLoadedPresetKey] && costingPresets[activeLoadedPresetKey].title) {
            defaultTitle = costingPresets[activeLoadedPresetKey].title.trim();
        } else if (availableCities.length > 0) {
            defaultTitle = availableCities.map(c => (c.numberOfNights || 1) + 'N ' + c.name).join(' ');
        } else {
            defaultTitle = 'Thailand Tour Package';
        }

        const quickTitleEl = document.getElementById('quickDetailsTitleInput');
        const saveTitleEl = document.getElementById('saveQuotationTitleInput');
        const expTitleEl = document.getElementById('exportItineraryTitle');
        const title = (isSaveModalOpen
            ? (saveTitleEl?.value || quickTitleEl?.value || expTitleEl?.value || defaultTitle)
            : (quickTitleEl?.value || (isExportModalOpen ? expTitleEl?.value : '') || (typeof activeLoadedInqData !== 'undefined' && activeLoadedInqData?.title && inqReferencesMatch(activeLoadedInqData.inq, inq) ? activeLoadedInqData.title : '') || expTitleEl?.value || defaultTitle)
        ).trim();
        const roe = parseFloat(document.getElementById('lkr_rate')?.value) || 10.8;
        const globalMarkup = parseFloat(document.getElementById('markup')?.value) || 18;
        const m3 = parseFloat(document.getElementById('markup_pct_adult_3star')?.value) || globalMarkup;
        const mMix = parseFloat(document.getElementById('markup_pct_adult_mix')?.value) || globalMarkup;
        const m4 = parseFloat(document.getElementById('markup_pct_adult_4star')?.value) || globalMarkup;
        const m3ChildExtra = parseFloat(document.getElementById('markup_pct_child_extra_3star')?.value) || m3;
        const m3ChildShare = parseFloat(document.getElementById('markup_pct_child_sharing_3star')?.value) || m3;
        const mMixChildExtra = parseFloat(document.getElementById('markup_pct_child_extra_mix')?.value) || mMix;
        const mMixChildShare = parseFloat(document.getElementById('markup_pct_child_sharing_mix')?.value) || mMix;
        const m4ChildExtra = parseFloat(document.getElementById('markup_pct_child_extra_4star')?.value) || m4;
        const m4ChildShare = parseFloat(document.getElementById('markup_pct_child_sharing_4star')?.value) || m4;

        let travelMonthDate = '';
        const modalMonth = (document.getElementById('saveQuotationTravelMonthInput')?.value || '').trim();
        const modalYear = (document.getElementById('saveQuotationTravelYearInput')?.value || '').trim();
        if (modalMonth && modalYear) {
            travelMonthDate = modalMonth.includes(modalYear) ? modalMonth : `${modalMonth}-${modalYear}`;
        } else if (activeLoadedInqData && (activeLoadedInqData.travelMonthDate || (activeLoadedInqData.travelMonth && activeLoadedInqData.travelYear))) {
            travelMonthDate = activeLoadedInqData.travelMonthDate || `${activeLoadedInqData.travelMonth}-${activeLoadedInqData.travelYear}`;
        }

        let rawDate = travelMonthDate || (document.getElementById('exportItineraryDate')?.value || document.getElementById('saveQuotationDateInput')?.value || '').trim();
        let formattedMonthDate = '';
        if (rawDate && rawDate.includes('-')) {
            const parts = rawDate.split('-');
            if (parts.length === 3) {
                const d = new Date(rawDate);
                if (!isNaN(d.getTime())) {
                    formattedMonthDate = d.toLocaleString('en-US', { month: 'short' }) + '-' + d.getFullYear();
                }
            } else if (parts.length === 2) {
                formattedMonthDate = rawDate;
            }
        } else if (rawDate) {
            formattedMonthDate = rawDate;
        }
        if (!formattedMonthDate) {
            formattedMonthDate = new Date().toLocaleString('en-US', { month: 'short' }) + '-' + new Date().getFullYear();
        }

        const mixCard = document.getElementById('result_card_mix');
        const isMixActive = mixCard && mixCard.style.display !== 'none';
        const p3Text = document.getElementById('adult_final_lkr_3star')?.innerText || '';
        const pMixText = isMixActive ? (document.getElementById('adult_final_lkr_mix')?.innerText || '') : '';
        const p4Text = document.getElementById('adult_final_lkr_4star')?.innerText || '';

        const p3ChildExtraEl = document.getElementById('child_final_lkr_3star');
        const p3ChildShareEl = document.getElementById('child_sharing_final_lkr_3star');
        const p4ChildExtraEl = document.getElementById('child_final_lkr_4star');
        const p4ChildShareEl = document.getElementById('child_sharing_final_lkr_4star');
        const pMixChildExtraEl = document.getElementById('child_final_lkr_mix');
        const pMixChildShareEl = document.getElementById('child_sharing_final_lkr_mix');

        const includeChildExtraBed = document.getElementById('check_child_extra_bed')?.checked ?? false;
        const includeChildSharingBed = document.getElementById('check_child_sharing_bed')?.checked ?? false;

        const isTplActive = Boolean(document.getElementById('check_tpl_room')?.checked);
        const tplRoomsCount = isTplActive ? Math.max(0, parseInt(document.getElementById('tpl_rooms_count')?.value) || 1) : 0;
        const totalRoomsCount = isTplActive ? Math.max(1, parseInt(document.getElementById('total_hotel_rooms')?.value) || 1) : 1;
        const tplRate3 = isTplActive ? (parseFloat(document.getElementById('tpl_rate_3star')?.value) || 800) : 0;
        const tplRate4 = isTplActive ? (parseFloat(document.getElementById('tpl_rate_4star')?.value) || 1000) : 0;
        const tplRate5 = isTplActive ? (parseFloat(document.getElementById('tpl_rate_5star')?.value) || 1200) : 0;

        const cExtra3 = includeChildExtraBed ? cleanLkrNumber(p3ChildExtraEl?.innerText) : null;
        const cShare3 = includeChildSharingBed ? cleanLkrNumber(p3ChildShareEl?.innerText) : null;
        const cExtra4 = includeChildExtraBed ? cleanLkrNumber(p4ChildExtraEl?.innerText) : null;
        const cShare4 = includeChildSharingBed ? cleanLkrNumber(p4ChildShareEl?.innerText) : null;
        const cExtraMix = (isMixActive && includeChildExtraBed) ? cleanLkrNumber(pMixChildExtraEl?.innerText) : null;
        const cShareMix = (isMixActive && includeChildSharingBed) ? cleanLkrNumber(pMixChildShareEl?.innerText) : null;

        const hasChildPrices = (includeChildExtraBed || includeChildSharingBed) && Boolean(
            (cExtra3 && cExtra3 !== '0') ||
            (cShare3 && cShare3 !== '0') ||
            (cExtra4 && cExtra4 !== '0') ||
            (cShare4 && cShare4 !== '0')
        );

        const childExtraLabel = document.getElementById('exportChildExtraBedLabel')?.value.trim() || 'Per Child (With Extra Bed)';
        const childShareLabel = document.getElementById('exportChildSharingBedLabel')?.value.trim() || 'Per Child (Sharing Bed)';

        const itineraryPayload = buildItineraryJsonPayload();

        const costingPayload = {
            title: title,
            pax: transferPax,
            transferPax: transferPax,
            hotelDivisor: hotelDivisor,
            paxText: paxText,
            inq: inq,
            monthDate: formattedMonthDate,
            roe: roe,
            markup3: m3,
            markupMix: mMix,
            markup4: m4,
            markupChildExtra3: m3ChildExtra,
            markupChildShare3: m3ChildShare,
            markupChildExtraMix: mMixChildExtra,
            markupChildShareMix: mMixChildShare,
            markupChildExtra4: m4ChildExtra,
            markupChildShare4: m4ChildShare,
            buffer: 1000,
            hasMix: isMixActive,
            hasChildPrices: hasChildPrices,
            includeChildExtraBed: includeChildExtraBed,
            includeChildSharingBed: includeChildSharingBed,
            isTplActive: isTplActive,
            tplRoomsCount: tplRoomsCount,
            totalRoomsCount: totalRoomsCount,
            tplRate3: tplRate3,
            tplRate4: tplRate4,
            tplRate5: tplRate5,
            childExtraLabel: childExtraLabel,
            childShareLabel: childShareLabel,
            cities: availableCities.filter(c => c.selected),
            tours: availableTours.filter(t => t.selected),
            transfers: availableTransfers.filter(t => t.selected),
            days: itineraryPayload.days,
            options: itineraryPayload.options,
            inclusions: itineraryPayload.inclusions,
            exclusions: itineraryPayload.exclusions,
            pricingAdj: typeof captureAllPricingAdjustments === 'function' ? captureAllPricingAdjustments() : null,
            rates: {
                p3: cleanLkrNumber(p3Text),
                pMix: isMixActive ? cleanLkrNumber(pMixText) : null,
                p4: cleanLkrNumber(p4Text),
                childExtra3: cExtra3,
                childShare3: cShare3,
                childExtraMix: cExtraMix,
                childShareMix: cShareMix,
                childExtra4: cExtra4,
                childShare4: cShare4
            }
        };

        const matchedLoadedDoc = (typeof activeLoadedInqData !== 'undefined' && activeLoadedInqData && inqReferencesMatch(activeLoadedInqData.inq, inq))
            ? activeLoadedInqData
            : null;
        const singleWsOpt = (Array.isArray(window.costingOptionsList) && window.costingOptionsList.length === 1)
            ? window.costingOptionsList[0]
            : null;
        const singleLoadedPkg = (matchedLoadedDoc && Array.isArray(matchedLoadedDoc.packages) && matchedLoadedDoc.packages.length === 1)
            ? matchedLoadedDoc.packages[0]
            : null;
        costingPayload.activeOptionId = singleWsOpt?.id || (typeof activeLoadedPackageId !== 'undefined' ? activeLoadedPackageId : null) || singleLoadedPkg?.id || 'opt_1';
        if (singleWsOpt?.name || singleLoadedPkg?.packageName) {
            costingPayload.packageName = singleWsOpt?.name || singleLoadedPkg?.packageName;
        }

        if (Array.isArray(window.costingOptionsList) && window.costingOptionsList.length > 1) {
            if (typeof snapshotCurrentCostingOption === 'function') snapshotCurrentCostingOption();
            costingPayload.packages = window.costingOptionsList.map((opt, idx) => {
                const s = opt.pricingSummary || {};
                const adjSettings = opt.pricingAdj?.settings || {};
                const cardMarkups = opt.pricingAdj?.cardMarkups || {};
                const optMarkupDef = parseFloat(adjSettings.markup) || globalMarkup;
                const optRoe = parseFloat(adjSettings.lkrRate) || roe;
                const optTrPax = Number(adjSettings.numPeopleTransfer) || transferPax;
                const optHotelDiv = Number(adjSettings.numPeopleHotel) || hotelDivisor;
                const optIncExtra = Boolean(includeChildExtraBed);
                const optIncShare = Boolean(includeChildSharingBed);
                const optHasMix = resolveSheetMixActive({ hasMix: typeof s.hasMix === 'boolean' ? s.hasMix : undefined }, null, opt.availableCities);
                return {
                    id: opt.id || ('opt_' + (idx + 1)),
                    packageName: opt.name || (`Option ${String(idx + 1).padStart(2, '0')}`),
                    title: title,
                    pax: optTrPax,
                    transferPax: optTrPax,
                    hotelDivisor: optHotelDiv,
                    paxText: s.pax || paxText,
                    roe: optRoe,
                    hasMix: optHasMix,
                    hasChildPrices: Boolean(optIncExtra || optIncShare),
                    includeChildExtraBed: optIncExtra,
                    includeChildSharingBed: optIncShare,
                    isTplActive: Boolean(adjSettings.isTplActive ?? isTplActive),
                    tplRoomsCount: Number(adjSettings.tplRoomsCount ?? tplRoomsCount) || 1,
                    totalRoomsCount: Number(adjSettings.totalRoomsCount ?? totalRoomsCount) || 1,
                    tplRate3: Number(adjSettings.tplRate3 ?? tplRate3) || 800,
                    tplRate4: Number(adjSettings.tplRate4 ?? tplRate4) || 1000,
                    tplRate5: Number(adjSettings.tplRate5 ?? tplRate5) || 1200,
                    markup3: parseFloat(cardMarkups['3star']?.adult?.pct) || optMarkupDef,
                    markupMix: parseFloat(cardMarkups['mix']?.adult?.pct) || optMarkupDef,
                    markup4: parseFloat(cardMarkups['4star']?.adult?.pct) || optMarkupDef,
                    childExtraLabel: s.childExtraLabel || childExtraLabel,
                    childShareLabel: s.childShareLabel || childShareLabel,
                    costing: {
                        hasMix: optHasMix,
                        availableCities: JSON.parse(JSON.stringify(opt.availableCities || [])),
                        availableTours: JSON.parse(JSON.stringify(opt.availableTours || [])),
                        availableTransfers: JSON.parse(JSON.stringify(opt.availableTransfers || [])),
                        pricingAdj: opt.pricingAdj || null
                    },
                    rates: {
                        p3: s.prices3Star?.adult ? cleanLkrNumber(s.prices3Star.adult) : cleanLkrNumber(p3Text),
                        pMix: optHasMix && s.pricesMix?.adult ? cleanLkrNumber(s.pricesMix.adult) : null,
                        p4: s.prices4Star?.adult ? cleanLkrNumber(s.prices4Star.adult) : cleanLkrNumber(p4Text),
                        childExtra3: optIncExtra && s.prices3Star?.childExtra ? cleanLkrNumber(s.prices3Star.childExtra) : null,
                        childShare3: optIncShare && s.prices3Star?.childShare ? cleanLkrNumber(s.prices3Star.childShare) : null,
                        childExtraMix: (optHasMix && optIncExtra && s.pricesMix?.childExtra) ? cleanLkrNumber(s.pricesMix.childExtra) : null,
                        childShareMix: (optHasMix && optIncShare && s.pricesMix?.childShare) ? cleanLkrNumber(s.pricesMix.childShare) : null,
                        childExtra4: optIncExtra && s.prices4Star?.childExtra ? cleanLkrNumber(s.prices4Star.childExtra) : null,
                        childShare4: optIncShare && s.prices4Star?.childShare ? cleanLkrNumber(s.prices4Star.childShare) : null
                    }
                };
            });
        } else if (activeLoadedInqData && Array.isArray(activeLoadedInqData.packages) && activeLoadedInqData.packages.length > 1) {
            costingPayload.packages = activeLoadedInqData.packages.map(pkg => ({
                ...pkg,
                hasChildPrices: Boolean(includeChildExtraBed || includeChildSharingBed),
                includeChildExtraBed: Boolean(includeChildExtraBed),
                includeChildSharingBed: Boolean(includeChildSharingBed),
                costing: pkg.costing ? {
                    ...pkg.costing,
                    hasChildPrices: Boolean(includeChildExtraBed || includeChildSharingBed),
                    includeChildExtraBed: Boolean(includeChildExtraBed),
                    includeChildSharingBed: Boolean(includeChildSharingBed)
                } : pkg.costing
            }));
        }

        // Locate existing Google Sheet URL & per-option sync state
        const expectedFileName = (window.SlwExcelGenerator && typeof window.SlwExcelGenerator.buildCostingDocFilename === 'function')
            ? window.SlwExcelGenerator.buildCostingDocFilename(costingPayload)
            : '';
        costingPayload.googleSheetUrl = findExistingGoogleSheetUrl(inq, expectedFileName);
        costingPayload.googleSheetSyncState = findExistingGoogleSheetSyncState(inq, matchedLoadedDoc);

        return costingPayload;
    }

    async function downloadCurrentCostingExcel() {
        const payload = getCurrentCostingExcelPayload();
        if (window.SlwExcelGenerator) {
            showNotification('📊 Generating dynamic Costing Excel (.xlsx)...', false);
            try {
                await window.SlwExcelGenerator.downloadCostingExcel(payload);
                showNotification('✅ Costing Excel (.xlsx) successfully downloaded!', false);
            } catch(err) {
                console.error('Excel export error:', err);
                showNotification('⚠️ Excel export error: ' + err.message, true);
            }
        } else {
            showNotification('⚠️ Excel Generator module is loading, please try again.', true);
        }
    }

    function setSheetButtonBusy(btnEl, busy, labelText = 'Syncing...') {
        if (!btnEl) return;
        if (busy) {
            if (btnEl.dataset.origHtml === undefined) {
                btnEl.dataset.origHtml = btnEl.innerHTML;
            }
            btnEl.disabled = true;
            btnEl.classList.add('opacity-75', 'cursor-wait');
            const isCompactIcon = !btnEl.innerText.trim();
            btnEl.innerHTML = isCompactIcon
                ? '<i class="fas fa-spinner fa-spin text-[10px]"></i>'
                : `<i class="fas fa-spinner fa-spin"></i> <span>${labelText}</span>`;
        } else {
            btnEl.disabled = false;
            btnEl.classList.remove('opacity-75', 'cursor-wait');
            if (btnEl.dataset.origHtml !== undefined) {
                btnEl.innerHTML = btnEl.dataset.origHtml;
                delete btnEl.dataset.origHtml;
            }
        }
    }

    function showSheetReadyBanner(sheetUrl, titleMsg = 'Google Sheet is ready!', isError = false) {
        const existing = document.getElementById('slwSheetReadyFloatingBanner');
        if (existing) existing.remove();

        const banner = document.createElement('div');
        banner.id = 'slwSheetReadyFloatingBanner';
        banner.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483646;max-width:92vw;width:480px;';
        banner.className = `rounded-xl shadow-2xl border-2 p-3.5 flex items-center justify-between gap-3 ${isError ? 'bg-red-600 border-red-300 text-white' : 'bg-emerald-700 border-emerald-300 text-white'}`;

        const safeUrl = String(sheetUrl || '').replace(/"/g, '&quot;');
        banner.innerHTML = `
            <div class="min-w-0 flex-1">
                <div class="text-xs font-extrabold uppercase tracking-wide ${isError ? 'text-red-100' : 'text-emerald-200'}">${isError ? '⚠️ Google Sheet Error' : '📊 Google Sheet Ready'}</div>
                <div class="text-sm font-bold leading-snug break-words">${String(titleMsg || '').replace(/</g, '&lt;')}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
                ${sheetUrl ? `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer" onclick="document.getElementById('slwSheetReadyFloatingBanner')?.remove()" class="px-3 py-1.5 rounded-lg bg-white text-emerald-900 hover:bg-emerald-50 font-extrabold text-xs shadow transition whitespace-nowrap">Open Sheet ↗</a>` : ''}
                <button type="button" onclick="document.getElementById('slwSheetReadyFloatingBanner')?.remove()" class="px-2 py-1 rounded-lg bg-black/20 hover:bg-black/30 text-white font-bold text-xs">✕</button>
            </div>
        `;
        document.body.appendChild(banner);
        setTimeout(() => {
            if (banner.parentNode) banner.remove();
        }, isError ? 12000 : 20000);
    }

    function openPendingGoogleSheetTab(label = 'Google Sheet') {
        let win = null;
        try {
            win = window.open('about:blank', '_blank');
            if (win && win.document) {
                const safeLbl = String(label || 'Google Sheet').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                win.document.open();
                win.document.write(`<!DOCTYPE html><html><head><title>Syncing ${safeLbl}...</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:Inter,Arial,sans-serif;background:linear-gradient(135deg,#064e3b,#0f172a);color:#fff;text-align:center;padding:24px}.card{background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.2);border-radius:16px;padding:32px 28px;max-width:420px;box-shadow:0 20px 50px rgba(0,0,0,0.4)}.spin{width:42px;height:42px;border:4px solid rgba(255,255,255,0.25);border-top-color:#34d399;border-radius:50%;animation:sp .8s linear infinite;margin:0 auto 16px}@keyframes sp{to{transform:rotate(360deg)}}h2{margin:0 0 8px;font-size:18px}p{margin:0;font-size:13px;color:#cbd5e1;line-height:1.5}</style></head><body><div class="card"><div class="spin"></div><h2>⏳ Preparing Google Sheet (${safeLbl})</h2><p>Converting costing &amp; adding updated tab inside Google Drive...<br>This tab will open your Google Sheet automatically in a few seconds.</p></div></body></html>`);
                win.document.close();
            }
        } catch(e) {
            win = null;
        }
        return {
            win,
            navigate(url, readyTitle) {
                if (!url) return;
                if (win && !win.closed) {
                    try {
                        win.location.replace(url);
                        win.focus();
                        return true;
                    } catch(e) {}
                }
                const fallbackWin = window.open(url, '_blank');
                if (fallbackWin && !fallbackWin.closed) {
                    try { fallbackWin.focus(); } catch(e) {}
                    return true;
                }
                showSheetReadyBanner(url, readyTitle || 'Popup was blocked by browser — click Open Sheet!');
                return false;
            },
            close() {
                try {
                    if (win && !win.closed) win.close();
                } catch(e) {}
            }
        };
    }

    function showExistingSheetActionDialog(inqKey, existingUrl, initialPlan, onSyncSelected, onForceAllSync = null, liveCheckContext = null) {
        const old = document.getElementById('slwExistingSheetChoiceModal');
        if (old) old.remove();

        const overlay = document.createElement('div');
        overlay.id = 'slwExistingSheetChoiceModal';
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.6);z-index:2147483645;display:flex;align-items:center;justify-content:center;padding:16px;';
        const safeInq = String(inqKey || '').replace(/</g, '&lt;');
        const escHtml = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        let currentPlan = initialPlan;
        let currentOpenUrl = existingUrl;
        let liveStatusState = liveCheckContext ? 'checking' : 'idle';
        let liveStatusNote = liveCheckContext ? 'Checking live tabs inside Google Sheet...' : '';

        function getCheckedOptionIds() {
            const checks = overlay.querySelectorAll('.slw-sheet-opt-chk:checked');
            return Array.from(checks).map(el => el.value);
        }

        function updateSyncButtonLabel() {
            const checkedIds = getCheckedOptionIds();
            const syncBtn = overlay.querySelector('#slwChoiceAddNewTabBtn');
            const openLink = overlay.querySelector('#slwChoiceOpenExistingLink');
            if (!syncBtn) return;

            if (currentPlan && currentPlan.sheetWasTrashed) {
                syncBtn.classList.remove('hidden');
                syncBtn.disabled = false;
                syncBtn.innerHTML = `<i class="fas fa-redo"></i><span>Recreate Deleted Google Sheet (${currentPlan.allOptions.length} Options)</span>`;
                if (openLink) openLink.classList.add('hidden');
                return;
            }

            if (openLink) openLink.classList.remove('hidden');

            if (checkedIds.length > 0) {
                syncBtn.classList.remove('hidden');
                syncBtn.disabled = false;
                syncBtn.innerHTML = `<i class="fas fa-plus-circle"></i><span>Generate Selected Option${checkedIds.length > 1 ? 's' : ''} (${checkedIds.length})</span>`;
                if (openLink) {
                    openLink.className = 'w-full py-2.5 px-4 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold rounded-xl text-sm transition flex items-center justify-center gap-2';
                }
            } else {
                syncBtn.classList.add('hidden');
                if (openLink) {
                    openLink.className = 'w-full py-2.5 px-4 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-bold rounded-xl text-sm shadow transition flex items-center justify-center gap-2';
                }
            }
        }

        function renderDialogContent(preserveManualTicks = false) {
            const prevManualChecked = preserveManualTicks ? new Set(getCheckedOptionIds()) : null;
            const opts = (currentPlan && Array.isArray(currentPlan.allOptions)) ? currentPlan.allOptions : [];
            const deletedCount = opts.filter(o => o.status === 'deleted_in_sheet').length;
            const toSyncCount = (currentPlan && Array.isArray(currentPlan.toSync)) ? currentPlan.toSync.length : 0;
            const safeUrl = String(currentOpenUrl || '').replace(/"/g, '&quot;');

            let liveBannerHtml = '';
            if (liveStatusState === 'checking') {
                liveBannerHtml = `<div class="flex items-center gap-1.5 text-[11px] font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-2.5 py-1.5"><i class="fas fa-spinner fa-spin text-teal-600"></i><span>${escHtml(liveStatusNote)}</span></div>`;
            } else if (currentPlan && currentPlan.sheetWasTrashed) {
                liveBannerHtml = `<div class="flex items-center gap-1.5 text-[11px] font-bold text-red-800 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5"><i class="fas fa-trash-restore text-red-600"></i><span>Previous Google Sheet was deleted in Drive — ready to recreate all options cleanly!</span></div>`;
            } else if (deletedCount > 0) {
                liveBannerHtml = `<div class="flex items-center gap-1.5 text-[11px] font-bold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5"><i class="fas fa-exclamation-triangle text-rose-600"></i><span>Detected ${deletedCount} deleted tab${deletedCount > 1 ? 's' : ''} inside Google Sheet — auto-selected to recreate!</span></div>`;
            } else if (liveStatusState === 'verified') {
                liveBannerHtml = `<div class="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5"><i class="fas fa-check-circle text-emerald-600"></i><span>${toSyncCount === 0 ? 'Live Sheet verified: all tabs exist & up-to-date! (Tick any option below if you want to re-generate it)' : `Live Sheet verified: ${toSyncCount} option(s) ready to generate.`}</span></div>`;
            }

            const optionsListHtml = opts.map(it => {
                let badgeHtml = '';
                let defaultChecked = it.status !== 'unchanged';
                if (it.status === 'deleted_in_sheet') {
                    badgeHtml = '<span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 font-black text-[10px] shrink-0">DELETED IN SHEET</span>';
                } else if (it.status === 'new') {
                    badgeHtml = '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 font-black text-[10px] shrink-0">NEW</span>';
                } else if (it.status === 'modified') {
                    badgeHtml = '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 font-black text-[10px] shrink-0">UPDATED</span>';
                } else {
                    badgeHtml = '<span class="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200 font-bold text-[10px] shrink-0">SYNCED</span>';
                }
                const isChecked = prevManualChecked
                    ? (prevManualChecked.has(String(it.optionId)) || it.status === 'deleted_in_sheet')
                    : defaultChecked;
                const safeOptId = String(it.optionId || '').replace(/"/g, '&quot;');
                return `
                    <label class="flex items-center justify-between gap-2 p-2 rounded-lg border cursor-pointer transition ${isChecked ? 'bg-teal-50/70 border-teal-300' : 'bg-gray-50/70 border-gray-200 hover:bg-gray-100/70'}">
                        <div class="flex items-center gap-2 min-w-0">
                            <input type="checkbox" class="slw-sheet-opt-chk h-4 w-4 rounded text-teal-600 focus:ring-teal-500 cursor-pointer shrink-0" value="${safeOptId}" ${isChecked ? 'checked' : ''}>
                            <span class="text-xs font-bold text-gray-800 truncate" title="${escHtml(it.packageName)}">${escHtml(it.packageName)}</span>
                        </div>
                        ${badgeHtml}
                    </label>
                `;
            }).join('');

            overlay.innerHTML = `
                <div class="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-md w-full p-5 space-y-3.5">
                    <div class="flex items-start justify-between gap-2">
                        <div class="flex items-center gap-2.5">
                            <div class="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center text-lg shrink-0"><i class="fab fa-google-drive"></i></div>
                            <div>
                                <h4 class="text-base font-extrabold text-gray-900">Google Sheet (${safeInq})</h4>
                                <p class="text-xs text-gray-500">Select which option(s) to generate, or open the existing sheet.</p>
                            </div>
                        </div>
                        <button type="button" id="slwChoiceCloseBtn" class="text-gray-400 hover:text-gray-700 text-lg font-bold px-1">✕</button>
                    </div>
                    ${liveBannerHtml}
                    ${opts.length > 0 ? `
                    <div class="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                        <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-gray-400 px-0.5">
                            <span>Package Options (${opts.length})</span>
                            <span>Tick to generate / re-generate</span>
                        </div>
                        ${optionsListHtml}
                    </div>` : ''}
                    <div class="space-y-2 pt-1">
                        <button type="button" id="slwChoiceAddNewTabBtn" class="w-full py-2.5 px-4 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-bold rounded-xl text-sm shadow transition flex items-center justify-center gap-2"></button>
                        <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" id="slwChoiceOpenExistingLink" class="w-full py-2.5 px-4 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold rounded-xl text-sm transition flex items-center justify-center gap-2">
                            <i class="fas fa-external-link-alt"></i>
                            <span>Open Existing Google Sheet Directly</span>
                        </a>
                        ${(inqKey && typeof pullChangesFromGoogleSheet === 'function') ? `
                        <button type="button" id="slwChoicePullFromSheetBtn" class="w-full py-2.5 px-4 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold rounded-xl text-xs transition flex items-center justify-center gap-2" title="Read manual changes (Margin %, Prices, Tour Day Order, Text/Spelling) from Google Sheet back into Costing &amp; Self-Learning Engine">
                            <i class="fas fa-cloud-download-alt text-amber-600"></i>
                            <span>📥 Pull Manual Edits from Sheet → Update Costing</span>
                        </button>` : ''}
                        ${typeof onForceAllSync === 'function' ? `
                        <button type="button" id="slwChoiceForceAllBtn" class="w-full py-1.5 px-3 bg-gray-50 hover:bg-gray-100 text-gray-500 border border-gray-200 font-semibold rounded-xl text-[11px] transition flex items-center justify-center gap-1.5">
                            <i class="fas fa-redo-alt text-[10px]"></i>
                            <span>Force Re-generate All Options</span>
                        </button>` : ''}
                    </div>
                </div>
            `;

            overlay.querySelector('#slwChoiceCloseBtn')?.addEventListener('click', () => overlay.remove());
            overlay.querySelector('#slwChoiceOpenExistingLink')?.addEventListener('click', () => {
                showNotification(`📂 Opening existing Google Sheet for ${inqKey}...`, false);
                setTimeout(() => overlay.remove(), 50);
            });
            overlay.querySelector('#slwChoicePullFromSheetBtn')?.addEventListener('click', (ev) => {
                const btnRef = ev.currentTarget;
                overlay.remove();
                if (typeof pullChangesFromGoogleSheet === 'function') {
                    pullChangesFromGoogleSheet(inqKey, btnRef);
                }
            });
            overlay.querySelectorAll('.slw-sheet-opt-chk').forEach(chk => {
                chk.addEventListener('change', () => {
                    const row = chk.closest('label');
                    if (row) {
                        row.className = `flex items-center justify-between gap-2 p-2 rounded-lg border cursor-pointer transition ${chk.checked ? 'bg-teal-50/70 border-teal-300' : 'bg-gray-50/70 border-gray-200 hover:bg-gray-100/70'}`;
                    }
                    updateSyncButtonLabel();
                });
            });
            overlay.querySelector('#slwChoiceAddNewTabBtn')?.addEventListener('click', () => {
                const pickedIds = (currentPlan && currentPlan.sheetWasTrashed) ? null : getCheckedOptionIds();
                overlay.remove();
                if (typeof onSyncSelected === 'function') onSyncSelected(pickedIds);
            });
            overlay.querySelector('#slwChoiceForceAllBtn')?.addEventListener('click', () => {
                overlay.remove();
                if (typeof onForceAllSync === 'function') onForceAllSync();
            });
            updateSyncButtonLabel();
        }

        document.body.appendChild(overlay);
        overlay.addEventListener('click', (ev) => {
            if (ev.target === overlay) overlay.remove();
        });
        renderDialogContent(false);

        // Background live tab check inside Google Sheets (auto-detects manually deleted tabs!)
        if (liveCheckContext && liveCheckContext.payload) {
            inspectLiveGoogleSheetTabs(inqKey, liveCheckContext.sheetUrl, liveCheckContext.expectedFileName)
                .then(liveInfo => {
                    if (!document.getElementById('slwExistingSheetChoiceModal')) return;
                    if (!liveInfo) {
                        liveStatusState = 'idle';
                        renderDialogContent(true);
                        return;
                    }
                    if (liveInfo.sheetUrl) {
                        currentOpenUrl = resolveBestExistingTabUrl(liveInfo.sheetUrl, liveCheckContext.syncState, liveInfo);
                    }
                    currentPlan = computeSheetSyncPlan(
                        liveCheckContext.payload,
                        liveCheckContext.syncState,
                        true,
                        false,
                        liveInfo,
                        null
                    );
                    liveStatusState = 'verified';
                    renderDialogContent(true);
                })
                .catch(() => {
                    if (!document.getElementById('slwExistingSheetChoiceModal')) return;
                    liveStatusState = 'idle';
                    renderDialogContent(true);
                });
        }
    }

    function buildDeltaPayloadAndOptions(basePayload, syncPlan, existingSheetUrl) {
        const deltaPackages = syncPlan.toSync.map(item => ({
            ...item.pkg,
            packageName: item.packageName,
            _excelTabLabel: item.desiredTabName
        }));
        const deltaPayload = {
            ...basePayload,
            forcePackageTabs: true,
            packages: deltaPackages
        };
        const sheetDirectives = syncPlan.toSync.map(item => ({
            optionId: item.optionId,
            slotIndex: item.slotIndex,
            mode: item.status === 'deleted_in_sheet' ? 'new' : item.status,
            packageName: item.packageName,
            desiredTabName: item.desiredTabName
        }));
        const exportOptions = {
            sheetUrl: syncPlan.sheetWasTrashed ? null : (existingSheetUrl || null),
            updateMode: 'smart_delta',
            sheetDirectives: sheetDirectives,
            legacyCheckExistingTabs: Boolean(syncPlan.legacyCheckExistingTabs)
        };
        return { deltaPayload, exportOptions };
    }

    function resolveBestExistingTabUrl(cleanBaseUrl, syncState, liveInspection = null) {
        if (!cleanBaseUrl) return null;
        const liveGidSet = (liveInspection && liveInspection.exists && Array.isArray(liveInspection.tabs))
            ? new Set(liveInspection.tabs.map(t => Number(t.gid)))
            : null;
        if (syncState && Array.isArray(syncState.options) && syncState.options.length > 0) {
            const lastValid = [...syncState.options].reverse().find(o =>
                o && o.gid !== null && o.gid !== undefined && (!liveGidSet || liveGidSet.has(Number(o.gid)))
            );
            if (lastValid) {
                return `${cleanBaseUrl}#gid=${lastValid.gid}`;
            }
        }
        if (liveInspection && liveInspection.exists && Array.isArray(liveInspection.tabs) && liveInspection.tabs.length > 0) {
            return `${cleanBaseUrl}#gid=${liveInspection.tabs[liveInspection.tabs.length - 1].gid}`;
        }
        return cleanBaseUrl;
    }

    async function exportCurrentCostingToGoogleSheets(btnEl = null, forceAllOptions = false, selectedOptionIds = null) {
        const isModalOpen = isElementActuallyOpen(document.getElementById('saveQuotationModal'));
        if (isModalOpen) {
            const clientInp = document.getElementById('saveQuotationClientInput')?.value.trim();
            if (!clientInp) {
                alert("Please enter the client's name before saving & opening Google Sheets.");
                return;
            }
        }

        const pendingTab = openPendingGoogleSheetTab('Tour Costing');
        setSheetButtonBusy(btnEl, true, 'Syncing...');

        if (isModalOpen && typeof executeSaveQuotation === 'function') {
            try {
                showNotification('💾 Saving package options to INQ before opening Google Sheets...', false);
                await executeSaveQuotation(false);
            } catch(e) {
                console.warn('Auto-save prior to Google Sheet export failed, proceeding with current state:', e);
            }
        }

        const targetWs = isModalOpen && typeof window.getSaveModalTargetWorkspace === 'function'
            ? window.getSaveModalTargetWorkspace()
            : (typeof window.getLoadedOrActiveInqWorkspace === 'function' ? window.getLoadedOrActiveInqWorkspace() : 'slw');
        const cfg = _sheetsHubCfg(targetWs);

        const payload = getCurrentCostingExcelPayload();
        let webhookUrl = '';
        try {
            webhookUrl = getGoogleSheetsWebhookUrl(cfg.id);
        } catch (errCfg) {
            pendingTab.close();
            setSheetButtonBusy(btnEl, false);
            showNotification('⚠️ ' + errCfg.message, true, 10000);
            showSheetReadyBanner('', errCfg.message, true);
            return;
        }

        if (!window.SlwExcelGenerator || typeof window.SlwExcelGenerator.exportToGoogleSheets !== 'function') {
            pendingTab.close();
            setSheetButtonBusy(btnEl, false);
            showNotification('⚠️ Excel Generator module is loading, please try again.', true);
            return;
        }

        const rawExpectedName = typeof window.SlwExcelGenerator.buildCostingDocFilename === 'function'
            ? window.SlwExcelGenerator.buildCostingDocFilename(payload)
            : '';
        const expectedFileName = formatWorkspaceSheetFileName(rawExpectedName, cfg);

        payload.googleSheetUrl = findExistingGoogleSheetUrl(payload.inq, expectedFileName, cfg.id);
        if (!payload.googleSheetUrl && payload.inq) {
            payload.googleSheetUrl = await lookupGoogleSheetUrlFromCloud(payload.inq, cfg.id);
        }
        const existingSyncState = findExistingGoogleSheetSyncState(payload.inq, null, cfg.id);

        let liveInspection = null;
        if (payload.googleSheetUrl && !forceAllOptions) {
            showNotification(`🔍 Checking live tabs inside ${cfg.shortLabel} Google Sheet for ${payload.inq}...`, false, 6000);
            liveInspection = await inspectLiveGoogleSheetTabs(payload.inq, payload.googleSheetUrl, expectedFileName, cfg.id);
        }

        const syncPlan = computeSheetSyncPlan(payload, existingSyncState, Boolean(payload.googleSheetUrl), forceAllOptions, liveInspection, selectedOptionIds);

        // If all options still exist in live Google Sheet and 0 changes were made, open existing sheet directly!
        if (payload.googleSheetUrl && !syncPlan.sheetWasTrashed && syncPlan.isUpToDate && !forceAllOptions) {
            const openUrl = resolveBestExistingTabUrl(stripSheetUrlHash(liveInspection?.sheetUrl || payload.googleSheetUrl), existingSyncState, liveInspection);
            const upToDateMsg = `✅ All ${syncPlan.allOptions.length} option(s) for ${payload.inq} are already up-to-date! Opening Google Sheet...`;
            pendingTab.navigate(openUrl, upToDateMsg);
            setSheetButtonBusy(btnEl, false);
            showNotification(upToDateMsg, false, 5000);
            return;
        }

        const skippedCount = syncPlan.unchanged.length;
        const recreatedCount = syncPlan.toSync.filter(x => x.status === 'deleted_in_sheet').length;
        const statusMsg = (payload.googleSheetUrl && !syncPlan.sheetWasTrashed)
            ? `🟢 Syncing ${syncPlan.toSync.length} option(s) to ${cfg.shortLabel} Sheet (${payload.inq})${recreatedCount > 0 ? ` (${recreatedCount} deleted tab recreated)` : ''}${skippedCount > 0 ? ` — skipping ${skippedCount} unchanged` : ''}...`
            : `🟢 Creating ${cfg.shortLabel} Google Sheet for ${payload.inq || expectedFileName} (${syncPlan.toSync.length} option${syncPlan.toSync.length > 1 ? 's' : ''})...`;
        showNotification(statusMsg, false, 10000);

        try {
            const targetUrlForExport = syncPlan.sheetWasTrashed ? null : (liveInspection?.sheetUrl || payload.googleSheetUrl || null);
            const { deltaPayload, exportOptions } = buildDeltaPayloadAndOptions(payload, syncPlan, targetUrlForExport);
            exportOptions.folderName = cfg.folderName;
            if (expectedFileName) exportOptions.customFilename = expectedFileName;
            if (cfg.secretToken) exportOptions.secret = cfg.secretToken;
            if (cfg.id === 'travanora') {
                exportOptions.masterIndexMeta = buildTravaNoraMasterIndexMeta(payload);
            }
            const result = await window.SlwExcelGenerator.exportToGoogleSheets(deltaPayload, webhookUrl, exportOptions);
            if (result && result.sheetUrl) {
                const cleanBaseUrl = stripSheetUrlHash(result.sheetUrl);
                const finalOpenUrl = result.tabUrl || result.sheetUrl;
                const nextSyncState = buildNextSyncStateAfterExport(syncPlan, result, cleanBaseUrl);
                const addedArr = Array.isArray(result.addedTabNames) ? result.addedTabNames : [];
                const tabsLabel = addedArr.length > 0 ? addedArr.join(', ') : syncPlan.toSync.map(t => t.desiredTabName).join(', ');
                const notifyMsg = result.isUpdated
                    ? (addedArr.length === 0 && syncPlan.legacyCheckExistingTabs
                        ? `✅ Google Sheet (${payload.inq}) already had all option tabs! Linked & opened.`
                        : `✅ Google Sheet (${payload.inq || result.fileName}) updated! Added: "${tabsLabel}"${skippedCount > 0 ? ` (${skippedCount} unchanged skipped)` : ''}.`)
                    : `✅ ${cfg.shortLabel} Google Sheet created in "${cfg.folderName}"!`;

                pendingTab.navigate(finalOpenUrl, notifyMsg);
                if (cfg.id === 'travanora' && result.masterIndexUrl && window.travaNoraHubState) {
                    window.travaNoraHubState.masterIndexUrl = result.masterIndexUrl;
                    if (typeof window.applyTravaNoraHubVisibilityUI === 'function') window.applyTravaNoraHubVisibilityUI();
                }
                await saveGoogleSheetUrlToInq(payload.inq, cleanBaseUrl, result.fileName || expectedFileName, nextSyncState, cfg.id);
                if (typeof renderQuotationHubCards === 'function') renderQuotationHubCards();
                showNotification(notifyMsg, false, 6000);
            } else {
                throw new Error('Google did not return a valid Sheet URL');
            }
        } catch (err) {
            pendingTab.close();
            console.error('Google Sheets export error:', err);
            const errMsg = '⚠️ Google Sheets export error: ' + err.message;
            showNotification(errMsg, true, 8000);
            showSheetReadyBanner('', errMsg, true);
        } finally {
            setSheetButtonBusy(btnEl, false);
        }
    }

    async function saveGoogleSheetUrlToInq(inqKey, sheetUrl, fileName = '', syncState = null, explicitWs = null) {
        const cfg = _sheetsHubCfg(explicitWs);
        const cleanUrl = stripSheetUrlHash(sheetUrl);
        if (!cleanUrl) return;
        if (inqKey || fileName) {
            rememberGoogleSheetUrl(inqKey, fileName, cleanUrl, syncState, cfg.id);
        }
        if (!inqKey) return;

        const variants = normalizeSheetInqVariants(inqKey);
        const variantSet = new Set(variants);
        const indexStorageKey = cfg.indexStorageKey;

        if (typeof activeLoadedInqData !== 'undefined' && activeLoadedInqData && (window.activeLoadedInqWorkspace || 'slw') === cfg.id && inqReferencesMatch(activeLoadedInqData.inq, inqKey)) {
            activeLoadedInqData.googleSheetUrl = cleanUrl;
            if (syncState) activeLoadedInqData.googleSheetSyncState = syncState;
        }

        // 1. Update in target workspace local index
        let targetIndexArr = [];
        try {
            if (Array.isArray(inqQuotationIndex) && (window.activeInqHubWorkspace || 'slw') === cfg.id) {
                targetIndexArr = inqQuotationIndex;
            } else {
                const rawIdx = localStorage.getItem(indexStorageKey);
                targetIndexArr = rawIdx ? JSON.parse(rawIdx) : [];
            }
        } catch (e) { targetIndexArr = []; }
        if (Array.isArray(targetIndexArr)) {
            targetIndexArr.forEach(item => {
                if (item && normalizeSheetInqVariants(item.inq).some(v => variantSet.has(v))) {
                    item.googleSheetUrl = cleanUrl;
                    if (syncState) item.googleSheetSyncedCount = Array.isArray(syncState.options) ? syncState.options.length : 0;
                }
            });
            localStorage.setItem(indexStorageKey, JSON.stringify(targetIndexArr));
            if (cfg.legacyIndexStorageKey) localStorage.setItem(cfg.legacyIndexStorageKey, JSON.stringify(targetIndexArr));
        }

        // 2. Update local doc (check normalized variants)
        const docPrefix = cfg.docPrefix;
        let updatedLocalDocKey = null;
        for (const v of variants) {
            const localRaw = localStorage.getItem(docPrefix + v);
            if (localRaw) {
                try {
                    const parsed = JSON.parse(localRaw);
                    parsed.googleSheetUrl = cleanUrl;
                    if (syncState) parsed.googleSheetSyncState = syncState;
                    localStorage.setItem(docPrefix + v, JSON.stringify(parsed));
                    if (!updatedLocalDocKey) updatedLocalDocKey = v;
                } catch(e) {}
            }
        }

        // 3. Update in Firebase Cloud (only update existing doc/index)
        if (typeof db !== 'undefined' && db) {
            try {
                const cloudDocId = updatedLocalDocKey || (targetIndexArr.find(i => i && normalizeSheetInqVariants(i.inq).some(v => variantSet.has(v)))?.inq);
                if (cloudDocId) {
                    const cloudPatch = { googleSheetUrl: cleanUrl };
                    if (syncState) cloudPatch.googleSheetSyncState = syncState;
                    await db.collection(cfg.collection).doc(cloudDocId).set(cloudPatch, { merge: true });
                    await db.collection('slw_settings').doc(cfg.indexDoc).set({
                        items: targetIndexArr,
                        updatedAt: new Date().toISOString()
                    }, { merge: true });
                }
            } catch(e) {
                console.warn('Failed to update googleSheetUrl on cloud:', e);
            }
        }
    }

    function findLocalInqDocAnyVariant(inqKey, explicitWs = null) {
        const cfg = _sheetsHubCfg(explicitWs);
        const docPrefix = cfg.docPrefix;
        for (const v of normalizeSheetInqVariants(inqKey)) {
            const raw = localStorage.getItem(docPrefix + v);
            if (raw) {
                try {
                    return JSON.parse(raw);
                } catch(e) {}
            }
        }
        return null;
    }

    function buildHubDocCostingPayload(docData, inqKey) {
        const costing = docData.costing || {};
        const cities = costing.availableCities || [];
        const tours = costing.availableTours || [];
        const transfers = costing.availableTransfers || [];
        const rates = docData.rates || costing.rates || {};
        const isMixActive = resolveSheetMixActive(costing, rates, cities);
        const pricingAdj = costing.pricingAdj || docData.pricingAdj || {};
        const settings = pricingAdj.settings || {};
        const cardMarkups = pricingAdj.cardMarkups || {};

        let includeChildExtra = false;
        let includeChildShare = false;
        if (typeof costing.includeChildExtraBed === 'boolean') {
            includeChildExtra = costing.includeChildExtraBed;
        } else if (typeof settings.includeChildExtraBed === 'boolean') {
            includeChildExtra = settings.includeChildExtraBed;
        } else if (typeof docData.includeChildExtraBed === 'boolean') {
            includeChildExtra = docData.includeChildExtraBed;
        } else {
            includeChildExtra = Boolean(rates && (rates.childExtra3 || rates.childExtra4 || rates.p3ChildExtra));
        }

        if (typeof costing.includeChildSharingBed === 'boolean') {
            includeChildShare = costing.includeChildSharingBed;
        } else if (typeof settings.includeChildSharingBed === 'boolean') {
            includeChildShare = settings.includeChildSharingBed;
        } else if (typeof docData.includeChildSharingBed === 'boolean') {
            includeChildShare = docData.includeChildSharingBed;
        } else {
            includeChildShare = Boolean(rates && (rates.childShare3 || rates.childShare4 || rates.p3ChildShare));
        }

        const hasChild = (includeChildExtra || includeChildShare);

        const transferPax = Math.max(1, Number(docData.transferPax) || Number(settings.numPeopleTransfer) || Number(docData.pax) || 2);
        const hotelDivisor = Math.max(1, Number(docData.hotelDivisor) || Number(settings.numPeopleHotel) || 2);
        const roe = parseFloat(settings.lkrRate) || parseFloat(docData.roe) || 10.8;
        const defaultMarkup = parseFloat(settings.markup) || 18;
        const m3 = parseFloat(cardMarkups['3star']?.adult?.pct) || defaultMarkup;
        const mMix = parseFloat(cardMarkups['mix']?.adult?.pct) || defaultMarkup;
        const m4 = parseFloat(cardMarkups['4star']?.adult?.pct) || defaultMarkup;
        const m3Extra = parseFloat(cardMarkups['3star']?.child_extra?.pct) || m3;
        const m3Share = parseFloat(cardMarkups['3star']?.child_sharing?.pct) || m3;
        const mMixExtra = parseFloat(cardMarkups['mix']?.child_extra?.pct) || mMix;
        const mMixShare = parseFloat(cardMarkups['mix']?.child_sharing?.pct) || mMix;
        const m4Extra = parseFloat(cardMarkups['4star']?.child_extra?.pct) || m4;
        const m4Share = parseFloat(cardMarkups['4star']?.child_sharing?.pct) || m4;

        let formattedMonthDate = docData.travelMonthDate || (docData.travelMonth && docData.travelYear ? `${docData.travelMonth}-${docData.travelYear}` : '');
        if (!formattedMonthDate) {
            const rawDocDate = docData.date || '';
            if (rawDocDate && rawDocDate.includes('-')) {
                const parts = rawDocDate.split('-');
                if (parts.length === 3) {
                    const d = new Date(rawDocDate);
                    if (!isNaN(d.getTime())) {
                        formattedMonthDate = d.toLocaleString('en-US', { month: 'short' }) + '-' + d.getFullYear();
                    }
                } else if (parts.length === 2) {
                    formattedMonthDate = rawDocDate;
                }
            } else if (rawDocDate) {
                formattedMonthDate = rawDocDate;
            }
        }
        if (!formattedMonthDate) {
            formattedMonthDate = new Date().toLocaleString('en-US', { month: 'short' }) + '-' + new Date().getFullYear();
        }

        const paxText = docData.paxText || (String(transferPax).padStart(2, '0') + ' Pax');

        const payload = {
            title: docData.title || inqKey,
            packageName: docData.packageName || '',
            activeOptionId: docData.activePackageId || (Array.isArray(docData.packages) && docData.packages[0]?.id) || 'opt_1',
            pax: transferPax,
            transferPax: transferPax,
            hotelDivisor: hotelDivisor,
            paxText: paxText,
            inq: docData.inq || inqKey,
            monthDate: formattedMonthDate,
            roe: roe,
            markup3: m3,
            markupMix: mMix,
            markup4: m4,
            markupChildExtra3: m3Extra,
            markupChildShare3: m3Share,
            markupChildExtraMix: mMixExtra,
            markupChildShareMix: mMixShare,
            markupChildExtra4: m4Extra,
            markupChildShare4: m4Share,
            buffer: 1000,
            hasMix: isMixActive,
            hasChildPrices: hasChild,
            includeChildExtraBed: includeChildExtra,
            includeChildSharingBed: includeChildShare,
            isTplActive: Boolean(costing.isTplActive !== undefined ? costing.isTplActive : docData.isTplActive),
            tplRoomsCount: Number(costing.tplRoomsCount !== undefined ? costing.tplRoomsCount : docData.tplRoomsCount) || 1,
            totalRoomsCount: Number(costing.totalRoomsCount !== undefined ? costing.totalRoomsCount : docData.totalRoomsCount) || 1,
            tplRate3: Number(costing.tplRate3 !== undefined ? costing.tplRate3 : docData.tplRate3) || 800,
            tplRate4: Number(costing.tplRate4 !== undefined ? costing.tplRate4 : docData.tplRate4) || 1000,
            tplRate5: Number(costing.tplRate5 !== undefined ? costing.tplRate5 : docData.tplRate5) || 1200,
            childExtraLabel: docData.childExtraLabel || costing.childExtraLabel || 'Per Child (With Extra Bed)',
            childShareLabel: docData.childShareLabel || costing.childShareLabel || 'Per Child (Sharing Bed)',
            cities: (Array.isArray(cities) ? cities : []).filter(c => c.selected !== false),
            tours: (Array.isArray(tours) ? tours : []).filter(t => t.selected !== false),
            transfers: (Array.isArray(transfers) ? transfers : []).filter(t => t.selected !== false),
            days: docData.itinerary && docData.itinerary.days ? docData.itinerary.days : null,
            options: docData.itinerary && docData.itinerary.options ? docData.itinerary.options : null,
            inclusions: docData.itinerary && docData.itinerary.inclusions ? docData.itinerary.inclusions : null,
            exclusions: docData.itinerary && docData.itinerary.exclusions ? docData.itinerary.exclusions : null,
            pricingAdj: pricingAdj,
            rates: {
                p3: cleanLkrNumber(rates.p3),
                pMix: isMixActive ? cleanLkrNumber(rates.pMix) : null,
                p4: cleanLkrNumber(rates.p4),
                childExtra3: includeChildExtra ? cleanLkrNumber(rates.childExtra3 || rates.p3ChildExtra) : null,
                childShare3: includeChildShare ? cleanLkrNumber(rates.childShare3 || rates.p3ChildShare) : null,
                childExtraMix: (isMixActive && includeChildExtra) ? cleanLkrNumber(rates.childExtraMix || rates.pMixChildExtra) : null,
                childShareMix: (isMixActive && includeChildShare) ? cleanLkrNumber(rates.childShareMix || rates.pMixChildShare) : null,
                childExtra4: includeChildExtra ? cleanLkrNumber(rates.childExtra4 || rates.p4ChildExtra) : null,
                childShare4: includeChildShare ? cleanLkrNumber(rates.childShare4 || rates.p4ChildShare) : null
            }
        };

        if (Array.isArray(docData.packages) && docData.packages.length >= 1) {
            payload.packages = docData.packages;
        }
        return payload;
    }

    async function exportInqQuotationToGoogleSheets(inqKey, forceRegenerate = false, btnEl = null, forceAllOptions = false, selectedOptionIds = null, explicitWs = null) {
        if (!inqKey) return;
        const cfg = _sheetsHubCfg(explicitWs || window.activeInqHubWorkspace || 'slw');
        let docData = findLocalInqDocAnyVariant(inqKey, cfg.id);

        // If already cached locally and user clicked "Sheet" without forceRegenerate, open interactive choice dialog
        // immediately AND inspect live Google Sheet tabs in background to detect any manually deleted tabs!
        if (docData && !forceRegenerate) {
            const localExistingUrl = docData.googleSheetUrl || findExistingGoogleSheetUrl(inqKey, '', cfg.id);
            if (localExistingUrl) {
                const previewPayload = buildHubDocCostingPayload(docData, inqKey);
                const previewSyncState = findExistingGoogleSheetSyncState(inqKey, docData, cfg.id);
                const previewPlan = computeSheetSyncPlan(previewPayload, previewSyncState, true, false);
                const openTargetUrl = resolveBestExistingTabUrl(stripSheetUrlHash(localExistingUrl), previewSyncState);
                const previewExpectedFileRaw = (window.SlwExcelGenerator && typeof window.SlwExcelGenerator.buildCostingDocFilename === 'function')
                    ? window.SlwExcelGenerator.buildCostingDocFilename(previewPayload)
                    : '';
                const previewExpectedFile = formatWorkspaceSheetFileName(previewExpectedFileRaw, cfg);
                showExistingSheetActionDialog(
                    inqKey,
                    openTargetUrl,
                    previewPlan,
                    (pickedIds) => exportInqQuotationToGoogleSheets(inqKey, true, btnEl, false, pickedIds, cfg.id),
                    () => exportInqQuotationToGoogleSheets(inqKey, true, btnEl, true, null, cfg.id),
                    { payload: previewPayload, syncState: previewSyncState, sheetUrl: localExistingUrl, expectedFileName: previewExpectedFile }
                );
                return;
            }
        }

        // Synchronously open pending tab BEFORE any await so Chrome never blocks it
        const pendingTab = openPendingGoogleSheetTab(inqKey);
        setSheetButtonBusy(btnEl, true, 'Syncing...');

        try {
            if (!docData && typeof db !== 'undefined' && db) {
                for (const v of normalizeSheetInqVariants(inqKey)) {
                    const snap = await db.collection(cfg.collection).doc(v).get();
                    if (snap.exists) {
                        docData = snap.data();
                        try {
                            localStorage.setItem(cfg.docPrefix + v, JSON.stringify(docData));
                        } catch(eCache) {}
                        break;
                    }
                }
            }
            if (!docData) {
                pendingTab.close();
                alert('Quotation document not found for ' + inqKey);
                return;
            }

            const existingHubSheetUrl = docData.googleSheetUrl || findExistingGoogleSheetUrl(inqKey, '', cfg.id);
            const existingSyncState = findExistingGoogleSheetSyncState(inqKey, docData, cfg.id);
            const payload = buildHubDocCostingPayload(docData, inqKey);
            const expectedHubFileNameRaw = (window.SlwExcelGenerator && typeof window.SlwExcelGenerator.buildCostingDocFilename === 'function')
                ? window.SlwExcelGenerator.buildCostingDocFilename(payload)
                : '';
            const expectedHubFileName = formatWorkspaceSheetFileName(expectedHubFileNameRaw, cfg);

            if (existingHubSheetUrl && !forceRegenerate) {
                pendingTab.close();
                const initialPlan = computeSheetSyncPlan(payload, existingSyncState, true, false);
                const openTargetUrl = resolveBestExistingTabUrl(stripSheetUrlHash(existingHubSheetUrl), existingSyncState);
                showExistingSheetActionDialog(
                    inqKey,
                    openTargetUrl,
                    initialPlan,
                    (pickedIds) => exportInqQuotationToGoogleSheets(inqKey, true, btnEl, false, pickedIds, cfg.id),
                    () => exportInqQuotationToGoogleSheets(inqKey, true, btnEl, true, null, cfg.id),
                    { payload: payload, syncState: existingSyncState, sheetUrl: existingHubSheetUrl, expectedFileName: expectedHubFileName }
                );
                return;
            }

            // Live verification against Google Sheets (detects any option tab deleted directly inside Google Sheets!)
            let liveInspection = null;
            const lookupSheetUrl = existingHubSheetUrl || findExistingGoogleSheetUrl(inqKey, expectedHubFileName, cfg.id) || null;
            if (lookupSheetUrl && !forceAllOptions) {
                showNotification(`🔍 Checking live tabs inside ${cfg.shortLabel} Google Sheet for ${inqKey}...`, false, 6000);
                liveInspection = await inspectLiveGoogleSheetTabs(inqKey, lookupSheetUrl, expectedHubFileName, cfg.id);
            }

            const syncPlan = computeSheetSyncPlan(payload, existingSyncState, Boolean(lookupSheetUrl), forceAllOptions, liveInspection, selectedOptionIds);

            // If user clicked Sync (🔄) and all options STILL exist in live Google Sheet with 0 changes, do NOT duplicate!
            if (lookupSheetUrl && !syncPlan.sheetWasTrashed && syncPlan.isUpToDate && !forceAllOptions) {
                const openTargetUrl = resolveBestExistingTabUrl(stripSheetUrlHash(liveInspection?.sheetUrl || lookupSheetUrl), existingSyncState, liveInspection);
                const upToDateMsg = `✅ All ${syncPlan.allOptions.length} option(s) for ${inqKey} exist & are up-to-date! Opening Google Sheet...`;
                pendingTab.navigate(openTargetUrl, upToDateMsg);
                showNotification(upToDateMsg, false, 5000);
                return;
            }

            const webhookUrl = getGoogleSheetsWebhookUrl(cfg.id);
            const targetSheetUrl = syncPlan.sheetWasTrashed ? null : (liveInspection?.sheetUrl || lookupSheetUrl || null);
            const { deltaPayload, exportOptions } = buildDeltaPayloadAndOptions(payload, syncPlan, targetSheetUrl);
            exportOptions.folderName = cfg.folderName;
            if (expectedHubFileName) exportOptions.customFilename = expectedHubFileName;
            if (cfg.secretToken) exportOptions.secret = cfg.secretToken;
            if (cfg.id === 'travanora') {
                exportOptions.masterIndexMeta = buildTravaNoraMasterIndexMeta(payload, docData);
            }

            const skippedCount = syncPlan.unchanged.length;
            const recreatedCount = syncPlan.toSync.filter(x => x.status === 'deleted_in_sheet').length;
            const progressMsg = targetSheetUrl
                ? `🟢 Syncing ${syncPlan.toSync.length} option(s) for ${inqKey}${recreatedCount > 0 ? ` (${recreatedCount} deleted tab recreated)` : ''}${skippedCount > 0 ? ` — skipping ${skippedCount} unchanged` : ''}...`
                : `🟢 Creating ${cfg.shortLabel} Google Sheet for ${inqKey} (${syncPlan.toSync.length} option${syncPlan.toSync.length > 1 ? 's' : ''})...`;
            showNotification(progressMsg, false, 10000);

            const result = await window.SlwExcelGenerator.exportToGoogleSheets(deltaPayload, webhookUrl, exportOptions);

            if (result && result.sheetUrl) {
                const cleanBaseUrl = stripSheetUrlHash(result.sheetUrl);
                const finalOpenUrl = result.tabUrl || result.sheetUrl;
                const nextSyncState = buildNextSyncStateAfterExport(syncPlan, result, cleanBaseUrl);
                const addedArr = Array.isArray(result.addedTabNames) ? result.addedTabNames : [];
                const tabsLabel = addedArr.length > 0 ? addedArr.join(', ') : syncPlan.toSync.map(t => t.desiredTabName).join(', ');
                const actionMsg = result.isUpdated
                    ? (addedArr.length === 0 && syncPlan.legacyCheckExistingTabs
                        ? `✅ Google Sheet for ${inqKey} already had all option tabs! Linked & opened.`
                        : `✅ Google Sheet for ${inqKey} updated! Added: "${tabsLabel}"${skippedCount > 0 ? ` (${skippedCount} unchanged skipped)` : ''}.`)
                    : `✅ ${cfg.shortLabel} Google Sheet for ${inqKey} created in "${cfg.folderName}"!`;

                pendingTab.navigate(finalOpenUrl, actionMsg);
                if (cfg.id === 'travanora' && result.masterIndexUrl && window.travaNoraHubState) {
                    window.travaNoraHubState.masterIndexUrl = result.masterIndexUrl;
                    if (typeof window.applyTravaNoraHubVisibilityUI === 'function') window.applyTravaNoraHubVisibilityUI();
                }
                await saveGoogleSheetUrlToInq(inqKey, cleanBaseUrl, result.fileName || expectedHubFileName, nextSyncState, cfg.id);
                renderQuotationHubCards();
                showNotification(actionMsg, false, 6000);
            } else {
                throw new Error('Google did not return a valid Sheet URL');
            }
        } catch(err) {
            pendingTab.close();
            console.error('Error generating Google Sheet for INQ:', err);
            const errMsg = '⚠️ Google Sheets export error: ' + err.message;
            showNotification(errMsg, true, 8000);
            showSheetReadyBanner('', errMsg, true);
        } finally {
            setSheetButtonBusy(btnEl, false);
        }
    }

    async function downloadInqQuotationExcel(inqKey, explicitWs = null) {
        if (!inqKey) return;
        const cfg = _sheetsHubCfg(explicitWs || window.activeInqHubWorkspace || 'slw');
        try {
            let docData = null;
            const localRaw = localStorage.getItem(cfg.docPrefix + inqKey);
            if (localRaw) docData = JSON.parse(localRaw);
            if (!docData && typeof db !== 'undefined' && db) {
                const snap = await db.collection(cfg.collection).doc(inqKey).get();
                if (snap.exists) docData = snap.data();
            }
            if (!docData) {
                alert('Quotation document not found for ' + inqKey);
                return;
            }

            const costing = docData.costing || {};
            const cities = costing.availableCities || [];
            const tours = costing.availableTours || [];
            const transfers = costing.availableTransfers || [];
            const rates = docData.rates || costing.rates || {};
            const isMixActive = resolveSheetMixActive(costing, rates, cities);
            const pricingAdj = costing.pricingAdj || docData.pricingAdj || {};
            const settings = pricingAdj.settings || {};
            const cardMarkups = pricingAdj.cardMarkups || {};

            let includeChildExtra = false;
            let includeChildShare = false;
            if (typeof costing.includeChildExtraBed === 'boolean') {
                includeChildExtra = costing.includeChildExtraBed;
            } else if (typeof settings.includeChildExtraBed === 'boolean') {
                includeChildExtra = settings.includeChildExtraBed;
            } else if (typeof docData.includeChildExtraBed === 'boolean') {
                includeChildExtra = docData.includeChildExtraBed;
            } else {
                includeChildExtra = Boolean(rates && (rates.childExtra3 || rates.childExtra4 || rates.p3ChildExtra));
            }

            if (typeof costing.includeChildSharingBed === 'boolean') {
                includeChildShare = costing.includeChildSharingBed;
            } else if (typeof settings.includeChildSharingBed === 'boolean') {
                includeChildShare = settings.includeChildSharingBed;
            } else if (typeof docData.includeChildSharingBed === 'boolean') {
                includeChildShare = docData.includeChildSharingBed;
            } else {
                includeChildShare = Boolean(rates && (rates.childShare3 || rates.childShare4 || rates.p3ChildShare));
            }

            const hasChild = (includeChildExtra || includeChildShare);

            const transferPax = Math.max(1, Number(docData.transferPax) || Number(settings.numPeopleTransfer) || Number(docData.pax) || 2);
            const hotelDivisor = Math.max(1, Number(docData.hotelDivisor) || Number(settings.numPeopleHotel) || 2);
            const roe = parseFloat(settings.lkrRate) || parseFloat(docData.roe) || 10.8;
            const defaultMarkup = parseFloat(settings.markup) || 18;
            const m3 = parseFloat(cardMarkups['3star']?.adult?.pct) || defaultMarkup;
            const mMix = parseFloat(cardMarkups['mix']?.adult?.pct) || defaultMarkup;
            const m4 = parseFloat(cardMarkups['4star']?.adult?.pct) || defaultMarkup;
            const m3Extra = parseFloat(cardMarkups['3star']?.child_extra?.pct) || m3;
            const m3Share = parseFloat(cardMarkups['3star']?.child_sharing?.pct) || m3;
            const mMixExtra = parseFloat(cardMarkups['mix']?.child_extra?.pct) || mMix;
            const mMixShare = parseFloat(cardMarkups['mix']?.child_sharing?.pct) || mMix;
            const m4Extra = parseFloat(cardMarkups['4star']?.child_extra?.pct) || m4;
            const m4Share = parseFloat(cardMarkups['4star']?.child_sharing?.pct) || m4;

            let formattedMonthDate = docData.travelMonthDate || (docData.travelMonth && docData.travelYear ? `${docData.travelMonth}-${docData.travelYear}` : '');
            if (!formattedMonthDate) {
                const rawDocDate = docData.date || '';
                if (rawDocDate && rawDocDate.includes('-')) {
                    const parts = rawDocDate.split('-');
                    if (parts.length === 3) {
                        const d = new Date(rawDocDate);
                        if (!isNaN(d.getTime())) {
                            formattedMonthDate = d.toLocaleString('en-US', { month: 'short' }) + '-' + d.getFullYear();
                        }
                    } else if (parts.length === 2) {
                        formattedMonthDate = rawDocDate;
                    }
                } else if (rawDocDate) {
                    formattedMonthDate = rawDocDate;
                }
            }
            if (!formattedMonthDate) {
                formattedMonthDate = new Date().toLocaleString('en-US', { month: 'short' }) + '-' + new Date().getFullYear();
            }

            const paxText = docData.paxText || (String(transferPax).padStart(2, '0') + ' Pax');

            const payload = {
                title: docData.title || inqKey,
                pax: transferPax,
                transferPax: transferPax,
                hotelDivisor: hotelDivisor,
                paxText: paxText,
                inq: docData.inq || inqKey,
                monthDate: formattedMonthDate,
                roe: roe,
                markup3: m3,
                markupMix: mMix,
                markup4: m4,
                markupChildExtra3: m3Extra,
                markupChildShare3: m3Share,
                markupChildExtraMix: mMixExtra,
                markupChildShareMix: mMixShare,
                markupChildExtra4: m4Extra,
                markupChildShare4: m4Share,
                buffer: 1000,
                hasMix: isMixActive,
                hasChildPrices: hasChild,
                includeChildExtraBed: includeChildExtra,
                includeChildSharingBed: includeChildShare,
                isTplActive: Boolean(costing.isTplActive !== undefined ? costing.isTplActive : docData.isTplActive),
                tplRoomsCount: Number(costing.tplRoomsCount !== undefined ? costing.tplRoomsCount : docData.tplRoomsCount) || 1,
                totalRoomsCount: Number(costing.totalRoomsCount !== undefined ? costing.totalRoomsCount : docData.totalRoomsCount) || 1,
                tplRate3: Number(costing.tplRate3 !== undefined ? costing.tplRate3 : docData.tplRate3) || 800,
                tplRate4: Number(costing.tplRate4 !== undefined ? costing.tplRate4 : docData.tplRate4) || 1000,
                tplRate5: Number(costing.tplRate5 !== undefined ? costing.tplRate5 : docData.tplRate5) || 1200,
                childExtraLabel: docData.childExtraLabel || costing.childExtraLabel || 'Per Child (With Extra Bed)',
                childShareLabel: docData.childShareLabel || costing.childShareLabel || 'Per Child (Sharing Bed)',
                cities: (Array.isArray(cities) ? cities : []).filter(c => c.selected !== false),
                tours: (Array.isArray(tours) ? tours : []).filter(t => t.selected !== false),
                transfers: (Array.isArray(transfers) ? transfers : []).filter(t => t.selected !== false),
                days: docData.itinerary && docData.itinerary.days ? docData.itinerary.days : null,
                options: docData.itinerary && docData.itinerary.options ? docData.itinerary.options : null,
                inclusions: docData.itinerary && docData.itinerary.inclusions ? docData.itinerary.inclusions : null,
                exclusions: docData.itinerary && docData.itinerary.exclusions ? docData.itinerary.exclusions : null,
                rates: {
                    p3: cleanLkrNumber(rates.p3),
                    pMix: isMixActive ? cleanLkrNumber(rates.pMix) : null,
                    p4: cleanLkrNumber(rates.p4),
                    childExtra3: includeChildExtra ? cleanLkrNumber(rates.childExtra3 || rates.p3ChildExtra) : null,
                    childShare3: includeChildShare ? cleanLkrNumber(rates.childShare3 || rates.p3ChildShare) : null,
                    childExtraMix: (isMixActive && includeChildExtra) ? cleanLkrNumber(rates.childExtraMix || rates.pMixChildExtra) : null,
                    childShareMix: (isMixActive && includeChildShare) ? cleanLkrNumber(rates.childShareMix || rates.pMixChildShare) : null,
                    childExtra4: includeChildExtra ? cleanLkrNumber(rates.childExtra4 || rates.p4ChildExtra) : null,
                    childShare4: includeChildShare ? cleanLkrNumber(rates.childShare4 || rates.p4ChildShare) : null
                }
            };

            if (Array.isArray(docData.packages) && docData.packages.length > 1) {
                payload.packages = docData.packages;
            }

            if (window.SlwExcelGenerator) {
                showNotification('📊 Generating Excel for ' + inqKey + (payload.packages ? ` (${payload.packages.length} Packages)` : '') + '...', false);
                await window.SlwExcelGenerator.downloadCostingExcel(payload);
                showNotification('✅ Excel for ' + inqKey + ' downloaded!', false);
            }
        } catch(err) {
            console.error('Error downloading INQ Excel:', err);
            showNotification('⚠️ Error generating Excel: ' + err.message, true);
        }
    }
