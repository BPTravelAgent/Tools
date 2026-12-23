/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * TRAVANORA TRAVEL — DEDICATED GOOGLE SHEETS & DRIVE SYNC ENGINE (v5.0)
 * Google Account : travanoratravel@gmail.com
 * Drive Folder   : TravaNora Travel Costings
 * Master Index   : TravaNora - Master Costing Index (auto-created & auto-updated)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * Capabilities:
 *  1. Converts Tour Costing Excel (.xlsx) files into native Google Sheets inside
 *     the "TravaNora Travel Costings" folder in travanoratravel@gmail.com's Drive.
 *  2. Auto-maintains a "TravaNora - Master Costing Index" Google Sheet logging
 *     every saved INQ, Client, Title, Pax, Rates (3★ / Mix / 4★), Direct Sheet
 *     Link, Last Updated time, and Staff member.
 *  3. Smart Per-Option Delta Sync ("smart_delta") — skips unchanged options,
 *     recreates manually deleted tabs, adds "Updated - <Option>" for changes.
 *  4. Live Sheet Tab Inspection (action === "inspect_sheet").
 *  5. 2-Way Sheet Data Reader (action === "read_sheet_data") for pulling manual
 *     Google Sheet edits back into Tour Costing & AI Learning Engine.
 *  6. Safe Delete (action === "delete_sheet") — moves matched sheet to Trash.
 *  7. Optional Shared Secret protection (set SHARED_SECRET below and paste the
 *     exact same value into Admin Dashboard -> TravaNora INQ Hub Settings).
 *
 * ONE-TIME SETUP (inside travanoratravel@gmail.com):
 *  1. Open https://script.google.com while signed in to travanoratravel@gmail.com
 *  2. Click "New project" -> name it "TravaNora Costing Sync"
 *  3. Paste this ENTIRE file into Code.gs and click Save (Ctrl+S)
 *  4. Left sidebar -> Services (+) -> Add "Drive API" (Version v2 or v3)
 *  5. Top dropdown -> select "authorizePermissions" -> click "Run"
 *     -> Review permissions -> Allow
 *  6. Click Deploy -> New deployment -> Type: Web app
 *     - Description: TravaNora Costing Engine v5.0
 *     - Execute as: Me (travanoratravel@gmail.com)
 *     - Who has access: Anyone
 *  7. Copy the Web App URL (ending in /exec)
 *  8. Paste it in BP Travel Tools -> Admin Dashboard -> TravaNora INQ Hub Settings
 */

