
"use client";

import { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";
import { useRouter, usePathname } from "next/navigation";
import type { User, Chat } from '@/types';
import { useToast } from "@/hooks/use-toast";
import { auth, db } from "@/lib/firebase/client";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  type User as FirebaseUser,
  GoogleAuthProvider,
  signInWithPopup
} from "firebase/auth";
import { collection, doc, getDoc, getDocs, setDoc, query, where, orderBy, onSnapshot, Timestamp, serverTimestamp } from "firebase/firestore";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "../ui/card";
import { WifiOff } from "lucide-react";
import { Button } from "../ui/button";
import { mainNavItems } from "@/lib/constants";

interface AllChatsContextType {
  allChats: Chat[];
  totalUnreadCount: number;
  isLoadingChats: boolean;
}
export const AllChatsContext = createContext<AllChatsContextType>({
  allChats: [],
  totalUnreadCount: 0,
  isLoadingChats: true,
});

interface LikedPostsContextType {
  likedPostIds: Set<string>;
  toggleLike: (postId: string) => void;
}
export const LikedPostsContext = createContext<LikedPostsContextType>({
  likedPostIds: new Set(),
  toggleLike: () => { },
});

interface SavedPostsContextType {
  savedPostIds: Set<string>;
  toggleSave: (postId: string) => void;
}
export const SavedPostsContext = createContext<SavedPostsContextType>({
  savedPostIds: new Set(),
  toggleSave: () => { },
});

interface BlockedUsersContextType {
  blockedUserIds: Set<string>;
  toggleBlock: (userId: string) => void;
}
export const BlockedUsersContext = createContext<BlockedUsersContextType>({
  blockedUserIds: new Set(),
  toggleBlock: () => { },
});


interface AuthContextType {
  user: User | null;
  loading: boolean;
  error: string | null;
  signInWithEmail: (email: string, pass: string) => Promise<void>;
  signUpWithEmail: (name: string, email: string, pass: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  updateUserProfile: (newDetails: Partial<User>) => Promise<void>;
  pendingConnectionRequestsCount: number;
}

export const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  error: null,
  signInWithEmail: async () => { },
  signUpWithEmail: async () => { },
  signInWithGoogle: async () => { },
  signOutUser: async () => { },
  updateUserProfile: async () => { },
  pendingConnectionRequestsCount: 0,
});


function FirebaseConnectionError() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md text-center shadow-xl border-destructive">
        <CardHeader>
          <div className="mx-auto bg-destructive/10 p-3 rounded-full w-fit">
            <WifiOff className="w-8 h-8 text-destructive" />
          </div>
          <CardTitle className="text-destructive">Connection Error</CardTitle>
          <CardDescription>
            Could not connect to Firebase services. This might be due to a network issue or an invalid Firebase configuration in your environment files.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Please check your internet connection and ensure your Firebase project credentials are set up correctly in the <code>.env.local</code> file.
          </p>
        </CardContent>
        <CardFooter>
          <Button onClick={() => window.location.reload()}>Retry Connection</Button>
        </CardFooter>
      </Card>
    </div>
  );
}

function AuthProviderContent({ children }: { children: React.ReactNode }) {
  const { user, loading, error } = useContext(AuthContext);
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();

  useEffect(() => {
    if (!loading) {
      const isAuthPage = pathname === '/signin' || pathname === '/signup' || pathname === '/accounts';
      if (user && isAuthPage) {
        router.replace('/');
      } else if (!user && !isAuthPage && mainNavItems.find(item => item.href === pathname)?.requiresAuth) {
        toast({ title: "Login Required", description: "Please sign in to access this page." });
        router.replace('/signin');
      }
    }
  }, [user, loading, pathname, router, toast]);

  if (error) {
    return <FirebaseConnectionError />;
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-2">
          <Skeleton className="h-12 w-12 rounded-full" />
          <Skeleton className="h-4 w-48" />
        </div>
      </div>
    );
  }

  return <>{children}</>;
}


