const mongoose = require('mongoose');

const offerSchema = new mongoose.Schema({
  orderId: String,
  riderId: String,
  status: { type: String, default: 'PENDING' },
  expiresAt: Date
}, { timestamps: true });

// only one open offer per order
offerSchema.index({ orderId: 1 }, { unique: true, partialFilterExpression: { status: 'PENDING' } });

module.exports = mongoose.model('Offer', offerSchema);