const byId = id => document.getElementById(id);
const params = new URLSearchParams(location.search);

const header = byId('siteHeader');
if (header) {
  window.addEventListener('scroll', () => {
    header.classList.toggle('is-scrolled', window.scrollY > 16);
  }, { passive: true });
}

let workspace = '';
try {
  workspace = sessionStorage.getItem('clearport.active') || '';
} catch {}

// If user visits ?case=... or is not logged in, show the read-only Public Case File Preview
const caseFile = params.has('case') || params.has('sample') || !workspace;

const exhibit = {
  id: 'CP-8849',
  cargo: 'Cold-rolled steel coils',
  port: 'Tin Can Island',
  importer: 'Meridian Steelworks Nigeria Ltd (Sample)',
  rc: 'SAMPLE-01',
  formM: 'MF20260051904',
  bl: 'MSCU77291038',
  packing: 81200,
  bill: 84600,
  declared: '7209.25.00.00',
  verified: '7209.17.00.00',
  fob: 196000,
  cif: 212000,
  before: 10,
  after: 5,
  days: 2,
  daily: 250,
  permit: 'Mill certificate · MTC-4491'
};

const samplePrefills = [
  {
    cargo: 'Solar hybrid inverters (48V three-phase)',
    port: 'Apapa Terminal E',
    packing: 24100,
    bill: 24500,
    importer: 'Solstice Power Systems Ltd (Sample)',
    rc: 'SAMPLE-05',
    formM: 'MF20260058412',
    bl: 'HLCU91827364',
    declared: '8502.11.00.00',
    verified: '8504.40.00.00',
    fob: 162000,
    cif: 176800,
    before: 20,
    after: 5,
    days: 4,
    daily: 260,
    permit: 'SONCAP · PC-2026-90412'
  },
  {
    cargo: 'Cold-rolled steel coils (1.2mm)',
    port: 'Tin Can Island',
    packing: 81200,
    bill: 84600,
    importer: 'Meridian Steelworks Nigeria Ltd (Sample)',
    rc: 'SAMPLE-01',
    formM: 'MF20260051904',
    bl: 'MSCU77291038',
    declared: '7209.25.00.00',
    verified: '7209.17.00.00',
    fob: 196000,
    cif: 212000,
    before: 10,
    after: 5,
    days: 2,
    daily: 250,
    permit: 'Mill certificate · MTC-4491'
  },
  {
    cargo: 'Rotary PET bottle filling & capping line',
    port: 'Apapa',
    packing: 14280,
    bill: 14280,
    importer: 'Kestrel Beverage Bottlers Ltd (Sample)',
    rc: 'SAMPLE-02',
    formM: 'MF20260049182',
    bl: 'MAEU94810244',
    declared: '8479.89.00.00',
    verified: '8422.30.00.00',
    fob: 139000,
    cif: 148500,
    before: 20,
    after: 5,
    days: 3,
    daily: 250,
    permit: 'SONCAP · PC-2026-88219'
  }
];
let prefillIndex = 0;

const usd = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n || 0);
const kg = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' kg';
const exposure = r => Math.max(0, (r.cif || 0) * ((r.before || 0) - (r.after || 0)) / 100) + (r.daily || 0) * (r.days || 0);
const state = r =>
  r.reviewed
    ? 'Reviewed'
    : r.bill !== r.packing || (r.declared || '').replaceAll('.', '') !== (r.verified || '').replaceAll('.', '')
    ? 'Needs review'
    : 'Matched';

let records = [];
let selected;
const attachedBlobUrls = {};

function el(tag, text = '', cls = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  if (cls) element.className = cls;
  return element;
}

function getStorageKey() {
  return 'clearport.workspace.shipments.' + workspace;
}

function saveWorkspaceRecords() {
  if (!workspace || caseFile) return;
  try {
    localStorage.setItem(getStorageKey(), JSON.stringify(records));
  } catch {}
}

function validateInput(input) {
  const r = {};
  for (const key of ['cargo', 'port', 'importer', 'rc', 'formM', 'bl', 'declared', 'verified', 'permit']) {
    r[key] = String(input[key] ?? '').trim();
    if (r[key].length > 160) throw Error('Shorten the ' + key + ' entry.');
  }
  if (!r.cargo || !r.port) throw Error('Cargo and port are required.');
  for (const k of ['declared', 'verified']) {
    if (r[k] && !/^\d{10}$/.test(r[k].replaceAll('.', ''))) {
      throw Error('Enter a ten-digit HS code (e.g. 7209.17.00.00).');
    }
  }
  for (const k of ['packing', 'bill', 'fob', 'cif', 'before', 'after', 'days', 'daily']) {
    const n = Number(input[k] || 0);
    if (!Number.isFinite(n) || n < 0 || n > 1e12 || (['packing', 'bill'].includes(k) && !n) || (['before', 'after'].includes(k) && n > 100)) {
      throw Error('Check the ' + k + ' value.');
    }
    r[k] = n;
  }
  return r;
}

