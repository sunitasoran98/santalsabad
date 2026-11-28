/**
 * SantalSabad Admin login server (Google Apps Script Web App)
 * ----------------------------------------------------------
 * Ise bosctechedu@gmail.com Google account se deploy kijiye:
 *   Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone
 * Poora tarika: tools/ADMIN-OTP-SETUP.txt
 *
 * Kya karta hai:
 *  - Admin email par 6 ankon ka OTP bhejta hai (MailApp), 10 minute valid, 5 galat koshish tak.
 *  - OTP rate limit: 60 second mein 1, ek ghante mein 5.
 *  - Password ka salted SHA-256 hash (kai baar) PropertiesService mein rakhta hai, password khud nahi.
 *  - Login par HMAC-SHA256 signed session token deta hai. Token tab tak chalta hai jab tak
 *    password badla / reset / delete na ho, ya "logout everywhere" na kiya jaye
 *    (session version counter "SV" badhne se purane sab token bekaar ho jaate hain).
 *  - Galat password: 5 baar ke baad 15 minute lock.
 *
 * Website POST body text/plain JSON bhejti hai (CORS preflight se bachne ke liye):
 *   {"action":"status"}
 *   {"action":"sendOtp","email":"...","purpose":"setup"|"reset"}
 *   {"action":"verifyOtp","email":"...","otp":"123456","purpose":"setup"|"reset"}  -> {ticket}
 *   {"action":"setPassword","ticket":"...","password":"..."}     (pehli baar)      -> {token}
 *   {"action":"resetPassword","ticket":"...","password":"..."}   (bhool gaye)      -> {token}
 *   {"action":"login","email":"...","password":"..."}                                -> {token}
 *   {"action":"checkSession","token":"..."}
 *   {"action":"changePassword","token":"...","oldPassword":"...","password":"..."} -> {token}
 *   {"action":"logoutAll","token":"..."}                                             -> {token}
 *   {"action":"deletePassword","token":"...","password":"..."}
 */

var ADMIN_EMAIL = 'bosctechedu@gmail.com';
var OTP_TTL_MS = 10 * 60 * 1000;
var OTP_MAX_TRIES = 5;
var OTP_MIN_GAP_MS = 60 * 1000;
var OTP_MAX_PER_HOUR = 5;
var TICKET_TTL_MS = 10 * 60 * 1000;
var LOGIN_MAX_FAILS = 5;
var LOGIN_LOCK_MS = 15 * 60 * 1000;
var HASH_ROUNDS = 500;
var MIN_PW_LEN = 8;

