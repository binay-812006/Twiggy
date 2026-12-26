import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');

let firebaseConfig = {};
if (fs.existsSync(configPath)) {
  try {
    firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch (err) {
    console.warn('Warning: failed to parse firebase-applet-config.json:', err.message);
  }
}

export const PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.GOOGLE_CLOUD_PROJECT ||
  firebaseConfig.projectId ||
  '';

export const DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID ||
  firebaseConfig.firestoreDatabaseId ||
  'twiggy-genie-db';

let adminApp = null;
let firestoreDb = null;
let firebaseAuth = null;

if (PROJECT_ID) {
  try {
    adminApp =
      admin.apps.length > 0
        ? admin.app()
        : admin.initializeApp({
            projectId: PROJECT_ID,
          });
    firestoreDb = getFirestore(adminApp, DATABASE_ID);
    firestoreDb.settings({ ignoreUndefinedProperties: true });
    firebaseAuth = getAuth(adminApp);
  } catch (err) {
    console.error('Failed to initialize Firebase Admin SDK:', err.message);
  }
}

export function getDb() {
  if (!firestoreDb) {
    throw new Error('Firestore is not initialized. Check firebase-applet-config.json or FIREBASE_PROJECT_ID.');
  }
  return firestoreDb;
}

export function getAdminAuth() {
  if (!firebaseAuth) {
    throw new Error('Firebase Auth is not initialized.');
  }
  return firebaseAuth;
}

export const isCloudRun = Boolean(process.env.K_SERVICE);
