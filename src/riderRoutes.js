const router = require('express').Router();
const { auth, fail } = require('./helpers');
const { saveLocation } = require('./location');

router.post('/:id/location', auth('rider'), async (req, res) => {
  if (req.params.id !== req.user.id) return fail(res, 403, 'FORBIDDEN', 'Not your account');
  const { lat, lng } = req.body || {};
  if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 85 || Math.abs(lng) > 180)
    return fail(res, 400, 'INVALID_INPUT', 'Valid lat and lng needed');

  await saveLocation(req.user.id, lat, lng);
  res.json({ ok: true });
});

module.exports = router;