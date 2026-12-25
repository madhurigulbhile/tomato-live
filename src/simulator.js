const crypto = require('crypto');
const url = process.env.URL || 'http://localhost:3000/api';

async function call(path, token, body, headers = {}) {
  try {
    const res = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...headers },
      body: body && JSON.stringify(body)
    });
    return { code: res.status, data: await res.json() };
  } catch { return { code: 0, data: {} }; }
}
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const near = { lat: 10 + Math.random() * 10, lng: 70 + Math.random() * 10 };
  const { data: a } = await call('/eval/actors', '', { riders: 100, restaurants: 10, customers: 20, near, rider_capacity: 2 });
  const given = new Map(); // order -> riders who got it
  let delivered = 0, errors = 0;
  const end = Date.now() + 240000;

  async function ride(rider) {
    while (Date.now() < end && delivered < 200) {
      const move = () => Math.random() * 0.002 - 0.001;
      await call(`/riders/${rider.id}/location`, rider.token, { lat: near.lat + move(), lng: near.lng + move() });
      const { data } = await call(`/riders/${rider.id}/offers`, rider.token);
      for (const o of data.offers || []) {
        const res = await call(`/riders/${rider.id}/offers/${o.offer_id}/accept`, rider.token, {});
        if (res.code !== 200) continue;
        given.set(o.order_id, [...(given.get(o.order_id) || []), rider.id]);
        await call(`/orders/${o.order_id}/status`, rider.token, { status: 'PICKED_UP' });
        const done = await call(`/orders/${o.order_id}/status`, rider.token, { status: 'DELIVERED' });
        if (done.code === 200) delivered++;
      }
      await wait(5000);
    }
  }

  async function order(i) {
    const customer = a.customers[i % 20], shop = a.restaurants[i % 10];
    const { data: o } = await call('/orders', customer.token,
      { restaurant_id: shop.id, items: [{ name: 'Pizza', price: 100, qty: 1 }] },
      { 'Idempotency-Key': crypto.randomUUID() });
    if (!o.id) return errors++;
    const event = { id: crypto.randomUUID(), type: 'payment.succeeded', data: { order_id: o.id, amount: o.total } };
    const t = Math.floor(Date.now() / 1000);
    const sign = crypto.createHmac('sha256', 'whsec_aiopen_r2_test').update(`${t}.${JSON.stringify(event)}`).digest('hex');
    await call('/payments/webhook', '', event, { 'X-Signature': `t=${t},v1=${sign}` });
    await call(`/orders/${o.id}/status`, shop.token, { status: 'ACCEPTED' });
    const ready = await call(`/orders/${o.id}/status`, shop.token, { status: 'READY' });
    if (ready.code !== 200) errors++;
  }

  const riding = a.riders.map(ride);
  const start = Date.now();
  for (let i = 0; i < 200; i += 5) await Promise.all([0, 1, 2, 3, 4].map(n => order(i + n)));
  console.log('200 orders sent in', Math.round((Date.now() - start) / 1000), 'seconds');
  await Promise.all(riding);

  const doubles = [...given.values()].filter(r => r.length > 1).length;
  console.log({ assigned: given.size, delivered, doubleAssigned: doubles, errors });
})();