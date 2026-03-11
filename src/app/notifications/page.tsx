
"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Bell, Users, UserCheck } from 'lucide-react';
import type { Notification } from '@/types';
import { NotificationItem } from '@/components/notifications/notification-item';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/components/auth/auth-provider';
import { db } from '@/lib/firebase/client';
import { collection, query, where, orderBy, onSnapshot, Timestamp, doc, writeBatch, serverTimestamp, runTransaction } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';

export default function NotificationsPage() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Function to handle connection acceptance logic
  const handleAcceptedConnection = useCallback(async (notification: Notification) => {
    if (!currentUser || !notification.actor.id) return;

    try {
        await runTransaction(db, async (transaction) => {
            const currentUserConnectionRef = doc(db, 'users', currentUser.id, 'connections', notification.actor.id);
            const connectionDoc = await transaction.get(currentUserConnectionRef);

            // Only proceed if the connection doesn't already exist
            if (!connectionDoc.exists()) {
                transaction.set(currentUserConnectionRef, { connectedAt: serverTimestamp() });
            }

            // Mark the notification as read
            const notifRef = doc(db, 'notifications', notification.id);
            transaction.update(notifRef, { isRead: true, updatedAt: serverTimestamp() });
        });

    } catch (error) {
        console.error("Error finalizing connection from notification:", error);
    }
  }, [currentUser]);


  useEffect(() => {
    if (!currentUser?.id) {
      setIsLoading(false);
      setNotifications([]);
      return;
    }

    setIsLoading(true);
    const notificationsQuery = query(
      collection(db, "notifications"),
      where("recipientId", "==", currentUser.id),
      orderBy("createdAt", "desc")
    );

    const unsubscribe = onSnapshot(notificationsQuery, (snapshot) => {
      const fetchedNotifications: Notification[] = [];
      snapshot.forEach(doc => {
        const data = doc.data() as Omit<Notification, 'id'>;
        const notification: Notification = { 
          id: doc.id, 
          ...data,
          createdAt: (data.createdAt as Timestamp)?.toDate ? (data.createdAt as Timestamp).toDate() : new Date(),
          updatedAt: (data.updatedAt as Timestamp)?.toDate ? (data.updatedAt as Timestamp).toDate() : new Date(),
        };

        fetchedNotifications.push(notification);

        // If this is a connection acceptance, handle it
        if (notification.type === 'connection_accepted' && !notification.isRead) {
            handleAcceptedConnection(notification);
        }
      });
      setNotifications(fetchedNotifications);
      setIsLoading(false);
    }, (error) => {
      console.error("Error fetching notifications:", error);
      if (error.message.includes("indexes")) {
         toast({ 
            title: "Firestore Index Required", 
            description: "The query for notifications needs a composite index. Please check the developer console for a link to create it.",
            variant: "destructive",
            duration: 10000,
          });
      } else {
        toast({ title: "Error", description: "Could not fetch notifications.", variant: "destructive" });
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [currentUser?.id, toast, handleAcceptedConnection]);


  const handleUpdateNotification = useCallback((notificationId: string, updates: Partial<Notification>) => {
    setNotifications(prev => 
      prev.map(n => n.id === notificationId ? { ...n, ...updates } : n)
    );
  }, []);

  const handleDeleteNotification = useCallback((notificationId: string) => {
    setNotifications(prev => prev.filter(n => n.id !== notificationId));
  }, []);

  const friendActivityNotifications = notifications.filter(n => n.type?.startsWith('connection_'));
  const generalNotifications = notifications.filter(n => !n.type?.startsWith('connection_'));

  const renderNotificationList = (list: Notification[], emptyMessage: string) => {
    if (isLoading) {
      return (
        <div className="space-y-3 p-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="flex items-center space-x-4">
              <Skeleton className="h-10 w-10 rounded-full" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-[250px]" />
                <Skeleton className="h-3 w-[200px]" />
              </div>
            </div>
          ))}
        </div>
      );
    }
    if (list.length === 0) {
      return <p className="text-center text-muted-foreground p-6">{emptyMessage}</p>;
    }
    return (
      <div className="space-y-1">
        {list.map(notification => (
          <NotificationItem 
            key={notification.id} 
            notification={notification} 
            onUpdate={handleUpdateNotification} 
            onDelete={handleDeleteNotification}
          />
        ))}
      </div>
    );
  };

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-3xl font-bold mb-8 text-foreground flex items-center">
        <Bell className="w-8 h-8 mr-2 text-primary" />
        Notifications
      </h1>

      <Card className="shadow-md">
        <Tabs defaultValue="general" className="w-full">
          <CardHeader className="p-0 border-b">
            <TabsList className="grid w-full grid-cols-2 rounded-none h-14">
              <TabsTrigger value="general" className="rounded-none text-sm data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent">
                <Users className="w-5 h-5 mr-2" /> General
              </TabsTrigger>
              <TabsTrigger value="friend_activity" className="rounded-none text-sm data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent">
                <UserCheck className="w-5 h-5 mr-2" /> Friend Activity
              </TabsTrigger>
            </TabsList>
          </CardHeader>
          <CardContent className="p-0">
            <TabsContent value="general" className="m-0">
              {renderNotificationList(generalNotifications, "No general notifications yet.")}
            </TabsContent>
            <TabsContent value="friend_activity" className="m-0">
              {renderNotificationList(friendActivityNotifications, "No friend activity notifications yet.")}
            </TabsContent>
          </CardContent>
        </Tabs>
      </Card>
    </div>
  );
}
