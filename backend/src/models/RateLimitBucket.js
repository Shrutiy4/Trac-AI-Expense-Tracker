import mongoose from 'mongoose';

const rateLimitBucketSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  count: { type: Number, required: true, min: 1 },
  resetAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
}, { versionKey: false, autoIndex: false });

rateLimitBucketSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'rate_limit_expiry' });

export default mongoose.models.RateLimitBucket || mongoose.model('RateLimitBucket', rateLimitBucketSchema);
