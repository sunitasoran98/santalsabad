/* SantalSabad — ईमेल सब्सक्राइब (Google Apps Script)
   1) नीचे ADMIN_KEY में अपना कोई गुप्त शब्द लिखें (किसी को न बताएँ)।
   2) Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone > Deploy.
   3) Web app URL कॉपी करके साइट के admin "📣 सब्सक्राइबर" में डालें।
   4) हफ़्ते के शब्द के लिए नीचे setupWeekly एक बार Run करें। */
const ADMIN_KEY = 'यहाँ-अपना-गुप्त-शब्द';
const SITE = 'https://santalsabad.pages.dev';
const NAME = 'SantalSabad';

function sheet_(){
  const p = PropertiesService.getScriptProperties();
  let id = p.getProperty('SHEET_ID'), ss;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) { ss = SpreadsheetApp.create('SantalSabad Subscribers'); p.setProperty('SHEET_ID', ss.getId());
    ss.getSheets()[0].appendRow(['email','date','status','lastNotice']); }
  return ss.getSheets()[0];
}
function out_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function tok_(email){ return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(email, ADMIN_KEY)).slice(0,22); }
function okMail_(e){ return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e||''); }

function doPost(e){
  let d = {}; try { d = JSON.parse(e.postData.contents || '{}'); } catch (x) {}
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = sheet_(), rows = sh.getDataRange().getValues();
    if (d.a === 'sub') {
      const em = String(d.email || '').trim().toLowerCase();
      if (!okMail_(em)) return out_({ok:false, err:'bad'});
      const i = rows.findIndex((r,j) => j > 0 && String(r[0]).toLowerCase() === em);
      if (i > 0) { if (rows[i][2] !== 'active') sh.getRange(i+1,3).setValue('active'); return out_({ok:true, again:true}); }
      sh.appendRow([em, new Date(), 'active', '']);
      try { MailApp.sendEmail({to: em, name: NAME, subject: NAME + ': सब्सक्राइब हो गया',
        htmlBody: 'जोहार!<br>आप ' + NAME + ' के अपडेट के लिए सब्सक्राइब हो गए हैं। नया कुछ आने पर हम आपको ईमेल करेंगे।<br><br><a href="' + SITE + '">' + SITE + '</a><br><small><a href="' + ScriptApp.getService().getUrl() + '?a=unsub&e=' + encodeURIComponent(em) + '&k=' + tok_(em) + '">अनसब्सक्राइब</a></small>'}); } catch (x) {}
      return out_({ok:true});
    }
    if (d.a === 'rate' || d.a === 'rget') return out_(rate_(d));
    if (d.key !== ADMIN_KEY) return out_({ok:false, err:'key'});
    const act = rows.filter((r,j) => j > 0 && r[2] === 'active');
    if (d.a === 'count') return out_({ok:true, count: act.length, quota: MailApp.getRemainingDailyQuota()});
    if (d.a === 'notify') {
      const subj = String(d.subject || '').slice(0,150), msg = String(d.message || '').slice(0,5000);
      if (!subj || !msg) return out_({ok:false, err:'empty'});
      const nid = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, subj + '|' + msg)).slice(0,12);
      return out_(sendAll_(subj, msg.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\n/g,'<br>') + '<br>', nid));
    }
    return out_({ok:false, err:'action'});
  } finally { lock.releaseLock(); }
}

function doGet(e){
  const p = e.parameter || {};
  if (p.a === 'unsub' && p.e && p.k === tok_(String(p.e).toLowerCase())) {
    const sh = sheet_(), rows = sh.getDataRange().getValues(), em = String(p.e).toLowerCase();
    rows.forEach((r,j) => { if (j > 0 && String(r[0]).toLowerCase() === em) sh.getRange(j+1,3).setValue('unsub'); });
    return HtmlService.createHtmlOutput('<p style="font:16px sans-serif">आप अनसब्सक्राइब हो गए हैं। अब ईमेल नहीं आएँगे।</p>');
  }
  return HtmlService.createHtmlOutput('<p style="font:16px sans-serif">SantalSabad</p>');
}

/* ---------- हर हफ़्ते 5 शब्द (अपने-आप) ----------
   एक बार: ऊपर फ़ंक्शन सूची में "setupWeekly" चुनकर ▶ Run दबाएँ और अनुमति दें।
   हर रविवार सुबह 9–10 बजे (IST) सभी सब्सक्राइबर को 5 शब्द जाएँगे।
   बंद करने के लिए "stopWeekly" Run करें। पहले खुद देखना हो तो "testWeekly" Run करें (सिर्फ़ आपको जाएगा)। */
