
"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { MessageBubble } from '@/components/messages/message-bubble';
import { MessageInput } from '@/components/messages/message-input';
import type { Chat, Message as MessageType } from '@/types';
import { ArrowLeft, Phone, Video, MoreVertical } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/components/auth/auth-provider';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase/client';
import {
  doc,
  collection,
  query,
  orderBy,
  onSnapshot,
  addDoc,
  serverTimestamp,
  updateDoc,
  Timestamp,
  increment,
  getDoc
} from 'firebase/firestore';

interface ChatViewProps {
    chatId: string;
}

export function ChatView({ chatId }: ChatViewProps) {
  const router = useRouter();
  const { user: currentUser } = useAuth();
  const { toast } = useToast();

  const [chatDetails, setChatDetails] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<MessageType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!currentUser || !chatId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const chatDocRef = doc(db, 'chats', chatId);

    // Main listener for both chat details and messages
    const unsubscribeChat = onSnapshot(chatDocRef, async (chatDoc) => {
      if (!chatDoc.exists()) {
        toast({ title: "Error", description: "Chat not found.", variant: "destructive" });
        router.push('/messages');
        return;
      }

      const chatData = chatDoc.data() as Omit<Chat, 'id'>;
      if (!chatData.participantIds.includes(currentUser.id)) {
        toast({ title: "Access Denied", description: "You are not a participant of this chat.", variant: "destructive" });
        router.push('/messages');
        return;
      }
      
      const participants = chatData.participants?.map(p => ({
            ...p,
            email: p.email || '' 
      })) || [];

      setChatDetails({ id: chatDoc.id, ...chatData, participants });
      
      // When chat is opened, reset unread count for current user
      const unreadCountField = `unreadCount.${currentUser.id}`;
      if (chatData.unreadCount && chatData.unreadCount[currentUser.id] > 0) {
        await updateDoc(chatDocRef, {
          [unreadCountField]: 0
        });
      }


      // Once we have chat details and confirmed access, listen for messages
      const messagesQuery = query(
        collection(db, 'chats', chatId, 'messages'),
        orderBy('timestamp', 'asc')
      );

      const unsubscribeMessages = onSnapshot(messagesQuery, (querySnapshot) => {
        const fetchedMessages: MessageType[] = [];
        querySnapshot.forEach((doc) => {
          const data = doc.data();
          fetchedMessages.push({
            id: doc.id,
            chatId: chatId,
            senderId: data.senderId,
            senderName: data.senderName,
            senderAvatarUrl: data.senderAvatarUrl,
            content: data.content,
            timestamp: data.timestamp as Timestamp,
            participantIds: data.participantIds || [],
          });
        });
        setMessages(fetchedMessages);
        setIsLoading(false); // Set loading to false only after messages are loaded
      }, (error) => {
        console.error("Error fetching messages:", error);
        toast({ title: "Error", description: "Could not load messages.", variant: "destructive" });
        setIsLoading(false);
      });
      
      // Return the nested unsubscribe function
      return () => unsubscribeMessages();

    }, (error) => {
      console.error("Error fetching chat details:", error);
      toast({ title: "Error", description: "Could not load chat details.", variant: "destructive" });
      setIsLoading(false);
    });

    return () => unsubscribeChat();
  }, [chatId, currentUser, router, toast]);

  // Auto-scrolling effect
  useEffect(() => {
    if (scrollAreaRef.current) {
      const viewport = scrollAreaRef.current.querySelector('div[data-radix-scroll-area-viewport]');
      if (viewport) {
        viewport.scrollTop = viewport.scrollHeight;
      }
    }
  }, [messages]);

  const handleSendMessage = async (content: string) => {
    if (!currentUser || !chatId || !chatDetails) {
      toast({ title: "Cannot send message", description: "User not authenticated or chat not loaded.", variant: "destructive" });
      return;
    }

    const senderName = currentUser.name || "User";
    const senderAvatarUrl = currentUser.avatarUrl || `https://placehold.co/40x40.png`;
    const otherParticipant = chatDetails.participants.find(p => p.id !== currentUser.id);

    try {
      // Add new message to the subcollection
      await addDoc(collection(db, 'chats', chatId, 'messages'), {
        senderId: currentUser.id,
        senderName: senderName,
        senderAvatarUrl: senderAvatarUrl,
        content,
        timestamp: serverTimestamp(),
      });

      // Update the parent chat document with last message details
      // and increment unread count for the other participant
      const chatDocRef = doc(db, 'chats', chatId);
      const updates: any = {
        lastMessage: {
          content: content,
          senderId: currentUser.id,
          timestamp: serverTimestamp(),
        },
        updatedAt: serverTimestamp(),
      };
      
      if(otherParticipant) {
        updates[`unreadCount.${otherParticipant.id}`] = increment(1);
      }

      await updateDoc(chatDocRef, updates);

    } catch (error) {
      console.error("Error sending message:", error);
      toast({ title: "Error", description: "Could not send message.", variant: "destructive" });
    }
  };

  if (isLoading) {
    return <ChatPageSkeleton />;
  }

  if (!chatDetails || !currentUser) {
    return <div className="text-center p-10">Chat not found or user not logged in.</div>;
  }

  const otherParticipant = chatDetails.participants.find(p => p.id !== currentUser.id) || chatDetails.participants[0];
  const getInitials = (name: string | undefined) => {
    if (!name) return "?";
    return name.split(' ').map(n => n[0]).join('').toUpperCase();
  };

  return (
    <div className="flex flex-col h-[calc(100vh-var(--header-height,0px)-6rem)] md:h-[calc(100vh-var(--header-height,0px)-4rem)] max-w-3xl mx-auto">
      <Card className="flex-1 flex flex-col shadow-xl overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between p-3 border-b bg-card">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => router.back()} className="md:hidden">
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <Link href={`/user/${otherParticipant?.id}`} className="flex items-center gap-3 hover:opacity-80 transition-opacity">
                <Avatar className="h-10 w-10" data-ai-hint="chat partner avatar">
                    <AvatarImage src={otherParticipant?.avatarUrl} alt={otherParticipant?.name} />
                    <AvatarFallback>{getInitials(otherParticipant?.name)}</AvatarFallback>
                </Avatar>
                <div className="font-semibold">{otherParticipant?.name || "Chat User"}</div>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary">
              <Phone className="h-5 w-5" />
            </Button>
            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary">
              <Video className="h-5 w-5" />
            </Button>
            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary">
              <MoreVertical className="h-5 w-5" />
            </Button>
          </div>
        </CardHeader>
        
        <ScrollArea className="flex-1 p-4 bg-background/30" ref={scrollAreaRef}>
          {messages.map((msg) => (
            <MessageBubble key={msg.id} message={msg} isCurrentUser={msg.senderId === currentUser.id} />
          ))}
        </ScrollArea>
        
        <MessageInput onSendMessage={handleSendMessage} />
      </Card>
    </div>
  );
}

