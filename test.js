const url = process.env.URL || 'http://localhost:3000/api';
const post = async (path, body, headers = {}) => {
  const res = await fetch(url + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
  return [res.status, await res.json()];
};

(async () => {
  const [, actors] = await post('/eval/actors', { riders: 1, restaurants: 1, customers: 1, near: { lat: 19.07, lng: 72.87 } });
  const headers = { Authorization: `Bearer ${actors.customers[0].token}`, 'Idempotency-Key': 'abc1' };
  const order = { restaurant_id: actors.restaurants[0].id, items: [{ name: 'Pizza', price: 200, qty: 2 }] };

  console.log(await post('/orders', order, headers)); // expect 201
  console.log(await post('/orders', order, headers)); // expect 200, same id
  const [, saved] = await post('/orders', order, headers);
  const event = { id: 'evt_' + Date.now(), type: 'payment.succeeded', data: { order_id: saved.id, amount: saved.total } };
  const t = Math.floor(Date.now() / 1000);
  const sign = require('crypto').createHmac('sha256', 'whsec_aiopen_r2_test')
    .update(`${t}.${JSON.stringify(event)}`).digest('hex');
  const signed = { 'X-Signature': `t=${t},v1=${sign}` };

  console.log(await post('/payments/webhook', event, signed)); // received
  console.log(await post('/payments/webhook', event, signed)); // duplicate
  console.log(await post(`/orders/${saved.id}/status`, { status: 'ACCEPTED' },
    { Authorization: `Bearer ${actors.restaurants[0].token}` })); // ACCEPTED
  const rider = actors.riders[0];
  console.log(await post(`/riders/${rider.id}/location`, { lat: 19.07, lng: 72.87 },
    { Authorization: `Bearer ${rider.token}` })); // expect 200, ok: true
  const shop = { Authorization: `Bearer ${actors.restaurants[0].token}` };
  console.log((await post(`/orders/${saved.id}/status`, { status: 'READY' }, shop))[0]);
  await new Promise(r => setTimeout(r, 3000));

  const bike = { Authorization: `Bearer ${rider.token}` };
  const res = await fetch(`${url}/riders/${rider.id}/offers`, { headers: bike });
  const data = await res.json();
  console.log(res.status, data);
  const offers = data.offers || [];
  console.log(offers);
  const accept = `/riders/${rider.id}/offers/${offers[0]?.offer_id}/accept`;
  console.log((await post(accept, {}, bike))[0]); // expect 200
  console.log((await post(accept, {}, bike))[0]); // expect 409
  const track = await fetch(`${url}/orders/${saved.id}/track`, { headers: { Authorization: headers.Authorization } });
  const reader = track.body.getReader();
  console.log(new TextDecoder().decode((await reader.read()).value));
  await reader.cancel();
  console.log(await post('/support/ask', { order_id: saved.id, question: 'Where is my order?' },
    { Authorization: headers.Authorization }));
})();