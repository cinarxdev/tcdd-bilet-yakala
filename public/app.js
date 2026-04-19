'use strict';

let stations = [];
let selectedDep = null;
let selectedArr = null;

let currentTrips = null;
let currentReturnTrips = null;
let selOutbound = null;
let selReturn = null;
let gDateStr = null;
let gReturnDateStr = null;
let isRoundtrip = false;

const inputDep = document.getElementById('input-dep');
const inputArr = document.getElementById('input-arr');
const inputDate = document.getElementById('input-date');
const cbRoundtrip = document.getElementById('cb-roundtrip');
const inputReturnDate = document.getElementById('input-return-date');
const returnWrap = document.getElementById('return-wrap');
const resultsDep = document.getElementById('results-dep');
const resultsArr = document.getElementById('results-arr');
const btnSearch = document.getElementById('btn-search');
const tripsContainer = document.getElementById('trips-container');

function smoothScrollTo(el) {
  if (!el) return;
  setTimeout(() => {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 80);
}

function formatDateHuman(ddmmyyyy) {
  if (!ddmmyyyy) return '';
  const [d, m, y] = ddmmyyyy.split('-');
  const months = ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'];
  const days = ['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
  const dateObj = new Date(`${y}-${m}-${d}`);
  return `${days[dateObj.getDay()]}, ${parseInt(d)} ${months[parseInt(m)-1]} ${y}`;
}

function formatDuration(mins) {
  if (!mins || mins <= 0) return '';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}dak`;
  return `${h}s ${m > 0 ? m + 'dak' : ''}`;
}

async function init() {
  window.scrollTo(0, 0);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tmrStr = tomorrow.toISOString().split('T')[0];
  inputDate.value = tmrStr;
  inputDate.min = tmrStr;

  const nextDay = new Date(tomorrow);
  nextDay.setDate(nextDay.getDate() + 7);
  inputReturnDate.value = nextDay.toISOString().split('T')[0];

  cbRoundtrip.addEventListener('change', (e) => {
    if (e.target.checked) {
      inputReturnDate.disabled = false;
      returnWrap.classList.remove('disabled');
      returnWrap.querySelector('i').style.opacity = '1';
    } else {
      inputReturnDate.disabled = true;
      returnWrap.classList.add('disabled');
      returnWrap.querySelector('i').style.opacity = '0.5';
    }
  });

  try {
    const statusRes = await fetch('/api/status');
    const statusData = await statusRes.json();
    if (!statusData.isConfigured) {
      showStep('setup');
    } else {
      document.getElementById('btn-show-watches').style.display = 'flex';
      const res = await fetch('/api/stations');
      stations = await res.json();
    }
  } catch (err) {
    console.error('Failed to init', err);
  }
}

document.getElementById('btn-check-setup').addEventListener('click', async () => {
    try {
        const res = await fetch('/api/status');
        const d = await res.json();
        
        if(d.isConfigured) {
            showToast('Başarıyla bağlandı!', 'success');
            document.getElementById('setup-error-msg').style.display = 'none';
            document.getElementById('btn-show-watches').style.display = 'flex';
            const stRes = await fetch('/api/stations');
            stations = await stRes.json();
            showStep('route');
        } else {
            const errMsg = document.getElementById('setup-error-msg');
            errMsg.innerHTML = `⚠️ <code>TELEGRAM_TOKEN</code> veya <code>TELEGRAM_CHAT_ID</code> eksik. Lütfen <code>.env</code> dosyasını kaydedip botu (node main.js) yeniden başlatın.`;
            errMsg.style.display = 'block';
        }
    } catch (err) {
        showToast('Sunucuya bağlanılamadı.', 'error');
    }
});

document.getElementById('btn-show-watches').addEventListener('click', () => {
    loadWatches();
});

async function loadWatches() {
    showStep('watches');
    const container = document.getElementById('watches-container');
    container.innerHTML = '<div class="loader-ring"></div>';
    
    try {
        const res = await fetch('/api/watches');
        const data = await res.json();

        const statusRes = await fetch('/api/status');
        const statusData = await statusRes.json();
        if(statusData.intervalMins) {
            document.getElementById('input-interval').value = statusData.intervalMins;
        }

        if(!data.watches || data.watches.length === 0) {
            container.innerHTML = '<div class="empty-state"><p>Aktif izleme bulunamadı.</p></div>';
            return;
        }

        container.innerHTML = data.watches.map(w => {
            const ecoStr = w.lastEconomy > 0 ? `<span class="seat-tag avail" style="margin-top: 10px; display:inline-block;">${w.lastEconomy} Koltuk (${w.foundCount} bildirim)</span>` : '<span class="seat-tag full" style="margin-top: 10px; display:inline-block;">Dolu</span>';
            return `<div class="trip-card" style="opacity:1; transform:none; padding: 20px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                    <div>
                        <div class="trip-hour">${w.depart || '?'} - ${w.trainNo}</div>
                        <div class="trip-station-name" style="max-width:none;  margin-top: 5px; font-size: 13px;">${w.depName} → ${w.arrName}</div>
                        <div style="margin-top:5px; color: var(--text-muted); font-size: 12px;"><i class="fa-regular fa-calendar"></i> ${w.dateStr}</div>
                        ${ecoStr}
                    </div>
                    <button class="icon-btn" onclick="deleteWatch('${w.key}')" style="border-color: #ff2a38; color: #ff2a38;" title="Sil"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>`;
        }).join('');
    } catch(err) {
        container.innerHTML = '<div class="empty-state"><p>Yüklenemedi.</p></div>';
    }
}

async function deleteWatch(key) {
    if(!confirm("Bu izlemeyi silmek istediğinize emin misiniz?")) return;
    try {
        const res = await fetch('/api/watches/' + encodeURIComponent(key), { method: 'DELETE' });
        const data = await res.json();
        if(data.success) {
            showToast('İzleme silindi.', 'success');
            loadWatches();
        }
    } catch(e) {}
}

function showStep(stepName) {
  document.querySelectorAll('.step').forEach(s => s.classList.remove('active'));
  document.getElementById(`step-${stepName}`).classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function filterStations(query, list) {
  const q = query.toLocaleLowerCase('tr-TR');
  return list.filter(s => s.name.toLocaleLowerCase('tr-TR').includes(q)).slice(0, 8);
}

function updateSearchButton() {
  btnSearch.disabled = !(selectedDep && selectedArr && inputDate.value);
}

inputDep.addEventListener('input', (e) => {
  const query = e.target.value.trim();
  if (query.length < 2) return resultsDep.classList.remove('active');
  const matches = filterStations(query, stations);
  resultsDep.innerHTML = matches.map(s => `<div class="station-item" data-id="${s.id}">${s.name}</div>`).join('');
  resultsDep.classList.add('active');
});

resultsDep.addEventListener('click', (e) => {
  if (!e.target.classList.contains('station-item')) return;
  const id = Number(e.target.getAttribute('data-id'));
  selectedDep = stations.find(s => s.id === id);
  inputDep.value = selectedDep.name;
  resultsDep.classList.remove('active');
  selectedArr = null;
  inputArr.value = '';
  inputArr.disabled = false;
  inputArr.placeholder = 'Varış istasyonu seçin...';
  updateSearchButton();
});

inputArr.addEventListener('input', (e) => {
  if (!selectedDep) return;
  const query = e.target.value.trim();
  if (query.length < 1) return resultsArr.classList.remove('active');
  const validIds = new Set(selectedDep.pairs);
  const availablePairs = stations.filter(s => validIds.has(s.id));
  const matches = filterStations(query, availablePairs);
  resultsArr.innerHTML = matches.map(s => `<div class="station-item" data-id="${s.id}">${s.name}</div>`).join('');
  resultsArr.classList.add('active');
});

resultsArr.addEventListener('click', (e) => {
  if (!e.target.classList.contains('station-item')) return;
  const id = Number(e.target.getAttribute('data-id'));
  selectedArr = stations.find(s => s.id === id);
  inputArr.value = selectedArr.name;
  resultsArr.classList.remove('active');
  updateSearchButton();
});

inputDate.addEventListener('change', updateSearchButton);

const btnSwapStations = document.getElementById('btn-swap-stations');
if (btnSwapStations) {
  btnSwapStations.addEventListener('click', () => {
    if (!selectedDep && !selectedArr) return; 

    const tempDep = selectedDep;
    selectedDep = selectedArr;
    selectedArr = tempDep;

    inputDep.value = selectedDep ? selectedDep.name : '';
    inputArr.value = selectedArr ? selectedArr.name : '';

    if (selectedDep) {
        inputArr.disabled = false;
        inputArr.placeholder = 'Varış İstasyonu';
    } else {
        inputArr.disabled = true;
        inputArr.placeholder = 'Kalkış İstasyonu';
    }

    document.getElementById('results-dep').classList.remove('active');
    document.getElementById('results-arr').classList.remove('active');

    updateSearchButton();
  });
}

btnSearch.addEventListener('click', async () => {
  showStep('trips');
  tripsContainer.innerHTML = `
    <div class="empty-state loading-state">
      <div class="loader-ring"></div>
      <p style="margin-top: 20px; font-size: 15px;">Seferler taranıyor...</p>
      <p style="font-size: 13px; color: var(--text-muted); margin-top: 6px;">Bu işlem birkaç saniye sürebilir</p>
    </div>`;

  const dateArr = inputDate.value.split('-');
  const dateStr = `${dateArr[2]}-${dateArr[1]}-${dateArr[0]}`;

  let returnDateStr = null;
  if (cbRoundtrip.checked && inputReturnDate.value) {
    const rArr = inputReturnDate.value.split('-');
    returnDateStr = `${rArr[2]}-${rArr[1]}-${rArr[0]}`;
  }

  try {
    const res = await fetch('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        depId: selectedDep.id, depName: selectedDep.name,
        arrId: selectedArr.id, arrName: selectedArr.name,
        dateStr, returnDateStr
      })
    });
    const data = await res.json();

    if (data.success) {
      document.getElementById('route-summary').innerText =
        cbRoundtrip.checked ? `${selectedDep.name} ⇄ ${selectedArr.name}` : `${selectedDep.name} → ${selectedArr.name}`;

      currentTrips = data.trips || [];
      currentReturnTrips = data.returnTrips || [];
      gDateStr = dateStr;
      gReturnDateStr = returnDateStr;
      isRoundtrip = cbRoundtrip.checked && !!data.returnTrips && data.returnTrips.length >= 0;
      selOutbound = null;
      selReturn = null;

      buildTripsUI();
    } else {
      tripsContainer.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation" style="font-size: 32px; color: #ff4d59; margin-bottom: 10px;"></i><p>❌ Hata: ${data.error}</p><button class="secondary-btn" style="max-width:200px; margin: 20px auto 0;" onclick="showStep('route')">Tekrar Dene</button></div>`;
    }
  } catch (err) {
    tripsContainer.innerHTML = `<div class="empty-state"><i class="fa-solid fa-server" style="font-size: 32px; color: #ff4d59; margin-bottom: 10px;"></i><p>❌ Sunucu hatası oluştu.</p><button class="secondary-btn" style="max-width:200px; margin: 20px auto 0;" onclick="showStep('route')">Tekrar Dene</button></div>`;
  }
});

