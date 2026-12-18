// ═══════════════════════════════════════════════════════════════════════════
// SUN LEISURE WORLD — BOOKING CONFIRMATION VOUCHER STUDIO ENGINE
// Pixel-exact renderer + Master DB / INQ Hub / Passport Scanner integrations
// ═══════════════════════════════════════════════════════════════════════════

(function () {
  'use strict';

  const DRAFT_STORAGE_KEY = 'SLW_BOOKING_CONFIRMATION_DRAFT_V1';
  const HISTORY_STORAGE_KEY = 'SLW_BOOKING_CONFIRMATIONS_HISTORY_V1';
  const FAV_HOTELS_STORAGE_KEY = 'SLW_BOOKING_FAV_HOTELS_V1';
  const MASTER_DB_STORAGE_KEY = 'SLW_Master_Inventory';
  const INQ_INDEX_STORAGE_KEY = 'SLW_INQ_QUOTATION_INDEX';
  const INQ_DOC_PREFIX = 'SLW_INQ_DOC_';

  const DEFAULT_FAVORITE_HOTELS = [
    { name: 'Tango Vibrant Hotel Bangkok', city: 'Bangkok' },
    { name: 'Picnic Hotel', city: 'Bangkok' },
    { name: 'De Prime Hotel', city: 'Bangkok' },
    { name: 'Century Park Hotel', city: 'Bangkok' },
    { name: 'Baiyoke Boutique Hotel', city: 'Bangkok' },
    { name: 'Citrus Patong -Patong', city: 'Phuket' },
    { name: 'Andakira Hotel', city: 'Phuket' },
    { name: 'AIM Hotel', city: 'Phuket' },
    { name: 'Patong Lodge Hotel', city: 'Phuket' },
    { name: 'Baron Beach Resort Pattaya', city: 'Pattaya' },
    { name: 'Grand Bella Hotel', city: 'Pattaya' },
    { name: 'Sunbeam Hotel', city: 'Pattaya' },
    { name: 'Days Inn Ao Nang Krabi', city: 'Krabi' },
    { name: 'Aonang Princeville Villa Resort & Spa', city: 'Krabi' },
    { name: 'Duangtawan Hotel', city: 'Chiang Mai' }
  ];

  const QUICK_TIME_CHIPS = ['-', '07:30', '08:30', '09:00', '13:30', '17:00'];

  const DEFAULT_TEMPLATE = {
    companyName: 'SUN LEISURE WORLD CORPORATION',
    gstin: '0105554069478',
    tatLicense: '14/0275',
    shaPlusId: 'E0186',
    companyAddress: 'Suite 50 CEO SUITE, BANGKOK Athenee Tower, 23rd Floor, 63 Wireless Road , Lumpini , Pathumwan , Bangkok 10330 THAILAND',
    companyEmail: 'rsvn@sunleisureworld.com',
    companyWebsite: 'www.sunleisureworld.com',
    nominatedText: 'Nominated for 2014-2024',
    bannerTitle: 'Booking Confirmation',
    customerService: '+66814409926',
    assistanceText: 'For any assistance regarding your tour package',
    footerCompany: 'SUN LEISURE WORLD CORPORATION CO.,LTD',
    authorizeLabel: 'Authorize Signature',
    specialNoteTitle: 'Special Note:-',
    specialNote: '* Please note that a refundable security deposit can be requested from you by the hotel management. Then you will have to give that amount per room basis. The deposit amount given will be refunded to you at the checkout time from hotel.'
  };

  const DEFAULT_INCLUSIONS = [
    '07N Hotel Accommodation with **Breakfast***',
    'Airport - Hotel - Airport Private Transfer',
    'Admission fees & transfers per above mentioned program'
  ];

  const DEFAULT_EXCLUSIONS = [
    'Flight Ticket',
    'Others not Mentioned in the Itinerary'
  ];

  const COMMON_TRANSFERS = [
    { name: 'Private transfer from Bangkok Airport to Bangkok Hotel', location: 'Bangkok' },
    { name: 'PVT Transfer Bangkok Hotel to Bangkok Airport', location: 'Bangkok' },
    { name: 'Arrival at Phuket Airport and Transfer to Phuket Hotel Pvt Basis', location: 'Phuket' },
    { name: 'Private Transfer Phuket Hotel to Phuket Airport', location: 'Phuket' },
    { name: 'Private Arrival at Bangkok Airport and Transfer to Pattaya Hotel', location: 'Pattaya' },
    { name: 'Private Transfer Pattaya Hotel to Bangkok Hotel', location: 'Pattaya' },
    { name: 'Private Transfer Pattaya Hotel to Bangkok Airport', location: 'Pattaya' },
    { name: 'Private Transfer Phuket Hotel to Krabi Hotel', location: 'Krabi' },
    { name: 'Private Transfer Krabi Hotel to Phuket Airport', location: 'Krabi' },
    { name: 'Private Transfer Krabi Airport to Krabi Hotel', location: 'Krabi' },
    { name: 'Private Transfer Krabi Hotel to Krabi Airport', location: 'Krabi' },
    { name: 'Private Transfer Chiang Mai Airport to Chiang Mai Hotel', location: 'Chiang Mai' },
    { name: 'Private Transfer Chiang Mai Hotel to Chiang Mai Airport', location: 'Chiang Mai' }
  ];

  const PACKAGE_PRESETS = [
    {
      id: 'bkk_3n',
      title: '03N 04D Bangkok',
      badge: 'Best Seller',
      summary: '3N Bangkok • Chao Phraya Cruise • Dream World with Lunch • Airport Transfers',
      cities: [{ name: 'Bangkok', nights: 3, defaultHotel: 'Tango Vibrant Hotel Bangkok' }],
      experiences: [
        { day: 0, particular: 'Private transfer from Bangkok Airport to Bangkok Hotel', type: 'Pvt', time: '-', remarks: 'Flight No.' },
        { day: 1, particular: 'Dream World with Snow Town and Lunch - Super Visa', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 2, particular: 'Chao Phraya Princess Cruise Dinner', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 3, particular: 'PVT Transfer Bangkok Hotel to Bangkok Airport', type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' }
      ]
    },
    {
      id: 'bkk_4n',
      title: '04N 05D Bangkok',
      badge: 'Popular',
      summary: '4N Bangkok • City Tour • Dream World • Safari World • Chao Phraya Cruise',
      cities: [{ name: 'Bangkok', nights: 4, defaultHotel: 'Tango Vibrant Hotel Bangkok' }],
      experiences: [
        { day: 0, particular: 'Private transfer from Bangkok Airport to Bangkok Hotel', type: 'Pvt', time: '-', remarks: 'Flight No.' },
        { day: 1, particular: 'Bangkok Temple and City Tour (Marble temple, Golden Buddha )', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 2, particular: 'Dream World with Snow Town and Lunch - Super Visa', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 3, particular: 'Safari World & Marine Park with Lunch', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 3, particular: 'Chao Phraya Princess Cruise Dinner', type: 'Pvt', time: '17:00', remarks: '' },
        { day: 4, particular: 'PVT Transfer Bangkok Hotel to Bangkok Airport', type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' }
      ]
    },
    {
      id: 'pat_2n_bkk_3n',
      title: '02N Pattaya + 03N Bangkok',
      badge: 'Top Pick',
      summary: '2N Pattaya + 3N Bangkok • Coral Island • Pattaya City • Dream World • Cruise',
      cities: [
        { name: 'Pattaya', nights: 2, defaultHotel: 'Baron Beach Resort Pattaya' },
        { name: 'Bangkok', nights: 3, defaultHotel: 'Tango Vibrant Hotel Bangkok' }
      ],
      experiences: [
        { day: 0, particular: 'Private Arrival at Bangkok Airport and Transfer to Pattaya Hotel', type: 'Pvt', time: '-', remarks: 'Flight No.' },
        { day: 1, particular: 'Coral Island tour with Lunch', type: 'Join', time: '09:00', remarks: '' },
        { day: 2, particular: 'Pattaya City Tour - Big Buddha & Viewpoint', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 2, particular: 'Private Transfer Pattaya Hotel to Bangkok Hotel', type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 3, particular: 'Dream World with Snow Town and Lunch - Super Visa', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 4, particular: 'Chao Phraya Princess Cruise Dinner', type: 'Pvt', time: '17:00', remarks: '' },
        { day: 5, particular: 'PVT Transfer Bangkok Hotel to Bangkok Airport', type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' }
      ]
    },
    {
      id: 'bkk_5n_pkt_2n',
      title: '05N Bangkok + 02N Phuket',
      badge: 'SLW Classic',
      summary: '5N Bangkok + 2N Phuket • City Tours • Coral Island • Tiger Park • Cruise • Phi Phi',
      cities: [
        { name: 'Bangkok', nights: 5, defaultHotel: 'Tango Vibrant Hotel Bangkok' },
        { name: 'Phuket', nights: 2, defaultHotel: 'Citrus Patong -Patong' }
      ],
      experiences: [
        { day: 0, particular: 'Private transfer from Bangkok Airport to Bangkok Hotel', type: 'Pvt', time: '-', remarks: 'Flight No.' },
        { day: 1, particular: 'Bangkok Temple and City Tour (Marble temple, Golden Buddha )', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 2, particular: 'Coral Island tour with Lunch', type: 'Join', time: '09:00', remarks: '' },
        { day: 2, particular: 'Tiger Park Pattaya walk around (Tickets Only)', type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 4, particular: 'Chao Phraya Princess Cruise Dinner', type: 'Pvt', time: '17:00', remarks: '' },
        { day: 5, particular: 'PVT Transfer Bangkok Hotel to Bangkok Airport', type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 5, particular: 'Arrival at Phuket Airport and Transfer to Phuket Hotel Pvt Basis', type: 'Pvt', time: '-', remarks: 'Domestic Flight' },
        { day: 5, particular: 'Phuket City Tour: Wat Chalong, Big Buddha & Landmark View Points Tour Start 01.30Pm', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 6, particular: 'Phi Phi Island, Maya Bay & Khai Island Speedboat Full Day Tour National Park with Lunch', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 7, particular: 'Private Transfer Phuket Hotel to Phuket Airport', type: 'Pvt', time: '-', remarks: 'Flight No.' }
      ]
    },
    {
      id: 'pkt_3n',
      title: '03N 04D Phuket',
      badge: 'Island Tour',
      summary: '3N Phuket • Phuket City Tour • Phi Phi Speedboat • James Bond Island',
      cities: [{ name: 'Phuket', nights: 3, defaultHotel: 'Citrus Patong -Patong' }],
      experiences: [
        { day: 0, particular: 'Arrival at Phuket Airport and Transfer to Phuket Hotel Pvt Basis', type: 'Pvt', time: '-', remarks: 'Flight No.' },
        { day: 0, particular: 'Phuket City Tour: Wat Chalong, Big Buddha & Landmark View Points', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 1, particular: 'Phi Phi Island, Maya Bay & Khai Island Speedboat Full Day Tour National Park with Lunch', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 2, particular: 'James Bond Island Tour & Long Tail Boat Full Day Tour with Lunch', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 3, particular: 'Private Transfer Phuket Hotel to Phuket Airport', type: 'Pvt', time: '-', remarks: 'Flight No.' }
      ]
    },
    {
      id: 'pkt_2n_bkk_3n',
      title: '02N Phuket + 03N Bangkok',
      badge: 'Best Combo',
      summary: '2N Phuket + 3N Bangkok • Phi Phi Island • City Tour • Dream World • Cruise',
      cities: [
        { name: 'Phuket', nights: 2, defaultHotel: 'Citrus Patong -Patong' },
        { name: 'Bangkok', nights: 3, defaultHotel: 'Tango Vibrant Hotel Bangkok' }
      ],
      experiences: [
        { day: 0, particular: 'Arrival at Phuket Airport and Transfer to Phuket Hotel Pvt Basis', type: 'Pvt', time: '-', remarks: 'Flight No.' },
        { day: 1, particular: 'Phi Phi Island, Maya Bay & Khai Island Speedboat Full Day Tour National Park with Lunch', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 2, particular: 'Private Transfer Phuket Hotel to Phuket Airport', type: 'Pvt', time: '-', remarks: 'Domestic Flight' },
        { day: 2, particular: 'Private transfer from Bangkok Airport to Bangkok Hotel', type: 'Pvt', time: '-', remarks: 'Domestic Flight' },
        { day: 3, particular: 'Dream World with Snow Town and Lunch - Super Visa', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 4, particular: 'Chao Phraya Princess Cruise Dinner', type: 'Pvt', time: '17:00', remarks: '' },
        { day: 5, particular: 'PVT Transfer Bangkok Hotel to Bangkok Airport', type: 'Pvt', time: '-', remarks: 'Flight No.' }
      ]
    },
    {
      id: 'pkt_3n_kb_2n',
      title: '03N Phuket + 02N Krabi',
      badge: 'Beach & Islands',
      summary: '3N Phuket + 2N Krabi • Phi Phi • James Bond • Krabi 4 Island • Transfers',
      cities: [
        { name: 'Phuket', nights: 3, defaultHotel: 'Citrus Patong -Patong' },
        { name: 'Krabi', nights: 2, defaultHotel: 'Days Inn Ao Nang Krabi' }
      ],
      experiences: [
        { day: 0, particular: 'Arrival at Phuket Airport and Transfer to Phuket Hotel Pvt Basis', type: 'Pvt', time: '-', remarks: 'Flight No.' },
        { day: 1, particular: 'Phi Phi Island, Maya Bay & Khai Island Speedboat Full Day Tour National Park with Lunch', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 2, particular: 'James Bond Island Tour & Long Tail Boat Full Day Tour with Lunch', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 3, particular: 'Private Transfer Phuket Hotel to Krabi Hotel', type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 4, particular: 'Krabi 4 Island Tour by Longtail Boat with Lunch', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 5, particular: 'Private Transfer Krabi Hotel to Phuket Airport', type: 'Pvt', time: '-', remarks: 'Flight No.' }
      ]
    },
    {
      id: 'combo_6n',
      title: '02N Phuket + 02N Pattaya + 02N Bangkok',
      badge: 'Grand Thailand',
      summary: '6N 7D Grand Combo • Phi Phi • Coral Island • Dream World • Cruise • All Transfers',
      cities: [
        { name: 'Phuket', nights: 2, defaultHotel: 'Citrus Patong -Patong' },
        { name: 'Pattaya', nights: 2, defaultHotel: 'Baron Beach Resort Pattaya' },
        { name: 'Bangkok', nights: 2, defaultHotel: 'Tango Vibrant Hotel Bangkok' }
      ],
      experiences: [
        { day: 0, particular: 'Arrival at Phuket Airport and Transfer to Phuket Hotel Pvt Basis', type: 'Pvt', time: '-', remarks: 'Flight No.' },
        { day: 1, particular: 'Phi Phi Island, Maya Bay & Khai Island Speedboat Full Day Tour National Park with Lunch', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 2, particular: 'Private Transfer Phuket Hotel to Phuket Airport', type: 'Pvt', time: '-', remarks: 'Domestic Flight' },
        { day: 2, particular: 'Private Arrival at Bangkok Airport and Transfer to Pattaya Hotel', type: 'Pvt', time: '-', remarks: 'Domestic Flight' },
        { day: 3, particular: 'Coral Island tour with Lunch', type: 'Join', time: '09:00', remarks: '' },
        { day: 4, particular: 'Private Transfer Pattaya Hotel to Bangkok Hotel', type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { day: 5, particular: 'Chao Phraya Princess Cruise Dinner', type: 'Pvt', time: '17:00', remarks: '' },
        { day: 6, particular: 'PVT Transfer Bangkok Hotel to Bangkok Airport', type: 'Pvt', time: '-', remarks: 'Flight No.' }
      ]
    }
  ];

  // ── GLOBAL RUNTIME STATE ──
  let voucherState = null;
  let masterDb = { hotels: [], tours: [], transfers: [] };
  let parsedHotelChoices = []; // flattened clean individual hotel suggestions
  let parsedExpChoices = [];   // unified tours + transfers suggestions
  let inqQuotationsList = [];
  let savedHistoryList = [];
  let activeHotelMatches = [];
  let activeExpMatches = [];
  let activeCatalogItems = [];
  let currentZoomMode = 'fit';
  let draftSaveTimer = null;

  // Undo / Redo Stack (undoStack holds strictly past states; voucherState is always live present)
  const MAX_UNDO = 40;
  let undoStack = [];
  let redoStack = [];
  let lastCommittedSnap = '';
  let isApplyingUndoRedo = false;
  let typingUndoTimer = null;

  // Drag & Drop State
  let dragKind = null; // 'hotel' | 'exp'
  let dragFromIdx = -1;

  // Google Sheets 2-Way Live Sync State
  let sheetAutoSyncEnabled = true;
  let sheetAutoSyncTimer = null;
  let isSheetSyncBusy = false;
  let lastAutoPullCheckAt = 0;

  // Pre-Send Checks Drawer Toggle
  let preSendListOpen = false;
  let lastPreSendIssues = [];

  // Favorite Hotels
  let favoriteHotels = loadFavoriteHotels();

  function loadFavoriteHotels() {
    try {
      const raw = localStorage.getItem(FAV_HOTELS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return DEFAULT_FAVORITE_HOTELS.slice();
  }

  function saveFavoriteHotels() {
    try { localStorage.setItem(FAV_HOTELS_STORAGE_KEY, JSON.stringify(favoriteHotels)); } catch (e) {}
  }

  function isHotelFavorite(name) {
    const clean = String(name || '').trim().toLowerCase();
    return clean && favoriteHotels.some(f => f.name.toLowerCase() === clean);
  }

  function pushUndoSnapshot(reason) {
    if (isApplyingUndoRedo || !voucherState) return;
    clearTimeout(typingUndoTimer);
    const snap = JSON.stringify(voucherState);
    if (undoStack.length === 0 || undoStack[undoStack.length - 1] !== snap) {
      undoStack.push(snap);
      if (undoStack.length > MAX_UNDO) undoStack.shift();
    }
    lastCommittedSnap = snap;
    redoStack = [];
    updateUndoRedoButtons();
  }

  function scheduleTypingUndoSnapshot() {
    if (isApplyingUndoRedo || !voucherState) return;
    const cur = JSON.stringify(voucherState);
    if (lastCommittedSnap && lastCommittedSnap !== cur) {
      if (undoStack.length === 0 || undoStack[undoStack.length - 1] !== lastCommittedSnap) {
        undoStack.push(lastCommittedSnap);
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack = [];
        updateUndoRedoButtons();
      }
    }
    clearTimeout(typingUndoTimer);
    typingUndoTimer = setTimeout(() => {
      if (!isApplyingUndoRedo && voucherState) {
        lastCommittedSnap = JSON.stringify(voucherState);
      }
    }, 900);
  }

  function updateUndoRedoButtons() {
    const uBtn = document.getElementById('btn-undo');
    const rBtn = document.getElementById('btn-redo');
    if (uBtn) uBtn.disabled = undoStack.length === 0;
    if (rBtn) rBtn.disabled = redoStack.length === 0;
  }

  window.undoVoucher = function () {
    if (undoStack.length === 0) {
      showToast('Nothing to undo', 'warn');
      return;
    }
    isApplyingUndoRedo = true;
    clearTimeout(typingUndoTimer);
    try {
      const cur = JSON.stringify(voucherState);
      let prev = undoStack.pop();
      while (prev === cur && undoStack.length > 0) {
        prev = undoStack.pop();
      }
      if (!prev || prev === cur) {
        updateUndoRedoButtons();
        showToast('Nothing to undo', 'warn');
        return;
      }
      redoStack.push(cur);
      voucherState = normalizeVoucherState(JSON.parse(prev));
      lastCommittedSnap = JSON.stringify(voucherState);
      syncFormInputsFromState();
      renderVoucher();
      updateUndoRedoButtons();
      showToast('Undid last change');
    } finally {
      isApplyingUndoRedo = false;
    }
  };

  window.redoVoucher = function () {
    if (redoStack.length === 0) {
      showToast('Nothing to redo', 'warn');
      return;
    }
    isApplyingUndoRedo = true;
    clearTimeout(typingUndoTimer);
    try {
      const cur = JSON.stringify(voucherState);
      const next = redoStack.pop();
      undoStack.push(cur);
      voucherState = normalizeVoucherState(JSON.parse(next));
      lastCommittedSnap = JSON.stringify(voucherState);
      syncFormInputsFromState();
      renderVoucher();
      updateUndoRedoButtons();
      showToast('Redid change');
    } finally {
      isApplyingUndoRedo = false;
    }
  };

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Format **bold** markup inside inclusions/exclusions safely (supports **Breakfast*** -> <strong>Breakfast*</strong>)
  function formatInlineBold(str) {
    const safe = escHtml(str);
    return safe.replace(/\*\*(.+?)\*\*(?!\*)/g, '<strong>$1</strong>');
  }

  // ── DATE HELPERS ──
  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function isoToDisplayDate(val) {
    if (!val) return '';
    const s = String(val).trim();
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return s;
  }

  function displayToIsoDate(val) {
    if (!val) return '';
    const s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return '';
  }

  function addDaysIso(iso, days) {
    const clean = displayToIsoDate(iso);
    if (!clean) return '';
    const parts = clean.split('-').map(Number);
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    dt.setUTCDate(dt.getUTCDate() + (Number(days) || 0));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function diffNights(ciIso, coIso) {
    const a = displayToIsoDate(ciIso);
    const b = displayToIsoDate(coIso);
    if (!a || !b) return 0;
    const pa = a.split('-').map(Number);
    const pb = b.split('-').map(Number);
    const ta = Date.UTC(pa[0], pa[1] - 1, pa[2]);
    const tb = Date.UTC(pb[0], pb[1] - 1, pb[2]);
    const diff = Math.round((tb - ta) / 86400000);
    return diff > 0 ? diff : 0;
  }

  function getLoggedInStaffName() {
    const raw = sessionStorage.getItem('slw_user_v3') || localStorage.getItem('slw_user_v3') || '';
    if (!raw || raw.toLowerCase() === 'admin') return 'Chatura';
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }

  // ── SAMPLE VOUCHER (100% MATCH TO Confirmation/Booking Confirmation.pdf) ──
  function getSampleVoucherData() {
    return {
      id: '',
      customerNames: [
        'Ms.AIMEE BURGHA BARTHELOT',
        'Ms.NILAKSHI DHEESHANA S THANAMEGEDARA R MUDIYANSELAGE',
        'Mr. WAJIRA SAMARAKOON THANAMEGEDARA R MUDIYANSELAGE'
      ],
      address: '',
      source: 'Sun Leisure World Corporation',
      tel: '-',
      email: '-',
      issuedDate: '2026-11-18',
      issuedBy: 'Chatura',
      fileNumber: 'SLW',
      paymentType: '-',
      dueDate: '-',
      invoiceNumber: 'SLW9891095',
      noOfPerson: '3',
      destinations: 'Bangkok/ Phuket',
      duration: '08 Day',
      manualSummary: false,
      hotels: [
        {
          id: uid('h'),
          city: 'Bangkok',
          hotelName: 'Tango Vibrant Hotel Bangkok',
          rooms: [
            {
              id: uid('r'),
              ciDate: '2026-12-12',
              coDate: '2026-12-17',
              roomCategory: 'Superior',
              roomPlan: 'TPL',
              adult: '3',
              child: '0',
              status: 'Confirmed',
              confirmationNo: '7969760',
              customRemarks: ''
            }
          ]
        },
        {
          id: uid('h'),
          city: 'Phuket',
          hotelName: 'Citrus Patong -Patong',
          rooms: [
            {
              id: uid('r'),
              ciDate: '2026-12-17',
              coDate: '2026-12-19',
              roomCategory: 'Superior',
              roomPlan: 'TPL',
              adult: '3',
              child: '0',
              status: 'Confirmed',
              confirmationNo: '40315',
              customRemarks: ''
            }
          ]
        }
      ],
      experiences: [
        { id: uid('e'), date: '2026-12-12', particular: 'Private transfer from Bangkok Airport to Bangkok Hotel', type: 'Pvt', time: '04:05', remarks: 'FD141' },
        { id: uid('e'), date: '2026-12-13', particular: 'Bangkok Temple and City Tour (Marble temple, Golden Buddha )', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { id: uid('e'), date: '2026-12-14', particular: 'Coral Island tour with Lunch', type: 'Join', time: '09:00', remarks: '' },
        { id: uid('e'), date: '2026-12-14', particular: 'Tiger Park Pattaya walk around (Tickets Only)', type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { id: uid('e'), date: '2026-12-16', particular: 'Chao Phraya Princess Cruise Dinner', type: 'Pvt', time: '17:00', remarks: '' },
        { id: uid('e'), date: '2026-12-17', particular: 'PVT Transfer Bangkok Hotel to Bangkok Airport', type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { id: uid('e'), date: '2026-12-17', particular: 'Arrival at Phuket Airport and Transfer to Phuket Hotel Pvt Basis', type: 'Pvt', time: '09:55', remarks: 'FD 3037' },
        { id: uid('e'), date: '2026-12-17', particular: 'Phuket City Tour: Wat Chalong, Big Buddha & Landmark View Points Tour Start 01.30Pm', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { id: uid('e'), date: '2026-12-18', particular: 'Phi Phi Island, Maya Bay & Khai Island Speedboat Full Day Tour National Park with Lunch', type: 'Join', time: '-', remarks: 'Operation team will inform the pick-up time' },
        { id: uid('e'), date: '2026-12-19', particular: 'Private Transfer Phuket Hotel to Phuket Airport', type: 'Pvt', time: '11:30', remarks: 'FD 3092' }
      ],
      inclusions: DEFAULT_INCLUSIONS.slice(),
      exclusions: DEFAULT_EXCLUSIONS.slice(),
      compactTop: false,
      template: Object.assign({}, DEFAULT_TEMPLATE)
    };
  }

  function getBlankVoucherData() {
    const start = addDaysIso(todayIso(), 14);
    const end = addDaysIso(start, 3);
    return {
      id: '',
      customerNames: ['Mr. '],
      address: '',
      source: 'Sun Leisure World Corporation',
      tel: '-',
      email: '-',
      issuedDate: todayIso(),
      issuedBy: getLoggedInStaffName(),
      fileNumber: 'SLW',
      paymentType: '-',
      dueDate: '-',
      invoiceNumber: 'SLW' + String(Math.floor(1000000 + Math.random() * 8999999)),
      noOfPerson: '2',
      destinations: 'Bangkok',
      duration: '04 Day',
      manualSummary: false,
      hotels: [
        {
          id: uid('h'),
          city: 'Bangkok',
          hotelName: '',
          rooms: [
            {
              id: uid('r'),
              ciDate: start,
              coDate: end,
              roomCategory: 'Superior',
              roomPlan: 'DBL',
              adult: '2',
              child: '0',
              status: 'Confirmed',
              confirmationNo: '',
              customRemarks: ''
            }
          ]
        }
      ],
      experiences: [
        { id: uid('e'), date: start, particular: 'Private transfer from Bangkok Airport to Bangkok Hotel', type: 'Pvt', time: '-', remarks: '' },
        { id: uid('e'), date: end, particular: 'PVT Transfer Bangkok Hotel to Bangkok Airport', type: 'Pvt', time: '-', remarks: '' }
      ],
      inclusions: [
        '03N Hotel Accommodation with **Breakfast***',
        'Airport - Hotel - Airport Private Transfer',
        'Admission fees & transfers per above mentioned program'
      ],
      exclusions: DEFAULT_EXCLUSIONS.slice(),
      compactTop: false,
      template: Object.assign({}, DEFAULT_TEMPLATE)
    };
  }

  function normalizeVoucherState(raw) {
    const base = getSampleVoucherData();
    const s = Object.assign({}, base, raw || {});
    s.template = Object.assign({}, DEFAULT_TEMPLATE, (raw && raw.template) || {});
    if (!Array.isArray(s.customerNames) || s.customerNames.length === 0) s.customerNames = [''];
    if (!Array.isArray(s.hotels)) s.hotels = [];
    s.hotels = s.hotels.map(h => {
      const rooms = Array.isArray(h.rooms) && h.rooms.length > 0
        ? h.rooms.map(r => Object.assign({
            id: uid('r'), ciDate: '', coDate: '', roomCategory: 'Superior',
            roomPlan: 'DBL', adult: '2', child: '0', status: 'Confirmed',
            confirmationNo: '', customRemarks: ''
          }, r))
        : [{
            id: uid('r'),
            ciDate: h.ciDate || '',
            coDate: h.coDate || '',
            roomCategory: h.roomCategory || 'Superior',
            roomPlan: h.roomPlan || 'DBL',
            adult: h.adult != null ? String(h.adult) : '2',
            child: h.child != null ? String(h.child) : '0',
            status: h.status || 'Confirmed',
            confirmationNo: h.confirmationNo || '',
            customRemarks: h.customRemarks || ''
          }];
      return {
        id: h.id || uid('h'),
        city: h.city || '',
        hotelName: h.hotelName || '',
        rooms
      };
    });
    if (!Array.isArray(s.experiences)) s.experiences = [];
    s.experiences = s.experiences.map(e => Object.assign({
      id: uid('e'), date: '', particular: '', type: 'Join', time: '-', remarks: ''
    }, e));
    if (!Array.isArray(s.inclusions)) s.inclusions = DEFAULT_INCLUSIONS.slice();
    if (!Array.isArray(s.exclusions)) s.exclusions = DEFAULT_EXCLUSIONS.slice();
    if (typeof s.autoFitOnePage !== 'boolean') s.autoFitOnePage = false;
    if (!s.googleSheetId) s.googleSheetId = '';
    if (!s.googleSheetUrl) s.googleSheetUrl = '';
    if (!s.googleSheetFileName) s.googleSheetFileName = '';
    if (!s.lastSheetSyncAt) s.lastSheetSyncAt = '';
    return s;
  }

  // ── TOAST NOTIFICATIONS ──
  function showToast(msg, type) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    const bg = type === 'error' ? 'bg-rose-600' : type === 'warn' ? 'bg-amber-600' : 'bg-slate-900';
    el.className = `${bg} text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-bold flex items-center gap-2 pointer-events-auto transition-all`;
    el.innerHTML = `<span>${escHtml(msg)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      setTimeout(() => el.remove(), 220);
    }, 3000);
  }
  window.slwShowToast = showToast;

  // ── AUTO-SAVE DRAFT ──
  function scheduleDraftSave() {
    const ind = document.getElementById('draft-save-indicator');
    if (ind) ind.innerHTML = '<i class="fas fa-circle-notch fa-spin mr-1 text-amber-300"></i>Saving...';
    clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(voucherState));
        if (ind) ind.innerHTML = '<i class="fas fa-check-circle mr-1"></i>Auto-saved';
      } catch (e) {}
    }, 250);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PIXEL-EXACT VOUCHER RENDERER (100% MATCH TO Booking Confirmation.pdf)
  // ═══════════════════════════════════════════════════════════════════════════
  function renderVoucher() {
    const sheet = document.getElementById('voucher-sheet');
    if (!sheet || !voucherState) return;
    const s = voucherState;
    const t = s.template || DEFAULT_TEMPLATE;
    const assets = window.SLW_VOUCHER_ASSETS || {};

    sheet.classList.toggle('compact-top', Boolean(s.compactTop));
    sheet.classList.remove('fit-tier-1', 'fit-tier-2', 'fit-tier-3');

    // Dynamic page title for crisp PDF Save filename
    const leadName = (s.customerNames.find(n => n && n.trim()) || 'Guest')
      .replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 40);
    const invClean = (s.invoiceNumber || 'SLW').replace(/[\\/:*?"<>|]/g, '').trim();
    document.title = `Booking Confirmation - ${invClean} - ${leadName}`;

    // 1. Customer names block
    const namesHtml = s.customerNames
      .filter(n => String(n || '').trim() !== '')
      .map(n => `<div>${escHtml(n)}</div>`)
      .join('') || '<div>&nbsp;</div>';

    // 2. Hotel blocks HTML
    const hotelsHtml = s.hotels.map((h, hIdx) => {
      const hotelHeaderName = h.hotelName ? `Hotel Name: ${h.hotelName}` : 'Hotel Name:';
      const rowsHtml = h.rooms.map(r => {
        const ci = isoToDisplayDate(r.ciDate);
        const co = isoToDisplayDate(r.coDate);
        let remarksHtml = '';
        if (r.customRemarks && r.customRemarks.trim()) {
          remarksHtml = `<span>${escHtml(r.customRemarks)}</span>`;
        } else {
          const parts = [];
          if (r.status && r.status.trim()) {
            parts.push(`<span>${escHtml(r.status.trim())}</span>`);
          }
          if (r.confirmationNo && r.confirmationNo.trim()) {
            const cval = r.confirmationNo.trim();
            const label = /^confirmation\s*no/i.test(cval) ? cval : `Confirmation No. - ${cval}`;
            parts.push(`<span class="v-hotel-conf-bold">${escHtml(label)}</span>`);
          }
          remarksHtml = `<div class="v-hotel-remarks-inner">${parts.join('')}</div>`;
        }
        return `
          <tr>
            <td>${escHtml(ci)}</td>
            <td>${escHtml(co)}</td>
            <td>${escHtml(h.hotelName)}</td>
            <td>${escHtml(r.roomCategory)}</td>
            <td>${escHtml(r.roomPlan)}</td>
            <td>${escHtml(r.adult)}</td>
            <td>${escHtml(r.child)}</td>
            <td>${remarksHtml}</td>
          </tr>
        `;
      }).join('');

      return `
        <div class="v-jumpable" onclick="jumpToEditor('hotel-card-${hIdx}')" title="Click to edit ${escHtml(h.city || 'Hotel')}">
          <div class="v-green-hotel-bar">
            <div class="v-hotel-city-title">${escHtml(h.city || '\u00A0')}</div>
            <div class="v-hotel-name-sub">${escHtml(hotelHeaderName)}</div>
          </div>
          <table class="v-hotel-table">
            <colgroup>
              <col style="width:8.2%">
              <col style="width:7.8%">
              <col style="width:15.0%">
              <col style="width:12.0%">
              <col style="width:12.5%">
              <col style="width:7.0%">
              <col style="width:7.0%">
              <col style="width:30.5%">
            </colgroup>
            <thead>
              <tr>
                <th rowspan="2">C/I Date</th>
                <th rowspan="2">C/O Date</th>
                <th rowspan="2">Hotel Name</th>
                <th rowspan="2">Room Category</th>
                <th rowspan="2">SGL/DBL/TPL</th>
                <th colspan="2" class="v-th-roomtype-top">Room Type</th>
                <th rowspan="2">Remarks</th>
              </tr>
              <tr>
                <th class="v-th-sub">Adult</th>
                <th class="v-th-sub">Child</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      `;
    }).join('');

    // 3. Day-wise Experience HTML
    const expRowsHtml = s.experiences.map((e, idx) => {
      const dt = isoToDisplayDate(e.date);
      const isPvtBold = (idx === 0 || idx === s.experiences.length - 1) && /^pvt$/i.test((e.type || '').trim());
      const hasExplicitTime = e.time && e.time.trim() && e.time.trim() !== '-';
      const isTimeBold = hasExplicitTime && (/transfer|arrival|flight|airport/i.test(e.particular || '') || (e.remarks && /^[A-Z0-9]{2}\s*\d+/i.test(e.remarks.trim())));
      return `
        <tr class="v-jumpable" onclick="jumpToEditor('exp-row-${idx}')" title="Click to edit row ${idx + 1}">
          <td class="v-exp-date">${escHtml(dt)}</td>
          <td class="v-exp-particular">${escHtml(e.particular)}</td>
          <td class="v-exp-type" style="${isPvtBold ? 'font-weight:700;' : ''}">${escHtml(e.type)}</td>
          <td class="v-exp-time" style="${isTimeBold ? 'font-weight:700;' : ''}">${escHtml(e.time || '-')}</td>
          <td class="v-exp-remarks">${escHtml(e.remarks)}</td>
        </tr>
      `;
    }).join('');

    // 4. Inclusions & Exclusions
    const incHtml = s.inclusions
      .filter(line => String(line || '').trim() !== '')
      .map(line => `<div>${formatInlineBold(line)}</div>`)
      .join('');
    const excHtml = s.exclusions
      .filter(line => String(line || '').trim() !== '')
      .map(line => `<div>${formatInlineBold(line)}</div>`)
      .join('');

    const websiteHref = /^https?:\/\//i.test(t.companyWebsite) ? t.companyWebsite : ('http://' + t.companyWebsite + '/');

    sheet.innerHTML = `
      <!-- 1. TOP HEADER -->
      <div class="v-top-header v-jumpable" onclick="jumpToEditor('sec-template', true)" title="Official Company Header">
        <div class="v-logo-col">
          <img class="v-logo-img" src="${assets.SLW_LOGO || 'Confirmation/assets/slw_logo.png'}" alt="Sun Leisure World">
          <div class="v-nominated">${escHtml(t.nominatedText)}</div>
        </div>
        <div class="v-company-col">
          <div class="v-company-title">${escHtml(t.companyName)}</div>
          <div class="v-company-line">
            <strong>GSTIN No :- </strong>${escHtml(t.gstin)}, <strong>TAT License Number :- </strong>${escHtml(t.tatLicense)}, <strong>SHA Plus ID:- </strong>${escHtml(t.shaPlusId)}
          </div>
          <div class="v-company-line">
            <strong>Address: </strong>${escHtml(t.companyAddress)}
          </div>
          <div class="v-company-link-line">
            <a href="${escHtml(websiteHref)}" target="_blank" rel="noopener">Email :- ${escHtml(t.companyEmail)}, website:- ${escHtml(t.companyWebsite)}</a>
          </div>
        </div>
      </div>

      <!-- 2. WORLD TRAVEL AWARDS + GRAY BANNER -->
      <div class="v-banner-row">
        <div class="v-awards-col">
          <img class="v-wta-1" src="${assets.WTA_BADGE || 'Confirmation/assets/wta_badge.png'}" alt="World Travel Awards">
          <img class="v-wta-2" src="${assets.WTA_BADGE || 'Confirmation/assets/wta_badge.png'}" alt="World Travel Awards">
        </div>
        <div class="v-gray-banner">${escHtml(t.bannerTitle)}</div>
      </div>

      <!-- 3. CUSTOMER & BOOKING METADATA -->
      <div class="v-jumpable" onclick="jumpToEditor('sec-booking')" title="Click to edit Customer & Booking Details">
        <table class="v-meta-table">
          <tr>
            <td class="v-meta-l-lbl v-pax-row-lbl">Customer Name(s):-</td>
            <td class="v-meta-l-val v-pax-names-cell">${namesHtml}</td>
            <td class="v-meta-r-lbl v-pax-row-lbl">Issued Date:-</td>
            <td class="v-meta-r-val v-pax-row-lbl">${escHtml(isoToDisplayDate(s.issuedDate))}</td>
          </tr>
          <tr>
            <td class="v-meta-l-lbl">Address:-</td>
            <td class="v-meta-l-val">${escHtml(s.address)}</td>
            <td class="v-meta-r-lbl">Issued By:-</td>
            <td class="v-meta-r-val">${escHtml(s.issuedBy)}</td>
          </tr>
          <tr>
            <td class="v-meta-l-lbl">Source:-</td>
            <td class="v-meta-l-val">${escHtml(s.source)}</td>
            <td class="v-meta-r-lbl">File Number:-</td>
            <td class="v-meta-r-val">${escHtml(s.fileNumber)}</td>
          </tr>
          <tr>
            <td class="v-meta-l-lbl">Tel:-</td>
            <td class="v-meta-l-val">${escHtml(s.tel)}</td>
            <td class="v-meta-r-lbl">Payment Type:-</td>
            <td class="v-meta-r-val">${escHtml(s.paymentType)}</td>
          </tr>
          <tr>
            <td class="v-meta-l-lbl">Email:-</td>
            <td class="v-meta-l-val">${escHtml(s.email)}</td>
            <td class="v-meta-r-lbl">Due Date:-</td>
            <td class="v-meta-r-val">${escHtml(s.dueDate)}</td>
          </tr>
        </table>

        <div class="v-invoice-row">Invoice Number - ${escHtml(s.invoiceNumber)}</div>

        <table class="v-summary-table">
          <colgroup>
            <col style="width:9.0%">
            <col style="width:6.0%">
            <col style="width:13.0%">
            <col style="width:28.0%">
            <col style="width:16.0%">
            <col style="width:28.0%">
          </colgroup>
          <tr>
            <td>No of Person</td>
            <td>${escHtml(s.noOfPerson)}</td>
            <td>Destinations</td>
            <td>${escHtml(s.destinations)}</td>
            <td>Duration of Package</td>
            <td>${escHtml(s.duration)}</td>
          </tr>
        </table>
      </div>

      <!-- 4. HOTEL SECTIONS -->
      ${hotelsHtml}

      <!-- 5. DAY WISE EXPERIENCE -->
      <div class="v-green-section-bar v-jumpable" onclick="jumpToEditor('sec-experiences')">
        Day wise Experience Booked via Sun Leisure World
      </div>
      <table class="v-exp-table">
        <colgroup>
          <col style="width:9.0%">
          <col style="width:46.5%">
          <col style="width:7.0%">
          <col style="width:7.0%">
          <col style="width:30.5%">
        </colgroup>
        <thead>
          <tr>
            <th>Date</th>
            <th>Particular</th>
            <th>Type</th>
            <th>Time</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>${expRowsHtml}</tbody>
      </table>

      <!-- 6. INCLUSION & EXCLUSION -->
      <div class="v-jumpable" onclick="jumpToEditor('sec-incexc')" title="Click to edit Inclusions & Exclusions">
        <div class="v-incexc-bar">
          <div class="v-inc-col">Inclusion :-</div>
          <div class="v-exc-col">Exclusion :-</div>
        </div>
        <div class="v-incexc-body">
          <div class="v-inc-col">${incHtml}</div>
          <div class="v-exc-col">${excHtml}</div>
        </div>
      </div>

      <!-- 7. FOOTER: CUSTOMER SERVICE + DARK GREEN BAR + AUTHORIZE SIGNATURE -->
      <div class="v-footer-grid v-jumpable" onclick="jumpToEditor('sec-template', true)">
        <div class="v-footer-left">
          <div class="v-cs-phone">Customer Service :- ${escHtml(t.customerService)}</div>
          <div class="v-cs-assist">${escHtml(t.assistanceText)}</div>
          <div class="v-dark-green-bar">${escHtml(t.footerCompany)}</div>
        </div>
        <div class="v-footer-sig">
          <img class="v-sig-img" src="${assets.SLW_SIGNATURE || 'Confirmation/assets/slw_signature.png'}" alt="Authorize Signature">
          <div class="v-sig-label">${escHtml(t.authorizeLabel)}</div>
        </div>
      </div>

      <!-- 8. SPECIAL NOTE -->
      <div class="v-special-note v-jumpable" onclick="jumpToEditor('sec-template', true)">
        <div class="v-special-note-title">${escHtml(t.specialNoteTitle)}</div>
        <div>${escHtml(t.specialNote)}</div>
      </div>
    `;

    applyAutoFitAndMeasurePage();
    updatePreviewScale();
    updateCounters();
    renderPreSendChecks();
    updateGoogleSheetBar();
    scheduleDraftSave();
    scheduleTypingUndoSnapshot();
  }

  // ── LIVE A4 PAGE FIT METER + AUTO-FIT 1 PAGE ──
  function applyAutoFitAndMeasurePage() {
    const sheet = document.getElementById('voucher-sheet');
    if (!sheet || !voucherState) return;
    const A4_PX = 1123; // 297mm @ 96dpi
    sheet.classList.remove('fit-tier-1', 'fit-tier-2', 'fit-tier-3');

    if (voucherState.autoFitOnePage) {
      if (sheet.scrollHeight > A4_PX + 2) sheet.classList.add('fit-tier-1');
      if (sheet.scrollHeight > A4_PX + 2) sheet.classList.add('fit-tier-2');
      if (sheet.scrollHeight > A4_PX + 2) sheet.classList.add('fit-tier-3');
    }

    const h = sheet.scrollHeight || A4_PX;
    const pct = Math.round((h / A4_PX) * 100);
    const pill = document.getElementById('page-fit-pill');
    const chk = document.getElementById('chk-autofit-page');
    if (chk) chk.checked = Boolean(voucherState.autoFitOnePage);
    if (pill) {
      if (h <= A4_PX + 4) {
        pill.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200';
        pill.innerHTML = `<i class="fas fa-check-circle"></i> 1 Page (${pct}%)`;
      } else {
        const pages = Math.ceil(h / A4_PX);
        pill.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-800 border border-amber-300 cursor-pointer';
        pill.innerHTML = `<i class="fas fa-triangle-exclamation"></i> ${pages} Pages (${pct}%)`;
        pill.title = 'Click to enable Auto-Fit 1 Page';
        pill.onclick = () => toggleAutoFitOnePage(true);
      }
    }
  }

  window.toggleAutoFitOnePage = function (checked) {
    voucherState.autoFitOnePage = Boolean(checked);
    const chk = document.getElementById('chk-autofit-page');
    if (chk) chk.checked = voucherState.autoFitOnePage;
    renderVoucher();
    if (voucherState.autoFitOnePage) showToast('Auto-Fit 1 A4 Page enabled');
  };

  // ── SMART PRE-SEND READINESS CHECKER ──
  function computePreSendIssues() {
    const s = voucherState;
    const issues = [];
    const validNames = (s.customerNames || []).filter(n => String(n || '').replace(/^(Mr\.|Ms\.|Mrs\.|Mstr\.|Miss\.|Dr\.)\s*/i, '').trim() !== '');
    if (validNames.length === 0) {
      issues.push({ level: 'error', msg: 'Customer Name(s) is empty', target: 'sec-booking' });
    }
    if (!String(s.invoiceNumber || '').trim()) {
      issues.push({ level: 'warn', msg: 'Invoice Number is missing', target: 'sec-booking', fixAction: 'gen_invoice', fixLabel: 'Auto-Generate' });
    }
    if (validNames.length > 0 && Number(s.noOfPerson) && Number(s.noOfPerson) !== validNames.length) {
      issues.push({ level: 'warn', msg: `No of Person (${s.noOfPerson}) differs from Guest Names (${validNames.length})`, target: 'sec-booking', fixAction: 'sync_summary', fixLabel: 'Sync Pax' });
    }

    // Trip date boundaries from hotels
    let minHotelDate = '';
    let maxHotelDate = '';
    let totalNights = 0;

    (s.hotels || []).forEach((h, hIdx) => {
      if (!String(h.hotelName || '').trim()) {
        issues.push({ level: 'error', msg: `Hotel #${hIdx + 1} (${h.city || 'No city'}) is missing Hotel Name`, target: `hotel-card-${hIdx}` });
      }
      (h.rooms || []).forEach((r, rIdx) => {
        const ci = displayToIsoDate(r.ciDate);
        const co = displayToIsoDate(r.coDate);
        if (!ci || !co) {
          issues.push({ level: 'error', msg: `Hotel #${hIdx + 1} is missing Check-in or Check-out date`, target: `hotel-card-${hIdx}` });
        } else {
          if (co <= ci) {
            issues.push({ level: 'error', msg: `Hotel #${hIdx + 1}: C/O date must be after C/I date`, target: `hotel-card-${hIdx}` });
          }
          if (!minHotelDate || ci < minHotelDate) minHotelDate = ci;
          if (!maxHotelDate || co > maxHotelDate) maxHotelDate = co;
          if (rIdx === 0) totalNights += diffNights(ci, co);
        }
        if (/confirm/i.test(r.status || '') && !String(r.confirmationNo || '').trim() && !String(r.customRemarks || '').trim()) {
          issues.push({ level: 'warn', msg: `Hotel #${hIdx + 1} (${h.hotelName || h.city}) has no Confirmation No.`, target: `hotel-card-${hIdx}` });
        }
      });
    });

    // Check Inclusion nights match total hotel nights
    if (totalNights > 0) {
      const incNightLine = (s.inclusions || []).find(l => /\b(\d+)\s*N\b/i.test(l || ''));
      if (incNightLine) {
        const m = incNightLine.match(/\b(\d+)\s*N\b/i);
        if (m && parseInt(m[1], 10) !== totalNights) {
          issues.push({
            level: 'warn',
            msg: `Inclusion says ${m[1]}N but Hotels total ${String(totalNights).padStart(2, '0')}N`,
            target: 'sec-incexc',
            fixAction: 'sync_nights',
            fixLabel: `Fix to ${String(totalNights).padStart(2, '0')}N`
          });
        }
      }
    }

    // Check Experiences
    let prevDate = '';
    let hasUnsorted = false;
    (s.experiences || []).forEach((e, idx) => {
      const d = displayToIsoDate(e.date);
      if (!String(e.particular || '').trim()) {
        issues.push({ level: 'error', msg: `Experience #${idx + 1} description is empty`, target: `exp-row-${idx}` });
      }
      if (/^(flight\s*no\.?|domestic\s*flight)$/i.test(String(e.remarks || '').trim())) {
        issues.push({ level: 'warn', msg: `Experience #${idx + 1} still has "${e.remarks}" placeholder`, target: `exp-row-${idx}` });
      }
      if (d && minHotelDate && maxHotelDate && (d < minHotelDate || d > maxHotelDate)) {
        issues.push({ level: 'warn', msg: `Experience #${idx + 1} (${isoToDisplayDate(d)}) is outside hotel dates`, target: `exp-row-${idx}` });
      }
      if (d && prevDate && d < prevDate) hasUnsorted = true;
      if (d) prevDate = d;
    });

    if (hasUnsorted) {
      issues.push({ level: 'warn', msg: 'Day-wise tours/transfers are not sorted by date', target: 'sec-experiences', fixAction: 'sort_exp', fixLabel: 'Sort Now' });
    }

    return issues;
  }

  function renderPreSendChecks() {
    const bar = document.getElementById('presend-bar');
    const summaryEl = document.getElementById('presend-summary');
    const listEl = document.getElementById('presend-list');
    if (!bar || !summaryEl || !listEl) return;

    const issues = computePreSendIssues();
    lastPreSendIssues = issues;

    if (issues.length === 0) {
      bar.className = 'rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 text-xs';
      summaryEl.innerHTML = `<span class="font-extrabold text-emerald-800 flex items-center gap-1.5"><i class="fas fa-circle-check text-emerald-600"></i> Ready to Send — All booking details verified!</span>`;
      listEl.classList.add('hidden');
      listEl.innerHTML = '';
      return;
    }

    const errCount = issues.filter(i => i.level === 'error').length;
    bar.className = errCount > 0
      ? 'rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs'
      : 'rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs';

    summaryEl.innerHTML = `
      <div class="flex items-center justify-between gap-2 cursor-pointer select-none" onclick="togglePreSendList()">
        <span class="font-extrabold ${errCount > 0 ? 'text-rose-800' : 'text-amber-900'} flex items-center gap-1.5">
          <i class="fas ${errCount > 0 ? 'fa-circle-exclamation text-rose-600' : 'fa-triangle-exclamation text-amber-600'}"></i>
          Pre-Send Check: ${issues.length} item${issues.length === 1 ? '' : 's'} to review
        </span>
        <span class="text-[11px] font-bold underline ${errCount > 0 ? 'text-rose-700' : 'text-amber-800'}">
          ${preSendListOpen ? 'Hide' : 'View & Fix'} <i class="fas fa-chevron-${preSendListOpen ? 'up' : 'down'} ml-0.5 text-[10px]"></i>
        </span>
      </div>
    `;

    listEl.classList.toggle('hidden', !preSendListOpen);
    listEl.innerHTML = issues.map((iss, idx) => `
      <div class="flex items-center justify-between gap-2 py-1 border-t border-black/5">
        <button onclick="jumpToEditor('${escHtml(iss.target)}')" class="text-left text-[11.5px] font-semibold ${iss.level === 'error' ? 'text-rose-800' : 'text-amber-900'} hover:underline flex items-center gap-1.5 min-w-0">
          <i class="fas ${iss.level === 'error' ? 'fa-xmark text-rose-600' : 'fa-exclamation text-amber-600'} w-3 text-center flex-shrink-0"></i>
          <span class="truncate">${escHtml(iss.msg)}</span>
        </button>
        ${iss.fixAction ? `<button onclick="runPreSendQuickFix('${iss.fixAction}')" class="px-2 py-0.5 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-[10px] font-extrabold whitespace-nowrap flex-shrink-0">${escHtml(iss.fixLabel)}</button>` : ''}
      </div>
    `).join('');
  }

  window.togglePreSendList = function () {
    preSendListOpen = !preSendListOpen;
    renderPreSendChecks();
  };

  window.runPreSendQuickFix = function (action) {
    pushUndoSnapshot('quickfix');
    if (action === 'gen_invoice') generateInvoiceNumber();
    else if (action === 'sync_summary') recalcSummaryFromHotels(true);
    else if (action === 'sync_nights') syncNightsToInclusions(true);
    else if (action === 'sort_exp') sortExperiencesByDate();
  };

  // ── PREVIEW SCALING ──
  function updatePreviewScale() {
    const container = document.getElementById('preview-scroll-container');
    const scaleBox = document.getElementById('voucher-scale-box');
    const sheet = document.getElementById('voucher-sheet');
    if (!container || !scaleBox || !sheet) return;

    const sheetW = 793.7; // 210mm at 96dpi
    let scale = 1;
    if (currentZoomMode === 'fit') {
      const availW = Math.max(300, container.clientWidth - 36);
      scale = Math.min(1.08, Math.max(0.45, availW / sheetW));
    } else {
      scale = Number(currentZoomMode) || 1;
    }
    scaleBox.style.transform = `scale(${scale})`;
    // Adjust viewport height so scrollbars match scaled height accurately
    const naturalH = sheet.offsetHeight || 1123;
    const viewport = document.getElementById('voucher-viewport');
    if (viewport) {
      viewport.style.minHeight = Math.ceil(naturalH * scale + 48) + 'px';
    }
  }

  window.setPreviewZoom = function (mode) {
    currentZoomMode = mode;
    ['fit', '085', '1', '12'].forEach(k => {
      const btn = document.getElementById('zoom-btn-' + k);
      if (!btn) return;
      const active = (k === 'fit' && mode === 'fit') || (k === '085' && mode === 0.85) || (k === '1' && mode === 1) || (k === '12' && mode === 1.2);
      btn.className = active
        ? 'px-2 py-0.5 rounded-md text-[11px] font-bold bg-white shadow-sm text-slate-800'
        : 'px-2 py-0.5 rounded-md text-[11px] font-semibold text-slate-600 hover:text-slate-900';
    });
    updatePreviewScale();
  };

  window.addEventListener('resize', updatePreviewScale);

  // ═══════════════════════════════════════════════════════════════════════════
  // EDITOR RENDERING & STATE MUTATIONS
  // ═══════════════════════════════════════════════════════════════════════════
  function syncFormInputsFromState() {
    const s = voucherState;
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v != null ? v : ''; };
    setVal('inp-invoiceNumber', s.invoiceNumber);
    setVal('inp-issuedDate', displayToIsoDate(s.issuedDate) || todayIso());
    setVal('inp-issuedBy', s.issuedBy);
    setVal('inp-fileNumber', s.fileNumber);
    setVal('inp-source', s.source);
    setVal('inp-paymentType', s.paymentType);
    setVal('inp-dueDate', s.dueDate);
    setVal('inp-tel', s.tel);
    setVal('inp-email', s.email);
    setVal('inp-address', s.address);
    setVal('inp-noOfPerson', s.noOfPerson);
    setVal('inp-destinations', s.destinations);
    setVal('inp-duration', s.duration);

    const chkTop = document.getElementById('chk-compact-top');
    if (chkTop) chkTop.checked = Boolean(s.compactTop);

    const t = s.template || DEFAULT_TEMPLATE;
    setVal('inp-customerService', t.customerService);
    setVal('inp-assistanceText', t.assistanceText);
    setVal('inp-nominatedText', t.nominatedText);
    setVal('inp-footerCompany', t.footerCompany);
    setVal('inp-specialNote', t.specialNote);

    renderCustomerNamesEditor();
    renderHotelsEditor();
    renderExperiencesEditor();
    renderIncExcEditor();
  }

  function updateCounters() {
    const paxCount = voucherState.customerNames.filter(n => String(n || '').trim() !== '').length;
    const totalNights = calcTotalHotelNights();
    const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    setTxt('pax-count-tag', `${paxCount} Guest${paxCount === 1 ? '' : 's'}`);
    setTxt('pill-hotel-count', String(voucherState.hotels.length));
    setTxt('pill-exp-count', String(voucherState.experiences.length));
    setTxt('exp-count-badge', `${voucherState.experiences.length} Item${voucherState.experiences.length === 1 ? '' : 's'}`);
    setTxt('hotel-nights-badge', `${totalNights} Night${totalNights === 1 ? '' : 's'}`);
  }

  function calcTotalHotelNights() {
    return voucherState.hotels.reduce((sum, h) => {
      const r0 = h.rooms && h.rooms[0];
      return sum + (r0 ? diffNights(r0.ciDate, r0.coDate) : 0);
    }, 0);
  }

  window.updateField = function (field, value, isManualSummary) {
    voucherState[field] = value;
    if (isManualSummary) voucherState.manualSummary = true;
    renderVoucher();
  };

  window.updateDateField = function (field, isoVal) {
    voucherState[field] = isoVal;
    renderVoucher();
  };

  window.updateTemplateField = function (field, value) {
    voucherState.template[field] = value;
    renderVoucher();
  };

  window.toggleCompactTop = function (checked) {
    voucherState.compactTop = Boolean(checked);
    renderVoucher();
  };

  window.setTodayIssuedDate = function () {
    voucherState.issuedDate = todayIso();
    const el = document.getElementById('inp-issuedDate');
    if (el) el.value = voucherState.issuedDate;
    renderVoucher();
  };

  window.generateInvoiceNumber = function () {
    const prefix = (voucherState.fileNumber || 'SLW').replace(/[^A-Za-z]/g, '').toUpperCase() || 'SLW';
    const num = Math.floor(1000000 + Math.random() * 8999999);
    voucherState.invoiceNumber = prefix + num;
    const el = document.getElementById('inp-invoiceNumber');
    if (el) el.value = voucherState.invoiceNumber;
    renderVoucher();
    showToast('Generated Invoice ' + voucherState.invoiceNumber);
  };

  window.recalcSummaryFromHotels = function (force) {
    if (!force && voucherState.manualSummary) return;
    const paxCount = voucherState.customerNames.filter(n => String(n || '').trim() !== '').length;
    if (paxCount > 0) {
      voucherState.noOfPerson = String(paxCount);
      const pEl = document.getElementById('inp-noOfPerson');
      if (pEl) pEl.value = voucherState.noOfPerson;
    }
    const cities = [];
    voucherState.hotels.forEach(h => {
      const c = (h.city || '').trim();
      if (c && !cities.some(x => x.toLowerCase() === c.toLowerCase())) cities.push(c);
    });
    if (cities.length > 0) {
      voucherState.destinations = cities.join('/ ');
      const dEl = document.getElementById('inp-destinations');
      if (dEl) dEl.value = voucherState.destinations;
    }
    const nights = calcTotalHotelNights();
    if (nights > 0) {
      const days = nights + 1;
      voucherState.duration = `${String(days).padStart(2, '0')} Day`;
      const durEl = document.getElementById('inp-duration');
      if (durEl) durEl.value = voucherState.duration;
      syncNightsToInclusions(false);
    }
    if (force) {
      voucherState.manualSummary = false;
      showToast('Synced Pax, Destinations, Duration & Nights!');
    }
    renderVoucher();
  };

  window.syncNightsToInclusions = function (notify) {
    const nights = calcTotalHotelNights();
    if (nights <= 0) {
      if (notify) showToast('Set hotel Check-in & Check-out dates first', 'warn');
      return;
    }
    const nStr = String(nights).padStart(2, '0') + 'N';
    let updated = false;
    voucherState.inclusions = voucherState.inclusions.map((line, i) => {
      if (!updated && (/\b\d+\s*N\b/i.test(line) || (i === 0 && /hotel|accomm/i.test(line)))) {
        updated = true;
        if (/\b\d+\s*N\b/i.test(line)) {
          return line.replace(/\b\d+\s*N\b/i, nStr);
        }
        return `${nStr} ${line}`;
      }
      return line;
    });
    if (!updated) {
      voucherState.inclusions.unshift(`${nStr} Hotel Accommodation with **Breakfast***`);
    }
    renderIncExcEditor();
    renderVoucher();
    if (notify) showToast(`Updated inclusion to ${nStr}`);
  };

  // ── 1. CUSTOMER NAMES EDITOR ──
  function renderCustomerNamesEditor() {
    const box = document.getElementById('customer-names-list');
    if (!box) return;
    box.innerHTML = voucherState.customerNames.map((name, idx) => `
      <div class="flex items-center gap-1.5">
        <span class="text-[10px] font-bold text-slate-400 w-4 text-right">${idx + 1}.</span>
        <select onchange="applyTitlePrefix(${idx}, this.value)" class="f-input f-input-sm w-16 text-xs font-semibold px-1" title="Quick Title">
          <option value="">Title</option>
          <option value="Mr. ">Mr.</option>
          <option value="Ms.">Ms.</option>
          <option value="Mrs.">Mrs.</option>
          <option value="Mstr.">Mstr.</option>
          <option value="Miss.">Miss.</option>
        </select>
        <input type="text" value="${escHtml(name)}" placeholder="e.g. Mr. JOHN DOE" class="f-input f-input-sm flex-1 font-medium uppercase" oninput="updateCustomerName(${idx}, this.value)">
        <button onclick="moveCustomerName(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} class="w-7 h-7 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-500 disabled:opacity-30 text-[11px]" title="Move Up"><i class="fas fa-chevron-up"></i></button>
        <button onclick="moveCustomerName(${idx}, 1)" ${idx === voucherState.customerNames.length - 1 ? 'disabled' : ''} class="w-7 h-7 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-500 disabled:opacity-30 text-[11px]" title="Move Down"><i class="fas fa-chevron-down"></i></button>
        <button onclick="removeCustomerName(${idx})" class="w-7 h-7 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px]" title="Remove Guest"><i class="fas fa-trash"></i></button>
      </div>
    `).join('');
  }

  window.updateCustomerName = function (idx, val) {
    voucherState.customerNames[idx] = val;
    if (!voucherState.manualSummary) {
      const cnt = voucherState.customerNames.filter(n => String(n || '').trim() !== '').length;
      if (cnt > 0) {
        voucherState.noOfPerson = String(cnt);
        const pEl = document.getElementById('inp-noOfPerson');
        if (pEl) pEl.value = voucherState.noOfPerson;
      }
    }
    renderVoucher();
  };

  window.applyTitlePrefix = function (idx, prefix) {
    if (!prefix) return;
    const cur = (voucherState.customerNames[idx] || '').replace(/^(Mr\.|Ms\.|Mrs\.|Mstr\.|Miss\.|Dr\.)\s*/i, '');
    voucherState.customerNames[idx] = prefix + cur;
    renderCustomerNamesEditor();
    renderVoucher();
  };

  window.addCustomerName = function () {
    voucherState.customerNames.push('');
    renderCustomerNamesEditor();
    const inputs = document.querySelectorAll('#customer-names-list input[type="text"]');
    if (inputs.length) inputs[inputs.length - 1].focus();
    renderVoucher();
  };

  window.removeCustomerName = function (idx) {
    if (voucherState.customerNames.length <= 1) {
      voucherState.customerNames[0] = '';
    } else {
      voucherState.customerNames.splice(idx, 1);
    }
    renderCustomerNamesEditor();
    recalcSummaryFromHotels(false);
    renderVoucher();
  };

  window.moveCustomerName = function (idx, dir) {
    const target = idx + dir;
    if (target < 0 || target >= voucherState.customerNames.length) return;
    const tmp = voucherState.customerNames[idx];
    voucherState.customerNames[idx] = voucherState.customerNames[target];
    voucherState.customerNames[target] = tmp;
    renderCustomerNamesEditor();
    renderVoucher();
  };

  // ── 2. HOTELS EDITOR ──
  function renderHotelsEditor() {
    const box = document.getElementById('hotels-list');
    if (!box) return;
    if (voucherState.hotels.length === 0) {
      box.innerHTML = `<div class="text-center py-5 text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-300">No hotels added yet. Click <strong>+ Add Hotel</strong> below.</div>`;
      return;
    }

    box.innerHTML = voucherState.hotels.map((h, hIdx) => {
      const r0 = h.rooms[0];
      const nights = r0 ? diffNights(r0.ciDate, r0.coDate) : 0;
      const cityLower = (h.city || '').trim().toLowerCase();
      const favChips = favoriteHotels
        .filter(f => !cityLower || !f.city || f.city.toLowerCase() === cityLower)
        .slice(0, 6);
      const isFav = isHotelFavorite(h.hotelName);
      const roomsHtml = h.rooms.map((r, rIdx) => `
        <div class="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Room Row ${rIdx + 1}</span>
            ${h.rooms.length > 1 ? `<button onclick="removeHotelRoom(${hIdx}, ${rIdx})" class="text-[10px] font-bold text-rose-600 hover:underline"><i class="fas fa-times mr-0.5"></i>Remove Row</button>` : ''}
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label class="f-label">C/I Date</label>
              <input type="date" value="${escHtml(displayToIsoDate(r.ciDate))}" class="f-input f-input-sm" oninput="updateHotelRoom(${hIdx}, ${rIdx}, 'ciDate', this.value, true)">
            </div>
            <div>
              <label class="f-label">C/O Date</label>
              <input type="date" value="${escHtml(displayToIsoDate(r.coDate))}" class="f-input f-input-sm" oninput="updateHotelRoom(${hIdx}, ${rIdx}, 'coDate', this.value, true)">
            </div>
            <div>
              <label class="f-label">Room Category</label>
              <input list="dl-room-categories" value="${escHtml(r.roomCategory)}" placeholder="Superior" class="f-input f-input-sm" oninput="updateHotelRoom(${hIdx}, ${rIdx}, 'roomCategory', this.value)">
            </div>
            <div>
              <label class="f-label">SGL/DBL/TPL</label>
              <input list="dl-room-types" value="${escHtml(r.roomPlan)}" placeholder="TPL" class="f-input f-input-sm font-semibold uppercase" oninput="updateHotelRoom(${hIdx}, ${rIdx}, 'roomPlan', this.value)">
            </div>
          </div>
          <div class="grid grid-cols-12 gap-2">
            <div class="col-span-3 sm:col-span-2">
              <label class="f-label">Adult</label>
              <input type="number" min="0" value="${escHtml(r.adult)}" class="f-input f-input-sm text-center font-bold" oninput="updateHotelRoom(${hIdx}, ${rIdx}, 'adult', this.value)">
            </div>
            <div class="col-span-3 sm:col-span-2">
              <label class="f-label">Child</label>
              <input type="number" min="0" value="${escHtml(r.child)}" class="f-input f-input-sm text-center font-bold" oninput="updateHotelRoom(${hIdx}, ${rIdx}, 'child', this.value)">
            </div>
            <div class="col-span-6 sm:col-span-3">
              <label class="f-label">Status</label>
              <input list="dl-hotel-statuses" value="${escHtml(r.status)}" placeholder="Confirmed" class="f-input f-input-sm" oninput="updateHotelRoom(${hIdx}, ${rIdx}, 'status', this.value)">
            </div>
            <div class="col-span-12 sm:col-span-5">
              <label class="f-label">Confirmation No. (Bold)</label>
              <input type="text" value="${escHtml(r.confirmationNo)}" placeholder="e.g. 7969760" class="f-input f-input-sm font-bold text-emerald-900" oninput="updateHotelRoom(${hIdx}, ${rIdx}, 'confirmationNo', this.value)">
            </div>
          </div>
        </div>
      `).join('');

      return `
        <div id="hotel-card-${hIdx}" draggable="true"
          ondragstart="onCardDragStart(event, 'hotel', ${hIdx})"
          ondragover="onCardDragOver(event, 'hotel', ${hIdx})"
          ondragleave="onCardDragLeave(event)"
          ondrop="onCardDrop(event, 'hotel', ${hIdx})"
          ondragend="onCardDragEnd()"
          class="border border-emerald-200 rounded-xl overflow-visible bg-white shadow-sm transition-all">
          <!-- Green mini header mirroring voucher -->
          <div class="px-3 py-2 bg-[#A8D08D]/45 border-b border-emerald-200 rounded-t-xl flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="cursor-grab active:cursor-grabbing text-emerald-900/50 hover:text-emerald-900 px-0.5" title="Drag to reorder hotel"><i class="fas fa-grip-vertical text-xs"></i></span>
              <span class="w-5 h-5 rounded-md bg-emerald-800 text-white text-[10px] font-extrabold flex items-center justify-center flex-shrink-0">${hIdx + 1}</span>
              <span class="font-extrabold text-xs text-emerald-950 truncate">${escHtml(h.city || 'New City')} — ${escHtml(h.hotelName || 'Select Hotel')}</span>
              ${nights > 0 ? `<span class="px-1.5 py-0.5 rounded bg-emerald-800/15 text-emerald-950 text-[10px] font-extrabold whitespace-nowrap">${nights}N</span>` : ''}
            </div>
            <div class="flex items-center gap-1 flex-shrink-0">
              <button onclick="moveHotel(${hIdx}, -1)" ${hIdx === 0 ? 'disabled' : ''} class="w-6 h-6 rounded bg-white/80 hover:bg-white text-slate-600 disabled:opacity-30 text-[10px]" title="Move Up"><i class="fas fa-arrow-up"></i></button>
              <button onclick="moveHotel(${hIdx}, 1)" ${hIdx === voucherState.hotels.length - 1 ? 'disabled' : ''} class="w-6 h-6 rounded bg-white/80 hover:bg-white text-slate-600 disabled:opacity-30 text-[10px]" title="Move Down"><i class="fas fa-arrow-down"></i></button>
              <button onclick="duplicateHotel(${hIdx})" class="w-6 h-6 rounded bg-white/80 hover:bg-white text-blue-600 text-[10px]" title="Duplicate Hotel"><i class="fas fa-copy"></i></button>
              <button onclick="removeHotel(${hIdx})" class="w-6 h-6 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 text-[10px]" title="Remove Hotel"><i class="fas fa-trash"></i></button>
            </div>
          </div>

          <div class="p-3 space-y-2.5">
            <div class="grid grid-cols-12 gap-2">
              <div class="col-span-4">
                <label class="f-label">Destination / City</label>
                <input list="dl-cities" value="${escHtml(h.city)}" placeholder="Bangkok" class="f-input f-input-sm font-bold" oninput="updateHotelField(${hIdx}, 'city', this.value)" onchange="renderHotelsEditor()">
              </div>
              <div class="col-span-8 ac-wrap">
                <label class="f-label flex items-center justify-between">
                  <span>Hotel Name (Master DB)</span>
                  <button type="button" onclick="togglePinFavoriteHotel(${hIdx})" class="text-[10px] font-bold ${isFav ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'} normal-case" title="${isFav ? 'Unpin from favorites' : 'Pin this hotel to 1-click favorites'}">
                    <i class="${isFav ? 'fas' : 'far'} fa-star mr-0.5"></i>${isFav ? 'Pinned' : 'Pin Fav'}
                  </button>
                </label>
                <input id="hotel-name-inp-${hIdx}" type="text" value="${escHtml(h.hotelName)}" placeholder="Type or pick hotel..." class="f-input f-input-sm font-semibold" autocomplete="off"
                  onfocus="openHotelAutocomplete(${hIdx}, this.value)"
                  oninput="updateHotelField(${hIdx}, 'hotelName', this.value); openHotelAutocomplete(${hIdx}, this.value)"
                  onblur="setTimeout(() => closeAcMenu('hotel-ac-${hIdx}'), 180)">
                <div id="hotel-ac-${hIdx}" class="ac-menu studio-scroll"></div>
              </div>
            </div>

            ${favChips.length > 0 ? `
              <div class="flex items-center gap-1 flex-wrap">
                <span class="text-[10px] font-bold text-slate-400 mr-0.5"><i class="fas fa-star text-amber-400"></i></span>
                ${favChips.map((f, fIdx) => `
                  <button type="button" onclick="applyFavHotel(${hIdx}, ${favoriteHotels.indexOf(f)})"
                    class="px-2 py-0.5 rounded-full text-[10.5px] font-semibold border transition ${h.hotelName && h.hotelName.toLowerCase() === f.name.toLowerCase() ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 hover:bg-emerald-50 text-slate-600 hover:text-emerald-800 border-slate-200'}">
                    ${escHtml(f.name)}
                  </button>
                `).join('')}
              </div>
            ` : ''}

            ${roomsHtml}

            <div class="flex items-center justify-between pt-0.5">
              <button onclick="addHotelRoom(${hIdx})" class="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 flex items-center gap-1">
                <i class="fas fa-plus-circle"></i> Add Extra Room Row (e.g. DBL + TPL)
              </button>
              ${hIdx < voucherState.hotels.length - 1 ? `<button onclick="chainSingleHotel(${hIdx})" class="text-[11px] font-semibold text-slate-500 hover:text-emerald-700"><i class="fas fa-link mr-1"></i>Sync C/O → Next Hotel C/I</button>` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  window.updateHotelField = function (hIdx, field, val) {
    if (!voucherState.hotels[hIdx]) return;
    voucherState.hotels[hIdx][field] = val;
    if (field === 'city') recalcSummaryFromHotels(false);
    // Update card title live without losing focus
    const card = document.getElementById('hotel-card-' + hIdx);
    if (card) {
      const titleEl = card.querySelector('.truncate');
      const h = voucherState.hotels[hIdx];
      if (titleEl) titleEl.textContent = `${h.city || 'New City'} — ${h.hotelName || 'Select Hotel'}`;
    }
    renderVoucher();
  };

  window.updateHotelRoom = function (hIdx, rIdx, field, val, isDate) {
    const h = voucherState.hotels[hIdx];
    if (!h || !h.rooms[rIdx]) return;
    h.rooms[rIdx][field] = val;
    if (isDate) {
      recalcSummaryFromHotels(false);
      // Update nights badge on card
      const nights = diffNights(h.rooms[0].ciDate, h.rooms[0].coDate);
      renderHotelsEditor();
    }
    renderVoucher();
  };

  window.applyFavHotel = function (hIdx, favIdx) {
    const f = favoriteHotels[favIdx];
    const h = voucherState.hotels[hIdx];
    if (!f || !h) return;
    pushUndoSnapshot('fav_hotel');
    h.hotelName = f.name;
    if (!h.city && f.city) h.city = f.city;
    renderHotelsEditor();
    recalcSummaryFromHotels(false);
    renderVoucher();
  };

  window.togglePinFavoriteHotel = function (hIdx) {
    const h = voucherState.hotels[hIdx];
    const name = (h && h.hotelName || '').trim();
    if (!name) {
      showToast('Enter a Hotel Name first to pin it', 'warn');
      return;
    }
    const existingIdx = favoriteHotels.findIndex(f => f.name.toLowerCase() === name.toLowerCase());
    if (existingIdx >= 0) {
      favoriteHotels.splice(existingIdx, 1);
      showToast(`Unpinned "${name}"`);
    } else {
      favoriteHotels.unshift({ name, city: (h.city || '').trim() });
      showToast(`Pinned "${name}" to 1-click favorites!`);
    }
    saveFavoriteHotels();
    renderHotelsEditor();
  };

  window.addHotel = function () {
    pushUndoSnapshot('add_hotel');
    const prev = voucherState.hotels[voucherState.hotels.length - 1];
    const prevRoom = prev && prev.rooms[0];
    const nextCi = prevRoom && prevRoom.coDate ? prevRoom.coDate : todayIso();
    const nextCo = addDaysIso(nextCi, 2);
    const defaultCity = prev && prev.city.toLowerCase() === 'bangkok' ? 'Phuket' : 'Bangkok';
    const adultCount = prevRoom ? prevRoom.adult : (voucherState.noOfPerson || '2');
    const roomPlan = prevRoom ? prevRoom.roomPlan : (Number(adultCount) === 3 ? 'TPL' : 'DBL');

    voucherState.hotels.push({
      id: uid('h'),
      city: defaultCity,
      hotelName: '',
      rooms: [{
        id: uid('r'),
        ciDate: nextCi,
        coDate: nextCo,
        roomCategory: 'Superior',
        roomPlan: roomPlan,
        adult: String(adultCount),
        child: prevRoom ? prevRoom.child : '0',
        status: 'Confirmed',
        confirmationNo: '',
        customRemarks: ''
      }]
    });
    renderHotelsEditor();
    recalcSummaryFromHotels(false);
    renderVoucher();
    const newInp = document.getElementById('hotel-name-inp-' + (voucherState.hotels.length - 1));
    if (newInp) newInp.focus();
  };

  window.removeHotel = function (hIdx) {
    pushUndoSnapshot('remove_hotel');
    voucherState.hotels.splice(hIdx, 1);
    renderHotelsEditor();
    recalcSummaryFromHotels(false);
    renderVoucher();
  };

  window.duplicateHotel = function (hIdx) {
    pushUndoSnapshot('dup_hotel');
    const copy = JSON.parse(JSON.stringify(voucherState.hotels[hIdx]));
    copy.id = uid('h');
    copy.rooms.forEach(r => { r.id = uid('r'); r.confirmationNo = ''; });
    voucherState.hotels.splice(hIdx + 1, 0, copy);
    renderHotelsEditor();
    recalcSummaryFromHotels(false);
    renderVoucher();
    showToast('Hotel duplicated');
  };

  window.moveHotel = function (hIdx, dir) {
    const t = hIdx + dir;
    if (t < 0 || t >= voucherState.hotels.length) return;
    const tmp = voucherState.hotels[hIdx];
    voucherState.hotels[hIdx] = voucherState.hotels[t];
    voucherState.hotels[t] = tmp;
    renderHotelsEditor();
    recalcSummaryFromHotels(false);
    renderVoucher();
  };

  window.addHotelRoom = function (hIdx) {
    const h = voucherState.hotels[hIdx];
    if (!h) return;
    const base = h.rooms[h.rooms.length - 1] || {};
    h.rooms.push({
      id: uid('r'),
      ciDate: base.ciDate || '',
      coDate: base.coDate || '',
      roomCategory: base.roomCategory || 'Superior',
      roomPlan: 'DBL',
      adult: '2',
      child: '0',
      status: base.status || 'Confirmed',
      confirmationNo: '',
      customRemarks: ''
    });
    renderHotelsEditor();
    renderVoucher();
  };

  window.removeHotelRoom = function (hIdx, rIdx) {
    const h = voucherState.hotels[hIdx];
    if (!h || h.rooms.length <= 1) return;
    h.rooms.splice(rIdx, 1);
    renderHotelsEditor();
    renderVoucher();
  };

  window.chainSingleHotel = function (hIdx) {
    const cur = voucherState.hotels[hIdx];
    const nxt = voucherState.hotels[hIdx + 1];
    if (!cur || !nxt || !cur.rooms[0] || !cur.rooms[0].coDate) return;
    const oldNights = Math.max(1, diffNights(nxt.rooms[0].ciDate, nxt.rooms[0].coDate) || 2);
    nxt.rooms.forEach(r => {
      r.ciDate = cur.rooms[0].coDate;
      r.coDate = addDaysIso(r.ciDate, oldNights);
    });
    renderHotelsEditor();
    recalcSummaryFromHotels(false);
    renderVoucher();
    showToast('Chained Check-in date to next hotel');
  };

  window.chainAllHotelDates = function () {
    for (let i = 0; i < voucherState.hotels.length - 1; i++) {
      const cur = voucherState.hotels[i];
      const nxt = voucherState.hotels[i + 1];
      if (cur.rooms[0] && cur.rooms[0].coDate && nxt.rooms[0]) {
        const oldNights = Math.max(1, diffNights(nxt.rooms[0].ciDate, nxt.rooms[0].coDate) || 2);
        nxt.rooms.forEach(r => {
          r.ciDate = cur.rooms[0].coDate;
          r.coDate = addDaysIso(r.ciDate, oldNights);
        });
      }
    }
    renderHotelsEditor();
    recalcSummaryFromHotels(false);
    renderVoucher();
    showToast('All hotel dates chained smoothly!');
  };

  // ── 3. DAY-WISE EXPERIENCES EDITOR ──
  function renderExperiencesEditor() {
    const box = document.getElementById('experiences-list');
    if (!box) return;
    if (voucherState.experiences.length === 0) {
      box.innerHTML = `<div class="text-center py-5 text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-300">No tours or transfers added yet. Click <strong>+ Add Tour</strong>, <strong>+ Add Transfer</strong>, or <strong>Pick from Master DB</strong>.</div>`;
      return;
    }

    const tripStartIso = voucherState.hotels.reduce((min, h) => {
      const ci = displayToIsoDate(h.rooms?.[0]?.ciDate);
      return ci && (!min || ci < min) ? ci : min;
    }, '');
    const tripEndIso = voucherState.hotels.reduce((max, h) => {
      const co = displayToIsoDate(h.rooms?.[0]?.coDate);
      return co && (!max || co > max) ? co : max;
    }, '');

    box.innerHTML = voucherState.experiences.map((e, idx) => {
      const isTransfer = /transfer|airport|arrival/i.test(e.particular || '');
      const isDeparture = /to\s+.*airport/i.test(e.particular || '');
      const accentBorder = isTransfer ? 'border-l-indigo-500' : 'border-l-emerald-500';
      const expIso = displayToIsoDate(e.date);
      let dayBadgeHtml = `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-extrabold">#${idx + 1}</span>`;
      if (tripStartIso && expIso) {
        const pa = tripStartIso.split('-').map(Number);
        const pb = expIso.split('-').map(Number);
        const dayNum = Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000) + 1;
        const outOfRange = (tripEndIso && expIso > tripEndIso) || dayNum < 1;
        dayBadgeHtml = outOfRange
          ? `<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-extrabold whitespace-nowrap" title="Outside hotel C/I - C/O range">Day ${dayNum} !</span>`
          : `<span class="px-1.5 py-0.5 rounded ${isTransfer ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-800'} text-[10px] font-extrabold whitespace-nowrap">Day ${dayNum}</span>`;
      }
      return `
        <div id="exp-row-${idx}" draggable="true"
          ondragstart="onCardDragStart(event, 'exp', ${idx})"
          ondragover="onCardDragOver(event, 'exp', ${idx})"
          ondragleave="onCardDragLeave(event)"
          ondrop="onCardDrop(event, 'exp', ${idx})"
          ondragend="onCardDragEnd()"
          class="bg-white border border-slate-200 border-l-4 ${accentBorder} rounded-xl p-2.5 shadow-sm space-y-1.5 transition-all">
          <div class="flex items-center justify-between gap-1.5 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-600 px-0.5" title="Drag to reorder"><i class="fas fa-grip-vertical text-xs"></i></span>
              ${dayBadgeHtml}
              <div class="flex items-center gap-1">
                <button onclick="stepExpDate(${idx}, -1)" class="w-5 h-5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-bold" title="-1 Day">-1</button>
                <input type="date" value="${escHtml(expIso)}" class="f-input f-input-sm w-32 py-0.5 text-[11.5px] font-semibold" oninput="updateExperience(${idx}, 'date', this.value, true)">
                <button onclick="stepExpDate(${idx}, 1)" class="w-5 h-5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-bold" title="+1 Day">+1</button>
              </div>
              <select class="f-input f-input-sm w-20 py-0.5 text-[11.5px] font-bold ${e.type === 'Pvt' ? 'text-indigo-700 bg-indigo-50/50' : 'text-emerald-700 bg-emerald-50/50'}" onchange="updateExperience(${idx}, 'type', this.value, true)">
                <option value="Pvt" ${e.type === 'Pvt' ? 'selected' : ''}>Pvt</option>
                <option value="Join" ${e.type === 'Join' ? 'selected' : ''}>Join</option>
                <option value="SIC" ${e.type === 'SIC' ? 'selected' : ''}>SIC</option>
                <option value="Ticket" ${e.type === 'Ticket' ? 'selected' : ''}>Ticket</option>
                <option value="-" ${e.type === '-' ? 'selected' : ''}>-</option>
              </select>
              <input id="exp-time-inp-${idx}" type="text" value="${escHtml(e.time)}" placeholder="09:00" class="f-input f-input-sm w-16 py-0.5 text-[11.5px] text-center font-semibold" title="Pick-up / Flight Time (e.g. 09:00 or -)" oninput="updateExperience(${idx}, 'time', this.value)">
            </div>
            <div class="flex items-center gap-1">
              <button onclick="moveExperience(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} class="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 text-slate-500 disabled:opacity-30 text-[10px]" title="Move Up"><i class="fas fa-arrow-up"></i></button>
              <button onclick="moveExperience(${idx}, 1)" ${idx === voucherState.experiences.length - 1 ? 'disabled' : ''} class="w-6 h-6 rounded bg-slate-100 hover:bg-slate-200 text-slate-500 disabled:opacity-30 text-[10px]" title="Move Down"><i class="fas fa-arrow-down"></i></button>
              <button onclick="duplicateExperience(${idx})" class="w-6 h-6 rounded bg-blue-50 hover:bg-blue-100 text-blue-600 text-[10px]" title="Duplicate Row"><i class="fas fa-copy"></i></button>
              <button onclick="removeExperience(${idx})" class="w-6 h-6 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 text-[10px]" title="Remove Row"><i class="fas fa-trash"></i></button>
            </div>
          </div>

          <div class="grid grid-cols-12 gap-2">
            <div class="col-span-12 sm:col-span-7 ac-wrap">
              <input id="exp-part-inp-${idx}" type="text" value="${escHtml(e.particular)}" placeholder="Search Master DB tour/transfer or type custom..." class="f-input f-input-sm font-medium" autocomplete="off"
                onfocus="openExpAutocomplete(${idx}, this.value)"
                oninput="updateExperience(${idx}, 'particular', this.value); openExpAutocomplete(${idx}, this.value)"
                onblur="setTimeout(() => closeAcMenu('exp-ac-${idx}'), 180)">
              <div id="exp-ac-${idx}" class="ac-menu studio-scroll"></div>
            </div>
            <div class="col-span-12 sm:col-span-5">
              <div class="flex gap-1">
                <input id="exp-rem-inp-${idx}" type="text" value="${escHtml(e.remarks)}" placeholder="Flight No. or Remarks" class="f-input f-input-sm flex-1 font-semibold text-slate-700" oninput="updateExperience(${idx}, 'remarks', this.value)">
                <button onclick="setExpRemarkQuick(${idx}, 'Operation team will inform the pick-up time')" title="Set: Operation team will inform the pick-up time" class="px-1.5 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-bold whitespace-nowrap">Ops</button>
                <button onclick="setExpRemarkQuick(${idx}, '')" title="Clear Remarks" class="px-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-500 text-[10px]"><i class="fas fa-eraser"></i></button>
              </div>
            </div>
          </div>

          <!-- 1-Click Time Chips + -3h Airport Pick-up Calculator + Flight Prefixes -->
          <div class="flex items-center justify-between gap-1.5 flex-wrap pt-0.5 text-[10px]">
            <div class="flex items-center gap-1 flex-wrap">
              <span class="text-slate-400 font-bold"><i class="far fa-clock"></i></span>
              ${QUICK_TIME_CHIPS.map(tm => `
                <button type="button" onclick="setExpTimeQuick(${idx}, '${tm}')"
                  class="px-1.5 py-0.2 rounded border font-semibold transition ${(e.time || '-') === tm ? 'bg-slate-800 text-white border-slate-800' : 'bg-slate-50 hover:bg-slate-200 text-slate-600 border-slate-200'}">${tm}</button>
              `).join('')}
              <button type="button" onclick="calcAirportPickupMinus4h(${idx})"
                class="px-1.5 py-0.2 rounded border font-bold transition ${isDeparture ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700' : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'}"
                title="Enter Flight Departure Time (HH:MM) to auto-set Hotel Pick-up 4 hours earlier">
                <i class="fas fa-plane-departure mr-0.5"></i>-4h Pickup
              </button>
            </div>
            ${isTransfer ? `
              <div class="flex items-center gap-1">
                <span class="text-slate-400 font-bold">Flight:</span>
                ${['FD ', 'UL ', 'TG ', 'AK '].map(code => `
                  <button type="button" onclick="prefixExpFlight(${idx}, '${code}')" class="px-1.5 py-0.2 rounded bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 font-bold">${code.trim()}</button>
                `).join('')}
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  window.setExpTimeQuick = function (idx, tm) {
    if (!voucherState.experiences[idx]) return;
    pushUndoSnapshot('set_time');
    voucherState.experiences[idx].time = tm;
    const inp = document.getElementById('exp-time-inp-' + idx);
    if (inp) inp.value = tm;
    renderExperiencesEditor();
    renderVoucher();
  };

  window.calcAirportPickupMinus4h = function (idx) {
    const e = voucherState.experiences[idx];
    if (!e) return;
    const raw = prompt('Enter Flight Departure Time in 24h HH:MM (e.g. 15:30) to auto-calculate Hotel Pick-up (-4 hours):', '15:30');
    if (!raw) return;
    const m = raw.trim().match(/^(\d{1,2})[:.](\d{2})$/);
    if (!m) {
      showToast('Please enter time like 15:30', 'warn');
      return;
    }
    let totalMins = (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) - 240;
    if (totalMins < 0) totalMins += 1440;
    const hh = String(Math.floor(totalMins / 60)).padStart(2, '0');
    const mm = String(totalMins % 60).padStart(2, '0');
    const pickup = `${hh}:${mm}`;
    pushUndoSnapshot('calc_pickup_4h');
    e.time = pickup;
    renderExperiencesEditor();
    renderVoucher();
    showToast(`Pick-up set to ${pickup} (4h before ${raw.trim()} flight)`);
  };
  // Backward-compatible alias
  window.calcAirportPickupMinus3h = window.calcAirportPickupMinus4h;

  window.prefixExpFlight = function (idx, code) {
    const e = voucherState.experiences[idx];
    if (!e) return;
    const cur = (e.remarks || '').replace(/^(Flight\s*No\.?|Domestic\s*Flight)$/i, '').trim();
    const digits = cur.replace(/^[A-Z]{2}\s*/i, '');
    e.remarks = code + digits;
    const inp = document.getElementById('exp-rem-inp-' + idx);
    if (inp) {
      inp.value = e.remarks;
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
    renderVoucher();
  };

  // ── DRAG & DROP HANDLERS (HOTELS & EXPERIENCES) ──
  window.onCardDragStart = function (ev, kind, idx) {
    // Allow normal text selection inside inputs without hijacking drag
    if (ev.target && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/i.test(ev.target.tagName)) {
      ev.preventDefault();
      return;
    }
    dragKind = kind;
    dragFromIdx = idx;
    ev.dataTransfer.effectAllowed = 'move';
    try { ev.dataTransfer.setData('text/plain', `${kind}:${idx}`); } catch (e) {}
    ev.currentTarget.style.opacity = '0.5';
  };

  window.onCardDragOver = function (ev, kind, idx) {
    if (dragKind !== kind || dragFromIdx === idx) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'move';
    ev.currentTarget.classList.add('ring-2', 'ring-emerald-500');
  };

  window.onCardDragLeave = function (ev) {
    ev.currentTarget.classList.remove('ring-2', 'ring-emerald-500');
  };

  window.onCardDrop = function (ev, kind, targetIdx) {
    ev.preventDefault();
    ev.currentTarget.classList.remove('ring-2', 'ring-emerald-500');
    if (dragKind !== kind || dragFromIdx < 0 || dragFromIdx === targetIdx) return;
    pushUndoSnapshot('drag_reorder');
    if (kind === 'hotel') {
      const [moved] = voucherState.hotels.splice(dragFromIdx, 1);
      voucherState.hotels.splice(targetIdx, 0, moved);
      renderHotelsEditor();
      recalcSummaryFromHotels(false);
    } else if (kind === 'exp') {
      const [moved] = voucherState.experiences.splice(dragFromIdx, 1);
      voucherState.experiences.splice(targetIdx, 0, moved);
      renderExperiencesEditor();
    }
    renderVoucher();
    showToast('Reordered smoothly!');
  };

  window.onCardDragEnd = function () {
    dragKind = null;
    dragFromIdx = -1;
    document.querySelectorAll('[id^="hotel-card-"], [id^="exp-row-"]').forEach(el => {
      el.style.opacity = '';
      el.classList.remove('ring-2', 'ring-emerald-500');
    });
  };

  window.updateExperience = function (idx, field, val, reRenderSelect) {
    if (!voucherState.experiences[idx]) return;
    voucherState.experiences[idx][field] = val;
    if (reRenderSelect) renderExperiencesEditor();
    renderVoucher();
  };

  window.setExpRemarkQuick = function (idx, text) {
    if (!voucherState.experiences[idx]) return;
    voucherState.experiences[idx].remarks = text;
    const inp = document.getElementById('exp-rem-inp-' + idx);
    if (inp) inp.value = text;
    if (text && (!voucherState.experiences[idx].time || voucherState.experiences[idx].time === '')) {
      voucherState.experiences[idx].time = '-';
    }
    renderVoucher();
  };

  window.stepExpDate = function (idx, delta) {
    const e = voucherState.experiences[idx];
    if (!e) return;
    const base = displayToIsoDate(e.date) || (voucherState.hotels[0]?.rooms[0]?.ciDate) || todayIso();
    e.date = addDaysIso(base, delta);
    renderExperiencesEditor();
    renderVoucher();
  };

  window.addExperience = function (kind) {
    pushUndoSnapshot('add_exp');
    const lastExp = voucherState.experiences[voucherState.experiences.length - 1];
    const firstCi = voucherState.hotels[0]?.rooms[0]?.ciDate || todayIso();
    const nextDate = lastExp && lastExp.date ? lastExp.date : firstCi;
    const isTr = kind === 'transfer';
    voucherState.experiences.push({
      id: uid('e'),
      date: nextDate,
      particular: isTr ? 'Private transfer from Bangkok Airport to Bangkok Hotel' : '',
      type: isTr ? 'Pvt' : 'Join',
      time: '-',
      remarks: isTr ? '' : 'Operation team will inform the pick-up time'
    });
    renderExperiencesEditor();
    renderVoucher();
    const newInp = document.getElementById('exp-part-inp-' + (voucherState.experiences.length - 1));
    if (newInp) {
      newInp.focus();
      if (!isTr) openExpAutocomplete(voucherState.experiences.length - 1, '');
    }
  };

  window.removeExperience = function (idx) {
    pushUndoSnapshot('remove_exp');
    voucherState.experiences.splice(idx, 1);
    renderExperiencesEditor();
    renderVoucher();
  };

  window.duplicateExperience = function (idx) {
    pushUndoSnapshot('dup_exp');
    const copy = Object.assign({}, voucherState.experiences[idx], { id: uid('e') });
    voucherState.experiences.splice(idx + 1, 0, copy);
    renderExperiencesEditor();
    renderVoucher();
  };

  window.moveExperience = function (idx, dir) {
    const t = idx + dir;
    if (t < 0 || t >= voucherState.experiences.length) return;
    const tmp = voucherState.experiences[idx];
    voucherState.experiences[idx] = voucherState.experiences[t];
    voucherState.experiences[t] = tmp;
    renderExperiencesEditor();
    renderVoucher();
  };

  window.sortExperiencesByDate = function () {
    voucherState.experiences.sort((a, b) => {
      const da = displayToIsoDate(a.date) || '9999-99-99';
      const db = displayToIsoDate(b.date) || '9999-99-99';
      if (da !== db) return da.localeCompare(db);
      const ta = /^\d{2}:\d{2}$/.test((a.time || '').trim()) ? a.time.trim() : '99:99';
      const tb = /^\d{2}:\d{2}$/.test((b.time || '').trim()) ? b.time.trim() : '99:99';
      return ta.localeCompare(tb);
    });
    renderExperiencesEditor();
    renderVoucher();
    showToast('Sorted experiences chronologically!');
  };

  window.autoGenerateTransfersFromHotels = function () {
    if (voucherState.hotels.length === 0) {
      showToast('Add at least one hotel first!', 'warn');
      return;
    }
    const generated = [];
    const hotels = voucherState.hotels;
    const isRoadPair = (c1, c2) => {
      const pair = [c1.toLowerCase(), c2.toLowerCase()].sort().join('|');
      return pair === 'bangkok|pattaya' || pair === 'krabi|phuket';
    };

    // Arrival transfer for first hotel
    const firstCity = (hotels[0].city || 'Bangkok').trim();
    const firstCi = hotels[0].rooms[0]?.ciDate || todayIso();
    if (/phuket/i.test(firstCity)) {
      generated.push({ id: uid('e'), date: firstCi, particular: 'Arrival at Phuket Airport and Transfer to Phuket Hotel Pvt Basis', type: 'Pvt', time: '-', remarks: 'Flight No.' });
    } else if (/pattaya/i.test(firstCity)) {
      generated.push({ id: uid('e'), date: firstCi, particular: 'Private Arrival at Bangkok Airport and Transfer to Pattaya Hotel', type: 'Pvt', time: '-', remarks: 'Flight No.' });
    } else {
      generated.push({ id: uid('e'), date: firstCi, particular: `Private transfer from ${firstCity} Airport to ${firstCity} Hotel`, type: 'Pvt', time: '-', remarks: 'Flight No.' });
    }

    // Inter-city transfers
    for (let i = 0; i < hotels.length - 1; i++) {
      const c1 = (hotels[i].city || 'Bangkok').trim();
      const c2 = (hotels[i + 1].city || 'Phuket').trim();
      const switchDate = hotels[i].rooms[0]?.coDate || hotels[i + 1].rooms[0]?.ciDate || firstCi;
      if (c1.toLowerCase() === c2.toLowerCase()) continue;
      if (isRoadPair(c1, c2)) {
        generated.push({ id: uid('e'), date: switchDate, particular: `Private Transfer ${c1} Hotel to ${c2} Hotel`, type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' });
      } else {
        const depAirport = /pattaya/i.test(c1) ? 'Bangkok' : c1;
        generated.push({ id: uid('e'), date: switchDate, particular: `PVT Transfer ${c1} Hotel to ${depAirport} Airport`, type: 'Pvt', time: '-', remarks: 'Operation team will inform the pick-up time' });
        if (/phuket/i.test(c2)) {
          generated.push({ id: uid('e'), date: switchDate, particular: 'Arrival at Phuket Airport and Transfer to Phuket Hotel Pvt Basis', type: 'Pvt', time: '-', remarks: 'Domestic Flight' });
        } else {
          generated.push({ id: uid('e'), date: switchDate, particular: `Private transfer from ${c2} Airport to ${c2} Hotel`, type: 'Pvt', time: '-', remarks: 'Domestic Flight' });
        }
      }
    }

    // Departure transfer for last hotel
    const lastHotel = hotels[hotels.length - 1];
    const lastCity = (lastHotel.city || 'Bangkok').trim();
    const lastCo = lastHotel.rooms[0]?.coDate || firstCi;
    const depAirport = /pattaya/i.test(lastCity) ? 'Bangkok' : lastCity;
    generated.push({ id: uid('e'), date: lastCo, particular: `Private Transfer ${lastCity} Hotel to ${depAirport} Airport`, type: 'Pvt', time: '-', remarks: 'Flight No.' });

    voucherState.experiences = voucherState.experiences.concat(generated);
    sortExperiencesByDate();
    showToast(`Added ${generated.length} smart transfer rows!`);
  };

  // ── 4. INCLUSIONS & EXCLUSIONS EDITOR ──
  function renderIncExcEditor() {
    ['inclusions', 'exclusions'].forEach(key => {
      const box = document.getElementById(key + '-list');
      if (!box) return;
      box.innerHTML = voucherState[key].map((line, idx) => `
        <div class="flex items-center gap-1">
          <input type="text" value="${escHtml(line)}" class="f-input f-input-sm flex-1 text-xs" oninput="updateIncExcItem('${key}', ${idx}, this.value)">
          <button onclick="removeIncExcItem('${key}', ${idx})" class="w-6 h-6 rounded bg-white hover:bg-rose-50 text-rose-500 border border-slate-200 text-[10px]" title="Remove"><i class="fas fa-times"></i></button>
        </div>
      `).join('');
    });
  }

  window.updateIncExcItem = function (key, idx, val) {
    voucherState[key][idx] = val;
    renderVoucher();
  };

  window.addIncExcItem = function (key) {
    voucherState[key].push('');
    renderIncExcEditor();
    const inputs = document.querySelectorAll(`#${key}-list input`);
    if (inputs.length) inputs[inputs.length - 1].focus();
    renderVoucher();
  };

  window.removeIncExcItem = function (key, idx) {
    voucherState[key].splice(idx, 1);
    renderIncExcEditor();
    renderVoucher();
  };

  window.resetIncExcDefaults = function () {
    voucherState.inclusions = DEFAULT_INCLUSIONS.slice();
    voucherState.exclusions = DEFAULT_EXCLUSIONS.slice();
    syncNightsToInclusions(false);
    renderIncExcEditor();
    renderVoucher();
    showToast('Restored standard SLW Inclusions & Exclusions');
  };

  window.resetTemplateDefaults = function () {
    voucherState.template = Object.assign({}, DEFAULT_TEMPLATE);
    syncFormInputsFromState();
    renderVoucher();
    showToast('Restored exact official PDF header & special note');
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // MASTER DB SYNC & SMART AUTOCOMPLETE (HOTELS + 183 TOURS + TRANSFERS)
  // ═══════════════════════════════════════════════════════════════════════════
  function rebuildAutocompleteCatalog() {
    // 1. Clean individual hotels (split comma-separated "or Similar" master DB bundles!)
    const hotelSeen = new Set();
    const hotelList = [];
    const pushHotel = (rawName, city, star) => {
      let clean = String(rawName || '')
        .replace(/\bor\s+similar.*$/i, '')
        .replace(/\s+\d\*\s*$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!clean || clean.length < 3) return;
      const key = clean.toLowerCase();
      if (hotelSeen.has(key)) return;
      hotelSeen.add(key);
      hotelList.push({ name: clean, city: (city || '').trim(), star: star || '' });
    };

    // Always include official favorites
    pushHotel('Tango Vibrant Hotel Bangkok', 'Bangkok', '3');
    pushHotel('Citrus Patong -Patong', 'Phuket', '4');

    (masterDb.hotels || []).forEach(h => {
      const loc = (h.location || '').trim();
      const raw = String(h.name || '');
      if (raw.includes(',')) {
        raw.split(',').forEach(part => pushHotel(part, loc, h.star));
      } else {
        pushHotel(raw, loc, h.star);
      }
    });
    parsedHotelChoices = hotelList;

    // 2. Unified Tours & Transfers list
    const expSeen = new Set();
    const expList = [];
    const pushExp = (name, city, kind) => {
      const clean = String(name || '').replace(/\s+/g, ' ').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (expSeen.has(key)) return;
      expSeen.add(key);
      expList.push({ name: clean, city: (city || '').trim(), kind });
    };

    COMMON_TRANSFERS.forEach(tr => pushExp(tr.name, tr.location, 'transfer'));
    (masterDb.transfers || []).forEach(tr => pushExp(tr.name, tr.location, 'transfer'));
    (masterDb.tours || []).forEach(t => pushExp(t.name, t.location, 'tour'));
    parsedExpChoices = expList;
  }

  function updateDbSyncBadge(source) {
    const pill = document.getElementById('db-sync-pill');
    if (!pill) return;
    const hCount = parsedHotelChoices.length;
    const eCount = parsedExpChoices.length;
    if (source === 'cloud') {
      pill.innerHTML = `<i class="fas fa-cloud text-emerald-400 mr-1"></i>Cloud DB: ${hCount} Hotels, ${eCount} Tours/Transfers`;
    } else if (source === 'local') {
      pill.innerHTML = `<i class="fas fa-database text-sky-400 mr-1"></i>Master DB: ${hCount} Hotels, ${eCount} Tours/Transfers`;
    } else {
      pill.innerHTML = `<i class="fas fa-database text-amber-400 mr-1"></i>Built-in DB: ${hCount} Hotels, ${eCount} Tours`;
    }
  }

  window.syncMasterDbFromCloud = async function (manual) {
    let source = 'builtin';
    // 1. Load local cache instantly
    try {
      const cached = localStorage.getItem(MASTER_DB_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && (Array.isArray(parsed.hotels) || Array.isArray(parsed.tours))) {
          masterDb = parsed;
          source = 'local';
        }
      }
    } catch (e) {}

    // 2. Try Firebase Cloud
    try {
      if (window.bpAuthReady) await window.bpAuthReady;
      if (window.db && (!window.auth || window.auth.currentUser)) {
        const doc = await window.db.collection('slw_settings').doc('master_inventory').get();
        if (doc.exists) {
          const data = doc.data();
          if (data && (Array.isArray(data.hotels) || Array.isArray(data.tours))) {
            masterDb = data;
            source = 'cloud';
            try { localStorage.setItem(MASTER_DB_STORAGE_KEY, JSON.stringify(masterDb)); } catch (e) {}
          }
        }
      }
    } catch (e) {
      console.warn('Cloud Master DB sync fallback:', e);
    }

    // 3. Fallback to static master_db.json if still empty
    if (!masterDb.hotels?.length && !masterDb.tours?.length) {
      try {
        const resp = await fetch('./master_db.json');
        if (resp.ok) {
          masterDb = await resp.json();
          source = 'local';
        }
      } catch (e) {}
    }

    rebuildAutocompleteCatalog();
    updateDbSyncBadge(source);
    if (manual) showToast(`Synced Master DB (${parsedHotelChoices.length} hotels, ${parsedExpChoices.length} tours/transfers)`);
  };

  window.closeAcMenu = function (id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  };

  window.openHotelAutocomplete = function (hIdx, query) {
    const menu = document.getElementById('hotel-ac-' + hIdx);
    if (!menu) return;
    const q = String(query || '').trim().toLowerCase();
    const cityFilter = (voucherState.hotels[hIdx]?.city || '').trim().toLowerCase();

    const matches = parsedHotelChoices
      .filter(h => !q || h.name.toLowerCase().includes(q) || h.city.toLowerCase().includes(q))
      .sort((a, b) => {
        const aCity = cityFilter && a.city.toLowerCase() === cityFilter ? 0 : 1;
        const bCity = cityFilter && b.city.toLowerCase() === cityFilter ? 0 : 1;
        if (aCity !== bCity) return aCity - bCity;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 14);

    if (matches.length === 0) {
      menu.classList.remove('open');
      return;
    }

    activeHotelMatches = matches;
    menu.innerHTML = matches.map((h, mIdx) => `
      <div class="ac-item" onmousedown="pickHotelSuggestionByIndex(${hIdx}, ${mIdx})">
        <span class="font-semibold truncate">${escHtml(h.name)}</span>
        <span class="ac-badge">${escHtml(h.city || 'Thailand')}${h.star ? ' ' + escHtml(h.star) + '★' : ''}</span>
      </div>
    `).join('');
    menu.classList.add('open');
  };

  window.pickHotelSuggestionByIndex = function (hIdx, mIdx) {
    const picked = activeHotelMatches[mIdx];
    const h = voucherState.hotels[hIdx];
    if (!picked || !h) return;
    h.hotelName = picked.name;
    if (!h.city && picked.city) h.city = picked.city;
    closeAcMenu('hotel-ac-' + hIdx);
    renderHotelsEditor();
    recalcSummaryFromHotels(false);
    renderVoucher();
  };

  window.openExpAutocomplete = function (idx, query) {
    const menu = document.getElementById('exp-ac-' + idx);
    if (!menu) return;
    const q = String(query || '').trim().toLowerCase();

    const matches = parsedExpChoices
      .filter(item => !q || item.name.toLowerCase().includes(q) || item.city.toLowerCase().includes(q))
      .slice(0, 16);

    if (matches.length === 0) {
      menu.classList.remove('open');
      return;
    }

    activeExpMatches = matches;
    menu.innerHTML = matches.map((item, mIdx) => `
      <div class="ac-item" onmousedown="pickExpSuggestionByIndex(${idx}, ${mIdx})">
        <span class="truncate">${escHtml(item.name)}</span>
        <span class="ac-badge ${item.kind === 'transfer' ? '!bg-indigo-100 !text-indigo-700' : '!bg-emerald-100 !text-emerald-700'}">
          ${item.kind === 'transfer' ? 'Pvt Transfer' : (escHtml(item.city || 'Tour'))}
        </span>
      </div>
    `).join('');
    menu.classList.add('open');
  };

  window.pickExpSuggestionByIndex = function (idx, mIdx) {
    const picked = activeExpMatches[mIdx];
    const e = voucherState.experiences[idx];
    if (!picked || !e) return;
    e.particular = picked.name;
    if (picked.kind === 'transfer' || /\b(pvt|private)\b/i.test(picked.name)) {
      e.type = 'Pvt';
    } else {
      e.type = 'Join';
      if (!e.remarks) e.remarks = 'Operation team will inform the pick-up time';
    }
    closeAcMenu('exp-ac-' + idx);
    renderExperiencesEditor();
    renderVoucher();
  };

  // ── MASTER DB MULTI-PICKER CATALOG MODAL ──
  window.openTourCatalogModal = function () {
    openModal('modal-tour-catalog');
    renderTourCatalog();
    setTimeout(() => document.getElementById('catalog-search')?.focus(), 80);
  };

  window.renderTourCatalog = function () {
    const box = document.getElementById('catalog-list');
    if (!box) return;
    const q = (document.getElementById('catalog-search')?.value || '').trim().toLowerCase();
    const city = (document.getElementById('catalog-city-filter')?.value || '').trim().toLowerCase();
    const kind = document.getElementById('catalog-kind-filter')?.value || 'all';

    const items = parsedExpChoices.filter(it => {
      if (kind !== 'all' && it.kind !== kind) return false;
      if (city && !it.city.toLowerCase().includes(city)) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.city.toLowerCase().includes(q)) return false;
      return true;
    }).slice(0, 80);

    activeCatalogItems = items;
    if (items.length === 0) {
      box.innerHTML = '<div class="text-center py-8 text-xs text-slate-400">No matching tours or transfers found.</div>';
      return;
    }

    box.innerHTML = items.map((it, i) => `
      <div class="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 hover:border-purple-400 hover:bg-purple-50/40 transition">
        <div class="min-w-0">
          <div class="text-xs font-bold text-slate-800 truncate">${escHtml(it.name)}</div>
          <div class="text-[10px] text-slate-500 flex items-center gap-1.5 mt-0.5">
            <span class="px-1.5 py-0.2 rounded ${it.kind === 'transfer' ? 'bg-indigo-100 text-indigo-700' : 'bg-emerald-100 text-emerald-700'} font-bold">${it.kind === 'transfer' ? 'Transfer' : 'Tour'}</span>
            <span>${escHtml(it.city || 'Thailand')}</span>
          </div>
        </div>
        <div class="flex items-center gap-1 flex-shrink-0">
          <button onclick="addCatalogItemByIndex(${i}, 'Join')" class="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold">+ Join</button>
          <button onclick="addCatalogItemByIndex(${i}, 'Pvt')" class="px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold">+ Pvt</button>
        </div>
      </div>
    `).join('');
  };

  window.addCatalogItemByIndex = function (i, type) {
    const picked = activeCatalogItems[i];
    if (!picked) return;
    const lastExp = voucherState.experiences[voucherState.experiences.length - 1];
    const baseDate = lastExp?.date || voucherState.hotels[0]?.rooms[0]?.ciDate || todayIso();
    voucherState.experiences.push({
      id: uid('e'),
      date: baseDate,
      particular: picked.name,
      type: type,
      time: '-',
      remarks: type === 'Join' ? 'Operation team will inform the pick-up time' : ''
    });
    renderExperiencesEditor();
    renderVoucher();
    showToast(`Added: ${picked.name.slice(0, 38)}`);
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 1-CLICK IMPORT FROM TOUR COSTING INQ QUOTATION HUB
  // ═══════════════════════════════════════════════════════════════════════════
  window.openInqImportModal = async function () {
    const sd = document.getElementById('inq-start-date');
    if (sd && !sd.value) sd.value = voucherState.hotels[0]?.rooms[0]?.ciDate || addDaysIso(todayIso(), 14);
    openModal('modal-inq');
    await loadInqQuotations(false);
  };

  window.loadInqQuotations = async function (forceCloud) {
    const box = document.getElementById('inq-list-container');
    if (box) box.innerHTML = '<div class="text-center py-8 text-xs text-slate-500"><i class="fas fa-spinner fa-spin mr-1.5"></i>Loading INQ Quotations...</div>';

    const byKey = new Map();
    // 1. Read local index
    try {
      const raw = localStorage.getItem(INQ_INDEX_STORAGE_KEY) || localStorage.getItem('slw_quotation_index');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) arr.forEach(item => { if (item && item.inq) byKey.set(item.inq, item); });
      }
    } catch (e) {}

    // 2. Read Cloud index
    try {
      if (window.bpAuthReady) await window.bpAuthReady;
      if (window.db && (!window.auth || window.auth.currentUser)) {
        const doc = await window.db.collection('slw_settings').doc('quotation_index').get();
        if (doc.exists) {
          const data = doc.data();
          const items = Array.isArray(data?.items) ? data.items : (Array.isArray(data?.quotations) ? data.quotations : []);
          items.forEach(item => { if (item && item.inq) byKey.set(item.inq, item); });
        }
        if (byKey.size === 0 || forceCloud) {
          const snap = await window.db.collection('slw_quotations').limit(60).get();
          snap.forEach(d => {
            const q = d.data() || {};
            const key = q.inq || d.id;
            if (!byKey.has(key)) {
              byKey.set(key, {
                inq: key,
                clientName: q.clientName || 'Client',
                title: q.title || q.cities || key,
                cities: q.cities || '',
                paxText: q.paxText || '',
                updatedAt: q.updatedAt || ''
              });
            }
          });
        }
      }
    } catch (e) {
      console.warn('INQ Hub cloud read:', e);
    }

    inqQuotationsList = Array.from(byKey.values()).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    renderInqList();
  };

  window.renderInqList = function () {
    const box = document.getElementById('inq-list-container');
    if (!box) return;
    const q = (document.getElementById('inq-search-input')?.value || '').trim().toLowerCase();
    const filtered = inqQuotationsList.filter(item => {
      if (!q) return true;
      return String(item.inq || '').toLowerCase().includes(q)
        || String(item.clientName || '').toLowerCase().includes(q)
        || String(item.title || '').toLowerCase().includes(q)
        || String(item.cities || '').toLowerCase().includes(q);
    });

    let htmlPrefix = '';
    try {
      const pendingRaw = localStorage.getItem('SLW_PENDING_COSTING_DATA');
      if (pendingRaw) {
        const activeInq = localStorage.getItem('SLW_ACTIVE_INQ') || 'Latest Costing';
        const activeClient = localStorage.getItem('SLW_ACTIVE_INQ_CLIENT') || '';
        const activeTitle = localStorage.getItem('SLW_ACTIVE_INQ_TITLE') || '';
        htmlPrefix = `
          <div class="p-3 rounded-xl border-2 border-emerald-400 bg-emerald-50/70 flex items-center justify-between gap-3 mb-2">
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold uppercase">Active Tour Costing</span>
                <span class="text-xs font-extrabold text-emerald-950 truncate">${escHtml(activeInq)}${activeClient ? ' — ' + escHtml(activeClient) : ''}</span>
              </div>
              <div class="text-[11px] text-emerald-800 mt-0.5 truncate">${escHtml(activeTitle || 'Currently open in Tour Costing Builder')}</div>
            </div>
            <button onclick="importPendingTourCosting()" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex-shrink-0 transition shadow-sm">
              <i class="fas fa-bolt mr-1"></i>Load Active
            </button>
          </div>
        `;
      }
    } catch (e) {}

    if (filtered.length === 0) {
      box.innerHTML = htmlPrefix + `<div class="text-center py-10 text-xs text-slate-500">
        <i class="fas fa-folder-open text-2xl text-slate-300 mb-2 block"></i>
        No saved INQ quotations found${q ? ' matching "' + escHtml(q) + '"' : ''}.<br>
        <span class="text-[11px] text-slate-400">Save a quotation in Tour Costing Builder or use <strong>Presets</strong>!</span>
      </div>`;
      return;
    }

    box.innerHTML = htmlPrefix + filtered.slice(0, 50).map(item => `
      <div class="p-3 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/30 transition flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[11px] font-extrabold">${escHtml(item.inq)}</span>
            <span class="font-bold text-xs text-slate-800 truncate">${escHtml(item.clientName || 'Client')}</span>
            ${item.paxText ? `<span class="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">${escHtml(item.paxText)}</span>` : ''}
          </div>
          <div class="text-[11px] text-slate-600 mt-1 truncate">${escHtml(item.title || item.cities || '')}</div>
        </div>
        <button onclick="importFromInqKey('${escHtml(item.inq).replace(/'/g, "\\'")}')" class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex-shrink-0 transition">
          <i class="fas fa-file-import mr-1"></i>Load
        </button>
      </div>
    `).join('');
  };

  window.importPendingTourCosting = function () {
    try {
      const raw = localStorage.getItem('SLW_PENDING_COSTING_DATA');
      if (!raw) {
        showToast('No active Tour Costing data found in this browser', 'warn');
        return;
      }
      const costing = JSON.parse(raw);
      const fakeDoc = {
        inq: localStorage.getItem('SLW_ACTIVE_INQ') || 'SLW',
        clientName: localStorage.getItem('SLW_ACTIVE_INQ_CLIENT') || '',
        costing: costing
      };
      applyCostingDocToVoucher(fakeDoc, fakeDoc.inq, 0);
    } catch (e) {
      showToast('Could not read active Tour Costing data', 'error');
    }
  };

  window.importFromInqKey = async function (inqKey) {
    let fullDoc = null;
    try {
      const localRaw = localStorage.getItem(INQ_DOC_PREFIX + inqKey);
      if (localRaw) fullDoc = JSON.parse(localRaw);
    } catch (e) {}

    if (!fullDoc && window.db) {
      try {
        const snap = await window.db.collection('slw_quotations').doc(inqKey).get();
        if (snap.exists) fullDoc = snap.data();
      } catch (e) {}
    }

    if (!fullDoc) {
      showToast('Could not load details for ' + inqKey, 'error');
      return;
    }

    let pkgIndex = 0;
    if (Array.isArray(fullDoc.packages) && fullDoc.packages.length > 1) {
      const opts = fullDoc.packages.map((p, idx) => `${idx + 1}. ${p.packageName || p.title || ('Option ' + (idx + 1))}`).join('\n');
      const choice = prompt(`This INQ (${inqKey}) has ${fullDoc.packages.length} options.\nEnter option number to import:\n\n${opts}`, '1');
      if (choice === null) return;
      const parsedIdx = Math.max(0, Math.min(fullDoc.packages.length - 1, (parseInt(choice, 10) || 1) - 1));
      pkgIndex = parsedIdx;
    }

    applyCostingDocToVoucher(fullDoc, inqKey, pkgIndex);
  };

  function applyCostingDocToVoucher(fullDoc, inqKey, pkgIndex) {
    pushUndoSnapshot('import_inq');
    const pkg = (Array.isArray(fullDoc.packages) && fullDoc.packages.length > 0)
      ? (fullDoc.packages[pkgIndex] || fullDoc.packages[0])
      : fullDoc;
    const costing = pkg.costing || fullDoc.costing || {};
    const startIso = document.getElementById('inq-start-date')?.value || todayIso();

    const paxNum = Number(pkg.pax || costing.pax || String(fullDoc.paxText || '').replace(/\D/g, '')) || 2;
    const roomPlan = pkg.isTplActive || costing.isTplActive ? 'TPL' : (paxNum === 1 ? 'SGL' : 'DBL');

    // Map cities -> hotels
    const selectedCities = (costing.availableCities || []).filter(c => c.selected !== false);
    let cursorDate = startIso;
    const mappedHotels = selectedCities.map(c => {
      const nights = Math.max(1, Number(c.numberOfNights || c.nights) || 2);
      const ci = cursorDate;
      const co = addDaysIso(ci, nights);
      cursorDate = co;
      let hotelTitle = c.selectedHotelName || c.hotelName || c.hotel3Name || c.hotel4Name || '';
      if (hotelTitle.includes(',')) hotelTitle = hotelTitle.split(',')[0].replace(/\bor\s+similar.*$/i, '').trim();
      return {
        id: uid('h'),
        city: (c.name || c.city || 'Bangkok').trim(),
        hotelName: hotelTitle.replace(/\s+\d\*\s*$/g, '').trim(),
        rooms: [{
          id: uid('r'),
          ciDate: ci,
          coDate: co,
          roomCategory: 'Superior',
          roomPlan: roomPlan,
          adult: String(paxNum),
          child: '0',
          status: 'Confirmed',
          confirmationNo: '',
          customRemarks: ''
        }]
      };
    });

    // Map transfers & tours
    const mappedExps = [];
    const selTransfers = (costing.availableTransfers || []).filter(t => t.selected);
    const selTours = (costing.availableTours || []).filter(t => t.selected);

    selTransfers.forEach((tr, idx) => {
      const d = idx === 0 ? startIso : (idx === selTransfers.length - 1 ? cursorDate : addDaysIso(startIso, Math.min(idx, Math.max(1, diffNights(startIso, cursorDate)))));
      mappedExps.push({
        id: uid('e'),
        date: d,
        particular: (tr.name || '').replace(/\s+/g, ' ').trim(),
        type: 'Pvt',
        time: '-',
        remarks: idx === 0 || idx === selTransfers.length - 1 ? '' : 'Operation team will inform the pick-up time'
      });
    });

    const totalNights = Math.max(1, diffNights(startIso, cursorDate));
    selTours.forEach((t, idx) => {
      const dayOffset = Math.min(totalNights - 1, idx + 1);
      const cleanName = (t.name || '').replace(/\s*\((Join Tour|Private.*|Ticket Only|Join)\)\s*$/i, '').trim();
      const isPvt = /private|pvt/i.test(t.selectedType || t.type || t.name || '');
      mappedExps.push({
        id: uid('e'),
        date: addDaysIso(startIso, dayOffset),
        particular: cleanName,
        type: isPvt ? 'Pvt' : 'Join',
        time: '-',
        remarks: 'Operation team will inform the pick-up time'
      });
    });

    if (fullDoc.clientName && fullDoc.clientName.trim() && fullDoc.clientName.trim() !== '.') {
      voucherState.customerNames = [fullDoc.clientName.trim().toUpperCase()];
    }
    voucherState.fileNumber = inqKey;
    voucherState.issuedDate = todayIso();
    voucherState.noOfPerson = String(paxNum);
    voucherState.manualSummary = false;
    if (mappedHotels.length > 0) voucherState.hotels = mappedHotels;
    if (mappedExps.length > 0) voucherState.experiences = mappedExps;

    sortExperiencesByDate();
    recalcSummaryFromHotels(true);
    syncFormInputsFromState();
    renderVoucher();
    closeModal('modal-inq');
    showToast(`Imported ${inqKey} (${mappedHotels.length} hotels, ${mappedExps.length} items)!`);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 1-CLICK PACKAGE PRESETS ENGINE
  // ═══════════════════════════════════════════════════════════════════════════
  window.openPresetModal = function () {
    const sd = document.getElementById('preset-start-date');
    if (sd && !sd.value) sd.value = voucherState.hotels[0]?.rooms[0]?.ciDate || addDaysIso(todayIso(), 14);
    const ad = document.getElementById('preset-adults');
    if (ad) ad.value = Number(voucherState.noOfPerson) || 2;
    renderPresetsGrid();
    openModal('modal-presets');
  };

  function renderPresetsGrid() {
    const box = document.getElementById('presets-grid');
    if (!box) return;
    box.innerHTML = PACKAGE_PRESETS.map(p => `
      <div class="p-3 rounded-xl border border-slate-200 hover:border-teal-500 hover:shadow-md transition bg-white flex flex-col justify-between gap-2">
        <div>
          <div class="flex items-center justify-between gap-2">
            <h3 class="font-extrabold text-xs text-slate-900">${escHtml(p.title)}</h3>
            <span class="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-[10px] font-bold">${escHtml(p.badge)}</span>
          </div>
          <p class="text-[11px] text-slate-500 mt-1 leading-relaxed">${escHtml(p.summary)}</p>
        </div>
        <button onclick="applyPackagePreset('${p.id}')" class="w-full py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition">
          <i class="fas fa-bolt mr-1"></i>Apply Package
        </button>
      </div>
    `).join('');
  }

  window.applyPackagePreset = function (presetId) {
    const preset = PACKAGE_PRESETS.find(p => p.id === presetId);
    if (!preset) return;
    pushUndoSnapshot('apply_preset');
    const startIso = document.getElementById('preset-start-date')?.value || todayIso();
    const adults = String(Math.max(1, parseInt(document.getElementById('preset-adults')?.value, 10) || 2));
    const roomPlan = document.getElementById('preset-room-type')?.value || 'DBL';

    let cursor = startIso;
    voucherState.hotels = preset.cities.map(c => {
      const ci = cursor;
      const co = addDaysIso(ci, c.nights);
      cursor = co;
      return {
        id: uid('h'),
        city: c.name,
        hotelName: c.defaultHotel || '',
        rooms: [{
          id: uid('r'),
          ciDate: ci,
          coDate: co,
          roomCategory: 'Superior',
          roomPlan: roomPlan,
          adult: adults,
          child: '0',
          status: 'Confirmed',
          confirmationNo: '',
          customRemarks: ''
        }]
      };
    });

    voucherState.experiences = preset.experiences.map(e => ({
      id: uid('e'),
      date: addDaysIso(startIso, e.day),
      particular: e.particular,
      type: e.type,
      time: e.time,
      remarks: e.remarks
    }));

    voucherState.noOfPerson = adults;
    voucherState.manualSummary = false;
    recalcSummaryFromHotels(false);
    syncNightsToInclusions(false);
    syncFormInputsFromState();
    renderVoucher();
    closeModal('modal-presets');
    showToast(`Applied ${preset.title} preset!`);
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // BULK PASSENGER NAME & PASSPORT SCANNER IMPORTER
  // ═══════════════════════════════════════════════════════════════════════════
  window.openBulkNamesModal = function () {
    const ta = document.getElementById('bulk-names-textarea');
    if (ta) ta.value = '';
    openModal('modal-bulk-names');
    setTimeout(() => ta && ta.focus(), 80);
  };

  window.applyBulkNames = function () {
    const raw = (document.getElementById('bulk-names-textarea')?.value || '').trim();
    if (!raw) {
      showToast('Paste at least one guest name first', 'warn');
      return;
    }

    const parsed = [];
    // Detect Passport Scanner V2 "Copy All" format (blocks separated by --- Passport N ---)
    if (/---\s*Passport\s*\d+/i.test(raw) || /(Given Name|Surname|Full Name)\s*:/i.test(raw)) {
      const blocks = raw.split(/---\s*Passport\s*\d+\s*---/i).filter(b => b.trim());
      blocks.forEach(block => {
        const getField = (re) => {
          const m = block.match(re);
          return m ? m[1].trim() : '';
        };
        const full = getField(/Full\s*Name\s*:\s*(.+)/i);
        const given = getField(/Given\s*Names?\s*:\s*(.+)/i);
        const sur = getField(/Sur\s*name\s*:\s*(.+)/i);
        const sex = getField(/(?:Sex|Gender)\s*:\s*(.+)/i);
        let name = full || [given, sur].filter(Boolean).join(' ').trim();
        if (!name) return;
        name = name.toUpperCase();
        if (!/^(MR|MS|MRS|MISS|MSTR|DR)\./i.test(name)) {
          const prefix = /^F/i.test(sex) ? 'Ms.' : /^M/i.test(sex) ? 'Mr. ' : '';
          name = prefix + name;
        }
        parsed.push(name);
      });
    } else {
      // Standard line-by-line names
      raw.split(/\r?\n/).forEach(line => {
        let clean = line.replace(/^\s*\d+[\.\)\-]\s*/, '').replace(/\s+/g, ' ').trim();
        if (clean) parsed.push(clean);
      });
    }

    if (parsed.length === 0) {
      showToast('No guest names could be parsed', 'warn');
      return;
    }

    pushUndoSnapshot('bulk_names');

    const replace = document.getElementById('bulk-names-replace')?.checked;
    if (replace) {
      voucherState.customerNames = parsed;
    } else {
      const existing = voucherState.customerNames.filter(n => n && n.trim());
      voucherState.customerNames = existing.concat(parsed);
    }

    voucherState.noOfPerson = String(voucherState.customerNames.length);
    const pEl = document.getElementById('inp-noOfPerson');
    if (pEl) pEl.value = voucherState.noOfPerson;

    renderCustomerNamesEditor();
    renderVoucher();
    closeModal('modal-bulk-names');
    showToast(`Imported ${parsed.length} guest name${parsed.length === 1 ? '' : 's'}!`);
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // SHIFT ALL DATES (RESCHEDULE ENTIRE BOOKING IN 1 CLICK)
  // ═══════════════════════════════════════════════════════════════════════════
  window.openShiftDatesModal = function () {
    const firstDate = voucherState.hotels[0]?.rooms[0]?.ciDate || voucherState.experiences[0]?.date || todayIso();
    const el = document.getElementById('shift-new-start');
    if (el) el.value = displayToIsoDate(firstDate);
    openModal('modal-shift-dates');
  };

  window.shiftToNewStartDate = function () {
    const newStart = document.getElementById('shift-new-start')?.value;
    const oldStart = displayToIsoDate(voucherState.hotels[0]?.rooms[0]?.ciDate || voucherState.experiences[0]?.date);
    if (!newStart || !oldStart) {
      showToast('Pick a valid start date first', 'warn');
      return;
    }
    const pa = oldStart.split('-').map(Number);
    const pb = newStart.split('-').map(Number);
    const delta = Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
    shiftAllDatesByDays(delta);
  };

  window.shiftAllDatesByDays = function (delta) {
    if (!delta) {
      closeModal('modal-shift-dates');
      return;
    }
    pushUndoSnapshot('shift_dates');
    voucherState.hotels.forEach(h => {
      h.rooms.forEach(r => {
        if (r.ciDate) r.ciDate = addDaysIso(r.ciDate, delta);
        if (r.coDate) r.coDate = addDaysIso(r.coDate, delta);
      });
    });
    voucherState.experiences.forEach(e => {
      if (e.date) e.date = addDaysIso(e.date, delta);
    });
    renderHotelsEditor();
    renderExperiencesEditor();
    renderVoucher();
    closeModal('modal-shift-dates');
    showToast(`Shifted all dates by ${delta > 0 ? '+' : ''}${delta} day${Math.abs(delta) === 1 ? '' : 's'}!`);
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // SAVED CONFIRMATIONS HISTORY (CLOUD FIRESTORE + LOCAL STORAGE)
  // ═══════════════════════════════════════════════════════════════════════════
  window.saveVoucherToHistory = async function () {
    const lead = (voucherState.customerNames.find(n => n && n.trim()) || 'Guest').trim();
    const recordId = voucherState.id || ('conf_' + (voucherState.invoiceNumber || Date.now()).replace(/[^A-Za-z0-9_-]/g, '') + '_' + Date.now().toString(36).slice(-4));
    voucherState.id = recordId;

    const entry = {
      id: recordId,
      invoiceNumber: voucherState.invoiceNumber || 'SLW',
      fileNumber: voucherState.fileNumber || '',
      leadGuest: lead,
      destinations: voucherState.destinations || '',
      duration: voucherState.duration || '',
      issuedDate: isoToDisplayDate(voucherState.issuedDate),
      updatedAt: new Date().toISOString(),
      data: JSON.parse(JSON.stringify(voucherState))
    };

    // Update local list
    const idx = savedHistoryList.findIndex(x => x.id === recordId);
    if (idx >= 0) savedHistoryList[idx] = entry;
    else savedHistoryList.unshift(entry);
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(savedHistoryList.slice(0, 80)));
    } catch (e) {}
    updateSavedCountBadge();

    // Save to Firestore
    let cloudSaved = false;
    try {
      if (window.db && (!window.auth || window.auth.currentUser)) {
        await window.db.collection('slw_confirmations').doc(recordId).set(entry);
        cloudSaved = true;
      }
      if (window.slwLogActivity) {
        window.slwLogActivity(`Saved Booking Confirmation ${entry.invoiceNumber} (${lead})`);
      }
    } catch (e) {
      console.warn('Firestore save confirmation warning:', e);
    }

    showToast(cloudSaved ? `Saved ${entry.invoiceNumber} to Cloud & Local!` : `Saved ${entry.invoiceNumber} locally!`);
  };

  function updateSavedCountBadge() {
    const b = document.getElementById('saved-count-badge');
    if (b) b.textContent = String(savedHistoryList.length);
  }

  window.loadSavedHistory = async function (notify) {
    const byId = new Map();
    try {
      const localRaw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (localRaw) {
        JSON.parse(localRaw).forEach(x => { if (x && x.id) byId.set(x.id, x); });
      }
    } catch (e) {}

    try {
      if (window.bpAuthReady) await window.bpAuthReady;
      if (window.db && (!window.auth || window.auth.currentUser)) {
        const snap = await window.db.collection('slw_confirmations').orderBy('updatedAt', 'desc').limit(60).get();
        snap.forEach(d => {
          const item = d.data();
          if (item && item.id) byId.set(item.id, item);
        });
      }
    } catch (e) {
      console.warn('Cloud history load:', e);
    }

    savedHistoryList = Array.from(byId.values()).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    updateSavedCountBadge();
    renderHistoryList();
    if (notify) showToast(`Synced ${savedHistoryList.length} saved vouchers`);
  };

  window.openHistoryModal = function () {
    openModal('modal-history');
    loadSavedHistory(false);
  };

  window.renderHistoryList = function () {
    const box = document.getElementById('history-list');
    if (!box) return;
    const q = (document.getElementById('history-search')?.value || '').trim().toLowerCase();
    const list = savedHistoryList.filter(item => {
      if (!q) return true;
      return String(item.invoiceNumber || '').toLowerCase().includes(q)
        || String(item.leadGuest || '').toLowerCase().includes(q)
        || String(item.destinations || '').toLowerCase().includes(q)
        || String(item.fileNumber || '').toLowerCase().includes(q);
    });

    if (list.length === 0) {
      box.innerHTML = `<div class="text-center py-10 text-xs text-slate-400">No saved confirmations yet. Click <strong>Save</strong> in the top bar after creating a voucher!</div>`;
      return;
    }

    box.innerHTML = list.map(item => `
      <div class="p-3 rounded-xl border border-slate-200 hover:border-emerald-400 bg-white flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">${escHtml(item.invoiceNumber)}</span>
            <span class="text-xs font-bold text-slate-800 truncate">${escHtml(item.leadGuest)}</span>
            ${item.data && item.data.googleSheetUrl ? `<a href="${escHtml(item.data.googleSheetUrl)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" class="px-1.5 py-0.5 rounded bg-green-100 text-green-800 text-[10px] font-bold hover:bg-green-200"><i class="fas fa-table mr-0.5"></i>Sheet</a>` : ''}
          </div>
          <div class="text-[11px] text-slate-500 mt-0.5">
            ${escHtml(item.destinations || '')} ${item.duration ? '• ' + escHtml(item.duration) : ''} • Issued ${escHtml(item.issuedDate || '')}
          </div>
        </div>
        <div class="flex items-center gap-1.5 flex-shrink-0">
          <button onclick="loadHistoryEntry('${escHtml(item.id)}', false)" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold">Open</button>
          <button onclick="loadHistoryEntry('${escHtml(item.id)}', true)" class="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold" title="Duplicate as a new voucher">Clone</button>
          <button onclick="deleteHistoryEntry('${escHtml(item.id)}')" class="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px]" title="Delete"><i class="fas fa-trash"></i></button>
        </div>
      </div>
    `).join('');
  };

  window.loadHistoryEntry = function (id, asClone) {
    const found = savedHistoryList.find(x => x.id === id);
    if (!found || !found.data) return;
    voucherState = normalizeVoucherState(JSON.parse(JSON.stringify(found.data)));
    if (asClone) {
      voucherState.id = '';
      voucherState.googleSheetId = '';
      voucherState.googleSheetUrl = '';
      voucherState.googleSheetFileName = '';
      voucherState.lastSheetSyncAt = '';
      voucherState.issuedDate = todayIso();
      generateInvoiceNumber();
    }
    syncFormInputsFromState();
    pushUndoSnapshot('load_history');
    renderVoucher();
    if (voucherState.googleSheetId || voucherState.googleSheetUrl) startSheetAutoSyncLoop();
    else stopSheetAutoSyncLoop();
    closeModal('modal-history');
    showToast(asClone ? 'Cloned voucher as a new booking!' : `Loaded ${found.invoiceNumber}`);
  };

  window.deleteHistoryEntry = function (id) {
    openDeleteEverywhereModal(id);
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // DELETE VOUCHER EVERYWHERE (DRAFT + LOCAL + FIREBASE CLOUD + GOOGLE DRIVE)
  // ═══════════════════════════════════════════════════════════════════════════
  let pendingDeleteTarget = null;

  window.openDeleteEverywhereModal = function (historyId) {
    let targetEntry = null;
    let isCurrentActive = false;

    if (historyId) {
      targetEntry = savedHistoryList.find(x => x.id === historyId) || null;
      if (!targetEntry) return;
      isCurrentActive = Boolean(
        (voucherState.id && voucherState.id === targetEntry.id) ||
        (targetEntry.data && targetEntry.data.googleSheetId && voucherState.googleSheetId && targetEntry.data.googleSheetId === voucherState.googleSheetId)
      );
    } else {
      isCurrentActive = true;
      // Match existing saved history record if currently open voucher was saved
      targetEntry = savedHistoryList.find(x =>
        (voucherState.id && x.id === voucherState.id) ||
        (voucherState.googleSheetId && x.data && x.data.googleSheetId === voucherState.googleSheetId)
      ) || null;
    }

    const dataObj = (targetEntry && targetEntry.data) || voucherState;
    const inv = (targetEntry && targetEntry.invoiceNumber) || dataObj.invoiceNumber || 'Unsaved Voucher';
    const lead = (targetEntry && targetEntry.leadGuest) || (dataObj.customerNames?.find(n => n && n.trim()) || 'No Guest Name');
    const dest = (targetEntry && targetEntry.destinations) || dataObj.destinations || '';
    const sheetId = dataObj.googleSheetId || '';
    const sheetUrl = dataObj.googleSheetUrl || (sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit` : '');
    const sheetFileName = dataObj.googleSheetFileName || '';
    const sheetFolder = dataObj.googleSheetFolder || '';
    const hasSheet = Boolean(sheetId || sheetUrl);
    const hasSavedRecord = Boolean(targetEntry || voucherState.id);

    pendingDeleteTarget = {
      historyId: targetEntry ? targetEntry.id : (voucherState.id || ''),
      invoiceNumber: inv,
      leadGuest: lead,
      isCurrentActive,
      hasSavedRecord,
      hasSheet,
      googleSheetId: sheetId,
      googleSheetUrl: sheetUrl,
      googleSheetFileName: sheetFileName,
      googleSheetFolder: sheetFolder
    };

    const titleEl = document.getElementById('del-target-title');
    const subEl = document.getElementById('del-target-sub');
    if (titleEl) titleEl.textContent = `${inv} — ${lead}`;
    if (subEl) subEl.textContent = [dest, hasSheet ? 'Google Sheet Linked' : 'No Google Sheet linked'].filter(Boolean).join(' • ');

    const draftWrap = document.getElementById('del-opt-draft-wrap');
    const localWrap = document.getElementById('del-opt-local-wrap');
    const cloudWrap = document.getElementById('del-opt-cloud-wrap');
    const sheetWrap = document.getElementById('del-opt-sheet-wrap');
    const sheetNameTxt = document.getElementById('del-sheet-name-txt');

    if (draftWrap) draftWrap.classList.toggle('hidden', !isCurrentActive);
    if (localWrap) localWrap.classList.toggle('hidden', !hasSavedRecord);
    if (cloudWrap) cloudWrap.classList.toggle('hidden', !hasSavedRecord);
    if (sheetWrap) sheetWrap.classList.toggle('hidden', !hasSheet);
    if (sheetNameTxt) sheetNameTxt.textContent = sheetFileName || sheetUrl || 'Linked Google Sheet will be moved to Drive Trash';

    const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = v; };
    setChk('del-chk-draft', isCurrentActive);
    setChk('del-chk-local', hasSavedRecord);
    setChk('del-chk-cloud', hasSavedRecord);
    setChk('del-chk-sheet', hasSheet);

    document.getElementById('del-options-box')?.classList.remove('hidden');
    document.getElementById('del-result-box')?.classList.add('hidden');
    document.getElementById('del-actions-confirm')?.classList.remove('hidden');
    document.getElementById('del-actions-done')?.classList.add('hidden');

    openModal('modal-delete-everywhere');
  };

  window.executeDeleteEverywhere = async function () {
    const tgt = pendingDeleteTarget;
    if (!tgt) return;

    const doDraft = tgt.isCurrentActive && Boolean(document.getElementById('del-chk-draft')?.checked);
    const doLocal = tgt.hasSavedRecord && Boolean(document.getElementById('del-chk-local')?.checked);
    const doCloud = tgt.hasSavedRecord && Boolean(document.getElementById('del-chk-cloud')?.checked);
    const doSheet = tgt.hasSheet && Boolean(document.getElementById('del-chk-sheet')?.checked);

    if (!doDraft && !doLocal && !doCloud && !doSheet) {
      showToast('Select at least one item to delete', 'warn');
      return;
    }

    const btn = document.getElementById('btn-confirm-del-everywhere');
    const oldHtml = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Deleting...';
    }

    const reportLines = [];
    let needsScriptWarning = false;

    try {
      // 1. Move Linked Google Sheet to Google Drive Trash
      if (doSheet) {
        if (window.SLW_VOUCHER_SHEETS && typeof window.SLW_VOUCHER_SHEETS.trashVoucherGoogleSheet === 'function') {
          try {
            const gsRes = await window.SLW_VOUCHER_SHEETS.trashVoucherGoogleSheet({
              googleSheetId: tgt.googleSheetId,
              googleSheetUrl: tgt.googleSheetUrl,
              googleSheetFileName: tgt.googleSheetFileName,
              googleSheetFolder: tgt.googleSheetFolder
            });
            if (gsRes.trashed) {
              reportLines.push(`<div class="text-emerald-700 font-bold"><i class="fas fa-check-circle mr-1.5"></i>Google Sheet moved to Google Drive Trash</div>`);
            } else if (gsRes.alreadyGone) {
              reportLines.push(`<div class="text-slate-600 font-semibold"><i class="fas fa-info-circle mr-1.5"></i>Google Sheet was already deleted in Drive</div>`);
            } else if (gsRes.needsScriptRedeploy) {
              needsScriptWarning = true;
              reportLines.push(`
                <div class="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2 space-y-1.5">
                  <div class="font-bold"><i class="fas fa-triangle-exclamation mr-1"></i>Google Drive auto-trash needs Apps Script v5.1 deploy</div>
                  <div class="text-[10.5px] text-amber-900">Your Draft, Local &amp; Cloud records were deleted! To trash this Sheet right now, open it and click <strong>File → Move to trash</strong> (or paste updated <code>google_apps_script_engine.js</code> in script.google.com once for automatic trash).</div>
                  ${gsRes.sheetUrl ? `<a href="${escHtml(gsRes.sheetUrl)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"><i class="fas fa-external-link-alt"></i> Open Sheet to Trash</a>` : ''}
                </div>
              `);
            }
          } catch (errGs) {
            reportLines.push(`<div class="text-amber-700 font-semibold"><i class="fas fa-triangle-exclamation mr-1.5"></i>Google Sheet trash skipped: ${escHtml(errGs.message || errGs)}</div>`);
          }
        }
      }

      // 2. Delete from Local Saved History
      if (doLocal && tgt.historyId) {
        savedHistoryList = savedHistoryList.filter(x => x.id !== tgt.historyId);
        try { localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(savedHistoryList)); } catch (e) {}
        updateSavedCountBadge();
        renderHistoryList();
        reportLines.push(`<div class="text-emerald-700 font-bold"><i class="fas fa-check-circle mr-1.5"></i>Deleted from Local Saved History</div>`);
      }

      // 3. Delete from Firebase Cloud Firestore
      if (doCloud && tgt.historyId) {
        let cloudOk = false;
        try {
          if (window.db && (!window.auth || window.auth.currentUser)) {
            await window.db.collection('slw_confirmations').doc(tgt.historyId).delete();
            cloudOk = true;
          }
        } catch (errFb) {
          console.warn('Firestore delete confirmation error:', errFb);
        }
        reportLines.push(cloudOk
          ? `<div class="text-emerald-700 font-bold"><i class="fas fa-check-circle mr-1.5"></i>Deleted from Firebase Cloud (slw_confirmations)</div>`
          : `<div class="text-slate-500 font-semibold"><i class="fas fa-info-circle mr-1.5"></i>Firebase Cloud not connected (local removed)</div>`
        );
      }

      // 4. Clear Current Active Screen & Working Draft
      if (doDraft) {
        stopSheetAutoSyncLoop();
        try { localStorage.removeItem(DRAFT_STORAGE_KEY); } catch (e) {}
        clearVoucherAction('all');
        // clearVoucherAction closes modal-clear-voucher; keep modal-delete-everywhere open for summary!
        reportLines.push(`<div class="text-emerald-700 font-bold"><i class="fas fa-check-circle mr-1.5"></i>Cleared Current Screen &amp; Working Draft</div>`);
      } else if (tgt.isCurrentActive && doSheet) {
        // Even if draft wasn't wiped, unlink the trashed Google Sheet
        voucherState.googleSheetId = '';
        voucherState.googleSheetUrl = '';
        voucherState.googleSheetFileName = '';
        voucherState.googleSheetFolder = '';
        voucherState.lastSheetSyncAt = '';
        stopSheetAutoSyncLoop();
        updateGoogleSheetBar();
        scheduleDraftSave();
      }

      if (window.slwLogActivity) {
        window.slwLogActivity(`Deleted Booking Confirmation Everywhere (${tgt.invoiceNumber} - ${tgt.leadGuest})`);
      }

      const resBox = document.getElementById('del-result-box');
      if (resBox) {
        resBox.innerHTML = reportLines.join('');
        resBox.classList.remove('hidden');
      }
      document.getElementById('del-options-box')?.classList.add('hidden');
      document.getElementById('del-actions-confirm')?.classList.add('hidden');
      document.getElementById('del-actions-done')?.classList.remove('hidden');

      showToast(needsScriptWarning ? 'Deleted from Studio & Cloud! (See Drive note)' : `Deleted ${tgt.invoiceNumber} everywhere!`);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = oldHtml;
      }
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // EXPORT ENGINE: VECTOR PRINT PDF, DIRECT 300-DPI PDF, PNG, WHATSAPP, JSON
  // ═══════════════════════════════════════════════════════════════════════════
  function buildExportFilename(ext) {
    const inv = (voucherState.invoiceNumber || 'SLW').replace(/[\\/:*?"<>|]/g, '').trim();
    const lead = (voucherState.customerNames.find(n => n && n.trim()) || 'Booking')
      .replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 32);
    return `Booking Confirmation - ${inv} - ${lead}.${ext}`;
  }
  window.slwGetDefaultPdfFilename = () => buildExportFilename('pdf');
  window.slwGetCurrentVoucherState = () => JSON.parse(JSON.stringify(voucherState));

  window.slwApplyImportedVoucherData = function (imported, sourceLabel) {
    if (!imported) return;
    pushUndoSnapshot('import_pdf_or_sheet');
    const mergedTemplate = Object.assign({}, DEFAULT_TEMPLATE, voucherState.template || {}, imported.template || imported.templatePatch || {});
    voucherState = normalizeVoucherState(Object.assign({}, getBlankVoucherData(), imported, {
      id: '',
      googleSheetId: '',
      googleSheetUrl: '',
      googleSheetFileName: '',
      googleSheetFolder: '',
      lastSheetSyncAt: '',
      manualSummary: Boolean(imported.destinations || imported.duration || imported.noOfPerson),
      template: mergedTemplate
    }));
    stopSheetAutoSyncLoop();
    lastCommittedSnap = JSON.stringify(voucherState);
    syncFormInputsFromState();
    renderVoucher();
    if (window.slwLogActivity) {
      window.slwLogActivity(`Imported Booking Confirmation from ${sourceLabel || 'PDF'} (${voucherState.invoiceNumber || 'Voucher'})`);
    }
    showToast(`Imported ${voucherState.hotels.length} hotel(s) & ${voucherState.experiences.length} experience(s) from ${sourceLabel || 'PDF'}!`);
  };

  window.slwPullVoucherFromExplicitSheet = async function (cleanUrl, sheetId, keepLinked) {
    if (!window.SLW_VOUCHER_SHEETS) throw new Error('Google Sheets module not loaded');
    // Use clean blank defaults so unselected fields don't leak from old open voucher!
    const cleanBase = getBlankVoucherData();
    cleanBase.customerNames = [];
    cleanBase.hotels = [];
    cleanBase.experiences = [];
    cleanBase.inclusions = [];
    cleanBase.exclusions = [];

    const res = await window.SLW_VOUCHER_SHEETS.pullVoucherFromGoogleSheet(cleanBase, cleanUrl);
    pushUndoSnapshot('import_sheet_link');

    voucherState = normalizeVoucherState(Object.assign({}, cleanBase, res.patch, {
      id: '',
      manualSummary: true,
      googleSheetId: keepLinked ? (res.fileId || sheetId) : '',
      googleSheetUrl: keepLinked ? (res.sheetUrl || cleanUrl) : '',
      googleSheetFileName: keepLinked ? (res.fileName || '') : '',
      googleSheetFolder: keepLinked ? 'BP Travel Costings' : '',
      lastSheetSyncAt: keepLinked ? currentClockLabel() : ''
    }));
    lastCommittedSnap = JSON.stringify(voucherState);
    syncFormInputsFromState();
    renderVoucher();
    if (keepLinked) startSheetAutoSyncLoop();
    else stopSheetAutoSyncLoop();

    if (window.slwLogActivity) {
      window.slwLogActivity(`Pulled Booking Confirmation from Google Sheet link (${voucherState.invoiceNumber || res.fileName})`);
    }
    showToast(keepLinked
      ? `Pulled voucher from Google Sheet & linked 2-way sync!`
      : `Imported voucher details from Google Sheet (as standalone copy)!`
    );
  };

  async function renderVoucherToHighResCanvas(scaleFactor) {
    const srcSheet = document.getElementById('voucher-sheet');
    if (!srcSheet) throw new Error('Voucher element missing');
    if (typeof html2canvas !== 'function') throw new Error('html2canvas library not loaded');

    // Create an unscaled offscreen clone at exact 210mm width so zoom transform never affects sharpness
    const stage = document.createElement('div');
    stage.style.position = 'fixed';
    stage.style.left = '-10000px';
    stage.style.top = '0';
    stage.style.zIndex = '-1';
    stage.style.background = '#FFFFFF';
    stage.className = 'exporting-pdf';

    const clone = srcSheet.cloneNode(true);
    clone.style.boxShadow = 'none';
    clone.style.margin = '0';
    clone.style.width = '210mm';
    clone.style.minHeight = '297mm';
    stage.appendChild(clone);
    document.body.appendChild(stage);

    try {
      // Wait for fonts & images to settle
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const canvas = await html2canvas(clone, {
        scale: scaleFactor || 3,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#FFFFFF',
        logging: false,
        windowWidth: clone.scrollWidth,
        windowHeight: clone.scrollHeight
      });
      return canvas;
    } finally {
      stage.remove();
    }
  }
  window.slwRenderVoucherCanvas = renderVoucherToHighResCanvas;

  window.printVectorPDF = function () {
    renderVoucher();
    if (window.slwLogActivity) {
      window.slwLogActivity(`Printed Booking Confirmation ${voucherState.invoiceNumber}`);
    }
    window.print();
  };

  window.downloadVoucherPDF = function () {
    if (typeof window.openPdfExportStudio === 'function') {
      window.openPdfExportStudio();
      return;
    }
    window.printVectorPDF();
  };

  window.downloadVoucherPNG = async function () {
    const btn = document.getElementById('btn-export-png');
    const oldHtml = btn ? btn.innerHTML : '';
    try {
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
      }
      const canvas = await renderVoucherToHighResCanvas(2.5);
      const link = document.createElement('a');
      link.download = buildExportFilename('png');
      link.href = canvas.toDataURL('image/png');
      link.click();
      showToast('Saved Voucher PNG for WhatsApp!');
    } catch (err) {
      console.error('PNG export error:', err);
      showToast('PNG export failed: ' + err.message, 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = oldHtml;
      }
    }
  };

  window.copyWhatsAppSummary = function () {
    const s = voucherState;
    const lines = [
      `*BOOKING CONFIRMATION — SUN LEISURE WORLD*`,
      `Invoice: *${s.invoiceNumber || '-'}* | File: ${s.fileNumber || '-'}`,
      `Guests (${s.noOfPerson || s.customerNames.length} Pax):`,
      ...s.customerNames.filter(Boolean).map(n => `• ${n}`),
      ``,
      `*Destinations:* ${s.destinations} (${s.duration})`,
      ``,
      `*CONFIRMED HOTELS:*`
    ];
    s.hotels.forEach(h => {
      h.rooms.forEach(r => {
        lines.push(`🏨 *${h.hotelName}* (${h.city})`);
        lines.push(`   ${isoToDisplayDate(r.ciDate)} → ${isoToDisplayDate(r.coDate)} | ${r.roomCategory} (${r.roomPlan}) | ${r.status}${r.confirmationNo ? ' — Conf No: *' + r.confirmationNo + '*' : ''}`);
      });
    });
    lines.push('', '*DAY-WISE SCHEDULE:*');
    s.experiences.forEach(e => {
      lines.push(`📅 ${isoToDisplayDate(e.date)} | ${e.particular} [${e.type}${e.time && e.time !== '-' ? ' @ ' + e.time : ''}]${e.remarks ? ' — ' + e.remarks : ''}`);
    });
    lines.push('', `📞 Customer Service: ${s.template.customerService}`);

    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      showToast('Copied WhatsApp summary to clipboard!');
    }).catch(() => {
      showToast('Could not access clipboard', 'error');
    });
  };

  window.exportVoucherJSON = function () {
    const blob = new Blob([JSON.stringify(voucherState, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = buildExportFilename('json');
    a.click();
    showToast('Exported JSON backup');
  };

  window.importVoucherJSON = function (event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        voucherState = normalizeVoucherState(parsed);
        syncFormInputsFromState();
        renderVoucher();
        showToast('Imported voucher backup!');
      } catch (e) {
        showToast('Invalid JSON voucher file', 'error');
      }
      event.target.value = '';
    };
    reader.readAsText(file);
  };

  window.createNewBlankVoucher = function () {
    openClearModal();
  };

  window.openClearModal = function () {
    openModal('modal-clear-voucher');
  };

  window.clearVoucherAction = function (mode) {
    pushUndoSnapshot('clear_' + mode);
    if (mode === 'guest_only') {
      voucherState.id = '';
      voucherState.customerNames = [''];
      voucherState.address = '';
      voucherState.tel = '-';
      voucherState.email = '-';
      voucherState.issuedDate = todayIso();
      voucherState.issuedBy = getLoggedInStaffName();
      voucherState.paymentType = '-';
      voucherState.dueDate = '-';
      voucherState.invoiceNumber = '';
      voucherState.googleSheetId = '';
      voucherState.googleSheetUrl = '';
      voucherState.googleSheetFileName = '';
      voucherState.lastSheetSyncAt = '';
      voucherState.hotels.forEach(h => {
        h.rooms.forEach(r => { r.confirmationNo = ''; });
      });
      voucherState.experiences.forEach(e => {
        if (/^[A-Z0-9]{2}\s*\d+/i.test((e.remarks || '').trim())) e.remarks = '';
      });
      stopSheetAutoSyncLoop();
      showToast('Cleared Guest, Invoice, Confirmation Nos & Flight Nos! (Undo with Ctrl+Z)');
    } else if (mode === 'hotels_tours_only') {
      voucherState.hotels = [];
      voucherState.experiences = [];
      voucherState.destinations = '';
      voucherState.duration = '';
      voucherState.manualSummary = false;
      showToast('Cleared all Hotels & Day-wise Tours! (Undo with Ctrl+Z)');
    } else {
      // Clear Everything -> completely clean blank voucher (no sample text)
      stopSheetAutoSyncLoop();
      voucherState = {
        id: '',
        customerNames: [''],
        address: '',
        source: 'Sun Leisure World Corporation',
        tel: '-',
        email: '-',
        issuedDate: todayIso(),
        issuedBy: getLoggedInStaffName(),
        fileNumber: 'SLW',
        paymentType: '-',
        dueDate: '-',
        invoiceNumber: '',
        noOfPerson: '',
        destinations: '',
        duration: '',
        manualSummary: false,
        hotels: [
          {
            id: uid('h'),
            city: '',
            hotelName: '',
            rooms: [{
              id: uid('r'),
              ciDate: '',
              coDate: '',
              roomCategory: 'Superior',
              roomPlan: 'DBL',
              adult: '2',
              child: '0',
              status: 'Confirmed',
              confirmationNo: '',
              customRemarks: ''
            }]
          }
        ],
        experiences: [],
        inclusions: [
          'Hotel Accommodation with **Breakfast***',
          'Airport - Hotel - Airport Private Transfer',
          'Admission fees & transfers per above mentioned program'
        ],
        exclusions: DEFAULT_EXCLUSIONS.slice(),
        compactTop: false,
        autoFitOnePage: false,
        googleSheetId: '',
        googleSheetUrl: '',
        googleSheetFileName: '',
        lastSheetSyncAt: '',
        template: Object.assign({}, DEFAULT_TEMPLATE)
      };
      showToast('Cleared all filled details! (Click Undo anytime to restore)');
    }
    lastCommittedSnap = JSON.stringify(voucherState);
    syncFormInputsFromState();
    renderVoucher();
    closeModal('modal-clear-voucher');
  };

  window.loadSampleVoucher = function () {
    voucherState = getSampleVoucherData();
    syncFormInputsFromState();
    renderVoucher();
    showToast('Loaded exact official PDF sample voucher');
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // UI NAVIGATION, MODALS & MOBILE TABS
  // ═══════════════════════════════════════════════════════════════════════════
  window.toggleSection = function (id) {
    const card = document.getElementById(id);
    if (!card) return;
    card.classList.toggle('collapsed');
    const icon = card.querySelector('.section-chevron');
    if (icon) icon.style.transform = card.classList.contains('collapsed') ? 'rotate(-90deg)' : '';
  };

  window.jumpToEditor = function (targetId, expandIfCollapsed) {
    if (window.innerWidth <= 1024) setMobileView('editor');
    const el = document.getElementById(targetId);
    if (!el) return;
    if (expandIfCollapsed && el.classList.contains('collapsed')) {
      toggleSection(targetId);
    } else {
      const parentCard = el.closest('.section-card');
      if (parentCard && parentCard.classList.contains('collapsed')) {
        toggleSection(parentCard.id);
      }
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.style.transition = 'box-shadow 0.25s ease';
    el.style.boxShadow = '0 0 0 3px rgba(22, 163, 74, 0.45)';
    setTimeout(() => { el.style.boxShadow = ''; }, 900);
  };

  window.openModal = function (id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  };

  window.closeModal = function (id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  };

  window.toggleMoreMenu = function (force) {
    const m = document.getElementById('more-menu');
    if (!m) return;
    if (typeof force === 'boolean') m.classList.toggle('hidden', !force);
    else m.classList.toggle('hidden');
  };

  document.addEventListener('click', (e) => {
    const menu = document.getElementById('more-menu');
    if (menu && !menu.classList.contains('hidden') && !e.target.closest('#more-menu') && !e.target.closest('[onclick*="toggleMoreMenu"]')) {
      menu.classList.add('hidden');
    }
  });

  window.setMobileView = function (tab) {
    const ed = document.getElementById('editor-pane');
    const pv = document.getElementById('preview-pane');
    const bEd = document.getElementById('mob-tab-editor');
    const bPv = document.getElementById('mob-tab-preview');
    if (!ed || !pv) return;
    if (tab === 'preview') {
      ed.classList.add('mobile-hidden');
      pv.classList.remove('mobile-hidden');
      bPv.className = 'flex-1 py-2 rounded-lg text-xs font-bold bg-slate-900 text-white';
      bEd.className = 'flex-1 py-2 rounded-lg text-xs font-bold bg-slate-100 text-slate-700';
      setTimeout(updatePreviewScale, 50);
    } else {
      pv.classList.add('mobile-hidden');
      ed.classList.remove('mobile-hidden');
      bEd.className = 'flex-1 py-2 rounded-lg text-xs font-bold bg-slate-900 text-white';
      bPv.className = 'flex-1 py-2 rounded-lg text-xs font-bold bg-slate-100 text-slate-700';
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 2-WAY GOOGLE SHEETS LIVE SYNC CONTROLLER (CREATE / PUSH / PULL / AUTO-WATCH)
  // ═══════════════════════════════════════════════════════════════════════════
  function updateGoogleSheetBar() {
    const bar = document.getElementById('gsheet-sync-bar');
    const linkEl = document.getElementById('gsheet-open-link');
    const statusEl = document.getElementById('gsheet-sync-status');
    const chkAuto = document.getElementById('chk-gsheet-autosync');
    const topBtn = document.getElementById('btn-top-gsheet');
    if (!bar) return;

    const hasSheet = Boolean(voucherState && (voucherState.googleSheetUrl || voucherState.googleSheetId));
    bar.classList.toggle('hidden', !hasSheet);
    if (chkAuto) chkAuto.checked = Boolean(sheetAutoSyncEnabled);

    if (hasSheet) {
      const url = voucherState.googleSheetUrl || (`https://docs.google.com/spreadsheets/d/${voucherState.googleSheetId}/edit`);
      if (linkEl) {
        linkEl.href = url;
        linkEl.title = voucherState.googleSheetFileName || url;
      }
      if (statusEl) {
        statusEl.textContent = voucherState.lastSheetSyncAt
          ? `Last synced ${voucherState.lastSheetSyncAt}`
          : 'Linked to Google Sheet';
      }
      if (topBtn) {
        topBtn.innerHTML = '<i class="fas fa-table"></i><span class="hidden sm:inline">Sync Sheet</span>';
        topBtn.title = 'Push latest edits to linked Google Sheet & open it';
      }
    } else if (topBtn) {
      topBtn.innerHTML = '<i class="fas fa-table"></i><span class="hidden sm:inline">Google Sheet</span>';
      topBtn.title = 'Create a formatted Google Sheet in Drive with 2-way live sync';
    }
  }

  function currentClockLabel() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }

  window.createOrPushGoogleSheet = async function (forceNew) {
    if (!window.SLW_VOUCHER_SHEETS) {
      showToast('Google Sheets sync module not loaded', 'error');
      return;
    }
    if (isSheetSyncBusy) {
      showToast('Google Sheets sync already in progress...', 'warn');
      return;
    }
    const topBtn = document.getElementById('btn-top-gsheet');
    const pushBtn = document.getElementById('btn-gsheet-push');
    const oldTop = topBtn ? topBtn.innerHTML : '';
    const oldPush = pushBtn ? pushBtn.innerHTML : '';
    isSheetSyncBusy = true;

    // Pre-open window synchronously to avoid browser popup blocker
    let popupWin = null;
    try {
      popupWin = window.open('about:blank', '_blank');
      if (popupWin && popupWin.document) {
        popupWin.document.write('<html><body style="font-family:Inter,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;background:#f8fafc;color:#0f172a;"><div style="text-align:center;"><h2>Creating / Updating Sun Leisure World Google Sheet...</h2><p style="color:#475569;">Formatting logos, green headers &amp; 2-way sync metadata...</p></div></body></html>');
      }
    } catch (e) {}

    try {
      if (topBtn) { topBtn.disabled = true; topBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> <span>Syncing...</span>'; }
      if (pushBtn) { pushBtn.disabled = true; pushBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Pushing...'; }

      const res = await window.SLW_VOUCHER_SHEETS.pushVoucherToGoogleSheet(voucherState, { forceNew: Boolean(forceNew) });
      voucherState.googleSheetId = res.fileId || voucherState.googleSheetId;
      voucherState.googleSheetUrl = res.sheetUrl || voucherState.googleSheetUrl;
      voucherState.googleSheetFileName = res.fileName || voucherState.googleSheetFileName;
      voucherState.googleSheetFolder = res.folderName || 'BP Travel Costings';
      voucherState.lastSheetSyncAt = currentClockLabel();

      scheduleDraftSave();
      updateGoogleSheetBar();
      startSheetAutoSyncLoop();

      if (popupWin && !popupWin.closed) {
        popupWin.location.href = res.tabUrl || res.sheetUrl;
      } else {
        window.open(res.tabUrl || res.sheetUrl, '_blank');
      }

      if (window.slwLogActivity) {
        window.slwLogActivity(`${res.isUpdated ? 'Updated' : 'Created'} Booking Confirmation Google Sheet (${voucherState.invoiceNumber})`);
      }
      showToast(res.isUpdated ? 'Updated Google Sheet! Edits made in Sheet will auto-sync back here.' : 'Created Google Sheet in Drive! Edit there & switch back to auto-sync.');
    } catch (err) {
      console.error('Google Sheet push error:', err);
      if (popupWin && !popupWin.closed) popupWin.close();
      showToast('Google Sheet sync failed: ' + (err.message || err), 'error');
    } finally {
      isSheetSyncBusy = false;
      if (topBtn) { topBtn.disabled = false; topBtn.innerHTML = oldTop; }
      if (pushBtn) { pushBtn.disabled = false; pushBtn.innerHTML = oldPush; }
      updateGoogleSheetBar();
    }
  };

  window.pullFromGoogleSheet = async function (silent, explicitUrl) {
    if (!window.SLW_VOUCHER_SHEETS) return;
    const hasLink = Boolean(explicitUrl || voucherState.googleSheetUrl || voucherState.googleSheetId);
    if (!hasLink) {
      if (!silent) showToast('Create or link a Google Sheet first', 'warn');
      return;
    }
    if (isSheetSyncBusy) return;
    isSheetSyncBusy = true;

    const pullBtn = document.getElementById('btn-gsheet-pull');
    const oldHtml = pullBtn ? pullBtn.innerHTML : '';
    try {
      if (pullBtn) {
        pullBtn.disabled = true;
        pullBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i>Pulling...';
      }

      const res = await window.SLW_VOUCHER_SHEETS.pullVoucherFromGoogleSheet(voucherState, explicitUrl);
      voucherState.googleSheetId = res.fileId || voucherState.googleSheetId;
      voucherState.googleSheetUrl = res.sheetUrl || voucherState.googleSheetUrl;
      voucherState.googleSheetFileName = res.fileName || voucherState.googleSheetFileName;
      voucherState.googleSheetFolder = res.folderName || 'BP Travel Costings';
      voucherState.lastSheetSyncAt = currentClockLabel();

      if (res.diff && res.diff.length > 0) {
        pushUndoSnapshot('before_sheet_pull');
        voucherState = normalizeVoucherState(Object.assign({}, voucherState, res.patch, {
          id: voucherState.id,
          compactTop: voucherState.compactTop,
          autoFitOnePage: voucherState.autoFitOnePage,
          googleSheetId: voucherState.googleSheetId,
          googleSheetUrl: voucherState.googleSheetUrl,
          googleSheetFileName: voucherState.googleSheetFileName,
          lastSheetSyncAt: voucherState.lastSheetSyncAt
        }));
        lastCommittedSnap = JSON.stringify(voucherState);
        syncFormInputsFromState();
        renderVoucher();
        showToast(`Synced from Google Sheet: ${res.diff.join(', ')}`);
      } else {
        updateGoogleSheetBar();
        if (!silent) showToast('Already up to date with Google Sheet!');
      }
    } catch (err) {
      console.warn('Google Sheet pull error:', err);
      if (!silent) showToast('Could not pull from Google Sheet: ' + (err.message || err), 'error');
    } finally {
      isSheetSyncBusy = false;
      if (pullBtn) {
        pullBtn.disabled = false;
        pullBtn.innerHTML = oldHtml;
      }
      updateGoogleSheetBar();
    }
  };

  window.toggleSheetAutoSync = function (enabled) {
    sheetAutoSyncEnabled = Boolean(enabled);
    if (sheetAutoSyncEnabled) {
      startSheetAutoSyncLoop();
      showToast('Live Auto-Sync ON — edits in Google Sheet pull automatically!');
    } else {
      stopSheetAutoSyncLoop();
      showToast('Live Auto-Sync paused (use Pull button manually)');
    }
  };

  function startSheetAutoSyncLoop() {
    stopSheetAutoSyncLoop();
    if (!sheetAutoSyncEnabled) return;
    sheetAutoSyncTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && sheetAutoSyncEnabled && (voucherState?.googleSheetId || voucherState?.googleSheetUrl)) {
        pullFromGoogleSheet(true);
      }
    }, 25000);
  }

  function stopSheetAutoSyncLoop() {
    if (sheetAutoSyncTimer) {
      clearInterval(sheetAutoSyncTimer);
      sheetAutoSyncTimer = null;
    }
  }

  // Instant pull the moment the user finishes editing in Google Sheet tab and switches back!
  function triggerAutoPullOnFocus() {
    if (!sheetAutoSyncEnabled) return;
    if (!voucherState || (!voucherState.googleSheetId && !voucherState.googleSheetUrl)) return;
    const now = Date.now();
    if (now - lastAutoPullCheckAt < 3500) return;
    lastAutoPullCheckAt = now;
    pullFromGoogleSheet(true);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') triggerAutoPullOnFocus();
  });
  window.addEventListener('focus', triggerAutoPullOnFocus);

  window.openLinkSheetModal = function () {
    const inp = document.getElementById('inp-link-sheet-url');
    if (inp) inp.value = voucherState.googleSheetUrl || '';
    openModal('modal-link-sheet');
    setTimeout(() => inp && inp.focus(), 80);
  };

  window.applyLinkSheetUrl = async function () {
    const raw = (document.getElementById('inp-link-sheet-url')?.value || '').trim();
    if (!raw) {
      showToast('Paste a valid Google Sheets URL or Sheet ID', 'warn');
      return;
    }
    const id = window.SLW_VOUCHER_SHEETS ? window.SLW_VOUCHER_SHEETS.extractSpreadsheetIdFromUrl(raw) : '';
    if (!id) {
      showToast('Could not detect Google Sheet ID in that URL', 'error');
      return;
    }
    voucherState.googleSheetId = id;
    voucherState.googleSheetUrl = `https://docs.google.com/spreadsheets/d/${id}/edit`;
    closeModal('modal-link-sheet');
    updateGoogleSheetBar();
    startSheetAutoSyncLoop();
    await pullFromGoogleSheet(false, voucherState.googleSheetUrl);
  };

  window.unlinkGoogleSheet = function () {
    if (!confirm('Unlink this Google Sheet from the current voucher? (The file in your Google Drive will NOT be deleted.)')) return;
    voucherState.googleSheetId = '';
    voucherState.googleSheetUrl = '';
    voucherState.googleSheetFileName = '';
    voucherState.googleSheetFolder = '';
    voucherState.lastSheetSyncAt = '';
    stopSheetAutoSyncLoop();
    scheduleDraftSave();
    updateGoogleSheetBar();
    showToast('Unlinked Google Sheet');
  };

  window.downloadVoucherExcel = async function () {
    if (!window.SLW_VOUCHER_SHEETS) {
      showToast('Excel generator not loaded', 'error');
      return;
    }
    try {
      const fn = await window.SLW_VOUCHER_SHEETS.downloadVoucherExcelFile(voucherState);
      showToast('Downloaded ' + fn);
    } catch (err) {
      showToast('Excel download failed: ' + (err.message || err), 'error');
    }
  };

  // Keyboard shortcuts: Ctrl+S to Save, Ctrl+Z to Undo, Ctrl+Y / Ctrl+Shift+Z to Redo
  document.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === 's') {
      e.preventDefault();
      saveVoucherToHistory();
      return;
    }
    const inTextField = document.activeElement && /^(INPUT|TEXTAREA)$/i.test(document.activeElement.tagName);
    if ((e.ctrlKey || e.metaKey) && !inTextField) {
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoVoucher();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        redoVoucher();
      }
    }
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // BOOTSTRAP
  // ═══════════════════════════════════════════════════════════════════════════
  function init() {
    // Restore previous draft or load exact PDF sample
    try {
      const savedDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (savedDraft) {
        voucherState = normalizeVoucherState(JSON.parse(savedDraft));
      } else {
        voucherState = getSampleVoucherData();
      }
    } catch (e) {
      voucherState = getSampleVoucherData();
    }

    syncFormInputsFromState();
    lastCommittedSnap = JSON.stringify(voucherState);
    renderVoucher();
    updateUndoRedoButtons();
    updateGoogleSheetBar();
    if (voucherState.googleSheetId || voucherState.googleSheetUrl) {
      startSheetAutoSyncLoop();
    }

    // Load Master DB & Saved History asynchronously
    syncMasterDbFromCloud(false);
    loadSavedHistory(false);

    if (window.slwLogActivity) {
      setTimeout(() => window.slwLogActivity('Opened Booking Confirmation Studio'), 1500);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
