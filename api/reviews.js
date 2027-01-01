const API_BASE = `https://${['api', 'avito', 'ru'].join('.')}`;
const PUBLIC_PROFILE_URL = `https://${['www', 'avito', 'ru'].join('.')}/brands/i143155293/reviews`;

let cachedToken = null;
let tokenExpiresAt = 0;

async function readJsonSafe(res, label) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label} returned non-JSON (${res.status}): ${text.slice(0, 180)}`);
  }
}

async function getAccessToken(clientId, clientSecret) {
  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
  });

  const res = await fetch(`${API_BASE}/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  const data = await readJsonSafe(res, 'token');
  if (!res.ok || !data.access_token) {
    throw new Error(`Token error (${res.status}): ${JSON.stringify(data)}`);
  }

  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + Math.max((data.expires_in || 3600) - 60, 60) * 1000;
  return cachedToken;
}

function pickImageUrl(sizes = []) {
  const preferred = ['640x480', '1280x960', '256x192', '180x135'];
  for (const target of preferred) {
    const found = sizes.find((s) => s.size === target && s.url);
    if (found) return found.url;
  }
  return sizes[0]?.url || null;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const clientId = (process.env.AVITO_CLIENT_ID || '').trim();
  const clientSecret = (process.env.AVITO_CLIENT_SECRET || '').trim();

  if (!clientId || !clientSecret) {
    return res.status(500).json({
      ok: false,
      error: 'Не заданы AVITO_CLIENT_ID или AVITO_CLIENT_SECRET в Vercel',
    });
  }

  const limit = Math.min(Math.max(Number(req.query.limit) || 12, 1), 50);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  try {
    const token = await getAccessToken(clientId, clientSecret);
    const headers = { Authorization: `Bearer ${token}` };

    const [infoRes, reviewsRes] = await Promise.all([
      fetch(`${API_BASE}/ratings/v1/info`, { headers }),
      fetch(`${API_BASE}/ratings/v1/reviews?offset=${offset}&limit=${limit}`, { headers }),
    ]);

    const [info, reviewsData] = await Promise.all([
      readJsonSafe(infoRes, 'info'),
      readJsonSafe(reviewsRes, 'reviews'),
    ]);

    const rawReviews = Array.isArray(reviewsData?.reviews) ? reviewsData.reviews : [];
    const reviews = rawReviews
      .filter((r) => r.stage === 'done')
      .map((r) => ({
        id: r.id,
        author: r.sender?.name || 'Покупатель',
        score: r.score || 5,
        text: r.text || '',
        itemTitle: r.item?.title || '',
        createdAt: r.createdAt ? r.createdAt * 1000 : null,
        images: (r.images || []).map((img) => pickImageUrl(img.sizes)).filter(Boolean),
      }));

    res.setHeader('Cache-Control', 's-maxage=172800, stale-while-revalidate=3600');
    return res.status(200).json({
      ok: true,
      profileUrl: PUBLIC_PROFILE_URL,
      rating: info?.rating?.score ?? 5,
      reviewsCount: info?.rating?.reviewsCount ?? reviewsData?.total ?? reviews.length,
      total: reviewsData?.total ?? reviews.length,
      reviews,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err) });
  }
}