var TRAVANORA_CONFIG = {
  ACCOUNT_EMAIL: "travanoratravel@gmail.com",
  DEFAULT_FOLDER_NAME: "TravaNora Travel Costings",
  MASTER_INDEX_SHEET_NAME: "TravaNora - Master Costing Index",
  MASTER_INDEX_TAB_NAME: "Costing Index",
  // Optional extra security: leave "" for no secret, OR put a strong password here
  // and enter the EXACT same value in Admin Dashboard -> TravaNora Secret Token.
  SHARED_SECRET: ""
};

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);

    // Optional Shared Secret verification
    if (TRAVANORA_CONFIG.SHARED_SECRET && String(TRAVANORA_CONFIG.SHARED_SECRET).trim() !== "") {
      var providedSecret = String(payload.secret || "").trim();
      if (providedSecret !== String(TRAVANORA_CONFIG.SHARED_SECRET).trim()) {
        return jsonOut({
          success: false,
          error: "Unauthorized: Invalid TravaNora Apps Script secret token."
        });
      }
    }

    var action = payload.action || "sync";
    var fileName = String(
      payload.fileName ||
      ("TravaNora Costing - " + Utilities.formatDate(new Date(), "GMT+5:30", "yyyy-MM-dd HH:mm"))
    ).trim();
    var folderName = String(payload.folderName || TRAVANORA_CONFIG.DEFAULT_FOLDER_NAME).trim() || TRAVANORA_CONFIG.DEFAULT_FOLDER_NAME;
    var inqRef = payload.inq ? String(payload.inq).trim() : extractInqFromFileName(fileName);
    var existingSheetId = payload.sheetId || extractSpreadsheetId(payload.sheetUrl);

    // ── ACTION 1: Lightweight live tab inspection ──
    if (action === "inspect_sheet") {
      var inspFolder = getFolderIfExists(folderName);
      var inspMatch = resolveTargetSpreadsheet(inspFolder, existingSheetId, fileName, inqRef);
      if (!inspMatch.spreadsheet) {
        return jsonOut({
          success: true,
          exists: false,
          fileId: null,
          sheetUrl: null,
          matchedBy: null,
          tabs: []
        });
      }
      var inspSs = inspMatch.spreadsheet;
      var inspSheets = inspSs.getSheets();
      var liveTabs = [];
      for (var t = 0; t < inspSheets.length; t++) {
        liveTabs.push({
          tabName: inspSheets[t].getName(),
          gid: inspSheets[t].getSheetId()
        });
      }
      return jsonOut({
        success: true,
        exists: true,
        fileId: inspSs.getId(),
        sheetUrl: String(inspSs.getUrl()).split("#")[0],
        matchedBy: inspMatch.matchedBy,
        tabs: liveTabs
      });
    }

    // ── ACTION 2: Ensure & return the Master Costing Index Sheet URL ──
    if (action === "get_master_index") {
      var idxFolder = getOrCreateFolder(folderName);
      var idxInfo = getOrCreateMasterIndexSheet(idxFolder);
      return jsonOut({
        success: true,
        masterIndexUrl: idxInfo.url,
        masterIndexId: idxInfo.id,
        folderUrl: idxFolder.getUrl(),
        folderName: folderName
      });
    }

    // ── ACTION 3: Full 2-Way Sync Reader (display, raw, formulas, hidden Col Z meta) ──
    if (action === "read_sheet_data") {
      var readFolder = getFolderIfExists(folderName);
      var readMatch = resolveTargetSpreadsheet(readFolder, existingSheetId, fileName, inqRef);
      if (!readMatch.spreadsheet) {
        return jsonOut({
          success: false,
          exists: false,
          error: "Google Sheet could not be found in Drive folder '" + folderName + "' for " + (inqRef || fileName)
        });
      }
      var readSs = readMatch.spreadsheet;
      var allSheets = readSs.getSheets();
      var targetGids = Array.isArray(payload.targetGids) ? payload.targetGids : null;
      var tabsPayload = [];

      for (var shIdx = 0; shIdx < allSheets.length; shIdx++) {
        var sh = allSheets[shIdx];
        var shGid = sh.getSheetId();
        if (targetGids && targetGids.length > 0 && targetGids.indexOf(shGid) === -1) {
          continue;
        }
        var lastR = sh.getLastRow();
        var lastC = Math.min(26, Math.max(10, sh.getLastColumn()));
        var rowsOut = [];

        if (lastR >= 1 && lastC >= 3) {
          var range = sh.getRange(1, 1, lastR, lastC);
          var dispGrid = range.getDisplayValues();
          var rawGrid = range.getValues();
          var formGrid = range.getFormulas();

          for (var r = 0; r < lastR; r++) {
            var dispRow = dispGrid[r];
            var rawRow = rawGrid[r];
            var formRow = formGrid[r];
            var hasAny = false;
            var maxUsedCol = 0;
            for (var c = 0; c < dispRow.length; c++) {
              if (c === 25) continue; // Separate Col Z metadata
              if (dispRow[c] !== "" || formRow[c] !== "") {
                hasAny = true;
                maxUsedCol = c + 1;
              }
            }
            var metaObj = null;
            if (lastC >= 26 && rawRow[25]) {
              var metaStr = String(rawRow[25]).trim();
              if (metaStr.indexOf("{") === 0) {
                try { metaObj = JSON.parse(metaStr); } catch (eMeta) {}
              }
            }
            if (!hasAny && !metaObj) continue;

            var compactDisp = {};
            var compactRaw = {};
            var compactForm = {};
            for (var colIdx = 0; colIdx < Math.min(maxUsedCol, 25); colIdx++) {
              var colNum = colIdx + 1;
              if (dispRow[colIdx] !== "") compactDisp[colNum] = dispRow[colIdx];
              if (rawRow[colIdx] !== "" && rawRow[colIdx] !== null) {
                compactRaw[colNum] = (rawRow[colIdx] instanceof Date) ? dispRow[colIdx] : rawRow[colIdx];
              }
              if (formRow[colIdx] !== "") compactForm[colNum] = formRow[colIdx];
            }
            rowsOut.push({
              r: r + 1,
              d: compactDisp,
              v: compactRaw,
              f: compactForm,
              m: metaObj
            });
          }
        }

        tabsPayload.push({
          tabName: sh.getName(),
          gid: shGid,
          rows: rowsOut
        });
      }

      return jsonOut({
        success: true,
        exists: true,
        fileId: readSs.getId(),
        fileName: readSs.getName(),
        sheetUrl: String(readSs.getUrl()).split("#")[0],
        matchedBy: readMatch.matchedBy,
        tabs: tabsPayload
      });
    }

    // ── ACTION 4: Safe Deletion (moves only matched sheet to Trash) ──
    if (action === "delete_sheet") {
      var delFile = null;
      var matchedDelBy = null;
      if (existingSheetId) {
        try {
          var byIdFile = DriveApp.getFileById(existingSheetId);
          if (byIdFile) {
            delFile = byIdFile;
            matchedDelBy = "sheetId";
          }
        } catch (errDelId) {
          delFile = null;
        }
      }
      if (!delFile && fileName) {
        var delFolder = getFolderIfExists(folderName);
        if (delFolder) {
          var targetDelNorm = String(fileName).trim().toLowerCase();
          var delFiles = delFolder.getFilesByType(MimeType.GOOGLE_SHEETS);
          while (delFiles.hasNext()) {
            var candidateDel = delFiles.next();
            if (candidateDel.isTrashed()) continue;
            if (String(candidateDel.getName() || "").trim().toLowerCase() === targetDelNorm) {
              delFile = candidateDel;
              matchedDelBy = "exactFileName";
              break;
            }
          }
        }
      }
      if (!delFile) {
        return jsonOut({
          success: true,
          trashed: false,
          alreadyGone: true,
          message: "Google Sheet was already deleted or not found."
        });
      }
      var delName = delFile.getName();
      var delId = delFile.getId();
      if (!delFile.isTrashed()) {
        delFile.setTrashed(true);
      }
      return jsonOut({
        success: true,
        trashed: true,
        fileId: delId,
        fileName: delName,
        matchedBy: matchedDelBy
      });
    }

    // ── ACTION 5: Sync / Create Costing Google Sheet ──
    var base64 = payload.base64;
    if (!base64) {
      throw new Error("Missing Excel base64 payload.");
    }
    var updateMode = payload.updateMode || "append_new_tab";
    var sheetDirectives = Array.isArray(payload.sheetDirectives) ? payload.sheetDirectives : null;
    var legacyCheckExistingTabs = Boolean(payload.legacyCheckExistingTabs);
    var masterIndexMeta = payload.masterIndexMeta || {};

    // 1. Locate or create TravaNora destination folder
    var folder = getOrCreateFolder(folderName);

    // 2. Decode Excel buffer
    var decodedBytes = Utilities.base64Decode(base64);
    var excelBlob = Utilities.newBlob(
      decodedBytes,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      fileName
    );

    // 3. Locate existing spreadsheet inside TravaNora folder
    var matchResult = resolveTargetSpreadsheet(folder, existingSheetId, fileName, inqRef);
    var targetSpreadsheet = matchResult.spreadsheet;
    var matchedBy = matchResult.matchedBy;

    // 4. Convert .xlsx to native Google Sheet using Advanced Drive API
    var newSheetFile;
    if (typeof Drive !== "undefined" && Drive.Files && Drive.Files.insert) {
      newSheetFile = Drive.Files.insert({
        title: (targetSpreadsheet ? "TEMP_" : "") + fileName,
        mimeType: "application/vnd.google-apps.spreadsheet",
        parents: [{ id: folder.getId() }]
      }, excelBlob, { convert: true });
    } else if (typeof Drive !== "undefined" && Drive.Files && Drive.Files.create) {
      newSheetFile = Drive.Files.create({
        name: (targetSpreadsheet ? "TEMP_" : "") + fileName,
        mimeType: "application/vnd.google-apps.spreadsheet",
        parents: [folder.getId()]
      }, excelBlob);
    } else {
      throw new Error("Drive API Service is not enabled! In script.google.com, click Services (+) -> Drive API -> Add, then redeploy as New version.");
    }

    // 5. Update existing spreadsheet in place (smart_delta / replace_all / append)
    if (targetSpreadsheet) {
      var tempSpreadsheet = SpreadsheetApp.openById(newSheetFile.id);
      var newSheets = tempSpreadsheet.getSheets();
      var existingSheetsBefore = targetSpreadsheet.getSheets();
      var addedTabNames = [];
      var syncedTabs = [];
      var firstAddedSheet = null;
      var focusSheet = null;

      if (updateMode === "replace_all") {
        var oldSheets = targetSpreadsheet.getSheets();
        for (var o = 0; o < oldSheets.length; o++) {
          try {
            oldSheets[o].setName("__old_" + o + "_" + Utilities.getUuid().substring(0, 5));
          } catch (errOld) {}
        }
        for (var n = 0; n < newSheets.length; n++) {
          var srcRep = newSheets[n];
          var dirRep = (sheetDirectives && sheetDirectives[n]) ? sheetDirectives[n] : null;
          var copiedRep = srcRep.copyTo(targetSpreadsheet);
          var repName = getUniqueSheetName(targetSpreadsheet, (dirRep && dirRep.desiredTabName) ? dirRep.desiredTabName : srcRep.getName());
          copiedRep.setName(repName);
          if (!firstAddedSheet) firstAddedSheet = copiedRep;
          focusSheet = copiedRep;
          addedTabNames.push(repName);
          syncedTabs.push({
            index: n,
            optionId: dirRep ? dirRep.optionId : null,
            tabName: repName,
            gid: copiedRep.getSheetId(),
            skippedExisting: false
          });
        }
        for (var d = 0; d < oldSheets.length; d++) {
          try {
            targetSpreadsheet.deleteSheet(oldSheets[d]);
          } catch (errDel) {}
        }
      } else if (updateMode === "smart_delta" || sheetDirectives) {
        for (var sIdx = 0; sIdx < newSheets.length; sIdx++) {
          var srcDelta = newSheets[sIdx];
          var dir = (sheetDirectives && sheetDirectives[sIdx]) ? sheetDirectives[sIdx] : null;
          var dirMode = (dir && dir.mode) ? String(dir.mode) : "new";

          if (legacyCheckExistingTabs && dirMode !== "modified") {
            var matchedExistingTab = findMatchingExistingSheetTab(
              existingSheetsBefore,
              [dir ? dir.packageName : "", dir ? dir.desiredTabName : "", srcDelta.getName()],
              sIdx === 0 && newSheets.length > 1 && existingSheetsBefore.length === 1
            );
            if (matchedExistingTab) {
              if (!focusSheet) focusSheet = matchedExistingTab;
              syncedTabs.push({
                index: sIdx,
                optionId: dir ? dir.optionId : null,
                tabName: matchedExistingTab.getName(),
                gid: matchedExistingTab.getSheetId(),
                skippedExisting: true
              });
              continue;
            }
          }

          var rawDesired = (dir && dir.desiredTabName)
            ? String(dir.desiredTabName).trim()
            : String(srcDelta.getName() || ("Option " + (sIdx + 1))).trim();
          var finalDeltaTabName = getUniqueSheetName(targetSpreadsheet, rawDesired);
          var copiedDelta = srcDelta.copyTo(targetSpreadsheet);
          copiedDelta.setName(finalDeltaTabName);
          if (!firstAddedSheet) firstAddedSheet = copiedDelta;
          focusSheet = copiedDelta;
          addedTabNames.push(finalDeltaTabName);
          syncedTabs.push({
            index: sIdx,
            optionId: dir ? dir.optionId : null,
            tabName: finalDeltaTabName,
            gid: copiedDelta.getSheetId(),
            skippedExisting: false
          });
        }
      } else {
        for (var k = 0; k < newSheets.length; k++) {
          var srcSheet = newSheets[k];
          var desiredBaseName = (newSheets.length === 1)
            ? "New"
            : ("New - " + String(srcSheet.getName() || ("Option " + (k + 1)))).trim();
          var targetTabName = getUniqueSheetName(targetSpreadsheet, desiredBaseName);
          var copiedSheet = srcSheet.copyTo(targetSpreadsheet);
          copiedSheet.setName(targetTabName);
          if (!firstAddedSheet) firstAddedSheet = copiedSheet;
          focusSheet = copiedSheet;
          addedTabNames.push(targetTabName);
          syncedTabs.push({
            index: k,
            optionId: null,
            tabName: targetTabName,
            gid: copiedSheet.getSheetId(),
            skippedExisting: false
          });
        }
      }

      var sheetToActivate = firstAddedSheet || focusSheet;
      if (sheetToActivate) {
        try {
          targetSpreadsheet.setActiveSheet(sheetToActivate);
        } catch (errAct) {}
      }

      if (fileName) {
        try {
          targetSpreadsheet.rename(fileName);
        } catch (errRen) {}
      }

      try {
        DriveApp.getFileById(newSheetFile.id).setTrashed(true);
      } catch (errTrash) {}

      var baseUrl = String(targetSpreadsheet.getUrl()).split("#")[0];
      var directTabUrl = sheetToActivate ? (baseUrl + "#gid=" + sheetToActivate.getSheetId()) : baseUrl;

      var masterIdxUrlUpd = null;
      try {
        masterIdxUrlUpd = upsertMasterIndexRow(folder, {
          inq: inqRef || fileName,
          fileName: fileName,
          clientName: masterIndexMeta.clientName || "",
          title: masterIndexMeta.title || payload.title || "",
          paxText: masterIndexMeta.paxText || "",
          travelPeriod: masterIndexMeta.travelPeriod || "",
          rate3: masterIndexMeta.rate3 || "",
          rateMix: masterIndexMeta.rateMix || "",
          rate4: masterIndexMeta.rate4 || "",
          tabsCount: targetSpreadsheet.getSheets().length,
          status: "Updated",
          sheetUrl: baseUrl,
          updatedBy: masterIndexMeta.updatedBy || ""
        });
      } catch (errIdxUpd) {}

      return jsonOut({
        success: true,
        sheetUrl: baseUrl,
        tabUrl: directTabUrl,
        fileId: targetSpreadsheet.getId(),
        isUpdated: true,
        updateMode: updateMode,
        matchedBy: matchedBy,
        addedTabNames: addedTabNames,
        syncedTabs: syncedTabs,
        fileName: fileName,
        folderUrl: folder.getUrl(),
        masterIndexUrl: masterIdxUrlUpd
      });
    }

    // 6. Brand new Google Sheet created inside "TravaNora Travel Costings"
    var sheetId = newSheetFile.id;
    var sheetUrl = "https://docs.google.com/spreadsheets/d/" + sheetId + "/edit";
    var initialTabUrl = sheetUrl;
    var initialSyncedTabs = [];

    try {
      var createdSs = SpreadsheetApp.openById(sheetId);
      var createdSheets = createdSs.getSheets();
      for (var cIdx = 0; cIdx < createdSheets.length; cIdx++) {
        var cSheet = createdSheets[cIdx];
        var cDir = (sheetDirectives && sheetDirectives[cIdx]) ? sheetDirectives[cIdx] : null;
        if (cDir && cDir.desiredTabName) {
          var fullCleanName = String(cDir.desiredTabName).replace(/[\\/?*\[\]:]/g, "-").trim();
          if (fullCleanName.length > 90) fullCleanName = fullCleanName.substring(0, 90).trim();
          if (fullCleanName && cSheet.getName() !== fullCleanName && !createdSs.getSheetByName(fullCleanName)) {
            try { cSheet.setName(fullCleanName); } catch (eRenInit) {}
          }
        }
        initialSyncedTabs.push({
          index: cIdx,
          optionId: cDir ? cDir.optionId : null,
          tabName: cSheet.getName(),
          gid: cSheet.getSheetId(),
          skippedExisting: false
        });
      }
      if (createdSheets.length > 0) {
        initialTabUrl = sheetUrl + "#gid=" + createdSheets[0].getSheetId();
      }
    } catch (errInitMeta) {}

    var masterIdxUrlNew = null;
    try {
      masterIdxUrlNew = upsertMasterIndexRow(folder, {
        inq: inqRef || fileName,
        fileName: fileName,
        clientName: masterIndexMeta.clientName || "",
        title: masterIndexMeta.title || payload.title || "",
        paxText: masterIndexMeta.paxText || "",
        travelPeriod: masterIndexMeta.travelPeriod || "",
        rate3: masterIndexMeta.rate3 || "",
        rateMix: masterIndexMeta.rateMix || "",
        rate4: masterIndexMeta.rate4 || "",
        tabsCount: initialSyncedTabs.length || 1,
        status: "Created",
        sheetUrl: sheetUrl,
        updatedBy: masterIndexMeta.updatedBy || ""
      });
    } catch (errIdxNew) {}

    return jsonOut({
      success: true,
      sheetUrl: sheetUrl,
      tabUrl: initialTabUrl,
      fileId: sheetId,
      isUpdated: false,
      syncedTabs: initialSyncedTabs,
      folderUrl: folder.getUrl(),
      fileName: fileName,
      masterIndexUrl: masterIdxUrlNew
    });

  } catch (error) {
    var errStr = error ? error.toString() : "Unknown error";
    if (errStr.indexOf("auth/spreadsheets") !== -1 || errStr.indexOf("SpreadsheetApp.openById") !== -1) {
      errStr = "Apps Script Permission Required: Open script.google.com (signed into travanoratravel@gmail.com), run 'authorizePermissions', click Allow, then Deploy -> Manage deployments -> Edit -> New version -> Deploy. (" + errStr + ")";
    }
    return jsonOut({
      success: false,
      error: errStr
    });
  }
}

