// ══════════════════════════════════════════════════════════
//  CHITTI & PATHAK JOURNAL  —  Supabase edition
// ══════════════════════════════════════════════════════════

let sb;           // Supabase client
let currentUser = null;
let otherUser   = null;
let todayKey    = "";
let isLocked    = false;

let pending = { checkin: null, checkout: null };

const AVATARS = { Chitti: "🔒", Pathak: "🔑" };

// ── Viewed day (can differ from todayKey when browsing history) ──
let viewKey = "";

// ══════════════════════════════════════════════════════════
//  DAY NAVIGATION — page turn between diary days
// ══════════════════════════════════════════════════════════

function updateDateDisplay() {
  const isToday = viewKey === todayKey;

  // Cover strip date
  document.getElementById("diary-date-display").textContent = formatDisplayDate(viewKey);

  // Corner dates
  const bd = formatDisplayDate(viewKey);
  const bdL = document.getElementById("dpage-date-left");
  const bdR = document.getElementById("dpage-date-right");
  if (bdL) bdL.textContent = bd;
  if (bdR) bdR.textContent = bd;

  // Nav label
  const lbl = document.getElementById("dpnav-label");
  if (lbl) {
    const yesterday = shiftDayKey(todayKey, -1);
    if (isToday)           lbl.textContent = "Today";
    else if (viewKey === yesterday) lbl.textContent = "Yesterday";
    else                   lbl.textContent = formatDisplayDate(viewKey).split(",")[0]; // just weekday
  }

  // Hide "next" button if already on today
  const nextBtn = document.getElementById("btn-next-day");
  if (nextBtn) nextBtn.disabled = isToday;

  // Lock UI only applies to today
  checkLockedUI();
}

// Add days to a "YYYY-MM-DD" key without timezone drift
function shiftDayKey(key, delta) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function turnPage(dir) {
  const pages = document.getElementById("diary-pages");
  if (!pages) return;
  pages.classList.remove("turn-forward", "turn-back");
  void pages.offsetWidth; // restart animation
  pages.classList.add(dir);
  pages.addEventListener("animationend", function () {
    pages.classList.remove(dir);
  }, { once: true });
}

function goDay(delta) {
  const target = shiftDayKey(viewKey, delta);
  if (target > todayKey) return;          // no future pages
  showDay(target, delta > 0 ? "turn-forward" : "turn-back");
}

function showDay(key, dir) {
  viewKey = key;
  turnPage(dir);

  updateDateDisplay();
  clearPageContent();

  // Mark as past-day (read-only) if not today
  const pages = document.getElementById("diary-pages");
  if (viewKey !== todayKey) {
    pages.classList.add("past-day");
  } else {
    pages.classList.remove("past-day");
  }

  loadAttendance();
  loadJournal();
  loadGallery();
}

function clearPageContent() {
  // Clear attendance
  ["checkin","checkout"].forEach(function(t) {
    const idle = document.getElementById("my-" + t + "-idle");
    const done = document.getElementById("my-" + t + "-done");
    const prev = document.getElementById("my-" + t + "-preview-wrap");
    if (idle) idle.classList.remove("hidden");
    if (done) done.classList.add("hidden");
    if (prev) prev.classList.add("hidden");
    const theirEmpty = document.getElementById("their-" + t + "-empty");
    const theirDone  = document.getElementById("their-" + t + "-done");
    if (theirEmpty) theirEmpty.classList.remove("hidden");
    if (theirDone)  theirDone.classList.add("hidden");
  });
  // Home
  const myHomeIdle = document.getElementById("my-home-idle");
  const myHomeDone = document.getElementById("my-home-done");
  if (myHomeIdle) myHomeIdle.classList.remove("hidden");
  if (myHomeDone) myHomeDone.classList.add("hidden");
  const theirHomeEmpty = document.getElementById("their-home-empty");
  const theirHomeDone  = document.getElementById("their-home-done");
  if (theirHomeEmpty) theirHomeEmpty.classList.remove("hidden");
  if (theirHomeDone)  theirHomeDone.classList.add("hidden");
  // Duration
  document.getElementById("my-duration-card").classList.add("hidden");
  document.getElementById("their-duration-card").classList.add("hidden");
  // Journal
  document.getElementById("my-journal-text").value = "";
  document.getElementById("my-journal-chars").textContent = "0 / 1000";
  document.getElementById("my-journal-saved").classList.add("hidden");
  document.getElementById("their-journal-text").innerHTML =
    '<span class="diary-placeholder">✦ Waiting for their words…</span>';
  const footer = document.getElementById("their-journal-footer");
  if (footer) footer.style.display = "none";
  const reactCard = document.getElementById("my-journal-reactions-card");
  if (reactCard) reactCard.classList.add("hidden");
  // Reset attState
  attState.my = {}; attState.their = {};
  pending = { checkin: null, checkout: null };
}

// ── BOOT ─────────────────────────────────────────────────
window.addEventListener("load", function () {
  try {
    sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON);
  } catch (err) {
    console.error("Supabase setup failed:", err);
    const msg = document.createElement("div");
    msg.className = "notif-banner";
    msg.style.zIndex = "99999";
    msg.textContent = "⚠️ The diary can't connect to its database. The site settings (SUPABASE_URL / SUPABASE_ANON) need fixing.";
    document.body.appendChild(msg);
    return;
  }

  // Toast
  if (!document.getElementById("toast")) {
    const t = document.createElement("div");
    t.id = "toast"; document.body.appendChild(t);
  }

  // Journal char counter
  document.getElementById("my-journal-text").addEventListener("input", function () {
    const l = Math.min(this.value.length, 1000);
    document.getElementById("my-journal-chars").textContent = l + " / 1000";
    if (this.value.length > 1000) this.value = this.value.slice(0, 1000);
  });

  document.getElementById("pin-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") login();
  });

  const saved = sessionStorage.getItem("journal_user");
  if (saved && USER_CREDENTIALS[saved] !== undefined) {
    currentUser = saved;
    enterApp();
  }
});

// ── DATE HELPERS ─────────────────────────────────────────
// Current date/time parts in India, independent of the device's timezone
function getISTParts() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false
  }).formatToParts(new Date());
  const get = t => parts.find(p => p.type === t).value;
  return {
    key:    `${get("year")}-${get("month")}-${get("day")}`,
    hour:   Number(get("hour")) % 24,
    minute: Number(get("minute"))
  };
}

function getNowIST() {
  const p = getISTParts();
  return { getHours: () => p.hour, getMinutes: () => p.minute, key: p.key };
}

// Diary day = today's calendar date in India (new page at midnight IST)
function getJournalDayKey() {
  return getISTParts().key;
}

function formatDisplayDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
}

