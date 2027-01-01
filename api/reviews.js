export default async function handler(req, res) {
  const source = process.env.AVITO_SELLER_URL || '';

  try {
    const response = await fetch(source, {
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'ru-RU,ru;q=0.9',
      },
    });

    const html = await response.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

    return res.status(200).json({
      source,
      status: response.status,
      finalUrl: response.url,
      length: html.length,
      title: titleMatch ? titleMatch[1].trim() : null,
      hasCaptcha: /captcha|firewall|доступ ограничен|подтвердите/i.test(html),
      hasReviewsWord: /отзыв|review/i.test(html),
      preview: html.slice(0, 400),
    });
  } catch (err) {
    return res.status(500).json({
      source,
      error: String(err),
    });
  }
}
