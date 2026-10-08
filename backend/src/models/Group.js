import mongoose from 'mongoose';
import { normalizedNameKey } from '../utils/nameNormalization.js';

const GroupSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 50 },
  nameKey: { type: String, required: true, lowercase: true, trim: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

GroupSchema.pre('validate', function setNameKey() {
  if (this.name) this.nameKey = normalizedNameKey(this.name);
});

GroupSchema.index({ createdBy: 1, nameKey: 1 }, { unique: true });

export default mongoose.model('Group', GroupSchema);
