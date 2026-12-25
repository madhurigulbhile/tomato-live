const router = require('express').Router();
const mongoose = require('mongoose');
const Order = require('./Order');
const User = require('./User');
const { auth, fail } = require('./helpers');
const { enqueue } = require('./dispatch');
const { redis } = require('./location');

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
    const drop = req.body.drop;
    const goodDrop = typeof drop?.lat === 'number' && typeof drop?.lng === 'number';
    const order = await Order.create({ ...same, restaurantId: restaurant_id, items, total, drop: goodDrop ? drop : undefined });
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
// straight-line distance in km
function km(a, b) {
  const rad = d => d * Math.PI / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const minutes = (a, b) => (km(a, b) / 20) * 60; // bike at 20 km/h

async function snapshot(id) {
  const order = await Order.findById(id);
  let rider = null;
  if (order.riderId) {
    const [pos] = await redis.geopos('riders:geo', order.riderId);
    if (pos) rider = { lat: Number(pos[1]), lng: Number(pos[0]) };
  }
  const shop = await User.findById(order.restaurantId);
  const home = order.drop?.lat != null ? order.drop : null;
  const shopToHome = home && shop?.lat != null ? minutes(shop, home) : 10;

  let eta = 15 + shopToHome; // no rider yet
  if (order.status === 'PICKED_UP') eta = rider && home ? minutes(rider, home) : shopToHome;
  else if (rider && shop?.lat != null) eta = minutes(rider, shop) + shopToHome;
  if (order.status === 'DELIVERED') eta = 0;
  if (order.status === 'CANCELLED') eta = null;

  return { order_id: order.id, status: order.status, rider, eta_minutes: eta === null ? null : Math.ceil(eta) };
}

router.get('/:id/track', auth(), async (req, res) => {
  const order = mongoose.isValidObjectId(req.params.id) && await Order.findById(req.params.id);
  if (!order || !isMine(order, req.user)) return fail(res, 404, 'NOT_FOUND', 'Order not found');

  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });

  let timer;
  let closed = false;
  res.on('close', () => { closed = true; clearTimeout(timer); });

  const send = async () => {
    try {
      const data = await snapshot(order.id);
      if (closed) return;
      res.write(`data: ${JSON.stringify(data)}\n\n`);
      if (['DELIVERED', 'CANCELLED'].includes(data.status)) return res.end();
    } catch (err) { console.error(err.message); }
    if (!closed) timer = setTimeout(send, 2000);
  };
  send();
});
router.snapshot = snapshot;
module.exports = router;