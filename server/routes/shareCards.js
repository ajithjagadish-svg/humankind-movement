// GET /og/<slug>.png: the share card for a published blog post, drawn on the server (see lib/shareCard.js).
// Covers Spanish and French posts too (slugs are unique across languages).
// Used as og:image whenever a post has no card committed in assets/img/og/, so publishing never waits on a manual step.
const express = require('express');
const BlogPost = require('../models/BlogPost');
const { renderShareCard } = require('../lib/shareCard');

const router = express.Router();

router.get('/:slug.png', async (req, res) => {
  try {
    const post = await BlogPost.findOne({ slug: req.params.slug, status: 'published' }).select('slug title categoryLabel').lean();
    if (!post) return res.status(404).type('text').send('Not found');
    const png = await renderShareCard(post);
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(png);
  } catch (err) {
    console.error('share card failed:', err.message);
    res.redirect(302, '/assets/img/ajith-hero.jpg');
  }
});

module.exports = router;