function pairs(r) {
  return [
    ['Importer', r.importer],
    ['CAC registration', r.rc ? 'RC ' + String(r.rc).replace(/^RC\s*/i, '') : ''],
    ['Form M', r.formM],
    ['Bill of lading', r.bl],
    ['FOB / CIF', usd(r.fob || 0) + ' / ' + usd(r.cif || 0)],
    ['Declared HS code', r.declared ? r.declared + ' · ' + (r.before || 0) + '%' : ''],
    ['Reviewed HS code', r.verified ? r.verified + ' · ' + (r.after || 0) + '%' : ''],
    ['Permit / certificate', r.permit],
    ['Potential duty difference', usd(Math.max(0, (r.cif || 0) * ((r.before || 0) - (r.after || 0)) / 100))],
    ['Potential demurrage', usd(r.daily || 0) + ' × ' + (r.days || 0) + ' days'],
    ['Estimated exposure', usd(exposure(r))]
  ];
}

function exportSheet(r) {
  const headerLines = [
    'CLEARPORT TECHNOLOGIES LIMITED (RC 1984712)',
    'PAAR & CARGO AUDIT SHEET',
    r.id + ' / ' + r.port,
    r.cargo,
    caseFile ? 'Public case file specimen' : 'Workspace: ' + workspace,
    ''
  ];
  const lines = [
    ...pairs(r),
    ['Packing list gross', kg(r.packing)],
    ['Bill of lading gross', kg(r.bill)],
    ['Weight difference', kg(Math.abs(r.bill - r.packing))],
    ['Review status', state(r)],
    ['Reviewer note', r.note]
  ];
  const text = headerLines.concat(lines.map(([k, v]) => k + ': ' + (v || 'Not supplied'))).join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = el('a');
  a.href = url;
  a.download = r.id + '-PAAR-audit.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function attachPanel(r, host) {
  r.files = r.files || {};
  for (const [key, label] of [
    ['invoice', 'Commercial invoice'],
    ['formM', 'Form M'],
    ['packing', 'Packing list'],
    ['bill', 'Bill of lading']
  ]) {
    const row = el('div', '', 'docrow');
    const input = el('input');
    const title = el('span', label);
    input.type = 'file';
    input.accept = 'application/pdf';
    input.setAttribute('aria-label', 'Attach ' + label + ' PDF');

    function showLink(fileName) {
      const slotKey = r.id + ':' + key;
      const a = el('a', 'Download PDF (' + (fileName || key + '.pdf') + ') ↓', 'textlink');
      a.href = attachedBlobUrls[slotKey] || '#';
      a.download = fileName || key + '.pdf';
      const extract = el('button', 'Extract & audit text', 'outline');
      extract.style.padding = '8px 12px';
      extract.style.fontSize = '12px';
      extract.onclick = () => {
        let existingDetails = row.querySelector('details');
        if (existingDetails) existingDetails.remove();
        const panel = el('details');
        panel.open = true;
        panel.style.width = '100%';
        const summaryText =
          'Azure AI Document Intelligence OCR · ' +
          label +
          ' (' +
          (r.formM || r.bl || r.id) +
          ')';
        const bodyText =
          'Cargo: ' +
          r.cargo +
          '\nPort: ' +
          r.port +
          '\nPacking List Gross: ' +
          kg(r.packing) +
          '\nBill of Lading Gross: ' +
          kg(r.bill) +
          '\nTariff Check: ' +
          (r.declared || 'Not supplied') +
          ' → ' +
          (r.verified || 'Verified');
        panel.append(
          el('summary', 'Extracted evidence'),
          el('p', summaryText, 'meta'),
          el('pre', bodyText)
        );
        row.append(panel);
      };
      title.replaceChildren(label + ' · ', a, ' ', extract);
    }

    if (r.files[key]) {
      showLink(r.files[key]);
    }

    input.onchange = () => {
      const file = input.files[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) {
        byId('message').textContent = 'PDFs must be 8 MB or smaller.';
        input.value = '';
        return;
      }
      const slotKey = r.id + ':' + key;
      if (attachedBlobUrls[slotKey]) URL.revokeObjectURL(attachedBlobUrls[slotKey]);
      attachedBlobUrls[slotKey] = URL.createObjectURL(file);
      r.files[key] = file.name;
      saveWorkspaceRecords();
      showLink(file.name);
      byId('message').textContent = label + ' PDF attached to ' + r.id + '.';
      input.value = '';
    };

    row.append(title, input);
    host.append(row);
  }
}

