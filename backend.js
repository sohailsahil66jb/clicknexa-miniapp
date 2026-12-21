/*
  ClickNexa -> Supabase connector.
  index.html mein, aakhri </script> ke BAAD aur </body> se PEHLE yeh line lagayein:
      <script src="backend.js"></script>
  (backend.js ko index.html ke saath usi folder mein upload karein.)
  Yeh file purane local-coins wale functions ki jagah server wale functions lagati hai.
*/

const CN_API  = "https://mniljvzgjwtsojxwvtdb.supabase.co/functions/v1/clicknexa-api"; // apna project URL check karein
const CN_ANON = "PASTE_YOUR_SUPABASE_ANON_KEY_HERE"; // Project Settings > API > anon / publishable key (service_role NAHI)
const CN_APP_SHORT = ""; // BotFather /newapp wala short name (referral ke liye). Khali ho to purana ?start= link chalega.

/* ---------- network ---------- */
async function cnCall(action, extra) {
  if (!tg || !tg.initData) throw { code: "auth" };
  let res;
  try {
    res = await fetch(CN_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": CN_ANON, "Authorization": "Bearer " + CN_ANON },
      body: JSON.stringify(Object.assign({ action: action, initData: tg.initData }, extra || {}))
    });
  } catch (e) { throw { code: "network" }; }
  let data = null;
  try { data = await res.json(); } catch (e) {}
  if (!data || !data.success) throw Object.assign({ code: (data && data.error) || "server" }, data || {});
  return data;
}

const CN_MSG = {
  network: "No internet connection",
  auth: "Please open the app through Telegram first.",
  banned: "Your account is blocked.",
  daily_limit: "Daily limit reached (50 ads). Come back tomorrow.",
  already_watched: "You have already watched this video.",
  slow_down: "Too many requests. Please wait a moment.",
  too_fast: "Please watch the full advertisement.",
  not_verified: "Reward is still being verified. Please try again in a moment.",
  claimed: "Already claimed today. Come back tomorrow.",
  server: "Server error. Please try again."
};
function cnErr(e) { return CN_MSG[e && e.code] || "Something went wrong. Please try again."; }

/* naye messages ka Urdu (UR original script mein hai) */
try {
  if (typeof UR !== "undefined") Object.assign(UR, {
    "Telegram account connected.": "ٹیلیگرام اکاؤنٹ جڑ گیا۔",
    "Could not connect to the server. Please reopen the app.": "سرور سے رابطہ نہیں ہو سکا۔ براہِ کرم ایپ دوبارہ کھولیں۔",
    "Your account is blocked.": "آپ کا اکاؤنٹ بلاک ہے۔",
    "Daily limit reached (50 ads). Come back tomorrow.": "روزانہ حد پوری ہو گئی (50 اشتہارات)۔ کل دوبارہ آئیں۔",
    "You have already watched this video.": "آپ یہ ویڈیو پہلے دیکھ چکے ہیں۔",
    "Too many requests. Please wait a moment.": "بہت زیادہ درخواستیں۔ تھوڑا انتظار کریں۔",
    "Please watch the full advertisement.": "براہِ کرم پورا اشتہار دیکھیں۔",
    "Reward is still being verified. Please try again in a moment.": "انعام کی تصدیق ہو رہی ہے۔ تھوڑی دیر بعد کوشش کریں۔",
    "Already claimed today. Come back tomorrow.": "آج کا بونس حاصل کیا جا چکا ہے۔ کل دوبارہ آئیں۔",
    "Server error. Please try again.": "سرور میں مسئلہ ہے۔ دوبارہ کوشش کریں۔",
    "Something went wrong. Please try again.": "کچھ غلط ہو گیا۔ دوبارہ کوشش کریں۔",
    "Ad could not be completed. Please try again.": "اشتہار مکمل نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
    "Checking your reward...": "آپ کا انعام چیک ہو رہا ہے...",
    "Advertisement is starting...": "اشتہار شروع ہو رہا ہے...",
    "Withdrawal is being processed...": "ودڈرال کی درخواست بھیجی جا رہی ہے..."
  });
} catch (e) {}

/* ---------- state ---------- */
function cnLocalKey() { return "clicknexa_local_" + (currentUser ? currentUser.id : "guest"); }
function cnLoadLocal() {
  try { return JSON.parse(localStorage.getItem(cnLocalKey()) || "{}"); } catch (e) { return {}; }
}
// Sirf kam ahem cheezein phone par rehti hain (download khola ya nahi, task ki tick). Coins kabhi nahi.
function saveState() {
  try {
    localStorage.setItem(cnLocalKey(), JSON.stringify({ dlOpened: !!state.dlOpened, tasksDone: state.tasksDone }));
  } catch (e) {}
}
function loadState() {}

