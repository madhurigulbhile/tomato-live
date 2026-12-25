const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: { type: String, unique: true, required: true },
  password: String,
  role: { type: String, enum: ['customer', 'restaurant', 'rider', 'admin'], required: true },
  capacity: { type: Number, default: 2 },
    lat: Number,
  lng: Number,
    activeOrders: { type: Number, default: 0 }
});

module.exports = mongoose.model('User', userSchema);