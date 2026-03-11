
"use client";

import React, { useEffect, useState, memo, useCallback } from 'react';
import Link from 'next/link';
import type { Notification, User } from '@/types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { formatDistanceToNow } from 'date-fns';
import { doc, updateDoc, writeBatch, collection, getDoc, runTransaction, increment, serverTimestamp, addDoc, deleteDoc } from 'firebase/firestore';
import { useAuth } from '../auth/auth-provider';
import { Check, X, ChevronRight, UserPlus, Trash2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase/client';

interface NotificationItemProps {
  notification: Notification;
  onUpdate: (notificationId: string, updates: Partial<Notification>) => void;
  onDelete: (notificationId: string) => void;
}

const NotificationItemComponent = ({ notification, onUpdate, onDelete }: NotificationItemProps) => {
  const [formattedTimestamp, setFormattedTimestamp] = useState<string>('');
  const { toast } = useToast();
  const { user: currentUser } = useAuth();


  useEffect(() => {
    if (notification.createdAt) {
      const date = (notification.createdAt as any).toDate ? (notification.createdAt as any).toDate() : new Date(notification.createdAt as any);
      setFormattedTimestamp(formatDistanceToNow(date, { addSuffix: true }));
    }
  }, [notification.createdAt]);

  const getInitials = (name: string) => {
    if (!name) return '?';
    const names = name.split(' ');
    return names.map((n) => n[0]).join('').toUpperCase();
  };

  const handleMarkAsRead = async () => {
    if (notification.isRead) return;
    try {
        await updateDoc(doc(db, 'notifications', notification.id), { isRead: true });
        onUpdate(notification.id, { isRead: true });
    } catch (error) {
        console.error("Error marking notification as read:", error);
    }
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      await deleteDoc(doc(db, 'notifications', notification.id));
      onDelete(notification.id);
      toast({ description: "Notification removed." });
    } catch (error) {
      console.error("Error deleting notification:", error);
      toast({ title: "Error", description: "Could not remove notification.", variant: "destructive" });
    }
  };

  const handleCommunityAction = async (action: 'accepted' | 'declined') => {
    if (!currentUser || !notification.communityId) return;

    try {
      if (action === 'accepted') {
        await runTransaction(db, async (transaction) => {
          const communityRef = doc(db, 'communities', notification.communityId!);
          const memberRef = doc(communityRef, 'members', notification.actor.id);
          const notifRef = doc(db, 'notifications', notification.id);

          const communityDoc = await transaction.get(communityRef);
          if (!communityDoc.exists()) throw "Community does not exist!";

          transaction.set(memberRef, { joinedAt: serverTimestamp() });
          transaction.update(communityRef, { memberCount: communityDoc.data().memberCount + 1 });
          transaction.update(notifRef, { status: 'accepted', isRead: true, updatedAt: serverTimestamp() });
        });

        // Notify the requester
        await addDoc(collection(db, 'notifications'), {
          recipientId: notification.actor.id,
          actor: { id: currentUser.id, name: currentUser.name, avatarUrl: currentUser.avatarUrl },
          type: 'system',
          message: `Your request to join the community "${notification.message.split(': ').pop()}" has been accepted.`,
          isRead: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

      } else {
        await updateDoc(doc(db, 'notifications', notification.id), {
          status: 'declined',
          isRead: true,
          updatedAt: serverTimestamp()
        });
      }

      onUpdate(notification.id, { status: action, isRead: true });
      toast({ title: `Request ${action}`, description: `Successfully ${action} the request.` });

    } catch (error) {
      console.error("Error handling community request:", error);
      toast({ title: "Error", description: "Something went wrong.", variant: "destructive" });
    }
  };

  const renderActionButtons = () => {
    if (notification.type === 'community_request' && notification.status === 'pending') {
      return (
        <div className="flex gap-2 mt-3" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" onClick={() => handleCommunityAction('accepted')} className="bg-green-600 hover:bg-green-700 h-8">
            <Check className="mr-1 h-3 w-3" /> Accept
          </Button>
          <Button size="sm" variant="outline" onClick={() => handleCommunityAction('declined')} className="h-8 border-destructive text-destructive hover:bg-destructive/10">
            <X className="mr-1 h-3 w-3" /> Decline
          </Button>
        </div>
      );
    }
    return null;
  };

  const content = (
    <div
      onClick={handleMarkAsRead}
      className={cn(
        "flex items-start p-4 space-x-4 rounded-lg transition-colors group relative",
        !notification.isRead ? "bg-primary/10" : "bg-card",
        notification.targetLink ? "hover:bg-muted/50 cursor-pointer" : "cursor-default"
      )}
    >
      {!notification.isRead && (
        <div className="w-2 h-2 mt-4 rounded-full bg-primary shrink-0" aria-label="Unread notification"></div>
      )}
      <div className="flex-shrink-0 pt-1">
        <Avatar className="h-10 w-10" data-ai-hint="user avatar">
          <AvatarImage src={notification.actor.avatarUrl} alt={notification.actor.name} />
          <AvatarFallback>{getInitials(notification.actor.name)}</AvatarFallback>
        </Avatar>
      </div>
      <div className="flex-grow min-w-0">
        <div className="text-sm">
          <Link href={`/user/${notification.actor.id}`} className="font-semibold hover:underline" onClick={(e) => e.stopPropagation()}>
            {notification.actor.name}
          </Link>
          {' '}{notification.message}
        </div>
        <div className="text-xs text-muted-foreground">
          {formattedTimestamp || <Skeleton className="h-3 w-20 inline-block" />}
        </div>
        {renderActionButtons()}
         {notification.status && notification.status !== 'pending' && (
            <p className="text-xs text-muted-foreground italic mt-1 capitalize">
                Connection {notification.status}.
            </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {notification.targetLink && (
          <ChevronRight className="h-5 w-5 text-muted-foreground shrink-0" />
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
          onClick={handleDelete}
          aria-label="Delete notification"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );

  if (notification.targetLink) {
    return (
      <Link href={notification.targetLink} className="block">
        {content}
      </Link>
    );
  }

  return <div className="block">{content}</div>;
}

export const NotificationItem = memo(NotificationItemComponent);