function cnApply(s) {
  if (!s) return;
  const prevTasks = state.tasksDone, prevDl = state.dlOpened;
  state = Object.assign({}, state, s);
  state.tasksDone = s.tasksVerified ? { yt: true, tg: true } : (prevTasks || { yt: false, tg: false });
  state.dlOpened = !!prevDl;
  state.withdrawals = s.withdrawals || [];
  state.transactions = s.transactions || [];
  state.oneTimeAds = s.oneTimeAds || {};
}
async function cnRefresh() {
  try { const d = await cnCall("state"); cnApply(d.state); renderDashboard(); } catch (e) {}
}
async function cnRefreshLists() {
  try { const a = await cnCall("leaderboard"); setLeaderboard(a.rows); } catch (e) {}
  try { const r = await cnCall("recent"); setRecentWithdrawals(r.rows, false); } catch (e) {}
}

/* ---------- login ---------- */
let cnLoginPromise = null;
function telegramLogin() { return cnLoginPromise || (cnLoginPromise = cnLogin()); }

async function cnLogin() {
  if (tg) { tg.ready(); tg.expand(); }
  const u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
  if (!u || !tg.initData) {
    setMessage("headerTelegramId", "Open inside Telegram");
    setMessage("homeMessage", "Please open ClickNexa from your Telegram bot.");
    document.getElementById("gate").classList.remove("hidden");
    hideSplash();
    return;
  }
  currentUser = u;
  document.getElementById("headerTelegramId").textContent = "ID: " + u.id;
  const nm = [u.first_name, u.last_name].filter(Boolean).join(" ");
  document.getElementById("userName").textContent = nm || "Telegram User";
  document.getElementById("userId").textContent = "User ID: " + u.id;

  const link = CN_APP_SHORT
    ? "https://t.me/" + BOT_USERNAME + "/" + CN_APP_SHORT + "?startapp=" + u.id
    : "https://t.me/" + BOT_USERNAME + "?start=" + u.id;
  document.getElementById("referralLink").textContent = link;

  // purana local (demo) data hata dein
  try {
    Object.keys(localStorage).forEach(function (k) {
      if (/^clicknexa_(\d+|guest|preview)$/.test(k)) localStorage.removeItem(k);
    });
  } catch (e) {}

  const loc = cnLoadLocal();
  state = Object.assign({}, state, { dlOpened: !!loc.dlOpened, tasksDone: loc.tasksDone || { yt: false, tg: false } });

  try {
    const d = await cnCall("init");
    cnApply(d.state);
    setMessage("homeMessage", "Telegram account connected.");
  } catch (e) {
    setMessage("homeMessage", e.code === "banned" ? cnErr(e) : "Could not connect to the server. Please reopen the app.");
  }
  renderDashboard();
  hideSplash();
  cnRefreshLists();
}

/* tab badalne par taaza data */
const cnOrigShowTab = window.showTab;
window.showTab = function (id, button) {
  cnOrigShowTab(id, button);
  if (!currentUser) return;
  if (id === "rank") cnRefreshLists();
  if (id === "home" || id === "wallet" || id === "tasks") cnRefresh();
};

/* ---------- Ads ---------- */
async function cnClaim(token) {
  for (let i = 0; i < 6; i++) {
    try { return await cnCall("ad_claim", { token: token }); }
    catch (e) {
      if (e.code === "not_verified" && i < 5) { await new Promise(function (r) { setTimeout(r, 2000); }); continue; }
      throw e;
    }
  }
}

async function watchAd() {
  if (!currentUser) {
    setMessage("adMessage", "Please open the app through Telegram first.");
    setMessage("homeMessage", "Please open the app through Telegram first.");
    return;
  }
  if (adRunning) return;
  if (!navigator.onLine) { setMessage("adMessage", "No internet connection"); return; }
  if (state.adsToday >= DAILY_AD_LIMIT) {
    const msg = "Daily limit reached (" + DAILY_AD_LIMIT + " ads). Come back tomorrow.";
    setMessage("adMessage", msg); setMessage("homeMessage", msg);
    return;
  }
  if (typeof window.show_12508146 !== "function") {
    setMessage("adMessage", "Advertisement service is not available. Please try again later.");
    return;
  }

  adRunning = true;
  setWatchButtons(true, "Please wait...");
  setMessage("adMessage", "Advertisement is starting...");
  try {
    const st = await cnCall("ad_start", { kind: "daily" });
    await window.show_12508146({ ymid: st.token });

    setMessage("adMessage", "Checking your reward...");
    setMessage("homeMessage", "Checking your reward...");
    await new Promise(function (r) { setTimeout(r, POST_AD_DELAY_MS); });

    const c = await cnClaim(st.token);
    cnApply(c.state);
    renderDashboard();
    showCoinToast("+" + c.reward + " Coins received");
    haptic("success");
    setMessage("adMessage", "+" + c.reward + " Coins added.");
    setMessage("homeMessage", "+" + c.reward + " Coins added.");
  } catch (e) {
    const m = e && e.code ? cnErr(e) : "Ad could not be completed. Please try again.";
    setMessage("adMessage", m);
    setMessage("homeMessage", m);
    if (e && e.code === "daily_limit") cnRefresh();
  } finally {
    adRunning = false;
    setWatchButtons(false, "▶ Watch Video");
  }
}

