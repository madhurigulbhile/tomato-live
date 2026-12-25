const router = require('express').Router();
const mongoose = require('mongoose');
const Order = require('./Order');
const { snapshot } = require('./orderRoutes');
const { auth, fail } = require('./helpers');

// simple rules to say why an order is waiting
function delayReason(o) {
  if (o.status === 'PLACED') return o.paid ? 'RESTAURANT_NOT_ACCEPTED' : 'PAYMENT_PENDING';
  if (o.status === 'ACCEPTED') return 'FOOD_BEING_PREPARED';
  if (o.status === 'READY') return o.riderId ? 'RIDER_GOING_TO_RESTAURANT' : 'NO_RIDER_YET';
  if (o.status === 'PICKED_UP') return 'ON_THE_WAY';
  return 'NONE';
}

const tools = [{
  type: 'function', function: {
    name: 'get_order_status',
    description: 'Get the real data of this customer order',
    parameters: { type: 'object', properties: {} }
  }
}];

async function groq(messages, tool_choice) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({ model: process.env.GROQ_MODEL, messages, tools, tool_choice }),
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) throw new Error('AI error ' + res.status);
  return (await res.json()).choices[0].message;
}

router.post('/ask', auth('customer'), async (req, res) => {
  const { order_id, question } = req.body || {};
  if (typeof question !== 'string' || !question || question.length > 500 || !mongoose.isValidObjectId(order_id))
    return fail(res, 400, 'INVALID_INPUT', 'order_id and question needed');
  const order = await Order.findById(order_id);
  if (!order || order.customerId !== req.user.id) return fail(res, 404, 'NOT_FOUND', 'Order not found');

  const facts = {
    ...await snapshot(order.id),
    delay_reason: delayReason(order), meaning: {
      PAYMENT_PENDING: 'Payment is not done yet',
      RESTAURANT_NOT_ACCEPTED: 'Restaurant has not accepted the order yet',
      FOOD_BEING_PREPARED: 'Restaurant is preparing the food',
      NO_RIDER_YET: 'Food is ready, we are looking for a rider',
      RIDER_GOING_TO_RESTAURANT: 'Rider is going TO the restaurant and has not picked up the food',
      ON_THE_WAY: 'Rider picked up the food and is coming to the customer',
      NONE: 'Order is delivered or cancelled'
    }[delayReason(order)],
    minutes_since_order: Math.round((Date.now() - order.createdAt) / 60000)
  };
  let answer = `Your order is ${facts.status}. Reason: ${facts.delay_reason}. ETA: ${facts.eta_minutes ?? 'not available'} minutes.`;
  let source = 'fallback';

  try {
    const messages = [
      { role: 'system', content: 'You are food delivery support. Use only the tool data. Never invent a status or time. Reply in 2 short sentences.' },
      { role: 'user', content: question }
    ];
    const first = await groq(messages, { type: 'function', function: { name: 'get_order_status' } });
    messages.push({ role: 'assistant', content: first.content || '', tool_calls: first.tool_calls });
    for (const call of first.tool_calls)
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(facts) });
    const final = await groq(messages, 'auto');
    if (final.content) { answer = final.content; source = 'ai'; }
  } catch (err) { console.error(err.message); }

  res.json({ answer, status: facts.status, delay_reason: facts.delay_reason, source });
});

// for the ops team: how many open orders are waiting, and why
router.get('/delays', auth('admin'), async (req, res) => {
  const open = await Order.find({ status: { $nin: ['DELIVERED', 'CANCELLED'] } });
  const reasons = {};
  for (const o of open) reasons[delayReason(o)] = (reasons[delayReason(o)] || 0) + 1;
  res.json({ reasons });
});

module.exports = router;