// ══════════════════════════════════════════════════════════════════════════════
// DUAL INQ HUB WORKSPACE & ADMIN ACCESS CONTROL ENGINE
// Supports completely isolated hubs:
//   - "slw"       -> Sun Leisure World / BP Travel (Default)
//   - "travanora" -> TravaNora Travel (travanoratravel@gmail.com, Admin-whitelisted)
// ══════════════════════════════════════════════════════════════════════════════

(function (window) {
    'use strict';

    window.activeInqHubWorkspace = 'slw';
    window.activeLoadedInqWorkspace = null;

    window.travaNoraHubState = {
        ready: false,
        allowed: false,
        username: '',
        gmail: 'travanoratravel@gmail.com',
        driveFolderName: 'TravaNora Travel Costings',
        masterIndexUrl: '',
        gasWebhookUrl: '',
        secretToken: ''
    };

    let unsubTnConfig = null;
    let unsubTnSecrets = null;
    let unsubTnIndex = null;
    let tnUrlParamHandled = false;

    function getLoggedInUsername() {
        try {
            if (typeof auth !== 'undefined' && auth && auth.currentUser && auth.currentUser.email && typeof window.bpEmailToUsername === 'function') {
                return window.bpEmailToUsername(auth.currentUser.email).toLowerCase().trim();
            }
        } catch (e) {}
        return String(sessionStorage.getItem('slw_user_v3') || localStorage.getItem('slw_user_v3') || '').toLowerCase().trim();
    }

    window.canAccessTravaNoraHub = function () {
        return Boolean(window.travaNoraHubState && window.travaNoraHubState.allowed === true);
    };

    window.getInqHubConfig = function (workspace) {
        const requested = String(workspace || window.activeInqHubWorkspace || 'slw').toLowerCase().trim();
        const safeWs = (requested === 'travanora' && window.canAccessTravaNoraHub()) ? 'travanora' : 'slw';

        if (safeWs === 'travanora') {
            return {
                id: 'travanora',
                label: 'TravaNora Travel',
                shortLabel: 'TravaNora',
                gmail: window.travaNoraHubState.gmail || 'travanoratravel@gmail.com',
                collection: 'travanora_quotations',
                indexDoc: 'travanora_quotation_index',
                indexStorageKey: 'TRAVANORA_INQ_QUOTATION_INDEX',
                legacyIndexStorageKey: null,
                docPrefix: 'TRAVANORA_INQ_DOC_',
                sheetRegistryKey: 'TRAVANORA_GOOGLE_SHEET_REGISTRY',
                folderName: window.travaNoraHubState.driveFolderName || 'TravaNora Travel Costings',
                inqPrefix: 'TN-',
                filePrefix: 'TravaNora - ',
                itineraryUrl: 'TravaNora/index.html',
                webhookUrl: (window.travaNoraHubState.gasWebhookUrl || '').trim(),
                secretToken: (window.travaNoraHubState.secretToken || '').trim(),
                masterIndexUrl: (window.travaNoraHubState.masterIndexUrl || '').trim(),
                backupPrefix: 'travanora_inq_quotations_backup_',
                backupType: 'TRAVANORA_QUOTATION_BACKUP',
                activePointerKey: 'TRAVANORA_ACTIVE_INQ'
            };
        }

        const slwWebhook = (typeof DEFAULT_GOOGLE_SHEETS_WEBHOOK_URL !== 'undefined')
            ? (localStorage.getItem('bp_sheets_webhook_url') || DEFAULT_GOOGLE_SHEETS_WEBHOOK_URL)
            : (localStorage.getItem('bp_sheets_webhook_url') || '');

        return {
            id: 'slw',
            label: 'Sun Leisure World (BP Travel)',
            shortLabel: 'BP Travel',
            gmail: '',
            collection: 'slw_quotations',
            indexDoc: 'quotation_index',
            indexStorageKey: 'SLW_INQ_QUOTATION_INDEX',
            legacyIndexStorageKey: 'slw_quotation_index',
            docPrefix: 'SLW_INQ_DOC_',
            sheetRegistryKey: 'SLW_GOOGLE_SHEET_REGISTRY',
            folderName: 'BP Travel Costings',
            inqPrefix: 'INQ-',
            filePrefix: '',
            itineraryUrl: 'archives/Itinerary_Builder_App New.html',
            webhookUrl: slwWebhook,
            secretToken: '',
            masterIndexUrl: '',
            backupPrefix: 'slw_inq_quotations_backup_',
            backupType: 'SLW_QUOTATION_BACKUP',
            activePointerKey: 'SLW_ACTIVE_INQ'
        };
    };

    window.getActiveInqHubConfig = function () {
        return window.getInqHubConfig(window.activeInqHubWorkspace);
    };

    window.getLoadedOrActiveInqWorkspace = function () {
        const cand = window.activeLoadedInqWorkspace || window.activeInqHubWorkspace || 'slw';
        return (cand === 'travanora' && window.canAccessTravaNoraHub()) ? 'travanora' : 'slw';
    };

    window.getSaveModalTargetWorkspace = function () {
        const sel = document.getElementById('saveQuotationWorkspaceSelect');
        if (sel && window.canAccessTravaNoraHub()) {
            const val = String(sel.value || '').toLowerCase().trim();
            if (val === 'travanora' || val === 'slw') return val;
        }
        return window.getLoadedOrActiveInqWorkspace();
    };

    window.getTravaNoraCachedIndexCount = function () {
        if (!window.canAccessTravaNoraHub()) return 0;
        try {
            const raw = localStorage.getItem('TRAVANORA_INQ_QUOTATION_INDEX');
            if (raw) {
                const arr = JSON.parse(raw);
                return Array.isArray(arr) ? arr.length : 0;
            }
        } catch (e) {}
        return 0;
    };

    window.updateTravaNoraCountBadge = function (explicitCount = null) {
        const badge = document.getElementById('travanoraQuotationHubCountBadge');
        if (!badge) return;
        const cnt = (typeof explicitCount === 'number') ? explicitCount : window.getTravaNoraCachedIndexCount();
        badge.innerText = String(cnt);
    };

    function purgeTravaNoraLocalCache() {
        try {
            const keysToDelete = [];
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith('TRAVANORA_')) {
                    keysToDelete.push(k);
                }
            }
            keysToDelete.forEach(k => localStorage.removeItem(k));
        } catch (e) {}
    }

    function stopTravaNoraSecretListeners() {
        if (typeof unsubTnSecrets === 'function') { unsubTnSecrets(); unsubTnSecrets = null; }
        if (typeof unsubTnIndex === 'function') { unsubTnIndex(); unsubTnIndex = null; }
    }

    function startTravaNoraAuthorizedListeners() {
        if (typeof db === 'undefined' || !db) return;
        if (!unsubTnSecrets) {
            unsubTnSecrets = db.collection('slw_settings').doc('travanora_secrets').onSnapshot(doc => {
                const d = doc.exists ? (doc.data() || {}) : {};
                window.travaNoraHubState.gasWebhookUrl = String(d.gasWebhookUrl || '').trim();
                window.travaNoraHubState.secretToken = String(d.secretToken || '').trim();
                window.applyTravaNoraHubVisibilityUI();
            }, err => {
                console.warn('travanora_secrets sync warning:', err);
            });
        }
        if (!unsubTnIndex) {
            unsubTnIndex = db.collection('slw_settings').doc('travanora_quotation_index').onSnapshot(doc => {
                const items = (doc.exists && Array.isArray(doc.data()?.items)) ? doc.data().items : [];
                window.updateTravaNoraCountBadge(items.length);
                if (window.activeInqHubWorkspace === 'travanora' && typeof inqQuotationIndex !== 'undefined') {
                    // Keep index count synced subtly
                    if (items.length > 0 && inqQuotationIndex.length === 0) {
                        localStorage.setItem('TRAVANORA_INQ_QUOTATION_INDEX', JSON.stringify(items));
                        if (typeof loadHubIndexFromLocalCache === 'function') {
                            loadHubIndexFromLocalCache('travanora');
                        }
                    }
                }
            }, err => {
                console.warn('travanora_quotation_index badge sync warning:', err);
            });
        }
    }

    window.applyTravaNoraHubVisibilityUI = function () {
        const allowed = window.canAccessTravaNoraHub();

        const topBtn = document.getElementById('btnOpenTravaNoraHub');
        if (topBtn) {
            topBtn.classList.toggle('hidden', !allowed);
            topBtn.style.display = allowed ? '' : 'none';
        }

        const switcherBar = document.getElementById('hubWorkspaceSwitcherBar');
        if (switcherBar) {
            switcherBar.classList.toggle('hidden', !allowed);
            switcherBar.style.display = allowed ? '' : 'none';
        }

        const saveWsRow = document.getElementById('saveQuotationWorkspaceRow');
        if (saveWsRow) {
            saveWsRow.classList.toggle('hidden', !allowed);
            saveWsRow.style.display = allowed ? '' : 'none';
        }

        const masterIdxBtn = document.getElementById('tnMasterIndexQuickBtn');
        if (masterIdxBtn) {
            const showIdx = allowed && window.activeInqHubWorkspace === 'travanora' && Boolean(window.travaNoraHubState.masterIndexUrl);
            masterIdxBtn.classList.toggle('hidden', !showIdx);
            masterIdxBtn.style.display = showIdx ? 'inline-flex' : 'none';
            if (showIdx) masterIdxBtn.href = window.travaNoraHubState.masterIndexUrl;
        }

        const gasStatusPill = document.getElementById('tnHubGasStatusPill');
        if (gasStatusPill) {
            const isTn = allowed && window.activeInqHubWorkspace === 'travanora';
            gasStatusPill.classList.toggle('hidden', !isTn);
            gasStatusPill.style.display = isTn ? 'inline-flex' : 'none';
            if (isTn) {
                if (window.travaNoraHubState.gasWebhookUrl) {
                    gasStatusPill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-purple-100 text-purple-900 border border-purple-300';
                    gasStatusPill.innerHTML = `<i class="fab fa-google-drive text-purple-700"></i> ${window.travaNoraHubState.gmail}`;
                } else {
                    gasStatusPill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300';
                    gasStatusPill.innerHTML = `<i class="fas fa-exclamation-triangle text-amber-600"></i> Sheet Script URL Pending (Admin)`;
                }
            }
        }

        window.updateTravaNoraCountBadge();
        window.applyHubModalWorkspaceTheme();
    };

    window.applyHubModalWorkspaceTheme = function () {
        const isTn = window.activeInqHubWorkspace === 'travanora' && window.canAccessTravaNoraHub();
        const modalBox = document.getElementById('quotationHubModalContent');
        const iconBox = document.getElementById('hubModalHeaderIcon');
        const titleEl = document.getElementById('hubModalHeaderTitle');
        const subEl = document.getElementById('hubModalHeaderSubtitle');
        const tabSlw = document.getElementById('hubTabBtn-slw');
        const tabTn = document.getElementById('hubTabBtn-travanora');

        if (modalBox) {
            modalBox.classList.toggle('border-purple-400', isTn);
            modalBox.classList.toggle('border-blue-200', !isTn);
        }
        if (iconBox) {
            if (isTn) {
                iconBox.className = 'w-12 h-12 rounded-xl bg-gradient-to-tr from-slate-900 via-purple-900 to-purple-600 text-white flex items-center justify-center text-2xl shadow-md shrink-0 overflow-hidden p-1.5 border border-purple-300';
                iconBox.innerHTML = '<img src="TravaNora/Logo.png" alt="TravaNora" class="w-full h-full object-contain rounded-full bg-white p-0.5">';
            } else {
                iconBox.className = 'w-12 h-12 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-700 text-white flex items-center justify-center text-2xl shadow-md shrink-0';
                iconBox.innerHTML = '<i class="fas fa-folder-open"></i>';
            }
        }
        if (titleEl) {
            titleEl.innerHTML = isTn
                ? 'TravaNora Travel — INQ Quotation Hub <span class="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-300 font-bold">PRIVATE</span>'
                : 'INQ Quotation Hub &amp; Cloud Archive';
        }
        if (subEl) {
            subEl.innerHTML = isTn
                ? `Dedicated TravaNora cost sheets • Saved to <strong>${window.travaNoraHubState.driveFolderName}</strong> (${window.travaNoraHubState.gmail})`
                : 'Instant lookup, costing recovery &amp; itinerary loader for client inquiries';
        }
        if (tabSlw) {
            tabSlw.className = !isTn
                ? 'px-3.5 py-2 rounded-lg text-xs font-extrabold bg-indigo-600 text-white shadow transition flex items-center gap-1.5'
                : 'px-3.5 py-2 rounded-lg text-xs font-bold bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 transition flex items-center gap-1.5';
        }
        if (tabTn) {
            tabTn.className = isTn
                ? 'px-3.5 py-2 rounded-lg text-xs font-extrabold bg-gradient-to-r from-purple-800 to-purple-600 text-white shadow transition flex items-center gap-1.5'
                : 'px-3.5 py-2 rounded-lg text-xs font-bold bg-white text-purple-800 border border-purple-300 hover:bg-purple-50 transition flex items-center gap-1.5';
        }

        const storageBarWrap = document.getElementById('hubStorageMonitorBox');
        if (storageBarWrap) {
            storageBarWrap.className = isTn
                ? 'mb-5 p-4 bg-gradient-to-br from-slate-950 via-purple-950 to-slate-900 text-white rounded-xl shadow-md border border-purple-700/60 flex flex-col md:flex-row items-start md:items-center justify-between gap-4'
                : 'mb-5 p-4 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white rounded-xl shadow-md border border-indigo-900/60 flex flex-col md:flex-row items-start md:items-center justify-between gap-4';
        }
    };

    window.onSaveModalWorkspaceChanged = function () {
        const targetWs = window.getSaveModalTargetWorkspace();
        const cfg = window.getInqHubConfig(targetWs);
        const hintEl = document.getElementById('saveQuotationWorkspaceHint');
        const inqInput = document.getElementById('saveQuotationInqInput');
        const btnSubmit = document.getElementById('btnSaveQuotationSubmit');
        const modalTitle = document.getElementById('saveQuotationModalTitle');

        if (hintEl) {
            if (targetWs === 'travanora') {
                hintEl.innerHTML = `<span class="text-purple-800 font-bold"><i class="fas fa-shield-alt"></i> Saving to TravaNora Private Hub</span> (${cfg.gmail} • Folder: ${cfg.folderName})`;
            } else {
                hintEl.innerHTML = `<span class="text-indigo-700 font-semibold"><i class="fas fa-building"></i> Saving to Sun Leisure World / BP Travel Hub</span>`;
            }
        }

        // If user switched workspace from loaded INQ's workspace, adjust INQ prefix cleanly so we don't collide
        const isSwitchingAway = window.activeLoadedInqKey && window.activeLoadedInqWorkspace && window.activeLoadedInqWorkspace !== targetWs;
        if (isSwitchingAway) {
            if (inqInput && (inqInput.value === window.activeLoadedInqKey || !inqInput.value)) {
                inqInput.value = cfg.inqPrefix + Math.floor(10000 + Math.random() * 90000);
            }
            if (modalTitle) {
                modalTitle.innerHTML = targetWs === 'travanora'
                    ? `<i class="fas fa-clone text-purple-600"></i> Save Copy to TravaNora Hub`
                    : `<i class="fas fa-clone text-indigo-600"></i> Save Copy to BP Travel Hub`;
            }
            if (btnSubmit) {
                const sp = btnSubmit.querySelector('span');
                const txt = targetWs === 'travanora' ? 'Save to TravaNora Hub' : 'Save to BP Travel Hub';
                if (sp) sp.innerText = txt; else btnSubmit.innerText = txt;
            }
            const existingBox = document.getElementById('saveQuotationExistingPackagesBox');
            if (existingBox) existingBox.style.display = 'none';
        }
        if (typeof checkSaveQuotationInqPackages === 'function' && inqInput) {
            checkSaveQuotationInqPackages(inqInput.value, targetWs);
        }
    };

    window.switchInqHubWorkspace = async function (targetWs, triggerCloudSync = true) {
        const ws = String(targetWs || 'slw').toLowerCase().trim();
        if (ws === 'travanora' && !window.canAccessTravaNoraHub()) {
            if (typeof showNotification === 'function') {
                showNotification('🔒 Access Denied: Only Admin-approved users can open TravaNora INQ Hub.', true);
            }
            return false;
        }
        window.activeInqHubWorkspace = (ws === 'travanora') ? 'travanora' : 'slw';
        window.applyTravaNoraHubVisibilityUI();

        if (typeof loadHubIndexFromLocalCache === 'function') {
            loadHubIndexFromLocalCache(window.activeInqHubWorkspace);
        }
        if (typeof updateQuotationHubCountBadge === 'function') updateQuotationHubCountBadge();
        if (typeof updateQuotationStorageStats === 'function') updateQuotationStorageStats();
        if (typeof renderQuotationHubCards === 'function') renderQuotationHubCards();

        if (triggerCloudSync && typeof syncInqQuotationsFromCloud === 'function') {
            await syncInqQuotationsFromCloud(false, window.activeInqHubWorkspace);
        }
        return true;
    };

    window.openTravaNoraQuotationHubModal = async function () {
        if (!window.canAccessTravaNoraHub()) {
            if (typeof showNotification === 'function') {
                showNotification('🔒 Access Denied: Only Admin-approved users can open TravaNora INQ Hub.', true);
            }
            return;
        }
        await window.switchInqHubWorkspace('travanora', false);
        if (typeof openModal === 'function') openModal('quotationHubModal');
        if (typeof syncInqQuotationsFromCloud === 'function') {
            syncInqQuotationsFromCloud(false, 'travanora');
        }
        setTimeout(() => {
            const inp = document.getElementById('hubSearchInput');
            if (inp) inp.focus();
        }, 150);
    };

    window.initTravaNoraHubAccess = async function () {
        try {
            if (window.bpAuthReady) await window.bpAuthReady;
        } catch (e) {}

        const uname = getLoggedInUsername();
        window.travaNoraHubState.username = uname;

        if (!uname || typeof db === 'undefined' || !db) {
            window.travaNoraHubState.ready = true;
            window.travaNoraHubState.allowed = false;
            window.applyTravaNoraHubVisibilityUI();
            return false;
        }

        if (unsubTnConfig) { unsubTnConfig(); unsubTnConfig = null; }

        return new Promise((resolve) => {
            let resolved = false;
            unsubTnConfig = db.collection('slw_settings').doc('travanora_config').onSnapshot(doc => {
                const d = doc.exists ? (doc.data() || {}) : {};
                const allowedArr = Array.isArray(d.allowedUsers)
                    ? d.allowedUsers.map(u => String(u).toLowerCase().trim()).filter(Boolean)
                    : [];
                const isAllowed = (uname === 'admin') || allowedArr.includes(uname);
                const wasAllowed = window.travaNoraHubState.allowed;

                window.travaNoraHubState.ready = true;
                window.travaNoraHubState.allowed = isAllowed;
                window.travaNoraHubState.gmail = String(d.gmail || 'travanoratravel@gmail.com').trim();
                window.travaNoraHubState.driveFolderName = String(d.driveFolderName || 'TravaNora Travel Costings').trim();
                window.travaNoraHubState.masterIndexUrl = String(d.masterIndexUrl || '').trim();

                if (isAllowed) {
                    startTravaNoraAuthorizedListeners();
                } else {
                    stopTravaNoraSecretListeners();
                    window.travaNoraHubState.gasWebhookUrl = '';
                    window.travaNoraHubState.secretToken = '';
                    purgeTravaNoraLocalCache();
                    if (wasAllowed || window.activeInqHubWorkspace === 'travanora' || window.activeLoadedInqWorkspace === 'travanora') {
                        if (window.activeLoadedInqWorkspace === 'travanora' && typeof clearActiveLoadedInq === 'function') {
                            clearActiveLoadedInq();
                        }
                        window.switchInqHubWorkspace('slw', false);
                        if (typeof showNotification === 'function') {
                            showNotification('🔒 Your access to TravaNora INQ Hub was revoked by Admin.', true);
                        }
                    }
                }

                window.applyTravaNoraHubVisibilityUI();

                // Support direct link: tour_costing.html?hub=travanora
                if (!tnUrlParamHandled && isAllowed) {
                    tnUrlParamHandled = true;
                    try {
                        const params = new URLSearchParams(window.location.search || '');
                        if (params.get('hub') === 'travanora') {
                            window.openTravaNoraQuotationHubModal();
                        }
                    } catch (eUrl) {}
                }

                if (!resolved) {
                    resolved = true;
                    resolve(isAllowed);
                }
            }, err => {
                console.warn('travanora_config access check failed:', err);
                const fallbackAdmin = (uname === 'admin');
                window.travaNoraHubState.ready = true;
                window.travaNoraHubState.allowed = fallbackAdmin;
                if (fallbackAdmin) startTravaNoraAuthorizedListeners();
                window.applyTravaNoraHubVisibilityUI();
                if (!resolved) {
                    resolved = true;
                    resolve(fallbackAdmin);
                }
            });
        });
    };
})(typeof window !== 'undefined' ? window : globalThis);