async function watchOneTimeAd(id) {
  const ad = ONE_TIME_ADS.find(function (a) { return a.id === id; });
  if (!ad) return;
  if (!currentUser) { setMessage("oneTimeMessage", "Please open the app through Telegram first."); return; }
  if (state.oneTimeAds[id] || oneTimeRunning[id] !== undefined) return;
  if (!navigator.onLine) { setMessage("oneTimeMessage", "No internet connection"); return; }
  if (!ad.url) { setMessage("oneTimeMessage", "This video link is not set yet."); return; }
  setMessage("oneTimeMessage", "");

  oneTimeRunning[id] = ONE_TIME_WATCH_SECONDS;
  renderOneTimeAds();
  let token;
  try {
    token = (await cnCall("ad_start", { kind: "onetime", id: id })).token;
  } catch (e) {
    delete oneTimeRunning[id];
    renderOneTimeAds();
    setMessage("oneTimeMessage", cnErr(e));
    return;
  }

  if (tg && tg.openLink) tg.openLink(ad.url); else window.open(ad.url, "_blank");

  for (let left = ONE_TIME_WATCH_SECONDS; left > 0; left--) {
    oneTimeRunning[id] = left;
    renderOneTimeAds();
    await new Promise(function (r) { setTimeout(r, 1000); });
  }
  oneTimeRunning[id] = -1;
  renderOneTimeAds();
  await new Promise(function (r) { setTimeout(r, POST_AD_DELAY_MS); });

  try {
    const c = await cnClaim(token);
    cnApply(c.state);
    showCoinToast("+" + c.reward + " Coins received");
    haptic("success");
  } catch (e) {
    setMessage("oneTimeMessage", cnErr(e));
  } finally {
    delete oneTimeRunning[id];
    renderDashboard();
  }
}

/* ---------- Daily bonus ---------- */
async function claimBonus() {
  if (!currentUser) { setMessage("homeMessage", "Please open the app through Telegram first."); return; }
  const b = bonusStatus();
  if (b.claimed) return;
  try {
    const d = await cnCall("bonus");
    cnApply(d.state);
    renderDashboard();
    showCoinToast("+" + d.amount + " Coins received");
    haptic("success");
  } catch (e) {
    if (e.code === "claimed") cnRefresh(); else setMessage("homeMessage", cnErr(e));
  }
}

/* ---------- Signup & Download proof ---------- */
async function submitTaskProof() {
  if (!currentUser) { setMessage("taskMessage", "Please open the app through Telegram first."); return; }
  const p = state.taskProof;
  if (p && p.status !== "rejected") {
    setMessage("taskMessage", "You have already submitted this task. It can be done only once.");
    return;
  }
  if (!state.dlOpened) { setMessage("taskMessage", "Please tap Download & Signup first."); return; }
  if (!proofDraft) { setMessage("taskMessage", "Please choose a screenshot first."); return; }

  const btn = document.getElementById("proofSubmitBtn");
  btn.disabled = true;
  setMessage("taskMessage", "Sending...");
  try {
    const blob = await (await fetch(proofDraft)).blob();
    const f = new FormData();
    f.append("action", "submit_proof");
    f.append("initData", tg.initData);
    f.append("proof", new File([blob], "proof.jpg", { type: "image/jpeg" }));
    const res = await fetch(CN_API, {
      method: "POST",
      headers: { "apikey": CN_ANON, "Authorization": "Bearer " + CN_ANON },
      body: f
    });
    const data = await res.json().catch(function () { return null; });
    if (!data || !data.success) throw { code: (data && data.error) || "server" };

    cnApply(data.state);
    proofDraft = "";
    document.getElementById("proofFile").value = "";
    document.getElementById("proofPreview").classList.add("hidden");
    saveState();
    renderTaskProof();
    haptic("success");
    setMessage("taskMessage", "Submitted. Coins will be added after admin approval.");
  } catch (e) {
    btn.disabled = false;
    setMessage("taskMessage", e.code === "already_submitted"
      ? "You have already submitted this task. It can be done only once."
      : "Could not send the screenshot. Please try again.");
  }
}

