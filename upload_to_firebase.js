// Firebase JSON Upload Script
// Run: node upload_to_firebase.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const fs = require('fs');
const path = require('path');

// ---- CONFIG ----
const JSON_FOLDER = path.join(__dirname, 'JSON');
const FIREBASE_PROJECT_ID = 'sun-leisure-world-portal';
const STORAGE_BUCKET = 'sun-leisure-world-portal.firebasestorage.app';
// ----------------

// Use application default credentials (firebase-admin with service account)
// OR use the REST API approach below which needs no service account

async function uploadViaRestAPI() {
    const files = fs.readdirSync(JSON_FOLDER).filter(f => f.endsWith('.json'));
    console.log(`Found ${files.length} JSON files to upload:\n`);
    
    for (const file of files) {
        const filePath = path.join(JSON_FOLDER, file);
        const fileContent = fs.readFileSync(filePath, 'utf8');
        const fileSize = (fs.statSync(filePath).size / 1024 / 1024).toFixed(1);
        const presetName = file.replace('.json', '');
        
        console.log(`Uploading: ${file} (${fileSize} MB)...`);
        
        try {
            // Upload to Firebase Storage via REST
            const storageUrl = `https://firebasestorage.googleapis.com/v0/b/${STORAGE_BUCKET}/o?uploadType=media&name=${encodeURIComponent('itinerary_presets/' + file)}`;
            
            const uploadRes = await fetch(storageUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: fileContent
            });
            
            if (!uploadRes.ok) {
                const errText = await uploadRes.text();
                throw new Error(`Storage upload failed: ${uploadRes.status} - ${errText.substring(0, 200)}`);
            }
            
            const uploadData = await uploadRes.json();
            console.log(`  ✅ Uploaded to Storage: ${uploadData.name}`);
            
            // Register in Firestore via REST
            const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/slw_itinerary_presets/${encodeURIComponent(presetName)}`;
            
            const firestoreRes = await fetch(firestoreUrl, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fields: {
                        updatedAt: { timestampValue: new Date().toISOString() },
                        fileName: { stringValue: file },
                        sizeBytes: { integerValue: fs.statSync(filePath).size.toString() }
                    }
                })
            });
            
            if (!firestoreRes.ok) {
                const errText = await firestoreRes.text();
                throw new Error(`Firestore write failed: ${firestoreRes.status} - ${errText.substring(0, 200)}`);
            }
            
            console.log(`  ✅ Registered in Firestore: ${presetName}\n`);
            
        } catch (err) {
            console.error(`  ❌ Error with ${file}: ${err.message}\n`);
        }
    }
    
    console.log('\n=== Upload Complete! ===');
    console.log('Now open the Itinerary Builder and click Quick Load Presets to see your files.');
}

uploadViaRestAPI().catch(console.error);
