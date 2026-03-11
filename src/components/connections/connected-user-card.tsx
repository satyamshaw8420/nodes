
"use client";

import type { User } from '@/types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { UserCircle, MessageSquare, ExternalLink, UserX } from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/components/auth/auth-provider';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { memo, useCallback, useState } from 'react';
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
import { db } from '@/lib/firebase/client';
import {
  collection,
  query,
  where,
  getDocs,
  doc,
  setDoc,
  serverTimestamp,
  deleteDoc,
} from 'firebase/firestore';


interface ConnectedUserCardProps {
  user: User;
}

const ConnectedUserCardComponent = ({ user }: ConnectedUserCardProps) => {
  const { user: currentUser } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [isRemoving, setIsRemoving] = useState(false);

  const getInitials = (name: string) => {
    const names = name.split(' ');
    return names.map((n) => n[0]).join('').toUpperCase();
  };

  const createOrGetChat = async (targetUser: User): Promise<string | null> => {
    if (!currentUser) return null;

    const chatsRef = collection(db, 'chats');
    const sortedIds = [currentUser.id, targetUser.id].sort();
    const chatId = sortedIds.join('_'); // Create a predictable chat ID
    const chatDocRef = doc(db, 'chats', chatId);

    const chatDoc = await getDocs(query(chatsRef, where('participantIds', '==', sortedIds)));

    if (!chatDoc.empty) {
      return chatDoc.docs[0].id;
    }

    try {
      await setDoc(chatDocRef, {
        participantIds: sortedIds,
        participants: [
          { id: currentUser.id, name: currentUser.name, avatarUrl: currentUser.avatarUrl, email: currentUser.email || '' },
          { id: targetUser.id, name: targetUser.name, avatarUrl: targetUser.avatarUrl, email: targetUser.email || '' },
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

  const handleMessage = useCallback(async () => {
    if (!currentUser) {
      toast({ title: 'Login Required', description: 'Please log in to send messages.', variant: 'destructive' });
      return;
    }
    const chatId = await createOrGetChat(user);
    if (chatId) {
      router.push(`/messages/${chatId}`);
    }
  }, [currentUser, user, toast, router]);

  const handleRemoveConnection = useCallback(async () => {
    if (!currentUser) {
      toast({ title: 'Login Required', description: 'Please log in to manage connections.', variant: 'destructive' });
      return;
    }

    setIsRemoving(true);
    try {
      // Remove connection from current user's subcollection
      const currentUserConnectionRef = doc(db, 'users', currentUser.id, 'connections', user.id);
      await deleteDoc(currentUserConnectionRef);

      // Remove connection from the other user's subcollection (bidirectional)
      const otherUserConnectionRef = doc(db, 'users', user.id, 'connections', currentUser.id);
      await deleteDoc(otherUserConnectionRef);

      toast({
        title: 'Connection Removed',
        description: `You have removed ${user.name} from your connections.`,
      });

      // Refresh the page to update the connections list
      router.refresh();
    } catch (error) {
      console.error("Error removing connection:", error);
      toast({
        title: 'Error',
        description: 'Could not remove connection. Please try again.',
        variant: 'destructive'
      });
    } finally {
      setIsRemoving(false);
    }
  }, [currentUser, user.id, user.name, toast, router]);

  return (
    <Card className="shadow-md hover:shadow-lg transition-shadow duration-300 overflow-hidden">
      <CardHeader className="flex flex-col items-center p-4 bg-muted/30">
        <Avatar className="h-20 w-20 mb-3 ring-2 ring-primary ring-offset-2 ring-offset-background" data-ai-hint="connected user avatar">
          <AvatarImage src={user.avatarUrl} alt={user.name} />
          <AvatarFallback>{getInitials(user.name)}</AvatarFallback>
        </Avatar>
        <h3 className="text-lg font-semibold text-foreground truncate w-full text-center">{user.name}</h3>
        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <UserCircle className="w-3 h-3" /> {user.domain} - {user.stream}
        </p>
      </CardHeader>
      <CardContent className="p-4">
        <p className="text-sm text-muted-foreground mb-3 line-clamp-2 h-10">
          {user.bio || 'No bio provided.'}
        </p>
        <div className="flex flex-wrap gap-1">
          {user.interests.slice(0, 2).map((interest) => (
            <Badge key={interest} variant="secondary" className="text-xs">{interest}</Badge>
          ))}
          {user.interests.length > 2 && (
            <Badge variant="secondary" className="text-xs">+{user.interests.length - 2} more</Badge>
          )}
        </div>
      </CardContent>
      <CardFooter className="p-3 border-t bg-background/50 flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2 w-full">
          <Link href={`/user/${user.id}`} passHref className="w-full">
            <Button
              variant="outline"
              size="sm"
              className="w-full transition-all duration-200 hover:bg-secondary/50 hover:border-sidebar-accent active:scale-95 text-xs sm:text-sm font-medium"
            >
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Profile
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={handleMessage}
            className="w-full transition-all duration-200 active:scale-95 text-xs sm:text-sm font-medium bg-primary/90 hover:bg-primary shadow-sm hover:shadow"
          >
            <MessageSquare className="mr-1.5 h-3.5 w-3.5" /> Message
          </Button>
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              size="sm"
              variant="destructive"
              className="w-full transition-all duration-200 active:scale-95 text-xs sm:text-sm font-medium bg-red-500 hover:bg-red-600 shadow-sm hover:shadow-md"
              disabled={isRemoving}
            >
              <UserX className="mr-1.5 h-3.5 w-3.5" />
              <span className="truncate">{isRemoving ? 'Removing Connection...' : 'Remove Connection'}</span>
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
                className="bg-destructive hover:bg-destructive/90 transition-colors"
              >
                Remove Connection
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardFooter>
    </Card>
  );
}

export const ConnectedUserCard = memo(ConnectedUserCardComponent);
