const router = require('express').Router();
const mongoose = require('mongoose');
const Offer = require('./Offer');
const Order = require('./Order');
const User = require('./User');
const { auth, fail } = require('./helpers');
const { saveLocation } = require('./location');
const { enqueue } = require('./dispatch');

// every route here is only for the rider's own account
const ownRider = [auth('rider'), (req, res, next) =>
  req.params.id === req.user.id ? next() : fail(res, 403, 'FORBIDDEN', 'Not your account')];

router.post('/:id/location', ownRider, async (req, res) => {
  const { lat, lng } = req.body || {};
  if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 85 || Math.abs(lng) > 180)
    return fail(res, 400, 'INVALID_INPUT', 'Valid lat and lng needed');
  await saveLocation(req.user.id, lat, lng);
  res.json({ ok: true });
});

router.get('/:id/offers', ownRider, async (req, res) => {
  const offers = await Offer.find({ riderId: req.user.id, status: 'PENDING', expiresAt: { $gt: new Date() } });
  res.json({ offers: offers.map(o => ({ offer_id: o.id, order_id: o.orderId })) });
});

router.post('/:id/offers/:offerId/accept', ownRider, async (req, res) => {
  const { id, offerId } = req.params;

  // 1. take the offer (fails if late or already used)
  const offer = mongoose.isValidObjectId(offerId) && await Offer.findOneAndUpdate(
    { _id: offerId, riderId: id, status: 'PENDING', expiresAt: { $gt: new Date() } },
    { status: 'ACCEPTED' });
  if (!offer) return fail(res, 409, 'OFFER_EXPIRED', 'Offer is not available');

  // 2. take one space in the rider's bag
  const space = await User.findOneAndUpdate(
    { _id: id, $expr: { $lt: ['$activeOrders', '$capacity'] } },
    { $inc: { activeOrders: 1 } });
  // 3. give the order, only if it has no rider
  const order = space && await Order.findOneAndUpdate(
    { _id: offer.orderId, status: 'READY', riderId: null },
    { riderId: id }, { returnDocument: 'after' });

  if (!order) {
    if (space) await User.updateOne({ _id: id }, { $inc: { activeOrders: -1 } });
    await Offer.updateOne({ _id: offerId }, { status: 'EXPIRED' });
    await enqueue(offer.orderId);
    return fail(res, 409, 'NOT_AVAILABLE', 'Cannot take this order');
  }
  res.json(order);
});

module.exports = router;