
"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import type { User, Notification as NotificationType } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Users2, Lightbulb, Search, UserPlus, Mail, AlertTriangle, Clock } from 'lucide-react';
import { ConnectedUserCard } from '@/components/connections/connected-user-card';
import { IncomingRequestCard } from '@/components/connections/incoming-request-card';
import { PendingRequestCard } from '@/components/connections/pending-request-card';
import Link from 'next/link';
import { Skeleton } from '@/components/ui/skeleton';
import { db } from '@/lib/firebase/client';
import { collection, doc, getDocs, getDoc, query, where, writeBatch, deleteDoc, orderBy, Timestamp, onSnapshot } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';


async function getConnections(userId: string): Promise<User[]> {
  const connectionsRef = collection(db, 'users', userId, 'connections');
  const connectionsSnapshot = await getDocs(connectionsRef);
  const friendIds = connectionsSnapshot.docs.map(doc => doc.id);

  if (friendIds.length === 0) {
    return [];
  }

  const friendPromises = friendIds.map(id => getDoc(doc(db, 'users', id)));
  const friendDocs = await Promise.all(friendPromises);

  return friendDocs
    .filter(docSnap => docSnap.exists())
    .map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as User));
}

// Fetches friend requests where the current user is the recipient.
async function getIncomingRequests(userId: string): Promise<NotificationType[]> {
  const requestsRef = collection(db, 'friendRequests');
  const q = query(
    requestsRef,
    where('toUserId', '==', userId),
    where('status', '==', 'pending'),
    orderBy('createdAt', 'desc')
  );
  const snapshot = await getDocs(q);

  const requests: NotificationType[] = [];
  for (const requestDoc of snapshot.docs) {
    const data = requestDoc.data();
    const userDoc = await getDoc(doc(db, 'users', data.fromUserId));
    if (userDoc.exists()) {
      const userData = userDoc.data();
      requests.push({
        id: requestDoc.id,
        recipientId: data.toUserId,
        actor: {
          id: data.fromUserId,
          name: userData.name,
          avatarUrl: userData.avatarUrl,
        },
        type: 'connection_request',
        message: 'wants to connect with you.',
        isRead: false, // Not relevant for raw request, but maintains type
        status: 'pending',
        createdAt: (data.createdAt as Timestamp)?.toDate() || new Date(),
        updatedAt: (data.createdAt as Timestamp)?.toDate() || new Date(),
      });
    }
  }
  return requests;
}


// Fetches friend requests where the current user is the sender.
async function getPendingRequests(userId: string): Promise<NotificationType[]> {
  const requestsRef = collection(db, 'friendRequests');
  const q = query(
    requestsRef,
    where('fromUserId', '==', userId),
    where('status', '==', 'pending'),
    orderBy('createdAt', 'desc')
  );
  const snapshot = await getDocs(q);

  const requests: NotificationType[] = [];
  for (const requestDoc of snapshot.docs) {
    const data = requestDoc.data();
    const userDoc = await getDoc(doc(db, 'users', data.toUserId));
    if (userDoc.exists()) {
      const userData = userDoc.data();
      requests.push({
        id: requestDoc.id,
        recipientId: data.toUserId,
        actor: { // Overloading actor to pass recipient info for the card
          id: data.toUserId,
          name: userData.name,
          avatarUrl: userData.avatarUrl,
        },
        type: 'connection_request',
        message: 'Request sent to',
        isRead: true, // Not relevant for pending
        status: 'pending',
        createdAt: (data.createdAt as Timestamp)?.toDate() || new Date(),
        updatedAt: (data.createdAt as Timestamp)?.toDate() || new Date(),
      });
    }
  }
  return requests;
}


