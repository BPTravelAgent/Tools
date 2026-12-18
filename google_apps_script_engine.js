/**
 * BP TRAVEL TOOLS — GOOGLE SHEETS & DRIVE SYNC ENGINE (v5.0 — 2-Way Sync & Live Tab Inspect)
 * Automatically converts Tour Costing Excel files to native Google Sheets
 * and reads manual Google Sheet edits (Prices, Margins, Day Order, Text) back into Tour Costing!
 *
 * Features:
 *  1. Smart Drive Matching: Matches existing Google Sheets by explicit sheetId/sheetUrl,
 *     EXACT spreadsheet fileName, OR matching INQ reference number in "BP Travel Costings".
 *  2. Live Sheet Tab Inspection (action === "inspect_sheet"):
 *     - Quickly reads the real tabs (tabName + gid) currently inside the Google Sheet.
 *  3. 2-Way Sheet Data Reader (action === "read_sheet_data"):
 *     - Reads display values, raw numeric values, live formulas, and hidden Column Z row metadata
 *       across all option tabs so manual Google Sheet edits sync straight back to Tour Costing & Learning Engine!
 *  4. Smart Per-Option Delta Sync (updateMode === "smart_delta"):
 *     - Skips unchanged options, recreates deleted tabs, and adds "Updated - <Option>" for modified options.
 */

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var action = payload.action || "sync";
    var fileName = String(payload.fileName || ("Tour Costing - " + Utilities.formatDate(new Date(), "GMT+5:30", "yyyy-MM-dd HH:mm"))).trim();
    var folderName = payload.folderName || "BP Travel Costings";
    var inqRef = payload.inq ? String(payload.inq).trim() : extractInqFromFileName(fileName);
    var existingSheetId = payload.sheetId || extractSpreadsheetId(payload.sheetUrl);

    // Lightweight read-only live tab inspection (detects deleted tabs or trashed Google Sheets)
    if (action === "inspect_sheet") {
      var inspFolders = DriveApp.getFoldersByName(folderName);
      var inspFolder = inspFolders.hasNext() ? inspFolders.next() : null;
      var inspMatch = resolveTargetSpreadsheet(inspFolder, existingSheetId, fileName, inqRef);
      if (!inspMatch.spreadsheet) {
        return ContentService.createTextOutput(JSON.stringify({
          success: true,
          exists: false,
          fileId: null,
          sheetUrl: null,
          matchedBy: null,
          tabs: []
        })).setMimeType(ContentService.MimeType.JSON);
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
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        exists: true,
        fileId: inspSs.getId(),
        sheetUrl: String(inspSs.getUrl()).split("#")[0],
        matchedBy: inspMatch.matchedBy,
        tabs: liveTabs
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // Full 2-Way Sync Reader: returns display values, raw numbers, formulas, and hidden Col Z metadata
    if (action === "read_sheet_data") {
      var readFolders = DriveApp.getFoldersByName(folderName);
      var readFolder = readFolders.hasNext() ? readFolders.next() : null;
      var readMatch = resolveTargetSpreadsheet(readFolder, existingSheetId, fileName, inqRef);
      if (!readMatch.spreadsheet) {
        return ContentService.createTextOutput(JSON.stringify({
          success: false,
          exists: false,
          error: "Google Sheet could not be found in Google Drive for " + (inqRef || fileName)
        })).setMimeType(ContentService.MimeType.JSON);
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
              if (c === 25) continue; // Check visible cols separately from Col Z metadata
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
              var colNum = colIdx + 1; // 1-based column index matching ExcelJS (3=C, 6=F, 7=G, 8=H...)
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

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        exists: true,
        fileId: readSs.getId(),
        fileName: readSs.getName(),
        sheetUrl: String(readSs.getUrl()).split("#")[0],
        matchedBy: readMatch.matchedBy,
        tabs: tabsPayload
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // Safe 1-Click Voucher Sheet Deletion: moves ONLY explicitly matched spreadsheet to Google Drive Trash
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
        var delFolders = DriveApp.getFoldersByName(folderName);
        var delFolder = delFolders.hasNext() ? delFolders.next() : null;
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
        return ContentService.createTextOutput(JSON.stringify({
          success: true,
          trashed: false,
          alreadyGone: true,
          message: "Google Sheet was already deleted or not found."
        })).setMimeType(ContentService.MimeType.JSON);
      }
      var delName = delFile.getName();
      var delId = delFile.getId();
      if (!delFile.isTrashed()) {
        delFile.setTrashed(true);
      }
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        trashed: true,
        fileId: delId,
        fileName: delName,
        matchedBy: matchedDelBy
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var base64 = payload.base64;
    var updateMode = payload.updateMode || "append_new_tab";
    var sheetDirectives = Array.isArray(payload.sheetDirectives) ? payload.sheetDirectives : null;
    var legacyCheckExistingTabs = Boolean(payload.legacyCheckExistingTabs);

    // 1. Locate or create destination folder in Google Drive
    var folders = DriveApp.getFoldersByName(folderName);
    var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);

    // 2. Decode incoming Excel binary buffer
    var decodedBytes = Utilities.base64Decode(base64);
    var excelBlob = Utilities.newBlob(decodedBytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName);

    // 3. Locate existing spreadsheet: explicit sheetId -> exact Drive fileName -> same INQ in folder
    var matchResult = resolveTargetSpreadsheet(folder, existingSheetId, fileName, inqRef);
    var targetSpreadsheet = matchResult.spreadsheet;
    var matchedBy = matchResult.matchedBy;

    // Clear hint if Apps Script project hasn't authorized SpreadsheetApp scope yet
    if (targetSpreadsheet && typeof SpreadsheetApp === "undefined") {
      throw new Error("SpreadsheetApp is not available.");
    }

    // 4. Convert incoming .xlsx to a native Google Sheet
    var fileMetadata = {
      title: (targetSpreadsheet ? "TEMP_" : "") + fileName,
      mimeType: "application/vnd.google-apps.spreadsheet",
      parents: [{ id: folder.getId() }]
    };

    var newSheetFile;
    if (typeof Drive !== "undefined" && Drive.Files && Drive.Files.insert) {
      newSheetFile = Drive.Files.insert(fileMetadata, excelBlob, { convert: true });
    } else if (typeof Drive !== "undefined" && Drive.Files && Drive.Files.create) {
      newSheetFile = Drive.Files.create({
        name: (targetSpreadsheet ? "TEMP_" : "") + fileName,
        mimeType: "application/vnd.google-apps.spreadsheet",
        parents: [folder.getId()]
      }, excelBlob);
    } else {
      var driveFile = folder.createFile(excelBlob);
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        sheetUrl: driveFile.getUrl(),
        tabUrl: driveFile.getUrl(),
        fileId: driveFile.getId(),
        isUpdated: false
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 5. If we found an existing spreadsheet, update inside THAT SAME spreadsheet!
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
        // Smart Per-Option Delta Mode:
        // - Skips already-existing unchanged tabs on legacy sheets
        // - Names new options cleanly ("Option 02 - Extra Tour")
        // - Names modified existing options as "Updated - <Option Name>" while preserving old tabs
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
        // Legacy fallback: Keep all old tabs intact & append updated tab(s) named "New" inside same file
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

      return ContentService.createTextOutput(JSON.stringify({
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
        folderUrl: folder.getUrl()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 6. Otherwise, it is a brand new spreadsheet:
    var sheetId = newSheetFile.id;
    var sheetUrl = "https://docs.google.com/spreadsheets/d/" + sheetId + "/edit";
    var initialTabUrl = sheetUrl;
    var initialSyncedTabs = [];

    try {
      if (typeof SpreadsheetApp !== "undefined") {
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
      }
    } catch (errInitMeta) {}

    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      sheetUrl: sheetUrl,
      tabUrl: initialTabUrl,
      fileId: sheetId,
      isUpdated: false,
      syncedTabs: initialSyncedTabs,
      folderUrl: folder.getUrl(),
      fileName: fileName
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    var errStr = error ? error.toString() : "Unknown error";
    if (errStr.indexOf("auth/spreadsheets") !== -1 || errStr.indexOf("SpreadsheetApp.openById") !== -1) {
      errStr = "Apps Script Permission Required: Open script.google.com, select function 'authorizePermissions', click Run -> Review Permissions -> Allow, then Deploy -> Manage deployments -> Edit -> New version -> Deploy. (" + errStr + ")";
    }
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: errStr
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Find an existing spreadsheet by sheetId first, then by exact fileName, then by INQ number in folder.
 */
function resolveTargetSpreadsheet(folder, existingSheetId, fileName, inqRef) {
  if (existingSheetId) {
    var explicitFile = null;
    try {
      explicitFile = DriveApp.getFileById(existingSheetId);
    } catch (errGet) {
      explicitFile = null;
    }
    if (explicitFile && !explicitFile.isTrashed()) {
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
  var m = String(fileName).trim().match(/(?:INQ[\s\-]*)?(\d{3,})\s*$/i);
  return m ? m[1] : "";
}

function fileMatchesInqToken(fName, inqDigits, strippedDigits) {
  var safeFull = inqDigits.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  var reFull = new RegExp("(?:^|[\\s\\-_]|INQ[\\s\\-]*)" + safeFull + "(?:$|[\\s\\-_\\.])", "i");
  if (reFull.test(fName)) return true;
  if (strippedDigits && strippedDigits.length >= 3) {
    var safeStripped = strippedDigits.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var reStripped = new RegExp("(?:^|[\\s\\-_]|INQ[\\s\\-]*)0*" + safeStripped + "(?:$|[\\s\\-_\\.])", "i");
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

/**
 * Generate a collision-free tab name inside targetSpreadsheet (respects 100-char Google Sheets limit).
 */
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

function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({
    status: "online",
    message: "BP Travel Google Sheets API is running!",
    version: "5.0-two-way-sheet-sync-and-learning"
  })).setMimeType(ContentService.MimeType.JSON);
}

/**
 * ONE-TIME SETUP: Select "authorizePermissions" from the top function dropdown in script.google.com
 * and click "Run". Approve the Google permissions popup ("Review permissions" -> "Allow"),
 * then click Deploy -> Manage deployments -> Edit -> New version -> Deploy.
 */
function authorizePermissions() {
  var rootFolder = DriveApp.getRootFolder();
  var rootName = rootFolder.getName();
  var sheetsIter = DriveApp.getFilesByType(MimeType.GOOGLE_SHEETS);
  if (sheetsIter.hasNext()) {
    var firstSheetFile = sheetsIter.next();
    var opened = SpreadsheetApp.openById(firstSheetFile.getId());
    Logger.log("Authorized OK! Root: " + rootName + " | Sample Sheet: " + opened.getName());
  } else {
    var tmp = SpreadsheetApp.create("SLW_AUTH_TEMP_CHECK");
    var openedTmp = SpreadsheetApp.openById(tmp.getId());
    Logger.log("Authorized OK! Created temp sheet: " + openedTmp.getName());
    DriveApp.getFileById(tmp.getId()).setTrashed(true);
  }
}
