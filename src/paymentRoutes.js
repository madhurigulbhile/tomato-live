const router = require('express').Router();
const crypto = require('crypto');
const mongoose = require('mongoose');
const Order = require('./Order');
const { fail } = require('./helpers');

// remembers which payment events we already handled
const Payment = mongoose.model('Payment', new mongoose.Schema({ _id: String, orderId: String }));

function validSignature(req) {
  const match = /^t=(\d+),v1=([a-f0-9]{64})$/.exec(req.headers['x-signature'] || '');
  if (!match || !req.rawBody) return false;
  const [, t, sent] = match;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false; // older than 5 minutes

  const expected = crypto.createHmac('sha256', process.env.WEBHOOK_SECRET)
    .update(`${t}.`).update(req.rawBody).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(sent, 'hex'));
}

router.post('/webhook', async (req, res) => {
  if (!validSignature(req)) return fail(res, 401, 'BAD_SIGNATURE', 'Invalid signature');

  const { id, type, data } = req.body || {};
  if (typeof id !== 'string' || type !== 'payment.succeeded')
    return fail(res, 400, 'INVALID_INPUT', 'Wrong event');
  if (await Payment.exists({ _id: id })) return res.json({ received: true, duplicate: true });

  const order = mongoose.isValidObjectId(data?.order_id) && await Order.findById(data.order_id);
  if (!order) return fail(res, 404, 'NOT_FOUND', 'Order not found');
  if (Number(data.amount) !== order.total) return fail(res, 400, 'WRONG_AMOUNT', 'Amount does not match');

  await Order.updateOne({ _id: order._id }, { paid: true });
  await Payment.updateOne({ _id: id }, { orderId: order.id }, { upsert: true });
  res.json({ received: true });
});

module.exports = router;