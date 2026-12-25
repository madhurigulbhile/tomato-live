const router = require('express').Router();
const crypto = require('crypto');
const User = require('./User');
const { makeToken, fail } = require('./helpers');

router.post('/actors', async (req, res) => {
  if (process.env.ENABLE_EVAL !== 'true') return fail(res, 404, 'NOT_FOUND', 'Not found');
  const body = req.body || {};

  const make = async (role, count) => {
    const list = [];
    for (let i = 0; i < (Number(count) || 0); i++) {
      const user = await User.create({
        email: `${role}-${crypto.randomUUID()}@test.com`,
        role,
        capacity: body.rider_capacity || 2
      });
      const item = { id: user.id, token: makeToken(user) };
      if (role === 'rider') item.capacity = user.capacity;
      list.push(item);
    }
    return list;
  };

  res.json({
    riders: await make('rider', body.riders),
    restaurants: await make('restaurant', body.restaurants),
    customers: await make('customer', body.customers)
  });
});

module.exports = router;