function setupWeekly(){
  stopWeekly();
  ScriptApp.newTrigger('weeklyDigest').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(9).inTimezone('Asia/Kolkata').create();
  return 'हर रविवार 9 बजे (IST) चालू';
}
function stopWeekly(){
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'weeklyDigest') ScriptApp.deleteTrigger(t); });
}
function weekKey_(){ return Utilities.formatDate(new Date(), 'Asia/Kolkata', "YYYY-'W'ww"); }
function esc_(x){ return String(x||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function pickWords_(){
  const txt = UrlFetchApp.fetch(SITE + '/words.csv', {muteHttpExceptions:true}).getContentText('UTF-8');
  const R = Utilities.parseCsv(txt), seen = {}, W = [];
  for (let i = 1; i < R.length; i++) {
    const r = R[i], w = (r[0]||'').trim();
    if (!w || w[0] === '-' || seen[w] || !(r[4]||'').trim() || !(r[5]||'').trim()) continue;
    seen[w] = 1; W.push({w: w, u: r[1], hi: r[4], en: r[5], dv: r[9]});
  }
  let s = 0; const k = weekKey_(); for (let i = 0; i < k.length; i++) s = (s * 31 + k.charCodeAt(i)) >>> 0;
  const out = [];
  for (let n = 0; n < 5 && W.length; n++) { s = (s * 1103515245 + 12345) >>> 0; out.push(W.splice(s % W.length, 1)[0]); }
  return out;
}
function digestHtml_(L){
  return '<p>जोहार! इस हफ़्ते के 5 संताली शब्द:</p><table cellpadding="6" style="border-collapse:collapse;font:15px sans-serif">' +
    L.map(x => '<tr style="border-bottom:1px solid #ddd"><td><b><a href="' + SITE + '/#/word/' + encodeURIComponent(x.w) + '">' + esc_(x.w) + '</a></b>' +
      (x.dv ? '<br><small>' + esc_(x.dv) + '</small>' : '') + '</td><td>' + esc_(x.hi) + '<br><small>' + esc_(x.en) + '</small></td></tr>').join('') +
    '</table><p>सुनने और उदाहरण देखने के लिए शब्द पर क्लिक करें।</p>';
}
function weeklyDigest(){
  const L = pickWords_(); if (!L.length) return;
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { return sendAll_(NAME + ': इस हफ़्ते के 5 शब्द', digestHtml_(L), 'W' + weekKey_()); } finally { lock.releaseLock(); }
}
function testWeekly(){
  const me = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({to: me, name: NAME, subject: '[टेस्ट] ' + NAME + ': इस हफ़्ते के 5 शब्द', htmlBody: digestHtml_(pickWords_())});
  return 'टेस्ट ईमेल ' + me + ' पर भेजा';
}
/* सबको भेजना; जिन्हें यही ईमेल (nid) मिल चुका है उन्हें दोबारा नहीं। कोटा खत्म हो तो बाकी अगले दिन/अगली बार। */
function sendAll_(subj, html, nid){
  const sh = sheet_(), rows = sh.getDataRange().getValues(), url = ScriptApp.getService().getUrl();
  let sent = 0, left = 0, q = MailApp.getRemainingDailyQuota();
  for (let j = 1; j < rows.length; j++) {
    const r = rows[j]; if (r[2] !== 'active' || r[3] === nid) continue;
    if (q <= 0) { left++; continue; }
    const em = String(r[0]);
    try { MailApp.sendEmail({to: em, name: NAME, subject: subj,
      htmlBody: html + '<br><a href="' + SITE + '">' + SITE + '</a><br><small><a href="' + url + '?a=unsub&e=' + encodeURIComponent(em) + '&k=' + tok_(em) + '">अनसब्सक्राइब</a></small>'});
      sh.getRange(j+1,4).setValue(nid); sent++; q--; } catch (x) { left++; }
  }
  if (left > 0 && nid.charAt(0) === 'W') {
    ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'weeklyRetry_') ScriptApp.deleteTrigger(t); });
    ScriptApp.newTrigger('weeklyRetry_').timeBased().after(24*60*60*1000).create();
  }
  return {ok:true, sent: sent, left: left};
}
function weeklyRetry_(){
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'weeklyRetry_') ScriptApp.deleteTrigger(t); });
  weeklyDigest();
}


/* ---------- शब्द रेटिंग (1–5 तारे) ----------
   सबको सिर्फ़ 3 तारे और ऊपर की रेटिंग दिखती है; ADMIN_KEY वाले admin को 1–2 तारे भी। */
function rsheet_(){
  const ss = sheet_().getParent(); let sh = ss.getSheetByName('Ratings');
  if (!sh) { sh = ss.insertSheet('Ratings'); sh.appendRow(['word','client','stars','date']); }
  return sh;
}
function rate_(d){
  const w = String(d.w || '').trim().toLowerCase().slice(0,80); if (!w) return {ok:false, err:'word'};
  const sh = rsheet_(), rows = sh.getDataRange().getValues();
  if (d.a === 'rate') {
    const c = String(d.c || '').slice(0,40), s = Math.round(+d.s);
    if (!c || !(s >= 1 && s <= 5)) return {ok:false, err:'bad'};
    const i = rows.findIndex((r,j) => j > 0 && r[0] === w && r[1] === c);
    if (i > 0) sh.getRange(i+1,3,1,2).setValues([[s, new Date()]]); else sh.appendRow([w, c, s, new Date()]);
    rows.push([w, c, s]);
    if (i > 0) rows[i][2] = s;
  }
  const admin = d.key && d.key === ADMIN_KEY, dist = [0,0,0,0,0,0], seen = {};
  rows.forEach((r,j) => { if (j > 0 && r[0] === w && !seen[r[1]]) { seen[r[1]] = 1; dist[+r[2]]++; } });
  if (!admin) { dist[1] = 0; dist[2] = 0; }
  const n = dist.reduce((a,b) => a+b, 0), sum = dist.reduce((a,b,k) => a + b*k, 0);
  return {ok:true, admin: !!admin, dist: dist.slice(1), count: n, avg: n ? Math.round(sum/n*10)/10 : 0};
}
