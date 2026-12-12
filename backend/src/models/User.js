// backend/models/User.js
import mongoose from 'mongoose'
import { SUPPORTED_CURRENCIES } from '../utils/currencies.js';

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, trim: true, lowercase: true, minlength: 3, maxlength: 40, match: /^[a-z0-9_]+$/ },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  password: { type: String, required: true, select: false },
  theme: { type: String, default: 'trac' },
  notificationsEnabled: { type: Boolean, default: false },
  currency: { type: String, uppercase: true, enum: SUPPORTED_CURRENCIES, default: 'INR' },
  timeZone: { type: String, trim: true, maxlength: 80, default: null },
  weeklyBudget: { 
    type: Number, 
    default: null, 
    set: v => Math.round(v * 100) / 100  // Ensures 2 decimal places
  },
  weeklyBudgetCurrency: { type: String, uppercase: true, enum: [null, ...SUPPORTED_CURRENCIES], default: null },
  monthlyBudget: { 
    type: Number, 
    default: null, 
    set: v => Math.round(v * 100) / 100  // Ensures 2 decimal places
  },
  monthlyBudgetCurrency: { type: String, uppercase: true, enum: [null, ...SUPPORTED_CURRENCIES], default: null },
  deletionRequestedAt: { type: Date, default: null, select: false },
  ingestionLeases: {
    type: [{ _id: false, token: { type: String, required: true }, expiresAt: { type: Date, required: true } }],
    default: [],
    select: false,
  },
})

userSchema.index({ username: 1 }, { unique: true });
userSchema.index({ email: 1 }, { unique: true });

export default mongoose.model('User', userSchema)
