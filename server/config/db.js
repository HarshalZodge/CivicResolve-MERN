const mongoose = require('mongoose');
const { sanitizeText } = require('../utils/sanitize');

let listenersAttached = false;

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected');
  });

  mongoose.connection.on('reconnected', () => {
    console.log('MongoDB reconnected');
  });

  mongoose.connection.on('error', (err) => {
    const safeMessage = sanitizeText(err?.message || 'Unknown database error');
    console.error(`MongoDB runtime error (${err?.name || 'Error'}): ${safeMessage}`);
  });
}

const connectDB = async (mongoUri) => {
  if (!mongoUri || typeof mongoUri !== 'string' || !mongoUri.trim()) {
    throw new Error('MONGODB_URI is required to connect to MongoDB');
  }

  attachConnectionListeners();

  try {
    const conn = await mongoose.connect(mongoUri.trim(), {
      serverSelectionTimeoutMS: 10000,
    });
    const dbName = conn?.connection?.name || 'default';
    console.log(`MongoDB connected (database: ${dbName})`);
    return conn;
  } catch (err) {
    const safeMessage = sanitizeText(err?.message || 'Unable to connect to MongoDB');
    console.error(`MongoDB connection failed (${err?.name || 'Error'}): ${safeMessage}`);
    throw new Error(`MongoDB connection failed: ${safeMessage}`);
  }
};

const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
    console.log('MongoDB connection closed');
  }
};

module.exports = { connectDB, disconnectDB };