function nowTimeStr() {
  return new Date().toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit"
  });
}

// ── AUTH ─────────────────────────────────────────────────
let selectedUser = null;

function selectUser(name) {
  selectedUser = name;
  document.querySelectorAll(".user-btn").forEach(b => b.classList.remove("selected"));
  document.querySelector(`[data-user="${name}"]`).classList.add("selected");
  document.getElementById("pin-input").focus();
}

function login() {
  const pin = document.getElementById("pin-input").value.trim();
  const err = document.getElementById("login-error");
  err.textContent = "";
  if (!selectedUser) { err.textContent = "Please select who you are."; return; }
  if (!pin)          { err.textContent = "Please enter your PIN."; return; }
  if (USER_CREDENTIALS[selectedUser] !== pin) {
    err.textContent = "Wrong PIN. Try again.";
    document.getElementById("pin-input").value = "";
    return;
  }
  currentUser = selectedUser;
  sessionStorage.setItem("journal_user", currentUser);
  enterApp();
}

function logout() {
  sessionStorage.removeItem("journal_user");
  location.reload();
}

// ── ENTER APP ────────────────────────────────────────────
function enterApp() {
  otherUser = currentUser === "Chitti" ? "Pathak" : "Chitti";
  todayKey  = getJournalDayKey();
  viewKey   = todayKey;   // start on today

  const intro = document.getElementById("intro-screen");
  if (intro) { intro.classList.remove("active"); intro.style.display = "none"; }
  document.getElementById("login-screen").classList.remove("active");
  document.getElementById("app-screen").classList.add("active");

  document.getElementById("header-user").textContent = AVATARS[currentUser] + " " + currentUser;

  document.getElementById("my-page-avatar").textContent    = AVATARS[currentUser];
  document.getElementById("my-page-name").textContent      = currentUser;
  document.getElementById("their-page-avatar").textContent = AVATARS[otherUser];
  document.getElementById("their-page-name").textContent   = otherUser;

  const mja = document.getElementById("my-journal-avatar");
  const mjn = document.getElementById("my-journal-name");
  const tja = document.getElementById("their-journal-avatar");
  const tjn = document.getElementById("their-journal-name");
  if (mja) mja.textContent = AVATARS[currentUser];
  if (mjn) mjn.textContent = currentUser;
  if (tja) tja.textContent = AVATARS[otherUser];
  if (tjn) tjn.textContent = otherUser;

  updateDateDisplay();

  checkLockedUI();
  setInterval(checkLockedUI, 60000);
  setInterval(checkNewDay, 30000);
  // Backup refresh in case a realtime update is missed
  setInterval(function () {
    if (document.hidden) return;
    loadAttendance();
    loadJournal();
  }, 10000);
  setInterval(runAutoDelete, 60000);
  runAutoDelete();

  loadAttendance();
  subscribeAttendance();
  loadJournal();
  subscribeJournal();
  subscribeNotifications();
  loadFavourites();
  loadGallery();
  subscribeGallery();

  initPushNotifications();
}

// When the diary day rolls over while the app is open, turn to a fresh page
function checkNewDay() {
  const newKey = getJournalDayKey();
  if (newKey === todayKey) return;
  const wasOnToday = viewKey === todayKey;
  todayKey = newKey;
  subscribeAttendance();   // channels are filtered per day
  subscribeJournal();
  if (wasOnToday) {
    showDay(todayKey, "turn-forward");
    showToast("📖 A new day, a new page");
  } else {
    updateDateDisplay();
  }
}

function checkLockedUI() {
  // Saving is always allowed on today's page
  isLocked = false;
}

// ══════════════════════════════════════════════════════════
//  PUSH NOTIFICATIONS (OneSignal)
// ══════════════════════════════════════════════════════════

async function initPushNotifications() {
  // Wait for OneSignal SDK to be ready
  await waitForOneSignal();
  if (!window.OneSignal) { console.warn("OneSignal not loaded"); return; }

  try {
    await OneSignal.init({
      appId:                        ONESIGNAL_APP_ID,
      notifyButton:                 { enable: false },
      allowLocalhostAsSecureOrigin: true,
      serviceWorkerPath:            "/OneSignalSDKWorker.js"
    });

    // Tag this device with the current user name for targeting
    await OneSignal.User.addTag("user", currentUser);
    console.log("OneSignal ready for:", currentUser);

    // Check current permission state
    const state = await OneSignal.Notifications.permissionNative;

    if (state === "granted") {
      showToast("🔔 Notifications active");
    } else if (state !== "denied") {
      // Show our own prompt button instead of auto-asking
      showNotifPrompt();
    }
  } catch (err) {
    console.warn("OneSignal init error:", err);
  }
}

function waitForOneSignal() {
  return new Promise(function (resolve) {
    if (window.OneSignal) { resolve(); return; }
    let tries = 0;
    const interval = setInterval(function () {
      tries++;
      if (window.OneSignal) { clearInterval(interval); resolve(); }
      if (tries > 30)       { clearInterval(interval); resolve(); } // give up after 3s
    }, 100);
  });
}

function showNotifPrompt() {
  // Show a gentle banner asking user to enable notifications
  const banner = document.getElementById("notif-banner");
  banner.innerHTML = `🔔 Enable notifications to get alerts when the other person reaches home &nbsp;
    <button onclick="requestNotifPermission()" style="
      background:#fff; color:#1a6fc4; border:none; border-radius:12px;
      padding:5px 14px; font-weight:700; font-size:13px; cursor:pointer; margin-left:8px;">
      Enable
    </button>
    <button onclick="document.getElementById('notif-banner').classList.add('hidden')" style="
      background:transparent; color:rgba(255,255,255,.7); border:none;
      font-size:16px; cursor:pointer; margin-left:6px; padding:0 4px;">
      ✕
    </button>`;
  banner.classList.remove("hidden");
}

async function requestNotifPermission() {
  document.getElementById("notif-banner").classList.add("hidden");
  if (!window.OneSignal) return;
  try {
    const result = await OneSignal.Notifications.requestPermission();
    if (result) {
      await OneSignal.User.addTag("user", currentUser);
      showToast("🔔 Notifications enabled!");
    } else {
      showToast("Notifications blocked — check browser settings");
    }
  } catch (err) {
    console.warn("Permission request error:", err);
  }
}

