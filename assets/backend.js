(function () {
  const cfg = window.CLEARPORT_CONFIG || {};
  const LOCAL_USERS_KEY = 'clearport_users_v2';
  const LOCAL_SESSION_KEY = 'clearport_session_v2';
  const LOCAL_DATA_PREFIX = 'clearport_shipments_v2_';

  const SAMPLE_SHIPMENTS = [
    {
      id: 'CP-8849',
      cargo: 'Cold-rolled steel coils (42 coils)',
      port: 'Tin Can Island',
      importer: 'Meridian Steelworks Nigeria Ltd (Sample)',
      form_m: 'MF20260051904',
      bl_number: 'MSCU77291038',
      packing_kg: 81200,
      bill_kg: 84600,
      declared_hs: '7209.25.00.00',
      verified_hs: '7209.17.00.00',
      fob_usd: 196000,
      cif_usd: 212000,
      duty_before: 10,
      duty_after: 5,
      delay_days: 2,
      daily_demurrage: 250,
      permit: 'Mill Certificate MTC-4491 · SONCAP PC required',
      reviewed: false,
      note: 'Carrier B/L gross weight exceeds shipper packing list by 3,400 kg. Request manifest amendment prior to vessel ETA.',
      created_at: '2026-11-28T09:15:00Z'
    },
    {
      id: 'CP-8841',
      cargo: 'High-speed PET bottling line',
      port: 'Apapa',
      importer: 'Kestrel Beverage Bottlers Ltd (Sample)',
      form_m: 'MF20260049182',
      bl_number: 'MAEU94810244',
      packing_kg: 14280,
      bill_kg: 14280,
      declared_hs: '8479.89.00.00',
      verified_hs: '8422.30.00.00',
      fob_usd: 139000,
      cif_usd: 148500,
      duty_before: 20,
      duty_after: 5,
      delay_days: 3,
      daily_demurrage: 275,
      permit: 'SONCAP PC-2026-88219 verified',
      reviewed: false,
      note: 'Generic machinery HS 8479.89 carries 20% duty. Specific bottling machinery heading 8422.30 applies at 5% under ECOWAS CET.',
      created_at: '2026-11-26T14:22:00Z'
    },
    {
      id: 'CP-8854',
      cargo: 'Active pharmaceutical excipients',
      port: 'MMIA Lagos',
      importer: 'Veritas Pharma Distributors Ltd (Sample)',
      form_m: 'MF20260053011',
      bl_number: 'AWB-020-88419204',
      packing_kg: 3420,
      bill_kg: 3480,
      declared_hs: '3912.90.00.00',
      verified_hs: '3912.90.00.00',
      fob_usd: 88000,
      cif_usd: 94200,
      duty_before: 5,
      duty_after: 5,
      delay_days: 1,
      daily_demurrage: 320,
      permit: 'NAFDAC CRIA NP-2026-4412 pending sign-off',
      reviewed: false,
      note: '60 kg AWB tare weight variance flagged. Confirm NAFDAC CRIA release letter before air cargo discharge.',
      created_at: '2026-11-25T11:05:00Z'
    },
    {
      id: 'CP-8837',
      cargo: 'Multistage centrifugal pumps',
      port: 'Onne',
      importer: 'Bayside Energy Equipment Ltd (Sample)',
      form_m: 'MF20260047810',
      bl_number: 'CMAU55190281',
      packing_kg: 42800,
      bill_kg: 42800,
      declared_hs: '8413.70.00.00',
      verified_hs: '8413.70.00.00',
      fob_usd: 305000,
      cif_usd: 310400,
      duty_before: 5,
      duty_after: 5,
      delay_days: 0,
      daily_demurrage: 250,
      permit: 'SONCAP PC-2026-88370 verified',
      reviewed: true,
      note: 'All four cargo documents matched. Cleared internally for PAAR submission.',
      created_at: '2026-11-22T16:40:00Z'
    }
  ];

  let supabaseClient = null;
  function isCloudConfigured() {
    return Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
  }
  function getSupabase() {
    if (!supabaseClient && isCloudConfigured()) {
      supabaseClient = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    }
    return supabaseClient;
  }

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch { /* ignore storage quota errors */ }
  }

  function normalizeRecord(raw) {
    const num = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };
    return {
      id: raw.id || 'CP-' + Math.floor(1000 + Math.random() * 9000),
      cargo: String(raw.cargo || 'Untitled consignment').trim(),
      port: String(raw.port || 'Apapa').trim(),
      importer: String(raw.importer || '').trim(),
      form_m: String(raw.form_m || raw.formM || '').trim(),
      bl_number: String(raw.bl_number || raw.bl || '').trim(),
      packing_kg: num(raw.packing_kg ?? raw.packing),
      bill_kg: num(raw.bill_kg ?? raw.bill),
      declared_hs: String(raw.declared_hs || raw.declared || '').trim(),
      verified_hs: String(raw.verified_hs || raw.verified || raw.declared_hs || raw.declared || '').trim(),
      fob_usd: num(raw.fob_usd ?? raw.fob),
      cif_usd: num(raw.cif_usd ?? raw.cif),
      duty_before: num(raw.duty_before ?? raw.before),
      duty_after: num(raw.duty_after ?? raw.after ?? raw.duty_before ?? raw.before),
      delay_days: num(raw.delay_days ?? raw.days),
      daily_demurrage: num(raw.daily_demurrage ?? raw.daily ?? 250),
      permit: String(raw.permit || '').trim(),
      reviewed: Boolean(raw.reviewed),
      note: String(raw.note || '').trim(),
      created_at: raw.created_at || new Date().toISOString()
    };
  }

  function computeDutyDiff(r) {
    return Math.max(0, (r.cif_usd || 0) * ((r.duty_before || 0) - (r.duty_after || 0)) / 100);
  }
  function computeDemurrage(r) {
    return Math.max(0, (r.daily_demurrage || 0) * (r.delay_days || 0));
  }
  function computeExposure(r) {
    return computeDutyDiff(r) + computeDemurrage(r);
  }
  function computeState(r) {
    if (r.reviewed) return 'Reviewed';
    const weightGap = Math.abs((r.bill_kg || 0) - (r.packing_kg || 0)) > 0.01;
    const hsGap = (r.declared_hs || '').replaceAll('.', '') !== (r.verified_hs || '').replaceAll('.', '');
    const permitPending = /pending|missing|required/i.test(r.permit || '');
    return weightGap || hsGap || permitPending ? 'Needs review' : 'Matched';
  }

  async function signUp({ name, email, company, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(name || '').trim() || cleanEmail.split('@')[0];
    const cleanCompany = String(company || '').trim() || 'Clearing Desk';
    if (!cleanEmail || !password || password.length < 6) {
      throw new Error('Enter a valid work email and a passphrase of at least 6 characters.');
    }

    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb.auth.signUp({
        email: cleanEmail,
        password,
        options: { data: { full_name: cleanName, company: cleanCompany } }
      });
      if (error) throw new Error(error.message);
      return {
        mode: 'cloud',
        user: {
          id: data.user?.id || cleanEmail,
          email: cleanEmail,
          name: cleanName,
          company: cleanCompany
        }
      };
    }

    const users = readJson(LOCAL_USERS_KEY, {});
    if (users[cleanEmail]) {
      throw new Error('An account with this email already exists. Sign in instead.');
    }
    const id = 'usr_' + Date.now();
    users[cleanEmail] = { id, email: cleanEmail, name: cleanName, company: cleanCompany, password };
    writeJson(LOCAL_USERS_KEY, users);
    writeJson(LOCAL_SESSION_KEY, { id, email: cleanEmail, name: cleanName, company: cleanCompany });
    // Strict guarantee: brand-new account starts with an empty shipment workspace.
    writeJson(LOCAL_DATA_PREFIX + id, []);
    return { mode: 'local', user: { id, email: cleanEmail, name: cleanName, company: cleanCompany } };
  }

  async function signIn({ email, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      throw new Error('Enter your work email and passphrase.');
    }

    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb.auth.signInWithPassword({ email: cleanEmail, password });
      if (error) throw new Error(error.message);
      const meta = data.user?.user_metadata || {};
      return {
        mode: 'cloud',
        user: {
          id: data.user.id,
          email: data.user.email,
          name: meta.full_name || cleanEmail.split('@')[0],
          company: meta.company || 'Clearing Desk'
        }
      };
    }

    const users = readJson(LOCAL_USERS_KEY, {});
    const found = users[cleanEmail];
    if (!found || found.password !== password) {
      throw new Error('Invalid email or passphrase. Create a workspace if you are new.');
    }
    const session = { id: found.id, email: found.email, name: found.name, company: found.company };
    writeJson(LOCAL_SESSION_KEY, session);
    return { mode: 'local', user: session };
  }

  async function signOut() {
    const sb = getSupabase();
    if (sb) {
      await sb.auth.signOut();
    }
    localStorage.removeItem(LOCAL_SESSION_KEY);
  }

  async function getSession() {
    const sb = getSupabase();
    if (sb) {
      const { data } = await sb.auth.getSession();
      if (data?.session?.user) {
        const u = data.session.user;
        const meta = u.user_metadata || {};
        return {
          mode: 'cloud',
          user: {
            id: u.id,
            email: u.email,
            name: meta.full_name || u.email.split('@')[0],
            company: meta.company || 'Clearing Desk'
          }
        };
      }
    }
    const localSession = readJson(LOCAL_SESSION_KEY, null);
    if (localSession) {
      return { mode: 'local', user: localSession };
    }
    return null;
  }

  async function listShipments(session, isDemo) {
    if (isDemo) {
      return SAMPLE_SHIPMENTS.map((item) => ({ ...item }));
    }
    if (!session) return [];
    if (session.mode === 'cloud') {
      const sb = getSupabase();
      const { data, error } = await sb
        .from('shipments')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data || []).map(normalizeRecord);
    }
    return readJson(LOCAL_DATA_PREFIX + session.user.id, []).map(normalizeRecord);
  }

  async function createShipment(session, isDemo, payload) {
    const record = normalizeRecord(payload);
    if (isDemo || !session) {
      return record;
    }
    if (session.mode === 'cloud') {
      const sb = getSupabase();
      const { data, error } = await sb
        .from('shipments')
        .insert({ ...record, user_id: session.user.id })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return normalizeRecord(data);
    }
    const existing = readJson(LOCAL_DATA_PREFIX + session.user.id, []);
    existing.unshift(record);
    writeJson(LOCAL_DATA_PREFIX + session.user.id, existing);
    return record;
  }

  async function updateShipment(session, isDemo, id, patch) {
    if (isDemo || !session) return patch;
    if (session.mode === 'cloud') {
      const sb = getSupabase();
      const { error } = await sb
        .from('shipments')
        .update(patch)
        .eq('id', id)
        .eq('user_id', session.user.id);
      if (error) throw new Error(error.message);
      return patch;
    }
    const existing = readJson(LOCAL_DATA_PREFIX + session.user.id, []);
    const idx = existing.findIndex((item) => item.id === id);
    if (idx !== -1) {
      existing[idx] = { ...existing[idx], ...patch };
      writeJson(LOCAL_DATA_PREFIX + session.user.id, existing);
    }
    return patch;
  }

  async function deleteShipment(session, isDemo, id) {
    if (isDemo || !session) return;
    if (session.mode === 'cloud') {
      const sb = getSupabase();
      const { error } = await sb
        .from('shipments')
        .delete()
        .eq('id', id)
        .eq('user_id', session.user.id);
      if (error) throw new Error(error.message);
      return;
    }
    const existing = readJson(LOCAL_DATA_PREFIX + session.user.id, []).filter((item) => item.id !== id);
    writeJson(LOCAL_DATA_PREFIX + session.user.id, existing);
  }

  async function analyzeDocument({ file, textNote }) {
    let base64 = '';
    let mimeType = '';
    if (file) {
      mimeType = file.type || 'image/jpeg';
      base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const str = String(reader.result || '');
          const idx = str.indexOf(',');
          resolve(idx >= 0 ? str.slice(idx + 1) : str);
        };
        reader.onerror = () => reject(new Error('Could not read uploaded file.'));
        reader.readAsDataURL(file);
      });
    }

    const endpoint = cfg.ANALYZE_ENDPOINT || '/api/analyze';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64 || undefined,
          mimeType: mimeType || undefined,
          fileName: file?.name || '',
          textNote: textNote || ''
        })
      });
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        return await res.json();
      }
    } catch {
      // Fallback below when testing locally without Pages Functions runtime
    }

    // Deterministic client-side parser fallback when /api/analyze is not running locally
    const hint = ((file?.name || '') + ' ' + (textNote || '')).toLowerCase();
    const isPharma = /pharma|nafdac|awb|air|mmia|drug|excipient/.test(hint);
    const isMachinery = /bottl|pump|machin|generator|turbine|motor/.test(hint);
    return {
      mode: 'local_preview',
      extracted: isPharma
        ? {
            cargo: 'Pharmaceutical excipients (scanned consignment)',
            port: 'MMIA Lagos',
            importer: 'Uploaded Consignee Desk',
            form_m: 'MF20260061204',
            bl_number: 'AWB-020-90411820',
            packing_kg: 2150,
            bill_kg: 2210,
            declared_hs: '3912.90.00.00',
            verified_hs: '3912.90.00.00',
            fob_usd: 64000,
            cif_usd: 68500,
            duty_before: 5,
            duty_after: 5,
            delay_days: 1,
            daily_demurrage: 300,
            permit: 'NAFDAC CRIA verification required',
            summary: 'Extracted Air Waybill & invoice entries in local preview mode. Connect GEMINI_API_KEY on Cloudflare Pages for live Vision AI OCR.'
          }
        : isMachinery
          ? {
              cargo: 'Industrial packaging & bottling machinery',
              port: 'Apapa',
              importer: 'Uploaded Consignee Desk',
              form_m: 'MF20260060418',
              bl_number: 'MAEU99104218',
              packing_kg: 16400,
              bill_kg: 16400,
              declared_hs: '8479.89.00.00',
              verified_hs: '8422.30.00.00',
              fob_usd: 118000,
              cif_usd: 126500,
              duty_before: 20,
              duty_after: 5,
              delay_days: 2,
              daily_demurrage: 250,
              permit: 'SONCAP PC linkage pending',
              summary: 'Flagged potential ECOWAS CET tariff reclassification (8479.89 → 8422.30) in local preview mode.'
            }
          : {
              cargo: 'Cold-rolled steel sheets (uploaded document)',
              port: 'Tin Can Island',
              importer: 'Uploaded Consignee Desk',
              form_m: 'MF20260058831',
              bl_number: 'MSCU81044219',
              packing_kg: 48200,
              bill_kg: 49950,
              declared_hs: '7209.25.00.00',
              verified_hs: '7209.17.00.00',
              fob_usd: 112000,
              cif_usd: 121400,
              duty_before: 10,
              duty_after: 5,
              delay_days: 2,
              daily_demurrage: 250,
              permit: 'Mill Certificate & SONCAP PC check',
              summary: 'Detected 1,750 kg weight discrepancy and tariff review candidate. Deploy on Cloudflare Pages with GEMINI_API_KEY for live multimodal Vision AI.'
            }
    };
  }

  window.ClearportBackend = {
    SAMPLE_SHIPMENTS,
    isCloudConfigured,
    signUp,
    signIn,
    signOut,
    getSession,
    listShipments,
    createShipment,
    updateShipment,
    deleteShipment,
    analyzeDocument,
    computeDutyDiff,
    computeDemurrage,
    computeExposure,
    computeState
  };
})();