function doGet() {
  return out_({ ok: true, service: 'SantalSabad admin', hasPassword: !!props_().getProperty('PW_HASH') });
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return out_({ ok: false, error: 'bad_request' });
  }
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
  } catch (err) {
    return out_({ ok: false, error: 'busy' });
  }
  try {
    return out_(handle_(req || {}));
  } catch (err) {
    return out_({ ok: false, error: 'server_error', detail: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function handle_(r) {
  switch (r.action) {
    case 'status': return { ok: true, hasPassword: !!props_().getProperty('PW_HASH') };
    case 'sendOtp': return sendOtp_(r);
    case 'verifyOtp': return verifyOtp_(r);
    case 'setPassword': return setPasswordWithTicket_(r, 'setup');
    case 'resetPassword': return setPasswordWithTicket_(r, 'reset');
    case 'login': return login_(r);
    case 'checkSession': return checkSession_(r);
    case 'changePassword': return changePassword_(r);
    case 'logoutAll': return logoutAll_(r);
    case 'deletePassword': return deletePassword_(r);
    default: return { ok: false, error: 'bad_request' };
  }
}

/* ---------- OTP ---------- */
function sendOtp_(r) {
  var p = props_();
  if (norm_(r.email) !== ADMIN_EMAIL) return { ok: false, error: 'not_admin' };
  var purpose = r.purpose === 'reset' ? 'reset' : 'setup';
  var hasPw = !!p.getProperty('PW_HASH');
  if (purpose === 'setup' && hasPw) return { ok: false, error: 'already_set' };
  if (purpose === 'reset' && !hasPw) return { ok: false, error: 'no_password' };

  var now = Date.now();
  var log = JSON.parse(p.getProperty('OTP_LOG') || '[]').filter(function (t) { return now - t < 3600000; });
  if (log.length && now - log[log.length - 1] < OTP_MIN_GAP_MS) return { ok: false, error: 'wait' };
  if (log.length >= OTP_MAX_PER_HOUR) return { ok: false, error: 'too_many' };

  var otp = randomDigits_(6);
  try {
    MailApp.sendEmail({
      to: ADMIN_EMAIL,
      subject: 'SantalSabad Admin OTP: ' + otp,
      body: 'SantalSabad admin ' + (purpose === 'reset' ? 'password reset' : 'setup') + ' ke liye aapka OTP: ' + otp +
        '\n\nYe 10 minute tak valid hai. Agar ye aapne nahi maanga, to is email ko ignore kijiye.\n\n- SantalSabad (BOSC)',
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:15px;color:#011f43">' +
        '<p>SantalSabad admin <b>' + (purpose === 'reset' ? 'पासवर्ड रीसेट' : 'पहली बार सेटअप') + '</b> के लिए आपका OTP:</p>' +
        '<p style="font-size:30px;letter-spacing:8px;font-weight:700;color:#1f5fae">' + otp + '</p>' +
        '<p>यह 10 मिनट तक मान्य है। अगर यह आपने नहीं माँगा, तो इस ईमेल को अनदेखा करें।</p><p style="color:#5c6170">SantalSabad · BOSC</p></div>',
      name: 'SantalSabad Admin'
    });
  } catch (err) {
    return { ok: false, error: 'mail_failed' };
  }
  log.push(now);
  p.setProperties({
    OTP_LOG: JSON.stringify(log),
    OTP_HASH: hmacHex_('otp:' + purpose + ':' + otp),
    OTP_EXP: String(now + OTP_TTL_MS),
    OTP_TRIES: '0',
    OTP_PURPOSE: purpose
  });
  return { ok: true, expiresInSec: OTP_TTL_MS / 1000 };
}

function verifyOtp_(r) {
  var p = props_();
  if (norm_(r.email) !== ADMIN_EMAIL) return { ok: false, error: 'not_admin' };
  var purpose = r.purpose === 'reset' ? 'reset' : 'setup';
  var h = p.getProperty('OTP_HASH');
  if (!h || p.getProperty('OTP_PURPOSE') !== purpose) return { ok: false, error: 'no_otp' };
  if (Date.now() > Number(p.getProperty('OTP_EXP') || 0)) { clearOtp_(p); return { ok: false, error: 'otp_expired' }; }
  var tries = Number(p.getProperty('OTP_TRIES') || 0);
  if (tries >= OTP_MAX_TRIES) { clearOtp_(p); return { ok: false, error: 'otp_locked' }; }
  var otp = String(r.otp || '').replace(/\D/g, '');
  if (!safeEq_(hmacHex_('otp:' + purpose + ':' + otp), h)) {
    tries++;
    if (tries >= OTP_MAX_TRIES) { clearOtp_(p); return { ok: false, error: 'otp_locked' }; }
    p.setProperty('OTP_TRIES', String(tries));
    return { ok: false, error: 'otp_wrong', triesLeft: OTP_MAX_TRIES - tries };
  }
  clearOtp_(p); // OTP sirf ek baar chalta hai
  return { ok: true, ticket: sign_({ t: 'ticket', p: purpose, exp: Date.now() + TICKET_TTL_MS, n: Utilities.getUuid() }) };
}

function setPasswordWithTicket_(r, purpose) {
  var p = props_();
  var tk = verify_(r.ticket);
  if (!tk || tk.t !== 'ticket' || tk.p !== purpose || Date.now() > tk.exp) return { ok: false, error: 'bad_ticket' };
  var used = p.getProperty('USED_TICKET');
  if (used && used === tk.n) return { ok: false, error: 'bad_ticket' };
  var hasPw = !!p.getProperty('PW_HASH');
  if (purpose === 'setup' && hasPw) return { ok: false, error: 'already_set' };
  if (purpose === 'reset' && !hasPw) return { ok: false, error: 'no_password' };
  var pw = String(r.password || '');
  if (pw.length < MIN_PW_LEN) return { ok: false, error: 'weak_password' };
  storePassword_(p, pw);
  p.setProperty('USED_TICKET', tk.n);
  var sv = bumpSv_(p); // purane sabhi session khatam
  return { ok: true, token: newSession_(sv) };
}

/* ---------- Login / session ---------- */
function login_(r) {
  var p = props_();
  if (norm_(r.email) !== ADMIN_EMAIL) return { ok: false, error: 'not_admin' };
  if (!p.getProperty('PW_HASH')) return { ok: false, error: 'no_password' };
  var lockUntil = Number(p.getProperty('LOGIN_LOCK_UNTIL') || 0);
  if (Date.now() < lockUntil) return { ok: false, error: 'locked' };
  if (!checkPassword_(p, String(r.password || ''))) {
    var f = Number(p.getProperty('LOGIN_FAILS') || 0) + 1;
    if (f >= LOGIN_MAX_FAILS) {
      p.setProperties({ LOGIN_FAILS: '0', LOGIN_LOCK_UNTIL: String(Date.now() + LOGIN_LOCK_MS) });
      return { ok: false, error: 'locked' };
    }
    p.setProperty('LOGIN_FAILS', String(f));
    return { ok: false, error: 'wrong_password' };
  }
  p.setProperty('LOGIN_FAILS', '0');
  return { ok: true, token: newSession_(currentSv_(p)) };
}

function checkSession_(r) {
  var p = props_();
  if (!p.getProperty('PW_HASH')) return { ok: false, error: 'no_password' };
  return sessionOk_(p, r.token) ? { ok: true, email: ADMIN_EMAIL } : { ok: false, error: 'invalid_session' };
}

function changePassword_(r) {
  var p = props_();
  if (!sessionOk_(p, r.token)) return { ok: false, error: 'invalid_session' };
  if (!checkPassword_(p, String(r.oldPassword || ''))) return { ok: false, error: 'wrong_password' };
  var pw = String(r.password || '');
  if (pw.length < MIN_PW_LEN) return { ok: false, error: 'weak_password' };
  storePassword_(p, pw);
  return { ok: true, token: newSession_(bumpSv_(p)) };
}

function logoutAll_(r) {
  var p = props_();
  if (!sessionOk_(p, r.token)) return { ok: false, error: 'invalid_session' };
  return { ok: true, token: newSession_(bumpSv_(p)) };
}

function deletePassword_(r) {
  var p = props_();
  if (!sessionOk_(p, r.token)) return { ok: false, error: 'invalid_session' };
  if (!checkPassword_(p, String(r.password || ''))) return { ok: false, error: 'wrong_password' };
  p.deleteProperty('PW_HASH');
  p.deleteProperty('PW_SALT');
  bumpSv_(p);
  return { ok: true };
}

/* ---------- helpers ---------- */
function props_() { return PropertiesService.getScriptProperties(); }
function norm_(s) { return String(s || '').trim().toLowerCase(); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function secret_() {
  var p = props_();
  var s = p.getProperty('SECRET');
  if (!s) {
    s = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
    p.setProperty('SECRET', s);
  }
  return s;
}

function hex_(bytes) {
  return bytes.map(function (b) { var v = (b < 0 ? b + 256 : b).toString(16); return v.length === 1 ? '0' + v : v; }).join('');
}

function hmacHex_(msg) { return hex_(Utilities.computeHmacSha256Signature(msg, secret_())); }

function safeEq_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function randomDigits_(n) {
  // UUID (crypto random) ke bytes se OTP
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now());
  var s = '';
  for (var i = 0; s.length < n; i++) {
    var b = bytes[i % bytes.length]; b = b < 0 ? b + 256 : b;
    if (b < 250) s += String(b % 10);
    if (i > 200) s += '0';
  }
  return s.slice(0, n);
}

function hashPw_(pw, salt) {
  var h = salt + ':' + pw;
  for (var i = 0; i < HASH_ROUNDS; i++) {
    h = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + ':' + salt, Utilities.Charset.UTF_8));
  }
  return h;
}

function storePassword_(p, pw) {
  var salt = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  p.setProperties({ PW_SALT: salt, PW_HASH: hashPw_(pw, salt), LOGIN_FAILS: '0', LOGIN_LOCK_UNTIL: '0' });
}

function checkPassword_(p, pw) {
  var salt = p.getProperty('PW_SALT'), h = p.getProperty('PW_HASH');
  if (!salt || !h || !pw) return false;
  return safeEq_(hashPw_(pw, salt), h);
}

function currentSv_(p) { return Number(p.getProperty('SV') || 1); }
function bumpSv_(p) { var sv = currentSv_(p) + 1; p.setProperty('SV', String(sv)); return sv; }

function sign_(obj) {
  var payload = Utilities.base64EncodeWebSafe(JSON.stringify(obj), Utilities.Charset.UTF_8).replace(/=+$/, '');
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_())).replace(/=+$/, '');
  return payload + '.' + sig;
}

