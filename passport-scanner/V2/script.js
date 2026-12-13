document.addEventListener('DOMContentLoaded', () => {
    // ---- Firebase Configuration ----
    const firebaseConfig = {
        apiKey: "AIzaSyBcH-dZDDDh9oRQG5X4c8dPjS5LfzasW4U",
        authDomain: "bptravel-passport.firebaseapp.com",
        projectId: "bptravel-passport",
        storageBucket: "bptravel-passport.firebasestorage.app",
        messagingSenderId: "493422251",
        appId: "1:493422251:web:52c110869941ea688499ee",
        measurementId: "G-TYNCCN49JM"
    };
    firebase.initializeApp(firebaseConfig);
    const db = firebase.firestore();
    const auth = firebase.auth();
    const USERS_COL_REF = db.collection('users');

    function v2UsernameToEmail(username) {
        const u = String(username || '').trim().toLowerCase();
        if (!u) return '';
        return u.includes('@') ? u : (u + '@bptravelagent.local');
    }

    function v2EmailToUsername(email) {
        const e = String(email || '').trim().toLowerCase();
        return e.endsWith('@bptravelagent.local') ? e.slice(0, -'@bptravelagent.local'.length) : e;
    }

    const V2_DOC_ID_MAP = {
        bpsanju: 'BPsanju',
        kamesh: 'Kamesh',
        piumal: 'Piumal',
        piyumi: 'Piyumi'
    };

    async function resolveV2UserDoc(rawInput, signedEmail) {
        const lower = v2EmailToUsername(signedEmail);
        const candidates = [rawInput, V2_DOC_ID_MAP[lower], lower].filter(Boolean);
        for (const docId of [...new Set(candidates)]) {
            const snap = await USERS_COL_REF.doc(docId).get();
            if (snap.exists) return snap.data();
        }
        return {
            username: V2_DOC_ID_MAP[lower] || rawInput || lower,
            role: lower === 'bpsanju' ? 'admin' : 'user',
            type: 'pro',
            trialDays: 0,
            trialStartDate: null,
            pic: null,
            scanCount: 0,
            lastLogin: null,
            isOnline: true,
            lastScanTime: null,
            location: 'Unknown'
        };
    }

    // ---- State Management (Authenticated via Firebase Auth) ----
    let users = [];
    let unsubUsers = null;
    let isSubmittingLogin = false;
    const loginBtn = document.querySelector('#login-form button[type="submit"]');

    function stopUsersListener() {
        if (typeof unsubUsers === 'function') {
            unsubUsers();
            unsubUsers = null;
        }
        users = [];
    }

    function startAdminUsersListener() {
        if (unsubUsers || !auth.currentUser) return;
        unsubUsers = USERS_COL_REF.onSnapshot((snapshot) => {
            const tempUsers = [];
            snapshot.forEach(doc => {
                tempUsers.push(doc.data());
            });
            users = tempUsers;
            const adminDash = document.getElementById('admin-dashboard');
            if (adminDash && !adminDash.classList.contains('hidden')) {
                renderUserTable();
            }
        }, (error) => {
            console.error("Error loading users from Firebase:", error);
        });
    }

    // ---- Login Logic ----
    const loginScreen = document.getElementById('login-screen');
    const mainApp = document.getElementById('main-app');
    const loginForm = document.getElementById('login-form');
    const loginError = document.getElementById('login-error');
    let currentUser = null;

    function getDaysRemaining(user) {
        if (user.type === 'pro') return 999;
        const start = new Date(user.trialStartDate);
        const now = new Date();
        const diffTime = now.getTime() - start.getTime();
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        return user.trialDays - diffDays;
    }

    async function completeV2Login(user) {
        if (user.type === 'trial') {
            const daysLeft = getDaysRemaining(user);
            if (daysLeft <= 0) {
                await auth.signOut();
                loginError.textContent = 'Your trial has expired. Please contact support.';
                loginError.classList.remove('hidden');
                return false;
            }
        }
        currentUser = user;
        if (user.role === 'admin') {
            startAdminUsersListener();
        }
        loginSuccess();
        return true;
    }

    // Auto-restore persisted Firebase Auth session (sign in once, stay signed in across visits)
    auth.onAuthStateChanged(async (authUser) => {
        if (isSubmittingLogin || currentUser || !authUser) return;
        try {
            const user = await resolveV2UserDoc('', authUser.email);
            await completeV2Login(user);
        } catch (err) {
            console.warn('V2 session restore failed:', err);
        }
    });

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const usernameInput = document.getElementById('username').value.trim();
        const passwordInput = document.getElementById('password').value;

        loginError.classList.add('hidden');
        isSubmittingLogin = true;
        if (loginBtn) {
            loginBtn.disabled = true;
            loginBtn.textContent = 'Signing in...';
        }

        try {
            const email = v2UsernameToEmail(usernameInput);
            const cred = await auth.signInWithEmailAndPassword(email, passwordInput);
            const user = await resolveV2UserDoc(usernameInput, cred.user.email);
            await completeV2Login(user);
        } catch (err) {
            console.warn('V2 Firebase Auth login failed:', err && err.code);
            loginError.textContent = 'Invalid username or password.';
            loginError.classList.remove('hidden');
        } finally {
            isSubmittingLogin = false;
            if (loginBtn) {
                loginBtn.disabled = false;
                loginBtn.textContent = 'Login';
            }
        }
    });

    function loginSuccess() {
        loginScreen.classList.add('hidden');
        mainApp.classList.remove('hidden');
        
        // Location Fetching Logic
        function updateLocation(locString, lat, lon) {
            let updateData = {
                isOnline: true,
                lastLogin: new Date().toISOString(),
                location: locString
            };
            if (lat !== undefined && lon !== undefined) {
                updateData.lat = lat;
                updateData.lon = lon;
            }
            USERS_COL_REF.doc(currentUser.username).update(updateData).catch(console.error);
        }

        function fetchIPLocation() {
            fetch('https://ipapi.co/json/')
                .then(res => res.json())
                .then(data => {
                    let locString = data.city ? `${data.city}, ${data.country_name}` : 'Unknown';
                    updateLocation(locString, data.latitude, data.longitude);
                })
                .catch(err => {
                    console.error('Location fetch failed:', err);
                    updateLocation('Unknown');
                });
        }

        // Try HTML5 Geolocation first
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition((position) => {
                const lat = position.coords.latitude;
                const lon = position.coords.longitude;
                updateLocation(`GPS: ${lat.toFixed(4)}, ${lon.toFixed(4)}`, lat, lon);
            }, (error) => {
                console.log('HTML5 Geolocation error/denied, falling back to IP.', error);
                fetchIPLocation();
            }, { timeout: 10000 });
        } else {
            fetchIPLocation();
        }
        
        const profileName = document.getElementById('profile-name');
        const profilePic = document.getElementById('profile-pic');
        const userProfile = document.getElementById('user-profile');
        const btnAdminPanel = document.getElementById('btn-admin-panel');
        
        profileName.textContent = currentUser.username;
        if (currentUser.pic) {
            profilePic.src = currentUser.pic;
            profilePic.classList.remove('hidden');
        } else {
            profilePic.classList.add('hidden');
        }
        userProfile.classList.remove('hidden');
        
        // Show Admin button if admin
        if (currentUser.role === 'admin') {
            btnAdminPanel.classList.remove('hidden');
        } else {
            btnAdminPanel.classList.add('hidden');
        }
        
        // Remove existing banner if any
        const existingBanner = mainApp.querySelector('.trial-banner');
        if (existingBanner) {
            existingBanner.remove();
        }

        if (currentUser.type === 'trial') {
            const daysLeft = getDaysRemaining(currentUser);
            const banner = document.createElement('div');
            banner.className = 'trial-banner';
            banner.textContent = `Welcome ${currentUser.username}! You have ${daysLeft} days remaining in your trial.`;
            mainApp.insertBefore(banner, mainApp.firstChild);
        }
    }

    document.getElementById('btn-logout').addEventListener('click', async () => {
        if(currentUser) {
            USERS_COL_REF.doc(currentUser.username).update({
                isOnline: false
            }).catch(console.error);
        }
        stopUsersListener();
        try { await auth.signOut(); } catch (e) { console.warn(e); }
        mainApp.classList.add('hidden');
        document.getElementById('admin-dashboard').classList.add('hidden');
        document.querySelector('.main-content').classList.remove('hidden'); // Reset to scanner view
        loginScreen.classList.remove('hidden');
        document.getElementById('login-form').reset();
        loginError.classList.add('hidden');
        currentUser = null;
    });

    window.addEventListener('beforeunload', () => {
        if (currentUser) {
            USERS_COL_REF.doc(currentUser.username).update({
                isOnline: false
            });
        }
    });

    // ---- Admin Dashboard Logic ----
    const adminDashboard = document.getElementById('admin-dashboard');
    const scannerSection = document.querySelector('.main-content');
    const userTableBody = document.getElementById('user-table-body');
    const userModal = document.getElementById('user-modal');
    const userForm = document.getElementById('user-form');
    
    document.getElementById('btn-admin-panel').addEventListener('click', () => {
        scannerSection.classList.add('hidden');
        adminDashboard.classList.remove('hidden');
        renderUserTable();
    });

    document.getElementById('btn-back-to-scanner').addEventListener('click', () => {
        adminDashboard.classList.add('hidden');
        scannerSection.classList.remove('hidden');
    });

    function renderUserTable() {
        userTableBody.innerHTML = '';
        
        let totalUsers = users.length;
        let onlineUsers = 0;
        let totalScans = 0;

        users.forEach((user, index) => {
            totalScans += (user.scanCount || 0);
            if(user.isOnline) onlineUsers++;

            const tr = document.createElement('tr');
            
            const picCell = user.pic ? `<img src="${user.pic}" class="table-profile-pic">` : `<div class="table-profile-pic"></div>`;
            const daysLeftStr = user.type === 'pro' ? 'Unlimited' : (getDaysRemaining(user) > 0 ? getDaysRemaining(user) : 'Expired');
            
            const statusBadge = user.isOnline 
                ? `<span class="status-badge status-online"><div class="status-dot"></div>Online</span>` 
                : `<span class="status-badge status-offline"><div class="status-dot"></div>Offline</span>`;

            const lastLoginStr = user.lastLogin ? new Date(user.lastLogin).toLocaleString() : 'Never';
            const scanCountStr = user.scanCount || 0;
            let locationStr = user.location || 'Unknown';
            if (user.lat && user.lon) {
                locationStr = `<a href="https://www.google.com/maps/search/?api=1&query=${user.lat},${user.lon}" target="_blank" style="color: var(--primary-color); text-decoration: underline; display: inline-flex; align-items: center; gap: 4px;">
                    <span class="material-icons" style="font-size: 14px;">place</span> ${locationStr}
                </a>`;
            }
            
            tr.innerHTML = `
                <td>${picCell}</td>
                <td>${statusBadge}</td>
                <td>${user.username}</td>
                <td>${locationStr}</td>
                <td><span style="text-transform: capitalize;">${user.role}</span></td>
                <td><span style="text-transform: capitalize;">${user.type}</span></td>
                <td>${daysLeftStr}</td>
                <td>${lastLoginStr}</td>
                <td>${scanCountStr}</td>
                <td>
                    <div style="display: flex; gap: 6px; flex-wrap: nowrap; min-width: max-content;">
                        <button class="btn btn-secondary btn-edit-user" data-index="${index}" style="padding: 5px 10px; font-size: 12px;">Edit</button>
                        <button class="btn btn-secondary btn-reset-stats" data-index="${index}" style="padding: 5px 10px; font-size: 12px;">Reset</button>
                        ${user.username !== currentUser.username ? `<button class="btn btn-secondary btn-delete-user" data-index="${index}" style="padding: 5px 10px; font-size: 12px; border-color: var(--error-color); color: var(--error-color);">Delete</button>` : ''}
                    </div>
                </td>
            `;
            userTableBody.appendChild(tr);
        });

        // Update Summary Cards
        const elTotalUsers = document.getElementById('stat-total-users');
        const elOnlineUsers = document.getElementById('stat-online-users');
        const elTotalScans = document.getElementById('stat-total-scans');
        
        if (elTotalUsers) elTotalUsers.innerText = totalUsers;
        if (elOnlineUsers) elOnlineUsers.innerText = onlineUsers;
        if (elTotalScans) elTotalScans.innerText = totalScans;

        document.querySelectorAll('.btn-edit-user').forEach(btn => {
            btn.addEventListener('click', (e) => openUserModal(e.target.dataset.index));
        });
        document.querySelectorAll('.btn-delete-user').forEach(btn => {
            btn.addEventListener('click', (e) => deleteUser(e.target.dataset.index));
        });
        document.querySelectorAll('.btn-reset-stats').forEach(btn => {
            btn.addEventListener('click', (e) => resetUserStats(e.target.dataset.index));
        });
    }

    async function resetUserStats(index) {
        if(confirm(`Are you sure you want to reset scan stats for ${users[index].username}?`)) {
            try {
                await USERS_COL_REF.doc(users[index].username).update({
                    scanCount: 0,
                    lastScanTime: null
                });
            } catch(e) {
                console.error("Error resetting stats:", e);
                alert("Failed to reset stats.");
            }
        }
    }

    document.getElementById('btn-open-add-user').addEventListener('click', () => {
        openUserModal(-1);
    });

    document.getElementById('close-user-modal').addEventListener('click', () => {
        userModal.classList.add('hidden');
    });

    document.getElementById('add-type').addEventListener('change', (e) => {
        const trialDaysGroup = document.getElementById('trial-days-group');
        if (e.target.value === 'pro') {
            trialDaysGroup.classList.add('hidden');
        } else {
            trialDaysGroup.classList.remove('hidden');
        }
    });

    function openUserModal(index) {
        userForm.reset();
        const modalTitle = document.getElementById('modal-title');
        
        const passwordEl = document.getElementById('add-password');
        if (index === -1) {
            modalTitle.textContent = 'Add New User';
            document.getElementById('edit-original-username').value = '';
            passwordEl.required = true;
            passwordEl.placeholder = 'Enter password';
            document.getElementById('trial-days-group').classList.remove('hidden');
        } else {
            modalTitle.textContent = 'Edit User';
            const user = users[index];
            document.getElementById('edit-original-username').value = user.username;
            document.getElementById('add-username').value = user.username;
            passwordEl.value = '';
            passwordEl.required = false;
            passwordEl.placeholder = 'Leave blank to keep unchanged';
            document.getElementById('add-role').value = user.role;
            document.getElementById('add-type').value = user.type;
            document.getElementById('add-trial-days').value = user.trialDays || 14;
            
            if (user.type === 'pro') {
                document.getElementById('trial-days-group').classList.add('hidden');
            } else {
                document.getElementById('trial-days-group').classList.remove('hidden');
            }
        }
        
        userModal.classList.remove('hidden');
    }

    userForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = userForm.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving...';
        
        const originalUsername = document.getElementById('edit-original-username').value;
        const newUsername = document.getElementById('add-username').value.trim();
        const password = document.getElementById('add-password').value;
        const role = document.getElementById('add-role').value;
        const type = document.getElementById('add-type').value;
        const trialDays = parseInt(document.getElementById('add-trial-days').value);
        const fileInput = document.getElementById('add-profile-pic');
        
        // Check duplicate
        if (originalUsername !== newUsername && users.some(u => u.username === newUsername)) {
            alert('Username already exists!');
            submitBtn.disabled = false;
            submitBtn.textContent = 'Save User';
            return;
        }

        let picBase64 = null;
        if (fileInput.files.length > 0) {
            picBase64 = await resizeImage(fileInput.files[0], 200);
        }

        const newUserObj = {
            username: newUsername,
            role: role,
            type: type,
            trialDays: type === 'pro' ? 0 : trialDays,
            trialStartDate: type === 'pro' ? null : new Date().toISOString(),
            pic: picBase64,
            scanCount: 0,
            lastLogin: null,
            isOnline: false,
            lastScanTime: null,
            location: 'Unknown'
        };

        try {
            if (originalUsername) {
                if (password) {
                    alert('To change another user\'s password in Firebase Auth, please update it in Firebase Console -> Authentication -> Users.');
                }
                // Edit existing
                const index = users.findIndex(u => u.username === originalUsername);
                // Retain old values if not changing
                if (!picBase64) newUserObj.pic = users[index].pic;
                if (type === 'trial' && users[index].type === 'trial' && originalUsername === newUsername) {
                    newUserObj.trialStartDate = users[index].trialStartDate;
                }
                newUserObj.scanCount = users[index].scanCount || 0;
                newUserObj.lastLogin = users[index].lastLogin || null;
                newUserObj.isOnline = users[index].isOnline || false;
                newUserObj.lastScanTime = users[index].lastScanTime || null;
                newUserObj.location = users[index].location || 'Unknown';
                
                // Update Firebase
                if (originalUsername !== newUsername) {
                    await USERS_COL_REF.doc(originalUsername).delete();
                }
                await USERS_COL_REF.doc(newUsername).set(newUserObj);
                
                // Update local array
                users[index] = newUserObj;
                if (currentUser.username === originalUsername) {
                    currentUser = newUserObj;
                }
            } else {
                // Add new in Firebase Auth via secondary app so Admin stays signed in
                if (!password || password.length < 6) {
                    alert('Firebase Auth requires a password of at least 6 characters.');
                    submitBtn.disabled = false;
                    submitBtn.textContent = 'Save User';
                    return;
                }
                const secApp = firebase.apps.find(a => a.name === 'v2AdminCreate') || firebase.initializeApp(firebaseConfig, 'v2AdminCreate');
                await secApp.auth().createUserWithEmailAndPassword(v2UsernameToEmail(newUsername), password);
                await secApp.auth().signOut();
                await USERS_COL_REF.doc(newUsername).set(newUserObj);
                users.push(newUserObj);
            }

            userModal.classList.add('hidden');
            renderUserTable();
        } catch (error) {
            console.error("Error saving to Firebase:", error);
            alert("Error saving user to database. Check connection.");
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Save User';
        }
    });

    async function deleteUser(index) {
        if (confirm(`Are you sure you want to delete ${users[index].username}?`)) {
            try {
                const username = users[index].username;
                await USERS_COL_REF.doc(username).delete();
                users.splice(index, 1);
                renderUserTable();
            } catch (error) {
                console.error("Error deleting from Firebase:", error);
                alert("Error deleting user from database.");
            }
        }
    }

    // Utility: Resize and compress image to base64
    function resizeImage(file, maxSize) {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    let width = img.width;
                    let height = img.height;
                    
                    if (width > height) {
                        if (width > maxSize) {
                            height *= maxSize / width;
                            width = maxSize;
                        }
                    } else {
                        if (height > maxSize) {
                            width *= maxSize / height;
                            height = maxSize;
                        }
                    }
                    
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, width, height);
                    resolve(canvas.toDataURL('image/jpeg', 0.8));
                };
                img.src = e.target.result;
            };
            reader.readAsDataURL(file);
        });
    }

    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');
    const cardsContainer = document.getElementById('cards-container');
    const template = document.getElementById('passport-card-template');
    const globalActions = document.getElementById('global-actions');
    const uploadSection = document.getElementById('upload-section');
    
    // Global Action Buttons
    document.getElementById('btn-add-more').addEventListener('click', () => fileInput.click());
    document.getElementById('btn-reset-all').addEventListener('click', () => {
        cardsContainer.innerHTML = '';
        cardsData = [];
        uploadSection.classList.remove('hidden');
        globalActions.classList.add('hidden');
        fileInput.value = '';
    });
    document.getElementById('btn-copy-all-global').addEventListener('click', (e) => {
        let allDataText = '';
        cardsData.forEach((card, index) => {
            if (card.status === 'success') {
                allDataText += `--- Passport ${index + 1} ---\n`;
                allDataText += getCardDataText(card) + '\n\n';
            }
        });
        if (allDataText) {
            copyToClipboard(allDataText.trim(), e.target);
        } else {
            alert('No successful scans to copy.');
        }
    });

    let cardsData = [];
    let isProcessing = false;
    let scanQueue = [];

    // Drag and Drop Events
    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });
    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length) {
            handleFiles(e.dataTransfer.files);
        }
    });
    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length) {
            handleFiles(e.target.files);
        }
    });

    // Paste Image Event
    window.addEventListener('paste', (e) => {
        // Ensure user is logged in and not in the admin dashboard
        if (!currentUser) return;
        const adminDash = document.getElementById('admin-dashboard');
        if (adminDash && !adminDash.classList.contains('hidden')) return;

        if (e.clipboardData && e.clipboardData.files.length > 0) {
            const files = Array.from(e.clipboardData.files).filter(f => f.type.startsWith('image/') || f.type === 'application/pdf');
            if (files.length > 0) {
                e.preventDefault();
                handleFiles(files);
            }
        }
    });

    // ---- Camera Logic ----
    const cameraSection = document.getElementById('camera-section');
    const cameraFeed = document.getElementById('camera-feed');
    const cameraCanvas = document.getElementById('camera-canvas');
    let stream = null;

    document.getElementById('btn-open-camera').addEventListener('click', async () => {
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: 'environment', // Prefer rear camera
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                }
            });
            cameraFeed.srcObject = stream;
            uploadSection.classList.add('hidden');
            cameraSection.classList.remove('hidden');
        } catch (err) {
            console.error("Error accessing camera:", err);
            alert("Could not access camera. Please ensure you have granted permissions.");
        }
    });

    document.getElementById('btn-close-camera').addEventListener('click', () => {
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
            stream = null;
        }
        cameraSection.classList.add('hidden');
        uploadSection.classList.remove('hidden');
    });

    document.getElementById('btn-capture-camera').addEventListener('click', () => {
        if (!stream) return;
        
        // Draw video frame to canvas
        cameraCanvas.width = cameraFeed.videoWidth;
        cameraCanvas.height = cameraFeed.videoHeight;
        const ctx = cameraCanvas.getContext('2d');
        ctx.drawImage(cameraFeed, 0, 0, cameraCanvas.width, cameraCanvas.height);
        
        // Convert canvas to Blob/File
        cameraCanvas.toBlob((blob) => {
            const file = new File([blob], "camera_capture.jpg", { type: "image/jpeg" });
            
            // Close camera
            stream.getTracks().forEach(track => track.stop());
            stream = null;
            cameraSection.classList.add('hidden');
            
            // Process the file
            handleFiles([file]);
        }, 'image/jpeg', 0.95);
    });

    function handleFiles(files) {
        Array.from(files).forEach(file => {
            if (file.type === 'application/pdf') {
                handlePDFFile(file);
            } else if (file.type.startsWith('image/')) {
                uploadSection.classList.add('hidden');
                globalActions.classList.remove('hidden');
                createPassportCard(file);
            }
        });
        
        processQueue();
    }

    // PDF Handling
    const pdfModal = document.getElementById('pdf-modal');
    const pdfThumbnailsContainer = document.getElementById('pdf-thumbnails-container');
    const pdfLoadingIndicator = document.getElementById('pdf-loading-indicator');
    
    document.getElementById('close-pdf-modal').addEventListener('click', () => {
        pdfModal.classList.add('hidden');
    });

    async function handlePDFFile(file) {
        pdfModal.classList.remove('hidden');
        pdfThumbnailsContainer.innerHTML = '';
        pdfLoadingIndicator.classList.remove('hidden');
        
        let selectedPages = new Set();
        const scanBtn = document.getElementById('btn-scan-selected-pdf');
        const countSpan = document.getElementById('pdf-selection-count');
        
        // Reset footer state
        countSpan.innerText = '0 pages selected';
        scanBtn.disabled = true;
        
        // Remove old event listeners by cloning
        const newScanBtn = scanBtn.cloneNode(true);
        scanBtn.parentNode.replaceChild(newScanBtn, scanBtn);

        try {
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await pdfjsLib.getDocument(arrayBuffer).promise;
            
            pdfLoadingIndicator.classList.add('hidden');

            for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
                const page = await pdf.getPage(pageNum);
                
                // Render thumbnail
                const viewport = page.getViewport({ scale: 0.5 });
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                
                await page.render({ canvasContext: ctx, viewport: viewport }).promise;
                
                const thumbDiv = document.createElement('div');
                thumbDiv.className = 'pdf-thumbnail';
                thumbDiv.dataset.page = pageNum;
                
                const img = document.createElement('img');
                img.src = canvas.toDataURL('image/jpeg');
                
                const label = document.createElement('div');
                label.className = 'page-number';
                label.innerText = `Page ${pageNum}`;
                
                thumbDiv.appendChild(img);
                thumbDiv.appendChild(label);
                
                thumbDiv.addEventListener('click', () => {
                    if (selectedPages.has(pageNum)) {
                        selectedPages.delete(pageNum);
                        thumbDiv.classList.remove('selected');
                    } else {
                        selectedPages.add(pageNum);
                        thumbDiv.classList.add('selected');
                    }
                    
                    countSpan.innerText = `${selectedPages.size} pages selected`;
                    newScanBtn.disabled = selectedPages.size === 0;
                });
                
                pdfThumbnailsContainer.appendChild(thumbDiv);
            }
            
            newScanBtn.addEventListener('click', async () => {
                if (selectedPages.size === 0) return;
                
                pdfModal.classList.add('hidden');
                
                // Process selected pages
                for (const pageNum of Array.from(selectedPages).sort((a,b)=>a-b)) {
                    const page = await pdf.getPage(pageNum);
                    let pdfTextLayer = '';
                    try {
                        const tc = await page.getTextContent();
                        pdfTextLayer = tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('').trim();
                    } catch (e) {}

                    const hrViewport = page.getViewport({ scale: 2.2 });
                    const hrCanvas = document.createElement('canvas');
                    const hrCtx = hrCanvas.getContext('2d');
                    hrCanvas.width = hrViewport.width;
                    hrCanvas.height = hrViewport.height;
                    
                    await page.render({ canvasContext: hrCtx, viewport: hrViewport }).promise;
                    
                    const blob = await new Promise(resolve => hrCanvas.toBlob(resolve, 'image/jpeg', 0.95));
                    const imgFile = new File([blob], `passport_page_${pageNum}.jpg`, { type: 'image/jpeg' });
                    imgFile._pdfTextLayer = pdfTextLayer;
                    
                    uploadSection.classList.add('hidden');
                    globalActions.classList.remove('hidden');
                    createPassportCard(imgFile);
                }
                processQueue();
            });
            
        } catch (error) {
            console.error("Error loading PDF:", error);
            pdfLoadingIndicator.classList.add('hidden');
            alert("Could not load the PDF file. It might be corrupted or password protected.");
            pdfModal.classList.add('hidden');
        }
    }

    function createPassportCard(file) {
        const cardClone = template.content.cloneNode(true);
        const cardElement = cardClone.querySelector('.passport-card');
        
        const card = {
            id: Date.now() + Math.random().toString(36).substr(2, 9),
            file: file,
            originalImageSrc: '',
            rotation: 0,
            zoom: 1,
            status: 'pending', // pending, scanning, success, error
            ui: {
                cardElement: cardElement,
                imagePreview: cardElement.querySelector('.image-preview'),
                imgWrapper: cardElement.querySelector('.img-wrapper'),
                scanningOverlay: cardElement.querySelector('.scanning-overlay'),
                scanStatus: cardElement.querySelector('.scan-status'),
                resultsSection: cardElement.querySelector('.results-section'),
                errorBanner: cardElement.querySelector('.error-banner'),
                errorMessage: cardElement.querySelector('.error-message'),
                inputs: {
                    firstName: cardElement.querySelector('.res-first-name'),
                    lastName: cardElement.querySelector('.res-last-name'),
                    sex: cardElement.querySelector('.res-sex'),
                    nationality: cardElement.querySelector('.res-nationality'),
                    dob: cardElement.querySelector('.res-dob'),
                    type: cardElement.querySelector('.res-type'),
                    passportNo: cardElement.querySelector('.res-passport-no'),
                    expiry: cardElement.querySelector('.res-expiry')
                }
            }
        };

        // Initialize Pan State
        card.panX = 0;
        card.panY = 0;

        // Attach Zoom and Rotate Event Listeners
        cardElement.querySelector('.btn-rotate-left').addEventListener('click', () => updateTransform(card, -90, 0));
        cardElement.querySelector('.btn-rotate-right').addEventListener('click', () => updateTransform(card, 90, 0));
        cardElement.querySelector('.btn-zoom-in').addEventListener('click', () => updateTransform(card, 0, 0.25));
        cardElement.querySelector('.btn-zoom-out').addEventListener('click', () => updateTransform(card, 0, -0.25));
        cardElement.querySelector('.btn-zoom-reset').addEventListener('click', () => {
            card.rotation = 0;
            card.zoom = 1;
            card.panX = 0;
            card.panY = 0;
            updateTransform(card, 0, 0);
        });

        // Mouse and Touch Drag to Pan
        let isDragging = false;
        let startX, startY, initialPanX, initialPanY;

        card.ui.imgWrapper.addEventListener('mousedown', (e) => {
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            initialPanX = card.panX;
            initialPanY = card.panY;
            e.preventDefault(); // Prevent default image drag
        });

        card.ui.imgWrapper.addEventListener('touchstart', (e) => {
            if (e.touches.length === 1) {
                isDragging = true;
                startX = e.touches[0].clientX;
                startY = e.touches[0].clientY;
                initialPanX = card.panX;
                initialPanY = card.panY;
            }
        }, { passive: true });

        window.addEventListener('mouseup', () => {
            isDragging = false;
        });

        window.addEventListener('touchend', () => {
            isDragging = false;
        });

        window.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            e.preventDefault();
            
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            
            card.panX = initialPanX + dx;
            card.panY = initialPanY + dy;
            updateTransform(card, 0, 0);
        });

        window.addEventListener('touchmove', (e) => {
            if (!isDragging || e.touches.length !== 1) return;
            if (e.cancelable) e.preventDefault(); // Prevent scrolling while panning
            
            const dx = e.touches[0].clientX - startX;
            const dy = e.touches[0].clientY - startY;
            
            card.panX = initialPanX + dx;
            card.panY = initialPanY + dy;
            updateTransform(card, 0, 0);
        }, { passive: false });

        // Mouse Wheel to Zoom
        card.ui.imgWrapper.addEventListener('wheel', (e) => {
            if (e.ctrlKey) {
                e.preventDefault(); // Prevent page zooming
                if (e.deltaY < 0) {
                    updateTransform(card, 0, 0.15); // zoom in
                } else {
                    updateTransform(card, 0, -0.15); // zoom out
                }
            }
        });

        // Copy buttons per field
        cardElement.querySelectorAll('.copy-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const input = e.target.previousElementSibling;
                copyToClipboard(input.value, e.target);
            });
        });

        // Real-time validity listener on Expiry input
        if (card.ui.inputs.expiry) {
            card.ui.inputs.expiry.addEventListener('input', () => updatePassportValidityBadge(card));
            card.ui.inputs.expiry.addEventListener('change', () => updatePassportValidityBadge(card));
        }

        // Copy all details
        cardElement.querySelector('.btn-copy-card').addEventListener('click', (e) => {
            const text = getCardDataText(card);
            copyToClipboard(text, e.target);
        });

        // Re-scan logic
        cardElement.querySelector('.btn-rescan').addEventListener('click', () => {
            if(isProcessing) {
                alert("Please wait for current scans to finish before re-scanning.");
                return;
            }
            rescanCard(card);
        });

        // Save PNG for Windows Photos Text Scanner
        const btnSavePng = cardElement.querySelector('.btn-save-card-png');
        if (btnSavePng) {
            btnSavePng.addEventListener('click', () => {
                if (!card.originalImageSrc) return;
                const a = document.createElement('a');
                a.href = card.originalImageSrc;
                const pp = (card.ui.inputs.passportNo && card.ui.inputs.passportNo.value.trim()) || 'passport';
                a.download = `${pp}_scan.png`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            });
        }

        // Paste Windows Photos Text / MRZ into this card
        const btnPasteCard = cardElement.querySelector('.btn-paste-to-card');
        if (btnPasteCard) {
            btnPasteCard.addEventListener('click', () => openSmartPasteModal(card));
        }

        // Remove card logic
        cardElement.querySelector('.btn-remove-card').addEventListener('click', () => {
            if (isProcessing && card.status === 'scanning') {
                alert("Please wait for the scan to finish before removing.");
                return;
            }
            
            cardElement.remove();
            cardsData = cardsData.filter(c => c.id !== card.id);
            scanQueue = scanQueue.filter(c => c.id !== card.id);
            
            if (cardsData.length === 0) {
                uploadSection.classList.remove('hidden');
                globalActions.classList.add('hidden');
                document.getElementById('file-input').value = '';
            }
        });

        // Load Image (or apply digital PDF text layer if available)
        if (!file) {
            card.originalImageSrc = '';
            card.ui.imagePreview.style.display = 'none';
            cardsData.push(card);
            cardsContainer.appendChild(cardElement);
            return card;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            card.originalImageSrc = e.target.result;
            card.ui.imagePreview.src = card.originalImageSrc;
            
            cardsData.push(card);
            cardsContainer.appendChild(cardElement);

            if (file._pdfTextLayer && file._pdfTextLayer.length > 40) {
                const pdfParsed = parseSmartPassportText(file._pdfTextLayer);
                if (pdfParsed && (pdfParsed.passportNo || pdfParsed.firstName || pdfParsed.lastName)) {
                    applyParsedToCard(pdfParsed, card);
                    return;
                }
            }

            scanQueue.push(card);
            
            // Check if queue needs to start
            processQueue();
        };
        return card;
        reader.readAsDataURL(file);
    }

    function updateTransform(card, rotChange, zoomChange) {
        card.rotation = (card.rotation + rotChange) % 360;
        card.zoom = Math.max(0.25, card.zoom + zoomChange);
        
        card.panX = card.panX || 0;
        card.panY = card.panY || 0;
        
        // Remove CSS transition while dragging to ensure smooth movement
        if (rotChange === 0 && zoomChange === 0) {
            card.ui.imagePreview.style.transition = 'none';
        } else {
            card.ui.imagePreview.style.transition = 'transform 0.1s ease-out';
        }
        
        card.ui.imagePreview.style.transform = `translate(${card.panX}px, ${card.panY}px) scale(${card.zoom}) rotate(${card.rotation}deg)`;
    }

    function showError(card, message) {
        card.ui.errorBanner.classList.remove('hidden');
        card.ui.errorMessage.innerText = message;
        card.ui.scanningOverlay.classList.add('hidden');
        card.status = 'error';
    }

    async function processQueue() {
        if (isProcessing || scanQueue.length === 0) return;
        
        isProcessing = true;
        const currentCard = scanQueue.shift();
        
        await runOCR(currentCard, currentCard.originalImageSrc);
        
        isProcessing = false;
        processQueue(); // Process next in queue
    }

    async function rescanCard(card) {
        card.ui.resultsSection.classList.add('hidden');
        card.ui.errorBanner.classList.add('hidden');
        
        // If image was rotated, we need to create a new rotated canvas image for Tesseract
        let targetSrc = card.originalImageSrc;
        
        if (card.rotation !== 0) {
            targetSrc = await getRotatedImageBase64(card.originalImageSrc, card.rotation);
        }

        scanQueue.push({ ...card, isRescan: true, targetSrc: targetSrc, originalCardRef: card });
        processQueue();
    }
    
    function getRotatedImageBase64(src, rotation) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                
                // Calculate new canvas size
                if (rotation === 90 || rotation === -270 || rotation === -90 || rotation === 270) {
                    canvas.width = img.height;
                    canvas.height = img.width;
                } else {
                    canvas.width = img.width;
                    canvas.height = img.height;
                }
                
                ctx.translate(canvas.width / 2, canvas.height / 2);
                ctx.rotate(rotation * Math.PI / 180);
                ctx.drawImage(img, -img.width / 2, -img.height / 2);
                resolve(canvas.toDataURL('image/jpeg'));
            };
            img.src = src;
        });
    }

    function enhanceCanvasContrast(ctx, w, h) {
        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        let minL = 255, maxL = 0;
        for (let i = 0; i < d.length; i += 4) {
            const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            if (lum < minL) minL = lum;
            if (lum > maxL) maxL = lum;
        }
        const range = Math.max(20, maxL - minL);
        for (let i = 0; i < d.length; i += 4) {
            let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            let norm = ((lum - minL) / range) * 255;
            // Gentle S-curve contrast boost for crisp black text on white paper
            norm = norm < 128
                ? Math.max(0, norm * 0.82)
                : Math.min(255, 255 - (255 - norm) * 0.72);
            d[i] = d[i + 1] = d[i + 2] = norm;
        }
        ctx.putImageData(imgData, 0, 0);
    }

    function preparePassportOcrImages(src) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                // 1. Full contrast-enhanced image (upscaled if small)
                const scale = img.width < 1200 ? Math.min(2.0, 1400 / img.width) : 1.0;
                const fw = Math.round(img.width * scale);
                const fh = Math.round(img.height * scale);
                const fullCanvas = document.createElement('canvas');
                fullCanvas.width = fw;
                fullCanvas.height = fh;
                const fCtx = fullCanvas.getContext('2d');
                fCtx.drawImage(img, 0, 0, fw, fh);
                enhanceCanvasContrast(fCtx, fw, fh);

                // 2. Bottom 28% MRZ strip upscaled for sharp character recognition
                const mrzStartY = Math.round(img.height * 0.72);
                const mrzSrcH = img.height - mrzStartY;
                const mrzScale = Math.max(1.5, Math.min(2.6, 1800 / img.width));
                const mw = Math.round(img.width * mrzScale);
                const mh = Math.round(mrzSrcH * mrzScale);
                const mrzCanvas = document.createElement('canvas');
                mrzCanvas.width = mw;
                mrzCanvas.height = mh;
                const mCtx = mrzCanvas.getContext('2d');
                mCtx.drawImage(img, 0, mrzStartY, img.width, mrzSrcH, 0, 0, mw, mh);
                enhanceCanvasContrast(mCtx, mw, mh);

                resolve({
                    fullEnhanced: fullCanvas.toDataURL('image/png'),
                    mrzEnhanced: mrzCanvas.toDataURL('image/png')
                });
            };
            img.onerror = () => resolve({ fullEnhanced: src, mrzEnhanced: null });
            img.src = src;
        });
    }

    function hasValidMrzPair(rawText) {
        if (!rawText) return false;
        const cleaned = rawText.replace(/[\(\[\{\©\«\<]/g, '<').toUpperCase();
        const lines = cleaned.split('\n').map(l => l.trim().replace(/\s+/g, '')).filter(l => l.length > 20);
        for (let i = 0; i < lines.length - 1; i++) {
            const l1 = cleanString(lines[i]);
            const l2 = cleanString(lines[i + 1]);
            if (l1.startsWith('P') && l1.length >= 38 && l2.length >= 38 && l1.includes('<') && l2.includes('<')) {
                return true;
            }
        }
        return false;
    }

    async function runOCR(queueItem, defaultSrc) {
        const card = queueItem.isRescan ? queueItem.originalCardRef : queueItem;
        const targetSrc = queueItem.isRescan ? queueItem.targetSrc : defaultSrc;

        card.status = 'scanning';
        card.ui.scanningOverlay.classList.remove('hidden');
        card.ui.scanStatus.innerText = "Enhancing Image & Initializing OCR...";

        try {
            const { fullEnhanced, mrzEnhanced } = await preparePassportOcrImages(targetSrc);
            const worker = await Tesseract.createWorker('eng', 1, {
                logger: m => {
                    if(m.status === 'recognizing text') {
                        card.ui.scanStatus.innerText = `Scanning: ${Math.round(m.progress * 100)}%`;
                    }
                }
            });
            
            let bestText = '';
            if (mrzEnhanced) {
                card.ui.scanStatus.innerText = "Reading High-Contrast MRZ Strip...";
                const mrzRes = await worker.recognize(mrzEnhanced);
                if (hasValidMrzPair(mrzRes.data.text)) {
                    bestText = mrzRes.data.text;
                }
            }

            // Always read full enhanced page if MRZ strip wasn't conclusive (or to recover truncated long names)
            let fullText = '';
            if (!bestText) {
                card.ui.scanStatus.innerText = "Reading Full Enhanced Passport Page...";
                const fullRes = await worker.recognize(fullEnhanced);
                fullText = fullRes.data.text || '';
                bestText = fullText;
            }

            await worker.terminate();
            console.log(`Raw OCR Text (Card ID: ${card.id}):\n`, bestText);
            parseMRZ(bestText, card);

        } catch (error) {
            console.error("OCR Error:", error);
            showError(card, "An error occurred while analyzing the image.");
        }
    }

    function cleanString(str) {
        return str.replace(/[^A-Z0-9<]/g, '').toUpperCase();
    }

    function parseMRZ(rawText, card) {
        card.ui.scanningOverlay.classList.add('hidden');
        
        let cleanedText = rawText.replace(/[\(\[\{\©\«\<]/g, '<').toUpperCase();
        const lines = cleanedText.split('\n').map(l => l.trim().replace(/\s+/g, '')).filter(l => l.length > 20);
        
        let mrzLine1 = null;
        let mrzLine2 = null;

        for (let i = 0; i < lines.length - 1; i++) {
            const l1 = cleanString(lines[i]);
            const l2 = cleanString(lines[i+1]);
            
            if (l1.startsWith('P') && l1.length >= 40 && l2.length >= 40 && l1.includes('<') && l2.includes('<')) {
                mrzLine1 = l1.padEnd(44, '<').substring(0, 44);
                mrzLine2 = l2.padEnd(44, '<').substring(0, 44);
                break;
            }
        }

        if (!mrzLine1 || !mrzLine2) {
            if (lines.length >= 2) {
                mrzLine1 = cleanString(lines[lines.length - 2]).padEnd(44, '<').substring(0, 44);
                mrzLine2 = cleanString(lines[lines.length - 1]).padEnd(44, '<').substring(0, 44);
            } else {
                showError(card, "Could not detect MRZ. Try rotating the image or ensuring the bottom lines are visible.");
                return;
            }
        }

        try {
            const countryCode = mrzLine1.substring(2, 5).replace(/</g, '');
            const nameParts = mrzLine1.substring(5).split('<<');
            let lastName = nameParts[0].replace(/</g, ' ').trim();
            let firstName = (nameParts[1] || '').replace(/</g, ' ').trim();

            let passportNo = mrzLine2.substring(0, 9).replace(/</g, '');
            if (passportNo.length > 1) {
                // Sri Lankan & ICAO standard passport numbers: letter + 7 numeric digits. Fix OCR 'O' -> '0'
                passportNo = passportNo.charAt(0) + passportNo.slice(1).replace(/O/g, '0');
            }
            let nationality = mrzLine2.substring(10, 13).replace(/</g, '');
            
            let dobRaw = mrzLine2.substring(13, 19);
            let sex = mrzLine2.substring(20, 21);
            if(sex !== 'M' && sex !== 'F') sex = (sex === 'P' || sex === 'H' ? 'M' : 'F'); 
            
            let expiryRaw = mrzLine2.substring(21, 27);

            const formatDob = (yymmdd) => {
                if(!/^\d{6}$/.test(yymmdd)) return yymmdd;
                let year = parseInt(yymmdd.substring(0,2));
                year = year > new Date().getFullYear() % 100 ? 1900 + year : 2000 + year;
                let month = yymmdd.substring(2,4);
                let day = yymmdd.substring(4,6);
                return `${day}/${month}/${year}`;
            };

            const formatExpiry = (yymmdd) => {
                if(!/^\d{6}$/.test(yymmdd)) return yymmdd;
                let year = parseInt(yymmdd.substring(0,2)) + 2000;
                let month = yymmdd.substring(2,4);
                let day = yymmdd.substring(4,6);
                return `${day}/${month}/${year}`;
            };

            // Update UI
            card.ui.inputs.firstName.value = firstName || "";
            card.ui.inputs.lastName.value = lastName || "";
            card.ui.inputs.sex.value = sex === 'M' ? 'Male' : (sex === 'F' ? 'Female' : sex);
            card.ui.inputs.nationality.value = nationality || countryCode || "";
            card.ui.inputs.dob.value = formatDob(dobRaw) || "";
            card.ui.inputs.passportNo.value = passportNo || "";
            card.ui.inputs.expiry.value = formatExpiry(expiryRaw) || "";
            updatePassportValidityBadge(card);

            card.ui.resultsSection.classList.remove('hidden');
            card.status = 'success';
            
            // Increment Scan Count
            if (currentUser && currentUser.username) {
                USERS_COL_REF.doc(currentUser.username).update({
                    scanCount: firebase.firestore.FieldValue.increment(1),
                    lastScanTime: new Date().toISOString()
                }).catch(console.error);
            }
        } catch (err) {
            console.error("Parsing error:", err);
            showError(card, "Failed to parse passport details. The image might be blurry.");
        }
    }

    // ═══════════ SMART PASTE (WINDOWS PHOTOS TEXT SCANNER / PDF TEXT / MRZ) ═══════════
    function parseVisualZoneLinesScanner(rawText) {
        const lines = String(rawText || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        const out = {};
        const isLabelLine = (l) => /surname|other names|given names|date of birth|date of issue|date of expiry|place of birth|profession|national status|nationality|passport no|type\b|country code|holder.?s sign|authority|id no/i.test(l);
        const isMrzLine = (l) => /^[A-Z0-9<]{25,}$/.test(l.replace(/\s+/g, '')) && l.includes('<');

        function nextValueAfter(idx) {
            for (let j = idx + 1; j < Math.min(lines.length, idx + 4); j++) {
                const cand = lines[j].trim();
                if (!cand || isLabelLine(cand) || isMrzLine(cand)) continue;
                return cand;
            }
            return '';
        }

        for (let i = 0; i < lines.length; i++) {
            const l = lines[i];
            if (/\bsurname\b/i.test(l)) {
                const inline = l.replace(/.*surname[^:\/]*[:\/]?\s*/i, '').trim();
                const val = (inline && !isLabelLine(inline) && inline.length > 1) ? inline : nextValueAfter(i);
                if (val) out.lastName = val.replace(/[^A-Za-z \-']/g, '').trim().toUpperCase();
            }
            if (/\b(other names|given names|forename)\b/i.test(l)) {
                const inline = l.replace(/.*(other names|given names|forename)[^:\/]*[:\/]?\s*/i, '').trim();
                const val = (inline && !isLabelLine(inline) && inline.length > 1) ? inline : nextValueAfter(i);
                if (val) out.firstName = val.replace(/[^A-Za-z \-']/g, '').trim().toUpperCase();
            }
            if (/date of birth/i.test(l)) {
                const dm = (l + ' ' + (lines[i + 1] || '')).match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})/);
                if (dm) out.dob = `${dm[1].padStart(2, '0')}/${dm[2].padStart(2, '0')}/${dm[3]}`;
            }
            if (/date of expiry|expiry date/i.test(l)) {
                const em = (l + ' ' + (lines[i + 1] || '')).match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})/);
                if (em) out.expiry = `${em[1].padStart(2, '0')}/${em[2].padStart(2, '0')}/${em[3]}`;
            }
            if (/national status|nationality/i.test(l)) {
                const seg = l + ' ' + (lines[i + 1] || '');
                if (/sri\s*lankan|lka/i.test(seg)) out.nationality = 'LKA';
            }
            if (/^(sex|gender)\b/i.test(l)) {
                const seg = (l + ' ' + (lines[i + 1] || '')).toUpperCase();
                if (/\bFEMALE\b|\bF\b/.test(seg)) out.sex = 'Female';
                else if (/\bMALE\b|\bM\b/.test(seg)) out.sex = 'Male';
            }
        }
        if (!out.passportNo) {
            for (const l of lines) {
                if (isMrzLine(l)) continue;
                const pm = l.match(/\b([A-Z]{1,2}\d{6,8})\b/);
                if (pm && !/^19\d{6}|20\d{6}$/.test(pm[1])) {
                    out.passportNo = pm[1].toUpperCase();
                    break;
                }
            }
        }
        if (!out.sex) {
            for (const l of lines) {
                if (l === 'M') { out.sex = 'Male'; break; }
                if (l === 'F') { out.sex = 'Female'; break; }
            }
        }
        return out;
    }

    function parseSmartPassportText(rawText) {
        const text = String(rawText || '').trim();
        if (!text) return null;
        const result = {};

        const cleanedLines = text
            .replace(/[\(\[\{\©\«]/g, '<')
            .toUpperCase()
            .split(/\r?\n/)
            .map(l => l.trim().replace(/\s+/g, ''))
            .filter(l => l.length >= 28);

        let l1 = null, l2 = null;
        for (let i = 0; i < cleanedLines.length - 1; i++) {
            const a = cleanString(cleanedLines[i]);
            const b = cleanString(cleanedLines[i + 1]);
            if (a.startsWith('P') && a.length >= 38 && b.length >= 38 && a.includes('<') && b.includes('<')) {
                l1 = a.padEnd(44, '<').substring(0, 44);
                l2 = b.padEnd(44, '<').substring(0, 44);
                break;
            }
        }

        if (l1 && l2) {
            const nameParts = l1.substring(5).split('<<');
            result.lastName = nameParts[0].replace(/</g, ' ').trim();
            result.firstName = (nameParts[1] || '').replace(/</g, ' ').trim();
            let pp = l2.substring(0, 9).replace(/</g, '');
            if (pp.length > 1) pp = pp.charAt(0) + pp.slice(1).replace(/O/g, '0');
            result.passportNo = pp;
            result.nationality = l2.substring(10, 13).replace(/</g, '') || l1.substring(2, 5).replace(/</g, '');
            const dobRaw = l2.substring(13, 19);
            if (/^\d{6}$/.test(dobRaw)) {
                let y = parseInt(dobRaw.substring(0, 2), 10);
                y = y > new Date().getFullYear() % 100 ? 1900 + y : 2000 + y;
                result.dob = `${dobRaw.substring(4, 6)}/${dobRaw.substring(2, 4)}/${y}`;
            }
            const sx = l2.substring(20, 21);
            if (sx === 'M') result.sex = 'Male';
            else if (sx === 'F') result.sex = 'Female';
            const expRaw = l2.substring(21, 27);
            if (/^\d{6}$/.test(expRaw)) {
                const ey = 2000 + parseInt(expRaw.substring(0, 2), 10);
                result.expiry = `${expRaw.substring(4, 6)}/${expRaw.substring(2, 4)}/${ey}`;
            }
        }

        const vz = parseVisualZoneLinesScanner(text);
        if (vz.firstName) result.firstName = vz.firstName;
        if (vz.lastName) result.lastName = vz.lastName;
        if (!result.passportNo && vz.passportNo) result.passportNo = vz.passportNo;
        if (!result.sex && vz.sex) result.sex = vz.sex;
        if (!result.nationality && vz.nationality) result.nationality = vz.nationality;
        if (!result.dob && vz.dob) result.dob = vz.dob;
        if (!result.expiry && vz.expiry) result.expiry = vz.expiry;

        return Object.keys(result).length ? result : null;
    }

    function applyParsedToCard(parsed, card) {
        if (parsed.firstName !== undefined) card.ui.inputs.firstName.value = parsed.firstName;
        if (parsed.lastName !== undefined) card.ui.inputs.lastName.value = parsed.lastName;
        if (parsed.sex !== undefined) card.ui.inputs.sex.value = parsed.sex;
        if (parsed.nationality !== undefined) card.ui.inputs.nationality.value = parsed.nationality;
        if (parsed.dob !== undefined) card.ui.inputs.dob.value = parsed.dob;
        if (parsed.passportNo !== undefined) card.ui.inputs.passportNo.value = parsed.passportNo;
        if (parsed.expiry !== undefined) card.ui.inputs.expiry.value = parsed.expiry;
        updatePassportValidityBadge(card);
        if (card.ui.errorBanner) card.ui.errorBanner.classList.add('hidden');
        card.ui.scanningOverlay.classList.add('hidden');
        card.ui.resultsSection.classList.remove('hidden');
        card.status = 'success';
    }

    let pasteTargetCard = null;
    const smartPasteModal = document.getElementById('smart-paste-modal');
    const smartPasteTextarea = document.getElementById('smart-paste-textarea');

    function openSmartPasteModal(targetCard) {
        pasteTargetCard = targetCard || null;
        if (smartPasteTextarea) smartPasteTextarea.value = '';
        if (smartPasteModal) smartPasteModal.classList.remove('hidden');
        setTimeout(() => smartPasteTextarea && smartPasteTextarea.focus(), 50);
    }

    function closeSmartPasteModal() {
        pasteTargetCard = null;
        if (smartPasteModal) smartPasteModal.classList.add('hidden');
    }

    const btnOpenPaste = document.getElementById('btn-open-paste-modal');
    if (btnOpenPaste) btnOpenPaste.addEventListener('click', () => openSmartPasteModal(null));
    const btnOpenPasteGlobal = document.getElementById('btn-open-paste-modal-global');
    if (btnOpenPasteGlobal) btnOpenPasteGlobal.addEventListener('click', () => openSmartPasteModal(null));
    const btnClosePaste = document.getElementById('close-smart-paste-modal');
    if (btnClosePaste) btnClosePaste.addEventListener('click', closeSmartPasteModal);
    const btnCancelPaste = document.getElementById('btn-cancel-smart-paste');
    if (btnCancelPaste) btnCancelPaste.addEventListener('click', closeSmartPasteModal);

    const btnApplySmartPaste = document.getElementById('btn-apply-smart-paste');
    if (btnApplySmartPaste) {
        btnApplySmartPaste.addEventListener('click', () => {
            const raw = smartPasteTextarea ? smartPasteTextarea.value : '';
            const parsed = parseSmartPassportText(raw);
            if (!parsed) {
                alert('Could not detect Windows Photos passport text or MRZ lines. Please check the pasted text.');
                return;
            }
            let target = pasteTargetCard;
            if (!target) {
                uploadSection.classList.add('hidden');
                globalActions.classList.remove('hidden');
                target = createPassportCard(null);
            }
            applyParsedToCard(parsed, target);
            closeSmartPasteModal();
        });
    }

    function updatePassportValidityBadge(card) {
        const expiryInput = card.ui.inputs.expiry;
        const badgeEl = card.ui.cardElement.querySelector('.res-validity-badge');
        if (!badgeEl || !expiryInput) return;

        const expiryVal = expiryInput.value.trim();
        if (!expiryVal) {
            badgeEl.className = 'passport-validity-badge unknown';
            badgeEl.innerHTML = `<span class="material-icons" style="font-size:16px;">help_outline</span> <span>No Expiry Date</span>`;
            return;
        }

        let day, month, year;
        const match = expiryVal.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
        if (match) {
            day = parseInt(match[1], 10);
            month = parseInt(match[2], 10);
            year = parseInt(match[3], 10);
        } else {
            const isoMatch = expiryVal.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
            if (isoMatch) {
                day = parseInt(isoMatch[3], 10);
                month = parseInt(isoMatch[2], 10);
                year = parseInt(isoMatch[1], 10);
            }
        }

        if (!day || !month || !year) {
            badgeEl.className = 'passport-validity-badge unknown';
            badgeEl.innerHTML = `<span class="material-icons" style="font-size:16px;">help_outline</span> <span>Unrecognized Date</span>`;
            return;
        }

        const expDate = new Date(year, month - 1, day);
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const diffDays = Math.round((expDate - today) / (1000 * 60 * 60 * 24));
        const months = (diffDays / 30.4375).toFixed(1);

        if (diffDays <= 0) {
            badgeEl.className = 'passport-validity-badge expired';
            badgeEl.innerHTML = `<span class="material-icons" style="font-size:16px;">cancel</span> <span>✕ EXPIRED (${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year})</span>`;
        } else if (diffDays < 180) {
            badgeEl.className = 'passport-validity-badge warning';
            badgeEl.innerHTML = `<span class="material-icons" style="font-size:16px;">warning</span> <span>⚠ Less than 6 Months! (~${months} mo / ${diffDays} d left)</span>`;
        } else {
            badgeEl.className = 'passport-validity-badge valid';
            badgeEl.innerHTML = `<span class="material-icons" style="font-size:16px;">check_circle</span> <span>✓ 6+ Months Valid (~${months} mo / ${diffDays} d left)</span>`;
        }
    }

    function getCardDataText(card) {
        let text = [];
        for (const [key, input] of Object.entries(card.ui.inputs)) {
            text.push(`${input.dataset.field}: ${input.value}`);
        }
        return text.join('\n');
    }

    function copyToClipboard(text, iconElement) {
        if (!text) return;
        navigator.clipboard.writeText(text).then(() => {
            const originalHTML = iconElement.innerHTML;
            
            // Check if iconElement is the button or the span inside it
            let targetIcon = iconElement;
            if(iconElement.tagName === 'BUTTON') {
                targetIcon = iconElement.querySelector('.material-icons');
            }
            
            if(targetIcon) {
                 const originalIconHTML = targetIcon.innerHTML;
                 targetIcon.innerText = 'check';
                 targetIcon.style.color = 'var(--success-color)';
                 setTimeout(() => {
                     targetIcon.innerHTML = originalIconHTML;
                     targetIcon.style.color = '';
                 }, 1500);
            }
        }).catch(err => console.error("Failed to copy:", err));
    }

    // ==== Listen for Visa Check Verification Results ====
    window.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'VERIFICATION_RESULT') {
            const allMatched = event.data.allMatched;
            const cards = document.querySelectorAll('.passport-card');
            cards.forEach(card => {
                if (allMatched) {
                    card.style.border = '3px solid #28a745';
                    card.style.boxShadow = '0 0 15px rgba(40, 167, 69, 0.5)';
                } else {
                    card.style.border = '3px solid #dc3545';
                    card.style.boxShadow = '0 0 15px rgba(220, 53, 69, 0.5)';
                }
            });
        }
    });

    // Handle Visa Check Done Button
    const btnVisaDone = document.getElementById('btn-visa-done');
    if (btnVisaDone) {
        btnVisaDone.addEventListener('click', () => {
            const passportsData = [];
            const cards = document.querySelectorAll('.passport-card');
            
            cards.forEach(card => {
                const getVal = (cls, id) => {
                    const el = card.querySelector(cls) || (id ? card.querySelector(`input[id^="${id}"]`) : null);
                    return el ? el.value.trim() : '';
                };
                passportsData.push({
                    passportNumber: getVal('.res-passport-no', 'passport-number'),
                    names: getVal('.res-first-name', 'names'),
                    surname: getVal('.res-last-name', 'surname'),
                    nationality: getVal('.res-nationality', 'nationality'),
                    dateOfBirth: getVal('.res-dob', 'dob'),
                    sex: getVal('.res-sex', 'sex'),
                    dateOfExpiry: getVal('.res-expiry', 'expiry'),
                    personalNumber: getVal('.res-personal-number', 'personal-number')
                });
            });

            console.log("Sending passport data to TH VISA checker:", passportsData);

            // Send to parent window
            window.parent.postMessage({
                type: 'PASSPORT_SCANNED',
                data: passportsData
            }, '*');
        });
    }

});