// ── MASTER COSTING INDEX SHEET (auto-created inside TravaNora Drive folder) ──
function getOrCreateMasterIndexSheet(folder) {
  var targetName = TRAVANORA_CONFIG.MASTER_INDEX_SHEET_NAME;
  var files = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
  while (files.hasNext()) {
    var f = files.next();
    if (!f.isTrashed() && f.getName() === targetName) {
      var existingSs = SpreadsheetApp.openById(f.getId());
      return {
        spreadsheet: existingSs,
        id: f.getId(),
        url: String(existingSs.getUrl()).split("#")[0]
      };
    }
  }

  var ss = SpreadsheetApp.create(targetName);
  var sh = ss.getSheets()[0];
  sh.setName(TRAVANORA_CONFIG.MASTER_INDEX_TAB_NAME);

  var headers = [
    "INQ #",
    "Client Name",
    "Package Title",
    "Pax",
    "Travel Period",
    "3★ Rate (LKR)",
    "Mix Rate (LKR)",
    "4★ Rate (LKR)",
    "Tabs",
    "Status",
    "Last Updated (IST)",
    "Updated By",
    "Google Sheet Link"
  ];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  sh.getRange(1, 1, 1, headers.length)
    .setBackground("#4c0b73")
    .setFontColor("#ffffff")
    .setFontWeight("bold")
    .setVerticalAlignment("middle");
  sh.setRowHeight(1, 32);
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 120);
  sh.setColumnWidth(2, 180);
  sh.setColumnWidth(3, 250);
  sh.setColumnWidth(4, 80);
  sh.setColumnWidth(5, 110);
  sh.setColumnWidth(6, 120);
  sh.setColumnWidth(7, 120);
  sh.setColumnWidth(8, 120);
  sh.setColumnWidth(9, 60);
  sh.setColumnWidth(10, 90);
  sh.setColumnWidth(11, 160);
  sh.setColumnWidth(12, 110);
  sh.setColumnWidth(13, 300);

  // Move into TravaNora folder
  var createdFile = DriveApp.getFileById(ss.getId());
  createdFile.moveTo(folder);

  return {
    spreadsheet: ss,
    id: ss.getId(),
    url: String(ss.getUrl()).split("#")[0]
  };
}