function generateTripHTML(t, dateStr, isReturn, isSelected) {
  const isAvail = t.economyCount > 0;
  const seatText = isAvail ? `${t.economyCount} Koltuk` : 'Dolu';
  const tagClass = isAvail ? 'avail' : 'full';
  const fromName = isReturn ? selectedArr.name : selectedDep.name;
  const toName = isReturn ? selectedDep.name : selectedArr.name;
  const dateHuman = formatDateHuman(dateStr);
  const durStr = formatDuration(t.duration);
  const trainName = t.name ? t.name : (t.type || 'YHT');
  const cardId = `trip-${t.trainId}-${isReturn ? 'ret' : 'out'}`;

  const fares = t.fares || [];
  const cabinRows = fares.map(f => {
    const avail = f.availability > 0
      ? `<span class="fare-avail">${f.availability} koltuk</span>`
      : `<span class="fare-avail sold-out">Dolu</span>`;
    const prc = f.minPrice ? `<span class="fare-price">${f.minPrice.toLocaleString('tr-TR')} ₺</span>` : '';
    return `<div class="fare-row">
      <div class="fare-name"><i class="fa-solid fa-couch"></i> ${f.name || f.code || 'Standart'}</div>
      <div class="fare-right">${avail}${prc}</div>
    </div>`;
  }).join('');

  const extraRows = [
    t.totalDistance > 0 ? `<div class="fare-row extra-row"><div class="fare-name"><i class="fa-solid fa-road"></i> Toplam Mesafe</div><div class="fare-right"><span class="fare-price">${t.totalDistance} km</span></div></div>` : '',
    t.stopCount > 0 ? `<div class="fare-row extra-row"><div class="fare-name"><i class="fa-solid fa-map-pin"></i> Ara Durak</div><div class="fare-right"><span class="fare-price">${t.stopCount} durak</span></div></div>` : '',
  ].join('');

  const hasDropdown = fares.length > 0 || extraRows;

  return `
    <div class="trip-card ${isSelected ? 'selected' : ''}" 
         id="${cardId}"
         data-tid="${t.trainId}" 
         data-return="${isReturn ? '1' : '0'}" 
         data-trip='${JSON.stringify({ ...t, fromName, toName })}' 
         data-datestr='${dateStr}'>
      
      <div class="trip-card-inner">
        <div class="trip-time-block">
          <div class="trip-time-row">
            <div class="trip-time-station">
              <span class="trip-hour">${t.depart || '--:--'}</span>
              <span class="trip-station-name">${fromName}</span>
            </div>
            <div class="trip-duration-visual">
              <div class="dur-line">
                <span class="dur-dot"></span>
                <div class="dur-track"></div>
                <span class="dur-dot"></span>
              </div>
              ${durStr ? `<span class="dur-label">${durStr}</span>` : '<span class="dur-label">🚄</span>'}
            </div>
            <div class="trip-time-station right">
              <span class="trip-hour">${t.arrive || '--:--'}</span>
              <span class="trip-station-name">${toName}</span>
            </div>
          </div>
          <div class="trip-meta-row">
            <span class="trip-date-badge"><i class="fa-regular fa-calendar"></i> ${dateHuman}</span>
            <span class="trip-train-badge"><i class="fa-solid fa-train-subway"></i> ${t.trainNo} · ${trainName}</span>
            ${t.price > 0 ? `<span class="trip-price-badge"><i class="fa-solid fa-tag"></i> ${t.price.toLocaleString('tr-TR')} ₺'den</span>` : ''}
          </div>
        </div>

        <div class="trip-right-col">
          <span class="seat-tag ${tagClass}">${seatText}</span>
          ${isSelected ? '<span class="selected-check"><i class="fa-solid fa-circle-check"></i></span>' : ''}
          ${hasDropdown ? `<button class="info-toggle-btn" onclick="event.stopPropagation(); toggleFares('${cardId}')" title="Fiyatları Gör"><i class="fa-solid fa-chevron-down"></i></button>` : ''}
        </div>
      </div>

      ${hasDropdown ? `
      <div class="fares-panel" id="fares-${cardId}">
        <div class="fares-panel-inner">
          ${fares.length > 0 ? `<div class="fares-header"><i class="fa-solid fa-list"></i> Kabin Sınıfları & Fiyatlar</div>${cabinRows}` : ''}
          ${extraRows ? `<div class="fares-divider"></div>${extraRows}` : ''}
        </div>
      </div>` : ''}
    </div>
  `;
}

function toggleFares(cardId) {
  const panel = document.getElementById(`fares-${cardId}`);
  const btn = document.querySelector(`#${cardId} .info-toggle-btn i`);
  if (!panel) return;
  const isOpen = panel.classList.contains('open');
  panel.classList.toggle('open', !isOpen);
  if (btn) btn.style.transform = isOpen ? '' : 'rotate(180deg)';
}

