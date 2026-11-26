SantalSabad SEO update (Hark)
=============================

Kya badla:
1. Ab SABHI 28,790 shabdon ka apna page hai (pehle sirf 3,975 ka tha).
   URL wahi hain: https://santalsabad.pages.dev/w/<shabd>.html
2. Page par ab JavaScript redirect NAHI hai. Google ko poora arth, Ol Chiki,
   shabd-bhed, udaharan aur mool (origin) dikhega. Neeche "ऐप में पूरा देखें" button hai.
3. Title mein khaali "()" ab nahi aata.
4. sitemap.xml mein ab 28,791 URL hain.
5. Galat URL par asli 404 page milta hai.

Kaise lagayein:
1. Is zip ki files (functions, wd, tools, sitemap.xml) repo ke root mein copy kijiye.
2. Purana "w" folder delete kar dijiye (ab uski zaroorat nahi, Function page banata hai).
3. Commit karke push kijiye (push.bat). Cloudflare Pages "functions" folder khud pehchaan leta hai.
4. Deploy ke baad kholiye: https://santalsabad.pages.dev/w/abad.html
5. Google Search Console mein sitemap dobara submit kijiye.

Aage se: words.csv badalne ke baad ye chalaiye, phir push:
    python tools/build_seo.py
(Apne purane script mein jo w/ pages aur sitemap banata hai, wo hissa hata dijiye.)
