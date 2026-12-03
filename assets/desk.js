(function () {
  const B = window.ClearportBackend;
  const byId = (id) => document.getElementById(id);

  const params = new URLSearchParams(location.search);
  const forcedDemo = params.has('demo') || params.has('case') || params.has('sample');
  const initialCase = params.get('case');

  let session = null;
  let isDemo = forcedDemo;
  let records = [];
  let selectedId = initialCase || null;
  let activeView = initialCase ? 'queue' : 'overview';
  let attachedFile = null;
  let toastTimer = null;

  const fmtUsd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(n) || 0);
  const fmtKg = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' kg';

  function toast(msg) {
    const el = byId('wsToast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  function el(tag, text = '', cls = '') {
    const node = document.createElement(tag);
    if (text !== null && text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  function badgeClass(state) {
    if (state === 'Needs review') return 'badge-flag';
    if (state === 'Reviewed' || state === 'Matched') return 'badge-ok';
    return 'badge-neutral';
  }

  function setView(viewName) {
    activeView = viewName;
    const titles = {
      overview: ['Pre-arrival overview', 'Overview'],
      queue: ['Document comparison', 'Shipment queue'],
      audit: ['Multimodal Vision AI', 'New AI audit'],
      compliance: ['ECOWAS CET & Permits', 'Tariff & permits']
    };
    const [kicker, title] = titles[viewName] || titles.overview;
    byId('topKicker').textContent = isDemo ? 'Sample workspace · ' + kicker : kicker;
    byId('topTitle').textContent = title;

    document.querySelectorAll('.ws-view').forEach((sec) => {
      sec.hidden = sec.id !== 'view-' + viewName;
    });
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.setAttribute('aria-current', btn.dataset.view === viewName ? 'page' : 'false');
    });
    renderAll();
  }

  function exportAuditTxt(r) {
    const state = B.computeState(r);
    const diff = Math.abs((r.bill_kg || 0) - (r.packing_kg || 0));
    const lines = [
      'CLEARPORT — PAAR & CARGO AUDIT SHEET',
      '====================================',
      `Case Reference:   ${r.id}`,
      `Status:           ${state}`,
      `Mode:             ${isDemo ? 'Illustrative sample consignment' : 'Private clearing desk record'}`,
      '',
      `Cargo:            ${r.cargo}`,
      `Port / Terminal:  ${r.port}`,
      `Importer:         ${r.importer || 'Not supplied'}`,
      `Form M:           ${r.form_m || 'Not supplied'}`,
      `Bill of Lading:   ${r.bl_number || 'Not supplied'}`,
      '',
      `Packing List:     ${fmtKg(r.packing_kg)}`,
      `Bill of Lading:   ${fmtKg(r.bill_kg)}`,
      `Weight Variance:  ${fmtKg(diff)}`,
      '',
      `Declared HS Code: ${r.declared_hs || 'Not supplied'} (${r.duty_before || 0}%)`,
      `Reviewed HS Code: ${r.verified_hs || 'Not supplied'} (${r.duty_after || 0}%)`,
      `FOB / CIF Value:  ${fmtUsd(r.fob_usd)} / ${fmtUsd(r.cif_usd)}`,
      `Permit Status:    ${r.permit || 'Not supplied'}`,
      '',
      `Duty Difference:  ${fmtUsd(B.computeDutyDiff(r))}`,
      `Demurrage Risk:   ${fmtUsd(B.computeDemurrage(r))} (${r.delay_days || 0} days × ${fmtUsd(r.daily_demurrage)})`,
      `Total Exposure:   ${fmtUsd(B.computeExposure(r))}`,
      '',
      `Reviewer Note:    ${r.note || 'None'}`,
      '',
      'Prepared with Clearport Pre-Arrival Audit Workspace. Confirm final classifications with an authorised customs officer before filing.'
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${r.id}-PAAR-audit-sheet.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Exported ${r.id} audit sheet.`);
  }

  function exportLedgerCsv() {
    if (!records.length) {
      toast('No shipments to export yet.');
      return;
    }
    const headers = ['Case ID', 'Cargo', 'Importer', 'Port', 'Form M', 'B/L', 'Packing kg', 'B/L kg', 'Weight Diff kg', 'Declared HS', 'Reviewed HS', 'CIF USD', 'Est Exposure USD', 'Permit', 'Status'];
    const rows = records.map((r) => [
      r.id, r.cargo, r.importer, r.port, r.form_m, r.bl_number,
      r.packing_kg, r.bill_kg, Math.abs(r.bill_kg - r.packing_kg),
      r.declared_hs, r.verified_hs, r.cif_usd, Math.round(B.computeExposure(r)),
      r.permit, B.computeState(r)
    ].map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(','));

    const csv = [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clearport-shipments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Downloaded clearing ledger CSV.');
  }

  function renderBadges() {
    const needReview = records.filter((r) => B.computeState(r) === 'Needs review').length;
    byId('badgeTotal').textContent = String(records.length);
    byId('badgeReview').textContent = String(needReview);
    byId('badgeCompliance').textContent = String(records.length);
  }

  function renderOverview() {
    const needReview = records.filter((r) => B.computeState(r) === 'Needs review').length;
    const cleared = records.filter((r) => B.computeState(r) !== 'Needs review').length;
    const totalExposure = records.reduce((sum, r) => sum + B.computeExposure(r), 0);

    const kpiGrid = byId('kpiGrid');
    kpiGrid.replaceChildren();
    const cards = [
      { label: 'Consignments', value: String(records.length), sub: records.length ? 'Tracked in this desk' : 'Ready for first upload', cls: '' },
      { label: 'Need review', value: String(needReview), sub: 'Weight, HS or permit flags', cls: needReview ? 'kpi-alert' : '' },
      { label: 'Est. exposure', value: fmtUsd(totalExposure), sub: 'Duty diff + demurrage risk', cls: totalExposure > 0 ? 'kpi-alert' : '' },
      { label: 'Ready for filing', value: String(cleared), sub: 'Reviewed or fully matched', cls: cleared ? 'kpi-ok' : '' }
    ];
    cards.forEach((c) => {
      const card = el('div', '', 'kpi-card ' + c.cls);
      card.append(el('p', c.label, 'kicker'), el('strong', c.value), el('small', c.sub));
      kpiGrid.append(card);
    });

    const isEmpty = records.length === 0;
    byId('overviewEmpty').hidden = !isEmpty;
    byId('overviewData').hidden = isEmpty;
    if (isEmpty) return;

    // Bar Chart
    const chart = byId('exposureChart');
    chart.replaceChildren();
    const maxExp = Math.max(1, ...records.map((r) => B.computeExposure(r)));
    records.slice(0, 6).forEach((r) => {
      const exp = B.computeExposure(r);
      const pct = Math.max(4, Math.round((exp / maxExp) * 100));
      const row = el('div', '', 'bar-row');
      const label = el('span', `${r.id} · ${r.cargo}`, 'bar-label');
      const track = el('div', '', 'bar-track');
      const fill = el('div', '', 'bar-fill ' + (B.computeState(r) === 'Needs review' ? 'alert' : 'ok'));
      fill.style.width = pct + '%';
      track.append(fill);
      const val = el('span', fmtUsd(exp), 'bar-val');
      row.append(label, track, val);
      chart.append(row);
    });

    // Breakdown
    const weightFlags = records.filter((r) => Math.abs((r.bill_kg || 0) - (r.packing_kg || 0)) > 0.01).length;
    const hsFlags = records.filter((r) => (r.declared_hs || '').replaceAll('.', '') !== (r.verified_hs || '').replaceAll('.', '')).length;
    const permitFlags = records.filter((r) => /pending|missing|required/i.test(r.permit || '')).length;
    const breakdown = byId('breakdownList');
    breakdown.replaceChildren();
    [
      ['Gross weight mismatches', weightFlags],
      ['ECOWAS CET HS reclassifications', hsFlags],
      ['Pending SONCAP / NAFDAC permits', permitFlags],
      ['Cleared / matched files', cleared]
    ].forEach(([lbl, count]) => {
      const item = el('div', '', 'breakdown-item');
      item.append(el('span', lbl), el('strong', String(count)));
      breakdown.append(item);
    });

    // Overview Table
    const tbody = byId('overviewTableBody');
    tbody.replaceChildren();
    records.forEach((r) => {
      const state = B.computeState(r);
      const diff = Math.abs((r.bill_kg || 0) - (r.packing_kg || 0));
      const tr = document.createElement('tr');
      tr.onclick = () => {
        selectedId = r.id;
        setView('queue');
      };

      const tdId = el('td');
      tdId.append(el('span', r.id));
      tdId.style.fontFamily = 'var(--mono)';
      tdId.style.fontWeight = '600';

      const tdCargo = el('td');
      tdCargo.append(el('strong', r.cargo));
      const sub = el('div', r.importer || 'Unassigned consignee');
      sub.style.fontSize = '12px';
      sub.style.color = 'var(--ink-muted)';
      tdCargo.append(sub);

      const tdPort = el('td', r.port);
      const tdDiff = el('td', diff > 0.01 ? '+' + fmtKg(diff) : 'Matched');
      tdDiff.style.fontFamily = 'var(--mono)';
      tdDiff.style.color = diff > 0.01 ? 'var(--accent)' : 'var(--ok)';

      const tdExp = el('td', fmtUsd(B.computeExposure(r)));
      tdExp.style.fontFamily = 'var(--mono)';

      const tdStatus = el('td');
      tdStatus.append(el('span', state, badgeClass(state)));

      tr.append(tdId, tdCargo, tdPort, tdDiff, tdExp, tdStatus);
      tbody.append(tr);
    });
  }

  function renderQueue() {
    const q = (byId('queueSearch').value || '').trim().toLowerCase();
    const filterVal = byId('queueFilter').value;

    const visible = records.filter((r) => {
      const hay = [r.id, r.cargo, r.port, r.importer, r.form_m, r.bl_number].join(' ').toLowerCase();
      const matchSearch = !q || hay.includes(q);
      const matchFilter = filterVal === 'ALL' || B.computeState(r) === filterVal;
      return matchSearch && matchFilter;
    });

    const current = visible.find((x) => x.id === selectedId) || visible[0] || null;
    selectedId = current?.id || null;

    const list = byId('queueRows');
    list.replaceChildren();
    if (!visible.length) {
      const p = el('p', records.length ? 'No consignments match your search.' : 'No consignments yet. Add your first audit.');
      p.style.fontSize = '13.5px';
      p.style.color = 'var(--ink-muted)';
      list.append(p);
    } else {
      visible.forEach((row) => {
        const st = B.computeState(row);
        const btn = el('button', '', 'record-btn');
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(row.id === selectedId));
        btn.append(el('strong', row.cargo));
        const meta = el('small');
        meta.append(el('span', `${row.id} · ${row.port}`), el('span', st));
        btn.append(meta);
        btn.onclick = () => {
          selectedId = row.id;
          renderQueue();
          if (matchMedia('(max-width: 1100px)').matches) {
            byId('inspectorPanel').scrollIntoView({ behavior: 'smooth' });
          }
        };
        list.append(btn);
      });
    }

    const panel = byId('inspectorPanel');
    panel.replaceChildren();
    if (!current) {
      const box = el('div', '', 'empty-state');
      box.style.border = '0';
      box.style.padding = '36px 12px';
      box.append(
        el('p', 'Audit inspector', 'kicker'),
        el('h2', records.length ? 'No matching shipment' : 'No shipment selected'),
        el('p', records.length ? 'Adjust your filter to inspect another consignment.' : 'Scan a commercial invoice or add your first consignment to begin pre-arrival verification.')
      );
      const btn = el('button', 'New AI audit +', 'btn-primary');
      btn.type = 'button';
      btn.onclick = () => setView('audit');
      box.append(btn);
      panel.append(box);
      return;
    }

    const st = B.computeState(current);
    const diff = Math.abs((current.bill_kg || 0) - (current.packing_kg || 0));

    const head = el('div', '', 'paper-head');
    const headLeft = el('div');
    headLeft.append(
      el('p', `${current.id} · ${current.port}`, 'kicker'),
      el('h2', current.cargo)
    );
    head.append(headLeft, el('span', st, badgeClass(st)));
    panel.append(head);

    // 3-card weight evidence strip
    const ev = el('div', '', 'evidence-grid');
    const ev1 = el('div'); ev1.append(el('span', 'Packing list gross'), el('strong', fmtKg(current.packing_kg)));
    const ev2 = el('div'); ev2.append(el('span', 'Bill of lading gross'), el('strong', fmtKg(current.bill_kg)));
    const ev3 = el('div', '', diff > 0.01 ? 'delta-alert' : 'delta-ok');
    ev3.append(el('span', 'Weight variance'), el('strong', diff > 0.01 ? '+' + fmtKg(diff) : '0 kg · Matched'));
    ev.append(ev1, ev2, ev3);
    panel.append(ev);

    // Customs Ledger
    const ledger = el('dl', '', 'ledger');
    const rows = [
      ['Importer / Consignee', current.importer || 'Not supplied'],
      ['Form M reference', current.form_m || 'Not supplied'],
      ['Bill of lading / AWB', current.bl_number || 'Not supplied'],
      ['FOB / CIF value', `${fmtUsd(current.fob_usd)} / ${fmtUsd(current.cif_usd)}`],
      ['Declared 10-digit HS', current.declared_hs ? `${current.declared_hs} · ${current.duty_before || 0}% duty` : 'Not supplied'],
      ['Reviewed 10-digit HS', current.verified_hs ? `${current.verified_hs} · ${current.duty_after || 0}% duty` : 'Not supplied'],
      ['Permit / regulatory check', current.permit || 'Not supplied'],
      ['Potential duty difference', fmtUsd(B.computeDutyDiff(current))],
      ['Demurrage exposure', `${fmtUsd(B.computeDemurrage(current))} (${current.delay_days || 0} days × ${fmtUsd(current.daily_demurrage)})`],
      ['Total estimated exposure', fmtUsd(B.computeExposure(current))]
    ];
    rows.forEach(([k, v]) => {
      const div = el('div');
      div.append(el('dt', k), el('dd', v));
      ledger.append(div);
    });
    panel.append(ledger);

    // Reviewer Notes
    const noteLabel = el('label', 'Reviewer sign-off note', 'field-label');
    noteLabel.style.marginTop = '22px';
    const textarea = document.createElement('textarea');
    textarea.rows = 3;
    textarea.maxLength = 2000;
    textarea.value = current.note || '';
    noteLabel.append(textarea);
    panel.append(noteLabel);

    // Action Buttons
    const actions = el('div', '', 'ws-actions');
    const toggleReview = el('button', current.reviewed ? 'Reopen review' : 'Mark reviewed', 'btn-primary');
    toggleReview.type = 'button';
    const saveNote = el('button', 'Save note', 'outline');
    saveNote.type = 'button';
    const printBtn = el('button', 'Print PAAR sheet', 'outline');
    printBtn.type = 'button';
    const exportBtn = el('button', 'Export TXT ↓', 'outline');
    exportBtn.type = 'button';

    async function persistPatch(patch, msg) {
      toggleReview.disabled = saveNote.disabled = true;
      try {
        await B.updateShipment(session, isDemo, current.id, patch);
        Object.assign(current, patch);
        renderAll();
        toast(isDemo ? msg + ' (session preview)' : msg);
      } catch (err) {
        toast(err.message);
      } finally {
        toggleReview.disabled = saveNote.disabled = false;
      }
    }

    toggleReview.onclick = () => persistPatch({ note: textarea.value, reviewed: !current.reviewed }, current.reviewed ? 'Reopened shipment review.' : 'Consignment marked reviewed.');
    saveNote.onclick = () => persistPatch({ note: textarea.value }, 'Reviewer note saved.');
    printBtn.onclick = () => window.print();
    exportBtn.onclick = () => exportAuditTxt({ ...current, note: textarea.value });

    actions.append(toggleReview, saveNote, printBtn, exportBtn);

    if (!isDemo) {
      const delBtn = el('button', 'Delete', 'outline');
      delBtn.type = 'button';
      delBtn.style.color = 'var(--accent)';
      delBtn.onclick = async () => {
        if (!confirm(`Delete shipment ${current.id}?`)) return;
        await B.deleteShipment(session, isDemo, current.id);
        records = records.filter((x) => x.id !== current.id);
        selectedId = records[0]?.id || null;
        renderAll();
        toast(`Deleted ${current.id}.`);
      };
      actions.append(delBtn);
    }

    panel.append(actions);
  }

  function renderCompliance() {
    const wrap = byId('complianceWrap');
    wrap.replaceChildren();
    if (!records.length) {
      wrap.append(el('p', 'No shipments recorded yet. Run an AI document audit to populate your ECOWAS CET & permit register.'));
      return;
    }

    const tableWrap = el('div', '', 'table-wrap');
    const table = el('table', '', 'ws-table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    ['Case', 'Cargo', 'Declared HS', 'Reviewed HS', 'Duty Diff', 'Permit / Certificate'].forEach((h) => hr.append(el('th', h)));
    thead.append(hr);

    const tbody = document.createElement('tbody');
    records.forEach((r) => {
      const tr = document.createElement('tr');
      tr.onclick = () => { selectedId = r.id; setView('queue'); };
      const hsMismatch = (r.declared_hs || '').replaceAll('.', '') !== (r.verified_hs || '').replaceAll('.', '');

      const c1 = el('td', r.id); c1.style.fontFamily = 'var(--mono)'; c1.style.fontWeight = '600';
      const c2 = el('td', r.cargo);
      const c3 = el('td', r.declared_hs ? `${r.declared_hs} (${r.duty_before}%)` : '—'); c3.style.fontFamily = 'var(--mono)';
      const c4 = el('td', r.verified_hs ? `${r.verified_hs} (${r.duty_after}%)` : '—'); c4.style.fontFamily = 'var(--mono)';
      if (hsMismatch) c4.style.color = 'var(--ok)';
      const c5 = el('td', fmtUsd(B.computeDutyDiff(r))); c5.style.fontFamily = 'var(--mono)';
      const c6 = el('td', r.permit || 'Not supplied');

      tr.append(c1, c2, c3, c4, c5, c6);
      tbody.append(tr);
    });

    table.append(thead, tbody);
    tableWrap.append(table);
    wrap.append(tableWrap);
  }

  function renderAll() {
    renderBadges();
    renderOverview();
    renderQueue();
    renderCompliance();
  }

  // Event Bindings
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });
  byId('quickNewBtn').onclick = () => setView('audit');
  byId('emptyStartAuditBtn').onclick = () => setView('audit');
  byId('viewAllQueueBtn').onclick = () => setView('queue');
  byId('exportCsvBtn').onclick = exportLedgerCsv;
  byId('complianceCsvBtn').onclick = exportLedgerCsv;
  byId('queueSearch').oninput = renderQueue;
  byId('queueFilter').onchange = renderQueue;

  byId('signOutBtn').onclick = async () => {
    await B.signOut();
    location.assign('login.html');
  };

  // Drag-and-Drop AI Scanner
  const dropzone = byId('dropzone');
  const fileInput = byId('docFileInput');
  const fileLabel = byId('selectedFileLabel');

  function setAttachedFile(file) {
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      toast('File must be 6 MB or smaller.');
      return;
    }
    attachedFile = file;
    fileLabel.textContent = `${file.name} (${Math.round(file.size / 1024)} KB)`;
  }

  dropzone.onclick = () => fileInput.click();
  dropzone.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } };
  dropzone.ondragover = (e) => { e.preventDefault(); dropzone.classList.add('drag'); };
  dropzone.ondragleave = () => dropzone.classList.remove('drag');
  dropzone.ondrop = (e) => {
    e.preventDefault();
    dropzone.classList.remove('drag');
    setAttachedFile(e.dataTransfer.files[0]);
  };
  fileInput.onchange = () => setAttachedFile(fileInput.files[0]);

  byId('runAiScanBtn').onclick = async () => {
    const btn = byId('runAiScanBtn');
    const noteText = byId('aiTextNote').value.trim();
    if (!attachedFile && !noteText) {
      toast('Attach a cargo document or enter clearing notes to extract.');
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Analyzing document...';
    const box = byId('aiResultBox');
    box.hidden = true;

    try {
      const result = await B.analyzeDocument({ file: attachedFile, textNote: noteText });
      const data = result.extracted || {};
      const form = byId('shipmentForm');
      const map = ['cargo', 'port', 'importer', 'form_m', 'bl_number', 'packing_kg', 'bill_kg', 'declared_hs', 'verified_hs', 'fob_usd', 'cif_usd', 'duty_before', 'duty_after', 'delay_days', 'daily_demurrage', 'permit'];
      map.forEach((key) => {
        if (data[key] !== undefined && data[key] !== null && form.elements[key]) {
          form.elements[key].value = data[key];
        }
      });
      if (data.summary && form.elements.note) {
        form.elements.note.value = data.summary;
      }

      const modeLabel = result.mode === 'live_ai' ? `Live Vision AI (${result.model})` : 'Instant Extraction Preview';
      box.className = 'ai-result-box ' + (Math.abs((data.bill_kg || 0) - (data.packing_kg || 0)) > 0.01 ? 'flagged' : '');
      box.replaceChildren(
        el('p', modeLabel, 'kicker'),
        el('p', data.summary || 'Fields extracted into the reconciliation form. Review and click Save & run audit.')
      );
      box.hidden = false;
      toast('Extraction complete — review and save consignment.');
    } catch (err) {
      toast(err.message || 'Could not extract document.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Run AI extraction ↗';
    }
  };

  // Manual / Extracted Consignment Submit
  byId('shipmentForm').onsubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const status = byId('shipmentFormStatus');
    const submitBtn = form.querySelector('button[type="submit"]');
    status.textContent = '';
    submitBtn.disabled = true;

    try {
      const raw = Object.fromEntries(new FormData(form));
      const created = await B.createShipment(session, isDemo, raw);
      records.unshift(created);
      selectedId = created.id;
      form.reset();
      attachedFile = null;
      fileLabel.textContent = 'No file attached';
      byId('aiResultBox').hidden = true;
      setView('queue');
      toast(isDemo ? `Added ${created.id} to sample session.` : `Saved ${created.id} to your workspace.`);
    } catch (err) {
      status.textContent = err.message || 'Could not save shipment.';
    } finally {
      submitBtn.disabled = false;
    }
  };

  // Initialize Synchronously for Fast First Paint
  async function init() {
    try {
      session = await B.getSession();
    } catch {
      session = null;
    }

    if (!session && !forcedDemo) {
      // Allow immediate exploration in sample mode rather than trapping reviewers on a blank screen
      isDemo = true;
    }

    const railStatus = byId('railStatus');
    const railStatusText = byId('railStatusText');
    if (isDemo) {
      byId('railDeskName').textContent = 'Illustrative Sample Desk';
      byId('demoBanner').hidden = false;
      railStatus.classList.add('demo');
      railStatusText.textContent = 'Sample demo';
      byId('createDeskLink').hidden = false;
      byId('signOutBtn').hidden = true;
    } else {
      byId('railDeskName').textContent = `${session.user.company} · ${session.user.email}`;
      byId('demoBanner').hidden = true;
      railStatus.classList.remove('demo');
      railStatusText.textContent = 'Workspace active';
      byId('createDeskLink').hidden = true;
      byId('signOutBtn').hidden = false;
    }

    try {
      records = await B.listShipments(session, isDemo);
    } catch (err) {
      records = [];
      toast(err.message);
    }

    setView(activeView);
  }

  init();
})();