function buildTripsUI() {
  let html = '';

  const outSectionId = 'section-outbound';
  const retSectionId = 'section-return';
  const btnSectionId = 'section-confirm';

  const yhtImg = `<span style="font-size:26px; line-height:1; display:inline-flex; align-items:center;">🚄</span>`;

  const outLabel = isRoundtrip
    ? `<div class="trip-section-label" id="${outSectionId}"><div class="section-label-line">${yhtImg}<div><span>Gidiş Seferi</span><small>${formatDateHuman(gDateStr)}</small></div></div>${selOutbound ? '<span class="section-status done"><i class="fa-solid fa-check"></i> Seçildi</span>' : '<span class="section-status pending">Sefer seçin</span>'}</div>`
    : `<div class="trip-section-label" id="${outSectionId}"><div class="section-label-line">${yhtImg}<div><span>Uygun Seferler</span><small>${formatDateHuman(gDateStr)}</small></div></div></div>`;

  if (!currentTrips || !currentTrips.length) {
    html += outLabel + `<div class="empty-state"><i class="fa-solid fa-calendar-xmark" style="font-size: 32px; margin-bottom: 10px;"></i><p>Gidiş için uygun sefer bulunamadı.</p></div>`;
  } else {
    html += outLabel + `<div class="trips-grid">${currentTrips.map(t => generateTripHTML(t, gDateStr, false, selOutbound && selOutbound.trainId === t.trainId)).join('')}</div>`;
  }

  if (isRoundtrip) {
    if (selOutbound) {
      const retLabel = `<div class="trip-section-label" id="${retSectionId}"><div class="section-label-line">${yhtImg}<div><span>Dönüş Seferi</span><small>${formatDateHuman(gReturnDateStr)}</small></div></div>${selReturn ? '<span class="section-status done"><i class="fa-solid fa-check"></i> Seçildi</span>' : '<span class="section-status pending">Sefer seçin</span>'}</div>`;
      if (!currentReturnTrips || !currentReturnTrips.length) {
        html += retLabel + `<div class="empty-state"><i class="fa-solid fa-calendar-xmark" style="font-size: 32px; margin-bottom: 10px;"></i><p>Dönüş için uygun sefer bulunamadı.</p></div>`;
      } else {
        html += retLabel + `<div class="trips-grid">${currentReturnTrips.map(t => generateTripHTML(t, gReturnDateStr, true, selReturn && selReturn.trainId === t.trainId)).join('')}</div>`;
      }
    } else {
      
      html += `<div class="trip-section-locked" id="${retSectionId}"><i class="fa-solid fa-lock"></i><p>Önce gidiş seferini seçin</p></div>`;
    }
  }

  if (isRoundtrip && selOutbound && selReturn) {
    html += `
      <div class="confirm-section" id="${btnSectionId}">
        <div class="confirm-summary">
          <div class="confirm-leg">
            <span class="confirm-leg-label">Gidiş</span>
            <span class="confirm-leg-time">${selOutbound.depart}</span>
            <span class="confirm-leg-date">${gDateStr}</span>
          </div>
          <div class="confirm-divider"><i class="fa-solid fa-arrows-left-right"></i></div>
          <div class="confirm-leg">
            <span class="confirm-leg-label">Dönüş</span>
            <span class="confirm-leg-time">${selReturn.depart}</span>
            <span class="confirm-leg-date">${gReturnDateStr}</span>
          </div>
        </div>
        <button class="primary-btn confirm-btn" id="btn-create-referral">
          <i class="fa-solid fa-bolt"></i> İzlemeyi Başlat <i class="fa-solid fa-arrow-right"></i>
        </button>
      </div>`;
  }

  tripsContainer.innerHTML = html;

  requestAnimationFrame(() => {
    tripsContainer.querySelectorAll('.trip-card').forEach((card, i) => {
      card.style.animationDelay = `${i * 50}ms`;
      card.classList.add('card-enter');
    });
  });

  document.querySelectorAll('.trip-card').forEach(card => {
    card.addEventListener('click', () => {
      const trip = JSON.parse(card.getAttribute('data-trip'));
      const isRet = card.getAttribute('data-return') === '1';

      if (!isRoundtrip) {
        addWatch([{ trip, dateStr: gDateStr, isReturn: false }]);
        return;
      }

      if (!isRet) {
        selOutbound = trip;
        if (selReturn && isInvalidReturnTime(selOutbound, selReturn)) selReturn = null;
      } else {
        if (isInvalidReturnTime(selOutbound, trip)) {
          showToast('⚠️ Dönüş saati gidiş varışından önce olamaz!', 'error');
          return;
        }
        selReturn = trip;
      }

      buildTripsUI();

      setTimeout(() => {
        const nextId = (!isRet && !selReturn) ? retSectionId : (!isRet ? retSectionId : btnSectionId);
        const nextEl = document.getElementById(nextId);
        if (nextEl) smoothScrollTo(nextEl);
      }, 120);
    });
  });

  const btnCreate = document.getElementById('btn-create-referral');
  if (btnCreate) {
    btnCreate.addEventListener('click', () => {
      addWatch([
        { trip: selOutbound, dateStr: gDateStr, isReturn: false },
        { trip: selReturn, dateStr: gReturnDateStr, isReturn: true }
      ]);
    });
  }
}