// Send a push notification to the other person via OneSignal REST API
// We use a Supabase Edge Function as a proxy to hide the API key from the browser
async function sendPushToOther(title, message) {
  try {
    await fetch("https://onesignal.com/api/v1/notifications", {
      method:  "POST",
      headers: {
        "Content-Type":  "application/json",
        "Authorization": "Basic " + ONESIGNAL_API_KEY
      },
      body: JSON.stringify({
        app_id:             ONESIGNAL_APP_ID,
        filters:            [{ field: "tag", key: "user", relation: "=", value: otherUser }],
        headings:           { en: title },
        contents:           { en: message },
        ios_sound:          "default",
        android_sound:      "default",
        android_channel_id: "",
        url:                location.origin + "/"
      })
    });
  } catch (err) {
    console.warn("Push send failed:", err);
    // Silent fail — in-app banner still works as fallback
  }
}

// ── TABS (no longer used — single diary page) ────────────
function switchTab(name) {
  // kept for compatibility; no-op in new single-page layout
}

// ── LOCATION ──────────────────────────────────────────────
function getLocation() {
  return new Promise(function (resolve) {
    if (!navigator.geolocation) { resolve(""); return; }
    navigator.geolocation.getCurrentPosition(
      async function (pos) {
        const loc = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
        resolve(loc);
      },
      function () { resolve(""); },
      { timeout: 8000, maximumAge: 60000 }
    );
  });
}

