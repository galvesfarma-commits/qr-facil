/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// The app will break without firestoreDatabaseId if provided in config
const getFirestoreInstance = () => {
  const dbId = (firebaseConfig as any).firestoreDatabaseId;
  const projectId = firebaseConfig.projectId;
  console.log(`[Firebase Client] Initializing Firestore. Project: ${projectId}, Database: ${dbId || "(default)"}`);
  
  if (dbId && dbId !== '(default)') {
    try {
      return getFirestore(app, dbId);
    } catch (e) {
      console.error("[Firebase Client] Error using custom DB ID, falling back:", e);
    }
  }
  return getFirestore(app);
};

export const db = getFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path
  }
  const jsonError = JSON.stringify(errInfo);
  console.error('Firestore Error: ', jsonError);
  return new Error(jsonError);
}

async function testConnection() {
  try {
    const healthRef = doc(db, '_health_check', 'connection_test');
    await getDocFromServer(healthRef);
    console.log("[Firebase Client] Connection successful");
  } catch (error: any) {
    console.error("[Firebase Client] Connection test failed:", error.message, "Code:", error.code);
    if(error.message?.includes('the client is offline')) {
      console.warn("Firebase Client appears to be offline. This is usually temporary.");
    }
  }
}
testConnection();