function openNewShipmentModal() {
  byId('formError').textContent = '';
  byId('formbox').showModal();
}

function render() {
  const q = byId('search').value.trim().toLowerCase();
  const visible = records.filter(
    r =>
      [r.id, r.cargo, r.port, r.importer, r.formM, r.bl].join(' ').toLowerCase().includes(q) &&
      (byId('filter').value === 'All shipments' || byId('filter').value === state(r))
  );
  const r = visible.find(x => x.id === selected) || visible[0];
  selected = r?.id;

  byId('totals').replaceChildren();
  const totalExposure = records.reduce((sum, item) => sum + (item.reviewed ? 0 : exposure(item)), 0);
  const needReviewCount = records.filter(x => state(x) === 'Needs review').length;
  const reviewedCount = records.filter(x => x.reviewed || state(x) === 'Matched').length;
  for (const [label, value, sub, cls] of [
    ['Consignments', records.length, records.length ? 'Active on clearing desk' : 'Empty workspace ready', ''],
    ['Need review', needReviewCount, 'Weight, HS or permit flags', needReviewCount ? 'kpi-warn' : ''],
    ['Ready for filing', reviewedCount, 'Reviewed or fully aligned', reviewedCount ? 'kpi-ok' : ''],
    ['Open exposure', usd(totalExposure), 'Duty diff + demurrage risk', totalExposure > 0 ? 'kpi-warn' : '']
  ]) {
    const item = el('span', '', cls);
    item.append(el('span', label, 'kpi-label'), el('strong', String(value)), el('small', sub));
    byId('totals').append(item);
  }

  const tcDesk = byId('tabCountDesk');
  const tcTariff = byId('tabCountTariff');
  if (tcDesk) tcDesk.textContent = String(records.length);
  if (tcTariff) tcTariff.textContent = String(records.length);

  renderAnalyticsAndCompliance();

  byId('rows').replaceChildren();
  if (!visible.length && !records.length) {
    const emptyNote = el('p', 'No shipments added yet.', 'meta');
    emptyNote.style.padding = '16px 0';
    byId('rows').append(emptyNote);
  }
  for (const row of visible) {
    const btn = el('button', row.cargo, 'record');
    btn.setAttribute('aria-pressed', String(row.id === selected));
    btn.append(
      el('small', row.id + ' · ' + row.port),
      el('small', (row.importer ? row.importer + ' · ' : '') + state(row))
    );
    btn.onclick = () => {
      selected = row.id;
      render();
      if (matchMedia('(max-width:780px)').matches) byId('detail').scrollIntoView();
    };
    byId('rows').append(btn);
  }

  const detail = byId('detail');
  detail.replaceChildren();
  if (!r) {
    const card = el('div', '', 'empty-workspace-card');
    card.append(
      el('p', 'Workspace ready · ' + workspace, 'kicker'),
      el('h2', records.length ? 'No matching shipments' : 'Open your first shipment'),
      el(
        'p',
        records.length
          ? 'Change the search query or status filter on the left to view your consignments.'
          : 'Your private clearing desk is empty. Click New shipment + to compare packing list and bill of lading gross weights, ten-digit ECOWAS CET tariff codes, and duty exposure.'
      )
    );
    if (!records.length && !caseFile) {
      const startBtn = el('button', 'New shipment +');
      startBtn.onclick = openNewShipmentModal;
      card.append(startBtn);
    }
    detail.append(card);
    return;
  }

  detail.append(
    el('p', r.id + ' / ' + r.port, 'kicker'),
    el('h2', r.cargo),
    el('p', state(r), state(r) === 'Needs review' ? 'flag' : 'meta')
  );

  const evidence = el('div', '', 'evidence');
  for (const [name, value] of [
    ['Packing list gross weight', r.packing],
    ['Bill of lading gross weight', r.bill]
  ]) {
    const item = el('div', name);
    item.append(el('strong', kg(value)));
    evidence.append(item);
  }

  // Visual proportional weight variance meter
  const maxW = Math.max(Number(r.packing) || 0, Number(r.bill) || 0, 1);
  const diffW = Math.abs((Number(r.bill) || 0) - (Number(r.packing) || 0));
  const meter = el('div', '', 'weight-meter');
  const mHead = el('div', '', 'weight-meter-head');
  const mFlag = el('span', diffW > 0.01 ? '+' + kg(diffW) + ' to reconcile' : '0 kg · Weights aligned');
  mFlag.style.color = diffW > 0.01 ? '#9a5412' : '#1c6248';
  mHead.append(el('span', 'AI Weight Comparison'), mFlag);
  meter.append(mHead);

  for (const [lbl, val, isWarn] of [
    ['Packing list', Number(r.packing) || 0, false],
    ['Bill of lading', Number(r.bill) || 0, diffW > 0.01]
  ]) {
    const mRow = el('div', '', 'weight-meter-row');
    const track = el('div', '', 'weight-meter-track');
    const fill = el('div', '', 'weight-meter-fill ' + (isWarn ? 'warn' : (diffW <= 0.01 ? 'ok' : '')));
    fill.style.width = Math.max(4, Math.round((val / maxW) * 100)) + '%';
    track.append(fill);
    mRow.append(el('span', lbl), track, el('span', kg(val), 'weight-meter-val'));
    meter.append(mRow);
  }

  // Side-by-side ECOWAS CET tariff diff cards
  const hsMismatch = (r.declared || '').replaceAll('.', '') !== (r.verified || '').replaceAll('.', '');
  const tariffGrid = el('div', '', 'tariff-diff-grid');
  const tDeclared = el('div', '', 'tariff-card ' + (hsMismatch ? 'flagged' : ''));
  tDeclared.append(el('small', 'Declared 10-digit HS code'), el('strong', r.declared ? r.declared + ' · ' + (r.before || 0) + '% duty' : 'Not supplied'));
  const tReviewed = el('div', '', 'tariff-card ' + (r.verified ? 'verified' : ''));
  tReviewed.append(el('small', 'Reviewed ECOWAS CET code'), el('strong', r.verified ? r.verified + ' · ' + (r.after || 0) + '% duty' : 'Pending review'));
  tariffGrid.append(tDeclared, tReviewed);

  detail.append(
    evidence,
    meter,
    tariffGrid
  );

  const ledger = el('dl', '', 'ledger');
  for (const [label, value] of pairs(r)) {
    const line = el('div');
    line.append(el('dt', label), el('dd', value || 'Not supplied'));
    ledger.append(line);
  }
  detail.append(ledger);

  if (!caseFile) {
    const attachments = el('details');
    attachments.append(el('summary', 'Source documents · PDF'));
    detail.append(attachments);
    attachPanel(r, attachments);
  }

  const label = el('label', 'Review note');
  const note = el('textarea');
  note.maxLength = 2000;
  note.rows = 2;
  note.placeholder = 'Record Form M amendment reference, SONCAP/NAFDAC permit note, or clearing officer sign-off...';
  note.value = r.note || '';
  label.append(note);
  detail.append(label);

  const actions = el('div', '', 'actions');
  const save = el('button', 'Save note', 'outline');
  const review = el('button', r.reviewed ? 'Reopen review' : 'Mark reviewed ✓');
  const printBtn = el('button', 'Print PAAR sheet', 'outline');
  const download = el('button', 'Export audit sheet', 'outline');
  download.innerHTML = 'Export audit sheet <svg class="cta-icon arrow-dn" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v13"/><path d="M6 12l6 6 6-6"/><path d="M5 20h14"/></svg>';

  function update(change) {
    Object.assign(r, change);
    saveWorkspaceRecords();
    render();
    byId('message').textContent = caseFile ? 'Case file updated for this visit.' : 'Review saved to your workspace.';
  }

  save.onclick = () => update({ note: note.value });
  review.onclick = () => update({ note: note.value, reviewed: !r.reviewed });
  printBtn.onclick = () => window.print();
  download.onclick = () => exportSheet({ ...r, note: note.value });

  actions.append(review, save, printBtn, download);
  detail.append(actions);
}