async function reverseGeocode(lat, lon) {
  try {
    const res  = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`, {
      headers: { "Accept-Language": "en" }
    });
    const data = await res.json();
    const addr = data.address || {};
    const city    = addr.city || addr.town || addr.village || addr.county || "";
    const country = addr.country || "";
    return [city, country].filter(Boolean).join(", ");
  } catch {
    return "";
  }
}

// ── IMAGE COMPRESSION ─────────────────────────────────────
function compressImage(dataUrl, maxWidth, quality) {
  return new Promise(function (resolve) {
    maxWidth = maxWidth || 900;
    quality  = quality  || 0.75;
    const img = new Image();
    img.onload = function () {
      let w = img.width, h = img.height;
      if (w > maxWidth) { h = Math.round(h * maxWidth / w); w = maxWidth; }
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.src = dataUrl;
  });
}

function dataUrlToBlob(dataUrl) {
  const parts  = dataUrl.split(",");
  const mime   = parts[0].match(/:(.*?);/)[1];
  const binary = atob(parts[1]);
  const arr    = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) arr[i] = binary.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

// ══════════════════════════════════════════════════════════
//  ATTENDANCE
// ══════════════════════════════════════════════════════════

// ══════════════════════════════════════════════════════════
//  CAMERA
// ══════════════════════════════════════════════════════════

let cameraStream   = null;
let cameraFacing   = "user";   // "user" = front, "environment" = back
let activeCapType  = null;     // which type is being captured: "checkin" | "checkout"

function startCapture(type) {
  activeCapType = type;
  const titles  = { checkin: "📸 Check In Photo", checkout: "📸 Check Out Photo" };
  document.getElementById("camera-modal-title").textContent = titles[type] || "Take Photo";
  document.getElementById("camera-modal").classList.remove("hidden");
  startCameraStream();
}

async function startCameraStream() {
  // Stop any existing stream
  stopCameraStream();

  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: cameraFacing, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false
    });
    const video = document.getElementById("camera-video");
    video.srcObject = cameraStream;
    // Mirror preview for front camera so it looks natural (like a mirror)
    if (cameraFacing === "user") {
      video.classList.add("mirror");
    } else {
      video.classList.remove("mirror");
    }
  } catch (err) {
    // Camera not available or denied — fall back to file picker
    console.warn("Camera not available:", err);
    closeCamera();
    triggerFileUpload();
  }
}

function stopCameraStream() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(t => t.stop());
    cameraStream = null;
  }
}

function flipCamera() {
  cameraFacing = cameraFacing === "user" ? "environment" : "user";
  startCameraStream();
}

function closeCamera() {
  stopCameraStream();
  document.getElementById("camera-modal").classList.add("hidden");
}

function capturePhoto() {
  const video  = document.getElementById("camera-video");
  const canvas = document.getElementById("camera-canvas");
  canvas.width  = video.videoWidth  || 1280;
  canvas.height = video.videoHeight || 960;
  const ctx = canvas.getContext("2d");

  // Mirror front camera capture so it looks natural
  if (cameraFacing === "user") {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
  const timeStr = nowTimeStr();

  closeCamera();
  processCapturedPhoto(dataUrl, timeStr, activeCapType);
}

function triggerFileUpload() {
  // fallback: file input
  if (activeCapType) document.getElementById("my-" + activeCapType + "-input").click();
}

async function handleAttCapture(event, type) {
  // This handles the file-input fallback
  const file = event.target.files[0];
  if (!file) return;
  const timeStr = nowTimeStr();
  const reader  = new FileReader();
  reader.onload = async function (e) {
    const compressed = await compressImage(e.target.result);
    processCapturedPhoto(compressed, timeStr, type);
  };
  reader.readAsDataURL(file);
}

async function processCapturedPhoto(dataUrl, timeStr, type) {
  const compressed = await compressImage(dataUrl);
  pending[type] = { dataUrl: compressed, time: timeStr, timestamp: Date.now(), location: "" };

  document.getElementById("my-" + type + "-idle").classList.add("hidden");
  document.getElementById("my-" + type + "-done").classList.add("hidden");
  const wrap = document.getElementById("my-" + type + "-preview-wrap");
  wrap.classList.remove("hidden");
  document.getElementById("my-" + type + "-img").src = compressed;
  document.getElementById("my-" + type + "-preview-time").textContent = timeStr;

  // Get location in background — show "📍 Getting location..." on preview
  const locEl = document.getElementById("my-" + type + "-preview-time");
  locEl.textContent = timeStr + " · 📍 Getting location...";
  getLocation().then(function (loc) {
    if (pending[type]) pending[type].location = loc;
    locEl.textContent = timeStr + (loc ? " · 📍 " + loc : "");
  });
}

async function confirmAttendance(type) {
  if (!pending[type]) return;
  const btn = document.querySelector(`#my-${type}-preview-wrap .btn-primary`);
  btn.innerHTML = '<span class="spinner"></span> Uploading...';
  btn.disabled  = true;

  try {
    // 1. Upload photo to Supabase Storage
    const blob     = dataUrlToBlob(pending[type].dataUrl);
    const fileName = `${todayKey}/${currentUser}/${type}-${Date.now()}.jpg`;
    const { data: uploadData, error: uploadError } =
      await sb.storage.from("attendance-photos").upload(fileName, blob, {
        contentType:  "image/jpeg",
        upsert:       true
      });
    if (uploadError) throw uploadError;

    // 2. Get public URL
    const { data: urlData } = sb.storage.from("attendance-photos").getPublicUrl(fileName);
    const photoUrl = urlData.publicUrl;

    // 3. Upsert row in attendance table
    const { error: dbError } = await sb.from("attendance").upsert({
      day_key:   todayKey,
      user_name: currentUser,
      type,
      photo_url: photoUrl,
      time_str:  pending[type].time,
      location:  pending[type].location || "",
      ts:        pending[type].timestamp
    }, { onConflict: "day_key,user_name,type" });
    if (dbError) throw dbError;

    // 4. Notify other person
    await sendNotification(
      type === "checkin"
        ? `${AVATARS[currentUser]} ${currentUser} checked in at ${pending[type].time}${pending[type].location ? " · 📍 " + pending[type].location : ""}`
        : `${AVATARS[currentUser]} ${currentUser} checked out at ${pending[type].time}${pending[type].location ? " · 📍 " + pending[type].location : ""}`
    );

    // Push notification to other person's phone
    await sendPushToOther(
      type === "checkin"
        ? `${AVATARS[currentUser]} ${currentUser} has arrived at office`
        : `${AVATARS[currentUser]} ${currentUser} has left office`,
      type === "checkin"
        ? `Checked in at ${pending[type].time}${pending[type].location ? "\n📍 " + pending[type].location : ""} 🟢`
        : `Checked out at ${pending[type].time}${pending[type].location ? "\n📍 " + pending[type].location : ""} 🔴`
    );

    showMyAttDone(type, pending[type].dataUrl, pending[type].time);
    pending[type] = null;
    showToast(type === "checkin" ? "🟢 Checked in!" : "🔴 Checked out!");
  } catch (err) {
    showToast("❌ Upload failed. Check connection.");
    console.error(err);
    btn.innerHTML = type === "checkin" ? "✅ Confirm Check In" : "✅ Confirm Check Out";
    btn.disabled  = false;
  }
}

function showMyAttDone(type, imgSrc, time, location) {
  document.getElementById("my-" + type + "-idle").classList.add("hidden");
  document.getElementById("my-" + type + "-preview-wrap").classList.add("hidden");
  const done = document.getElementById("my-" + type + "-done");
  done.classList.remove("hidden");
  document.getElementById("my-" + type + "-done-img").src = imgSrc;
  const timeEl = document.getElementById("my-" + type + "-done-time");
  timeEl.textContent = time + (location ? " · 📍 " + location : "");
}

function retakePhoto(type) {
  // Hide done state, show idle, open camera
  document.getElementById("my-" + type + "-done").classList.add("hidden");
  document.getElementById("my-" + type + "-idle").classList.remove("hidden");
  startCapture(type);
}

async function markReachedHome() {
  const btn = document.querySelector("#my-home-idle .att-snap-btn");
  btn.innerHTML = '<span class="spinner"></span>';
  btn.disabled  = true;
  const timeStr = nowTimeStr();
  try {
    const { error } = await sb.from("attendance").upsert({
      day_key:   todayKey,
      user_name: currentUser,
      type:      "home",
      time_str:  timeStr,
      ts:        Date.now()
    }, { onConflict: "day_key,user_name,type" });
    if (error) throw error;

    await sendNotification(
      `${AVATARS[currentUser]} ${currentUser} reached home safely at ${timeStr} 🏠`
    );

    // Push notification to other person's phone
    await sendPushToOther(
      `${currentUser} reached home safely 🏠`,
      `Arrived home at ${timeStr}`
    );

    document.getElementById("my-home-idle").classList.add("hidden");
    document.getElementById("my-home-done").classList.remove("hidden");
    document.getElementById("my-home-done-time").textContent = timeStr;
    showToast("🏠 Reached home marked!");
  } catch (err) {
    showToast("❌ Save failed.");
    btn.innerHTML = '<div class="att-snap-btn-inner"><span>🏠</span><span>I\'m Home</span></div>';
    btn.disabled  = false;
  }
}

// ── LOAD + SUBSCRIBE ATTENDANCE ───────────────────────────
async function loadAttendance() {
  const { data } = await sb.from("attendance")
    .select("*")
    .eq("day_key", viewKey);
  if (!data) return;
  applyAttendanceRows(data);
}

function subscribeAttendance() {
  sb.channel("attendance-" + todayKey)
    .on("postgres_changes", {
      event:  "*",
      schema: "public",
      table:  "attendance",
      filter: `day_key=eq.${todayKey}`
    }, function (payload) {
      if (payload.new) applyAttendanceRows([payload.new]);
    })
    .subscribe();
}

function applyAttendanceRows(rows) {
  rows.forEach(function (row) {
    if (row.user_name === currentUser) renderMyAttRow(row);
    else                               renderTheirAttRow(row);
  });
  // Recalculate duration after applying rows
  recalcDurations();
}

// Store latest rows for duration calc
const attState = { my: {}, their: {} };

function renderMyAttRow(row) {
  attState.my[row.type] = row;
  if (row.type === "checkin" || row.type === "checkout") {
    if (!pending[row.type]) {
      showMyAttDone(row.type, row.photo_url, row.time_str, row.location);
    }
  }
  if (row.type === "home") {
    document.getElementById("my-home-idle").classList.add("hidden");
    document.getElementById("my-home-done").classList.remove("hidden");
    document.getElementById("my-home-done-time").textContent = row.time_str;
  }
}

function renderTheirAttRow(row) {
  attState.their[row.type] = row;

  if (row.type === "checkin") {
    document.getElementById("their-checkin-empty").classList.add("hidden");
    document.getElementById("their-checkin-done").classList.remove("hidden");
    document.getElementById("their-checkin-done-img").src = row.photo_url;
    document.getElementById("their-checkin-done-time").textContent = row.time_str + (row.location ? " · 📍 " + row.location : "");
    document.getElementById("their-checkin-hint").textContent = "Arrived at office";
  }
  if (row.type === "checkout") {
    document.getElementById("their-checkout-empty").classList.add("hidden");
    document.getElementById("their-checkout-done").classList.remove("hidden");
    document.getElementById("their-checkout-done-img").src = row.photo_url;
    document.getElementById("their-checkout-done-time").textContent = row.time_str + (row.location ? " · 📍 " + row.location : "");
    document.getElementById("their-checkout-hint").textContent = "Left office";
  }
  if (row.type === "home") {
    document.getElementById("their-home-empty").classList.add("hidden");
    document.getElementById("their-home-done").classList.remove("hidden");
    document.getElementById("their-home-done-time").textContent = row.time_str;
    document.getElementById("their-home-hint").textContent = "Safe at home 🏠";
  }
}

function recalcDurations() {
  calcDuration("my",    attState.my);
  calcDuration("their", attState.their);
}

function calcDuration(side, data) {
  const card = document.getElementById(side + "-duration-card");
  const ci   = data.checkin, co = data.checkout;
  if (ci && co && ci.ts && co.ts && co.ts > ci.ts) {
    document.getElementById(side + "-duration-value").textContent = formatDuration(co.ts - ci.ts);
    card.classList.remove("hidden");
  } else {
    card.classList.add("hidden");
  }
}

function formatDuration(ms) {
  const mins = Math.floor(ms / 60000);
  const h = Math.floor(mins / 60), m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

// ── FAVOURITE ATTENDANCE PHOTO ────────────────────────────
async function favAttendancePhoto(type, side) {
  const userId = side === "my" ? currentUser : otherUser;
  const { data } = await sb.from("attendance")
    .select("*")
    .eq("day_key", todayKey)
    .eq("user_name", userId)
    .eq("type", type)
    .single();
  if (!data || !data.photo_url) { showToast("No photo to save"); return; }

  const { error } = await sb.from("favourites").insert({
    owner_user: currentUser,
    kind:       "att_photo",
    from_user:  userId,
    day_key:    todayKey,
    photo_url:  data.photo_url,
    att_type:   type,
    time_str:   data.time_str
  });
  if (error) { showToast("❌ Could not save"); console.error(error); return; }

  // Mark as favourited so auto-delete skips it
  await sb.from("attendance")
    .update({ favourited: true })
    .eq("day_key", todayKey)
    .eq("user_name", userId)
    .eq("type", type);

  const btnId = (side === "my" ? "my" : "their") + "-" + type + "-fav-btn";
  const btn   = document.getElementById(btnId);
  if (btn) btn.classList.add("starred");
  showToast("⭐ Saved to Favourites!");
}

// ══════════════════════════════════════════════════════════
//  NOTIFICATIONS
// ══════════════════════════════════════════════════════════
async function sendNotification(message) {
  await sb.from("notifications").insert({
    day_key:   todayKey,
    to_user:   otherUser,
    from_user: currentUser,
    message
  });
}

function subscribeNotifications() {
  sb.channel("notifs-" + currentUser)
    .on("postgres_changes", {
      event:  "INSERT",
      schema: "public",
      table:  "notifications",
      filter: `to_user=eq.${currentUser}`
    }, function (payload) {
      if (payload.new && !payload.new.is_read) {
        showNotifBanner(payload.new.message);
        sb.from("notifications").update({ is_read: true }).eq("id", payload.new.id);
      }
    })
    .subscribe();
}

function showNotifBanner(msg) {
  const banner = document.getElementById("notif-banner");
  banner.textContent = "🔔 " + msg;
  banner.classList.remove("hidden");
  clearTimeout(window._notifTimer);
  window._notifTimer = setTimeout(() => banner.classList.add("hidden"), 7000);
}

// ══════════════════════════════════════════════════════════
//  JOURNAL
// ══════════════════════════════════════════════════════════
async function loadJournal() {
  const { data } = await sb.from("journal")
    .select("*")
    .eq("day_key", viewKey);
  if (!data) return;
  data.forEach(function (row) {
    if (row.user_name === currentUser) renderMyJournalRow(row);
    else                               renderTheirJournalRow(row);
  });
  loadReactions();
  loadReplies();
}

function subscribeJournal() {
  sb.channel("journal-" + todayKey)
    .on("postgres_changes", {
      event:  "*",
      schema: "public",
      table:  "journal",
      filter: `day_key=eq.${todayKey}`
    }, function (payload) {
      if (!payload.new) return;
      if (payload.new.user_name === currentUser) renderMyJournalRow(payload.new);
      else                                        renderTheirJournalRow(payload.new);
    })
    .on("postgres_changes", {
      event:  "*",
      schema: "public",
      table:  "reactions",
      filter: `day_key=eq.${todayKey}`
    }, () => loadReactions())
    .on("postgres_changes", {
      event:  "INSERT",
      schema: "public",
      table:  "replies",
      filter: `day_key=eq.${todayKey}`
    }, () => loadReplies())
    .subscribe();
}

function renderMyJournalRow(row) {
  const ta = document.getElementById("my-journal-text");
  if (!ta.value) {
    ta.value = row.entry_text || "";
    document.getElementById("my-journal-chars").textContent =
      (row.entry_text || "").length + " / 1000";
  }
  document.getElementById("my-journal-saved").classList.remove("hidden");
}

function renderTheirJournalRow(row) {
  const div    = document.getElementById("their-journal-text");
  const footer = document.getElementById("their-journal-footer");
  if (row.entry_text) {
    div.innerHTML = escHtml(row.entry_text).replace(/\n/g, "<br>");
    if (footer) footer.style.display = "flex";
  }
}

async function loadReactions() {
  const { data } = await sb.from("reactions")
    .select("*")
    .eq("day_key", viewKey)
    .eq("target_user", currentUser);
  if (!data || !data.length) return;
  document.getElementById("my-journal-reactions-card").classList.remove("hidden");
  document.getElementById("my-journal-reactions").innerHTML = data
    .map(r => `<span class="reaction-chip">${r.emoji} <b>${r.from_user}</b></span>`)
    .join("");
}

async function loadReplies() {
  const { data } = await sb.from("replies")
    .select("*")
    .eq("day_key", viewKey)
    .eq("target_user", currentUser)
    .order("created_at", { ascending: true });
  if (!data || !data.length) return;
  document.getElementById("my-journal-reactions-card").classList.remove("hidden");
  document.getElementById("my-journal-replies").innerHTML = data
    .map(r => `<div class="reply-item"><div class="reply-author">${escHtml(r.from_user)}</div>${escHtml(r.reply_text)}</div>`)
    .join("");
}

async function saveJournal() {
  if (viewKey !== todayKey) { showToast("You can only write on today's page"); return; }
  const text = document.getElementById("my-journal-text").value.trim();
  if (!text) { showToast("Write something first!"); return; }

  const btn = document.getElementById("save-journal-btn");
  btn.innerHTML = '<span class="spinner"></span> Saving...';
  btn.disabled  = true;

  const { error } = await sb.from("journal").upsert({
    day_key:    todayKey,
    user_name:  currentUser,
    entry_text: text,
    updated_at: new Date().toISOString()
  }, { onConflict: "day_key,user_name" });

  btn.innerHTML = "Save ✦";
  btn.disabled  = false;

  if (error) { showToast("❌ Save failed: " + (error.message || "check connection")); console.error(error); return; }
  document.getElementById("my-journal-saved").classList.remove("hidden");
  showToast("✍️ Entry saved!");
  // Notify other person that diary was updated
  await sendNotification(`${AVATARS[currentUser]} ${currentUser} wrote in the diary ✍️`);
}

async function reactToJournal(emoji) {
  const { error } = await sb.from("reactions").upsert({
    day_key:     todayKey,
    target_user: otherUser,
    from_user:   currentUser,
    emoji
  }, { onConflict: "day_key,target_user,from_user" });
  if (!error) showToast(emoji + " Reaction sent!");
}

let replyOpen = false;
function toggleReplyBox() {
  replyOpen = !replyOpen;
  document.getElementById("their-journal-reply-box").classList.toggle("hidden", !replyOpen);
  if (replyOpen) document.getElementById("their-journal-reply-input").focus();
}

async function replyToJournal() {
  const input = document.getElementById("their-journal-reply-input");
  const text  = input.value.trim();
  if (!text) return;
  const { error } = await sb.from("replies").insert({
    day_key:     todayKey,
    target_user: otherUser,
    from_user:   currentUser,
    reply_text:  text
  });
  if (!error) {
    input.value = "";
    replyOpen = false;
    document.getElementById("their-journal-reply-box").classList.add("hidden");
    showToast("💬 Reply sent!");
  }
}

async function favouriteTheirJournal() {
  const { data } = await sb.from("journal")
    .select("entry_text")
    .eq("day_key", todayKey)
    .eq("user_name", otherUser)
    .single();
  if (!data) { showToast("No entry to save yet"); return; }

  await sb.from("favourites").insert({
    owner_user: currentUser,
    kind:       "entry",
    from_user:  otherUser,
    day_key:    todayKey,
    entry_text: data.entry_text
  });
  showToast("⭐ Entry saved to Favourites!");
}

// ══════════════════════════════════════════════════════════
//  FAVOURITES (compact, embedded in right diary page)
// ══════════════════════════════════════════════════════════
async function loadFavourites() {
  const grid = document.getElementById("favourites-grid");
  if (!grid) return;
  grid.innerHTML = `<div class="empty-favourites-sm">⏳ Loading…</div>`;

  const { data, error } = await sb.from("favourites")
    .select("*")
    .eq("owner_user", currentUser)
    .order("created_at", { ascending: false });

  if (error || !data || !data.length) {
    grid.innerHTML = `<div class="empty-favourites-sm">⭐ Nothing starred yet.</div>`;
    return;
  }

  grid.innerHTML = data.map(function (item) {
    if (item.kind === "att_photo") {
      const label = item.att_type === "checkin" ? "🟢 Day In" : "🔴 Day Out";
      return `<div class="fav-card">
        <img src="${item.photo_url}" loading="lazy" />
        <div class="fav-card-body">
          <div class="fav-card-author">${AVATARS[item.from_user]||""} ${escHtml(item.from_user)} · ${label}</div>
          <div class="fav-card-date">${formatDisplayDate(item.day_key)}</div>
          ${item.time_str ? `<div class="fav-card-meta">🕐 ${escHtml(item.time_str)}</div>` : ""}
          <a href="${item.photo_url}" download="${escHtml(item.from_user)}-${item.att_type}-${item.day_key}.jpg" class="btn-text" target="_blank">⬇ Save</a>
        </div></div>`;
    } else {
      return `<div class="fav-card">
        <div class="fav-card-body">
          <div class="fav-card-author">${AVATARS[item.from_user]||""} ${escHtml(item.from_user)}</div>
          <div class="fav-card-date">${formatDisplayDate(item.day_key)}</div>
          <div class="fav-card-text">${escHtml(item.entry_text||"").replace(/\n/g,"<br>")}</div>
        </div></div>`;
    }
  }).join("");
}

// ══════════════════════════════════════════════════════════
//  AUTO-DELETE at 2AM IST
// ══════════════════════════════════════════════════════════
async function runAutoDelete() {
  const ist = getNowIST();
  if (ist.getHours() !== 2 || ist.getMinutes() > 4) return;

  const expiredKey = shiftDayKey(ist.key, -1);

  // Delete attendance photos that were NOT favourited
  const { data: rows } = await sb.from("attendance")
    .select("id, user_name, type, photo_url, favourited")
    .eq("day_key", expiredKey);

  if (!rows) return;

  for (const row of rows) {
    if (row.type !== "home" && !row.favourited && row.photo_url) {
      // Delete from Storage
      const path = row.photo_url.split("/attendance-photos/")[1];
      if (path) await sb.storage.from("attendance-photos").remove([path]);
      // Null out the URL in DB
      await sb.from("attendance").update({ photo_url: null }).eq("id", row.id);
    }
  }

  // Delete old journal entries not saved to favourites
  // (keep the text rows lightweight — they're tiny)
}

// ── UTILITIES ─────────────────────────────────────────────
function showToast(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
}

function escHtml(str) {
  return String(str)
    .replace(/&/g,"&amp;").replace(/</g,"&lt;")
    .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

// ══════════════════════════════════════════════════════════
//  PHOTOS TAB  —  bulk upload, gallery, ZIP download
// ══════════════════════════════════════════════════════════

// ── State ─────────────────────────────────────────────────
let galleryPhotos    = [];   // full list fetched from DB
let selectedPhotoIds = new Set();

// ══════════════════════════════════════════════════════════
//  DRAG & DROP
// ══════════════════════════════════════════════════════════
function onDragOver(e) {
  e.preventDefault();
  document.getElementById("upload-zone").classList.add("drag-over");
}

function onDragLeave(e) {
  document.getElementById("upload-zone").classList.remove("drag-over");
}

function onDrop(e) {
  e.preventDefault();
  document.getElementById("upload-zone").classList.remove("drag-over");
  const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith("image/"));
  if (files.length) uploadFiles(files);
}

function handleBulkFileSelect(e) {
  const files = Array.from(e.target.files);
  e.target.value = "";          // allow re-selecting the same files
  if (files.length) uploadFiles(files);
}

// ══════════════════════════════════════════════════════════
//  UPLOAD
// ══════════════════════════════════════════════════════════
async function uploadFiles(files) {
  if (!files.length) return;

  const wrap    = document.getElementById("upload-progress-wrap");
  const bar     = document.getElementById("upload-progress-bar");
  const label   = document.getElementById("upload-progress-label");
  const counter = document.getElementById("upload-progress-count");

  wrap.classList.remove("hidden");
  bar.style.width = "0%";

  let processed = 0, done = 0, lastError = "";
  const total = files.length;

  for (const file of files) {
    label.textContent   = `Uploading "${file.name}"…`;
    counter.textContent = `${processed} / ${total}`;

    try {
      // Compress before upload (max 1600px wide)
      const dataUrl    = await readFileAsDataUrl(file);
      const compressed = await compressImage(dataUrl, 1600, 0.85);
      const blob       = dataUrlToBlob(compressed);

      const safeName    = file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9._-]/g, "_") + ".jpg";
      const storagePath = `${GALLERY_PREFIX}${currentUser}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${safeName}`;

      const { error: uploadErr } = await sb.storage
        .from(GALLERY_BUCKET)
        .upload(storagePath, blob, { contentType: "image/jpeg", upsert: false });
      if (uploadErr) throw uploadErr;

      const { data: urlData } = sb.storage.from(GALLERY_BUCKET).getPublicUrl(storagePath);

      const { error: dbErr } = await sb.from("photos").insert({
        uploaded_by:  currentUser,
        file_name:    safeName,
        storage_path: storagePath,
        photo_url:    urlData.publicUrl,
        file_size:    blob.size
      });
      if (dbErr) throw dbErr;

      done++;
    } catch (err) {
      lastError = (err && err.message) || String(err);
      console.error("Upload failed for", file.name, err);
    }

    processed++;
    bar.style.width = Math.round((processed / total) * 100) + "%";
    counter.textContent = `${processed} / ${total}`;
  }

  counter.textContent = "";
  if (done === total) {
    label.textContent = `✅ All ${done} uploaded!`;
    showToast(`📸 ${done} photo${done !== 1 ? "s" : ""} uploaded!`);
    setTimeout(() => wrap.classList.add("hidden"), 2500);
  } else {
    // Keep the error visible so it isn't missed
    label.textContent = `⚠️ ${done} of ${total} uploaded. Error: ${lastError}`;
    showToast(`❌ ${total - done} photo${total - done !== 1 ? "s" : ""} failed`);
  }
  // Notify other person — realtime will refresh their gallery automatically
  if (done > 0) {
    await sendNotification(`${AVATARS[currentUser]} ${currentUser} uploaded ${done} photo${done !== 1 ? "s" : ""} 📸`);
  }
  loadGallery();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = e => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ══════════════════════════════════════════════════════════
//  SUBSCRIBE GALLERY — realtime + polling fallback
// ══════════════════════════════════════════════════════════
// Bulk photos live in the same (working, public) bucket as attendance photos,
// in their own folder. The 2AM auto-delete only touches attendance rows, not these.
const GALLERY_BUCKET = "attendance-photos";
const GALLERY_PREFIX = "gallery/";

let _galleryPollTimer = null;
let _gallerySignature = null;

function subscribeGallery() {
  // Realtime channel
  sb.channel("gallery-realtime")
    .on("postgres_changes", {
      event:  "*",
      schema: "public",
      table:  "photos"
    }, function () {
      loadGallery();
    })
    .subscribe(function (status) {
      if (status === "SUBSCRIBED") {
        console.log("Gallery realtime connected");
      }
    });

  // Polling fallback every 8 seconds — catches cases where
  // realtime fails silently (firewall, Supabase plan limits, etc.)
  clearInterval(_galleryPollTimer);
  _galleryPollTimer = setInterval(loadGallery, 8000);
}

// ══════════════════════════════════════════════════════════
//  LOAD GALLERY — shared between both users
// ══════════════════════════════════════════════════════════
async function loadGallery() {
  const grid = document.getElementById("photos-grid");
  if (!grid) return;

  // Only show loading state on first load (grid is currently empty)
  if (_gallerySignature === null) {
    grid.innerHTML = `<div class="empty-photos"><span style="font-size:28px;opacity:.4">⏳</span><p>Loading…</p></div>`;
  }

  const { data, error } = await sb
    .from("photos")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    grid.innerHTML = `<div class="empty-photos">
      <span style="font-size:28px;opacity:.4">⚙️</span>
      <p style="font-family:Lora,serif;font-size:13px;color:#9a7855">
        <b>Couldn't load photos:</b> ${escHtml(error.message || "")}
      </p></div>`;
    console.error("photos table error:", error);
    return;
  }

  const rows = data || [];
  const signature = rows.map(p => p.id).join(",");
  if (signature === _gallerySignature && grid.querySelector(".photo-card")) return; // nothing changed
  _gallerySignature = signature;

  galleryPhotos = rows;
  // Keep selection for photos that still exist
  const stillThere = new Set(rows.map(p => p.id));
  selectedPhotoIds.forEach(id => { if (!stillThere.has(id)) selectedPhotoIds.delete(id); });

  const zipBtn = document.getElementById("btn-download-zip");
  if (zipBtn) zipBtn.disabled = galleryPhotos.length === 0;

  if (!galleryPhotos.length) {
    grid.innerHTML = `<div class="empty-photos"><span>🖼️</span><p>No photos yet — upload some!</p></div>`;
    return;
  }

  grid.innerHTML = galleryPhotos.map(p => {
    const uploaderLabel = `${AVATARS[p.uploaded_by] || ""} ${escHtml(p.uploaded_by)}`;
    const isOwner = p.uploaded_by === currentUser;
    return `
    <div class="photo-card" id="pcard-${p.id}" onclick="toggleSelect(${p.id})">
      <img src="${p.photo_url}" loading="lazy" alt="${escHtml(p.file_name)}" />
      <div class="photo-card-check"></div>
      <!-- Uploader tag — always visible at bottom of polaroid -->
      <div class="photo-card-uploader">${uploaderLabel}</div>
      <div class="photo-card-overlay">
        <div class="photo-card-actions">
          <button class="photo-action-btn" title="View"
            onclick="event.stopPropagation(); openLightbox(${p.id})">🔍</button>
          <a class="photo-action-btn" href="${p.photo_url}"
            download="${escHtml(p.file_name)}" target="_blank"
            onclick="event.stopPropagation()" title="Download this photo">⬇</a>
          ${isOwner
            ? `<button class="photo-action-btn delete" title="Delete"
                onclick="event.stopPropagation(); deletePhoto(${p.id}, '${escHtml(p.storage_path)}')">🗑</button>`
            : ""}
        </div>
      </div>
    </div>`;
  }).join("");

  // Re-apply selection after redraw
  selectedPhotoIds.forEach(id => {
    const card = document.getElementById("pcard-" + id);
    if (card) card.classList.add("selected");
  });
  updateSelectBar();
}

