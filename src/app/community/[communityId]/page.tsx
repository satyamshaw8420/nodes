
"use client";

import React from 'react';
import { useParams, useRouter } from 'next/navigation';
import type { Community, Post } from '@/types';
import { useAuth, useBlockedUsers } from '@/components/auth/auth-provider';
import { db } from '@/lib/firebase/client';
import {
  doc,
  getDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  runTransaction,
  writeBatch,
  serverTimestamp
} from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PostCard } from '@/components/feed/post-card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Users, Hash, Rss, ArrowLeft, Globe, Lock, LogIn, UserPlus, Settings, Check, LogOut, Share2, PlusCircle, Link as LinkIcon, Send } from 'lucide-react';
import Link from 'next/link';
import { EditCommunityForm } from '@/components/community/edit-community-form';
import { InviteMembersDialog } from '@/components/community/invite-members-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";


async function getCommunityDetails(communityId: string): Promise<Community | null> {
  const docRef = doc(db, 'communities', communityId);
  const docSnap = await getDoc(docRef);
  if (docSnap.exists()) {
    const data = docSnap.data();
    return {
      id: docSnap.id,
      ...data,
      createdAt: (data.createdAt as any)?.toDate ? (data.createdAt as any).toDate() : new Date(),
    } as Community;
  }
  return null;
}

async function getCommunityPosts(communityId: string, blockedUserIds: string[]): Promise<Post[]> {
  const postsRef = collection(db, 'posts');
  
  try {
    // Attempt the optimal query first
    const q = query(
      postsRef,
      where('communityId', '==', communityId),
      orderBy('timestamp', 'desc'),
      limit(30)
    );

    const querySnapshot = await getDocs(q);
    let posts: Post[] = [];
    querySnapshot.forEach((doc) => {
      const data = doc.data();
      if (!blockedUserIds.includes(data.userId)) {
        posts.push({
          id: doc.id,
          ...data,
          timestamp: (data.timestamp as any)?.toDate ? (data.timestamp as any).toDate().toISOString() : new Date().toISOString()
        } as Post);
      }
    });
    return posts;
  } catch (indexError: any) {
    if (indexError.code === 'failed-precondition' || indexError.message.includes('index')) {
      console.warn("Index missing for community feed, falling back to client-side sort:", indexError.message);
      const qFallback = query(
        postsRef,
        where('communityId', '==', communityId),
        limit(50)
      );
      const querySnapshot = await getDocs(qFallback);
      let posts: Post[] = [];
      querySnapshot.forEach((doc) => {
        const data = doc.data();
        if (!blockedUserIds.includes(data.userId)) {
          posts.push({
            id: doc.id,
            ...data,
            timestamp: (data.timestamp as any)?.toDate ? (data.timestamp as any).toDate().toISOString() : new Date().toISOString()
          } as Post);
        }
      });
      // Sort client-side as fallback
      return posts.sort((a, b) => new Date(b.timestamp as string).getTime() - new Date(a.timestamp as string).getTime());
    }
    console.error("Error fetching community posts:", indexError);
    return [];
  }
}

