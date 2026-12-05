/**
 * Vercel Serverless Function: /api/sheets
 * Proxies GET and POST requests to Google Apps Script Web App URL stored in GOOGLE_SCRIPT_URL.
 * Keeps the Apps Script URL out of client code and prevents browser CORS preflight issues.
 */

const DEFAULT_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzebrWwFLwsa9pq-gZoql5r1t4uA0ThN4TEovK9Du-Grx8qTW4-nEc9waa_G4vfJqAh/exec';

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const scriptUrl = process.env.GOOGLE_SCRIPT_URL || DEFAULT_SCRIPT_URL;
  if (!scriptUrl) {
    return res.status(200).json({
      ok: false,
      configured: false,
      error: 'GOOGLE_SCRIPT_URL is not set on Vercel'
    });
  }

  try {
    if (req.method === 'GET') {
      const url = new URL(scriptUrl);
      const query = req.query || {};
      Object.keys(query).forEach((key) => {
        const val = query[key];
        if (val !== undefined && val !== null) {
          url.searchParams.set(key, Array.isArray(val) ? val[0] : String(val));
        }
      });

      const upstream = await fetch(url.toString(), {
        method: 'GET',
        redirect: 'follow'
      });
      const text = await upstream.text();
      return res.status(200).setHeader('Content-Type', 'application/json').send(text);
    }

    if (req.method === 'POST') {
      const payload = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
      const upstream = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: payload,
        redirect: 'follow'
      });
      const text = await upstream.text();
      return res.status(200).setHeader('Content-Type', 'application/json').send(text);
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err && err.message ? err.message : 'Failed to connect to Google Sheets backend'
    });
  }
};
