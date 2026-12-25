require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const { fail } = require('./src/helpers');

const app = express();
// we keep the raw body to check the payment signature later
app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf; } }));

app.get('/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', require('./src/authRoutes'));
app.use('/api/eval', require('./src/evalRoutes'));
app.use('/api/orders', require('./src/orderRoutes'));
app.use('/api/payments', require('./src/paymentRoutes'));
app.use('/api/riders', require('./src/riderRoutes'));

app.use((req, res) => fail(res, 404, 'NOT_FOUND', 'Route not found'));
app.use((err, req, res, next) => {
  console.error(err);
  fail(res, err.status || 500, 'ERROR', err.status ? err.message : 'Server error');
});

mongoose.connect(process.env.MONGO_URI).then(() => {
    require('./src/dispatch').worker();
  app.listen(process.env.PORT || 3000, () => console.log('Server running'));
});