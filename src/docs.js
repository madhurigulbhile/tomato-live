const api = (summary, body, extra = []) => ({
  summary,
  security: [{ token: [] }],
  parameters: extra,
  requestBody: body && { content: { 'application/json': { example: body } } },
  responses: {
    200: { description: 'Success' }, 201: { description: 'Created' }, 400: { description: 'Invalid input' },
    401: { description: 'Not logged in' }, 403: { description: 'Not allowed' },
    404: { description: 'Not found' }, 409: { description: 'Conflict' }
  }
});
const p = name => ({ name, in: 'path', required: true, schema: { type: 'string' } });
const h = name => ({ name, in: 'header', required: true, schema: { type: 'string' } });

module.exports = {
  openapi: '3.0.0',
  info: { title: 'Tomato Live API', version: '1.0.0' },
  components: { securitySchemes: { token: { type: 'http', scheme: 'bearer' } } },
  paths: {
    '/api/auth/register': { post: api('Register', { email: 'a@test.com', password: 'secret1', role: 'customer' }) },
    '/api/auth/login': { post: api('Login', { email: 'a@test.com', password: 'secret1' }) },
    '/api/eval/actors': { post: api('Create test users', { riders: 1, restaurants: 1, customers: 1, near: { lat: 19.07, lng: 72.87 }, rider_capacity: 2 }) },
    '/api/orders': { post: api('Create order', { restaurant_id: 'ID', items: [{ name: 'Pizza', price: 200, qty: 2 }], drop: { lat: 19.08, lng: 72.88 } }, [h('Idempotency-Key')]) },
    '/api/orders/{id}': { get: api('Get order', null, [p('id')]) },
    '/api/orders/{id}/status': { post: api('Change status', { status: 'READY' }, [p('id')]) },
    '/api/orders/{id}/track': { get: api('Live tracking (SSE)', null, [p('id')]) },
    '/api/riders/{id}/location': { post: api('Rider location', { lat: 19.07, lng: 72.87 }, [p('id')]) },
    '/api/riders/{id}/offers': { get: api('Rider offers', null, [p('id')]) },
    '/api/riders/{id}/offers/{offerId}/accept': { post: api('Accept offer', null, [p('id'), p('offerId')]) },
    '/api/payments/webhook': { post: api('Payment webhook', { id: 'evt_1', type: 'payment.succeeded', data: { order_id: 'ID', amount: 400 } }, [h('X-Signature')]) },
    '/api/support/ask': { post: api('AI support', { order_id: 'ID', question: 'Where is my order?' }) },
    '/api/support/delays': { get: api('Delay reasons (admin)') }
  }
};