import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import {
  syncFirebaseUserProfile,
  type FirebaseRegistrationMeta,
} from '../services/firestoreService';
import type { AccountUser } from '../types';

interface FirebaseContextValue {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  firebaseAccount: AccountUser | null;
  isFirebaseAdmin: boolean;
  signInWithGoogle: (
    meta?: FirebaseRegistrationMeta
  ) => Promise<{ user: FirebaseUser; account: AccountUser; isAdmin: boolean }>;
  signOutFirebase: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  authReady: false,
  firebaseUser: null,
  firebaseAccount: null,
  isFirebaseAdmin: false,
  signInWithGoogle: async () => {
    throw new Error('FirebaseProvider not mounted');
  },
  signOutFirebase: async () => {},
});

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firebaseAccount, setFirebaseAccount] = useState<AccountUser | null>(null);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const { account, isAdmin } = await syncFirebaseUserProfile(user);
          setFirebaseAccount(account);
          setIsFirebaseAdmin(isAdmin);
        } catch (err) {
          console.error('Failed to sync Firebase user profile:', err);
        }
      } else {
        setFirebaseAccount(null);
        setIsFirebaseAdmin(false);
      }
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async (meta?: FirebaseRegistrationMeta) => {
    const credential = await signInWithPopup(auth, googleProvider);
    const user = credential.user;
    const { account, isAdmin } = await syncFirebaseUserProfile(user, meta);
    setFirebaseUser(user);
    setFirebaseAccount(account);
    setIsFirebaseAdmin(isAdmin);
    return { user, account, isAdmin };
  }, []);

  const signOutFirebase = useCallback(async () => {
    await signOut(auth);
    setFirebaseUser(null);
    setFirebaseAccount(null);
    setIsFirebaseAdmin(false);
  }, []);

  return (
    <FirebaseContext.Provider
      value={{
        authReady,
        firebaseUser,
        firebaseAccount,
        isFirebaseAdmin,
        signInWithGoogle,
        signOutFirebase,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase(): FirebaseContextValue {
  return useContext(FirebaseContext);
}