function verify_(tok) {
  tok = String(tok || '');
  var i = tok.indexOf('.');
  if (i < 1) return null;
  var payload = tok.slice(0, i), sig = tok.slice(i + 1);
  var good = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_())).replace(/=+$/, '');
  if (!safeEq_(sig, good)) return null;
  try {
    var pad = payload + '==='.slice((payload.length + 3) % 4);
    return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(pad)).getDataAsString('UTF-8'));
  } catch (e) { return null; }
}

function newSession_(sv) { return sign_({ t: 'session', e: ADMIN_EMAIL, sv: sv, iat: Date.now(), n: Utilities.getUuid() }); }

function sessionOk_(p, tok) {
  var s = verify_(tok);
  return !!(s && s.t === 'session' && s.e === ADMIN_EMAIL && s.sv === currentSv_(p) && p.getProperty('PW_HASH'));
}

function clearOtp_(p) {
  ['OTP_HASH', 'OTP_EXP', 'OTP_TRIES', 'OTP_PURPOSE'].forEach(function (k) { p.deleteProperty(k); });
}

/** Editor mein ek baar chalaiye taaki MailApp ki permission mil jaye (test email aayega). */
function authorizeOnce() {
  MailApp.sendEmail(ADMIN_EMAIL, 'SantalSabad admin server ready', 'Apps Script ko email bhejne ki anumati mil gayi.');
}
