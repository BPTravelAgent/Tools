# TravaNora Travel — Dedicated INQ Hub & Google Apps Script Setup Guide

This guide sets up the **completely separate** Google Drive folder, **Master Costing Index Sheet**, and **Google Apps Script Web App** under **`travanoratravel@gmail.com`**, plus **Firestore Security Rules** so only **Admin** and explicitly approved staff can access TravaNora quotations.

---

## Part 1: Set Up Google Apps Script (`travanoratravel@gmail.com`)

1. **Sign in to Google:**
   - Open Chrome with the Google account **`travanoratravel@gmail.com`**.
   - Go to **https://script.google.com**

2. **Create a new Apps Script project:**
   - Click **New project**.
   - Click **Untitled project** (top left) and rename it to **`TravaNora Costing Sync`**.

3. **Paste the TravaNora script:**
   - Open [google_apps_script_travanora.js](file:///G:/01%20My%20Projects/02_BPTravel_Tools/google_apps_script_travanora.js) from this project.
   - Select **all** code (`Ctrl+A`), copy (`Ctrl+C`), and replace everything inside `Code.gs` in Apps Script (`Ctrl+V`).
   - *(Optional Security)*: If you want extra lock security, put a strong password inside `SHARED_SECRET: "your-secret-here"` (leave `""` if not needed).
   - Click **Save** (`Ctrl+S`).

4. **Enable Drive API Service (IMPORTANT!):**
   - On the left menu, click **`Services +`**.
   - Select **Drive API**.
   - Keep Version as `v2` (or `v3` — the script supports both) and Identifier as **`Drive`**.
   - Click **Add**.

5. **Authorize Permissions & Auto-Create Folder + Master Index Sheet:**
   - In the top toolbar dropdown (next to `Debug`), select **`authorizePermissions`**.
   - Click **Run**.
   - When the popup appears:
     - Click **Review permissions** -> select **`travanoratravel@gmail.com`**.
     - If Google says *"Google hasn't verified this app"*, click **Advanced** -> **Go to TravaNora Costing Sync (unsafe)** -> **Allow**.
   - Check the **Execution Log** at the bottom — you will see:
     - Your new Google Drive folder URL: **`TravaNora Travel Costings`**
     - Your new Master Tracking Sheet URL: **`TravaNora - Master Costing Index`**

6. **Deploy as a Web App:**
   - Click **Deploy** (top right) -> **New deployment**.
   - Click the gear icon next to *Select type* -> choose **Web app**.
   - **Description:** `TravaNora Costing Engine v5.0`
   - **Execute as:** **`Me (travanoratravel@gmail.com)`**
   - **Who has access:** **`Anyone`**
   - Click **Deploy**.
   - Copy the **Web app URL** (looks like `https://script.google.com/macros/s/AKfycb.../exec`).

> **Note:** Whenever you edit `Code.gs` later, go to **Deploy -> Manage deployments -> Edit (pencil icon) -> Version: New version -> Deploy** (so the URL stays the same!).

---

## Part 2: Connect It in Admin Dashboard & Assign Access

1. Open BP Travel Tools and log in as **`admin`**.
2. Open **Admin Dashboard** (`admin_dashboard.html`).
3. Scroll to **TravaNora Travel INQ Hub & Access Control**:
   - Paste your copied **Web App URL** (`.../exec`).
   - Confirm **Drive Folder Name** is `TravaNora Travel Costings`.
   - If you set `SHARED_SECRET` in `Code.gs`, enter the exact same value in **Optional Secret Token**.
   - Click **Save TravaNora Settings**.
   - Click **Test Connection** — it should show **Online (`v5.0-travanora`)**.
   - Click **Open Master Index** to open & bookmark the auto-maintained **`TravaNora - Master Costing Index`** Google Sheet.
4. Under **Staff Who Can Access TravaNora INQ Hub**:
   - **`admin`** is always enabled and locked.
   - Tick or untick any staff user (e.g., `samadhi`) to grant or revoke access immediately.
   - Changes sync live to Firestore (`slw_settings/travanora_config`). Any user whose access is removed is instantly blocked from TravaNora INQ Hub.

---

## Part 3: Firebase Firestore Security Rules (True Server-Side Protection)

Go to **Firebase Console -> `sun-leisure-world-portal` -> Firestore Database -> Rules** and merge these rules so unauthorized users **cannot** read or write TravaNora data even via browser DevTools:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function signedIn() {
      return request.auth != null && request.auth.token.email != null;
    }

    function currentUsername() {
      return request.auth.token.email.split('@')[0];
    }

    function isAdmin() {
      return signedIn() && request.auth.token.email == 'admin@bptravelagent.local';
    }

    function canAccessTravaNora() {
      return isAdmin() || (
        signedIn() &&
        currentUsername() in get(/databases/$(database)/documents/slw_settings/travanora_config).data.allowedUsers
      );
    }

    // TravaNora Public Config (allowedUsers check only):
    // ONLY Admin can edit allowedUsers, Gmail, or Drive folder!
    match /slw_settings/travanora_config {
      allow read: if signedIn();
      allow write: if isAdmin();
    }

    // TravaNora Private Endpoint Secrets (Apps Script URL & optional secretToken):
    // Hidden even from unauthorized signed-in staff!
    match /slw_settings/travanora_secrets {
      allow read: if canAccessTravaNora();
      allow write: if isAdmin();
    }

    // TravaNora INQ Index: ONLY Admin & approved users
    match /slw_settings/travanora_quotation_index {
      allow read, write: if canAccessTravaNora();
    }

    // TravaNora INQ Documents: ONLY Admin & approved users
    match /travanora_quotations/{docId} {
      allow read, write: if canAccessTravaNora();
    }

    // (Keep your existing rules for slw_quotations, slw_settings, etc. below!)
  }
}
```

> **Tip:** Before pasting, make sure you keep your existing rules for `slw_quotations`, `slw_credentials`, `slw_activity_logs`, etc. intact inside the same `match /databases/{database}/documents` block.

---

## Architecture Summary (Zero Cross-Contamination)

| Feature | BP Travel / Sun Leisure World | TravaNora Travel |
|---|---|---|
| Firestore Collection | `slw_quotations` | `travanora_quotations` |
| Firestore Index Doc | `slw_settings/quotation_index` | `slw_settings/travanora_quotation_index` |
| LocalStorage Prefix | `SLW_INQ_DOC_` | `TRAVANORA_INQ_DOC_` |
| LocalStorage Index | `SLW_INQ_QUOTATION_INDEX` | `TRAVANORA_INQ_QUOTATION_INDEX` |
| Sheet Registry Key | `SLW_GOOGLE_SHEET_REGISTRY` | `TRAVANORA_GOOGLE_SHEET_REGISTRY` |
| Default INQ Prefix | `INQ-` | `TN-` |
| Google Account | BP Travel / SLW Gmail | **`travanoratravel@gmail.com`** |
| Google Drive Folder | `BP Travel Costings` | **`TravaNora Travel Costings`** |
| Master Tracking Sheet | — | **`TravaNora - Master Costing Index`** |
| Itinerary Builder | `archives/Itinerary_Builder_App New.html` | `TravaNora/index.html` |
| Access Control | Standard portal users | **Admin-only whitelist (`allowedUsers`)** |
