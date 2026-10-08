import mongoose from "mongoose"
import dotenv from "dotenv"
import RateLimitBucket from '../models/RateLimitBucket.js';

dotenv.config();

const connectDB = async() => {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI must be configured before the API starts.');
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
    await RateLimitBucket.createIndexes();
    console.log(JSON.stringify({ level: 'info', event: 'mongodb_connected' }));
}

export default connectDB;
