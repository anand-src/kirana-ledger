import { onAuthStateChanged, User } from 'firebase/auth';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { auth, isFirebaseConfigured } from '../lib/firebase';
import { consumePendingSignupMeta, signOutUser } from '../services/authService';
import {
  buildShopIdForUser,
  createInitialShopAndUserProfile,
  getShopProfile,
  getUserProfile,
} from '../services/shopService';
import { ShopProfileRecord, UserProfileRecord } from '../types';

export type WorkspaceMode = 'loading' | 'unauthenticated' | 'cloud-setup' | 'cloud';

export interface AuthContextValue {
  mode: WorkspaceMode;
  firebaseUser: User | null;
  userProfile: UserProfileRecord | null;
  shopProfile: ShopProfileRecord | null;
  activeShopId: string | null;
  isDemoMode: boolean;
  isCloudMode: boolean;
  authError: string | null;
  completeShopOnboarding: (input: {
    shopName: string;
    ownerName: string;
    shopPhone: string;
    shopAddress: string;
    gstNumber?: string;
    receiptFooterNote?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  refreshShopProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileRecord | null>(null);
  const [shopProfile, setShopProfile] = useState<ShopProfileRecord | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(!isFirebaseConfigured);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadCloudUserAndShop = useCallback(async (user: User) => {
    setProfileLoading(true);
    setAuthError(null);
    try {
      const signupMeta = consumePendingSignupMeta();
      const existingUser = await getUserProfile(user.uid);
      const targetShopId = existingUser?.defaultShopId || buildShopIdForUser(user.uid);
      const existingShop = await getShopProfile(targetShopId);

      if (existingUser && existingShop) {
        setUserProfile(existingUser);
        setShopProfile(existingShop);
        return;
      }

      // First-time signup or login: automatically initialize the user & shop documents in Firestore
      // so the user transitions directly from signup/login to the Dashboard without getting stuck.
      const resolvedOwnerName =
        signupMeta?.displayName ||
        existingUser?.displayName ||
        user.displayName ||
        (user.email ? user.email.split('@')[0] : 'Shopkeeper');
      const resolvedShopName =
        signupMeta?.shopName ||
        existingShop?.shopName ||
        'My Kirana Store';

      const created = await createInitialShopAndUserProfile({
        uid: user.uid,
        email: user.email || existingUser?.email || '',
        displayName: resolvedOwnerName,
        shopName: resolvedShopName,
        ownerName: resolvedOwnerName,
        shopPhone: existingShop?.shopPhone || '',
        shopAddress: existingShop?.shopAddress || '',
        gstNumber: existingShop?.gstNumber || '',
        receiptFooterNote: existingShop?.receiptFooterNote || 'Thank you for shopping with us!',
      });

      setUserProfile(created.userProfile);
      setShopProfile(created.shopProfile);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load shop profile.';
      setAuthError(msg);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    // Clean up any legacy demo keys from session/local storage
    try {
      if (typeof window !== 'undefined') {
        window.localStorage?.removeItem('dukaandesk_explicit_demo_mode_v1');
        window.sessionStorage?.removeItem('dukaandesk_explicit_demo_mode_v1');
      }
    } catch {
      // Ignore storage errors
    }

    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        void loadCloudUserAndShop(user);
      } else {
        setUserProfile(null);
        setShopProfile(null);
        setProfileLoading(false);
      }
    });

    return () => unsubscribe();
  }, [loadCloudUserAndShop]);

  const completeShopOnboarding = useCallback(
    async (input: {
      shopName: string;
      ownerName: string;
      shopPhone: string;
      shopAddress: string;
      gstNumber?: string;
      receiptFooterNote?: string;
    }): Promise<{ success: boolean; error?: string }> => {
      if (!firebaseUser) {
        return { success: false, error: 'You must be signed in to set up your shop.' };
      }
      if (!input.shopName.trim()) {
        return { success: false, error: 'Shop Name is required.' };
      }

      try {
        const created = await createInitialShopAndUserProfile({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || input.ownerName,
          shopName: input.shopName,
          ownerName: input.ownerName,
          shopPhone: input.shopPhone,
          shopAddress: input.shopAddress,
          gstNumber: input.gstNumber,
          receiptFooterNote: input.receiptFooterNote,
        });
        setUserProfile(created.userProfile);
        setShopProfile(created.shopProfile);
        return { success: true };
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : 'Could not save shop profile to Firestore.';
        return { success: false, error: msg };
      }
    },
    [firebaseUser]
  );

  const refreshShopProfile = useCallback(async () => {
    if (!firebaseUser) return;
    await loadCloudUserAndShop(firebaseUser);
  }, [firebaseUser, loadCloudUserAndShop]);

  const logout = useCallback(async () => {
    await signOutUser();
    setUserProfile(null);
    setShopProfile(null);
  }, []);

  const mode: WorkspaceMode = useMemo(() => {
    if (!authReady || profileLoading) return 'loading';
    if (firebaseUser) {
      return shopProfile ? 'cloud' : 'cloud-setup';
    }
    return 'unauthenticated';
  }, [authReady, profileLoading, firebaseUser, shopProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      mode,
      firebaseUser,
      userProfile,
      shopProfile,
      activeShopId: shopProfile?.id || null,
      isDemoMode: false,
      isCloudMode: mode === 'cloud',
      authError,
      completeShopOnboarding,
      refreshShopProfile,
      logout,
    }),
    [
      mode,
      firebaseUser,
      userProfile,
      shopProfile,
      authError,
      completeShopOnboarding,
      refreshShopProfile,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
