import { MongoClient, type Db } from "mongodb";

const defaultMongoUri = "mongodb://127.0.0.1:27018/bugtrack?replicaSet=rs0";

export async function connectDatabase(
  uri = process.env.MONGODB_URI ?? defaultMongoUri,
): Promise<{ client: MongoClient; db: Db }> {
  const client = new MongoClient(uri, { appName: "BugTrack" });
  await client.connect();

  return { client, db: client.db() };
}