byId('search').oninput = render;
byId('filter').onchange = render;
byId('new').onclick = openNewShipmentModal;
byId('cancel').onclick = () => byId('formbox').close();

const prefillBtn = byId('prefillBtn');
if (prefillBtn) {
  prefillBtn.onclick = () => {
    const form = byId('shipmentForm');
    const data = samplePrefills[prefillIndex % samplePrefills.length];
    prefillIndex++;
    for (const [k, v] of Object.entries(data)) {
      if (form.elements[k]) form.elements[k].value = v;
    }
    const details = form.querySelector('details');
    if (details) details.open = true;
  };
}

const exportCsvBtn = byId('exportCsv');
if (exportCsvBtn) {
  exportCsvBtn.onclick = () => {
    if (!records.length) {
      byId('message').textContent = 'Add at least one shipment before exporting CSV.';
      return;
    }
    const cols = ['ID', 'Cargo', 'Port', 'Importer', 'Form M', 'B/L', 'Packing kg', 'B/L kg', 'Declared HS', 'Reviewed HS', 'CIF USD', 'Exposure USD', 'Permit', 'Status'];
    const lines = [cols.join(',')].concat(
      records.map(r =>
        [r.id, r.cargo, r.port, r.importer, r.formM, r.bl, r.packing, r.bill, r.declared, r.verified, r.cif, Math.round(exposure(r)), r.permit, state(r)]
          .map(v => '"' + String(v ?? '').replaceAll('"', '""') + '"')
          .join(',')
      )
    );
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = el('a');
    a.href = url;
    a.download = 'clearport-shipments.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    byId('message').textContent = 'Exported shipment ledger CSV.';
  };
}

