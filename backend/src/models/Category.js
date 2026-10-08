import mongoose from 'mongoose';
import { normalizedNameKey } from '../utils/nameNormalization.js';

const categorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 50 },
  nameKey: { type: String, required: true, lowercase: true, trim: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

categorySchema.pre('validate', function setNameKey() {
  if (this.name) this.nameKey = normalizedNameKey(this.name);
});

categorySchema.index({ createdBy: 1, nameKey: 1 }, { unique: true });
export default mongoose.model('Category', categorySchema);
