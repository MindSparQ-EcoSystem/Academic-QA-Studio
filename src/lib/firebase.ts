import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  collection,
  query,
  where,
  limit,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/chat.spaces.readonly',
  'https://www.googleapis.com/auth/chat.messages.create',
  'https://www.googleapis.com/auth/forms.body.readonly',
  'https://www.googleapis.com/auth/forms.responses.readonly',
  'https://www.googleapis.com/auth/meetings.space.created',
];

const googleProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  googleProvider.addScope(scope);
}

// Keep Google Workspace OAuth access token strictly in memory (never localStorage/sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;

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

export async function testFirestoreConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  idToken: string;
  workspaceAccessToken: string | null;
}> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedWorkspaceAccessToken = credential?.accessToken ?? null;
  const idToken = await result.user.getIdToken();
  return {
    user: result.user,
    idToken,
    workspaceAccessToken: cachedWorkspaceAccessToken,
  };
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export async function getFreshIdToken(): Promise<string | null> {
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken();
}

export async function signOutWorkspace() {
  cachedWorkspaceAccessToken = null;
  await signOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedWorkspaceAccessToken = null;
    }
    cb(user);
  });
}

export interface ResearchNoteRecord {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  category: 'supervisor' | 'apa7' | 'spss' | 'citation' | 'general';
  pinned: boolean;
}

export async function fetchResearchNotes(): Promise<ResearchNoteRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'researchNotes';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ResearchNoteRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createResearchNote(input: {
  title: string;
  content: string;
  category: 'supervisor' | 'apa7' | 'spss' | 'citation' | 'general';
}): Promise<ResearchNoteRecord> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in required to save research notes.');
  const noteId = `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `researchNotes/${noteId}`;
  const cleanTitle = input.title.trim().slice(0, 200);
  const cleanContent = input.content.trim().slice(0, 5000);
  try {
    await setDoc(doc(db, 'researchNotes', noteId), {
      ownerId: uid,
      title: cleanTitle,
      content: cleanContent,
      category: input.category,
      pinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: noteId,
      ownerId: uid,
      title: cleanTitle,
      content: cleanContent,
      category: input.category,
      pinned: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleResearchNotePin(noteId: string, pinned: boolean) {
  const path = `researchNotes/${noteId}`;
  try {
    await updateDoc(doc(db, 'researchNotes', noteId), {
      pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteResearchNote(noteId: string) {
  const path = `researchNotes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'researchNotes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveWorkspacePreferences(prefs: {
  displayName: string;
  preferredLanguage: 'en' | 'ne';
  spssVersion: '29' | '28' | '27' | '26' | '25';
  guidelineProfile: 'lincoln_apa7' | 'pure_apa7' | 'custom';
}) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `userWorkspaces/${uid}`;
  try {
    const ref = doc(db, 'userWorkspaces', uid);
    await setDoc(
      ref,
      {
        ownerId: uid,
        displayName: prefs.displayName.slice(0, 120),
        preferredLanguage: prefs.preferredLanguage,
        spssVersion: prefs.spssVersion,
        guidelineProfile: prefs.guidelineProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