/* ---------- Withdraw ---------- */
async function verifyTasks() {
  if (!(state.tasksDone.yt && state.tasksDone.tg)) return;
  const btn = document.getElementById("tmVerify");
  btn.disabled = true;
  setMessage("tmMsg", "Checking...");
  try {
    const d = await cnCall("tasks_verify");
    cnApply(d.state);
  } catch (e) {
    setMessage("tmMsg", e.code === "not_in_group"
      ? "Verification failed. Please make sure you joined the Telegram group, then try again."
      : cnErr(e));
    btn.disabled = false;
    haptic("error");
    return;
  }
  saveState();
  setMessage("tmMsg", "");
  closeTaskBox();
  haptic("success");
  setMessage("withdrawMessage", "Tasks completed. Submitting your request...");
  submitWithdrawal();
}

let cnWithdrawing = false;
async function submitWithdrawal() {
  const method = document.getElementById("payMethod").value;
  const usdt = method === "usdt";
  const name = document.getElementById("withdrawName").value.trim();
  const amount = Number(document.getElementById("withdrawAmount").value);
  const number = document.getElementById("accountNumber").value.trim();
  const requirement = document.getElementById("refRequirement");

  document.getElementById("withdrawInfo").classList.remove("hidden");
  updatePkr();
  requirement.classList.add("hidden");

  if (!currentUser) { setMessage("withdrawMessage", "Please connect your Telegram account first."); return; }
  if (cnWithdrawing) return;

  if (state.balance < MIN_WITHDRAWAL) {
    setMessage("withdrawMessage", "You need at least " + MIN_WITHDRAWAL.toLocaleString() + " Coins to withdraw. Your balance: " + state.balance.toLocaleString() + ".");
    return;
  }
  if (state.referrals < REQUIRED_REFERRALS) {
    setMessage("refRequirementCount", "Your referrals: " + state.referrals + " / " + REQUIRED_REFERRALS + ".");
    requirement.classList.remove("hidden");
    setMessage("withdrawMessage", "");
    haptic("error");
    return;
  }
  if (!state.tasksVerified) { setMessage("withdrawMessage", ""); openTaskBox(); return; }
  if (name.length < 3) { setMessage("withdrawMessage", "Please enter the account holder name."); return; }
  if (!amount || !Number.isInteger(amount) || amount < MIN_WITHDRAWAL) {
    setMessage("withdrawMessage", "Minimum withdrawal is 10,000 Coins.");
    return;
  }
  if (amount > state.balance) { setMessage("withdrawMessage", "Amount is higher than your balance."); return; }

  cnWithdrawing = true;
  setMessage("withdrawMessage", "Withdrawal is being processed...");
  try {
    const d = await cnCall("withdraw", { payment_method: method, account_name: name, account_number: number, amount: amount });
    cnApply(d.state);
    document.getElementById("withdrawAmount").value = "";
    updatePkr();
    renderDashboard();
    haptic("success");
    setMessage("withdrawMessage", "Request submitted: " + formatPkr(d.pkr) + " via " + methodName(method) + ". Status: Pending.");
  } catch (e) {
    haptic("error");
    if (e.code === "need_referrals") {
      setMessage("refRequirementCount", "Your referrals: " + (e.refs || 0) + " / " + REQUIRED_REFERRALS + ".");
      requirement.classList.remove("hidden");
      setMessage("withdrawMessage", "");
    } else if (e.code === "need_tasks") {
      setMessage("withdrawMessage", "");
      openTaskBox();
    } else if (e.code === "cooldown") {
      const left = e.left_ms || 0;
      const h = Math.floor(left / 3600000), m = Math.ceil((left % 3600000) / 60000);
      setMessage("withdrawMessage", "Only one withdrawal every 24 hours. Try again in " + h + "h " + m + "m.");
    } else if (e.code === "bad_number") {
      setMessage("withdrawMessage", usdt ? "Please enter a valid TRC20 wallet address." : "Enter a valid mobile number like 03XXXXXXXXX.");
    } else if (e.code === "bad_name") {
      setMessage("withdrawMessage", "Please enter the account holder name.");
    } else if (e.code === "min_amount") {
      setMessage("withdrawMessage", "Minimum withdrawal is 10,000 Coins.");
    } else if (e.code === "insufficient") {
      setMessage("withdrawMessage", "Amount is higher than your balance.");
      cnRefresh();
    } else {
      setMessage("withdrawMessage", cnErr(e));
    }
  } finally {
    cnWithdrawing = false;
  }
}

/* purane demo/test functions ab kuch nahi karte (status sirf admin Supabase se badalta hai) */
function setWithdrawalStatus() {}
function setTaskProofStatus() {}

/* shuru karein */
telegramLogin();
