import 'dotenv/config';
import mongoose from 'mongoose';

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');

try {
  await mongoose.connect(process.env.MONGO_URI);
  const users = await mongoose.connection.collection('users').find({}, { projection: { currency: 1 } }).toArray();
  const expenses = mongoose.connection.collection('expenses');
  let updated = 0;
  for (const user of users) {
    const result = await expenses.updateMany(
      { user: user._id, $or: [{ currency: { $exists: false } }, { currency: null }, { currency: '' }] },
      { $set: { currency: String(user.currency || 'INR').toUpperCase() } },
    );
    updated += result.modifiedCount;
  }
  const orphaned = await expenses.updateMany(
    { $or: [{ currency: { $exists: false } }, { currency: null }, { currency: '' }] },
    { $set: { currency: 'INR' } },
  );
  console.log(`Expense currency migration complete. Updated ${updated + orphaned.modifiedCount} records; orphaned legacy records defaulted to INR.`);
} finally {
  await mongoose.disconnect();
}
