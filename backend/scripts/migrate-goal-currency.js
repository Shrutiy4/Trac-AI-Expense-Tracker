import 'dotenv/config';
import mongoose from 'mongoose';

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
try {
  await mongoose.connect(process.env.MONGO_URI);
  const users = await mongoose.connection.collection('users').find({}, { projection: { currency: 1 } }).toArray();
  const goals = mongoose.connection.collection('goals');
  let updated = 0;
  for (const user of users) {
    const result = await goals.updateMany({ user: user._id, $or: [{ currency: { $exists: false } }, { currency: null }, { currency: '' }] }, { $set: { currency: String(user.currency || 'INR').toUpperCase() } });
    updated += result.modifiedCount;
  }
  console.log(`Goal currency migration complete. Updated ${updated} legacy goals.`);
} finally { await mongoose.disconnect(); }
