const Order = require('./Order');
const Offer = require('./Offer');
const User = require('./User');
const { redis, nearbyRiders } = require('./location');

const QUEUE = 'dispatch:queue';
const enqueue = (orderId, delay = 0) => redis.zadd(QUEUE, Date.now() + delay, orderId);

// "reserved" stops orders in the same batch from picking a full rider
async function dispatch(orderId, reserved) {
  const order = await Order.findById(orderId);
  if (!order || order.status !== 'READY' || order.riderId) return redis.zrem(QUEUE, orderId);

  await Offer.updateMany({ orderId, status: 'PENDING', expiresAt: { $lte: new Date() } }, { status: 'EXPIRED' });
  const open = await Offer.findOne({ orderId, status: 'PENDING' });
  if (open) return enqueue(orderId, open.expiresAt - Date.now());

  const shop = await User.findById(order.restaurantId);
  if (shop?.lat == null) return enqueue(orderId, 5000);

  const asked = await Offer.distinct('riderId', { orderId, createdAt: { $gt: new Date(Date.now() - 120000) } });
  const ids = (await nearbyRiders(shop.lat, shop.lng)).filter(id => !asked.includes(id));
  const riders = new Map((await User.find({ _id: { $in: ids } })).map(r => [r.id, r]));
  const pending = await Offer.aggregate([
    { $match: { riderId: { $in: ids }, status: 'PENDING', expiresAt: { $gt: new Date() } } },
    { $group: { _id: '$riderId', n: { $sum: 1 } } }
  ]);
  const waiting = new Map(pending.map(p => [p._id, p.n]));

  const riderId = ids.find(id => {
    const r = riders.get(id);
    return r && r.activeOrders + (waiting.get(id) || 0) + (reserved.get(id) || 0) < r.capacity;
  });
  // orders waiting more than 10 minutes are retried less often
  if (!riderId) return enqueue(orderId, Date.now() - order.createdAt > 600000 ? 30000 : 3000);

  reserved.set(riderId, (reserved.get(riderId) || 0) + 1);
  await Offer.create({ orderId, riderId, expiresAt: new Date(Date.now() + 30000) });
  return enqueue(orderId, 30000);
}

async function worker() {
  try {
    const ids = await redis.zrangebyscore(QUEUE, 0, Date.now(), 'LIMIT', 0, 20);
    const reserved = new Map();
    const results = await Promise.allSettled(ids.map(async id => {
      await enqueue(id, 10000); // if something crashes, it is retried
      await dispatch(id, reserved);
    }));
    results.forEach(r => r.status === 'rejected' && console.error(r.reason.message));
  } catch (err) { console.error(err.message); }
  setTimeout(worker, 200);
}

module.exports = { enqueue, worker };