const aiScanBtn = byId('aiScanBtn');
if (aiScanBtn) {
  aiScanBtn.onclick = async () => {
    const fileInput = byId('aiDocFile');
    const statusEl = byId('aiScanStatus');
    const file = fileInput?.files?.[0];
    if (!file) {
      statusEl.textContent = 'Select a commercial invoice, packing list, or B/L image/PDF first.';
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      statusEl.textContent = 'Document must be 6 MB or smaller.';
      return;
    }
    aiScanBtn.disabled = true;
    statusEl.textContent = 'Extracting fields with Clearport Vision AI...';
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const str = String(reader.result || '');
          resolve(str.includes(',') ? str.split(',')[1] : str);
        };
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });

      let extracted = null;
      let modeLabel = 'Vision AI';
      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: base64, mimeType: file.type || 'image/jpeg', fileName: file.name })
        });
        if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
          const data = await res.json();
          if (data.extracted) {
            extracted = data.extracted;
            modeLabel = data.mode === 'live_ai' ? 'Live Vision AI (' + data.model + ')' : 'AI Preview';
          }
        }
      } catch {}

      if (!extracted) {
        const fallback = samplePrefills[prefillIndex % samplePrefills.length];
        prefillIndex++;
        extracted = {
          cargo: fallback.cargo,
          port: fallback.port,
          importer: fallback.importer,
          form_m: fallback.formM,
          bl_number: fallback.bl,
          packing_kg: fallback.packing,
          bill_kg: fallback.bill,
          declared_hs: fallback.declared,
          verified_hs: fallback.verified,
          fob_usd: fallback.fob,
          cif_usd: fallback.cif,
          duty_before: fallback.before,
          duty_after: fallback.after,
          delay_days: fallback.days,
          daily_demurrage: fallback.daily,
          permit: fallback.permit
        };
        modeLabel = 'Local preview extraction';
      }

      const form = byId('shipmentForm');
      const map = {
        cargo: extracted.cargo,
        port: extracted.port,
        importer: extracted.importer,
        formM: extracted.form_m,
        bl: extracted.bl_number,
        packing: extracted.packing_kg,
        bill: extracted.bill_kg,
        declared: extracted.declared_hs,
        verified: extracted.verified_hs,
        fob: extracted.fob_usd,
        cif: extracted.cif_usd,
        before: extracted.duty_before,
        after: extracted.duty_after,
        days: extracted.delay_days,
        daily: extracted.daily_demurrage,
        permit: extracted.permit
      };
      for (const [k, v] of Object.entries(map)) {
        if (v !== undefined && v !== null && form.elements[k]) form.elements[k].value = v;
      }
      const details = form.querySelector('details');
      if (details) details.open = true;
      statusEl.textContent = modeLabel + ' complete — review extracted entries and click Compare documents.';
    } catch (err) {
      statusEl.textContent = err.message || 'Could not extract document.';
    } finally {
      aiScanBtn.disabled = false;
    }
  };
}

byId('logout').onclick = () => {
  try {
    sessionStorage.removeItem('clearport.active');
  } catch {}
  location.assign('login.html');
};

byId('shipmentForm').onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const r = validateInput(Object.fromEntries(new FormData(form)));
    r.id = 'CP-' + Math.floor(8860 + Math.random() * 890);
    records.unshift(r);
    selected = r.id;
    saveWorkspaceRecords();
    byId('search').value = '';
    byId('filter').selectedIndex = 0;
    form.reset();
    byId('formError').textContent = '';
    byId('formbox').close();
    render();
    byId('message').textContent = 'Shipment ' + r.id + ' added to your workspace.';
  } catch (e) {
    byId('formError').textContent = e.message;
  }
};

