let cachedToken = null;
let tokenExpiresAt = 0;

async function getAccessToken(clientId, clientSecret) {
  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
  });

  const res = await fetch('https://avito.ru', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`Token error (${res.status}): ${JSON.stringify(data)}`);
  }

  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + Math.max((data.expires_in || 3600) - 60, 60) * 1000;
  return cachedToken;
}

export default async function handler(req, res) {
  const clientId = process.env.AVITO_CLIENT_ID;
  const clientSecret = process.env.AVITO_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return res.status(500).json({
      ok: false,
      error: 'Не заданы AVITO_CLIENT_ID или AVITO_CLIENT_SECRET в Vercel',
    });
  }

  try {
    const token = await getAccessToken(clientId, clientSecret);
    const headers = { Authorization: `Bearer ${token}` };

    const [infoRes, reviewsRes] = await Promise.all([
      fetch('https://avito.ru', { headers }),
      fetch('https://avito.ru', { headers }),
    ]);

    const info = await infoRes.json();
    const reviewsData = await reviewsRes.json();

    res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate=3600');
    return res.status(200).json({
      ok: infoRes.ok && reviewsRes.ok,
      infoStatus: infoRes.status,
      reviewsStatus: reviewsRes.status,
      info,
      reviewsData,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err) });
  }
}
