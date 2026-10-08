import 'dotenv/config';
import mongoose from 'mongoose';

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
try {
  await mongoose.connect(process.env.MONGO_URI);
  const users = mongoose.connection.collection('users');
  const usernames = await users.aggregate([
    { $group: { _id: { $toLower: { $trim: { input: '$username' } } }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } }, { $limit: 20 },
  ]).toArray();
  const emails = await users.aggregate([
    { $group: { _id: { $toLower: { $trim: { input: '$email' } } }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } }, { $limit: 20 },
  ]).toArray();
  if (usernames.length || emails.length) throw new Error(`Resolve duplicate identities first. Username conflicts: ${usernames.map((row) => row._id).join(', ')}. Email conflicts: ${emails.map((row) => row._id).join(', ')}`);
  await users.updateMany({}, [{ $set: { username: { $toLower: { $trim: { input: '$username' } } }, email: { $toLower: { $trim: { input: '$email' } } } } }]);
  await users.createIndex({ username: 1 }, { unique: true, name: 'username_1' });
  await users.createIndex({ email: 1 }, { unique: true, name: 'email_1' });
  console.log('User identity migration complete.');
} finally { await mongoose.disconnect(); }
