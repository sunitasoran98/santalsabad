/* SantalSabad — ईमेल सब्सक्राइब (Google Apps Script)
   1) नीचे ADMIN_KEY में अपना कोई गुप्त शब्द लिखें (किसी को न बताएँ)।
   2) Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone > Deploy.
   3) Web app URL कॉपी करके साइट के admin "📣 सब्सक्राइबर" में डालें। */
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
    if (d.key !== ADMIN_KEY) return out_({ok:false, err:'key'});
    const act = rows.filter((r,j) => j > 0 && r[2] === 'active');
    if (d.a === 'count') return out_({ok:true, count: act.length, quota: MailApp.getRemainingDailyQuota()});
    if (d.a === 'notify') {
      const subj = String(d.subject || '').slice(0,150), msg = String(d.message || '').slice(0,5000);
      if (!subj || !msg) return out_({ok:false, err:'empty'});
      const nid = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, subj + '|' + msg)).slice(0,12);
      let sent = 0, left = 0, q = MailApp.getRemainingDailyQuota();
      for (let j = 1; j < rows.length; j++) {
        const r = rows[j]; if (r[2] !== 'active' || r[3] === nid) continue;
        if (q <= 0) { left++; continue; }
        const em = String(r[0]);
        try { MailApp.sendEmail({to: em, name: NAME, subject: subj,
          htmlBody: msg.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\n/g,'<br>') + '<br><br><a href="' + SITE + '">' + SITE + '</a><br><small><a href="' + ScriptApp.getService().getUrl() + '?a=unsub&e=' + encodeURIComponent(em) + '&k=' + tok_(em) + '">अनसब्सक्राइब</a></small>'});
          sh.getRange(j+1,4).setValue(nid); sent++; q--; } catch (x) { left++; }
      }
      return out_({ok:true, sent: sent, left: left});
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
