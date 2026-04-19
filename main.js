

require('dotenv').config({ quiet: true });
const TelegramBot = require('node-telegram-bot-api');
const ebiletSession = require('./ebilet-session.js');
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const crypto = require('crypto');

const TELEGRAM_TOKEN = (process.env.TELEGRAM_TOKEN || '').trim() || null;
const TELEGRAM_CHAT_ID = (process.env.TELEGRAM_CHAT_ID || '').trim() || null;
let INTERVAL_MS = Number(process.env.BOT2_INTERVAL_MS || 120_000);
const TRAINS_PER_PAGE = 5;

const API_BASE = 'https://web-api-prod-ytp.tcddtasimacilik.gov.tr';
const ENV_PARAMS = 'environment=dev&userId=1';

const TZ = 'Europe/Istanbul';
const DB_PATH = path.join(__dirname, 'database.json');
const STATIONS_PATH = path.join(__dirname, 'response.json');

let STATIONS = [];
const STATIONS_MAP = new Map();

async function loadStations() {
  const STATIONS_URL = `https://cdn-api-prod-ytp.tcddtasimacilik.gov.tr/datas/station-pairs-INTERNET.json?${ENV_PARAMS}`;
  console.log('🚉 İstasyon listesi güncelleniyor…');
  try {
    const data = await ebiletSession.fetchJson(STATIONS_URL);
    if (Array.isArray(data) && data.length > 0) {
      STATIONS = data;
      STATIONS_MAP.clear();
      STATIONS.forEach(s => STATIONS_MAP.set(s.id, s));
      console.log(`✅ ${STATIONS.length} istasyon API'den yüklendi.`);
      return true;
    }
  } catch (e) {
    console.warn(`⚠️ API'den istasyonlar çekilemedi (${e.message}). Yerel dosya deneniyor…`);
  }

  try {
    if (fs.existsSync(STATIONS_PATH)) {
      const raw = fs.readFileSync(STATIONS_PATH, 'utf8');
      STATIONS = JSON.parse(raw);
      STATIONS_MAP.clear();
      STATIONS.forEach(s => STATIONS_MAP.set(s.id, s));
      console.log(`📂 ${STATIONS.length} istasyon yerel dosyadan yüklendi.`);
      return true;
    }
  } catch (e) {
    console.error(`❌ İstasyonlar yüklenemedi: ${e.message}`);
  }
  return false;
}

function searchStation(query) {
  const q = query.toLocaleUpperCase('tr-TR');
  return STATIONS.filter(s =>
    s.ticketSaleActive &&
    (s.name.toLocaleUpperCase('tr-TR').includes(q) || (s.city?.name || '').toLocaleUpperCase('tr-TR').includes(q))
  ).slice(0, 10);
}

function getArrivalStations(departureId) {
  const s = STATIONS_MAP.get(departureId);
  if (!s || !s.pairs) return [];
  return s.pairs.map(pid => STATIONS_MAP.get(pid)).filter(Boolean);
}

function searchArrivalStation(departureId, query) {
  const q = query.toLocaleUpperCase('tr-TR');
  const arrivals = getArrivalStations(departureId);
  return arrivals.filter(s =>
    s.ticketSaleActive &&
    (s.name.toLocaleUpperCase('tr-TR').includes(q) || (s.city?.name || '').toLocaleUpperCase('tr-TR').includes(q))
  ).slice(0, 10);
}

const CB = {
  TRAIN_SELECT: 'ts',
  PAGE: 'pg',
  WATCH_STOP: 'ws',
  AKTIF_PAGE: 'ap',
  REFRESH: 'rf',
  AKTIF_REFRESH: 'ar',
  DEP_SELECT: 'ds',
  ARR_SELECT: 'as',
};

let db = {
  users: {},
  globalStats: {
    botStartedAt: new Date().toISOString(),
    totalSearches: 0,
    totalWatchesStarted: 0,
    totalNotifications: 0
  },
  pendingWebWatches: {}
};

function loadDb() {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      db = {
        users: parsed.users || {},
        globalStats: { ...db.globalStats, ...parsed.globalStats },
        pendingWebWatches: parsed.pendingWebWatches || {},
      };
      console.log(`📂 database.json yüklendi (${Object.keys(db.users).length} kullanıcı)`);
    } else {
      console.log('📂 database.json bulunamadı, yeni oluşturulacak.');
    }
  } catch (e) {
    console.warn('⚠️ database.json okunamadı:', e.message);
  }
}

let saveTimer = null;
function saveDb() {

  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
    } catch (e) {
      console.error('❌ database.json yazılamadı:', e.message);
    }
  }, 500);
}

function saveDbNow() {
  if (saveTimer) clearTimeout(saveTimer);
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
  } catch (e) {
    console.error('❌ database.json yazılamadı:', e.message);
  }
}

function getDbUser(chatId) {
  const key = String(chatId);
  if (!db.users[key]) {
    db.users[key] = {
      chatId: Number(chatId),
      username: null,
      firstName: '',
      lastName: null,
      joinedAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      watches: [],
      searchHistory: [],
      stats: { totalSearches: 0, totalWatchesStarted: 0, totalFound: 0 },
    };
  }
  return db.users[key];
}

function touchUser(msg) {
  const u = getDbUser(msg.chat.id);
  u.lastActiveAt = new Date().toISOString();
  if (msg.from) {
    u.username = msg.from.username || null;
    u.firstName = msg.from.first_name || '';
    u.lastName = msg.from.last_name || null;
  }
  saveDb();
  return u;
}

function addSearchHistory(chatId, dateStr, trainCount) {
  const u = getDbUser(chatId);
  u.searchHistory.push({ dateStr, searchedAt: new Date().toISOString(), trainCount });

  if (u.searchHistory.length > 50) u.searchHistory = u.searchHistory.slice(-50);
  u.stats.totalSearches++;
  db.globalStats.totalSearches++;
  saveDb();
}

function addWatchToDb(chatId, watchData) {
  const u = getDbUser(chatId);

  const idx = u.watches.findIndex(w => w.key === watchData.key);
  if (idx >= 0) {
    u.watches[idx] = watchData;
  } else {
    u.watches.push(watchData);
  }
  u.stats.totalWatchesStarted++;
  db.globalStats.totalWatchesStarted++;
  saveDb();
}

function updateWatchInDb(chatId, key, updates) {
  const u = getDbUser(chatId);
  const w = u.watches.find(w => w.key === key);
  if (w) Object.assign(w, updates);
  saveDb();
}

function removeWatchFromDb(chatId, key) {
  const u = getDbUser(chatId);
  u.watches = u.watches.filter(w => w.key !== key);
  saveDb();
}

function removeAllWatchesFromDb(chatId) {
  const u = getDbUser(chatId);
  const count = u.watches.length;
  u.watches = [];
  saveDb();
  return count;
}

function incrementNotification(chatId, key) {
  const u = getDbUser(chatId);
  const w = u.watches.find(w => w.key === key);
  if (w) w.foundCount = (w.foundCount || 0) + 1;
  u.stats.totalFound++;
  db.globalStats.totalNotifications++;
  saveDb();
}

