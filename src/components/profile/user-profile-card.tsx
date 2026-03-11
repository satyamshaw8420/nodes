
"use client";

import type { User } from '@/types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MapPin, Briefcase, Sparkles, CalendarDays, UserCircle, UserPlus, MessageSquare, ShieldBan, ShieldCheck, AlertTriangle, EyeOff, ExternalLink, UserCheck as UserCheckIcon, ShieldAlert, Clock, UserX } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useAuth, useBlockedUsers } from '@/components/auth/auth-provider';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { useState, useEffect, useCallback, memo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { db } from '@/lib/firebase/client';
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  serverTimestamp,
  doc,
  setDoc,
  deleteDoc,
  or,
  limit,
  getDoc,
  and,
  writeBatch,
  onSnapshot,
} from 'firebase/firestore';


interface UserProfileCardProps {
  user: User;
  className?: string;
  isPageContext?: boolean;
}

type ConnectionStatus = "not_connected" | "pending_from_me" | "pending_from_them" | "connected";


const UserProfileCardComponent = ({ user, className, isPageContext = false }: UserProfileCardProps) => {
  const { user: currentUser } = useAuth();
  const { blockedUserIds, toggleBlock: toggleBlockInContext } = useBlockedUsers();
  const router = useRouter();
  const { toast } = useToast();
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('not_connected');
  const [formattedJoinedDate, setFormattedJoinedDate] = useState<string>('');
  const [isRemovingConnection, setIsRemovingConnection] = useState(false);

  const isBlockedByCurrentUser = blockedUserIds.has(user.id);

  useEffect(() => {
    if (user.joinedDate) {
      setFormattedJoinedDate(formatDistanceToNow(new Date(user.joinedDate), { addSuffix: true }));
    }
  }, [user.joinedDate]);

  const [isConnected, setIsConnected] = useState(false);
  const [hasSentRequest, setHasSentRequest] = useState(false);
  const [hasReceivedRequest, setHasReceivedRequest] = useState(false);

  // Derive connectionStatus from real-time state
  useEffect(() => {
    if (isConnected) {
      setConnectionStatus('connected');
    } else if (hasSentRequest) {
      setConnectionStatus('pending_from_me');
    } else if (hasReceivedRequest) {
      setConnectionStatus('pending_from_them');
    } else {
      setConnectionStatus('not_connected');
    }
  }, [isConnected, hasSentRequest, hasReceivedRequest]);

  // Effect to set up real-time listeners
  useEffect(() => {
    if (!currentUser || currentUser.id === user.id) return;

    // 1. Connection Listener (users/{currentUserId}/connections/{targetUserId})
    const connectionUnsub = onSnapshot(doc(db, 'users', currentUser.id, 'connections', user.id), (docSnapshot) => {
      setIsConnected(docSnapshot.exists());
    }, (error) => {
      console.error("Error listening to connection status:", error);
    });

    // 2. Sent Requests Listener (friendRequests where from=me, to=them, status=pending)
    const requestsRef = collection(db, "friendRequests");
    const sentQuery = query(requestsRef, and(
      where("fromUserId", "==", currentUser.id),
      where("toUserId", "==", user.id),
      where("status", "==", "pending")
    ));

    const sentUnsub = onSnapshot(sentQuery, (snapshot) => {
      setHasSentRequest(!snapshot.empty);
    }, (error) => {
      console.error("Error listening to sent requests:", error);
    });

    // 3. Received Requests Listener (friendRequests where from=them, to=me, status=pending)
    const receivedQuery = query(requestsRef, and(
      where("fromUserId", "==", user.id),
      where("toUserId", "==", currentUser.id),
      where("status", "==", "pending")
    ));

    const receivedUnsub = onSnapshot(receivedQuery, (snapshot) => {
      setHasReceivedRequest(!snapshot.empty);
    }, (error) => {
      console.error("Error listening to received requests:", error);
    });

    return () => {
      connectionUnsub();
      sentUnsub();
      receivedUnsub();
    };
  }, [currentUser, user.id]);


  const getInitials = (name: string) => {
    if (!name) return '?';
    const names = name.split(' ');
    return names.map((n) => n[0]).join('').toUpperCase();
  };

  const isCurrentUserProfile = currentUser?.id === user.id;

  const handleConnect = useCallback(async () => {
    if (!currentUser) {
      toast({ title: "Login Required", description: "Please log in to connect.", variant: "destructive" });
      return;
    }
    if (connectionStatus !== 'not_connected') {
      toast({ title: "Request Pending", description: "A connection request is already pending.", variant: "default" });
      return;
    }

    try {
      // Create the friend request
      await addDoc(collection(db, "friendRequests"), {
        fromUserId: currentUser.id,
        toUserId: user.id,
        status: "pending",
        createdAt: serverTimestamp(),
      });

      // Create a notification for the recipient
      await addDoc(collection(db, "notifications"), {
        recipientId: user.id,
        actor: {
          id: currentUser.id,
          name: currentUser.name,
          avatarUrl: currentUser.avatarUrl,
        },
        type: 'connection_request',
        message: 'sent you a connection request.',
        isRead: false,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        targetLink: '/connections',
      });

      setConnectionStatus('pending_from_me');
      toast({ title: 'Connection Request Sent', description: `Your request to connect with ${user.name} has been sent.`, variant: "default" });
    } catch (error) {
      console.error("Error sending connection request:", error);
      toast({ title: 'Error', description: 'Could not send connection request. Please try again.', variant: "destructive" });
    }
  }, [currentUser, user.id, user.name, toast, connectionStatus]);

  const createOrGetChat = async (targetUser: User): Promise<string | null> => {
    if (!currentUser) return null;

    const chatsRef = collection(db, 'chats');
    const sortedIds = [currentUser.id, targetUser.id].sort();
    const chatId = sortedIds.join('_'); // Create a predictable chat ID
    const chatDocRef = doc(db, 'chats', chatId);

    // 1. Try to find an existing chat by participantIds (more robust than just ID check)
    try {
      const chatQuery = query(chatsRef, where('participantIds', '==', sortedIds));
      const chatQuerySnapshot = await getDocs(chatQuery);

      if (!chatQuerySnapshot.empty) {
        return chatQuerySnapshot.docs[0].id;
      }
    } catch (error) {
      console.error("Error querying existing chat:", error);
      // Fallback to checking by ID if query fails (e.g. index issue, though we fixed it)
      const chatDocSnapshot = await getDoc(chatDocRef);
      if (chatDocSnapshot.exists()) {
        return chatDocSnapshot.id;
      }
    }

    try {
      await setDoc(chatDocRef, {
        participantIds: sortedIds,
        participants: [
          {
            id: currentUser.id,
            name: currentUser.name || 'User',
            avatarUrl: currentUser.avatarUrl || 'https://placehold.co/200x200.png',
            email: currentUser.email || ''
          },
          {
            id: targetUser.id,
            name: targetUser.name || 'User',
            avatarUrl: targetUser.avatarUrl || 'https://placehold.co/200x200.png',
            email: targetUser.email || ''
          },
        ],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return chatId;
    } catch (error) {
      console.error("Error creating chat:", error);
      toast({ title: "Error", description: "Could not create a new chat.", variant: "destructive" });
      return null;
    }
  };

  const handleMessage = async () => {
    if (!currentUser) {
      toast({ title: 'Login Required', description: 'Please log in to send messages.', variant: 'destructive' });
      return;
    }
    const chatId = await createOrGetChat(user);
    if (chatId) {
      router.push(`/messages/${chatId}`);
    }
  };

  const performBlockToggle = useCallback(async () => {
    if (!currentUser || currentUser.id === user.id) return;

    const blockRef = doc(db, 'users', currentUser.id, 'blocked', user.id);
    const currentlyBlocked = isBlockedByCurrentUser;

    toggleBlockInContext(user.id);

    try {
      if (currentlyBlocked) {
        await deleteDoc(blockRef);
        toast({ title: 'User Unblocked', description: `${user.name} has been unblocked.` });
      } else {
        await setDoc(blockRef, { timestamp: serverTimestamp() });
        toast({ title: 'User Blocked', description: `${user.name} has been blocked.`, variant: 'destructive' });
      }
    } catch (error) {
      toggleBlockInContext(user.id); // Revert UI on failure
      console.error("Error toggling block status:", error);
      toast({ title: "Error", description: "Could not update block status.", variant: "destructive" });
    }

  }, [currentUser, user.id, user.name, toast, isBlockedByCurrentUser, toggleBlockInContext]);

  const handleRemoveConnection = useCallback(async () => {
    if (!currentUser) {
      toast({ title: 'Login Required', description: 'Please log in to manage connections.', variant: 'destructive' });
      return;
    }

    setIsRemovingConnection(true);
    try {
      // Use batch write to ensure atomicity
      const batch = writeBatch(db);

      // Remove connection from current user's subcollection
      const currentUserConnectionRef = doc(db, 'users', currentUser.id, 'connections', user.id);
      batch.delete(currentUserConnectionRef);

      // Remove connection from the other user's subcollection (bidirectional)
      const otherUserConnectionRef = doc(db, 'users', user.id, 'connections', currentUser.id);
      batch.delete(otherUserConnectionRef);

      await batch.commit();

      setConnectionStatus('not_connected');
      toast({
        title: 'Connection Removed',
        description: `You have removed ${user.name} from your connections.`,
      });
    } catch (error) {
      console.error("Error removing connection:", error);
      toast({
        title: 'Error',
        description: 'Could not remove connection. Please try again.',
        variant: 'destructive'
      });
    } finally {
      setIsRemovingConnection(false);
    }
  }, [currentUser, user.id, user.name, toast]);

  const getConnectButton = () => {
    switch (connectionStatus) {
      case 'connected':
        return (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                size="sm"
                variant="destructive"
                className="w-full min-w-[140px]"
                disabled={isRemovingConnection}
              >
                <UserX className="mr-2 h-4 w-4" />
                <span className="truncate">{isRemovingConnection ? 'Removing...' : 'Remove Connection'}</span>
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove Connection?</AlertDialogTitle>
                <AlertDialogDescription>
                  Are you sure you want to remove {user.name} from your connections?
                  You will no longer be able to message them directly, and they will be removed from your network.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleRemoveConnection}
                  className="bg-destructive hover:bg-destructive/90"
                >
                  Remove Connection
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        );
      case 'pending_from_me':
        return <Button size="sm" className="w-full sm:flex-1" variant="outline" disabled><Clock className="mr-2 h-4 w-4" /> Request Sent</Button>;
      case 'pending_from_them':
        return <Button size="sm" className="w-full sm:flex-1" onClick={() => router.push('/connections')}><UserPlus className="mr-2 h-4 w-4" /> Respond to Request</Button>;
      case 'not_connected':
      default:
        return <Button size="sm" className="w-full sm:flex-1" onClick={handleConnect} disabled={isBlockedByCurrentUser}><UserPlus className="mr-2 h-4 w-4" /> Connect</Button>;
    }
  };


  if (!isCurrentUserProfile && isBlockedByCurrentUser && isPageContext) {
    return (
      <Card className={cn("shadow-lg border-destructive", className)}>
        <CardHeader className="flex flex-col items-center text-center p-6 bg-destructive/10">
          <Avatar className="h-24 w-24 mb-4 ring-2 ring-destructive ring-offset-2 ring-offset-background" data-ai-hint="blocked user avatar">
            <AvatarImage src={user.avatarUrl} alt={user.name} />
            <AvatarFallback>{getInitials(user.name)}</AvatarFallback>
          </Avatar>
          <CardTitle className="text-2xl">{user.name}</CardTitle>
          <Badge variant="destructive" className="mt-2">Blocked</Badge>
        </CardHeader>
        <CardContent className="p-6 text-center">
          <EyeOff className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
          <p className="text-muted-foreground">You have blocked this user. Unblock to see their profile and posts.</p>
        </CardContent>
        <CardFooter className="flex justify-center p-4 border-t bg-muted/20">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button size="sm" variant="secondary" className="w-full sm:w-auto">
                <ShieldCheck className="mr-2 h-4 w-4" /> Unblock
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center">
                  <AlertTriangle className="mr-2 h-5 w-5 text-primary" /> Unblock User?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  Are you sure you want to unblock {user.name}? They will be able to see your profile and posts again, and you will see theirs.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={performBlockToggle}>
                  Unblock
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardFooter>
      </Card>
    );
  }


  return (
    <Card className={cn("shadow-lg flex flex-col h-full overflow-hidden", className)}>
      {isPageContext && (
        <div className="relative w-full h-40 md:h-52 bg-gradient-to-br from-primary/20 via-background to-secondary/20 border-b overflow-hidden" data-ai-hint="profile background banner">
          {user.backgroundUrl && (
            <Image
              src={user.backgroundUrl}
              alt={`${user.name}'s background`}
              fill
              style={{ objectFit: 'cover' }}
              priority={true}
            />
          )}
          {/* Subtle overlay for better text contrast if we ever add text here */}
          <div className="absolute inset-0 bg-black/10" />
        </div>
      )}
      <CardHeader className={cn(
        "flex flex-col items-center text-center",
        isPageContext
          ? "p-6 pt-0 -mt-12 z-10 relative"
          : "p-4 bg-muted/30"
      )}>
        <Avatar
          className={cn(
            "ring-4 ring-background ring-offset-0",
            isPageContext ? "h-24 w-24 mb-3" : "h-16 w-16 mb-2 ring-2 ring-primary"
          )}
          data-ai-hint="person avatar"
        >
          <AvatarImage src={user.avatarUrl} alt={user.name} />
          <AvatarFallback>{getInitials(user.name)}</AvatarFallback>
        </Avatar>
        <div className="flex items-center">
          <CardTitle className={cn(isPageContext ? "text-2xl" : "text-lg font-semibold")}>{user.name}</CardTitle>
          {user.isVerified && (
            <ShieldCheck className={cn("w-5 h-5 text-green-500 ml-2 shrink-0", isPageContext ? "mt-1" : "")} />
          )}
        </div>

        {isPageContext ? (
          <>
            <CardDescription className="flex items-center gap-1 text-sm text-muted-foreground">
              <UserCircle className="w-4 h-4" /> {user.domain}{user.stream ? ` - ${user.stream}` : ''}
            </CardDescription>
            <div className="text-xs text-muted-foreground mt-1">
              Joined {formattedJoinedDate || <Skeleton className="h-3 w-20 inline-block" />}
            </div>
          </>
        ) : (
          <CardDescription className="flex flex-col items-center gap-0.5 text-xs text-muted-foreground mt-1">
            <span className="flex items-center gap-1"><Briefcase className="w-3 h-3" /> {user.domain}</span>
            <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> Radius: {user.radiusPreference}km</span>
          </CardDescription>
        )}
      </CardHeader>

      <CardContent className={cn("flex-grow space-y-3", isPageContext ? "p-6" : "p-4 pt-2")}>
        {(isPageContext && user.bio) && (
          <div>
            <h4 className="font-semibold mb-1 text-sm text-foreground">Bio</h4>
            <p className={cn("text-sm text-muted-foreground", "line-clamp-3")}>
              {user.bio}
            </p>
          </div>
        )}

        {isPageContext && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="flex items-start gap-2">
              <Briefcase className="w-4 h-4 mt-0.5 text-primary shrink-0" />
              <div><span className="font-medium">Domain:</span> {user.domain}</div>
            </div>
            <div className="flex items-start gap-2">
              <Briefcase className="w-4 h-4 mt-0.5 text-primary shrink-0" />
              <div><span className="font-medium">Stream:</span> {user.stream}</div>
            </div>
            {user.location && (
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 mt-0.5 text-primary shrink-0" />
                <div><span className="font-medium">Location:</span> Approx. {user.radiusPreference}km radius</div>
              </div>
            )}
            <div className="flex items-start gap-2">
              <CalendarDays className="w-4 h-4 mt-0.5 text-primary shrink-0" />
              <div><span className="font-medium">Radius Pref:</span> {user.radiusPreference} km</div>
            </div>
          </div>
        )}

        {isPageContext && (
          <h4 className="font-semibold mb-2 text-sm flex items-center gap-1 text-foreground">
            <Sparkles className="w-4 h-4 text-primary" /> Interests
          </h4>
        )}
        {(isPageContext || user.interests.length > 0) && (
          <div className="flex flex-wrap gap-1">
            {user.interests.slice(0, isPageContext ? user.interests.length : 2).map((interest) => (
              <Badge key={interest} variant="secondary" className="font-normal text-xs">{interest}</Badge>
            ))}
            {!isPageContext && user.interests.length > 2 && (
              <Badge variant="outline" className="font-normal text-xs">+{user.interests.length - 2} more</Badge>
            )}
            {user.interests.length === 0 && isPageContext && <p className="text-xs text-muted-foreground">No interests listed.</p>}
          </div>
        )}

        {isCurrentUserProfile && !user.isVerified && isPageContext && (
          <Card className="mt-6 border-primary/50 bg-primary/5">
            <CardContent className="p-4 text-center">
              <ShieldAlert className="w-8 h-8 text-primary mx-auto mb-2" />
              <p className="text-sm font-semibold text-foreground mb-1">Your account is not verified.</p>
              <p className="text-xs text-muted-foreground mb-3">Get verified to build trust and display a verification badge.</p>
              <Button asChild size="sm" variant="default">
                <Link href="/settings?tab=verification">
                  Get Verified
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}
        {!isCurrentUserProfile && !user.isVerified && isPageContext && (
          <div className="mt-4 flex items-center gap-2 p-3 rounded-md border border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>This user has not completed identity verification.</span>
          </div>
        )}

      </CardContent>

      {!isCurrentUserProfile && !isPageContext && (
        <CardFooter className="p-2 border-t bg-muted/20 flex items-center">
          <Link href={`/user/${user.id}`} passHref className="flex-1">
            <Button variant="outline" size="sm" className="w-full">
              <ExternalLink className="mr-2 h-4 w-4" /> View Profile
            </Button>
          </Link>
          {getConnectButton()}
        </CardFooter>
      )}

      {!isCurrentUserProfile && isPageContext && (
        <CardFooter className={cn(
          "gap-2 border-t bg-muted/20 mt-auto",
          "p-3 flex-col sm:flex-row"
        )}>
          <div className="flex flex-col sm:flex-row gap-2 w-full">
            {getConnectButton()}
            <Button size="sm" variant="outline" className="w-full sm:flex-1" onClick={handleMessage} disabled={isBlockedByCurrentUser}>
              <MessageSquare className="mr-2 h-4 w-4" /> Message
            </Button>
          </div>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                size="sm"
                variant={isBlockedByCurrentUser ? "secondary" : "destructive"}
                className="w-full sm:flex-1"
                disabled={isCurrentUserProfile}
              >
                {isBlockedByCurrentUser ? <ShieldCheck className="mr-2 h-4 w-4" /> : <ShieldBan className="mr-2 h-4 w-4" />}
                {isBlockedByCurrentUser ? 'Unblock' : 'Block'}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center">
                  <AlertTriangle className="mr-2 h-5 w-5 text-destructive" />
                  {isBlockedByCurrentUser ? 'Unblock User?' : 'Block User?'}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {isBlockedByCurrentUser
                    ? `Are you sure you want to unblock ${user.name}? They will be able to see your profile and posts again, and you will see theirs.`
                    : `Are you sure you want to block ${user.name}? You will no longer see their posts, and they won't be able to interact with you.`
                  }
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={performBlockToggle}
                  className={!isBlockedByCurrentUser ? 'bg-destructive hover:bg-destructive/90 text-destructive-foreground' : ''}
                >
                  {isBlockedByCurrentUser ? 'Unblock' : 'Block'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardFooter>
      )}
    </Card>
  );
}

export const UserProfileCard = memo(UserProfileCardComponent);