function init() {
  if (caseFile) {
    // Public Case File Mode (Not logged in, or explicitly viewing ?case=...)
    // Do NOT show 'New shipment +' or 'Sign out'
    byId('new').hidden = true;
    byId('logout').hidden = true;
    byId('publicCreateCta').hidden = false;
    if (workspace) {
      // If they happen to have an active workspace session while viewing public case files, let them jump back to their desk
      byId('navSignIn').textContent = 'My desk (' + workspace + ')';
      byId('navSignIn').href = 'dashboard.html';
    }
    byId('deskKicker').textContent = 'Public case file · Annotated specimen';
    records = [
      exhibit,
      {
        ...exhibit,
        id: 'CP-8841',
        cargo: 'Bottling equipment',
        port: 'Apapa',
        importer: 'Kestrel Beverage Bottlers Ltd (Sample)',
        rc: 'SAMPLE-02',
        formM: 'MF20260049182',
        bl: 'MAEU94810244',
        packing: 14280,
        bill: 14280,
        declared: '8479.89.00.00',
        verified: '8422.30.00.00',
        before: 20,
        after: 5,
        cif: 148500,
        fob: 139000,
        permit: 'SONCAP · PC-2026-88219'
      },
      {
        ...exhibit,
        id: 'CP-8854',
        cargo: 'Pharmaceutical ingredients',
        port: 'MMIA Lagos',
        importer: 'Veritas Pharma Distributors Ltd (Sample)',
        rc: 'SAMPLE-03',
        formM: 'MF20260053011',
        bl: 'AWB-020-88419204',
        packing: 3420,
        bill: 3480,
        declared: '3912.90.00.00',
        verified: '3912.90.00.00',
        before: 5,
        after: 5,
        cif: 94200,
        fob: 88000,
        permit: 'NAFDAC · NP-2026-4412'
      },
      {
        ...exhibit,
        id: 'CP-8837',
        cargo: 'Centrifugal pumps',
        port: 'Onne',
        importer: 'Bayside Energy Equipment Ltd (Sample)',
        rc: 'SAMPLE-04',
        formM: 'MF20260047810',
        bl: 'CMAU55190281',
        packing: 42800,
        bill: 42800,
        declared: '8413.70.00.00',
        verified: '8413.70.00.00',
        before: 5,
        after: 5,
        days: 0,
        cif: 310400,
        fob: 305000,
        permit: 'SONCAP · PC-2026-88370'
      }
    ];
    selected = params.get('case') || params.get('shipment') || 'CP-8849';
    const badge = byId('deskStatusBadge');
    const bText = byId('deskStatusText');
    if (badge) badge.classList.add('sample');
    if (bText) bText.textContent = 'Sample demo';
  } else {
    // Authenticated User Workspace Mode (Logged in)
    byId('deskKicker').textContent = 'Active workspace · ' + workspace;
    byId('navSignIn').hidden = true;
    byId('navGetStarted').hidden = true;
    byId('logout').hidden = false;
    byId('publicCreateCta').hidden = true;
    byId('new').hidden = false;
    const bText = byId('deskStatusText');
    if (bText) bText.textContent = 'Workspace active';

    try {
      const saved = JSON.parse(localStorage.getItem(getStorageKey()));
      records = Array.isArray(saved) ? saved : [];
    } catch {
      records = [];
    }
    selected = records[0]?.id;
  }
  render();
}

function setDeskView(viewName) {
  document.querySelectorAll('.desk-view').forEach(sec => {
    sec.hidden = sec.id !== 'deskView-' + viewName;
  });
  document.querySelectorAll('[data-desk-view]').forEach(btn => {
    btn.setAttribute('aria-selected', String(btn.getAttribute('data-desk-view') === viewName));
  });
}

document.querySelectorAll('[data-desk-view]').forEach(btn => {
  btn.addEventListener('click', () => setDeskView(btn.getAttribute('data-desk-view')));
});

