/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * BP TRAVEL TOOLS — CLOUD STORAGE, ACCOUNTS, DOMAINS & EXPIRY RADAR (v1.0)
 * Shared schema: cloud-radar-v1 (2-way JSON sync with 07_Main_Dashboard)
 * Persistence  : Firestore `slw_settings/cloud_asset_radar` (Admin-only) + localStorage cache
 * Security     : ZERO raw passwords / API keys / tokens stored.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
(function () {
  "use strict";

  const SCHEMA_VERSION = "cloud-radar-v1";
  const LOCAL_KEY = "bp_cloud_vault_radar_v1";
  const FIRESTORE_COLLECTION = "slw_settings";
  const FIRESTORE_DOC = "cloud_asset_radar";

  const CAT_META = {
    domain: { label: "Domain", icon: "fa-globe", color: "#0284c7", bg: "#e0f2fe" },
    ssl: { label: "SSL Cert", icon: "fa-lock", color: "#059669", bg: "#d1fae5" },
    cloud: { label: "Cloud / Firebase", icon: "fa-cloud", color: "#d97706", bg: "#fef3c7" },
    database: { label: "Database", icon: "fa-database", color: "#7c3aed", bg: "#ede9fe" },
    account: { label: "Google Account", icon: "fa-user-circle", color: "#2563eb", bg: "#dbeafe" },
    hosting: { label: "Hosting / Git", icon: "fa-code-branch", color: "#0f766e", bg: "#ccfbf1" },
    api: { label: "API Key Meta", icon: "fa-key", color: "#db2777", bg: "#fce7f3" },
    email: { label: "Email Hosting", icon: "fa-envelope", color: "#ea580c", bg: "#ffedd5" },
    backup: { label: "Backup Vault", icon: "fa-shield-alt", color: "#15803d", bg: "#dcfce7" },
    subscription: { label: "Subscription", icon: "fa-credit-card", color: "#ca8a04", bg: "#fef9c3" }
  };

  function getDefaultSeedAssets() {
    const nowIso = new Date().toISOString();
    return [
      {
        id: "dom-travanora",
        name: "travanoratravel.com",
        category: "domain",
        project: "01_TravaNoraTravel_Website",
        provider: "Custom Domain Registrar + SSL",
        accountHint: "info@travanoratravel.com",
        recoveryHint: "travanoratravel@gmail.com",
        consoleUrl: "https://www.travanoratravel.com",
        probeHost: "www.travanoratravel.com",
        rdapDomain: "travanoratravel.com",
        plan: "Custom Domain",
        storageUsedMB: 0,
        storageLimitMB: 0,
        billingCycle: "yearly",
        costNote: "Check Registrar Panel",
        expiryDate: "",
        autoSyncExpiry: true,
        backupCycleDays: 30,
        lastBackupAt: "",
        criticality: "critical",
        backupGuide: "1. Export DNS zone records (A, CNAME, MX, TXT) as backup.\n2. Confirm Auto-Renew & Registrar Lock are ON.\n3. Verify SSL certificate auto-renewal.",
        notes: "Primary live travel agency website domain. Click 'Check Live RDAP' to auto-fetch expiry date.",
        updatedAt: nowIso
      },
      {
        id: "db-supabase-travanora",
        name: "Supabase PostgreSQL (TravaNora)",
        category: "database",
        project: "01_TravaNoraTravel_Website",
        provider: "Supabase (ap-northeast-2 Seoul)",
        accountHint: "travanoratravel@gmail.com",
        recoveryHint: "Check Supabase Org owner email",
        consoleUrl: "https://supabase.com/dashboard/projects",
        probeHost: "aws-0-ap-northeast-2.pooler.supabase.com",
        rdapDomain: "",
        plan: "Free Tier (500 MB DB • 7-Day Pause Risk!)",
        storageUsedMB: 0,
        storageLimitMB: 500,
        billingCycle: "free",
        costNote: "Free (pauses after 7d idle)",
        expiryDate: "",
        autoSyncExpiry: false,
        backupCycleDays: 7,
        lastBackupAt: "",
        criticality: "critical",
        backupGuide: "1. Supabase Dashboard -> Settings -> Database -> Download SQL dump OR run pg_dump.\n2. Export Destinations, Packages, Bookings, FlightRequest, VisaRequest tables.\n3. Keep site active weekly to avoid free-tier auto-pause.",
        notes: "Prisma Postgres host: aws-0-ap-northeast-2.pooler.supabase.com. Update MB used from Supabase Reports.",
        updatedAt: nowIso
      },
      {
        id: "dom-sunleisure-lk",
        name: "sunleisureworld.lk / .com",
        category: "domain",
        project: "02_BPTravel_Tools",
        provider: "Company Domain Reference",
        accountHint: "info@sunleisureworld.lk",
        recoveryHint: "sales@sunleisureworld.lk",
        consoleUrl: "https://www.sunleisureworld.com",
        probeHost: "www.sunleisureworld.com",
        rdapDomain: "sunleisureworld.com",
        plan: "Business Domain",
        storageUsedMB: 0,
        storageLimitMB: 0,
        billingCycle: "yearly",
        costNote: "Verify with registrar",
        expiryDate: "",
        autoSyncExpiry: true,
        backupCycleDays: 30,
        lastBackupAt: "",
        criticality: "high",
        backupGuide: "1. Keep DNS records export.\n2. Confirm business email MX/SPF/DKIM records.\n3. Check renewal 30 days ahead.",
        notes: "Referenced across BP Travel Tools quotations & vouchers.",
        updatedAt: nowIso
      },
      {
        id: "fb-slw-portal",
        name: "Firebase: sun-leisure-world-portal",
        category: "cloud",
        project: "02_BPTravel_Tools",
        provider: "Google Firebase (Spark/Blaze)",
        accountHint: "Admin Google Account (update email)",
        recoveryHint: "Secondary recovery email",
        consoleUrl: "https://console.firebase.google.com/project/sun-leisure-world-portal/usage",
        probeHost: "sun-leisure-world-portal.firebaseapp.com",
        rdapDomain: "",
        plan: "Firestore 1 GiB • Storage 5 GB • 50k reads/day",
        storageUsedMB: 0,
        storageLimitMB: 1024,
        billingCycle: "free",
        costNote: "Monitor Spark/Blaze quota",
        expiryDate: "",
        autoSyncExpiry: false,
        backupCycleDays: 7,
        lastBackupAt: "",
        criticality: "critical",
        backupGuide: "1. Click 'Backup Firestore JSON' below for instant safe backup.\n2. Backup slw_credentials metadata, slw_settings, master_db, tour costings & logs.\n3. Verify Firestore Rules after any change.",
        notes: "Core database & auth for BP Travel Tools, Admin Dashboard, Team Chat, Tour Costing & TravaNora INQ Hub.",
        updatedAt: nowIso
      },
      {
        id: "gas-slw-engine",
        name: "Google Account & Drive (BPTravel / SLW)",
        category: "account",
        project: "02_BPTravel_Tools",
        provider: "Google Drive + Sheets + Apps Script",
        accountHint: "BPTravel / SLW Owner Gmail (set email)",
        recoveryHint: "Set recovery phone/email",
        consoleUrl: "https://drive.google.com/drive/quota",
        probeHost: "",
        rdapDomain: "",
        plan: "Google Drive 15 GB Free",
        storageUsedMB: 0,
        storageLimitMB: 15360,
        billingCycle: "free",
        costNote: "Upgrade Google One at 80%+",
        expiryDate: "",
        autoSyncExpiry: false,
        backupCycleDays: 14,
        lastBackupAt: "",
        criticality: "high",
        backupGuide: "1. Check drive.google.com/drive/quota monthly.\n2. Export Master Costing Google Sheets as .xlsx locally.\n3. Keep backup copy of google_apps_script_engine.js.",
        notes: "Stores BP Travel / SLW costings, confirmations & Apps Script engine.",
        updatedAt: nowIso
      },
      {
        id: "gas-travanora",
        name: "Google Account & Drive (TravaNora)",
        category: "account",
        project: "02_BPTravel_Tools",
        provider: "Google Drive + Sheets + Apps Script v5.0",
        accountHint: "travanoratravel@gmail.com",
        recoveryHint: "Set recovery email/2FA",
        consoleUrl: "https://drive.google.com/drive/quota",
        probeHost: "",
        rdapDomain: "",
        plan: "Google Drive 15 GB Free",
        storageUsedMB: 0,
        storageLimitMB: 15360,
        billingCycle: "free",
        costNote: "Free 15 GB Gmail + Drive",
        expiryDate: "",
        autoSyncExpiry: false,
        backupCycleDays: 14,
        lastBackupAt: "",
        criticality: "high",
        backupGuide: "1. Download 'TravaNora Travel Costings' folder + Master Costing Index Sheet (.xlsx).\n2. Save 2FA backup codes offline.\n3. Backup google_apps_script_travanora.js deployment URL.",
        notes: "Dedicated isolated account for TravaNora INQ Hub & Google Sheets sync.",
        updatedAt: nowIso
      },
      {
        id: "fb-passport-v2",
        name: "Firebase: bptravel-passport",
        category: "cloud",
        project: "03_BPTravel_Passport_Scanner",
        provider: "Google Firebase (Auth + Firestore + Storage)",
        accountHint: "Admin Google Account (set email)",
        recoveryHint: "Check Firebase IAM owners",
        consoleUrl: "https://console.firebase.google.com/project/bptravel-passport/usage",
        probeHost: "bptravel-passport.firebaseapp.com",
        rdapDomain: "",
        plan: "Firestore 1 GiB • Storage bucket active",
        storageUsedMB: 0,
        storageLimitMB: 1024,
        billingCycle: "free",
        costNote: "Monitor sensitive doc storage",
        expiryDate: "",
        autoSyncExpiry: false,
        backupCycleDays: 7,
        lastBackupAt: "",
        criticality: "critical",
        backupGuide: "1. Export Firestore records safely to encrypted backup.\n2. Audit authorized users in Authentication -> Users.\n3. Keep Firestore rules Auth-locked.",
        notes: "Standalone Passport Scanner V2 database & storage.",
        updatedAt: nowIso
      },
      {
        id: "fb-trincomalee",
        name: "Firebase: trincomalee-390ce",
        category: "cloud",
        project: "06_Family_Trip_Web",
        provider: "Google Firebase (Firestore + Storage)",
        accountHint: "Personal Google Account (set email)",
        recoveryHint: "Secondary Gmail",
        consoleUrl: "https://console.firebase.google.com/project/trincomalee-390ce/usage",
        probeHost: "trincomalee-390ce.firebaseapp.com",
        rdapDomain: "",
        plan: "Free Spark Plan",
        storageUsedMB: 0,
        storageLimitMB: 1024,
        billingCycle: "free",
        costNote: "Free Spark Plan",
        expiryDate: "",
        autoSyncExpiry: false,
        backupCycleDays: 30,
        lastBackupAt: "",
        criticality: "medium",
        backupGuide: "1. Export trip data JSON / photos backup locally.\n2. Check GitHub repo Prabdsanju/Trincomalee is up to date.",
        notes: "Discovered during full ecosystem scan (06_Family_Trip_Web).",
        updatedAt: nowIso
      },
      {
        id: "gh-bptravelagent",
        name: "GitHub Org: BPTravelAgent",
        category: "hosting",
        project: "02_BPTravel_Tools",
        provider: "GitHub + GitHub Pages",
        accountHint: "BPTravelAgent",
        recoveryHint: "Backup 2FA recovery codes",
        consoleUrl: "https://github.com/BPTravelAgent",
        probeHost: "bptravelagent.github.io",
        rdapDomain: "",
        plan: "GitHub Pages (1 GB site / 100 GB bandwidth)",
        storageUsedMB: 0,
        storageLimitMB: 1024,
        billingCycle: "free",
        costNote: "Free hosting",
        expiryDate: "",
        autoSyncExpiry: false,
        backupCycleDays: 14,
        lastBackupAt: "",
        criticality: "critical",
        backupGuide: "1. Run 'Backup All Projects Now' in Nexus Main Dashboard.\n2. Keep local git mirror of Tools & passport-scanner.\n3. Verify 2FA recovery codes saved offline.",
        notes: "Hosts https://bptravelagent.github.io/Tools/ and passport-scanner.",
        updatedAt: nowIso
      },
      {
        id: "gh-prabdsanju",
        name: "GitHub Account: Prabdsanju",
        category: "hosting",
        project: "01_TravaNoraTravel_Website",
        provider: "GitHub (Public + Private Repos)",
        accountHint: "Prabdsanju",
        recoveryHint: "Verify primary + backup email",
        consoleUrl: "https://github.com/Prabdsanju",
        probeHost: "",
        rdapDomain: "",
        plan: "GitHub Free (4 repos tracked)",
        storageUsedMB: 0,
        storageLimitMB: 5120,
        billingCycle: "free",
        costNote: "Free",
        expiryDate: "",
        autoSyncExpiry: false,
        backupCycleDays: 14,
        lastBackupAt: "",
        criticality: "high",
        backupGuide: "1. Backup all repos (TravaNoraTravel, Automate, Auto-Video-Editor private, Trincomalee).\n2. Rotate expired Personal Access Tokens.",
        notes: "Hosts source code for Projects 01, 03 (mirror), 04, 05 (private), and 06.",
        updatedAt: nowIso
      },
      {
        id: "api-gemini-keys",
        name: "Google Gemini API Keys",
        category: "api",
        project: "05_Auto_Video_Editor",
        provider: "Google AI Studio (Gemini API)",
        accountHint: "AI Studio Account (set email)",
        recoveryHint: "Key rotation every 90 days",
        consoleUrl: "https://aistudio.google.com/apikey",
        probeHost: "",
        rdapDomain: "",
        plan: "Free / Pay-as-you-go Quota",
        storageUsedMB: 0,
        storageLimitMB: 0,
        billingCycle: "monthly",
        costNote: "Check rate limit & billing cap",
        expiryDate: "",
        autoSyncExpiry: false,
        backupCycleDays: 90,
        lastBackupAt: "",
        criticality: "medium",
        backupGuide: "1. Rotate API key every 90 days for security.\n2. NEVER save raw API key here — store in .env or Vault.",
        notes: "Used in 05_Auto_Video_Editor (.env) & optional AI tools in 02_BPTravel_Tools.",
        updatedAt: nowIso
      },
      {
        id: "tunnels-cloudflare",
        name: "Cloudflare Tunnels (FlowBot & Studio)",
        category: "hosting",
        project: "04_Automate_FlowBot",
        provider: "Cloudflare Quick Tunnels",
        accountHint: "Local PC (.bat launchers)",
        recoveryHint: "No account needed for quick tunnels",
        consoleUrl: "https://dash.cloudflare.com/",
        probeHost: "",
        rdapDomain: "",
        plan: "Quick Tunnel (URL resets on restart)",
        storageUsedMB: 0,
        storageLimitMB: 0,
        billingCycle: "free",
        costNote: "Free (dynamic URLs)",
        expiryDate: "",
        autoSyncExpiry: false,
        backupCycleDays: 30,
        lastBackupAt: "",
        criticality: "medium",
        backupGuide: "1. Backup FlowBot workflows/*.json & Auto Video Editor data/ folder.\n2. Update new trycloudflare.com URLs when restarted.",
        notes: "Local ports: FlowBot (:7788) & Auto Video Editor (:4173).",
        updatedAt: nowIso
      },
      {
        id: "backup-local-projects",
        name: "Local PC Full Ecosystem Backup (01–07)",
        category: "backup",
        project: "07_Main_Dashboard",
        provider: "Local Encrypted Vault (F:/E:/C:\\Nexus-Backups)",
        accountHint: "This Windows PC",
        recoveryHint: "Keep an offline copy on external USB / Cloud",
        consoleUrl: "",
        probeHost: "",
        rdapDomain: "",
        plan: "Local ZIP / AES-256 .enc",
        storageUsedMB: 0,
        storageLimitMB: 0,
        billingCycle: "free",
        costNote: "Synced via Main Dashboard",
        expiryDate: "",
        autoSyncExpiry: false,
        backupCycleDays: 7,
        lastBackupAt: "",
        criticality: "critical",
        backupGuide: "1. Use 07_Main_Dashboard -> Backup All Projects Now.\n2. Upload latest .zip.enc to Drive or USB drive weekly.",
        notes: "Tracks full source backups across all 7 projects.",
        updatedAt: nowIso
      }
    ];
  }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[m]));
  }

  function toTargetMs(dateStr) {
    if (!dateStr) return null;
    const raw = String(dateStr).trim();
    const iso = raw.length === 10 ? `${raw}T23:59:59Z` : raw;
    const ms = new Date(iso).getTime();
    return Number.isFinite(ms) ? ms : null;
  }

  function formatCountdown(msDiff) {
    const abs = Math.abs(msDiff);
    const totalSec = Math.floor(abs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    if (msDiff < 0) return `EXPIRED ${days}d ${pad(hours)}h ${pad(mins)}m ago`;
    return `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
  }

  function formatStorage(mb) {
    const n = Number(mb) || 0;
    return n >= 1024 ? `${(n / 1024).toFixed(2)} GB` : `${Math.round(n * 10) / 10} MB`;
  }

  function getUrgency(asset) {
    const dates = [];
    if (asset.expiryDate) {
      const ms = toTargetMs(asset.expiryDate);
      if (ms != null) dates.push({ ms, label: "Renewal" });
    }
    if (asset.liveStatus?.ssl?.validToIso && (asset.category === "domain" || asset.category === "ssl")) {
      const ms = toTargetMs(asset.liveStatus.ssl.validToIso);
      if (ms != null) dates.push({ ms, label: "SSL" });
    }
    if (!dates.length) {
      return { level: "none", color: "#64748b", bg: "#f1f5f9", border: "#cbd5e1", msDiff: null, label: "Set Date", targetIso: "" };
    }
    dates.sort((a, b) => a.ms - b.ms);
    const soonest = dates[0];
    const msDiff = soonest.ms - Date.now();
    const days = msDiff / 86400000;
    if (days < 0) return { level: "expired", color: "#dc2626", bg: "#fef2f2", border: "#f87171", msDiff, label: `${soonest.label} Expired`, targetIso: new Date(soonest.ms).toISOString() };
    if (days <= 7) return { level: "critical", color: "#e11d48", bg: "#fff1f2", border: "#fb7185", msDiff, label: `${soonest.label} CRITICAL`, targetIso: new Date(soonest.ms).toISOString() };
    if (days <= 30) return { level: "urgent", color: "#b45309", bg: "#fffbeb", border: "#fbbf24", msDiff, label: `${soonest.label} Soon`, targetIso: new Date(soonest.ms).toISOString() };
    if (days <= 60) return { level: "watch", color: "#0369a1", bg: "#f0f9ff", border: "#7dd3fc", msDiff, label: `${soonest.label} Watch`, targetIso: new Date(soonest.ms).toISOString() };
    return { level: "safe", color: "#15803d", bg: "#f0fdf4", border: "#86efac", msDiff, label: `${soonest.label} Safe`, targetIso: new Date(soonest.ms).toISOString() };
  }

  function getBackupStatus(asset) {
    const cycle = Number(asset.backupCycleDays) || 0;
    if (!cycle) return { status: "na", text: "Manual", color: "#64748b" };
    if (!asset.lastBackupAt) return { status: "overdue", text: `Never Backed Up (${cycle}d cycle)`, color: "#dc2626" };
    const ageDays = Math.floor((Date.now() - new Date(asset.lastBackupAt).getTime()) / 86400000);
    const leftDays = cycle - ageDays;
    if (leftDays < 0) return { status: "overdue", text: `Overdue ${Math.abs(leftDays)}d (last ${ageDays}d ago)`, color: "#dc2626" };
    if (leftDays <= 2) return { status: "due", text: `Due in ${leftDays}d`, color: "#b45309" };
    return { status: "ok", text: `OK • Next in ${leftDays}d`, color: "#15803d" };
  }

  function computeSummary(assets) {
    const now = Date.now();
    let expired = 0, critical = 0, warning = 0, storageAlert = 0, backupOverdue = 0, noDate = 0, next = null;
    for (const a of assets) {
      const urg = getUrgency(a);
      if (urg.msDiff == null) noDate++;
      else {
        const d = urg.msDiff / 86400000;
        if (d < 0) expired++;
        else if (d <= 7) critical++;
        else if (d <= 30) warning++;
        if (!next || urg.msDiff < next.msRemaining) {
          next = { id: a.id, name: a.name, project: a.project, label: urg.label, iso: urg.targetIso, msRemaining: urg.msDiff, daysRemaining: Math.floor(d) };
        }
      }
      if (a.storageLimitMB > 0 && a.storageUsedMB / a.storageLimitMB >= 0.8) storageAlert++;
      const bk = getBackupStatus(a);
      if (bk.status === "overdue") backupOverdue++;
    }
    return { total: assets.length, expired, critical, warning, storageAlert, backupOverdue, noDate, next };
  }

  function sanitizePotentialSecret(txt) {
    return String(txt || "")
      .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]")
      .replace(/sk-[0-9A-Za-z_-]{16,}/g, "[REDACTED_KEY]")
      .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[REDACTED_DB_URL]")
      .replace(/ghp_[0-9A-Za-z]{20,}/g, "[REDACTED_TOKEN]");
  }

  const state = {
    containerId: null,
    mode: "embedded", // embedded | full
    db: null,
    assets: [],
    lastProbeAt: "",
    updatedAt: "",
    firestoreStats: null,
    filterCat: "all",
    search: "",
    statusMsg: "",
    statusTone: "info",
    busy: false,
    editingAsset: null,
    expandedGuideId: null,
    tickerTimer: null
  };

  function injectStyles() {
    if (document.getElementById("cvr-styles-v1")) return;
    const st = document.createElement("style");
    st.id = "cvr-styles-v1";
    st.textContent = `
      .cvr-wrap { font-family: 'Inter', sans-serif; color: #1e293b; }
      .cvr-hero { background: linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #312e81 100%); color: #f8fafc; border-radius: 14px; padding: 20px 22px; box-shadow: 0 10px 28px rgba(15,23,42,0.18); margin-bottom: 16px; }
      .cvr-countdown-big { font-family: 'DM Mono', monospace; font-size: 1.65rem; font-weight: 800; letter-spacing: 0.5px; margin-top: 4px; }
      .cvr-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin-top: 14px; }
      .cvr-kpi { background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14); border-radius: 10px; padding: 10px 12px; }
      .cvr-kpi .num { font-family: 'DM Mono', monospace; font-size: 1.35rem; font-weight: 800; }
      .cvr-kpi .lbl { font-size: 0.72rem; color: #cbd5e1; font-weight: 600; text-transform: uppercase; letter-spacing: 0.4px; }
      .cvr-btn { display: inline-flex; align-items: center; gap: 6px; border: none; border-radius: 7px; padding: 7px 12px; font-size: 0.8rem; font-weight: 700; cursor: pointer; transition: transform 0.12s, opacity 0.15s; text-decoration: none; }
      .cvr-btn:hover { transform: translateY(-1px); opacity: 0.94; }
      .cvr-btn:disabled { opacity: 0.55; cursor: not-allowed; transform: none; }
      .cvr-btn-blue { background: #0284c7; color: #fff; }
      .cvr-btn-green { background: #15803d; color: #fff; }
      .cvr-btn-amber { background: #d97706; color: #fff; }
      .cvr-btn-purple { background: #7e22ce; color: #fff; }
      .cvr-btn-slate { background: #f1f5f9; color: #1e293b; border: 1px solid #cbd5e1; }
      .cvr-btn-red { background: #dc2626; color: #fff; }
      .cvr-btn-xs { padding: 4px 8px; font-size: 0.74rem; }
      .cvr-table-wrap { overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 10px; background: #fff; }
      .cvr-table { width: 100%; border-collapse: collapse; font-size: 0.84rem; text-align: left; }
      .cvr-table th { background: #f8fafc; padding: 10px 11px; color: #475569; font-size: 0.74rem; text-transform: uppercase; letter-spacing: 0.45px; border-bottom: 2px solid #e2e8f0; }
      .cvr-table td { padding: 10px 11px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
      .cvr-table tr:hover td { background: #f8fafc; }
      .cvr-bar { height: 7px; border-radius: 999px; background: #e2e8f0; overflow: hidden; margin-top: 4px; }
      .cvr-bar > div { height: 100%; border-radius: 999px; transition: width 0.35s; }
      .cvr-input { width: 100%; box-sizing: border-box; padding: 7px 9px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.84rem; background: #fff; color: #1e293b; }
      .cvr-modal-bg { position: fixed; inset: 0; background: rgba(15,23,42,0.58); z-index: 99999; display: flex; align-items: center; justify-content: center; padding: 16px; }
      .cvr-modal { background: #fff; width: min(680px, 100%); max-height: 92vh; overflow-y: auto; border-radius: 14px; padding: 20px 22px; box-shadow: 0 24px 60px rgba(0,0,0,0.3); }
      .cvr-pill-cat { border: 1px solid #cbd5e1; background: #fff; color: #334155; border-radius: 999px; padding: 4px 10px; font-size: 0.75rem; font-weight: 700; cursor: pointer; }
      .cvr-pill-cat.active { background: #0f172a; color: #fff; border-color: #0f172a; }
      .cvr-alert-banner { padding: 9px 13px; border-radius: 8px; font-size: 0.82rem; font-weight: 600; margin-bottom: 12px; }
      @keyframes cvrPulse { 0%,100% { opacity: 1; } 50% { opacity: 0.65; } }
      .cvr-pulse { animation: cvrPulse 1.4s ease-in-out infinite; }
    `;
    document.head.appendChild(st);
  }

  function loadLocalCache() {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed?.assets) ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveLocalCache() {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify({
        schema: SCHEMA_VERSION,
        updatedAt: state.updatedAt || new Date().toISOString(),
        lastProbeAt: state.lastProbeAt || "",
        assets: state.assets
      }));
    } catch {}
  }

  async function persistToCloudAndLocal() {
    state.updatedAt = new Date().toISOString();
    saveLocalCache();
    if (state.db) {
      try {
        await state.db.collection(FIRESTORE_COLLECTION).doc(FIRESTORE_DOC).set({
          schema: SCHEMA_VERSION,
          updatedAt: state.updatedAt,
          lastProbeAt: state.lastProbeAt || "",
          assets: state.assets
        });
        setStatus("✓ Saved & synced to Firebase Admin Cloud!", "ok");
      } catch (e) {
        setStatus("Saved locally (Cloud sync warning: " + (e.message || e) + ")", "warn");
      }
    }
  }

  function setStatus(msg, tone = "info") {
    state.statusMsg = msg;
    state.statusTone = tone;
  }

  function startTicker() {
    if (state.tickerTimer) return;
    state.tickerTimer = setInterval(() => {
      if (document.hidden) return;
      const nodes = document.querySelectorAll("[data-cvr-live-cd]");
      if (!nodes.length) return;
      const now = Date.now();
      nodes.forEach((el) => {
        const ms = toTargetMs(el.getAttribute("data-cvr-live-cd"));
        if (ms != null) el.textContent = formatCountdown(ms - now);
      });
    }, 1000);
  }

  const REAL_FIRESTORE_COLS = [
    "bp_chat_presence",
    "bp_team_chat",
    "slw_activity_logs",
    "slw_confirmations",
    "slw_credentials",
    "slw_itinerary_presets",
    "slw_quotations",
    "slw_settings",
    "slw_user_status",
    "slw_visa_verification_logs"
  ];

  async function probeRdapBrowser(domain) {
    const clean = String(domain || "").trim().toLowerCase().replace(/^www\./, "");
    if (!clean || !clean.includes(".")) return { ok: false, error: "Invalid domain" };
    const urls = clean.endsWith(".com")
      ? [`https://rdap.verisign.com/com/v1/domain/${encodeURIComponent(clean)}`, `https://rdap.org/domain/${encodeURIComponent(clean)}`]
      : [`https://rdap.org/domain/${encodeURIComponent(clean)}`];
    let lastErr = "Unreachable";
    for (const url of urls) {
      try {
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 7000);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(t);
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        const events = Array.isArray(data?.events) ? data.events : [];
        const exp = events.find(e => /expir/i.test(e.eventAction || ""));
        let registrar = "";
        for (const ent of (data?.entities || [])) {
          if (Array.isArray(ent.roles) && ent.roles.includes("registrar")) {
            const vcard = ent?.vcardArray?.[1];
            const fn = Array.isArray(vcard) ? vcard.find(x => x[0] === "fn") : null;
            if (fn?.[3]) { registrar = String(fn[3]); break; }
          }
        }
        return { ok: true, domain: clean, expiryDate: exp?.eventDate ? String(exp.eventDate).slice(0, 10) : "", registrar };
      } catch (e) {
        lastErr = e.message;
      }
    }
    return { ok: false, domain: clean, error: lastErr };
  }

  async function probeGitHubStorage(username) {
    const u = String(username || "").trim();
    if (!u || /\s/.test(u)) return { ok: false, error: "Invalid GitHub user" };
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(`https://api.github.com/users/${encodeURIComponent(u)}/repos?per_page=100`, { signal: controller.signal });
      clearTimeout(t);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const repos = await res.json();
      if (!Array.isArray(repos)) throw new Error("Unexpected response");
      const totalKB = repos.reduce((sum, r) => sum + (Number(r.size) || 0), 0);
      const totalMB = Number((totalKB / 1024).toFixed(2));
      const latestPush = repos.map(r => r.pushed_at).filter(Boolean).sort().pop() || "";
      return {
        ok: true,
        username: u,
        repoCount: repos.length,
        totalMB,
        latestPush: latestPush ? latestPush.slice(0, 10) : "",
        repos: repos.map(r => r.name).slice(0, 6)
      };
    } catch (e) {
      return { ok: false, username: u, error: e.message };
    }
  }

  async function scanFirestoreInternal() {
    if (!state.db) return null;
    let totalDocs = 0;
    let totalBytes = 0;
    const breakdown = [];
    for (const c of REAL_FIRESTORE_COLS) {
      try {
        const snap = await state.db.collection(c).limit(500).get();
        let bytes = 0;
        snap.forEach(doc => {
          try { bytes += JSON.stringify(doc.data() || {}).length; } catch {}
        });
        if (snap.size > 0) {
          totalDocs += snap.size;
          totalBytes += bytes;
          breakdown.push(`${c}: ${snap.size}${snap.size === 500 ? "+" : ""} (${(bytes / 1024).toFixed(1)} KB)`);
        }
      } catch {}
    }
    const mbEst = Number((totalBytes / (1024 * 1024)).toFixed(3));
    const stats = { totalDocs, totalKB: Number((totalBytes / 1024).toFixed(1)), mbEst, breakdown, scannedAt: new Date().toISOString() };
    state.firestoreStats = stats;
    const fbAsset = state.assets.find(a => a.id === "fb-slw-portal");
    if (fbAsset) {
      fbAsset.storageUsedMB = mbEst;
      fbAsset.notes = `Live Firestore scan (${new Date().toLocaleDateString()}): ${totalDocs} docs ≈ ${stats.totalKB} KB | ${breakdown.slice(0, 5).join(", ")}`;
    }
    return stats;
  }

  async function runLiveAllSync({ silent = false } = {}) {
    if (state.busy) return;
    state.busy = true;
    if (!silent) {
      setStatus("Syncing live Domain RDAP expiry, GitHub repo storage & Firestore usage...", "info");
      render();
    }
    const nowIso = new Date().toISOString();
    let rdapOk = 0;
    let ghOk = 0;

    await Promise.all([
      ...state.assets.map(async (a) => {
        if (a.rdapDomain) {
          const rdap = await probeRdapBrowser(a.rdapDomain);
          a.liveStatus = { ...(a.liveStatus || {}), checkedAt: nowIso, rdap };
          if (rdap.ok) {
            rdapOk++;
            if (rdap.expiryDate && a.autoSyncExpiry !== false) a.expiryDate = rdap.expiryDate;
            if (rdap.registrar && (!a.provider || /registrar|reference/i.test(a.provider))) a.provider = rdap.registrar;
          }
        }
        if (a.category === "hosting" && /github/i.test(a.provider || "") && a.accountHint) {
          const gh = await probeGitHubStorage(a.accountHint);
          if (gh.ok) {
            ghOk++;
            a.storageUsedMB = gh.totalMB;
            a.liveStatus = { ...(a.liveStatus || {}), checkedAt: nowIso, github: gh };
            a.notes = `Live GitHub public API (${new Date().toLocaleDateString()}): ${gh.repoCount} public repo(s), ${gh.totalMB} MB • Last push: ${gh.latestPush || "—"} (private repos excluded)`;
          }
        }
      }),
      scanFirestoreInternal()
    ]);

    state.lastProbeAt = nowIso;
    await persistToCloudAndLocal();
    state.busy = false;
    const fbTxt = state.firestoreStats ? ` • Firestore: ${state.firestoreStats.totalDocs} docs (${state.firestoreStats.totalKB} KB)` : "";
    setStatus(`✓ Live sync complete! ${rdapOk} domain(s) RDAP • ${ghOk} GitHub account(s)${fbTxt}. (Supabase DB / Google Drive require private keys, so update those manually via Console links.)`, "ok");
    render();
  }

  async function runLiveDomainProbes() {
    return runLiveAllSync({ silent: false });
  }

  async function scanFirestoreUsage() {
    if (!state.db) {
      setStatus("Firebase not connected.", "err");
      render();
      return;
    }
    state.busy = true;
    setStatus("Scanning all 10 real Firestore collections (read-only)...", "info");
    render();
    await scanFirestoreInternal();
    await persistToCloudAndLocal();
    state.busy = false;
    setStatus(`✓ Firestore scan complete: ${state.firestoreStats.totalDocs} docs (~${state.firestoreStats.totalKB} KB across ${state.firestoreStats.breakdown.length} active collections).`, "ok");
    render();
  }

  async function backupFirestoreJson() {
    if (!state.db) {
      alert("Firebase is not connected.");
      return;
    }
    state.busy = true;
    setStatus("Creating safe Firestore JSON backup (metadata only, zero raw passwords)...", "info");
    render();
    const backup = {
      schema: "bp-travel-firestore-backup-v1",
      exportedAt: new Date().toISOString(),
      projectId: "sun-leisure-world-portal",
      cloudRadar: { schema: SCHEMA_VERSION, assets: state.assets },
      collections: {}
    };
    const targets = REAL_FIRESTORE_COLS;
    for (const col of targets) {
      try {
        const snap = await state.db.collection(col).get();
        const rows = {};
        snap.forEach(doc => {
          const data = { ...(doc.data() || {}) };
          // Strip sensitive fields just in case any legacy doc has them
          delete data.password;
          delete data.secretToken;
          delete data.apiKey;
          rows[doc.id] = data;
        });
        backup.collections[col] = rows;
      } catch (e) {
        backup.collections[col] = { _error: e.message || "Permission denied" };
      }
    }
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    downloadJson(backup, `BPTravel-CloudBackup-${stamp}.json`);
    const fbAsset = state.assets.find(a => a.id === "fb-slw-portal");
    if (fbAsset) fbAsset.lastBackupAt = new Date().toISOString();
    await persistToCloudAndLocal();
    state.busy = false;
    setStatus(`✓ Downloaded BPTravel-CloudBackup-${stamp}.json & updated Firebase backup timer!`, "ok");
    render();
  }

  function downloadJson(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportRadarSyncJson() {
    const filename = `Cloud-Radar-Sync-${new Date().toISOString().slice(0, 10)}.json`;
    downloadJson({
      schema: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      source: "02_BPTravel_Tools",
      assets: state.assets
    }, filename);
    setStatus(`✓ Exported ${filename} — import it into 07_Main_Dashboard -> Cloud & Expiry to sync!`, "ok");
    render();
  }

  async function importRadarSyncFile(file) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const incoming = Array.isArray(parsed?.assets) ? parsed.assets : (Array.isArray(parsed) ? parsed : null);
      if (!incoming) throw new Error("Expected JSON with { assets: [...] }");
      const map = new Map(state.assets.map(a => [a.id, a]));
      for (const raw of incoming) {
        if (!raw || !raw.name) continue;
        const id = String(raw.id || `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
        map.set(id, {
          ...map.get(id),
          ...raw,
          id,
          notes: sanitizePotentialSecret(raw.notes || ""),
          accountHint: sanitizePotentialSecret(raw.accountHint || ""),
          updatedAt: new Date().toISOString()
        });
      }
      state.assets = Array.from(map.values());
      await persistToCloudAndLocal();
      setStatus(`✓ Synced ${incoming.length} asset(s) from ${file.name}!`, "ok");
      render();
    } catch (e) {
      setStatus(`Import error: ${e.message}`, "err");
      render();
    }
  }

  function checkAndNotifyUrgent() {
    const sum = computeSummary(state.assets);
    if ((sum.expired + sum.critical + sum.storageAlert) > 0 && "Notification" in window && Notification.permission === "granted") {
      const notifiedKey = `cvr_notif_${new Date().toISOString().slice(0, 10)}`;
      if (sessionStorage.getItem(notifiedKey)) return;
      sessionStorage.setItem(notifiedKey, "1");
      new Notification("BP Travel Cloud Radar Alert!", {
        body: `${sum.expired} Expired, ${sum.critical} Critical (≤7d), ${sum.storageAlert} Storage Alerts. Open Admin Dashboard to backup now!`
      });
    }
  }

  function requestBrowserAlerts() {
    if (!("Notification" in window)) {
      alert("Browser notifications are not supported on this device.");
      return;
    }
    Notification.requestPermission().then(perm => {
      setStatus(perm === "granted" ? "✓ Desktop/Browser alerts enabled for critical expiries!" : "Notifications blocked in browser settings.", perm === "granted" ? "ok" : "warn");
      render();
      if (perm === "granted") checkAndNotifyUrgent();
    });
  }

  function getFiltered() {
    const q = state.search.trim().toLowerCase();
    return [...state.assets]
      .filter(a => {
        if (state.filterCat !== "all" && a.category !== state.filterCat) return false;
        if (q) {
          const hay = `${a.name} ${a.project} ${a.provider} ${a.accountHint} ${a.notes} ${a.plan}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ua = getUrgency(a), ub = getUrgency(b);
        if (ua.msDiff != null && ub.msDiff != null) return ua.msDiff - ub.msDiff;
        if (ua.msDiff != null) return -1;
        if (ub.msDiff != null) return 1;
        const ord = { critical: 0, high: 1, medium: 2, low: 3 };
        return (ord[a.criticality] ?? 9) - (ord[b.criticality] ?? 9);
      });
  }

  function renderModal() {
    const m = state.editingAsset;
    if (!m) return "";
    const v = (k, def = "") => esc(m[k] ?? def);
    return `
      <div class="cvr-modal-bg" id="cvr-modal-bg">
        <div class="cvr-modal">
          <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e2e8f0;padding-bottom:10px;margin-bottom:12px">
            <h3 style="margin:0;font-size:1.1rem">${m.id ? "Edit Cloud / Domain / Account Asset" : "Add New Cloud / Domain / Account Asset"}</h3>
            <button type="button" class="cvr-btn cvr-btn-slate cvr-btn-xs" id="cvr-m-close">✕</button>
          </div>
          <div style="background:#fffbeb;border:1px solid #fcd34d;color:#92400e;font-size:0.78rem;padding:8px 10px;border-radius:7px;margin-bottom:12px">
            <i class="fas fa-shield-alt"></i> <strong>Security Rule:</strong> Never enter raw passwords, API keys, or DB connection strings here. Only track emails, renewal dates, quotas &amp; backup notes.
          </div>
          <form id="cvr-form" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <input type="hidden" name="id" value="${v("id")}">
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Asset Name *</label><input class="cvr-input" name="name" required value="${v("name")}" placeholder="e.g. travanoratravel.com"></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Category</label>
              <select class="cvr-input" name="category">${Object.entries(CAT_META).map(([k, info]) => `<option value="${k}" ${(m.category || "domain") === k ? "selected" : ""}>${info.label}</option>`).join("")}</select>
            </div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Project</label><input class="cvr-input" name="project" value="${v("project", "Global / All Projects")}"></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Provider / Registrar</label><input class="cvr-input" name="provider" value="${v("provider")}"></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Account Email / Username Hint</label><input class="cvr-input" name="accountHint" value="${v("accountHint")}"></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Recovery Hint / 2FA</label><input class="cvr-input" name="recoveryHint" value="${v("recoveryHint")}"></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Expiry / Renewal Date</label><input class="cvr-input" type="date" name="expiryDate" value="${v("expiryDate").slice(0, 10)}"></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Backup Cycle (Days)</label><input class="cvr-input" type="number" min="0" max="365" name="backupCycleDays" value="${v("backupCycleDays", 14)}"></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Storage Used (MB)</label><input class="cvr-input" type="number" min="0" step="0.1" name="storageUsedMB" value="${v("storageUsedMB", 0)}"></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Storage Limit (MB, 0 = N/A)</label><input class="cvr-input" type="number" min="0" step="1" name="storageLimitMB" value="${v("storageLimitMB", 0)}"></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">RDAP Domain (Auto Check)</label><input class="cvr-input" name="rdapDomain" value="${v("rdapDomain")}" placeholder="example.com"></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Console / Dashboard URL</label><input class="cvr-input" type="url" name="consoleUrl" value="${v("consoleUrl")}" placeholder="https://..."></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Plan / Cost Note</label><input class="cvr-input" name="plan" value="${v("plan")}"></div>
            <div><label style="font-size:0.76rem;font-weight:700;color:#475569">Criticality</label>
              <select class="cvr-input" name="criticality">${["critical", "high", "medium", "low"].map(c => `<option value="${c}" ${(m.criticality || "high") === c ? "selected" : ""}>${c.toUpperCase()}</option>`).join("")}</select>
            </div>
            <div style="grid-column:1/-1"><label style="font-size:0.76rem;font-weight:700;color:#475569">Backup Playbook (Steps to prevent data loss)</label><textarea class="cvr-input" rows="3" name="backupGuide">${v("backupGuide")}</textarea></div>
            <div style="grid-column:1/-1"><label style="font-size:0.76rem;font-weight:700;color:#475569">Notes</label><textarea class="cvr-input" rows="2" name="notes">${v("notes")}</textarea></div>
            <div style="grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid #e2e8f0">
              <label style="font-size:0.8rem;display:flex;gap:6px;align-items:center;cursor:pointer">
                <input type="checkbox" name="autoSyncExpiry" ${m.autoSyncExpiry !== false ? "checked" : ""}> Auto-update expiry via RDAP
              </label>
              <div style="display:flex;gap:8px">
                <button type="button" class="cvr-btn cvr-btn-slate" id="cvr-m-cancel">Cancel</button>
                <button type="submit" class="cvr-btn cvr-btn-green"><i class="fas fa-save"></i> Save Asset</button>
              </div>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  function render() {
    const el = document.getElementById(state.containerId);
    if (!el) return;
    injectStyles();
    startTicker();

    const sum = computeSummary(state.assets);
    const list = getFiltered();
    const nx = sum.next;
    const toneStyle = {
      ok: "background:#dcfce7;color:#166534;border:1px solid #86efac;",
      warn: "background:#fef3c7;color:#92400e;border:1px solid #fcd34d;",
      err: "background:#fee2e2;color:#991b1b;border:1px solid #fca5a5;",
      info: "background:#e0f2fe;color:#075985;border:1px solid #7dd3fc;"
    }[state.statusTone] || "";

    el.innerHTML = `
      <div class="cvr-wrap">
        <div class="cvr-hero">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:14px">
            <div>
              <div style="font-size:0.74rem;font-weight:800;letter-spacing:0.8px;color:#7dd3fc;text-transform:uppercase">
                <i class="fas fa-shield-alt"></i> Cloud Storage, Accounts, Domains &amp; Expiry Radar (All 7 Projects)
              </div>
              ${nx ? `
                <div style="font-size:1.05rem;font-weight:800;margin-top:5px">
                  Next Expiring: <span style="color:${nx.daysRemaining <= 7 ? "#fda4af" : "#fde047"}">${esc(nx.name)}</span>
                  <span style="font-size:0.8rem;color:#cbd5e1;font-weight:600">(${esc(nx.label)} • ${esc(nx.project)})</span>
                </div>
                <div class="cvr-countdown-big ${nx.daysRemaining <= 7 ? "cvr-pulse" : ""}" style="color:${nx.daysRemaining <= 7 ? "#fb7185" : nx.daysRemaining <= 30 ? "#fbbf24" : "#4ade80"}" data-cvr-live-cd="${esc(nx.iso)}">
                  ${formatCountdown(nx.msRemaining)}
                </div>
              ` : `
                <div style="font-size:0.95rem;color:#e2e8f0;margin-top:6px">
                  Click <strong>Check Live RDAP</strong> to auto-fetch real domain expiration dates — or click <strong>Set Expiry</strong> on any asset to start real-time countdowns!
                </div>
              `}
              <div style="font-size:0.76rem;color:#cbd5e1;margin-top:4px">
                Last RDAP check: <strong>${state.lastProbeAt ? new Date(state.lastProbeAt).toLocaleString() : "Never"}</strong>
                ${state.firestoreStats ? ` • Live Firestore sample: <strong>${state.firestoreStats.totalDocs} docs (~${state.firestoreStats.totalKB} KB)</strong>` : ""}
              </div>
            </div>
            <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center">
              <button class="cvr-btn cvr-btn-blue" id="cvr-act-rdap" ${state.busy ? "disabled" : ""}><i class="fas fa-sync-alt"></i> ${state.busy ? "Syncing..." : "Sync All Live Data"}</button>
              <button class="cvr-btn cvr-btn-amber" id="cvr-act-fbscan" ${state.busy ? "disabled" : ""}><i class="fas fa-database"></i> Scan Firestore</button>
              <button class="cvr-btn cvr-btn-green" id="cvr-act-fbbackup" ${state.busy ? "disabled" : ""}><i class="fas fa-cloud-download-alt"></i> Backup Firestore JSON</button>
              <button class="cvr-btn cvr-btn-purple" id="cvr-act-add"><i class="fas fa-plus"></i> Add Asset</button>
              ${state.mode === "embedded" ? `<a class="cvr-btn cvr-btn-slate" href="cloud_radar.html" target="_blank"><i class="fas fa-expand"></i> Full View</a>` : ""}
            </div>
          </div>

          <div class="cvr-kpi-grid">
            <div class="cvr-kpi"><div class="num" style="color:#7dd3fc">${sum.total}</div><div class="lbl">Tracked Assets</div></div>
            <div class="cvr-kpi"><div class="num" style="color:${(sum.expired + sum.critical) > 0 ? "#fb7185" : "#4ade80"}">${sum.expired + sum.critical}</div><div class="lbl">Expired / ≤7d</div></div>
            <div class="cvr-kpi"><div class="num" style="color:${sum.warning > 0 ? "#fbbf24" : "#4ade80"}">${sum.warning}</div><div class="lbl">Expiring ≤30d</div></div>
            <div class="cvr-kpi"><div class="num" style="color:${sum.storageAlert > 0 ? "#fdba74" : "#4ade80"}">${sum.storageAlert}</div><div class="lbl">Storage ≥80%</div></div>
            <div class="cvr-kpi"><div class="num" style="color:${sum.backupOverdue > 0 ? "#fb7185" : "#4ade80"}">${sum.backupOverdue}</div><div class="lbl">Backup Overdue</div></div>
            <div class="cvr-kpi"><div class="num" style="color:#cbd5e1">${sum.noDate}</div><div class="lbl">Needs Date</div></div>
          </div>
        </div>

        ${state.statusMsg ? `<div class="cvr-alert-banner" style="${toneStyle}">${esc(state.statusMsg)}</div>` : ""}

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px">
          <div style="display:flex;gap:5px;flex-wrap:wrap">
            <button class="cvr-pill-cat ${state.filterCat === "all" ? "active" : ""}" data-cvr-cat="all">All (${state.assets.length})</button>
            ${Object.entries(CAT_META).map(([k, info]) => `<button class="cvr-pill-cat ${state.filterCat === k ? "active" : ""}" data-cvr-cat="${k}"><i class="fas ${info.icon}"></i> ${info.label}</button>`).join("")}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <input class="cvr-input" id="cvr-search" value="${esc(state.search)}" placeholder="Search domain, email, project..." style="width:200px">
            <button class="cvr-btn cvr-btn-slate cvr-btn-xs" id="cvr-act-alerts" title="Enable Browser Expiry Alerts"><i class="fas fa-bell"></i> Alerts</button>
            <button class="cvr-btn cvr-btn-slate cvr-btn-xs" id="cvr-act-export" title="Export JSON to sync with Main Dashboard"><i class="fas fa-file-export"></i> Sync Export</button>
            <label class="cvr-btn cvr-btn-slate cvr-btn-xs" style="cursor:pointer;margin:0" title="Import JSON exported from Main Dashboard">
              <i class="fas fa-file-import"></i> Sync Import
              <input type="file" id="cvr-act-import" accept=".json" style="display:none">
            </label>
          </div>
        </div>

        <div class="cvr-table-wrap">
          <table class="cvr-table">
            <thead>
              <tr>
                <th>Asset &amp; Project</th>
                <th>Account Hint</th>
                <th>Real-Time Countdown</th>
                <th>Storage Quota</th>
                <th>Backup Shield</th>
                <th style="text-align:right">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${list.map(a => {
                const cm = CAT_META[a.category] || CAT_META.cloud;
                const urg = getUrgency(a);
                const bk = getBackupStatus(a);
                const pct = a.storageLimitMB > 0 ? Math.min(100, Math.round((a.storageUsedMB / a.storageLimitMB) * 100)) : 0;
                const barCol = pct >= 85 ? "#dc2626" : pct >= 70 ? "#d97706" : "#0284c7";
                const open = state.expandedGuideId === a.id;
                const rdap = a.liveStatus?.rdap;
                const ssl = a.liveStatus?.ssl;
                return `
                  <tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:9px">
                        <span style="width:32px;height:32px;border-radius:8px;background:${cm.bg};color:${cm.color};display:inline-flex;align-items:center;justify-content:center;flex-shrink:0"><i class="fas ${cm.icon}"></i></span>
                        <div>
                          <div style="font-weight:700;color:#0f172a">${esc(a.name)}</div>
                          <div style="font-size:0.74rem;color:#64748b">${esc(a.project)} • <span style="color:${cm.color};font-weight:600">${esc(a.provider || cm.label)}</span></div>
                          ${a.plan ? `<div style="font-size:0.71rem;color:#94a3b8">${esc(a.plan)}</div>` : ""}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style="font-family:'DM Mono',monospace;font-size:0.78rem;color:#334155">${esc(a.accountHint || "—")}</div>
                      ${a.recoveryHint ? `<div style="font-size:0.71rem;color:#64748b">Rec: ${esc(a.recoveryHint)}</div>` : ""}
                      <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:3px">
                        ${rdap?.ok ? `<span style="font-size:0.68rem;padding:1px 6px;border-radius:999px;background:#e0f2fe;color:#0369a1;font-weight:700">AUTO RDAP: ${esc(rdap.expiryDate || "OK")}</span>` : ""}
                        ${ssl?.ok ? `<span style="font-size:0.68rem;padding:1px 6px;border-radius:999px;background:${ssl.daysLeft <= 21 ? "#fee2e2" : "#dcfce7"};color:${ssl.daysLeft <= 21 ? "#dc2626" : "#15803d"};font-weight:700">SSL: ${ssl.daysLeft}d</span>` : ""}
                        ${a.liveStatus?.github?.ok ? `<span style="font-size:0.68rem;padding:1px 6px;border-radius:999px;background:#ccfbf1;color:#0f766e;font-weight:700">AUTO GH: ${a.liveStatus.github.repoCount} repos • ${a.liveStatus.github.totalMB} MB</span>` : ""}
                        ${(!a.rdapDomain && a.id !== "fb-slw-portal" && !a.liveStatus?.github?.ok && a.id !== "backup-local-projects") ? `<span style="font-size:0.66rem;padding:1px 6px;border-radius:999px;background:#f1f5f9;color:#64748b;font-weight:600" title="Private cloud quota cannot be read safely from browser without secret API keys">Manual / OAuth</span>` : ""}
                      </div>
                    </td>
                    <td>
                      <div style="display:inline-flex;flex-direction:column;gap:2px;padding:5px 9px;border-radius:8px;background:${urg.bg};border:1px solid ${urg.border}">
                        <span style="font-size:0.66rem;font-weight:800;color:${urg.color};text-transform:uppercase">${esc(urg.label)}</span>
                        ${urg.targetIso
                          ? `<span style="font-family:'DM Mono',monospace;font-size:0.78rem;font-weight:800;color:#0f172a" data-cvr-live-cd="${esc(urg.targetIso)}">${formatCountdown(urg.msDiff)}</span>
                             <span style="font-size:0.68rem;color:#475569">Due: ${esc(a.expiryDate || a.liveStatus?.ssl?.validTo || "")}</span>`
                          : `<button class="cvr-btn cvr-btn-slate cvr-btn-xs" data-cvr-edit="${esc(a.id)}"><i class="fas fa-calendar-plus"></i> Set Expiry</button>`}
                      </div>
                    </td>
                    <td style="min-width:125px">
                      ${a.storageLimitMB > 0
                        ? `<div style="font-family:'DM Mono',monospace;font-size:0.74rem;color:${pct >= 85 ? "#dc2626" : "#334155"};font-weight:700">${formatStorage(a.storageUsedMB)} / ${formatStorage(a.storageLimitMB)} (${pct}%)</div>
                           <div class="cvr-bar"><div style="width:${pct}%;background:${barCol}"></div></div>`
                        : `<span style="font-size:0.75rem;color:#94a3b8">${a.storageUsedMB > 0 ? formatStorage(a.storageUsedMB) : "—"}</span>`}
                    </td>
                    <td>
                      <div style="font-size:0.74rem;font-weight:700;color:${bk.color}">${esc(bk.text)}</div>
                      <button class="cvr-btn cvr-btn-slate cvr-btn-xs" style="margin-top:4px" data-cvr-backedup="${esc(a.id)}"><i class="fas fa-check"></i> Backed Up</button>
                    </td>
                    <td style="text-align:right;white-space:nowrap">
                      <div style="display:inline-flex;gap:4px">
                        ${a.consoleUrl ? `<a class="cvr-btn cvr-btn-blue cvr-btn-xs" href="${esc(a.consoleUrl)}" target="_blank" title="Open Console"><i class="fas fa-external-link-alt"></i></a>` : ""}
                        <button class="cvr-btn cvr-btn-slate cvr-btn-xs" data-cvr-guide="${esc(a.id)}" title="Backup Guide"><i class="fas fa-${open ? "chevron-up" : "book"}"></i></button>
                        <button class="cvr-btn cvr-btn-slate cvr-btn-xs" data-cvr-edit="${esc(a.id)}" title="Edit"><i class="fas fa-edit"></i></button>
                        <button class="cvr-btn cvr-btn-red cvr-btn-xs" data-cvr-del="${esc(a.id)}" title="Delete"><i class="fas fa-trash"></i></button>
                      </div>
                    </td>
                  </tr>
                  ${open ? `
                    <tr style="background:#f8fafc">
                      <td colspan="6" style="padding:12px 14px">
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:0.8rem">
                          <div><strong style="color:#15803d"><i class="fas fa-shield-alt"></i> Backup Playbook:</strong><pre style="white-space:pre-wrap;font-family:inherit;margin:5px 0 0;color:#334155;line-height:1.5">${esc(a.backupGuide || "No guide set yet.")}</pre></div>
                          <div><strong style="color:#0284c7"><i class="fas fa-sticky-note"></i> Notes:</strong><div style="margin-top:5px;color:#475569;line-height:1.5">${esc(a.notes || "—")}</div></div>
                        </div>
                      </td>
                    </tr>
                  ` : ""}
                `;
              }).join("") || `<tr><td colspan="6" style="text-align:center;padding:24px;color:#64748b">No assets match your filter.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
      ${renderModal()}
    `;

    bindEvents();
  }

  function bindEvents() {
    document.getElementById("cvr-act-rdap")?.addEventListener("click", runLiveDomainProbes);
    document.getElementById("cvr-act-fbscan")?.addEventListener("click", scanFirestoreUsage);
    document.getElementById("cvr-act-fbbackup")?.addEventListener("click", backupFirestoreJson);
    document.getElementById("cvr-act-export")?.addEventListener("click", exportRadarSyncJson);
    document.getElementById("cvr-act-alerts")?.addEventListener("click", requestBrowserAlerts);
    document.getElementById("cvr-act-import")?.addEventListener("change", (e) => importRadarSyncFile(e.target.files?.[0]));
    document.getElementById("cvr-act-add")?.addEventListener("click", () => {
      state.editingAsset = { category: "domain", criticality: "high", backupCycleDays: 14, autoSyncExpiry: true };
      render();
    });

    document.querySelectorAll("[data-cvr-cat]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.filterCat = btn.getAttribute("data-cvr-cat");
        render();
      });
    });
    document.getElementById("cvr-search")?.addEventListener("input", (e) => {
      state.search = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const nx = document.getElementById("cvr-search");
      if (nx) { nx.focus(); nx.setSelectionRange(pos, pos); }
    });
    document.querySelectorAll("[data-cvr-guide]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-cvr-guide");
        state.expandedGuideId = state.expandedGuideId === id ? null : id;
        render();
      });
    });
    document.querySelectorAll("[data-cvr-backedup]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const a = state.assets.find(x => x.id === btn.getAttribute("data-cvr-backedup"));
        if (!a) return;
        a.lastBackupAt = new Date().toISOString();
        a.updatedAt = new Date().toISOString();
        await persistToCloudAndLocal();
        setStatus(`✓ Marked "${a.name}" backed up just now!`, "ok");
        render();
      });
    });
    document.querySelectorAll("[data-cvr-edit]").forEach(btn => {
      btn.addEventListener("click", () => {
        const found = state.assets.find(x => x.id === btn.getAttribute("data-cvr-edit"));
        if (found) { state.editingAsset = { ...found }; render(); }
      });
    });
    document.querySelectorAll("[data-cvr-del]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-cvr-del");
        const found = state.assets.find(x => x.id === id);
        if (!confirm(`Remove "${found?.name || id}" from Cloud & Expiry Radar?`)) return;
        state.assets = state.assets.filter(x => x.id !== id);
        await persistToCloudAndLocal();
        setStatus(`Removed "${found?.name || id}".`, "info");
        render();
      });
    });

    const closeModal = () => { state.editingAsset = null; render(); };
    document.getElementById("cvr-m-close")?.addEventListener("click", closeModal);
    document.getElementById("cvr-m-cancel")?.addEventListener("click", closeModal);
    document.getElementById("cvr-modal-bg")?.addEventListener("click", (e) => {
      if (e.target.id === "cvr-modal-bg") closeModal();
    });
    document.getElementById("cvr-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const id = String(fd.get("id") || "").trim() || `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = state.assets.find(x => x.id === id) || {};
      const item = {
        ...existing,
        id,
        name: sanitizePotentialSecret(fd.get("name")),
        category: String(fd.get("category") || "cloud"),
        project: sanitizePotentialSecret(fd.get("project")),
        provider: sanitizePotentialSecret(fd.get("provider")),
        accountHint: sanitizePotentialSecret(fd.get("accountHint")),
        recoveryHint: sanitizePotentialSecret(fd.get("recoveryHint")),
        expiryDate: String(fd.get("expiryDate") || "").trim(),
        backupCycleDays: Number(fd.get("backupCycleDays")) || 0,
        storageUsedMB: Math.max(0, Number(fd.get("storageUsedMB")) || 0),
        storageLimitMB: Math.max(0, Number(fd.get("storageLimitMB")) || 0),
        rdapDomain: String(fd.get("rdapDomain") || "").trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0],
        consoleUrl: /^https?:\/\//i.test(String(fd.get("consoleUrl") || "").trim()) ? String(fd.get("consoleUrl")).trim() : "",
        plan: sanitizePotentialSecret(fd.get("plan")),
        criticality: String(fd.get("criticality") || "high"),
        backupGuide: sanitizePotentialSecret(fd.get("backupGuide")),
        notes: sanitizePotentialSecret(fd.get("notes")),
        autoSyncExpiry: Boolean(fd.get("autoSyncExpiry")),
        updatedAt: new Date().toISOString()
      };
      const idx = state.assets.findIndex(x => x.id === id);
      if (idx >= 0) state.assets[idx] = item;
      else state.assets.push(item);
      state.editingAsset = null;
      await persistToCloudAndLocal();
      setStatus(`✓ Saved "${item.name}"!`, "ok");
      render();
    });
  }

  function init({ containerId, firestoreDb, mode = "embedded" }) {
    state.containerId = containerId;
    state.db = firestoreDb || null;
    state.mode = mode;

    const cached = loadLocalCache();
    if (cached && cached.assets.length) {
      state.assets = cached.assets;
      state.lastProbeAt = cached.lastProbeAt || "";
      state.updatedAt = cached.updatedAt || "";
    } else {
      state.assets = getDefaultSeedAssets();
      saveLocalCache();
    }

    render();

    let autoTriggered = false;
    function maybeAutoSync() {
      if (autoTriggered || state.busy) return;
      const lastMs = state.lastProbeAt ? new Date(state.lastProbeAt).getTime() : 0;
      const stale = !lastMs || (Date.now() - lastMs) > 6 * 3600 * 1000;
      const hasMissingDates = state.assets.some(a => a.rdapDomain && !a.expiryDate);
      const hasMissingGh = state.assets.some(a => a.category === "hosting" && /github/i.test(a.provider || "") && !a.storageUsedMB);
      if (stale || hasMissingDates || hasMissingGh) {
        autoTriggered = true;
        runLiveAllSync({ silent: false });
      }
    }

    if (state.db) {
      state.db.collection(FIRESTORE_COLLECTION).doc(FIRESTORE_DOC).onSnapshot((doc) => {
        if (doc.exists) {
          const data = doc.data() || {};
          if (Array.isArray(data.assets) && data.assets.length > 0) {
            state.assets = data.assets;
            state.lastProbeAt = data.lastProbeAt || state.lastProbeAt;
            state.updatedAt = data.updatedAt || state.updatedAt;
            saveLocalCache();
            checkAndNotifyUrgent();
            render();
            maybeAutoSync();
          }
        } else {
          persistToCloudAndLocal().then(() => maybeAutoSync());
        }
      }, (err) => {
        console.warn("Cloud Radar Firestore listen warning:", err);
        maybeAutoSync();
      });
    } else {
      maybeAutoSync();
    }
  }

  window.BPCloudVaultRadar = {
    init,
    render,
    getSummary: () => computeSummary(state.assets),
    exportRadarSyncJson
  };
})();