function changeInterval(ms, botInstance) {
  const newMs = Math.max(120000, Math.min(43200000, ms));
  INTERVAL_MS = newMs;

  for (const [key, w] of watches.entries()) {
    if (w.intervalId) clearInterval(w.intervalId);
    if (w.active !== false && botInstance) {
      const tick = createTick(botInstance, w);
      w.intervalId = setInterval(tick, INTERVAL_MS);
    }
  }
  return newMs;
}

function parseApiDateTime(iso) {
  const s = String(iso || '').trim();
  if (!s) return null;
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) return new Date(s);
  if (s.includes('T')) return new Date(`${s.replace(/Z$/i, '')}Z`);
  return new Date(s);
}

function formatTimeFromIso(iso) {
  const d = parseApiDateTime(iso);
  if (!d || Number.isNaN(d.getTime())) return String(iso || '').slice(11, 16) || '';
  return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
}

function formatTimeFromMs(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
}

function nowTR() {
  return new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: TZ });
}

function buildBody(departureDateFull, depId, depName, arrId, arrName, returnDateFull = null) {
  const routes = [{
    departureStationId: depId,
    departureStationName: depName,
    arrivalStationId: arrId,
    arrivalStationName: arrName,
    departureDate: departureDateFull,
  }];

  if (returnDateFull) {
    routes.push({
      departureStationId: arrId,
      departureStationName: arrName,
      arrivalStationId: depId,
      arrivalStationName: depName,
      departureDate: returnDateFull,
    });
  }

  return {
    searchRoutes: routes,
    passengerTypeCounts: [{ id: 0, count: 1 }],
    searchReservation: false,
    searchType: 'DOMESTIC',
    blTrainTypes: ['TURISTIK_TREN'],
  };
}

async function fetchAvailability(departureDateFull, depId, depName, arrId, arrName, returnDateFull = null) {
  const body = buildBody(departureDateFull, depId, depName, arrId, arrName, returnDateFull);
  return ebiletSession.fetchJson(`${API_BASE}/tms/train/train-availability?${ENV_PARAMS}`, {
    method: 'POST',
    body,
  });
}

function maxEconomyForTrain(train) {
  let max = 0;
  for (const fi of train.availableFareInfo || []) {
    for (const cc of fi.cabinClasses || []) {
      const name = (cc.cabinClass?.name || '').toUpperCase();
      const code = cc.cabinClass?.code || '';
      if (!name.includes('EKONOM') && code !== 'Y1') continue;
      if (typeof cc.availabilityCount === 'number') max = Math.max(max, cc.availabilityCount);
      for (const b of cc.bookingClassAvailabilities || []) {
        if (typeof b.availability === 'number') max = Math.max(max, b.availability);
      }
    }
  }
  for (const car of train.cars || []) {
    for (const av of car.availabilities || []) {
      const cid = av.cabinClass?.id;
      const name = (av.cabinClass?.name || '').toUpperCase();
      if (cid !== 2 && !name.includes('EKONOM')) continue;
      if (typeof av.availability === 'number') max = Math.max(max, av.availability);
      for (const p of av.pricingList || []) {
        if (typeof p.availability === 'number') max = Math.max(max, p.availability);
      }
    }
  }
  return max;
}

function extractTrainRows(data, fromId) {
  const byId = new Map();
  for (const leg of data.trainLegs || []) {
    for (const ta of leg.trainAvailabilities || []) {
      for (const train of ta.trains || []) {
        if (byId.has(train.id)) continue;
        let depart = '';
        let arrive = '';
        let duration = 0;
        let price = 0;
        let isReservable = !!train.reservable;
        let totalDistance = 0;
        let stopCount = 0;

        const segs = train.trainSegments || train.segments || [];
        const first = segs.find((s) => s.departureStationId === fromId) || segs[0];
        const last = segs[segs.length - 1];

        if (first?.departureTime) depart = formatTimeFromIso(first.departureTime);
        else if (train.segments?.[0]?.departureTime != null) {
          depart = formatTimeFromMs(train.segments[0].departureTime);
        }

        if (last?.arrivalTime) arrive = formatTimeFromIso(last.arrivalTime);
        else if (train.segments?.[train.segments.length - 1]?.arrivalTime != null) {
          arrive = formatTimeFromMs(train.segments[train.segments.length - 1].arrivalTime);
        }

        if (train.minPrice?.priceAmount) {
          price = train.minPrice.priceAmount;
        }

        for (const s of segs) {
          duration += (s.duration || 0) + (s.stopDuration || 0);
          totalDistance += (s.distance || 0);
          if (s.stops) stopCount++;
        }

        const faresMap = new Map();
        for (const car of train.cars || []) {
          for (const av of car.availabilities || []) {
            const cc = av.cabinClass;
            if (!cc) continue;
            const key = cc.id;
            if (!faresMap.has(key)) {
              faresMap.set(key, {
                id: cc.id,
                code: cc.code,
                name: cc.name,
                availability: 0,
                minPrice: null,
              });
            }
            const entry = faresMap.get(key);
            entry.availability = Math.max(entry.availability, av.availability || 0);
            for (const p of av.pricingList || []) {
              const amt = p.fareBasis?.price?.priceAmount || p.basePrice?.priceAmount;
              if (amt && (entry.minPrice === null || amt < entry.minPrice)) {
                entry.minPrice = amt;
              }
            }
          }
        }
        const fares = [...faresMap.values()].filter(f => f.minPrice !== null || f.availability > 0);

        let economyCount = 0;
        for (const f of fares) {
          const name = (f.name || '').toUpperCase();
          const code = (f.code || '').toUpperCase();
          if (name.includes('EKONOM') || code === 'Y1' || code === 'ECO' || code === 'EC') {
            economyCount = Math.max(economyCount, f.availability);
          }
        }

        if (!economyCount) economyCount = maxEconomyForTrain(train);

        byId.set(train.id, {
          trainId: train.id,
          trainNo: train.number || String(train.trainNumber || '').split('-')[0] || String(train.id),
          name: train.commercialName || train.name || '',
          type: train.type || '',
          depart,
          arrive,
          duration,
          price,
          economyCount,
          isReservable,
          totalDistance: Math.round(totalDistance / 1000),
          stopCount,
          fares,
          route: `${first?.segment?.departureStation?.name || ''} - ${last?.segment?.arrivalStation?.name || ''}`
        });
      }
    }
  }
  return [...byId.values()].sort((a, b) => {
    const ta = a.depart || '99:99';
    const tb = b.depart || '99:99';
    return ta.localeCompare(tb, 'tr');
  });
}

function findTrainById(data, trainId) {
  const id = Number(trainId);
  for (const leg of data.trainLegs || []) {
    for (const ta of leg.trainAvailabilities || []) {
      for (const train of ta.trains || []) {
        if (train.id === id) return train;
      }
    }
  }
  return null;
}

const sessions = new Map();

const watches = new Map();

function makeWatchKey(chatId, trainId, dateStr) {
  return `${chatId}:${trainId}:${dateStr}`;
}

function getSession(chatId) {
  if (!sessions.has(chatId)) {
    sessions.set(chatId, { step: 'idle', currentPage: 0 });
  }
  return sessions.get(chatId);
}

