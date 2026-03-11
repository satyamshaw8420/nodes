
"use client";

import React, { useState, useEffect, useCallback, useContext } from 'react';
import { PostCard } from '@/components/feed/post-card';
import type { Post } from '@/types';
import { useAuth, useBlockedUsers } from '@/components/auth/auth-provider';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Globe, Users, LayoutGrid, MessageSquareWarning } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { collection, query, where, orderBy, getDocs, limit } from 'firebase/firestore';


type FeedTab = "everyone" | "friends" | "communities";

async function getPostsForEveryone(blockedUserIds?: string[]): Promise<Post[]> {
  const postsRef = collection(db, 'posts');
  let q = query(postsRef, orderBy('timestamp', 'desc'), limit(50));

  const querySnapshot = await getDocs(q);
  let allPosts: Post[] = [];
  querySnapshot.forEach((doc) => {
    const data = doc.data();
    allPosts.push({
      id: doc.id,
      ...data,
      timestamp: (data.timestamp as any)?.toDate().toISOString() || new Date().toISOString()
    } as Post);
  });

  if (blockedUserIds && blockedUserIds.length > 0) {
    return allPosts.filter(post => !blockedUserIds.includes(post.userId));
  }

  return allPosts;
}

async function getPostsFromFriends(currentUserId: string, blockedUserIds: string[]): Promise<Post[]> {
  try {
    const connectionsRef = collection(db, 'users', currentUserId, 'connections');
    const connectionsSnapshot = await getDocs(connectionsRef);
    const friendIds = connectionsSnapshot.docs.map(doc => doc.id);

    if (friendIds.length === 0) return [];

    const friendIdsBatch = friendIds.slice(0, 30);
    const postsRef = collection(db, 'posts');

    // Attempt the optimal query first
    try {
      const q = query(
        postsRef,
        where('userId', 'in', friendIdsBatch),
        orderBy('timestamp', 'desc'),
        limit(50)
      );
      const querySnapshot = await getDocs(q);
      const friendPosts: Post[] = [];
      querySnapshot.forEach((doc) => {
        const data = doc.data();
        friendPosts.push({
          id: doc.id,
          ...data,
          timestamp: (data.timestamp as any)?.toDate?.()
            ? (data.timestamp as any).toDate().toISOString()
            : (typeof data.timestamp === 'string' ? data.timestamp : new Date().toISOString())
        } as Post);
      });
      return friendPosts.filter(post => !blockedUserIds.includes(post.userId));
    } catch (indexError: any) {
      if (indexError.code === 'failed-precondition' || indexError.message.includes('index')) {
        console.warn("Index missing for friend feed, falling back to client-side sort:", indexError.message);
        const qFallback = query(
          postsRef,
          where('userId', 'in', friendIdsBatch),
          limit(50)
        );
        const querySnapshot = await getDocs(qFallback);
        const friendPosts: Post[] = [];
        querySnapshot.forEach((doc) => {
          const data = doc.data();
          friendPosts.push({
            id: doc.id,
            ...data,
            timestamp: (data.timestamp as any)?.toDate?.()
              ? (data.timestamp as any).toDate().toISOString()
              : (typeof data.timestamp === 'string' ? data.timestamp : new Date().toISOString())
          } as Post);
        });
        return friendPosts
          .filter(post => !blockedUserIds.includes(post.userId))
          .sort((a, b) => new Date(b.timestamp as any).getTime() - new Date(a.timestamp as any).getTime());
      }
      throw indexError;
    }
  } catch (error) {
    console.error("Error fetching friend posts:", error);
    return [];
  }
}

async function getPostsFromCommunities(blockedUserIds: string[]): Promise<Post[]> {
  // This query is simplified to avoid needing a composite index.
  // It fetches the latest posts and filters them client-side.
  // This is a common pattern for feeds.
  const postsRef = collection(db, 'posts');
  let q = query(
    postsRef,
    orderBy('timestamp', 'desc'),
    limit(100) // Fetch more to increase chances of finding community posts
  );

  const querySnapshot = await getDocs(q);
  let allPosts: Post[] = [];
  querySnapshot.forEach((doc) => {
    const data = doc.data();
    allPosts.push({
      id: doc.id,
      ...data,
      timestamp: (data.timestamp as any)?.toDate().toISOString() || new Date().toISOString()
    } as Post);
  });

  // Filter for community posts on the client
  let communityPosts = allPosts.filter(post => post.communityId && post.communityId.length > 0);

  if (blockedUserIds && blockedUserIds.length > 0) {
    communityPosts = communityPosts.filter(post => !blockedUserIds.includes(post.userId));
  }

  return communityPosts;
}


