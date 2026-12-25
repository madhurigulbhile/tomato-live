const Order = require('./Order');
const Offer = require('./Offer');
const User = require('./User');
const { redis, nearbyRiders } = require('./location');

const QUEUE = 'dispatch:queue';
const enqueue = (orderId, delay = 0) => redis.zadd(QUEUE, Date.now() + delay, orderId);

async function dispatch(orderId) {
  const order = await Order.findById(orderId);
  if (!order || order.status !== 'READY' || order.riderId) return redis.zrem(QUEUE, orderId);

  await Offer.updateMany({ orderId, status: 'PENDING', expiresAt: { $lte: new Date() } }, { status: 'EXPIRED' });
  const open = await Offer.findOne({ orderId, status: 'PENDING' });
  if (open) return enqueue(orderId, open.expiresAt - Date.now());

  const shop = await User.findById(order.restaurantId);
  if (shop?.lat == null) return enqueue(orderId, 5000);

  // do not repeat riders asked in the last 2 minutes
  const asked = await Offer.distinct('riderId', { orderId, createdAt: { $gt: new Date(Date.now() - 120000) } });

  for (const riderId of await nearbyRiders(shop.lat, shop.lng)) {
    if (asked.includes(riderId)) continue;
    const rider = await User.findById(riderId);
    if (!rider) continue;
    const waiting = await Offer.countDocuments({ riderId, status: 'PENDING', expiresAt: { $gt: new Date() } });
    if (rider.activeOrders + waiting >= rider.capacity) continue;

    await Offer.create({ orderId, riderId, expiresAt: new Date(Date.now() + 30000) });
    return enqueue(orderId, 30000);
  }
  return enqueue(orderId, 3000); // nobody free, try again
}

async function worker() {
  try {
    const ids = await redis.zrangebyscore(QUEUE, 0, Date.now(), 'LIMIT', 0, 20);
    for (const id of ids) {
      await enqueue(id, 10000); // if something crashes, it is retried
      await dispatch(id);
    }
  } catch (err) { console.error(err.message); }
  setTimeout(worker, 500);
}

module.exports = { enqueue, worker };