function stopWatch(watchKey) {
  const w = watches.get(watchKey);
  if (!w) return null;
  if (w.intervalId) clearInterval(w.intervalId);
  watches.delete(watchKey);
  removeWatchFromDb(w.chatId, watchKey);
  return w;
}

function stopAllWatchesForChat(chatId) {
  let count = 0;
  for (const [key, w] of watches) {
    if (w.chatId === chatId) {
      if (w.intervalId) clearInterval(w.intervalId);
      watches.delete(key);
      count++;
    }
  }
  removeAllWatchesFromDb(chatId);
  return count;
}

function getWatchesForChat(chatId) {
  const result = [];
  for (const [key, w] of watches) {
    if (w.chatId === chatId) result.push({ key, ...w });
  }
  return result;
}

async function answerCbSafe(bot, callbackQueryId, form = {}) {
  try {
    await bot.answerCallbackQuery(callbackQueryId, form);
    return true;
  } catch (err) {
    const desc = err?.response?.body?.description || (typeof err?.message === 'string' ? err.message : '') || String(err);
    if (/too old|invalid|query id/i.test(desc)) return false;
    console.warn('[TCDD] answerCB:', desc);
    return false;
  }
}

async function editMessageSafe(bot, chatId, messageId, text, opts = {}) {
  try {
    await bot.editMessageText(text, { chat_id: chatId, message_id: messageId, ...opts });
    return true;
  } catch {
    return false;
  }
}

function buildStartMessage() {
  return [
    '╔══════════════════════════════╗',
    '║   🚅  *TCDD Koltuk İzleyici* ',
    '╚══════════════════════════════╝',
    '',
    '📋 *Komutlar*',
    '┌─────────────────────────────┐',
    '│ /kur — Yeni izleme başlat         ',
    '│ /aktifler — Aktif izlemeler        ',
    '│ /durdur — Tümünü durdur           ',
    '│ /durum — Sistem durumu             ',
    '│ /ayar <dakika> — Kontrol aralığı   ',
    '└─────────────────────────────┘',
    '',
  ].join('\n');
}

function buildTrainPageMessage(rows, dateStr, depName, arrName, page) {
  const totalPages = Math.ceil(rows.length / TRAINS_PER_PAGE);
  const start = page * TRAINS_PER_PAGE;
  const pageRows = rows.slice(start, start + TRAINS_PER_PAGE);

  const header = [
    `🚉 *${dateStr}* — ${rows.length} sefer bulundu`,
    `📍 ${depName} → ${arrName}`,
    '',
    `📄 Sayfa *${page + 1}*/${totalPages}`,
    '━━━━━━━━━━━━━━━━━━━━━━━━━',
  ];

  const trainLines = pageRows.map((r, i) => {
    const idx = start + i + 1;
    const eco = r.economyCount;
    let statusIcon, statusText;
    if (eco === undefined || eco === null) {
      statusIcon = '⚪'; statusText = 'Bilinmiyor';
    } else if (eco > 5) {
      statusIcon = '🟢'; statusText = `${eco} koltuk`;
    } else if (eco > 0) {
      statusIcon = '🟡'; statusText = `${eco} koltuk`;
    } else {
      statusIcon = '🔴'; statusText = 'Dolu';
    }
    const arriveStr = r.arrive ? ` 🏁 Varış: *${r.arrive}*` : '';
    const nameStr = r.name ? ` — _${r.name}_` : '';
    const priceStr = r.price ? ` 💰 ${r.price}₺` : '';
    const durStr = r.duration ? ` ⏱️ ${Math.floor(r.duration / 60)}s ${r.duration % 60}dk` : '';

    return [
      `${statusIcon} *${idx}.* Sefer \`${r.trainNo}\`${nameStr}`,
      `     🕐 Kalkış: *${r.depart || '?'}*${arriveStr ? `  ${arriveStr}` : ''}`,
      `     💺 Ekonomi: *${statusText}*${priceStr ? `   ${priceStr}` : ''}${durStr ? `   ${durStr}` : ''}`,
    ].join('\n');
  });

  return [...header, ...trainLines, '', '━━━━━━━━━━━━━━━━━━━━━━━━━'].join('\n');
}

function buildTrainPageKeyboard(rows, page) {
  const totalPages = Math.ceil(rows.length / TRAINS_PER_PAGE);
  const start = page * TRAINS_PER_PAGE;
  const pageRows = rows.slice(start, start + TRAINS_PER_PAGE);

  const trainButtons = pageRows.map((r) => {
    const eco = r.economyCount;
    let icon;
    if (eco === undefined || eco === null) icon = '⚪';
    else if (eco > 5) icon = '🟢';
    else if (eco > 0) icon = '🟡';
    else icon = '🔴';
    const label = `${icon} ${r.trainNo} · ${r.depart || '?'}${eco > 0 ? ` (${eco})` : ''}`;
    return [{ text: label.slice(0, 64), callback_data: `${CB.TRAIN_SELECT}:${r.trainId}` }];
  });

  const navRow = [];
  if (page > 0) navRow.push({ text: '◀️ Önceki', callback_data: `${CB.PAGE}:${page - 1}` });
  navRow.push({ text: `📄 ${page + 1}/${totalPages}`, callback_data: 'noop' });
  if (page < totalPages - 1) navRow.push({ text: 'Sonraki ▶️', callback_data: `${CB.PAGE}:${page + 1}` });

  const actionRow = [{ text: '🔄 Yenile', callback_data: CB.REFRESH }];

  const keyboard = [...trainButtons];
  if (totalPages > 1) keyboard.push(navRow);
  keyboard.push(actionRow);
  return keyboard;
}

function buildActiveWatchesMessage(chatWatches, page = 0) {
  if (!chatWatches.length) {
    return [
      '📊 *Aktif İzlemeler*',
      '━━━━━━━━━━━━━━━━━━━━━━━━━',
      '',
      '💤 Şu an aktif izleme yok.',
      '',
      '💡 /kur ile yeni izleme başlatabilirsiniz.',
    ].join('\n');
  }

  const perPage = 5;
  const totalPages = Math.ceil(chatWatches.length / perPage);
  const start = page * perPage;
  const pageWatches = chatWatches.slice(start, start + perPage);

  const header = [
    '📊 *Aktif İzlemeler*',
    '━━━━━━━━━━━━━━━━━━━━━━━━━',
    `🔢 Toplam: *${chatWatches.length}* izleme aktif`,
    '',
  ];

  const lines = pageWatches.map((w, i) => {
    const idx = start + i + 1;
    const runSec = Math.round((Date.now() - (w.startedAt instanceof Date ? w.startedAt.getTime() : new Date(w.startedAt).getTime())) / 1000);
    const runMin = Math.floor(runSec / 60);
    const runStr = runMin > 0 ? `${runMin}dk ${runSec % 60}sn` : `${runSec}sn`;
    const ecoStr = w.lastEconomy > 0 ? `🟢 ${w.lastEconomy} koltuk` : '🔴 Dolu';
    return [
      `*${idx}.* 🚅 \`${w.trainNo}\` — ${w.depart || '?'}`,
      `     📅 ${w.dateStr}`,
      `     📍 ${w.depName} → ${w.arrName}`,
      `     💺 ${ecoStr}`,
      `     ⏱ ${runStr} · ${w.checkCount} kontrol`,
      `     🔔 ${w.foundCount} kez yer bulundu`,
    ].join('\n');
  });

  const footer = ['', '━━━━━━━━━━━━━━━━━━━━━━━━━'];
  if (totalPages > 1) footer.push(`📄 Sayfa *${page + 1}*/${totalPages}`);
  return [...header, ...lines, ...footer].join('\n');
}

