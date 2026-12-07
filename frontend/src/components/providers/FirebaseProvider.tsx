import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, ensureUserProfileDocs } from '../../lib/firebase';

interface FirebaseContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  isSigningIn: boolean;
  firebaseAuthError: string | null;
  signInWithGoogle: () => Promise<User | null>;
  signOutFirebase: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  authReady: false,
  firebaseUser: null,
  isSigningIn: false,
  firebaseAuthError: null,
  signInWithGoogle: async () => null,
  signOutFirebase: async () => undefined,
});

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [firebaseAuthError, setFirebaseAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        void ensureUserProfileDocs(user).catch((err) => {
          console.warn('[Firebase] Profile sync skipped:', err instanceof Error ? err.message : err);
        });
      }
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = async (): Promise<User | null> => {
    setFirebaseAuthError(null);
    setIsSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        await ensureUserProfileDocs(result.user);
      }
      return result.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setFirebaseAuthError(msg);
      throw err;
    } finally {
      setIsSigningIn(false);
    }
  };

  const signOutFirebase = async () => {
    await signOut(auth);
  };

  return (
    <FirebaseContext.Provider
      value={{
        authReady,
        firebaseUser,
        isSigningIn,
        firebaseAuthError,
        signInWithGoogle,
        signOutFirebase,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase() {
  return useContext(FirebaseContext);
}