// ══════════════════════════════════════════════════════════
//  SELECTION
// ══════════════════════════════════════════════════════════
function toggleSelect(id) {
  if (selectedPhotoIds.has(id)) {
    selectedPhotoIds.delete(id);
    document.getElementById("pcard-" + id).classList.remove("selected");
  } else {
    selectedPhotoIds.add(id);
    document.getElementById("pcard-" + id).classList.add("selected");
  }
  updateSelectBar();
}

function toggleSelectAll() {
  const allSelected = selectedPhotoIds.size === galleryPhotos.length;
  if (allSelected) {
    clearSelection();
  } else {
    galleryPhotos.forEach(p => {
      selectedPhotoIds.add(p.id);
      const card = document.getElementById("pcard-" + p.id);
      if (card) card.classList.add("selected");
    });
    updateSelectBar();
  }
}

function clearSelection() {
  selectedPhotoIds.forEach(id => {
    const card = document.getElementById("pcard-" + id);
    if (card) card.classList.remove("selected");
  });
  selectedPhotoIds.clear();
  updateSelectBar();
}

function updateSelectBar() {
  const bar   = document.getElementById("photos-select-bar");
  const count = document.getElementById("photos-select-count");
  const selBtn = bar.querySelector(".btn-select-all");

  if (selectedPhotoIds.size > 0) {
    bar.classList.remove("hidden");
    count.textContent = `${selectedPhotoIds.size} selected`;
    if (selBtn) {
      selBtn.textContent = selectedPhotoIds.size === galleryPhotos.length
        ? "Deselect All" : "Select All";
    }
  } else {
    bar.classList.add("hidden");
  }
}

