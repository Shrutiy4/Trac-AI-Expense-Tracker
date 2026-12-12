import mongoose from "mongoose"
import dotenv from "dotenv"
import { mongoConnectionOptions } from './mongoOptions.js';

dotenv.config();

const connectDB = async() => {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI must be configured before the API starts.');
    // Production index changes are deployed by reviewed migrations. Avoid
    // surprising collection scans or index builds during API startup.
    await mongoose.connect(process.env.MONGO_URI, mongoConnectionOptions());
    console.log(JSON.stringify({ level: 'info', event: 'mongodb_connected' }));
}

export default connectDB;
