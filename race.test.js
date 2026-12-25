const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');

const url = process.env.URL || 'http://localhost:3000/api';

async function call(path, token, body, headers = {}) {
  const res = await fetch(url + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...headers },
    body: body && JSON.stringify(body)
  });
  return { code: res.status, data: await res.json() };
}

test('parallel accepts never give an order twice or cross capacity', async () => {
  // a random place, so riders from old tests are not nearby
  const near = { lat: 10 + Math.random() * 10, lng: 70 + Math.random() * 10 };
  const { data: a } = await call('/eval/actors', '', { riders: 1, restaurants: 1, customers: 1, near, rider_capacity: 2 });
  const [rider, shop, customer] = [a.riders[0], a.restaurants[0], a.customers[0]];

  // make 3 orders READY
  for (let i = 0; i < 3; i++) {
    const { data: order } = await call('/orders', customer.token,
      { restaurant_id: shop.id, items: [{ name: 'Pizza', price: 100, qty: 1 }] },
      { 'Idempotency-Key': crypto.randomUUID() });

    const event = { id: crypto.randomUUID(), type: 'payment.succeeded', data: { order_id: order.id, amount: order.total } };
    const t = Math.floor(Date.now() / 1000);
    const sign = crypto.createHmac('sha256', 'whsec_aiopen_r2_test').update(`${t}.${JSON.stringify(event)}`).digest('hex');
    await call('/payments/webhook', '', event, { 'X-Signature': `t=${t},v1=${sign}` });

    await call(`/orders/${order.id}/status`, shop.token, { status: 'ACCEPTED' });
    await call(`/orders/${order.id}/status`, shop.token, { status: 'READY' });
  }

  await new Promise(r => setTimeout(r, 5000));
  const { data } = await call(`/riders/${rider.id}/offers`, rider.token);
  assert.strictEqual(data.offers.length, 2, 'rider should get only 2 offers');

  // accept every offer 5 times at the same moment
  const tries = data.offers.flatMap(o => Array(5).fill(o.offer_id));
  const results = await Promise.all(tries.map(id => call(`/riders/${rider.id}/offers/${id}/accept`, rider.token, {})));
  assert.strictEqual(results.filter(r => r.code === 200).length, 2, 'only 2 accepts should pass');
});