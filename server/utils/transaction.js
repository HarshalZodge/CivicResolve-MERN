const mongoose = require('mongoose');

let cachedSupportsTransactions = null;

async function supportsTransactions() {
  if (cachedSupportsTransactions !== null) {
    return cachedSupportsTransactions;
  }

  try {
    const db = mongoose.connection?.db;
    if (!db) return false;
    const hello = await db.admin().command({ hello: 1 });
    // Transactions require a replica set member or mongos router
    const supported = Boolean(hello.setName || hello.msg === 'isdbgrid');
    cachedSupportsTransactions = supported;
    return supported;
  } catch {
    return false;
  }
}

function resetTransactionSupportCache() {
  cachedSupportsTransactions = null;
}

/**
 * Executes `work(session)` inside a MongoDB ACID transaction when supported
 * (e.g., MongoDB Atlas / replica set). On standalone deployments (e.g., single-node
 * test databases), invokes `work(null)` so callers rely on atomic conditional
 * updates with compensating cleanup.
 */
async function withTransaction(work) {
  const canTransact = await supportsTransactions();
  if (!canTransact) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  withTransaction,
  supportsTransactions,
  resetTransactionSupportCache,
};
