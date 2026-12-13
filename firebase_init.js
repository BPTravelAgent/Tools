// firebase_init.js
// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyCpY9ZhcJaRcHOWhPWKBEigb7Tw2_qOYEM",
  authDomain: "sun-leisure-world-portal.firebaseapp.com",
  projectId: "sun-leisure-world-portal",
  storageBucket: "sun-leisure-world-portal.firebasestorage.app",
  messagingSenderId: "630137017192",
  appId: "1:630137017192:web:f0dc5a77e74099ec6f7cdd"
};

// Initialize Firebase
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();
const auth = typeof firebase.auth === 'function' ? firebase.auth() : null;
window.db = db;
window.auth = auth;

window.bpUsernameToEmail = function(username) {
  const u = String(username || '').trim().toLowerCase();
  if (!u) return '';
  return u.includes('@') ? u : (u + '@bptravelagent.local');
};

window.bpEmailToUsername = function(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return '';
  return e.endsWith('@bptravelagent.local') ? e.slice(0, -'@bptravelagent.local'.length) : e;
};

// Resolve once Firebase Auth finishes restoring session
window.bpAuthReady = new Promise((resolve) => {
  if (!auth) {
    resolve(null);
    return;
  }
  let resolved = false;
  auth.onAuthStateChanged((user) => {
    if (user) {
      const uname = window.bpEmailToUsername(user.email);
      if (uname && !sessionStorage.getItem('slw_user_v3') && !localStorage.getItem('slw_user_v3')) {
        sessionStorage.setItem('slw_user_v3', uname);
      }
    } else {
      const isLoginPage = window.BP_IS_LOGIN_PAGE === true || !!document.getElementById('login-overlay');
      if (!isLoginPage) {
        const p = window.location.pathname || '';
        const inSubdir = /\/(TH VISA name Check|passport-scanner|TravaNora|archives|VN VISA Letter)\//i.test(p);
        window.location.href = inSubdir ? '../index.html' : 'index.html';
      }
    }
    if (!resolved) {
      resolved = true;
      resolve(user);
    }
  });
});

// Global Admin Logger using Firestore
window.slwLogActivity = function(action) {
  try {
    if (auth && !auth.currentUser) return;
    const user = sessionStorage.getItem('slw_user_v3') || localStorage.getItem('slw_user_v3');
    if (!user) return; // Not logged in
    
    db.collection('slw_activity_logs').add({
      user: user,
      action: action,
      time: firebase.firestore.FieldValue.serverTimestamp()
    }).catch(e => console.error("Firestore Log Error:", e));
    
    // Also update last active
    if (action !== 'Logged Out') {
        window.slwSetUserOnline(user);
    }
    
  } catch (e) { console.error("Log err", e); }
};

// Global function to set user online status
window.slwSetUserOnline = function(user) {
  try {
    if (auth && !auth.currentUser) return;
    db.collection('slw_user_status').doc(user).set({
      lastActive: firebase.firestore.FieldValue.serverTimestamp(),
      explicitlyOffline: false
    }, { merge: true }).catch(e => console.error("Firestore Status Error:", e));
  } catch(e) {}
};

// Global function to set user offline status
window.slwSetUserOffline = function(user) {
  try {
    if (auth && !auth.currentUser) return;
    db.collection('slw_user_status').doc(user).set({
      explicitlyOffline: true
    }, { merge: true }).catch(e => console.error("Firestore Status Error:", e));
  } catch(e) {}
};

// Automatic heartbeat to keep user online while any tool is open
setInterval(() => {
  try {
    if (auth && !auth.currentUser) return;
    const user = sessionStorage.getItem('slw_user_v3') || localStorage.getItem('slw_user_v3');
    if (user && window.slwSetUserOnline) {
      window.slwSetUserOnline(user);
    }
  } catch(e) {}
}, 60000); // Every 60 seconds
