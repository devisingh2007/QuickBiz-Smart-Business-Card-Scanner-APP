import mongoose from 'mongoose';

const LOCAL_DEV_URI = 'mongodb://127.0.0.1:27017/quickbiz';

export const connectDB = async (): Promise<void> => {
  const isProd = process.env.NODE_ENV === 'production';
  const connUri = process.env.MONGODB_URI || (isProd ? undefined : LOCAL_DEV_URI);

  if (!connUri) {
    console.error('MONGODB_URI is required when NODE_ENV=production. Exiting.');
    process.exit(1);
  }

  if (!process.env.MONGODB_URI) {
    console.warn('MONGODB_URI not set, using local MongoDB (development only).');
  }

  console.log('Connecting to MongoDB...');
  try {
    await mongoose.connect(connUri);
    console.log('MongoDB Connected successfully');
  } catch (error: any) {
    console.error('MongoDB connection failed:', error?.message || error);
    process.exit(1);
  }
};