// ══════════════════════════════════════════════════════════
//  DELETE
// ══════════════════════════════════════════════════════════
async function deletePhoto(id, storagePath) {
  if (!confirm("Delete this photo? This cannot be undone.")) return;

  const { error: stErr } = await sb.storage
    .from(GALLERY_BUCKET)
    .remove([storagePath]);
  if (stErr) console.warn("Storage delete error:", stErr);

  const { error: dbErr } = await sb.from("photos").delete().eq("id", id);
  if (dbErr) { showToast("❌ Delete failed"); console.error(dbErr); return; }

  showToast("🗑 Photo deleted");
  loadGallery();
}

async function deleteSelectedPhotos() {
  if (!selectedPhotoIds.size) return;
  if (!confirm(`Delete ${selectedPhotoIds.size} photo${selectedPhotoIds.size !== 1 ? "s" : ""}? This cannot be undone.`)) return;

  const toDelete = galleryPhotos.filter(p => selectedPhotoIds.has(p.id));
  const paths    = toDelete.map(p => p.storage_path);
  const ids      = toDelete.map(p => p.id);

  if (paths.length) {
    const { error: stErr } = await sb.storage.from(GALLERY_BUCKET).remove(paths);
    if (stErr) console.warn("Storage delete error:", stErr);
  }

  const { error: dbErr } = await sb.from("photos").delete().in("id", ids);
  if (dbErr) { showToast("❌ Delete failed"); console.error(dbErr); return; }

  showToast(`🗑 ${ids.length} photo${ids.length !== 1 ? "s" : ""} deleted`);
  loadGallery();
}