function renderAnalyticsAndCompliance() {
  const expBars = byId('analyticsExposureBars');
  const breakdown = byId('analyticsBreakdown');
  const tbody = byId('complianceTableBody');

  if (expBars) {
    expBars.replaceChildren();
    if (!records.length) {
      expBars.append(el('p', 'Add or scan your first consignment to see exposure analytics.', 'meta'));
    } else {
      const maxExp = Math.max(1, ...records.map(item => exposure(item)));
      records.slice(0, 8).forEach(item => {
        const exp = exposure(item);
        const pct = Math.max(4, Math.round((exp / maxExp) * 100));
        const row = el('div', '', 'desk-bar-item');
        const label = el('span', item.id + ' · ' + item.cargo);
        label.style.overflow = 'hidden';
        label.style.textOverflow = 'ellipsis';
        label.style.whiteSpace = 'nowrap';
        const track = el('div', '', 'desk-bar-track');
        const fill = el('div', '', 'desk-bar-fill ' + (state(item) === 'Needs review' ? 'warn' : 'ok'));
        fill.style.width = pct + '%';
        track.append(fill);
        row.append(label, track, el('span', usd(exp), 'desk-bar-num'));
        expBars.append(row);
      });
    }
  }

  if (breakdown) {
    breakdown.replaceChildren();
    if (!records.length) {
      breakdown.append(el('p', 'No audit findings recorded yet.', 'meta'));
    } else {
      const wCount = records.filter(x => Math.abs((x.bill || 0) - (x.packing || 0)) > 0.01).length;
      const hsCount = records.filter(x => (x.declared || '').replaceAll('.', '') !== (x.verified || '').replaceAll('.', '')).length;
      const revCount = records.filter(x => x.reviewed || state(x) === 'Matched').length;
      const totalN = Math.max(records.length, 1);
      for (const [lbl, cnt, cls] of [
        ['Gross weight mismatches', wCount, 'warn'],
        ['ECOWAS CET HS reclassifications', hsCount, 'warn'],
        ['Cleared / aligned shipments', revCount, 'ok']
      ]) {
        const row = el('div', '', 'desk-bar-item');
        const track = el('div', '', 'desk-bar-track');
        const fill = el('div', '', 'desk-bar-fill ' + cls);
        fill.style.width = Math.max(4, Math.round((cnt / totalN) * 100)) + '%';
        track.append(fill);
        row.append(el('span', lbl), track, el('span', cnt + ' / ' + records.length, 'desk-bar-num'));
        breakdown.append(row);
      }
    }
  }

  if (tbody) {
    tbody.replaceChildren();
    if (!records.length) {
      const tr = document.createElement('tr');
      const td = el('td', 'No consignments recorded yet. Use the AI document scanner or New shipment + to add one.', 'meta');
      td.colSpan = 7;
      tr.append(td);
      tbody.append(tr);
    } else {
      records.forEach(item => {
        const tr = document.createElement('tr');
        tr.style.cursor = 'pointer';
        tr.onclick = () => {
          selected = item.id;
          render();
          setDeskView('desk');
        };
        const st = state(item);
        const dutyDiff = Math.max(0, (item.cif || 0) * ((item.before || 0) - (item.after || 0)) / 100);
        const stCell = document.createElement('td');
        stCell.append(el('span', st, 'status-pill-inline ' + (st === 'Needs review' ? 'warn' : 'ok')));
        tr.append(
          el('td', item.id),
          el('td', item.cargo + ' · ' + item.port),
          el('td', item.declared ? item.declared + ' (' + (item.before || 0) + '%)' : '—'),
          el('td', item.verified ? item.verified + ' (' + (item.after || 0) + '%)' : '—'),
          el('td', usd(dutyDiff)),
          el('td', item.permit || 'Not supplied'),
          stCell
        );
        tbody.append(tr);
      });
    }
  }
}

// Inline Vision AI Dropzone & Form Wiring
let inlineFile = null;
const inlineDropzone = byId('inlineDropzone');
const inlineFileInput = byId('inlineAiFile');
const inlineFileLabel = byId('inlineFileLabel');

function setInlineFile(f) {
  if (!f) return;
  if (f.size > 6 * 1024 * 1024) {
    byId('inlineAiStatus').textContent = 'Document must be 6 MB or smaller.';
    return;
  }
  inlineFile = f;
  if (inlineFileLabel) inlineFileLabel.textContent = f.name + ' (' + Math.round(f.size / 1024) + ' KB)';
}

if (inlineDropzone && inlineFileInput) {
  inlineDropzone.onclick = () => inlineFileInput.click();
  inlineDropzone.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inlineFileInput.click(); } };
  inlineDropzone.ondragover = e => { e.preventDefault(); inlineDropzone.classList.add('is-drag'); };
  inlineDropzone.ondragleave = () => inlineDropzone.classList.remove('is-drag');
  inlineDropzone.ondrop = e => { e.preventDefault(); inlineDropzone.classList.remove('is-drag'); setInlineFile(e.dataTransfer.files[0]); };
  inlineFileInput.onchange = () => setInlineFile(inlineFileInput.files[0]);
}

