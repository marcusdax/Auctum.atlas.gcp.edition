import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  collection,
  query,
  where,
  limit,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export interface SavedStormMapRecord {
  id: string;
  ownerId: string;
  title: string;
  centerLat: number;
  centerLng: number;
  zoom: number;
  activeLayers: Array<'stormSeverity' | 'precipitation' | 'windSpeeds'>;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AiWorkspaceSessionRecord {
  id: string;
  ownerId: string;
  mode: 'decision' | 'doc_analysis' | 'semantic_search' | 'maps_grounding' | 'chat';
  title: string;
  prompt: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export async function ensureUserProfileDocs(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const publicPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/profile`;

  try {
    const publicRef = doc(db, 'users', user.uid);
    const existingPublic = await getDoc(publicRef);
    if (!existingPublic.exists()) {
      await setDoc(publicRef, {
        uid: user.uid,
        displayName: (user.displayName || user.email?.split('@')[0] || 'Operator').slice(0, 120),
        ...(user.photoURL ? { photoUrl: user.photoURL.slice(0, 512) } : {}),
        role: 'member',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        publicRef,
        {
          displayName: (user.displayName || user.email?.split('@')[0] || 'Operator').slice(0, 120),
          ...(user.photoURL ? { photoUrl: user.photoURL.slice(0, 512) } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  if (user.email) {
    try {
      const privateRef = doc(db, 'users', user.uid, 'private', 'profile');
      const existingPrivate = await getDoc(privateRef);
      if (!existingPrivate.exists()) {
        await setDoc(privateRef, {
          uid: user.uid,
          email: user.email.slice(0, 254),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(
          privateRef,
          {
            email: user.email.slice(0, 254),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }
}

export async function saveMapViewportToFirestore(input: {
  title: string;
  centerLat: number;
  centerLng: number;
  zoom: number;
  activeLayers: Array<'stormSeverity' | 'precipitation' | 'windSpeeds'>;
}): Promise<string | null> {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) return null;

  const id = `map_${Date.now()}`;
  const path = `savedMaps/${id}`;
  const safeLayers = input.activeLayers.length > 0 ? input.activeLayers.slice(0, 5) : ['stormSeverity'];

  try {
    await setDoc(doc(db, 'savedMaps', id), {
      id,
      ownerId: uid,
      title: input.title.trim().slice(0, 160) || 'Storm Viewport',
      centerLat: Number(input.centerLat),
      centerLng: Number(input.centerLng),
      zoom: Number(input.zoom),
      activeLayers: safeLayers,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listSavedMapsFromFirestore(): Promise<SavedStormMapRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'savedMaps';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(12)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as SavedStormMapRecord)
      .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveAiSessionToFirestore(input: {
  mode: AiWorkspaceSessionRecord['mode'];
  title: string;
  prompt: string;
}): Promise<string | null> {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) return null;

  const id = `ai_${Date.now()}`;
  const path = `aiWorkspaces/${id}`;

  try {
    await setDoc(doc(db, 'aiWorkspaces', id), {
      id,
      ownerId: uid,
      mode: input.mode,
      title: input.title.trim().slice(0, 180) || 'Gemini Query',
      prompt: input.prompt.trim().slice(0, 4000) || 'Query',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listAiSessionsFromFirestore(): Promise<AiWorkspaceSessionRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'aiWorkspaces';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(15)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AiWorkspaceSessionRecord)
      .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface FieldNoteRecord {
  id: string;
  ownerId: string;
  address: string;
  lat: number;
  lng: number;
  severity: 'low' | 'moderate' | 'severe' | 'extreme';
  summary: string;
  status: 'open' | 'inspected' | 'archived';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export async function saveFieldNoteToFirestore(input: {
  id?: string;
  address: string;
  lat: number;
  lng: number;
  severity: 'low' | 'moderate' | 'severe' | 'extreme';
  summary: string;
}): Promise<string | null> {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) return null;

  const rawId = input.id ? input.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) : `fw_${Date.now()}`;
  const id = rawId.length > 0 ? rawId : `fw_${Date.now()}`;
  const path = `fieldNotes/${id}`;

  const safeLat = Number.isFinite(input.lat) ? Math.max(-90, Math.min(90, input.lat)) : 32.8371;
  const safeLng = Number.isFinite(input.lng) ? Math.max(-180, Math.min(180, input.lng)) : -97.0942;

  try {
    await setDoc(doc(db, 'fieldNotes', id), {
      id,
      ownerId: uid,
      address: input.address.trim().slice(0, 300) || 'Fieldwright Survey Parcel',
      lat: safeLat,
      lng: safeLng,
      severity: input.severity,
      summary: input.summary.trim().slice(0, 2000) || 'Sealed Fieldwright spatial packet.',
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listFieldNotesFromFirestore(): Promise<FieldNoteRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'fieldNotes';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as FieldNoteRecord)
      .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