// ══════════════════════════════════════════════════════════
//  ZIP DOWNLOAD
// ══════════════════════════════════════════════════════════
async function downloadAllAsZip() {
  if (!galleryPhotos.length) return;
  await buildAndDownloadZip(galleryPhotos, "our-photos.zip");
}

async function downloadSelectedAsZip() {
  const subset = galleryPhotos.filter(p => selectedPhotoIds.has(p.id));
  if (!subset.length) return;
  await buildAndDownloadZip(subset, "selected-photos.zip");
}

async function buildAndDownloadZip(photos, zipName) {
  const btn   = document.getElementById("btn-download-zip");
  const wrap  = document.getElementById("upload-progress-wrap");
  const bar   = document.getElementById("upload-progress-bar");
  const label = document.getElementById("upload-progress-label");
  const counter = document.getElementById("upload-progress-count");

  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Building ZIP…'; }
  wrap.classList.remove("hidden");
  bar.style.width = "0%";

  const zip   = new JSZip();
  const total = photos.length;
  let done    = 0;
  const usedNames = {};

  for (const photo of photos) {
    label.textContent   = `Fetching "${photo.file_name}"…`;
    counter.textContent = `${done} / ${total}`;

    try {
      const resp = await fetch(photo.photo_url);
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const blob = await resp.blob();

      // Deduplicate file names inside the ZIP
      let name = photo.file_name;
      if (usedNames[name] !== undefined) {
        usedNames[name]++;
        const dot = name.lastIndexOf(".");
        name = dot > -1
          ? name.slice(0, dot) + `_${usedNames[photo.file_name]}` + name.slice(dot)
          : name + `_${usedNames[photo.file_name]}`;
      } else {
        usedNames[name] = 0;
      }

      zip.file(name, blob);
    } catch (err) {
      console.error("ZIP fetch failed for", photo.file_name, err);
    }

    done++;
    bar.style.width = Math.round((done / total) * 100) + "%";
    counter.textContent = `${done} / ${total}`;
  }

  label.textContent   = "📦 Compressing…";
  counter.textContent = "";

  const content = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });

  // Trigger download
  const url  = URL.createObjectURL(content);
  const link = document.createElement("a");
  link.href     = url;
  link.download = zipName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);

  label.textContent = "✅ ZIP ready!";
  setTimeout(() => wrap.classList.add("hidden"), 2500);

  if (btn) { btn.disabled = false; btn.innerHTML = '<span class="zip-icon">📦</span> Download ZIP'; }
  showToast(`📦 ZIP downloaded (${done} photo${done !== 1 ? "s" : ""})`);
}