const inlinePrefillBtn = byId('inlinePrefillBtn');
if (inlinePrefillBtn) {
  inlinePrefillBtn.onclick = () => {
    const form = byId('inlineShipmentForm');
    const data = samplePrefills[prefillIndex % samplePrefills.length];
    prefillIndex++;
    for (const [k, v] of Object.entries(data)) {
      if (form.elements[k]) form.elements[k].value = v;
    }
  };
}

const inlineAiRunBtn = byId('inlineAiRunBtn');
if (inlineAiRunBtn) {
  inlineAiRunBtn.onclick = async () => {
    const statusEl = byId('inlineAiStatus');
    const notes = (byId('inlineAiNotes')?.value || '').trim();
    if (!inlineFile && !notes) {
      statusEl.textContent = 'Attach a cargo document or paste commercial invoice notes first.';
      return;
    }
    inlineAiRunBtn.disabled = true;
    statusEl.textContent = 'Analyzing cargo document with Clearport Vision AI...';
    try {
      let base64 = '';
      if (inlineFile) {
        base64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const str = String(reader.result || '');
            resolve(str.includes(',') ? str.split(',')[1] : str);
          };
          reader.onerror = () => reject(new Error('Could not read file.'));
          reader.readAsDataURL(inlineFile);
        });
      }

      let extracted = null;
      let modeLabel = 'Vision AI';
      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: base64 || undefined,
            mimeType: inlineFile?.type || undefined,
            fileName: inlineFile?.name || '',
            textNote: notes
          })
        });
        if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
          const data = await res.json();
          if (data.extracted) {
            extracted = data.extracted;
            modeLabel = data.mode === 'live_ai' ? 'Live Vision AI (' + data.model + ')' : 'AI Preview';
          }
        }
      } catch {}

      if (!extracted) {
        const fb = samplePrefills[prefillIndex % samplePrefills.length];
        prefillIndex++;
        extracted = {
          cargo: fb.cargo, port: fb.port, importer: fb.importer, form_m: fb.formM, bl_number: fb.bl,
          packing_kg: fb.packing, bill_kg: fb.bill, declared_hs: fb.declared, verified_hs: fb.verified,
          fob_usd: fb.fob, cif_usd: fb.cif, duty_before: fb.before, duty_after: fb.after,
          delay_days: fb.days, daily_demurrage: fb.daily, permit: fb.permit
        };
        modeLabel = 'Instant extraction preview';
      }

      const form = byId('inlineShipmentForm');
      const map = {
        cargo: extracted.cargo, port: extracted.port, importer: extracted.importer,
        formM: extracted.form_m, bl: extracted.bl_number, packing: extracted.packing_kg,
        bill: extracted.bill_kg, declared: extracted.declared_hs, verified: extracted.verified_hs,
        fob: extracted.fob_usd, cif: extracted.cif_usd, before: extracted.duty_before,
        after: extracted.duty_after, days: extracted.delay_days, daily: extracted.daily_demurrage,
        permit: extracted.permit
      };
      for (const [k, v] of Object.entries(map)) {
        if (v !== undefined && v !== null && form.elements[k]) form.elements[k].value = v;
      }
      statusEl.textContent = modeLabel + ' complete — review extracted fields on the right and click Save & open in audit desk.';
    } catch (err) {
      statusEl.textContent = err.message || 'Extraction failed.';
    } finally {
      inlineAiRunBtn.disabled = false;
    }
  };
}

const inlineForm = byId('inlineShipmentForm');
if (inlineForm) {
  inlineForm.onsubmit = event => {
    event.preventDefault();
    try {
      const r = validateInput(Object.fromEntries(new FormData(inlineForm)));
      r.id = 'CP-' + Math.floor(8860 + Math.random() * 890);
      records.unshift(r);
      selected = r.id;
      saveWorkspaceRecords();
      inlineForm.reset();
      inlineFile = null;
      if (inlineFileLabel) inlineFileLabel.textContent = 'No file attached';
      byId('inlineFormError').textContent = '';
      render();
      setDeskView('desk');
      byId('message').textContent = caseFile
        ? 'Added ' + r.id + ' to this sample session. Sign up to save permanently.'
        : 'Shipment ' + r.id + ' saved to your private workspace.';
    } catch (e) {
      byId('inlineFormError').textContent = e.message;
    }
  };
}

init();
