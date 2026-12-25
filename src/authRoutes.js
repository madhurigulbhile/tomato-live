const router = require('express').Router();
const bcrypt = require('bcryptjs');
const User = require('./User');
const { fail, makeToken } = require('./helpers');

router.post('/register', async (req, res) => {
  const { email, password, role } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || password.length < 6)
    return fail(res, 400, 'INVALID_INPUT', 'Email and password (6+ letters) needed');
  if (!['customer', 'restaurant', 'rider'].includes(role))
    return fail(res, 400, 'INVALID_INPUT', 'Wrong role');
  if (await User.findOne({ email }))
    return fail(res, 409, 'EMAIL_TAKEN', 'Email already used');

    const user = await User.create({ email, role, lat: req.body.lat, lng: req.body.lng, password: await bcrypt.hash(password, 10) });
  res.status(201).json({ id: user.id, token: makeToken(user) });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string')
    return fail(res, 400, 'INVALID_INPUT', 'Email and password needed');

  const user = await User.findOne({ email });
  if (!user || !user.password || !(await bcrypt.compare(password, user.password)))
    return fail(res, 401, 'BAD_LOGIN', 'Wrong email or password');
  res.json({ id: user.id, token: makeToken(user) });
});

module.exports = router;