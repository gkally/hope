const express = require('express');
const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const r = await fetch('https://gnews.io/api/v4/top-headlines?category=general&lang=en&country=ng&max=10&apikey=demo');
    if (!r.ok) throw new Error('upstream');
    const data = await r.json();
    res.json({
      articles: (data.articles || []).map(a => ({
        title: a.title,
        description: a.description,
        url: a.url,
        source: (a.source && a.source.name) || 'News',
        publishedAt: a.publishedAt,
        urlToImage: a.image
      }))
    });
  } catch (e) {
    res.status(502).json({ error: 'News temporarily unavailable.', articles: [] });
  }
});

module.exports = router;