function isInvalidReturnTime(outbound, returnTrip) {
  if (gDateStr !== gReturnDateStr) return false;
  return (outbound.arrive || '00:00') > (returnTrip.depart || '00:00');
}

function showToast(msg, type = 'info') {
  const existing = document.getElementById('toast-popup');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.id = 'toast-popup';
  toast.className = `toast toast-${type}`;
  toast.innerHTML = msg;
  document.body.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('toast-show'));
  setTimeout(() => { toast.classList.remove('toast-show'); setTimeout(() => toast.remove(), 400); }, 3000);
}

async function addWatch(selections) {
  try {
    const payloadTrips = selections.map(s => {
      const isRet = s.isReturn;
      return {
        trip: s.trip,
        dep: { id: isRet ? selectedArr.id : selectedDep.id, name: isRet ? selectedArr.name : selectedDep.name },
        arr: { id: isRet ? selectedDep.id : selectedArr.id, name: isRet ? selectedDep.name : selectedArr.name },
        dateStr: s.dateStr
      };
    });

    const res = await fetch('/api/add-watch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trips: payloadTrips })
    });
    const data = await res.json();

    if (data.success) {
      const isRT = payloadTrips.length > 1;
      const t1 = payloadTrips[0];

      document.getElementById('finish-train-no').innerText = isRT ? 'Gidiş-Dönüş' : t1.trip.trainNo;
      document.getElementById('finish-time').innerHTML = isRT
        ? `<div class="finish-rt"><div class="rt-leg"><span class="rt-dir">Gidiş</span><span class="rt-time">${t1.trip.depart}</span><span class="rt-date">${t1.dateStr}</span></div><div class="rt-sep"><i class="fa-solid fa-arrows-left-right"></i></div><div class="rt-leg"><span class="rt-dir">Dönüş</span><span class="rt-time">${payloadTrips[1].trip.depart}</span><span class="rt-date">${payloadTrips[1].dateStr}</span></div></div>`
        : `${t1.trip.depart}`;
      document.getElementById('finish-route-text').innerText = `${selectedDep.name} ⇄ ${selectedArr.name}`;
      document.getElementById('finish-date-text').innerText = isRT ? `${formatDateHuman(t1.dateStr)} → ${formatDateHuman(payloadTrips[1].dateStr)}` : formatDateHuman(t1.dateStr);
      showStep('finish');
    } else {
        showToast('❌ Hata: ' + data.error, 'error');
    }
  } catch (err) {
    showToast('❌ İzleme başlatılamadı.', 'error');
  }
}

document.getElementById('btn-save-interval')?.addEventListener('click', async () => {
    const mins = document.getElementById('input-interval').value;
    try {
        const res = await fetch('/api/config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ intervalMins: mins })
        });
        const data = await res.json();
        if(data.success) {
            showToast(`Kontrol aralığı ${mins} dakika olarak güncellendi.`, 'success');
        } else {
            showToast(data.error || 'Hata oluştu', 'error');
        }
    } catch(e) {
        showToast('Server hatası', 'error');
    }
});

window.addEventListener('click', (e) => {
  if (!e.target.closest('.input-wrapper')) {
    resultsDep.classList.remove('active');
    resultsArr.classList.remove('active');
  }
});

init();
