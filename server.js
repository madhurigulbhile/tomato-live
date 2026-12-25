require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const { fail } = require('./src/helpers');

const app = express();
// we keep the raw body to check the payment signature later
app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf; } }));
app.get('/', (req, res) => res.json({ app: 'Tomato Live', status: 'running', docs: '/docs' }));
app.get('/health', (req, res) => res.json({ ok: true }));
const rateLimit = require('express-rate-limit');
const limit = () => rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 10,           // 10 requests per IP
  handler: (req, res) => fail(res, 429, 'TOO_MANY_REQUESTS', 'Try again in a minute')
});
app.set('trust proxy', 3); // Render sits in front of our app
app.use('/api/auth/login', limit());
app.use('/api/support/ask', limit());
app.use('/api/auth', require('./src/authRoutes'));
app.use('/api/eval', require('./src/evalRoutes'));
app.use('/api/orders', require('./src/orderRoutes'));
app.use('/api/payments', require('./src/paymentRoutes'));
app.use('/api/riders', require('./src/riderRoutes'));
app.use('/api/support', require('./src/supportRoutes'));

const swagger = require('swagger-ui-express');
app.use('/docs', swagger.serve, swagger.setup(require('./src/docs')));

app.use((req, res) => fail(res, 404, 'NOT_FOUND', 'Route not found'));
app.use((err, req, res, next) => {
  console.error(err);
  fail(res, err.status || 500, 'ERROR', err.status ? err.message : 'Server error');
});

mongoose.connect(process.env.MONGO_URI).then(async () => {
    if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const password = await require('bcryptjs').hash(process.env.ADMIN_PASSWORD, 10);
    await require('./src/User').updateOne(
      { email: process.env.ADMIN_EMAIL }, { role: 'admin', password }, { upsert: true });
  }
    require('./src/dispatch').worker();
  app.listen(process.env.PORT || 3000, () => console.log('Server running'));
});