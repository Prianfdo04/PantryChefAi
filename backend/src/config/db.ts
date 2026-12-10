import { Db, MongoClient } from "mongodb";
import { getEnv } from "./env";

let client: MongoClient | null = null;
let database: Db | null = null;

/**
 * Initializes and returns the singleton MongoDB client + database handle,
 * tuned for MongoDB Atlas M0 Free Tier connection pooling.
 */
export async function connectDb(): Promise<Db> {
  if (database) return database;

  const { MONGODB_URI, DB_NAME } = getEnv();
  client = new MongoClient(MONGODB_URI, {
    maxPoolSize: 10,
    minPoolSize: 1,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 30000,
  });

  await client.connect();
  database = client.db(DB_NAME);
  await ensureIndexes(database);
  return database;
}

/** Returns the active Db instance after startup initialization. */
export function getDb(): Db {
  if (!database) {
    throw new Error("Database not initialized. Call connectDb() at startup.");
  }
  return database;
}

/** Creates required compound indexes across PantryChefAi collections. */
export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection("pantry_items").createIndex({ userId: 1, expiryDate: 1 }),
    db.collection("pantry_items").createIndex({ userId: 1, normalizedName: 1 }),
    db
      .collection("shopping_lists")
      .createIndex({ userId: 1, normalizedName: 1 }, { unique: true }),
    db.collection("agent_runs").createIndex({ userId: 1, createdAt: -1 }),
  ]);
}

/** Closes the singleton MongoClient cleanly on process shutdown. */
export async function closeDb(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    database = null;
  }
}
