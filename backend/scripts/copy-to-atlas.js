/*
 * Copies your local Readscape database to another MongoDB (e.g. a free Atlas
 * cluster). The local data is only read, never changed.
 *
 *   1. Put your connection string in backend/.env as ATLAS_URI=...
 *   2. Stop the app (Ctrl + C).
 *   3. From the project folder: npm run copy-to-atlas
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.READSCAPE_DATA_DIR || path.resolve(here, '../.data');
const target = process.env.ATLAS_URI;

function stop(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

if (!target) stop('ATLAS_URI is not set. Add it to backend/.env (see the README, "Backing up your library").');
if (!/^mongodb(\+srv)?:\/\//.test(target)) stop('ATLAS_URI should start with mongodb+srv:// or mongodb://');
if (!fs.existsSync(dataDir)) stop(`No local database found at ${dataDir}`);

let local;
try {
  local = await MongoMemoryServer.create({ instance: { dbPath: dataDir, storageEngine: 'wiredTiger', dbName: 'readscape' } });
} catch {
  stop('Could not open the local database. Stop the app first (Ctrl + C in its terminal), then run this again.');
}

let source;
let destination;
let failed = false;
try {
  source = await mongoose.createConnection(local.getUri('readscape')).asPromise();
  // Always copy into a database called "readscape", whatever the connection string's path says.
  destination = await mongoose.createConnection(target, { dbName: 'readscape', serverSelectionTimeoutMS: 20000 }).asPromise()
    .catch((err) => { throw new Error(`Could not connect to Atlas: ${err.message}\nCheck the password in ATLAS_URI and that your IP address is allowed in Atlas (Network Access).`); });

  const collections = (await source.db.listCollections().toArray()).filter((c) => !c.name.startsWith('system.'));
  console.log('\nCopying your library…\n');
  for (const { name } of collections) {
    const docs = await source.db.collection(name).find({}).toArray();
    for (let i = 0; i < docs.length; i += 500) {
      const batch = docs.slice(i, i + 500);
      await destination.db.collection(name).bulkWrite(batch.map((d) => ({ replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } })), { ordered: false });
    }
    const copied = docs.length ? await destination.db.collection(name).countDocuments({ _id: { $in: docs.map((d) => d._id) } }) : 0;
    console.log(`  ${name.padEnd(20)} ${copied}/${docs.length}`);
    if (copied !== docs.length) failed = true;
  }
  console.log(failed
    ? '\nSome records did not copy. Your local data is unchanged; please try again.'
    : '\nDone. To use Atlas from now on, set MONGO_URI in backend/.env to the same connection string\n(add /readscape before the "?" so the app uses the same database), then start the app.');
} catch (err) {
  failed = true;
  console.error(`\n${err.message}`);
} finally {
  await source?.close();
  await destination?.close();
  await local.stop({ doCleanup: false, force: false }); // never delete the local data
}
process.exit(failed ? 1 : 0);
