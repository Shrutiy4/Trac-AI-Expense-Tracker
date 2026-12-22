import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, required: true },
  key: { type: String, required: true },
  type: { type: String, enum: ['SMALL_SPEND', 'CATEGORY_GROWTH', 'RECURRING', 'BUDGET'], required: true },
  message: { type: String, required: true },
  period: { type: String, required: true },
  readAt: { type: Date, default: null },
}, { timestamps: true });
schema.index({ user: 1, key: 1 }, { unique: true });
schema.index({ user: 1, createdAt: -1, _id: -1 });
export default mongoose.model('SpendingNotification', schema);
