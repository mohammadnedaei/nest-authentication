import { config as loadEnv } from 'dotenv';
import { MongoClient } from 'mongodb';
import { resolve } from 'path';

export default async function globalBefore() {
  process.env.NODE_ENV = 'test';

  // Load test env first, then fallback values from .env.
  loadEnv({ path: resolve(process.cwd(), '.env.test') });
  loadEnv({ path: resolve(process.cwd(), '.env') });

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required for test database cleanup');
  }

  const client = new MongoClient(databaseUrl);
  try {
    await client.connect();
    await client.db().dropDatabase();
  } finally {
    await client.close();
  }
}