export default function CommunityPage() {
  const params = useParams();
  const communityId = params.communityId as string;
  const router = useRouter();
  const { user: currentUser } = useAuth();
  const { blockedUserIds } = useBlockedUsers();
  const { toast } = useToast();

  const [community, setCommunity] = React.useState<Community | null>(null);
  const [posts, setPosts] = React.useState<Post[]>([]);
  const [membershipStatus, setMembershipStatus] = React.useState<'member' | 'pending' | 'not_member'>('not_member');
  const [isLoading, setIsLoading] = React.useState(true);
  const [isActionLoading, setIsActionLoading] = React.useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
  const [isInviteOpen, setIsInviteOpen] = React.useState(false);


  const fetchData = React.useCallback(async () => {
    if (!communityId) return;
    setIsLoading(true);
    try {
      const communityDetails = await getCommunityDetails(communityId);
      setCommunity(communityDetails);

      if (communityDetails) {
        const communityPosts = await getCommunityPosts(communityId, Array.from(blockedUserIds));
        setPosts(communityPosts);
      }
    } catch (error) {
      console.error("Error fetching community data:", error);
      toast({ title: 'Error', description: 'Could not load community data.', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }, [communityId, blockedUserIds, toast]);

  React.useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Check membership status
  React.useEffect(() => {
    if (!currentUser || !community) return;

    const checkStatus = async () => {
      // 1. Check if member
      const memberRef = doc(db, "communities", community.id, "members", currentUser.id);
      const memberSnap = await getDoc(memberRef);
      if (memberSnap.exists()) {
        setMembershipStatus('member');
        return;
      }

      // 2. Check if join request is pending
      const notifQuery = query(
        collection(db, "notifications"),
        where('type', '==', 'community_request'),
        where('status', '==', 'pending'),
        where('actor.id', '==', currentUser.id),
        where('communityId', '==', community.id)
      );
      const notifSnap = await getDocs(notifQuery);
      if (!notifSnap.empty) {
        setMembershipStatus('pending');
        return;
      }

      setMembershipStatus('not_member');
    }
    checkStatus();
  }, [currentUser, community]);


  const handleJoin = async () => {
    if (!currentUser || !community) return;
    setIsActionLoading(true);

    try {
      if (community.privacy === 'public') {
        await runTransaction(db, async (transaction) => {
          const communityRef = doc(db, 'communities', community.id);
          const memberRef = doc(communityRef, 'members', currentUser.id);

          const communityDoc = await transaction.get(communityRef);
          if (!communityDoc.exists()) throw "Community does not exist!";

          transaction.set(memberRef, { joinedAt: serverTimestamp() });
          transaction.update(communityRef, { memberCount: communityDoc.data().memberCount + 1 });
        });

        toast({ title: 'Success', description: `Welcome to ${community.name}!` });
        setCommunity(prev => prev ? { ...prev, memberCount: prev.memberCount + 1 } : null);
        setMembershipStatus('member');

      } else { // private
        await writeBatch(db).set(doc(collection(db, 'notifications')), {
          recipientId: community.creatorId,
          actor: { id: currentUser.id, name: currentUser.name, avatarUrl: currentUser.avatarUrl },
          type: 'community_request',
          message: `has requested to join your community: ${community.name}`,
          isRead: false,
          status: 'pending',
          communityId: community.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).commit();

        toast({ title: 'Request Sent', description: 'Your request to join has been sent to the community creator.' });
        setMembershipStatus('pending');
      }
    } catch (error) {
      console.error('Error joining community:', error);
      toast({ title: 'Error', description: 'Could not complete the action.', variant: 'destructive' });
    }
    setIsActionLoading(false);
  };

  const handleLeave = async () => {
    if (!currentUser || !community) return;
    setIsActionLoading(true);
    try {
      await runTransaction(db, async (transaction) => {
        const communityRef = doc(db, 'communities', community.id);
        const memberRef = doc(communityRef, 'members', currentUser.id);

        const communityDoc = await transaction.get(communityRef);
        if (!communityDoc.exists()) throw "Community does not exist!";

        transaction.delete(memberRef);
        transaction.update(communityRef, { memberCount: communityDoc.data().memberCount - 1 });
      });
      toast({ title: 'You have left the community', variant: 'default' });
      setMembershipStatus('not_member');
      setCommunity(prev => prev ? { ...prev, memberCount: prev.memberCount - 1 } : null);
    } catch (error) {
      console.error("Error leaving community:", error);
      toast({ title: 'Error', description: 'Could not leave the community.', variant: 'destructive' });
    }
    setIsActionLoading(false);
  }

  const handleUpdateCommunity = (updatedCommunity: Partial<Community>) => {
    setCommunity(prev => prev ? { ...prev, ...updatedCommunity } : null);
  }

  const handleCopyLink = React.useCallback(() => {
    const communityUrl = `${window.location.origin}/community/${communityId}`;
    navigator.clipboard.writeText(communityUrl)
      .then(() => toast({ description: "Community link copied to clipboard!" }))
      .catch(err => {
        console.error("Failed to copy link: ", err);
        toast({ description: "Failed to copy link.", variant: "destructive" });
      });
  }, [communityId, toast]);

  const renderActionButtons = () => {
    if (!currentUser) return <Button disabled><LogIn className="mr-2 h-4 w-4" /> Sign in to join</Button>;

    if (currentUser.id === community?.creatorId) {
      return (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                <Settings className="mr-2 h-4 w-4" /> Manage Community
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Creator Actions</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href={`/create-post?communityId=${communityId}`}>
                  <PlusCircle className="mr-2 h-4 w-4" />
                  <span>Create Post</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setIsInviteOpen(true)}>
                <Send className="mr-2 h-4 w-4" />
                <span>Invite Members</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleCopyLink}>
                <LinkIcon className="mr-2 h-4 w-4" />
                <span>Share Community</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setIsSettingsOpen(true)}>
                <Settings className="mr-2 h-4 w-4" />
                <span>Community Settings</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {community && (
            <>
              <EditCommunityForm
                community={community}
                isOpen={isSettingsOpen}
                onOpenChange={setIsSettingsOpen}
                onCommunityUpdate={handleUpdateCommunity}
              />
              <InviteMembersDialog
                isOpen={isInviteOpen}
                onOpenChange={setIsInviteOpen}
                communityName={community.name}
                currentUser={currentUser}
              />
            </>
          )}
        </>
      )
    }

    switch (membershipStatus) {
      case 'member':
        return <Button variant="destructive" onClick={handleLeave} disabled={isActionLoading}><LogOut className="mr-2 h-4 w-4" /> Leave Community</Button>;
      case 'pending':
        return <Button disabled><Check className="mr-2 h-4 w-4" /> Request Pending</Button>;
      case 'not_member':
        return <Button onClick={handleJoin} disabled={isActionLoading}><UserPlus className="mr-2 h-4 w-4" /> {community?.privacy === 'public' ? 'Join Community' : 'Request to Join'}</Button>;
    }
  }


  if (isLoading) {
    return <PageSkeleton />;
  }

  if (!community) {
    return <div className="text-center p-10">Community not found.</div>;
  }

  return (
    <div className="max-w-4xl mx-auto">
      <Button variant="outline" onClick={() => router.back()} className="mb-6">
        <ArrowLeft className="mr-2 h-4 w-4" /> Back
      </Button>

      {/* Header Section */}
      <div className="relative w-full h-48 md:h-64 rounded-lg overflow-hidden bg-muted">
        <Image src={community.imageUrl || 'https://placehold.co/800x250.png'} alt={`${community.name} banner`} fill style={{ objectFit: 'cover' }} priority />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
        <div className="absolute bottom-4 left-4 text-white">
          <h1 className="text-3xl md:text-4xl font-bold drop-shadow-md">{community.name}</h1>
          <div className="flex items-center gap-1.5 mt-1 text-sm bg-black/30 px-2 py-1 rounded-full backdrop-blur-sm">
            {community.privacy === 'public' ? <Globe className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span>{community.privacy === 'public' ? 'Public' : 'Private'} Community</span>
          </div>
        </div>
      </div>

      {/* Info & Actions */}
      <Card className="my-6 shadow-md">
        <CardContent className="p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <p className="text-muted-foreground mb-3">{community.description}</p>
            <div className="flex flex-wrap gap-2 items-center text-sm">
              <span className="flex items-center gap-1 text-muted-foreground"><Users className="w-4 h-4 text-primary" /> <strong>{community.memberCount}</strong> members</span>
              <span className="text-muted-foreground">•</span>
              <span className="flex items-center gap-1 text-muted-foreground">Created by <strong>{community.creatorName}</strong></span>
            </div>
            <div className="flex flex-wrap gap-1 mt-3">
              {community.tags.map(tag => <Badge key={tag} variant="secondary"><Hash className="w-3 h-3 mr-1" />{tag}</Badge>)}
            </div>
          </div>
          <div className="w-full md:w-auto flex-shrink-0">
            {renderActionButtons()}
          </div>
        </CardContent>
      </Card>

      {/* Posts Section */}
      <div className="space-y-6">
        <h2 className="text-2xl font-bold flex items-center gap-2"><Rss className="w-6 h-6 text-primary" /> Community Feed</h2>
        {membershipStatus !== 'member' && community.privacy === 'private' ? (
          <Card className="p-10 text-center text-muted-foreground">
            <Lock className="w-12 h-12 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-foreground">This is a private community.</h3>
            <p>Join the community to see and create posts.</p>
          </Card>
        ) : posts.length > 0 ? (
          posts.map(post => <PostCard key={post.id} post={post} />)
        ) : (
          <Card className="p-10 text-center text-muted-foreground">
            <h3 className="text-xl font-semibold text-foreground">No posts yet!</h3>
            <p>Be the first to share something in the community.</p>
            {membershipStatus === 'member' && (
              <Button asChild className="mt-4"><Link href={`/create-post?communityId=${community.id}`}>Create Post</Link></Button>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="max-w-4xl mx-auto animate-pulse">
      <Skeleton className="h-9 w-24 mb-6" />
      <Skeleton className="w-full h-56 rounded-lg" />
      <Card className="my-6">
        <CardContent className="p-4 flex justify-between items-center">
          <div className="space-y-3 flex-1">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <div className="flex gap-2"><Skeleton className="h-5 w-16 rounded-full" /><Skeleton className="h-5 w-20 rounded-full" /></div>
          </div>
          <Skeleton className="h-10 w-32 rounded-md" />
        </CardContent>
      </Card>
      <Skeleton className="h-8 w-48 mb-6" />
      <div className="space-y-6">
        <PostCardSkeleton />
        <PostCardSkeleton />
      </div>
    </div>
  );
}

function PostCardSkeleton() {
  return (
    <div className="p-4 border rounded-lg shadow-sm bg-card">
      <div className="flex items-center gap-3 mb-4">
        <Skeleton className="h-10 w-10 rounded-full" />
        <div>
          <Skeleton className="h-4 w-24 mb-1" />
          <Skeleton className="h-3 w-16" />
        </div>
      </div>
      <Skeleton className="h-4 w-full mb-2" />
      <Skeleton className="h-4 w-5/6 mb-4" />
    </div>
  )
}


