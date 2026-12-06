const mongoose = require('mongoose');

const deviceStateSchema = new mongoose.Schema({
  led: {
    type: Boolean,
    default: false
  },
  lcdText: {
    type: String,
    default: 'Weather Station',
    maxlength: 16
  },
  interval: {
    type: Number,
    default: 15
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model('DeviceState', deviceStateSchema);