function upsertMasterIndexRow(folder, entry) {
  var info = getOrCreateMasterIndexSheet(folder);
  var ss = info.spreadsheet;
  var sh = ss.getSheetByName(TRAVANORA_CONFIG.MASTER_INDEX_TAB_NAME) || ss.getSheets()[0];
  var inqKey = String(entry.inq || "").trim();
  if (!inqKey) return info.url;

  var timestamp = Utilities.formatDate(new Date(), "GMT+5:30", "yyyy-MM-dd HH:mm");
  var rowValues = [
    inqKey,
    entry.clientName || "-",
    entry.title || entry.fileName || "-",
    entry.paxText || "-",
    entry.travelPeriod || "-",
    entry.rate3 || "-",
    entry.rateMix || "-",
    entry.rate4 || "-",
    entry.tabsCount || 1,
    entry.status || "Synced",
    timestamp,
    entry.updatedBy || "-",
    entry.sheetUrl || ""
  ];

  var lastRow = sh.getLastRow();
  var matchedRow = -1;
  if (lastRow >= 2) {
    var colA = sh.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    var targetNorm = inqKey.toUpperCase();
    for (var i = 0; i < colA.length; i++) {
      if (String(colA[i][0] || "").trim().toUpperCase() === targetNorm) {
        matchedRow = i + 2;
        break;
      }
    }
  }

  if (matchedRow !== -1) {
    sh.getRange(matchedRow, 1, 1, rowValues.length).setValues([rowValues]);
  } else {
    sh.appendRow(rowValues);
    matchedRow = sh.getLastRow();
  }

  // Format link cell nicely
  if (entry.sheetUrl) {
    sh.getRange(matchedRow, 13).setFormula('=HYPERLINK("' + String(entry.sheetUrl).replace(/"/g, '""') + '","Open Cost Sheet ↗")');
  }

  return info.url;
}

// ── FOLDER & SPREADSHEET MATCHING HELPERS ──
function getFolderIfExists(folderName) {
  var iter = DriveApp.getFoldersByName(folderName);
  return iter.hasNext() ? iter.next() : null;
}

function getOrCreateFolder(folderName) {
  var iter = DriveApp.getFoldersByName(folderName);
  return iter.hasNext() ? iter.next() : DriveApp.createFolder(folderName);
}

function resolveTargetSpreadsheet(folder, existingSheetId, fileName, inqRef) {
  if (existingSheetId) {
    var explicitFile = null;
    try {
      explicitFile = DriveApp.getFileById(existingSheetId);
    } catch (errGet) {
      explicitFile = null;
    }
    if (explicitFile && !explicitFile.isTrashed() && explicitFile.getName() !== TRAVANORA_CONFIG.MASTER_INDEX_SHEET_NAME) {
      return { spreadsheet: SpreadsheetApp.openById(existingSheetId), matchedBy: "sheetId" };
    }
  }

  var targetNameNorm = String(fileName || "").trim().toLowerCase();
  var inqDigits = extractInqDigits(inqRef);
  var inqNoLeadingZeros = inqDigits ? inqDigits.replace(/^0+/, "") : "";
  var bestNameMatch = null;
  var bestNameTime = 0;
  var bestInqMatch = null;
  var bestInqTime = 0;

  try {
    if (folder) {
      var files = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
      while (files.hasNext()) {
        var f = files.next();
        if (f.isTrashed()) continue;
        var fName = String(f.getName() || "").trim();
        if (!fName || fName.indexOf("TEMP_") === 0) continue;
        if (fName === TRAVANORA_CONFIG.MASTER_INDEX_SHEET_NAME) continue;
        var updatedMs = f.getLastUpdated() ? f.getLastUpdated().getTime() : 0;

        if (targetNameNorm && fName.toLowerCase() === targetNameNorm) {
          if (updatedMs >= bestNameTime) {
            bestNameMatch = f;
            bestNameTime = updatedMs;
          }
          continue;
        }

        if (inqDigits && inqDigits.length >= 3 && fileMatchesInqToken(fName, inqDigits, inqNoLeadingZeros)) {
          if (updatedMs >= bestInqTime) {
            bestInqMatch = f;
            bestInqTime = updatedMs;
          }
        }
      }
    }
  } catch (errScan) {}

  if (bestNameMatch) {
    return { spreadsheet: SpreadsheetApp.openById(bestNameMatch.getId()), matchedBy: "fileName" };
  }
  if (bestInqMatch) {
    return { spreadsheet: SpreadsheetApp.openById(bestInqMatch.getId()), matchedBy: "inq" };
  }
  return { spreadsheet: null, matchedBy: null };
}

function extractInqDigits(raw) {
  if (!raw) return "";
  var m = String(raw).match(/\d+/);
  return m ? m[0] : "";
}

function extractInqFromFileName(fileName) {
  if (!fileName) return "";
  var m = String(fileName).trim().match(/(?:(?:INQ|TN)[\s\-]*)?(\d{3,})\s*$/i);
  return m ? m[1] : "";
}

function fileMatchesInqToken(fName, inqDigits, strippedDigits) {
  var safeFull = inqDigits.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  var reFull = new RegExp("(?:^|[\\s\\-_]|(?:INQ|TN)[\\s\\-]*)" + safeFull + "(?:$|[\\s\\-_\\.])", "i");
  if (reFull.test(fName)) return true;
  if (strippedDigits && strippedDigits.length >= 3) {
    var safeStripped = strippedDigits.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var reStripped = new RegExp("(?:^|[\\s\\-_]|(?:INQ|TN)[\\s\\-]*)0*" + safeStripped + "(?:$|[\\s\\-_\\.])", "i");
    if (reStripped.test(fName)) return true;
  }
  return false;
}

function normalizeComparableTabName(rawName) {
  return String(rawName || "")
    .replace(/[\\/?*\[\]:]/g, "-")
    .replace(/^(updated|new)(\s*\(\d+\))?\s*-\s*/i, "")
    .replace(/\s*\(\d+\)\s*$/, "")
    .trim()
    .toLowerCase();
}

function findMatchingExistingSheetTab(existingSheets, candidateNames, allowSingleInitialFallback) {
  if (!existingSheets || existingSheets.length === 0) return null;
  var normCandidates = [];
  for (var i = 0; i < candidateNames.length; i++) {
    var c = normalizeComparableTabName(candidateNames[i]);
    if (c) {
      normCandidates.push(c);
      if (c.length > 31) normCandidates.push(c.substring(0, 31).trim());
    }
  }
  for (var s = existingSheets.length - 1; s >= 0; s--) {
    var sh = existingSheets[s];
    var shNorm = normalizeComparableTabName(sh.getName());
    if (!shNorm) continue;
    for (var m = 0; m < normCandidates.length; m++) {
      if (shNorm === normCandidates[m] || (shNorm.length >= 25 && normCandidates[m].indexOf(shNorm) === 0)) {
        return sh;
      }
    }
  }
  if (allowSingleInitialFallback && existingSheets.length === 1) {
    return existingSheets[0];
  }
  return null;
}

function getUniqueSheetName(spreadsheet, baseName) {
  var cleaned = String(baseName || "New").replace(/[\\/?*\[\]:]/g, "-").trim() || "New";
  if (cleaned.length > 90) cleaned = cleaned.substring(0, 90).trim();
  if (!spreadsheet.getSheetByName(cleaned)) {
    return cleaned;
  }
  var counter = 2;
  while (counter < 100) {
    var candidate = cleaned + " (" + counter + ")";
    if (!spreadsheet.getSheetByName(candidate)) {
      return candidate;
    }
    counter++;
  }
  return cleaned + " (" + Utilities.getUuid().substring(0, 4) + ")";
}

function extractSpreadsheetId(url) {
  if (!url) return null;
  var match = String(url).match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : (String(url).indexOf("http") === -1 ? String(url) : null);
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ── HEALTH CHECK (Admin Dashboard -> "Test Connection") ──
function doGet(e) {
  return jsonOut({
    status: "online",
    brand: "TravaNora Travel",
    account: TRAVANORA_CONFIG.ACCOUNT_EMAIL,
    folderName: TRAVANORA_CONFIG.DEFAULT_FOLDER_NAME,
    masterIndexName: TRAVANORA_CONFIG.MASTER_INDEX_SHEET_NAME,
    secretProtected: Boolean(TRAVANORA_CONFIG.SHARED_SECRET && String(TRAVANORA_CONFIG.SHARED_SECRET).trim() !== ""),
    version: "5.0-travanora",
    message: "TravaNora Travel Google Sheets API is running!"
  });
}

// ── ONE-TIME SETUP: Run this inside script.google.com to authorize + create folder & Master Index ──
function authorizePermissions() {
  var folder = getOrCreateFolder(TRAVANORA_CONFIG.DEFAULT_FOLDER_NAME);
  var idx = getOrCreateMasterIndexSheet(folder);
  Logger.log("SUCCESS!");
  Logger.log("Account: " + TRAVANORA_CONFIG.ACCOUNT_EMAIL);
  Logger.log("Drive Folder: " + folder.getName() + " -> " + folder.getUrl());
  Logger.log("Master Costing Index Sheet: " + idx.url);
}
