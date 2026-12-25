const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  customerId: String,
  restaurantId: String,
  riderId: { type: String, default: null },
  items: [{ _id: false, name: String, price: Number, qty: Number }],
  total: Number,
  status: { type: String, default: 'PLACED' },
  paid: { type: Boolean, default: false },
  idempotencyKey: String,
    drop: { lat: Number, lng: Number }
}, { timestamps: true });

// same customer + same key can create only one order
orderSchema.index({ customerId: 1, idempotencyKey: 1 }, { unique: true });

orderSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = String(ret._id);
    delete ret._id;
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.model('Order', orderSchema);