const PREFERRED_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash-lite'
];

const SYSTEM_PROMPT = `You are Clearport's AI Pre-Arrival Customs & Cargo Document Auditor for Nigerian maritime and air freight (Apapa, Tin Can Island, Onne, MMIA Lagos).
Extract shipment details from the uploaded commercial invoice, packing list, bill of lading, Form M, or user notes and return ONLY valid JSON with these exact keys:
{
  "cargo": string,
  "port": string (e.g. "Tin Can Island", "Apapa", "Onne", "MMIA Lagos"),
  "importer": string,
  "form_m": string,
  "bl_number": string,
  "packing_kg": number,
  "bill_kg": number,
  "declared_hs": string (10-digit ECOWAS CET format like "7209.25.00.00"),
  "verified_hs": string (10-digit ECOWAS CET code after review),
  "fob_usd": number,
  "cif_usd": number,
  "duty_before": number (percentage, e.g. 10),
  "duty_after": number (percentage, e.g. 5),
  "delay_days": number,
  "daily_demurrage": number,
  "permit": string (SONCAP / NAFDAC / Mill Certificate status),
  "summary": string (concise 1-2 sentence audit finding)
}
Return raw JSON only. No markdown fences.`;

async function callGemini(apiKey, model, parts) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: 'application/json'
      }
    })
  });
  return res;
}

async function discoverFallbackModels(apiKey) {
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /flash/i.test(m.name || ''))
      .map((m) => m.name.replace(/^models\//, ''))
      .slice(0, 4);
  } catch {
    return [];
  }
}

export async function onRequestPost(context) {
  const cors = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*'
  };

  try {
    const body = await context.request.json();
    const apiKey = context.env?.GEMINI_API_KEY;

    if (!apiKey) {
      return new Response(JSON.stringify({
        mode: 'no_api_key',
        error: 'GEMINI_API_KEY is not configured in Cloudflare Pages environment variables.'
      }), { status: 200, headers: cors });
    }

    const parts = [{ text: SYSTEM_PROMPT }];
    if (body.textNote) {
      parts.push({ text: `Additional clearing desk notes:\n${String(body.textNote).slice(0, 4000)}` });
    }
    if (body.fileName) {
      parts.push({ text: `Uploaded filename: ${String(body.fileName).slice(0, 200)}` });
    }
    if (body.imageBase64 && body.mimeType) {
      parts.push({
        inlineData: {
          mimeType: body.mimeType,
          data: body.imageBase64
        }
      });
    } else if (!body.textNote) {
      return new Response(JSON.stringify({ error: 'Attach a cargo document image/PDF or enter text notes to audit.' }), { status: 400, headers: cors });
    }

    let modelsToTry = [...PREFERRED_MODELS];
    let lastError = '';
    for (let i = 0; i < modelsToTry.length; i++) {
      const model = modelsToTry[i];
      const res = await callGemini(apiKey, model, parts);
      if (res.ok) {
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const extracted = JSON.parse(cleaned);
        return new Response(JSON.stringify({
          mode: 'live_ai',
          model,
          extracted
        }), { status: 200, headers: cors });
      }
      lastError = `${model}: HTTP ${res.status}`;
      if (i === PREFERRED_MODELS.length - 1) {
        const discovered = await discoverFallbackModels(apiKey);
        for (const d of discovered) {
          if (!modelsToTry.includes(d)) modelsToTry.push(d);
        }
      }
    }

    return new Response(JSON.stringify({
      mode: 'ai_unavailable',
      error: `AI extraction failed (${lastError}).`
    }), { status: 502, headers: cors });
  } catch (err) {
    return new Response(JSON.stringify({
      error: err?.message || 'Unexpected error during document analysis.'
    }), { status: 500, headers: cors });
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}