export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [savedPostIds, setSavedPostIds] = useState<Set<string>>(new Set());
  const [blockedUserIds, setBlockedUserIds] = useState<Set<string>>(new Set());
  const [allChats, setAllChats] = useState<Chat[]>([]);
  const [totalUnreadCount, setTotalUnreadCount] = useState(0);
  const [isLoadingChats, setIsLoadingChats] = useState(true);
  const [pendingConnectionRequestsCount, setPendingConnectionRequestsCount] = useState(0);

  // Listen for pending connection requests
  useEffect(() => {
    if (!user) {
      setPendingConnectionRequestsCount(0);
      return;
    }

    const q = query(
      collection(db, 'friendRequests'),
      where('toUserId', '==', user.id),
      where('status', '==', 'pending')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      setPendingConnectionRequestsCount(snapshot.size);
    }, (error) => {
      console.error("Error listening to friend requests:", error);
    });

    return () => unsubscribe();
  }, [user]);

  // Fetch user interactions (likes, saves, blocks)
  const fetchUserInteractions = useCallback(async (userId: string) => {
    try {
      const likesQuery = query(collection(db, 'users', userId, 'likedPosts'));
      const likesSnapshot = await getDocs(likesQuery);
      const newLikedPostIds = new Set(likesSnapshot.docs.map(doc => doc.id));
      setLikedPostIds(newLikedPostIds);

      const savesQuery = query(collection(db, 'users', userId, 'savedPosts'));
      const savesSnapshot = await getDocs(savesQuery);
      const newSavedPostIds = new Set(savesSnapshot.docs.map(doc => doc.id));
      setSavedPostIds(newSavedPostIds);

      const blocksQuery = query(collection(db, 'users', userId, 'blocked'));
      const blocksSnapshot = await getDocs(blocksQuery);
      const newBlockedUserIds = new Set(blocksSnapshot.docs.map(doc => doc.id));
      setBlockedUserIds(newBlockedUserIds);
    } catch (e) {
      console.error("Error fetching user interactions: ", e);
    }
  }, []);

  // Set up chat listener
  useEffect(() => {
    if (!user) {
      setAllChats([]);
      setTotalUnreadCount(0);
      setIsLoadingChats(false);
      return;
    }

    setIsLoadingChats(true);
    const chatsQuery = query(
      collection(db, 'chats'),
      where('participantIds', 'array-contains', user.id),
      orderBy('updatedAt', 'desc')
    );

    const unsubscribe = onSnapshot(chatsQuery, (snapshot) => {
      const chats: Chat[] = [];
      let unread = 0;
      snapshot.forEach(doc => {
        const data = doc.data();
        const chatItem = {
          id: doc.id,
          ...data,
          createdAt: (data.createdAt as Timestamp)?.toDate(),
          updatedAt: (data.updatedAt as Timestamp)?.toDate(),
          lastMessage: data.lastMessage ? {
            ...data.lastMessage,
            timestamp: (data.lastMessage.timestamp as Timestamp)?.toDate(),
          } : undefined,
        } as Chat;

        chats.push(chatItem);

        if (chatItem.unreadCount && chatItem.unreadCount[user.id] > 0) {
          unread += chatItem.unreadCount[user.id];
        }
      });
      setAllChats(chats);
      setTotalUnreadCount(unread);
      setIsLoadingChats(false);
    }, (err) => {
      console.error("Error listening to chats:", err);
      setIsLoadingChats(false);
    });

    return () => unsubscribe();
  }, [user]);


  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          const userDocRef = doc(db, 'users', firebaseUser.uid);
          const userDoc = await getDoc(userDocRef);

          if (userDoc.exists()) {
            const userData = { id: userDoc.id, userId: userDoc.id, ...userDoc.data() } as User;
            setUser(userData);
            fetchUserInteractions(userData.id);
          } else {
            // This case is for when a user signs in (e.g. with Google) for the first time
            const { displayName, email, photoURL } = firebaseUser;
            const newUserProfile = {
              id: firebaseUser.uid,
              userId: firebaseUser.uid,
              name: displayName || 'New User',
              displayName: displayName || 'New User',
              email: email || '',
              avatarUrl: photoURL || `https://placehold.co/200x200.png?text=${(displayName || 'U').charAt(0)}`,
              domain: 'Not Set',
              stream: 'Not Set',
              interests: [],
              radiusPreference: 10,
              bio: 'Welcome to Nodes! Update your profile to get started.',
              joinedDate: new Date().toISOString(),
              createdAt: serverTimestamp(),
            };
            await setDoc(userDocRef, newUserProfile);
            setUser({ ...newUserProfile } as User);
          }

        } else {
          setUser(null);
          setLikedPostIds(new Set());
          setSavedPostIds(new Set());
          setBlockedUserIds(new Set());
        }
      } catch (e) {
        console.error("Firebase auth error", e);
        setError("Could not connect to Firebase authentication.");
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [fetchUserInteractions]);


  const signInWithEmail = async (email: string, pass: string) => {
    await signInWithEmailAndPassword(auth, email, pass);
  };

  const signUpWithEmail = async (name: string, email: string, pass: string) => {
    const userCredential = await createUserWithEmailAndPassword(auth, email, pass);
    const firebaseUser = userCredential.user;

    const newUserProfile = {
      id: firebaseUser.uid,
      userId: firebaseUser.uid,
      name: name,
      displayName: name,
      email: email,
      avatarUrl: `https://placehold.co/200x200.png?text=${name.charAt(0)}`,
      domain: 'Not Set',
      stream: 'Not Set',
      interests: [],
      radiusPreference: 10,
      bio: 'Welcome to Nodes! Update your profile to get started.',
      joinedDate: new Date().toISOString(),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, "users", firebaseUser.uid), newUserProfile);
  };

  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  };

  const signOutUser = async () => {
    await signOut(auth);
  };

  const updateUserProfile = async (newDetails: Partial<User>) => {
    if (!user) throw new Error("User not authenticated");
    const userDocRef = doc(db, 'users', user.id);
    await setDoc(userDocRef, newDetails, { merge: true });
    // Update local state immediately for better UX
    setUser(prev => prev ? { ...prev, ...newDetails } : null);
  };

  const toggleLike = useCallback((postId: string) => {
    setLikedPostIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(postId)) {
        newSet.delete(postId);
      } else {
        newSet.add(postId);
      }
      return newSet;
    });
  }, []);

  const toggleSave = useCallback((postId: string) => {
    setSavedPostIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(postId)) {
        newSet.delete(postId);
      } else {
        newSet.add(postId);
      }
      return newSet;
    });
  }, []);

  const toggleBlock = useCallback((userId: string) => {
    setBlockedUserIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(userId)) {
        newSet.delete(userId);
      } else {
        newSet.add(userId);
      }
      return newSet;
    });
  }, []);

  const authContextValue = useMemo(() => ({
    user,
    loading,
    error,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signOutUser,
    updateUserProfile,
    pendingConnectionRequestsCount,
  }), [user, loading, error, pendingConnectionRequestsCount]);

  const allChatsContextValue = useMemo(() => ({
    allChats,
    totalUnreadCount,
    isLoadingChats
  }), [allChats, totalUnreadCount, isLoadingChats]);

  return (
    <AuthContext.Provider value={authContextValue}>
      <LikedPostsContext.Provider value={{ likedPostIds, toggleLike }}>
        <SavedPostsContext.Provider value={{ savedPostIds, toggleSave }}>
          <BlockedUsersContext.Provider value={{ blockedUserIds, toggleBlock }}>
            <AllChatsContext.Provider value={allChatsContextValue}>
              <AuthProviderContent>{children}</AuthProviderContent>
            </AllChatsContext.Provider>
          </BlockedUsersContext.Provider>
        </SavedPostsContext.Provider>
      </LikedPostsContext.Provider>
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
export const useLikedPosts = () => useContext(LikedPostsContext);
export const useSavedPosts = () => useContext(SavedPostsContext);
export const useBlockedUsers = () => useContext(BlockedUsersContext);
export const useAllChats = () => useContext(AllChatsContext);




