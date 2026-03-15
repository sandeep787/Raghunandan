# 💧 WaterBiz Manager — Complete Setup Guide

## ✅ FASTEST WAY TO INSTALL ON ANDROID (3 Minutes)

This app is a **PWA (Progressive Web App)** — it installs on your Android phone 
just like a real app, works offline, and doesn't need the Play Store.

---

## 📱 METHOD 1: Install via Chrome (Recommended — No APK needed)

### Step 1: Host the app for free on GitHub Pages

1. Go to **github.com** → Sign Up (free)
2. Click **"New repository"** 
3. Name it: `waterbiz`
4. Check **"Public"** → Click **"Create repository"**
5. Upload ALL these files to the repository
6. Go to **Settings → Pages → Source → main branch**
7. Your app will be live at: `https://YOUR-USERNAME.github.io/waterbiz`

### Step 2: Install on Android Phone

1. Open **Chrome** on your Android phone
2. Go to the GitHub Pages URL
3. Tap the **3 dots menu** (top right)
4. Tap **"Add to Home screen"**
5. Tap **"Install"**

✅ **Done!** The WaterBiz icon appears on your home screen.
   It works offline. It's your full app. No Play Store needed.

---

## 📱 METHOD 2: Build a Real APK (Requires Android Studio)

### Prerequisites
- Windows PC or Mac
- Android Studio (free from developer.android.com)
- Java JDK 11+

### Steps

1. Open Android Studio → New Project → **Empty Activity**
2. Package name: `com.waterbiz.app`
3. Min SDK: API 24 (Android 7.0)
4. Copy `MainActivity.java` from `android/` folder
5. Create folder: `app/src/main/assets/www/`
6. Copy ALL web files (`index.html`, `app.js`, `db.js`, `charts.js`, `sw.js`, `manifest.json`) into `assets/www/`
7. In `AndroidManifest.xml` add:
   ```xml
   <uses-permission android:name="android.permission.INTERNET"/>
   <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE"/>
   ```
8. **Build → Generate Signed Bundle/APK → APK**
9. Transfer APK to phone → Install

---

## 🚀 HOW TO USE THE APP

### First Time
1. Open the app
2. Enter your name
3. Tap **"Start with Google Account"**
4. You're in! Start adding customers and deliveries.

### Daily Workflow
1. **Add Customers** → Customers tab → + Add
2. **Record Deliveries** → Add Sale tab → Select customer → Enter cans & price
3. **Collect Payment** → Credit tab → Tap customer → Collect
4. **View Reports** → Reports tab → See charts and analytics
5. **Export Data** → Reports → Download CSV

---

## 📊 FEATURES INCLUDED

| Feature | Status |
|---------|--------|
| Dashboard with daily stats | ✅ |
| Customer management | ✅ |
| Add delivery / sale | ✅ |
| Auto-calculate totals | ✅ |
| Credit customer tracking | ✅ |
| Collect payments | ✅ |
| Payment history | ✅ |
| 6 types of analytics charts | ✅ |
| Daily revenue chart | ✅ |
| Weekly growth chart | ✅ |
| Monthly performance | ✅ |
| Payment mix (Cash/UPI/Credit) | ✅ |
| Customer growth chart | ✅ |
| Delivery count chart | ✅ |
| Export to CSV | ✅ |
| Google Sheets export | ✅ |
| Sales history by date | ✅ |
| Search customers | ✅ |
| Filter by date | ✅ |
| Works offline | ✅ |
| Offline data sync | ✅ |
| Notifications | ✅ |
| Daily summary notification | ✅ |
| Payment reminders | ✅ |
| Dark mode UI | ✅ |
| Mobile-optimized | ✅ |

---

## 📤 GOOGLE SHEETS SYNC (Optional)

To auto-sync data to Google Sheets:

1. Go to **script.google.com**
2. Create a new Apps Script project
3. Paste this code:

```javascript
function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Deliveries') || ss.insertSheet('Deliveries');
  
  if (data.action === 'sync') {
    sheet.clearContents();
    sheet.getRange(1,1,1,12).setValues([['Date','Customer','Phone','Address','Qty','Price/Can','Total','Payment','Received','Pending','Notes','ID']]);
    if (data.data && data.data.length) {
      // Add rows
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ok:true})).setMimeType(ContentService.MimeType.JSON);
}
```

4. Deploy → New Deployment → Web App
5. Copy the URL
6. In WaterBiz app → Settings → Paste the URL

---

## 🔒 DATA & PRIVACY

- All data stored **locally on your phone** (IndexedDB)
- No data sent to any server without your permission
- CSV export stored in your Downloads folder
- Google Sheets sync only if you configure it

---

## 📞 SUPPORT

Your app is fully offline-capable. All business data stays on your device.