function buildActiveWatchesKeyboard(chatWatches, page = 0) {
  const perPage = 5;
  const totalPages = Math.ceil(chatWatches.length / perPage);
  const start = page * perPage;
  const pageWatches = chatWatches.slice(start, start + perPage);

  const keyboard = [];
  for (const w of pageWatches) {
    keyboard.push([{
      text: `❌ ${w.trainNo} · ${w.dateStr}`,
      callback_data: `${CB.WATCH_STOP}:${w.key}`,
    }]);
  }

  if (totalPages > 1) {
    const navRow = [];
    if (page > 0) navRow.push({ text: '◀️ Önceki', callback_data: `${CB.AKTIF_PAGE}:${page - 1}` });
    navRow.push({ text: `📄 ${page + 1}/${totalPages}`, callback_data: 'noop' });
    if (page < totalPages - 1) navRow.push({ text: 'Sonraki ▶️', callback_data: `${CB.AKTIF_PAGE}:${page + 1}` });
    keyboard.push(navRow);
  }

  if (chatWatches.length > 0) {
    keyboard.push([{ text: '🔄 Tümünü Kontrol Et', callback_data: CB.AKTIF_REFRESH }]);
  }

  return keyboard;
}

function buildStatusMessage(chatId) {
  const totalWatches = watches.size;
  const userWatches = getWatchesForChat(chatId).length;
  const dbUser = getDbUser(chatId);

  return [
    '⚙️ *Sistem Durumu*',
    '━━━━━━━━━━━━━━━━━━━━━━━━━',
    '',
    `🕐 Saat: *${nowTR()}*`,
    `👥 Kayıtlı kullanıcı: *${Object.keys(db.users).length}*`,
    `👁 Toplam aktif izleme: *${totalWatches}*`,
    `👁 Senin izlemelerin: *${userWatches}*`,
    `⏱ Kontrol aralığı: *${INTERVAL_MS / 1000}sn*`,
    '',
    '📊 *Senin İstatistiklerin*',
    `  🔍 Toplam arama: *${dbUser.stats.totalSearches}*`,
    `  👁 Başlatılan izleme: *${dbUser.stats.totalWatchesStarted}*`,
    `  🔔 Bulunan yer: *${dbUser.stats.totalFound}*`,
    '',
    '📊 *Genel İstatistikler*',
    `  🔍 Toplam arama: *${db.globalStats.totalSearches}*`,
    `  👁 Toplam izleme: *${db.globalStats.totalWatchesStarted}*`,
    `  🔔 Toplam bildirim: *${db.globalStats.totalNotifications}*`,
    '━━━━━━━━━━━━━━━━━━━━━━━━━',
  ].join('\n');
}

function buildWatchStartMessage(w) {
  return [
    '✅ *İzleme Başlatıldı*',
    '━━━━━━━━━━━━━━━━━━━━━━━━━',
    '',
    `🚅 Sefer: \`${w.trainNo}\` — ${w.depart || '?'}`,
    `📅 Tarih: *${w.dateStr}*`,
    `📍 ${w.depName} → ${w.arrName}`,
    `⏱ Her *${INTERVAL_MS / 1000}sn*'de kontrol edilecek`,
    '',
    '💡 _Ekonomide yer açılınca bildirim alacaksınız._',
    '💾 _İzleme bilgileri kaydedildi._',
    '',
    '📋 /aktifler — tüm izlemeler',
    '⏹ /durdur — tümünü durdur',
    '━━━━━━━━━━━━━━━━━━━━━━━━━',
  ].join('\n');
}

function buildFoundMessage(w, seatCount) {
  return [
    '🎉🎉🎉 *YER AÇILDI!* 🎉🎉🎉',
    '━━━━━━━━━━━━━━━━━━━━━━━━━',
    '',
    `🚅 Sefer: \`${w.trainNo}\` — ${w.depart || '?'}`,
    `📅 Tarih: *${w.dateStr}*`,
    `💺 Ekonomi: *${seatCount}* koltuk müsait`,
    '',
    `📍 ${w.depName}`,
    `📍 ${w.arrName}`,
    '',
    `🕐 Bulunan saat: *${nowTR()}*`,
    '',
    '👉 [Hemen Bilet Al](https://ebilet.tcddtasimacilik.gov.tr)',
    '',
    '━━━━━━━━━━━━━━━━━━━━━━━━━',
    '⚠️ _Hızlı olun, koltuklar hemen dolabilir!_',
  ].join('\n');
}

function createTick(bot, w) {
  return async () => {

    const [d, m, y] = w.dateStr.split('-');
    const departTime = (w.depart && w.depart.includes(':')) ? w.depart + ':00' : '23:59:59';
    const watchDate = new Date(`${y}-${m}-${d}T${departTime}+03:00`);
    if (watchDate.getTime() < Date.now()) {
      console.log(`[TCDD ${w.dateStr} ${w.label}] Süresi geçmiş, izleme durduruluyor.`);
      stopWatch(w.key);
      try { await bot.sendMessage(w.chatId, `⏰ *Süresi Doldu*\n\`${w.trainNo}\` - ${w.depart || '?'} (${w.dateStr}) seferinin vakti geçtiği için izleme otomatik durduruldu.`, { parse_mode: 'Markdown' }); } catch (err) { }
      return;
    }

    w.checkCount++;
    w.lastCheckAt = Date.now();
    try {
      const departureFull = `${w.dateStr} 00:00:00`;
      const apiData = await fetchAvailability(departureFull, w.depId, w.depName, w.arrId, w.arrName);
      const train = findTrainById(apiData, w.trainId);
      if (!train) {
        console.log(`[TCDD ${w.dateStr} ${w.label}] YOK (tren yanıtta yok)`);
        return;
      }
      const n = maxEconomyForTrain(train);
      const line = n > 0 ? `VAR (${n})` : 'YOK';
      console.log(`[TCDD ${w.dateStr} ${w.label}] #${w.checkCount} ekonomi ${line}`);

      if (n > 0 && w.lastEconomy <= 0) {
        w.foundCount++;
        incrementNotification(w.chatId, w.key);
        await bot.sendMessage(w.chatId, buildFoundMessage(w, n), {
          parse_mode: 'Markdown',
          disable_web_page_preview: true,
        });
      }
      w.lastEconomy = n;

      if (w.checkCount % 5 === 0) {
        updateWatchInDb(w.chatId, w.key, {
          checkCount: w.checkCount,
          lastEconomy: w.lastEconomy,
          lastCheckAt: new Date(w.lastCheckAt).toISOString(),
          foundCount: w.foundCount,
        });
      }
    } catch (e) {
      console.error(`[TCDD ${w.label}] hata:`, e.message);
    }
  };
}