export default function HomePage() {
  const { user: currentUser } = useAuth();
  const { blockedUserIds } = useBlockedUsers();
  const [posts, setPosts] = useState<Post[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<FeedTab>("everyone");

  const fetchPosts = useCallback(async () => {
    setIsLoading(true);
    const blockedIdsArray = Array.from(blockedUserIds);

    let fetchedPosts: Post[] = [];
    try {
      switch (activeTab) {
        case "friends":
          if (currentUser) {
            fetchedPosts = await getPostsFromFriends(currentUser.id, blockedIdsArray);
          } else {
            fetchedPosts = [];
          }
          break;
        case "communities":
          fetchedPosts = await getPostsFromCommunities(blockedIdsArray);
          break;
        case "everyone":
        default:
          fetchedPosts = await getPostsForEveryone(blockedIdsArray);
          break;
      }
      setPosts(fetchedPosts);
    } catch (error) {
      console.error("Error fetching posts:", error);
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, blockedUserIds, activeTab]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);


  const renderPosts = () => {
    if (isLoading) {
      return (
        <div className="space-y-6 mt-6">
          {[...Array(3)].map((_, i) => <PostCardSkeleton key={i} />)}
        </div>
      );
    }
    if (activeTab === "friends" && !currentUser && !isLoading) {
      return (
        <div className="text-center py-10 text-muted-foreground flex flex-col items-center gap-4">
          <Users className="mx-auto h-16 w-16 opacity-50" />
          <p className="text-lg">Please sign in to see posts from your friends.</p>
        </div>
      );
    }
    if (posts.length === 0 && !isLoading) {
      let emptyMessage = "No posts to show in this feed yet.";
      let IconComponent = MessageSquareWarning;
      if (activeTab === "everyone") {
        emptyMessage = "No posts yet. Be the first to share something or check back later!";
        IconComponent = Globe;
      }
      if (activeTab === "friends" && currentUser) {
        emptyMessage = "Friend feed not yet implemented. Check back soon!";
        IconComponent = Users;
      }
      if (activeTab === "communities") {
        emptyMessage = "No community posts found. Explore communities and engage!";
        IconComponent = LayoutGrid;
      }


      return (
        <div className="text-center py-10 text-muted-foreground flex flex-col items-center gap-4">
          <IconComponent className="mx-auto h-16 w-16 opacity-50" />
          <p className="text-lg">{emptyMessage}</p>
        </div>
      );
    }
    return (
      <div className="space-y-6 mt-6">
        {posts.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-3xl font-bold mb-4 text-foreground">Home</h1>

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as FeedTab)} className="w-full">
        <TabsList className="grid w-full grid-cols-3 sticky top-14 md:top-0 z-10 bg-background/90 backdrop-blur-sm mb-2">
          <TabsTrigger value="everyone">
            <Globe className="w-4 h-4 mr-2" /> Everyone
          </TabsTrigger>
          <TabsTrigger value="friends">
            <Users className="w-4 h-4 mr-2" /> Friends
          </TabsTrigger>
          <TabsTrigger value="communities">
            <LayoutGrid className="w-4 h-4 mr-2" /> Communities
          </TabsTrigger>
        </TabsList>

        <TabsContent value="everyone">
          {renderPosts()}
        </TabsContent>
        <TabsContent value="friends">
          {renderPosts()}
        </TabsContent>
        <TabsContent value="communities">
          {renderPosts()}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function PostCardSkeleton() {
  return (
    <div className="p-4 border rounded-lg shadow-sm bg-card">
      <div className="flex items-center gap-3 mb-4">
        <Skeleton className="h-10 w-10 rounded-full" />
        <div>
          <div className="h-4 w-24 mb-1" />
          <div className="h-3 w-16" />
        </div>
      </div>
      <Skeleton className="h-4 w-full mb-2" />
      <Skeleton className="h-4 w-5/6 mb-4" />
      <div className="flex justify-between">
        <Skeleton className="h-8 w-20" />
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-8 w-16" />
      </div>
    </div>
  );
}
