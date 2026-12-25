const router = require('express').Router();
const mongoose = require('mongoose');
const Order = require('./Order');
const User = require('./User');
const { auth, fail } = require('./helpers');
const { enqueue } = require('./dispatch');

// who can move an order from which status to which
const RULES = {
  PLACED: { ACCEPTED: ['restaurant'], CANCELLED: ['customer', 'restaurant'] },
  ACCEPTED: { READY: ['restaurant'], CANCELLED: ['restaurant'] },
  READY: { PICKED_UP: ['rider'] },
  PICKED_UP: { DELIVERED: ['rider'] }
};

const isMine = (order, user) =>
  user.role === 'admin' ||
  [order.customerId, order.restaurantId, order.riderId].includes(user.id);

router.post('/', auth('customer'), async (req, res) => {
  const key = req.headers['idempotency-key'];
  if (!key) return fail(res, 400, 'INVALID_INPUT', 'Idempotency-Key header needed');

  const same = { customerId: req.user.id, idempotencyKey: key };
  const old = await Order.findOne(same);
  if (old) return res.json(old);

  const { restaurant_id, items } = req.body || {};
  const goodItems = Array.isArray(items) && items.length > 0 &&
    items.every(i => i && i.price > 0 && Number.isInteger(i.qty) && i.qty > 0);
  if (!goodItems || !mongoose.isValidObjectId(restaurant_id) ||
      !(await User.exists({ _id: restaurant_id, role: 'restaurant' })))
    return fail(res, 400, 'INVALID_INPUT', 'Valid restaurant_id and items needed');

  const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  try {
    const order = await Order.create({ ...same, restaurantId: restaurant_id, items, total });
    res.status(201).json(order);
  } catch (err) {
    // two same requests came together
    if (err.code === 11000) return res.json(await Order.findOne(same));
    throw err;
  }
});

router.get('/:id', auth(), async (req, res) => {
  const order = mongoose.isValidObjectId(req.params.id) && await Order.findById(req.params.id);
  if (!order || !isMine(order, req.user)) return fail(res, 404, 'NOT_FOUND', 'Order not found');
  res.json(order);
});

router.post('/:id/status', auth(), async (req, res) => {
  const order = mongoose.isValidObjectId(req.params.id) && await Order.findById(req.params.id);
  if (!order || !isMine(order, req.user)) return fail(res, 404, 'NOT_FOUND', 'Order not found');

  const next = req.body?.status;
  const roles = RULES[order.status]?.[next];
  if (!roles) return fail(res, 409, 'ILLEGAL_TRANSITION', `Cannot go from ${order.status} to ${next}`);
  if (!roles.includes(req.user.role)) return fail(res, 403, 'FORBIDDEN', 'Not allowed for your role');
  if (next === 'ACCEPTED' && !order.paid) return fail(res, 409, 'NOT_PAID', 'Payment not done');

  // change only if nobody else changed it in between
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    { status: next },
    { returnDocument: 'after' }
  );
  if (!updated) return fail(res, 409, 'CONFLICT', 'Order changed, try again');
    if (next === 'READY') await enqueue(updated.id);
  if (next === 'DELIVERED') await User.updateOne({ _id: updated.riderId }, { $inc: { activeOrders: -1 } });
  res.json(updated);
});

module.exports = router;