function restoreWatches(bot) {
  let restored = 0;
  for (const [userId, user] of Object.entries(db.users)) {
    for (const dbWatch of user.watches || []) {
      if (!dbWatch.active) continue;
      const chatId = Number(userId);
      const key = dbWatch.key;

      if (watches.has(key)) continue;

      const w = {
        chatId,
        trainId: dbWatch.trainId,
        depId: dbWatch.depId || 1325,
        depName: dbWatch.depName || '?',
        arrId: dbWatch.arrId || 1135,
        arrName: dbWatch.arrName || '?',
        dateStr: dbWatch.dateStr,
        trainNo: dbWatch.trainNo,
        depart: dbWatch.depart,
        label: dbWatch.label,
        key,
        intervalId: null,
        startedAt: new Date(dbWatch.startedAt).getTime(),
        checkCount: dbWatch.checkCount || 0,
        lastEconomy: dbWatch.lastEconomy ?? -1,
        lastCheckAt: dbWatch.lastCheckAt ? new Date(dbWatch.lastCheckAt).getTime() : null,
        foundCount: dbWatch.foundCount || 0,
      };

      const tick = createTick(bot, w);
      watches.set(key, w);
      w.intervalId = setInterval(tick, INTERVAL_MS);
      tick();
      restored++;
    }
  }
  return restored;
}

let bot = null;