// ══════════════════════════════════════════════════════════
//  LIGHTBOX
// ══════════════════════════════════════════════════════════
function openLightbox(id) {
  const photo = galleryPhotos.find(p => p.id === id);
  if (!photo) return;

  // Build lightbox if not present
  let lb = document.getElementById("photo-lightbox");
  if (!lb) {
    lb = document.createElement("div");
    lb.id = "photo-lightbox";
    lb.className = "photo-lightbox hidden";
    lb.innerHTML = `
      <div class="lightbox-inner">
        <button class="lightbox-close" onclick="closeLightbox()">✕</button>
        <img id="lightbox-img" src="" alt="" />
        <div id="lightbox-caption" class="lightbox-caption"></div>
        <div class="lightbox-actions">
          <a id="lightbox-dl" class="lightbox-btn green" download>⬇ Download</a>
        </div>
      </div>`;
    lb.addEventListener("click", function (e) {
      if (e.target === lb) closeLightbox();
    });
    document.body.appendChild(lb);
  }

  document.getElementById("lightbox-img").src       = photo.photo_url;
  document.getElementById("lightbox-img").alt       = photo.file_name;
  document.getElementById("lightbox-caption").textContent =
    `${AVATARS[photo.uploaded_by] || ""} ${photo.uploaded_by}  ·  ${photo.file_name}`;
  const dlLink = document.getElementById("lightbox-dl");
  dlLink.href     = photo.photo_url;
  dlLink.download = photo.file_name;

  lb.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeLightbox() {
  const lb = document.getElementById("photo-lightbox");
  if (lb) lb.classList.add("hidden");
  document.body.style.overflow = "";
}

// Close lightbox on Escape key
document.addEventListener("keydown", function (e) {
  if (e.key === "Escape") closeLightbox();
});
