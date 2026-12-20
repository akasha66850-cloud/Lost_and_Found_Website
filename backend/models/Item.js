const mongoose = require('mongoose');

const ItemSchema = new mongoose.Schema({
  itemName: {
    type: String,
    required: [true, 'Item name is required'],
    trim: true,
  },
  description: {
    type: String,
    required: [true, 'Description is required'],
    trim: true,
  },
  type: {
    type: String,
    enum: ['Lost', 'Found'],
    required: [true, 'Type (Lost/Found) is required'],
  },
  location: {
    type: String,
    required: [true, 'Location is required'],
    trim: true,
  },
  date: {
    type: Date,
    required: [true, 'Date is required'],
  },
  contactInfo: {
    type: String,
    required: [true, 'Contact information is required'],
    trim: true,
  },
  image: {
    url: { type: String },
    publicId: { type: String },
  },
  status: {
    type: String,
    enum: ['open', 'claimed', 'returned'],
    default: 'open',
  },
  verificationQuestion: {
    type: String,
    trim: true,
    maxlength: [200, 'Verification question cannot exceed 200 characters'],
  },
  verificationAnswer: {
    type: String,
    trim: true,
    maxlength: [200, 'Verification answer cannot exceed 200 characters'],
    select: false,
  },
  handoverPoint: {
    type: String,
    trim: true,
    maxlength: [100, 'Handover point cannot exceed 100 characters'],
  },
  postedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Text index for relevance-ranked search (name weighted higher than description)
ItemSchema.index(
  { itemName: 'text', description: 'text' },
  { weights: { itemName: 10, description: 5 }, name: 'item_text_search' }
);

// Compound and sort indexes for common filtered list queries
ItemSchema.index({ type: 1, status: 1, createdAt: -1 });
ItemSchema.index({ createdAt: -1 });
ItemSchema.index({ location: 1 });
ItemSchema.index({ postedBy: 1, createdAt: -1 });

module.exports = mongoose.model('Item', ItemSchema);
