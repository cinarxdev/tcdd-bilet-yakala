<div align="center">

<img src="https://img.shields.io/badge/TCDD-Bilet_Yakala-E30613?style=for-the-badge&logo=train&logoColor=white" alt="TCDD Bilet Yakala" />

# 🚅 TCDD Bilet Yakala

### *Puppeteer Tabanlı Akıllı Tren Bileti Takip & Bildirim Sistemi*

**TCDD Taşımacılık seferlerini gerçek tarayıcı oturumu üzerinden izleyin, boş koltuk açıldığı an Telegram'a anlık bildirim alın.**

<br />

[![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Puppeteer](https://img.shields.io/badge/Puppeteer-Browser_Automation-40B5A4?style=flat-square&logo=puppeteer&logoColor=white)](https://pptr.dev/)
[![Express](https://img.shields.io/badge/Express-4.x-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![Telegram Bot](https://img.shields.io/badge/Telegram-Bot_API-26A5E4?style=flat-square&logo=telegram&logoColor=white)](https://core.telegram.org/bots)
[![Platform](https://img.shields.io/badge/Platform-Windows_|_Linux_|_macOS-informational?style=flat-square)]()

<br />


---

</div>

## 📖 Proje Hakkında

**TCDD Bilet Yakala**, aradığınız tren seferinde boş koltuk bulunamadığında devreye giren akıllı bir takip asistanıdır. Sistem **Puppeteer** aracılığıyla gerçek bir tarayıcı oturumu başlatır, **JWT token'ını** otomatik olarak yakalar ve TCDD resmî API'sine yetkilendirilmiş istekler gönderir.

Belirlediğiniz kriterlere uygun koltuk açıldığı veya iptal edildiği an, **Telegram üzerinden saniyeler içinde** bildirim alırsınız. Bot hem **Telegram sohbeti üzerinden** hem de **web dashboard üzerinden** kontrol edilebilir; her iki arayüz de aynı backend'i paylaşır.

<br />

## ✨ Öne Çıkan Özellikler

<table>
<tr>
<td width="50%" valign="top">

### 🎭 Puppeteer Tarayıcı Otomasyonu
Gerçek bir Chromium / Edge oturumu ile TCDD ebilet sistemine erişir. Gereksiz kaynakları (image, font, media) engelleyerek performansı optimize eder ve `.tcdd_user_data` profili üzerinden oturumu korur.

</td>
<td width="50%" valign="top">

### 🔑 Otomatik Token Yönetimi
JWT'nin `exp` claim'ini okuyarak **token expiry** kontrolü yapar. Süresi dolmadan önce oturumu **hard refresh** eder. 401/403 alındığında otomatik yeniden deneme mantığı mevcuttur.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🔄 Gidiş-Dönüş Desteği
Tek tıkla hem gidiş hem dönüş seferini izlemeye alın. Dönüş saatinin gidiş varışından önce olamayacağı **otomatik validasyon** ile kontrol edilir.

</td>
<td width="50%" valign="top">

### 💺 Çoklu Kabin Sınıfı
Sadece ekonomi değil; tüm kabin sınıflarının **müsaitliğini ve fiyatını** listeler. Sefer kartlarını açarak her kabinin detaylı fiyat/koltuk bilgisini görebilirsiniz.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 📱 Çift Arayüz Kontrolü
**Web dashboard** üzerinden görsel sefer arama + **Telegram bot** üzerinden metin tabanlı hızlı izleme. İki arayüz aynı veritabanını kullanır; bir arayüzde eklenen izleme diğerinde görünür.

</td>
<td width="50%" valign="top">

### 💾 Kalıcı Veri & Otomatik Restore
Tüm izlemeler `database.json` içinde tutulur. Bot yeniden başlatıldığında **aktif izlemeler otomatik yüklenir** ve kaldığı yerden devam eder.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### ⏱️ Ayarlanabilir Kontrol Aralığı
Kontrol sıklığını **2 ile 720 dakika** arasında ayarlayın (`/ayar` komutu veya web panel). Aralık değiştiğinde tüm aktif izlemeler anında yeniden programlanır.

</td>
<td width="50%" valign="top">

### 📊 İstatistik & Geçmiş
Kullanıcı bazında **toplam arama, izleme, bulunan yer** istatistikleri tutulur. Son 50 arama geçmişte saklanır. Global bot istatistikleri `/durum` ile görüntülenir.

</td>
</tr>
</table>

<br />

## 🧰 Teknoloji Yığını

<div align="center">

| Katman | Teknoloji | Sürüm / Notlar |
|:------:|:---------:|:--------------:|
| **Runtime** | Node.js | v18+ |
| **Web Framework** | Express.js | REST API + Static Server |
| **Browser Automation** | Puppeteer | Chromium / Edge |
| **Telegram** | node-telegram-bot-api | Long polling |
| **Middleware** | cors, body-parser, dotenv | - |
| **Veri Depolama** | JSON (file-based) | `database.json` |
| **Frontend** | Vanilla HTML / CSS / JS | Inter font + Font Awesome 6 |

</div>

<br />

## 📂 Proje Yapısı

```
tcdd-bilet-yakala/
│
├── 📄 main.js                    # Ana giriş noktası — bot + express server
├── 📄 ebilet-session.js          # Puppeteer oturum & JWT yönetimi
├── 📄 database.json              # Kullanıcı + izleme kalıcı verisi (otomatik oluşur)
├── 📄 package.json               # Proje bağımlılıkları
├── 🔐 .env                       # Ortam değişkenleri
├── 📁 .tcdd_user_data/           # Puppeteer kullanıcı profili (otomatik)
│
└── 📁 public/                    # Web dashboard statik dosyaları
    ├──  index.html             # Tek sayfa uygulama (multi-step flow)
    ├──  style.css              # Tema & Stil
    ├──  app.js                 # Frontend mantığı
    ├──  biletyakala.png        # Logo
    └──  yht.svg                # Logo
```

<br />

---

## ⚠️ Yasal Uyarı

>  Bu yazılım tamamen **açık kaynaklı olup yalnızca eğitim ve araştırma amacıyla** geliştirilmiştir. Bot, verileri TCDD Taşımacılık A.Ş. resmî ebilet sistemi üzerinden Puppeteer ile başlatılan bir tarayıcı oturumu aracılığıyla alır.


> Devlet sitelerine veya kamu sistemlerine kasıtlı yük bindiren, sistem işleyişini bozan ya da **ticari kazanç / karaborsa** hedefleyen amaçlarla istek göndermek **T.C. kanunlarına aykırıdır.** Bu sebeple bot; minimum **2 dakikalık** kontrol aralığına zorlanmıştır (bu alt limit yazılım tarafından güvence altına alınmıştır).

> Bu yazılımın ve kod parçalarının kullanımından, doğabilecek sistem engellemelerinden veya hukuki sonuçlardan doğacak her türlü sorumluluk **tamamen KULLANICIYA aittir.** Projenin geliştiricisi hiçbir sorumluluk kabul etmez.

<br />

---

## 🚀 Kurulum & Çalıştırma

### 1️⃣ Gereksinimler

<div align="center">

| Gereksinim | Açıklama | Kaynak |
|:----------:|:--------:|:------:|
| 🟢 **Node.js** | v18 veya üzeri | [nodejs.org](https://nodejs.org/) |
| 🤖 **Telegram Bot Token** | BotFather'dan oluşturulan token | [@BotFather](https://t.me/BotFather) |
| 🆔 **Telegram Chat ID** | Botun size mesaj gönderebilmesi için | [@GetMyChatID_Bot](https://t.me/GetMyChatID_Bot) |
| 🌐 **Tarayıcı** | Chrome / Edge / Chromium | Sistem kurulu |

</div>

> Puppeteer, `TCDD_BROWSER_PATH` belirtilmemişse kendi indirdiği Chromium'u kullanır. Masaüstünde kurulu Chrome/Edge tarayıcınızın yolunu vermek **daha stabil** sonuç verir.

<br />

### 2️⃣ Bağımlılıkları Yükleyin

```bash
npm install
```

Yüklenen başlıca paketler:

```
puppeteer · node-telegram-bot-api · express · cors · body-parser · dotenv
```

<br />

### 3️⃣ Yapılandırma (`.env`)

Kök dizindeki `.env` dosyasını oluşturun / düzenleyin:

```env
# ─── TELEGRAM AYARLARI ─────────────────────────────────────
# BotFather'dan aldığınız token
TELEGRAM_TOKEN=123456789:ABCabcABCabc

# Size mesaj gönderilecek Chat ID
TELEGRAM_CHAT_ID=123456789

# ─── TARAYICI AYARLARI ─────────────────────────────────────
# Özel tarayıcı yolu (opsiyonel — boş bırakılırsa Puppeteer'ın kendi Chromium'u kullanılacaktır.)
# Windows Edge: C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe
# Linux:        /usr/bin/google-chrome
# macOS:        /Applications/Google Chrome.app/Contents/MacOS/Google Chrome
TCDD_BROWSER_PATH=

# ─── GELİŞMİŞ AYARLAR (opsiyonel) ──────────────────────────
# Kontrol aralığı (milisaniye) — varsayılan 120000 (2dk)
BOT2_INTERVAL_MS=120000

# Sayfa navigasyon timeout (milisaniye) — varsayılan 60000
TCDD_NAV_TIMEOUT_MS=60000

# Token yenileme güvenlik marjı (saniye) — varsayılan 30
TCDD_TOKEN_REFRESH_MARGIN_SEC=30

# Web dashboard portu — varsayılan 3000
PORT=3000
```

<br />

### 4️⃣ Sistemi Başlatın

```bash
node main.js
```

Eğer her şey sorunsuz ise aşağıdaki gibi bir çıktı alacaksınız:
```
  🚅 TCDD BİLET YAKALA v1
  Akıllı Tren Bileti Takip & Bildirim Sistemi

  ➜  Panel URL:    http://localhost:3000
  ➜  Telegram Bot: Aktif ✨
  ➜  Aralık:       120 saniye
  ➜  Kullanıcı:    1 kayıtlı

  Made with cinarxdev ❤️
  Uygulamayı kapatmak için CTRL+C tuşlayın.
```

<br />

> **💡 VPS / 7-24 Çalıştırma:** Terminal kapandığında dahi botun çalışmaya devam etmesi için **PM2** kullanın.

```bash
npm install -g pm2
pm2 start main.js --name tcdd-bot
pm2 save
pm2 startup                 # Sunucu açılışında otomatik başlatma
```

<br />

### 5️⃣ Web Arayüzüne Erişim

<div align="center">

### 🌐 [http://localhost:3000](http://localhost:3000)

*Sunucu için: `http://sunucu_ip:3000`*

</div>

**Web Dashboard Akışı:**

```
┌──────────────────────────────────────────────────────────────
│                                                             
│   1️⃣  ROTA SEÇİMİ                                           
│       Kalkış + Varış istasyonu   
│       Gidiş tarihi + (opsiyonel) Dönüş tarihi               
│                                                             
│   2️⃣  SEFER LİSTESİ                                         
│       Tüm seferler · Kabin fiyatları · Koltuk durumları     
│       Gidiş-dönüş modunda çift seçim                        
│                                                             
│   3️⃣  İZLEMEYİ BAŞLAT                                      
│       Bot arka planda x dakikada bir kontrol eder           
│       Yer açıldığı an Telegram'a bildirim                   
│                                                             
└──────────────────────────────────────────────────────────────
```

<br />

---

## 🤖 Telegram Komutları

Bot doğrudan Telegram üzerinden tam kontrol sunar:

<div align="center">

| Komut | Açıklama |
|:-----:|:--------:|
| `/start` | Botu başlatır, hoşgeldin mesajı ve komut listesi gösterir |
| `/kur` | Yeni izleme kurulumuna başlar (kalkış → varış → tarih → sefer) |
| `/aktifler` | Aktif izlemelerinizi listeler (sayfalı, tek tıkla silme) |
| `/durdur` | Tüm aktif izlemelerinizi durdurur |
| `/durum` | Kişisel + global istatistikleri ve sistem durumunu gösterir |
| `/ayar <dakika>` | Kontrol aralığını değiştirir (2-720 dk arası) |

</div>

**Örnek kullanım:**

```
/ayar 5          → Her 5 dakikada bir kontrol
/ayar            → Mevcut ayarı görüntüle
```

<br />

---

## 🔌 REST API Referansı

Web dashboard tarafından kullanılan API uç noktaları (kendi entegrasyonlarınız için de kullanabilirsiniz):

<div align="center">

| Method | Endpoint | Açıklama |
|:------:|:--------:|:--------:|
| `GET` | `/api/status` | Bot yapılandırma durumu + kontrol aralığı |
| `GET` | `/api/stations` | Aktif istasyonların listesi (pair bilgisiyle) |
| `POST` | `/api/trips` | Sefer arama (gidiş + opsiyonel dönüş) |
| `GET` | `/api/watches` | Aktif izlemeleri listele |
| `POST` | `/api/add-watch` | Yeni izleme ekle (tek veya gidiş-dönüş) |
| `DELETE` | `/api/watches/:key` | Belirli bir izlemeyi sil |
| `POST` | `/api/config` | Kontrol aralığı güncelle |

</div>

<details>
<summary><b>📋 Örnek İstekler</b></summary>
<br />

**Sefer Arama:**
```bash
curl -X POST http://localhost:3000/api/trips \
  -H "Content-Type: application/json" \
  -d '{
    "depId": 1325,
    "depName": "İSTANBUL(SÖĞÜTLÜÇEŞME)",
    "arrId": 1135,
    "arrName": "ANKARA GAR",
    "dateStr": "25-04-2026",
    "returnDateStr": "28-04-2026"
  }'
```

**Kontrol Aralığı Değiştirme:**
```bash
curl -X POST http://localhost:3000/api/config \
  -H "Content-Type: application/json" \
  -d '{"intervalMins": 5}'
```

</details>

<br />

---

## 🔄 Veri Akışı & Mimari

```
┌──────────────────┐         ┌──────────────────────┐         ┌─────────────────┐
│   Kullanıcı      │────────▶│   Web Dashboard      │────────▶│                 │
│  (Browser)       │         │  (Express + Static)  │         │    main.js      │
└──────────────────┘         └──────────────────────┘         │  (Orchestrator) │
                                                              │                 │
┌──────────────────┐         ┌──────────────────────┐         │                 │
│   Kullanıcı      │────────▶│  Telegram Bot API    │────────▶│                 │
│  (Telegram)      │         │   (Long Polling)     │         │                 │
└──────────────────┘         └──────────────────────┘         └────────┬────────┘
                                                                       │
                                                                       ▼
                                                              ┌─────────────────┐
                                                              │ ebilet-session  │
                                                              │   (Puppeteer)   │
                                                              └────────┬────────┘
                                                                       │
                                                      JWT + API Request│
                                                                       ▼
                                                              ┌─────────────────┐
                                                              │  TCDD ebilet    │
                                                              │   resmî API     │
                                                              └─────────────────┘
```

<br />

## 🔧 Sorun Giderme

<details>
<summary><b>❓ "JWT yakalanamadı" hatası alıyorum</b></summary>
<br />

- İlk başlatmada TCDD sitesinin yüklenmesi için internet bağlantınızı kontrol edin
- Tarayıcı penceresi açıldığında TCDD sitesinin doğru yüklendiğini gözlemleyin
- `TCDD_NAV_TIMEOUT_MS=120000` ile timeout süresini artırın
- `.tcdd_user_data/` klasörünü silip yeniden deneyin (temiz profil)

</details>

<details>
<summary><b>❓ Telegram mesajı gelmiyor</b></summary>
<br />

- `.env` içindeki `TELEGRAM_TOKEN` ve `TELEGRAM_CHAT_ID` değerlerini kontrol edin
- Botunuza Telegram'dan en az bir kez `/start` mesajı gönderdiğinizden emin olun
- `pm2 logs tcdd-bot` ile hata log'larını kontrol edin

</details>

<details>
<summary><b>❓ Web arayüzü açılmıyor</b></summary>
<br />

- **3000** portunun başka bir uygulama tarafından kullanılmadığından emin olun.
- Farklı port için `.env` içine `PORT=3002` ekleyin
- VPS/VDS'de firewall: `sudo ufw allow 3000`

</details>

<details>
<summary><b>❓ Linux sunucumda Puppeteer başlamıyor</b></summary>
<br />

Bot, tarayıcıyı **görünür modda** başlatır. Grafik arayüzü olmayan bir VPS'de `xvfb` (virtual framebuffer) kullanmanız gerekir:

```bash
# Xvfb ve Chromium bağımlılıklarını yükleyin
sudo apt-get update
sudo apt-get install -y xvfb \
  ca-certificates fonts-liberation libasound2 libatk-bridge2.0-0 \
  libatk1.0-0 libc6 libcairo2 libcups2 libdbus-1-3 libexpat1 \
  libfontconfig1 libgbm1 libgcc1 libglib2.0-0 libgtk-3-0 \
  libnspr4 libnss3 libpango-1.0-0 libpangocairo-1.0-0 \
  libstdc++6 libx11-6 libx11-xcb1 libxcb1 libxcomposite1 \
  libxcursor1 libxdamage1 libxext6 libxfixes3 libxi6 \
  libxrandr2 libxrender1 libxss1 libxtst6 lsb-release \
  wget xdg-utils

# Botu Xvfb ile başlatın
xvfb-run -a node main.js

# PM2 ile:
pm2 start "xvfb-run -a node main.js" --name tcdd-bot
```

Veya `TCDD_BROWSER_PATH=/usr/bin/google-chrome` ile sistem tarayıcısını kullanın.

</details>

<details>
<summary><b>❓ database.json bozuldu / silmek istiyorum</b></summary>
<br />

Botu durdurup `database.json` dosyasını silin — bot bir sonraki başlangıçta temiz bir dosya oluşturacaktır. Uyarı: tüm izleme geçmişiniz silinir.

</details>

<br />

---

<div align="center">

###  **Developed by cinarxdev ❤️**

<sub>Bu proje eğitim amaçlıdır. Yasal tüm sorumluluk kullanan kullanıcıya aittir.</sub>

</div>