function ChatPageSkeleton() {
  return (
    <div className="flex flex-col h-[calc(100vh-var(--header-height,0px)-6rem)] md:h-[calc(100vh-var(--header-height,0px)-4rem)] max-w-3xl mx-auto">
      <Card className="flex-1 flex flex-col shadow-xl overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between p-3 border-b bg-card">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <Skeleton className="h-6 w-32" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-8 rounded-full" />
            <Skeleton className="h-8 w-8 rounded-full" />
            <Skeleton className="h-8 w-8 rounded-full" />
          </div>
        </CardHeader>
        <div className="flex-1 p-4 space-y-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className={`flex items-end gap-2 ${i % 2 === 0 ? 'justify-start' : 'justify-end'}`}>
              {i % 2 === 0 && <Skeleton className="h-8 w-8 rounded-full" />}
              <Skeleton className={`h-12 ${i % 3 === 0 ? 'w-1/2' : 'w-2/3'} rounded-lg`} />
              {i % 2 !== 0 && <Skeleton className="h-8 w-8 rounded-full" />}
            </div>
          ))}
        </div>
        <div className="p-4 border-t bg-background flex items-center gap-2">
          <Skeleton className="h-10 w-10 rounded-lg" />
          <Skeleton className="h-10 flex-1 rounded-lg" />
          <Skeleton className="h-10 w-10 rounded-lg" />
        </div>
      </Card>
    </div>
  );
}