async function main() {
  loadDb();
  await loadStations();

  function startBot(token) {
    if (bot) return;
    console.log('🤖 Telegram bot başlatılıyor...');
    bot = new TelegramBot(token, { polling: true });

    bot.onText(/\/start(?:\s+(.+))?/, async (msg, match) => {
      touchUser(msg);
      const chatId = msg.chat.id;
      const payload = match[1];

      if (payload && payload.startsWith('web_')) {
        const token = payload.replace('web_', '');
        const data = db.pendingWebWatches[token];

        if (!data) {
          return bot.sendMessage(chatId, '❌ Bu linkin süresi dolmuş veya geçersiz.');
        }

        delete db.pendingWebWatches[token];
        saveDb();

        const tripsArray = Array.isArray(data) ? data : [data];

        for (const t of tripsArray) {
          const watchKey = makeWatchKey(chatId, t.trainId, t.dateStr);
          if (watches.has(watchKey)) {
            bot.sendMessage(chatId, `⚠️ \`${t.trainNo}\` (${t.dateStr}) seferini zaten izliyorsunuz!`, { parse_mode: 'Markdown' });
            continue;
          }

          const w = {
            chatId,
            trainId: t.trainId,
            dateStr: t.dateStr,
            trainNo: t.trainNo,
            depId: t.depId,
            depName: t.depName,
            arrId: t.arrId,
            arrName: t.arrName,
            depart: t.depart,
            label: t.label,
            key: watchKey,
            intervalId: null,
            startedAt: Date.now(),
            checkCount: 0,
            lastEconomy: -1,
            lastCheckAt: null,
            foundCount: 0,
          };

          const tick = createTick(bot, w);
          watches.set(watchKey, w);

          addWatchToDb(chatId, {
            ...w,
            startedAt: new Date(w.startedAt).toISOString(),
            active: true,
          });

          await bot.sendMessage(chatId, buildWatchStartMessage(w), { parse_mode: 'Markdown' });
          await tick();
          w.intervalId = setInterval(tick, INTERVAL_MS);
        }
        return;
      }

      await bot.sendMessage(chatId, buildStartMessage(), { parse_mode: 'Markdown' });
    });

    bot.onText(/\/ayar(?:\s+(.+))?/, async (msg, match) => {
      touchUser(msg);
      const chatId = msg.chat.id;
      const input = match[1];

      if (!input) {
        const currentMin = Math.round(INTERVAL_MS / 60000);
        return bot.sendMessage(chatId, [
          '⚙️ *Kontrol Aralığı Ayarı*',
          '━━━━━━━━━━━━━━━━━━━━━━━━━',
          `⏱ Mevcut Aralalık: *${currentMin} dakika*`,
          '',
          'Değiştirmek için komutu dakika belirterek kullanın:',
          '`/ayar 5` (Her 5 dakikada bir kontrol eder)',
          '',
          '⚠️ _En az 2 dakika, en fazla 720 dakika (12 saat)._',
        ].join('\n'), { parse_mode: 'Markdown' });
      }

      const mins = parseInt(input);
      if (isNaN(mins) || mins < 2 || mins > 720) {
        return bot.sendMessage(chatId, '❌ Lütfen 2 ile 720 arasında geçerli bir dakika girin.');
      }

      const newMs = changeInterval(mins * 60000, bot);
      await bot.sendMessage(chatId, `✅ Kontrol aralığı *${mins} dakika* olarak güncellendi. Tüm izlemeler bu yeni aralığa göre yeniden planlandı.`, { parse_mode: 'Markdown' });
    });

    bot.onText(/\/durum/, async (msg) => {
      touchUser(msg);
      await bot.sendMessage(msg.chat.id, buildStatusMessage(msg.chat.id), { parse_mode: 'Markdown' });
    });

    bot.onText(/\/durdur/, async (msg) => {
      touchUser(msg);
      const chatId = msg.chat.id;
      const count = stopAllWatchesForChat(chatId);
      getSession(chatId).step = 'idle';

      const text = count > 0
        ? [
          '⏹ *İzlemeler Durduruldu*',
          '━━━━━━━━━━━━━━━━━━━━━━━━━',
          '',
          `🗑 *${count}* izleme iptal edildi.`,
          '💾 _Değişiklikler kaydedildi._',
          '',
          '💡 /kur ile yeni izleme başlatabilirsiniz.',
        ].join('\n')
        : [
          '💤 *Aktif İzleme Yok*',
          '━━━━━━━━━━━━━━━━━━━━━━━━━',
          '',
          'Zaten hiçbir izleme çalışmıyor.',
          '',
          '💡 /kur ile yeni izleme başlatabilirsiniz.',
        ].join('\n');

      await bot.sendMessage(chatId, text, { parse_mode: 'Markdown' });
    });

    bot.onText(/\/aktifler/, async (msg) => {
      touchUser(msg);
      const chatId = msg.chat.id;
      const chatWatches = getWatchesForChat(chatId);
      const text = buildActiveWatchesMessage(chatWatches, 0);
      const keyboard = buildActiveWatchesKeyboard(chatWatches, 0);

      await bot.sendMessage(chatId, text, {
        parse_mode: 'Markdown',
        reply_markup: keyboard.length ? { inline_keyboard: keyboard } : undefined,
      });
    });

    bot.onText(/\/kur/, async (msg) => {
      touchUser(msg);
      const chatId = msg.chat.id;
      const s = getSession(chatId);
      s.step = 'awaiting_departure';
      s.departureStation = null;
      s.arrivalStation = null;
      s.pendingDate = null;
      s.lastTrainList = null;
      s.lastApiData = null;
      s.currentPage = 0;
      s.trainListMsgId = null;

      await bot.sendMessage(chatId, [
        '🚉 *Nereden?*',
        '━━━━━━━━━━━━━━━━━━━━━━━━━',
        '',
        '🔍 Lütfen kalkış istasyonunun adını yazın.',
        '_(Örn: İstanbul, Ankara, Söğütlüçeşme vs.)_',
        '━━━━━━━━━━━━━━━━━━━━━━━━━',
      ].join('\n'), { parse_mode: 'Markdown' });
    });

    bot.on('message', async (msg) => {
      if (!msg.text || msg.text.startsWith('/')) return;
      const chatId = msg.chat.id;
      const s = getSession(chatId);
      const text = msg.text.trim();

      if (s.step === 'awaiting_departure') {
        const matches = searchStation(text);
        if (!matches.length) {
          return bot.sendMessage(chatId, '❌ Eşleşen istasyon bulunamadı. Lütfen tekrar deneyin.');
        }
        const kb = matches.map(m => [{ text: m.name, callback_data: `${CB.DEP_SELECT}:${m.id}` }]);
        await bot.sendMessage(chatId, '📍 *Lütfen kalkış istasyonunu seçin:*', {
          parse_mode: 'Markdown',
          reply_markup: { inline_keyboard: kb }
        });
        return;
      }

      if (s.step === 'awaiting_arrival') {
        const matches = searchArrivalStation(s.departureStation.id, text);
        if (!matches.length) {
          return bot.sendMessage(chatId, `❌ ${s.departureStation.name} istasyonundan ${text} için bilet satışı olan direkt varış noktası bulunamadı.`);
        }
        const kb = matches.map(m => [{ text: m.name, callback_data: `${CB.ARR_SELECT}:${m.id}` }]);
        await bot.sendMessage(chatId, '📍 *Lütfen varış istasyonunu seçin:*', {
          parse_mode: 'Markdown',
          reply_markup: { inline_keyboard: kb }
        });
        return;
      }

      if (s.step !== 'awaiting_date') return;

      touchUser(msg);
      if (!/^\d{2}-\d{2}-\d{4}$/.test(text)) {
        return bot.sendMessage(chatId, [
          '❌ *Geçersiz Format*',
          '',
          'Doğru format: `GG-AA-YYYY`',
          'Örnek: `29-03-2026`',
        ].join('\n'), { parse_mode: 'Markdown' });
      }

      s.step = 'idle';
      const departureFull = `${text} 00:00:00`;
      const loadingMsg = await bot.sendMessage(chatId, [
        '⏳ *Seferler Yükleniyor*',
        '━━━━━━━━━━━━━━━━━━━━━━━━━',
        '',
        `📅 ${text}`,
        `📍 ${s.departureStation.name} → ${s.arrivalStation.name}`,
        '',
        '🔄 _Lütfen bekleyin..._',
      ].join('\n'), { parse_mode: 'Markdown' });

      try {
        const t0 = Date.now();
        const data = await fetchAvailability(departureFull, s.departureStation.id, s.departureStation.name, s.arrivalStation.id, s.arrivalStation.name);
        console.log(`[TCDD] fetchAvailability ${Date.now() - t0}ms`);

        const rows = extractTrainRows(data, s.departureStation.id);
        if (!rows.length) {
          await editMessageSafe(bot, chatId, loadingMsg.message_id, [
            '❌ *Sefer Bulunamadı*',
            '━━━━━━━━━━━━━━━━━━━━━━━━━',
            '',
            `📅 ${text} tarihinde sefer yok.`,
            `📍 ${s.departureStation.name} → ${s.arrivalStation.name}`,
            '',
            '💡 /kur ile farklı tarih deneyin.',
          ].join('\n'), { parse_mode: 'Markdown' });
          return;
        }

        for (const r of rows) {
          const train = findTrainById(data, r.trainId);
          const n = train ? maxEconomyForTrain(train) : 0;
          r.economyCount = n;
          const logLine = n > 0 ? `VAR (${n})` : 'YOK';
          console.log(`[TCDD ${text} ${r.trainNo} ${r.depart}] ekonomi ${logLine}`);
        }

        s.lastTrainList = rows;
        s.lastApiData = data;
        s.pendingDate = text;
        s.currentPage = 0;

        addSearchHistory(chatId, text, rows.length);

        try { await bot.deleteMessage(chatId, loadingMsg.message_id); } catch { }

        const pageText = buildTrainPageMessage(rows, text, s.departureStation.name, s.arrivalStation.name, 0);
        const pageKb = buildTrainPageKeyboard(rows, 0);
        const sentMsg = await bot.sendMessage(chatId, pageText, {
          parse_mode: 'Markdown',
          reply_markup: { inline_keyboard: pageKb },
        });
        s.trainListMsgId = sentMsg.message_id;

      } catch (e) {
        console.error('Liste hatası:', e.message);
        await editMessageSafe(bot, chatId, loadingMsg.message_id, [
          '❌ *Hata*',
          '━━━━━━━━━━━━━━━━━━━━━━━━━',
          '',
          `🔴 ${e.message}`,
          '',
          '💡 /kur ile tekrar deneyin.',
        ].join('\n'), { parse_mode: 'Markdown' });
      }
    });

    bot.on('callback_query', async (q) => {
      const data = q.data || '';
      const chatId = q.message.chat.id;
      const msgId = q.message.message_id;

      if (data === 'noop') return answerCbSafe(bot, q.id);

      if (data.startsWith(`${CB.PAGE}:`)) {
        const page = Number(data.split(':')[1]);
        const s = getSession(chatId);
        if (!s.lastTrainList?.length || !s.pendingDate) {
          return answerCbSafe(bot, q.id, { text: 'Oturum süresi doldu. /kur ile tekrar.', show_alert: true });
        }
        s.currentPage = page;
        const text = buildTrainPageMessage(s.lastTrainList, s.pendingDate, s.departureStation.name, s.arrivalStation.name, page);
        const kb = buildTrainPageKeyboard(s.lastTrainList, page);
        await editMessageSafe(bot, chatId, msgId, text, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: kb } });
        return answerCbSafe(bot, q.id);
      }

      if (data.startsWith(`${CB.DEP_SELECT}:`)) {
        const id = Number(data.split(':')[1]);
        const st = STATIONS_MAP.get(id);
        if (!st) return answerCbSafe(bot, q.id, { text: 'İstasyon bulunamadı.', show_alert: true });

        const s = getSession(chatId);
        s.departureStation = st;
        s.step = 'awaiting_arrival';

        await editMessageSafe(bot, chatId, msgId, `✅ *Kalkış:* ${st.name}\n\n🏁 *Nereye?*\nLütfen varış istasyonunun adını yazın.\n_(Örn: İzmit, Ankara, Konya vs.)_`, { parse_mode: 'Markdown' });
        return answerCbSafe(bot, q.id);
      }

      if (data.startsWith(`${CB.ARR_SELECT}:`)) {
        const id = Number(data.split(':')[1]);
        const st = STATIONS_MAP.get(id);
        if (!st) return answerCbSafe(bot, q.id, { text: 'İstasyon bulunamadı.', show_alert: true });

        const s = getSession(chatId);
        s.arrivalStation = st;
        s.step = 'awaiting_date';

        await editMessageSafe(bot, chatId, msgId, `✅ *Rota:* ${s.departureStation.name} → ${st.name}\n\n📅 *Tarih Seçimi*\nFormat: \`GG-AA-YYYY\`\nÖrnek: \`29-03-2026\``, { parse_mode: 'Markdown' });
        return answerCbSafe(bot, q.id);
      }

      if (data === CB.REFRESH) {
        const s = getSession(chatId);
        if (!s.pendingDate || !s.departureStation || !s.arrivalStation) return answerCbSafe(bot, q.id, { text: 'Oturum süresi doldu. /kur ile tekrar.', show_alert: true });
        await answerCbSafe(bot, q.id, { text: '🔄 Yenileniyor...' });
        try {
          const apiData = await fetchAvailability(`${s.pendingDate} 00:00:00`, s.departureStation.id, s.departureStation.name, s.arrivalStation.id, s.arrivalStation.name);
          const rows = extractTrainRows(apiData, s.departureStation.id);
          for (const r of rows) {
            const train = findTrainById(apiData, r.trainId);
            r.economyCount = train ? maxEconomyForTrain(train) : 0;
          }
          s.lastTrainList = rows;
          s.lastApiData = apiData;
          s.currentPage = 0;
          const text = buildTrainPageMessage(rows, s.pendingDate, s.departureStation.name, s.arrivalStation.name, 0);
          const kb = buildTrainPageKeyboard(rows, 0);
          await editMessageSafe(bot, chatId, msgId, text, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: kb } });
        } catch (e) {
          await bot.sendMessage(chatId, `❌ Yenileme hatası: ${e.message}`);
        }
        return;
      }

      if (data.startsWith(`${CB.AKTIF_PAGE}:`)) {
        const page = Number(data.split(':')[1]);
        const chatWatches = getWatchesForChat(chatId);
        const text = buildActiveWatchesMessage(chatWatches, page);
        const kb = buildActiveWatchesKeyboard(chatWatches, page);
        await editMessageSafe(bot, chatId, msgId, text, { parse_mode: 'Markdown', reply_markup: kb.length ? { inline_keyboard: kb } : undefined });
        return answerCbSafe(bot, q.id);
      }

      if (data === CB.AKTIF_REFRESH) {
        const chatWatches = getWatchesForChat(chatId);
        if (!chatWatches.length) return answerCbSafe(bot, q.id, { text: 'Aktif izleme yok.', show_alert: true });
        await answerCbSafe(bot, q.id, { text: '🔄 Kontrol ediliyor...' });

        for (const cw of chatWatches) {
          const w = watches.get(cw.key);
          if (!w) continue;
          try {
            const apiData = await fetchAvailability(`${w.dateStr} 00:00:00`, w.depId, w.depName, w.arrId, w.arrName);
            const train = findTrainById(apiData, w.trainId);
            if (!train) { console.log(`[TCDD ${w.dateStr} ${w.label}] YOK (tren yanıtta yok)`); continue; }
            const n = maxEconomyForTrain(train);
            w.checkCount++;
            w.lastCheckAt = Date.now();
            console.log(`[TCDD ${w.dateStr} ${w.label}] #${w.checkCount} ekonomi ${n > 0 ? `VAR (${n})` : 'YOK'} (manuel)`);
            if (n > 0 && w.lastEconomy <= 0) {
              w.foundCount++;
              incrementNotification(w.chatId, w.key);
              await bot.sendMessage(chatId, buildFoundMessage(w, n), { parse_mode: 'Markdown', disable_web_page_preview: true });
            }
            w.lastEconomy = n;
            updateWatchInDb(w.chatId, w.key, { checkCount: w.checkCount, lastEconomy: n, lastCheckAt: new Date().toISOString(), foundCount: w.foundCount });
          } catch (e) {
            console.error(`[TCDD ${w.label}] hata:`, e.message);
          }
        }

        const updatedWatches = getWatchesForChat(chatId);
        const text = buildActiveWatchesMessage(updatedWatches, 0);
        const kb = buildActiveWatchesKeyboard(updatedWatches, 0);
        await editMessageSafe(bot, chatId, msgId, text, { parse_mode: 'Markdown', reply_markup: kb.length ? { inline_keyboard: kb } : undefined });
        return;
      }

      if (data.startsWith(`${CB.WATCH_STOP}:`)) {
        const watchKey = data.slice(CB.WATCH_STOP.length + 1);
        const w = watches.get(watchKey);
        if (!w) return answerCbSafe(bot, q.id, { text: 'Bu izleme zaten durmuş.', show_alert: true });

        const trainNo = w.trainNo;
        stopWatch(watchKey);
        await answerCbSafe(bot, q.id, { text: `✅ ${trainNo} izlemesi iptal edildi.` });

        const chatWatches = getWatchesForChat(chatId);
        const text = buildActiveWatchesMessage(chatWatches, 0);
        const kb = buildActiveWatchesKeyboard(chatWatches, 0);
        await editMessageSafe(bot, chatId, msgId, text, { parse_mode: 'Markdown', reply_markup: kb.length ? { inline_keyboard: kb } : undefined });
        return;
      }

      if (data.startsWith(`${CB.TRAIN_SELECT}:`)) {
        const trainId = Number(data.split(':')[1]);
        const s = getSession(chatId);
        const dateStr = s.pendingDate;

        if (!dateStr) {
          const ok = await answerCbSafe(bot, q.id, { text: 'Oturum süresi doldu. /kur ile tekrar.', show_alert: true });
          if (!ok) await bot.sendMessage(chatId, '⏳ Buton süresi doldu.\n\n/kur ile yeniden başlayın.');
          return;
        }

        const watchKey = makeWatchKey(chatId, trainId, dateStr);
        if (watches.has(watchKey)) return answerCbSafe(bot, q.id, { text: '⚠️ Bu sefer zaten izleniyor!', show_alert: true });

        await answerCbSafe(bot, q.id, { text: '✅ İzleme başlatılıyor...' });

        const row = (s.lastTrainList || []).find((r) => r.trainId === trainId);

        const w = {
          chatId,
          trainId,
          dateStr,
          trainNo: row?.trainNo || String(trainId),
          depId: s.departureStation.id,
          depName: s.departureStation.name,
          arrId: s.arrivalStation.id,
          arrName: s.arrivalStation.name,
          depart: row?.depart || '',
          label: row ? `${row.trainNo} ${row.depart}` : String(trainId),
          key: watchKey,
          intervalId: null,
          startedAt: Date.now(),
          checkCount: 0,
          lastEconomy: -1,
          lastCheckAt: null,
          foundCount: 0,
        };

        const tick = createTick(bot, w);
        watches.set(watchKey, w);

        addWatchToDb(chatId, {
          key: watchKey,
          trainId: w.trainId,
          dateStr: w.dateStr,
          trainNo: w.trainNo,
          depId: w.depId,
          depName: w.depName,
          arrId: w.arrId,
          arrName: w.arrName,
          depart: w.depart,
          label: w.label,
          startedAt: new Date(w.startedAt).toISOString(),
          checkCount: 0,
          lastEconomy: -1,
          lastCheckAt: null,
          foundCount: 0,
          active: true,
        });

        await bot.sendMessage(chatId, buildWatchStartMessage(w), { parse_mode: 'Markdown' });

        await tick();
        w.intervalId = setInterval(tick, INTERVAL_MS);
        return;
      }
    });

    bot.on('polling_error', (err) => console.error('Polling:', err.message));

    const restored = restoreWatches(bot);
    if (restored > 0) {
      console.log(`🔄 ${restored} izleme DB'den geri yüklendi.`);
    }
  }

  if (TELEGRAM_TOKEN) {
    startBot(TELEGRAM_TOKEN);
  } else {
    console.warn('⚠️ TELEGRAM_TOKEN .env dosyasında ayarlanmamış. Web panelden ayarlayın.');
  }

  console.log('🔄 Tarayıcı oturumu başlatılıyor…');
  const t0_warm = Date.now();
  try {
    await ebiletSession.warmUp();
    console.log(`✅ Oturum hazır (${Date.now() - t0_warm}ms)`);
  } catch (e) {
    console.warn(`⚠️ Warm-up başarısız (${Date.now() - t0_warm}ms):`, e.message);
  }

  const app = express();
  app.use(cors());
  app.use(bodyParser.json());
  app.use(express.static(path.join(__dirname, 'public')));

  const PORT = process.env.PORT || 3000;

  app.get('/api/stations', (req, res) => {
    res.json(STATIONS.filter(s => s.ticketSaleActive).map(s => ({
      id: s.id,
      name: s.name,
      city: s.city?.name,
      pairs: s.pairs || []
    })));
  });

  app.post('/api/trips', async (req, res) => {
    const { depId, depName, arrId, arrName, dateStr, returnDateStr } = req.body;
    try {
      const departureFull = `${dateStr} 00:00:00`;
      const returnFull = returnDateStr ? `${returnDateStr} 00:00:00` : null;
      const data = await fetchAvailability(departureFull, depId, depName, arrId, arrName, returnFull);

      const outboundLeg = data.trainLegs ? data.trainLegs[0] : null;
      const returnLeg = data.trainLegs && data.trainLegs.length > 1 ? data.trainLegs[1] : null;

      const outboundTrips = outboundLeg ? extractTrainRows({ trainLegs: [outboundLeg] }, depId) : [];
      const returnTrips = returnLeg ? extractTrainRows({ trainLegs: [returnLeg] }, arrId) : [];

      for (const r of outboundTrips) {
        const train = findTrainById(data, r.trainId);
        r.economyCount = train ? maxEconomyForTrain(train) : 0;
      }
      for (const r of returnTrips) {
        const train = findTrainById(data, r.trainId);
        r.economyCount = train ? maxEconomyForTrain(train) : 0;
      }

      res.json({ success: true, trips: outboundTrips, returnTrips: returnTrips });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  app.get('/api/status', (req, res) => {
    res.json({
      isConfigured: !!TELEGRAM_TOKEN && !!TELEGRAM_CHAT_ID,
      intervalMins: Math.round(INTERVAL_MS / 60000)
    });
  });

  app.post('/api/config', (req, res) => {
    const { intervalMins } = req.body;
    if (intervalMins !== undefined) {
      const mins = parseInt(intervalMins);
      if (!isNaN(mins) && mins >= 2 && mins <= 720) {
        changeInterval(mins * 60000, bot);
        return res.json({ success: true });
      }
    }
    res.json({ success: false, error: "Geçersiz parametre" });
  });

  app.get('/api/watches', (req, res) => {
    if (!TELEGRAM_CHAT_ID) return res.json({ watches: [] });
    const wList = getWatchesForChat(Number(TELEGRAM_CHAT_ID)).map(w => {
      const copy = { ...w };
      delete copy.intervalId;
      return copy;
    });
    res.json({ watches: wList });
  });

  app.delete('/api/watches/:key', (req, res) => {
    const key = req.params.key;
    stopWatch(key);
    res.json({ success: true });
  });

  app.post('/api/add-watch', async (req, res) => {
    if (!TELEGRAM_CHAT_ID) return res.json({ success: false, error: ".env dosyasında TELEGRAM_CHAT_ID ayarlanmamış." });
    const { trips } = req.body;
    const chatId = Number(TELEGRAM_CHAT_ID);

    const tripsArray = Array.isArray(trips) ? trips : [trips];

    for (const t of tripsArray) {
      const watchKey = makeWatchKey(chatId, t.trip.trainId, t.dateStr);
      if (watches.has(watchKey)) continue;

      const w = {
        chatId,
        trainId: t.trip.trainId,
        dateStr: t.dateStr,
        trainNo: t.trip.trainNo,
        depId: t.dep.id,
        depName: t.dep.name,
        arrId: t.arr.id,
        arrName: t.arr.name,
        depart: t.trip.depart,
        label: `${t.trip.trainNo} ${t.trip.depart}`,
        key: watchKey,
        intervalId: null,
        startedAt: Date.now(),
        checkCount: 0,
        lastEconomy: -1,
        lastCheckAt: null,
        foundCount: 0,
      };

      const tick = createTick(bot, w);
      watches.set(watchKey, w);

      addWatchToDb(chatId, {
        ...w,
        startedAt: new Date(w.startedAt).toISOString(),
        active: true,
      });

      try { await bot.sendMessage(chatId, buildWatchStartMessage(w), { parse_mode: 'Markdown' }); } catch (e) { }

      await tick();
      if (watches.has(watchKey)) {
        watches.get(watchKey).intervalId = setInterval(tick, INTERVAL_MS);
      }
    }

    res.json({ success: true });
  });

  app.listen(PORT, () => {
    const b = '\x1b[1m';
    const dim = '\x1b[2m';
    const rst = '\x1b[0m';
    const cyan = '\x1b[36m';
    const green = '\x1b[32m';
    const red = '\x1b[31m';

    console.log(`\n  ${b}${red}🚅 TCDD BİLET YAKALA${rst} ${dim}v1${rst}`);
    console.log(`  ${dim}Akıllı Tren Bileti Takip & Bildirim Sistemi${rst}\n`);

    console.log(`  ${green}➜${rst}  ${b}Panel URL:${rst}    ${cyan}http://localhost:${PORT}${rst}`);
    console.log(`  ${green}➜${rst}  ${b}Telegram Bot:${rst} Aktif ✨`);
    console.log(`  ${green}➜${rst}  ${b}Aralık:${rst}          ${INTERVAL_MS / 1000} saniye`);
    console.log(`  ${green}➜${rst}  ${b}Kullanıcı:${rst}       ${Object.keys(db.users).length} kayıtlı\n`);

    console.log(`  ${dim}Made with cinarxdev ❤️${rst}`);
    console.log(`  ${dim}Uygulamayı kapatmak için CTRL+C tuşlayın.${rst}\n`);
  });
}

process.once('SIGINT', () => {
  console.log('\n🛑 Kapatılıyor...');

  for (const [key, w] of watches) {
    updateWatchInDb(w.chatId, key, {
      checkCount: w.checkCount,
      lastEconomy: w.lastEconomy,
      lastCheckAt: w.lastCheckAt ? new Date(w.lastCheckAt).toISOString() : null,
      foundCount: w.foundCount,
    });
  }
  saveDbNow();
  console.log('💾 Veriler kaydedildi.');
  process.exit(0);
});

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
