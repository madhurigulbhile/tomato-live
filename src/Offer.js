const mongoose = require('mongoose');

const offerSchema = new mongoose.Schema({
  orderId: String,
  riderId: String,
  status: { type: String, default: 'PENDING' },
  expiresAt: Date
}, { timestamps: true });

// only one open offer per order
offerSchema.index({ orderId: 1 }, { unique: true, partialFilterExpression: { status: 'PENDING' } });
offerSchema.index({ riderId: 1, status: 1 });
offerSchema.index({ orderId: 1, createdAt: 1 });
module.exports = mongoose.model('Offer', offerSchema);