export default function ConnectionsPage() {
  const { user: currentUser, loading: authLoading } = useAuth();
  const { toast } = useToast();

  // State for data
  const [connectedFriends, setConnectedFriends] = useState<User[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<NotificationType[]>([]);
  const [pendingRequests, setPendingRequests] = useState<NotificationType[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Real-time listener for connections
  useEffect(() => {
    if (!currentUser) return;

    const connectionsRef = collection(db, 'users', currentUser.id, 'connections');
    const unsubscribe = onSnapshot(connectionsRef, async (snapshot) => {
      const friendIds = snapshot.docs.map(doc => doc.id);
      if (friendIds.length === 0) {
        setConnectedFriends([]);
        return;
      }
      // Fetch user data for each friend ID (could be optimized with a batched query or cache)
      const friendPromises = friendIds.map(id => getDoc(doc(db, 'users', id)));
      const friendDocs = await Promise.all(friendPromises);
      const friends = friendDocs
        .filter(docSnap => docSnap.exists())
        .map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as User));
      setConnectedFriends(friends);
    });

    return () => unsubscribe();
  }, [currentUser]);

  // Real-time listener for incoming requests
  useEffect(() => {
    if (!currentUser) return;

    const q = query(
      collection(db, 'friendRequests'),
      where('toUserId', '==', currentUser.id),
      where('status', '==', 'pending'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const requests: NotificationType[] = [];
      for (const requestDoc of snapshot.docs) {
        const data = requestDoc.data();
        // Fetch sender details
        const userDoc = await getDoc(doc(db, 'users', data.fromUserId));
        if (userDoc.exists()) {
          const userData = userDoc.data();
          requests.push({
            id: requestDoc.id,
            recipientId: data.toUserId,
            actor: {
              id: data.fromUserId,
              name: userData.name,
              avatarUrl: userData.avatarUrl,
            },
            type: 'connection_request',
            message: 'wants to connect with you.',
            isRead: false,
            status: 'pending',
            createdAt: (data.createdAt as Timestamp)?.toDate() || new Date(),
            updatedAt: (data.createdAt as Timestamp)?.toDate() || new Date(),
          });
        }
      }
      setIncomingRequests(requests);
    }, (error) => {
      console.error("Error listening to incoming requests:", error);
    });

    return () => unsubscribe();
  }, [currentUser]);

  // Real-time listener for pending (sent) requests
  useEffect(() => {
    if (!currentUser) {
      setIsLoading(false);
      return;
    }

    const q = query(
      collection(db, 'friendRequests'),
      where('fromUserId', '==', currentUser.id),
      where('status', '==', 'pending'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const requests: NotificationType[] = [];
      for (const requestDoc of snapshot.docs) {
        const data = requestDoc.data();
        // Fetch recipient details
        const userDoc = await getDoc(doc(db, 'users', data.toUserId));
        if (userDoc.exists()) {
          const userData = userDoc.data();
          requests.push({
            id: requestDoc.id,
            recipientId: data.toUserId,
            actor: { // Overloading actor to pass recipient info
              id: data.toUserId,
              name: userData.name,
              avatarUrl: userData.avatarUrl,
            },
            type: 'connection_request',
            message: 'Request sent to',
            isRead: true,
            status: 'pending',
            createdAt: (data.createdAt as Timestamp)?.toDate() || new Date(),
            updatedAt: (data.createdAt as Timestamp)?.toDate() || new Date(),
          });
        }
      }
      setPendingRequests(requests);
      setIsLoading(false); // Assume initial load is done after first snapshots
    }, (error) => {
      console.error("Error listening to pending requests:", error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [currentUser]);

  const handleUpdateRequest = (requestId: string, type: 'incoming' | 'pending') => {
    // No-op: Updates are handled automatically by onSnapshot listeners
  };

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-10 w-40" />
        </div>
        <div className="space-y-8">
          <div>
            <Skeleton className="h-8 w-1/3 mb-4" />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <CardSkeleton />
            </div>
          </div>
          <div>
            <Skeleton className="h-8 w-1/3 mb-4" />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <CardSkeleton />
              <CardSkeleton />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser && !authLoading) {
    return (
      <div className="text-center p-10 flex flex-col items-center gap-4">
        <Users2 className="mx-auto h-16 w-16 text-muted-foreground opacity-50" />
        <p className="text-lg text-muted-foreground">Please sign in to view your connections.</p>
        <Button asChild>
          <Link href="/signin">Sign In</Link>
        </Button>
      </div>
    );
  }

  const hasAnyConnections = connectedFriends.length > 0 || incomingRequests.length > 0 || pendingRequests.length > 0;

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-center mb-8 gap-4">
        <h1 className="text-3xl font-bold text-foreground flex items-center">
          <Users2 className="w-8 h-8 mr-2 text-primary" />
          My Network
        </h1>
        <Link href="/connections/suggest" passHref>
          <Button variant="outline" className="w-full sm:w-auto shadow-sm">
            <Lightbulb className="mr-2 h-4 w-4" /> Get AI Suggestions
          </Button>
        </Link>
      </div>

      {hasAnyConnections ? (
        <div className="space-y-12">
          {incomingRequests.length > 0 && (
            <section>
              <h2 className="text-2xl font-semibold mb-4 flex items-center">
                <Mail className="w-6 h-6 mr-3 text-accent" />
                Incoming Requests ({incomingRequests.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {incomingRequests.map(req => (
                  <IncomingRequestCard key={req.id} request={req} onUpdate={handleUpdateRequest} />
                ))}
              </div>
            </section>
          )}

          {pendingRequests.length > 0 && (
            <section>
              <h2 className="text-2xl font-semibold mb-4 flex items-center">
                <Clock className="w-6 h-6 mr-3 text-muted-foreground" />
                Pending Requests ({pendingRequests.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {pendingRequests.map(req => (
                  <PendingRequestCard key={req.id} request={req} onUpdate={handleUpdateRequest} />
                ))}
              </div>
            </section>
          )}

          {connectedFriends.length > 0 && (
            <section>
              <h2 className="text-2xl font-semibold mb-4">My Connections ({connectedFriends.length})</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {connectedFriends.map(friend => (
                  <ConnectedUserCard key={friend.id} user={friend} />
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <Card className="shadow-md border-dashed border-muted-foreground/30">
          <CardContent className="p-10 text-center flex flex-col items-center">
            <UserPlus className="mx-auto h-20 w-20 text-muted-foreground/70 mb-6" />
            <h3 className="text-2xl font-semibold mb-2 text-foreground">Find Your Peers</h3>
            <p className="text-muted-foreground mb-8 max-w-md">
              You haven&apos;t connected with anyone yet. Expand your network by searching for students or getting AI-powered suggestions.
            </p>
            <div className="flex flex-col sm:flex-row justify-center gap-4">
              <Button size="lg" asChild>
                <Link href="/search">
                  <Search className="mr-2 h-5 w-5" /> Search Students
                </Link>
              </Button>
              <Button variant="secondary" size="lg" asChild>
                <Link href="/connections/suggest">
                  <Lightbulb className="mr-2 h-5 w-5" /> AI Suggestions
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function CardSkeleton() {
  return (
    <Card className="shadow-sm overflow-hidden">
      <CardHeader className="flex flex-col items-center p-4 bg-muted/30">
        <Skeleton className="h-20 w-20 rounded-full mb-3" />
        <Skeleton className="h-6 w-3/4 mb-1" />
        <Skeleton className="h-4 w-1/2" />
      </CardHeader>
      <CardContent className="p-4 space-y-3">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <div className="flex flex-wrap gap-2 pt-1">
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>
      </CardContent>
      <div className="p-4 border-t flex gap-2">
        <Skeleton className="h-9 flex-1 rounded-md" />
        <Skeleton className="h-9 flex-1 rounded-md" />
      </div>
    </Card>
  );
}

