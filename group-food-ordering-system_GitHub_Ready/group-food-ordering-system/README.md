# 要吃什麼？｜Group Food Ordering System

> 一套以 **Vanilla JavaScript + Firebase** 開發的雲端多人團體訂餐系統，整合永久餐廳菜單、雙店合併訂餐、飲料客製化、跨裝置即時同步與歷史訂單管理。
>
> A real-time group food ordering web application powered by JavaScript and Firebase.

**[線上體驗 Live Demo](https://groupfoodorder-fbb0a.web.app)**

## 專案介紹

「要吃什麼？」旨在簡化公司、班級或朋友之間的團體訂餐流程。團主可建立訂餐團，成員使用手機或電腦即可參與；系統即時彙整訂單、品項數量與金額，減少手動統計及漏單的情況。

本專案以 **HTML5、CSS3、JavaScript（ES Modules）** 開發前端，搭配 **Firebase Authentication、Cloud Firestore、Firebase Hosting**，完成可部署、可跨裝置使用的 Web Application。

## 核心功能

| 功能 | 說明 |
| --- | --- |
| **多人即時訂餐** | 使用 Firestore 即時監聽更新訂餐團、訂單與統計資訊。 |
| **快速加入訂餐團** | 首頁可查看開放中的訂餐團，優先進入最新公開團體，也可透過連結與團號確認。 |
| **餐廳＋飲料店合併訂餐** | 一個訂餐團可同時選擇餐廳及飲料店，統一計算金額。 |
| **永久餐廳菜單** | 菜單儲存在 Firestore，可新增、編輯、刪除及重複使用；管理操作依建立者權限限制。 |
| **JSON 菜單匯入** | 批次匯入菜單，支援單店最多 120 個品項、0.5 元價格與品項排序。 |
| **飲料客製化** | 支援各品項杯型售價、甜度、冰量、多選加料及備註，依設定計算價格。 |
| **個人與團體訂單管理** | 支援購物車、送出訂單、修改／取消自己的訂單，以及即時查看團體明細。 |
| **自動統計與報表** | 統整各店品項數量、個人／團體金額，支援 CSV 匯出。 |
| **結單與歷史保存** | 團主結束訂餐時保存結單日期、店家、品項與金額快照，可查看及匯出歷史資料。 |
| **響應式介面** | 支援桌面與手機瀏覽，採用 SVG Icon 統一介面風格。 |

## 技術架構

| 類別 | 技術 | 用途 |
| --- | --- | --- |
| Frontend | HTML5、CSS3、JavaScript (ES6+) | 頁面、互動、表單與價格計算 |
| UI | Responsive Web Design、SVG | 跨裝置介面與圖示 |
| Authentication | Firebase Authentication | 匿名使用者登入與身分識別 |
| Database | Cloud Firestore (NoSQL) | 儲存店家、訂餐團、訂單與歷史紀錄 |
| Real-time | Firestore `onSnapshot()` | 跨裝置同步資料變動 |
| Authorization | Firestore Security Rules | 管理資料讀寫與團主／建立者權限 |
| Hosting | Firebase Hosting | 部署公開網站 |
| Data Exchange | JSON、CSV | 菜單匯入與訂單報表匯出 |

```mermaid
flowchart TD
    A[桌面／手機瀏覽器] --> B[HTML · CSS · JavaScript]
    B --> C[Firebase Authentication]
    B <-->|即時讀寫| D[(Cloud Firestore)]
    E[Firestore Security Rules] -.存取控制.-> D
    F[Firebase Hosting] -->|提供網站| A
```

### Firestore 資料結構

```text
restaurants/{restaurantId}             永久餐廳與飲料店菜單
activeGroups/{groupId}                公開中的訂餐團索引
groups/{groupId}                      訂餐團資訊與當次菜單快照
groups/{groupId}/orders/{orderId}     團體訂單
users/{uid}/histories/{archiveId}    團主的歷史結單紀錄
```

餐廳原始菜單與訂餐團使用的菜單快照分開保存，因此後續調整永久菜單，不會直接改寫已建立訂餐團的餐點資訊。

## 專案檔案

```text
GroupFoodOrder/
├── index.html        網頁結構與 SVG Icon
├── style.css         響應式樣式
├── script.js         訂餐、Firebase 與資料處理邏輯
├── firestore.rules   Firestore 安全規則
├── public/           Firebase Hosting 發布目錄
│   ├── index.html
│   ├── style.css
│   └── script.js
├── firebase.json     Firebase CLI 設定
├── .firebaserc       預設 Firebase 專案 ID
├── .gitignore        Git 忽略清單
└── README.md         專案說明
```

> `public/`、`firebase.json`、`.firebaserc` 取決於本機 Firebase Hosting 的初始化設定。若從程式原始碼壓縮檔建立專案，需自行完成 Hosting 初始化。

## 本機執行與部署

### 1. 建立自己的 Firebase 專案

1. 在 [Firebase Console](https://console.firebase.google.com/) 建立 Firebase 專案。
2. 啟用 **Authentication → Sign-in method → Anonymous**。
3. 建立 **Cloud Firestore** 資料庫，並設定適當的安全規則。
4. 啟用 **Firebase Hosting**。
5. 將 `script.js` 內的 `firebaseConfig` 改為你自己的 Firebase Web App 設定。

### 2. 在本機啟動

本專案使用瀏覽器原生 ES Modules 與 Firebase CDN，無需額外的前端打包框架。可使用 VS Code 的 Live Server，或在專案資料夾啟動簡易 HTTP Server：

```bash
python -m http.server 5500
```

開啟 `http://localhost:5500`。

### 3. 部署 Firebase Hosting（Windows PowerShell）

安裝並登入 Firebase CLI：

```powershell
npm install -g firebase-tools
firebase login
```

首次使用時，先在專案目錄執行 `firebase init hosting`，將 Hosting 的公開目錄設定為 `public`，並連結你自己的 Firebase 專案。之後可執行：

```powershell
Copy-Item .\index.html, .\style.css, .\script.js -Destination .\public\ -Force
firebase deploy --only hosting
```

若修改了 `firestore.rules`，可用 `firebase deploy --only firestore:rules`（或透過 Firebase Console 的 **Firestore Database → Rules**）發布；**只部署 Hosting 不會更新資料庫規則**。

## 操作流程

1. 在永久餐廳清單新增店家，或匯入 JSON 菜單。
2. 選擇餐廳、飲料店，建立並公開訂餐團。
3. 成員從首頁進入同一訂餐團，選擇餐點與客製飲料。
4. 訂單送出後，所有人可即時查看團體訂單及彙總。
5. 團主結束訂餐，保存歷史明細並匯出 CSV。

## 專案現況與後續規劃

**目前已完成：** 網頁版多人訂餐、永久菜單、雙店點餐、飲料客製、資料同步、結單歷史與 CSV 匯出。

**規劃中（尚未實作）：**

- Google／Apple 帳號登入與跨裝置身分延續。
- 由可信任的後端驗證餐點與客製選項價格。
- 更細緻的權限、隱私與防濫用機制。
- PWA／Android／iOS App 版本。

## 注意事項

- 目前採用 **Firebase 匿名登入**；清除瀏覽器資料或更換裝置，可能失去原帳號的管理權限及歷史紀錄存取權。
- 訂餐與即時同步需要可用的網路及 Firebase 服務。
- 目前的前端價格計算不等同可信任的後端結帳驗證，尚不建議直接作為正式金流收款系統。
- 公開原始碼前，請確認不含 Firebase **Service Account 私鑰**、API 私密金鑰、真實顧客個資或其他不應公開的資料，並檢查 Firestore 安全規則。Firebase Web App 的公開設定與服務端私鑰應區分管理。
- **公開 GitHub 專案前請注意**：目前 `script.js` 指向既有的線上 Firebase 專案，而非獨立的測試資料庫。其他人複製此程式執行，可能連線到你的現有後端；建議另外建立示範 Firebase 專案，避免測試行為干擾正式訂單。
- 上傳至 GitHub 時，請上傳**解壓縮後的檔案與資料夾**，不要把整包 ZIP 當成唯一檔案上傳。

---

**Project:** GroupFoodOrder — 要吃什麼？  
**Version:** V24.1 Web Application  
**Live Demo:** https://groupfoodorder-fbb0a.web.app
