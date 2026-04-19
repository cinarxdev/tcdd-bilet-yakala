'use strict';

const puppeteer = require('puppeteer');
const path = require('path');

const EBILET_ORIGIN = 'https://ebilet.tcddtasimacilik.gov.tr';

let browser = null;
let page = null;
let readyPromise = null;
let manualBearer = null;
let latestBearer = null;

function setManualBearer(jwt) {
  if (jwt && String(jwt).trim()) {
    manualBearer = String(jwt).trim().replace(/^Bearer\s+/i, '');
  } else {
    manualBearer = null;
  }
}

function normalizeJwtFromHeader(raw) {
  if (!raw) return null;
  const s = String(raw).trim().replace(/^Bearer\s+/i, '').trim();
  if (s.split('.').length === 3 && s.length > 40) return s;
  return null;
}

function jwtExpMs(jwt) {
  try {
    const b64 = jwt.split('.')[1];
    if (!b64) return null;
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
    const json = JSON.parse(
      Buffer.from(b64.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf8')
    );
    return typeof json.exp === 'number' ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

async function ensureBearerFresh(minRemainingSec = 30) {
  if (manualBearer) return;
  const t = latestBearer;
  if (!t) return;
  const exp = jwtExpMs(t);
  if (exp == null) return;
  if (exp <= Date.now() + minRemainingSec * 1000) {
    await hardRefreshSession();
  }
}

function wirePage(pg) {
  pg.on('request', (req) => {
    const url = req.url();
    if (!url.includes('web-api-prod-ytp') && !url.includes('cdn-api-prod-ytp')) return;
    const jwt = normalizeJwtFromHeader(req.headers().authorization || req.headers().Authorization);
    if (jwt) latestBearer = jwt;
  });

  pg.on('response', async (res) => {
    try {
      const u = res.url();
      if (!u.includes('openid-connect') || !u.includes('/token')) return;
      if (res.request().method() !== 'POST') return;
      const ct = (res.headers()['content-type'] || '').toLowerCase();
      if (!ct.includes('json')) return;
      const data = await res.json();
      if (typeof data.access_token === 'string' && data.access_token.length > 40) {
        latestBearer = data.access_token;
      }
    } catch (_) { }
  });
}

async function destroySession() {
  latestBearer = null;
  if (browser) {
    await browser.close().catch(() => { });
    browser = null;
    page = null;
  }
}

async function bootOnce() {
  await destroySession();
  const userDataDir = path.join(__dirname, '.tcdd_user_data');
  browser = await puppeteer.launch({
    headless: false, //v1 sürümünde burayı ellemeyin..
    executablePath: process.env.TCDD_BROWSER_PATH || undefined,
    userDataDir,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-infobars',
      '--disable-extensions',
      '--disable-features=IsolateOrigins,site-per-process',
      '--window-size=1280,800',
    ],
  });
  page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });

  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const type = req.resourceType();
    if (['image', 'font', 'media'].includes(type)) {
      req.abort();
    } else {
      req.continue();
    }
  });

  wirePage(page);

  const navTimeout = Number(process.env.TCDD_NAV_TIMEOUT_MS || 60_000);

  await page.goto(`${EBILET_ORIGIN}/`, { waitUntil: 'domcontentloaded', timeout: navTimeout }).catch(() => { });

  const start = Date.now();
  while (Date.now() - start < 15_000) {
    if (manualBearer || latestBearer) break;

    const tokenFromStorage = await page.evaluate(() => {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key.includes('oidc.user') || key.includes('access_token')) {
            const val = localStorage.getItem(key);
            if (val && val.includes('"access_token"')) {
              return JSON.parse(val).access_token;
            }
            if (val && val.split('.').length === 3) return val;
          }
        }
      } catch (e) { }
      return null;
    }).catch(() => null);

    if (tokenFromStorage) {
      latestBearer = normalizeJwtFromHeader(tokenFromStorage);
      if (latestBearer) break;
    }

    await new Promise((r) => setTimeout(r, 500));
  }

  if (!manualBearer && !latestBearer) {
    throw new Error('ebilet açıldı ama JWT yakalanamadı. Lütfen /kur ile tekrar deneyin veya /token ile manuel girin.');
  }
  return page;
}

async function ensurePage() {
  if (page && !page.isClosed()) return page;
  if (!readyPromise) {
    readyPromise = bootOnce().catch(async (err) => {
      readyPromise = null;
      await destroySession();
      throw err;
    });
  }
  return await readyPromise;
}

async function hardRefreshSession() {
  console.log('🔄 Session refresh başlatılıyor…');
  latestBearer = null;
  const pg = await ensurePage();

  await pg.evaluate(() => localStorage.clear()).catch(() => { });

  const navTimeout = Number(process.env.TCDD_NAV_TIMEOUT_MS || 60_000);
  await pg.reload({ waitUntil: 'load', timeout: navTimeout }).catch(() => { });

  const start = Date.now();
  while (Date.now() - start < 15_000) {
    if (manualBearer || latestBearer) break;
    await new Promise((r) => setTimeout(r, 1000));
  }

  if (!manualBearer && !latestBearer) {
    console.error('❌ Yenileme sonrası JWT yakalanamadı.');
    throw new Error('Yenileme sonrası JWT hâlâ yok');
  }
  console.log('✅ Session başarıyla yenilendi.');
}

async function fetchJson(url, opts = {}) {
  const method = opts.method || 'GET';
  const body = opts.body;

  await ensurePage();
  await ensureBearerFresh(Number(process.env.TCDD_TOKEN_REFRESH_MARGIN_SEC || 30));

  const evalFetch = async (authHeader) => {
    return page.evaluate(
      async ({ url, method, body, authHeader }) => {

        const headers = {
          Authorization: authHeader,
          Accept: 'application/json, text/plain, */*',
          'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
          'unit-id': '3895',
        };
        if (body !== undefined) headers['Content-Type'] = 'application/json';

        const res = await fetch(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const text = await res.text();
        let data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch {
          data = { _parseError: true, _raw: String(text).slice(0, 400) };
        }
        return { status: res.status, data };
      },
      { url, method, body, authHeader }
    );
  };

  const run = async () => {
    const token = manualBearer || latestBearer;
    if (!token) throw new Error('JWT yok');

    let out = await evalFetch(token);
    if ((out.status === 401 || out.status === 403) && !/^Bearer\s+/i.test(token)) {
      out = await evalFetch(`Bearer ${token}`);
    }
    return out;
  };

  let out;
  try {
    out = await run();
  } catch (err) {
    if (err.message === 'JWT yok' && !manualBearer) {
      await hardRefreshSession();
      out = await run();
    } else {
      throw err;
    }
  }

  if ((out.status === 401 || out.status === 403) && !manualBearer) {
    await hardRefreshSession();
    out = await run();
  }

  if (out.status >= 400) {
    const err = new Error(`API ${out.status}`);
    err.status = out.status;
    err.body = out.data;
    throw err;
  }
  return out.data;
}

async function close() {
  await destroySession();
  readyPromise = null;
}

process.once('SIGINT', () => {
  close().finally(() => process.exit(0));
});
process.once('SIGTERM', () => {
  close().finally(() => process.exit(0));
});

module.exports = {
  setManualBearer,
  fetchJson,
  warmUp: ensurePage,
  close,
};
