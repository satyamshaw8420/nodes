
"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import type { Classroom } from '@/types';
import { db, auth } from '@/lib/firebase/client';
import { collection, query, where, getDocs, doc, getDoc, orderBy, deleteDoc } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { School, PlusCircle, LogIn, Trash2, LogOut } from 'lucide-react';
import Link from 'next/link';
import { Skeleton } from '@/components/ui/skeleton';
import { useRouter } from 'next/navigation';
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
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';

async function getUserClassrooms(userId: string): Promise<Classroom[]> {
  const userClassroomsRef = collection(db, 'users', userId, 'classrooms');
  const q = query(userClassroomsRef, orderBy('joinedAt', 'desc'));
  const userClassroomsSnapshot = await getDocs(q);
  
  if (userClassroomsSnapshot.empty) {
    return [];
  }

  const classroomIds = userClassroomsSnapshot.docs.map(doc => doc.id);
  const classroomPromises = classroomIds.map(id => getDoc(doc(db, 'classrooms', id)));
  const classroomDocs = await Promise.all(classroomPromises);
  
  return classroomDocs
    .filter(doc => doc.exists())
    .map(doc => ({ id: doc.id, ...doc.data() } as Classroom));
}


function JoinClassroomDialog({ onJoinSuccess }: { onJoinSuccess?: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [classCode, setClassCode] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const router = useRouter();

  const handleJoin = async () => {
    if (!currentUser || !classCode.trim()) return;
    setIsJoining(true);

    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error("Not authenticated");
      }

      const response = await fetch('/api/classrooms/join', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ classCode, token }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Failed to join classroom.');
      }
      
      toast({ title: "Success!", description: result.message || `You have joined the classroom.` });
      setIsOpen(false);
      
      // Call the callback to refresh the parent component's state
      if (onJoinSuccess) {
        onJoinSuccess();
      } else {
        // Fallback if no callback provided
        router.push(`/study/classrooms`);
        router.refresh();
      }


    } catch (error: any) {
      console.error("Error joining classroom:", error);
      toast({ title: "Error", description: error.message || "Could not join the classroom.", variant: "destructive" });
    } finally {
      setIsJoining(false);
    }
  };

  return (
    <AlertDialog open={isOpen} onOpenChange={setIsOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="outline">Join Classroom</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Join a Classroom</AlertDialogTitle>
          <AlertDialogDescription>
            Enter the unique code provided by the classroom creator to join.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="py-2">
          <Input
            placeholder="Enter class code..."
            value={classCode}
            onChange={(e) => setClassCode(e.target.value)}
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={handleJoin} disabled={!classCode.trim() || isJoining}>
            {isJoining ? 'Joining...' : 'Join'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}


export default function ClassroomsPage() {
  const { user: currentUser, loading: authLoading } = useAuth();
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { toast } = useToast();

  const fetchClassrooms = useCallback(async () => {
    if (!currentUser) return;
    setIsLoading(true);
    const userClassrooms = await getUserClassrooms(currentUser.id);
    setClassrooms(userClassrooms);
    setIsLoading(false);
  }, [currentUser]);

  useEffect(() => {
    if (!authLoading && currentUser) {
      fetchClassrooms();
    } else if (!authLoading && !currentUser) {
      setIsLoading(false);
    }
  }, [authLoading, currentUser, fetchClassrooms]);

  const handleDeleteClassroom = async (classroomId: string) => {
    if (!currentUser) return;
    try {
      // Delete classroom document (rules allow for creator)
      await deleteDoc(doc(db, 'classrooms', classroomId));
      // Delete from user's classrooms collection
      await deleteDoc(doc(db, 'users', currentUser.id, 'classrooms', classroomId));
      
      toast({ title: 'Success', description: 'Classroom deleted.' });
      fetchClassrooms();
    } catch (error: any) {
      console.error('Error deleting classroom:', error);
      toast({ title: 'Error', description: 'Failed to delete classroom.', variant: 'destructive' });
    }
  };

  const handleLeaveClassroom = async (classroomId: string) => {
    if (!currentUser) return;
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error("Not authenticated");

      const response = await fetch('/api/classrooms/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classroomId, token }),
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to leave classroom.');

      toast({ title: 'Success', description: 'You have left the classroom.' });
      fetchClassrooms();
    } catch (error: any) {
      console.error('Error leaving classroom:', error);
      toast({ title: 'Error', description: error.message || 'Failed to leave classroom.', variant: 'destructive' });
    }
  };

  if (isLoading || authLoading) {
    return (
        <div className="container mx-auto">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
                <Skeleton className="h-12 w-64" />
                <div className="flex gap-2">
                    <Skeleton className="h-10 w-32" />
                    <Skeleton className="h-10 w-32" />
                </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[...Array(3)].map((_, i) => <ContentCardSkeleton key={`classroom-skel-${i}`} />)}
            </div>
        </div>
    );
  }
  
  if (!currentUser) {
      return (
          <div className="text-center py-16">
              <School className="mx-auto h-16 w-16 text-muted-foreground opacity-50 mb-4" />
              <h2 className="text-2xl font-bold">Sign in to view your classrooms</h2>
              <p className="text-muted-foreground mb-4">Join or create classrooms to collaborate with peers.</p>
              <Button asChild>
                  <Link href="/signin"><LogIn className="mr-2 h-4 w-4"/>Sign In</Link>
              </Button>
          </div>
      )
  }

  return (
    <div className="container mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
        <div className="flex items-center gap-3">
          <div className="bg-primary p-3 rounded-full">
            <School className="w-6 h-6 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-foreground">My Classrooms</h1>
            <p className="text-muted-foreground">Collaborate, share materials, and learn together.</p>
          </div>
        </div>
        <div className="flex gap-2">
            <JoinClassroomDialog onJoinSuccess={fetchClassrooms} />
            <Button asChild>
                <Link href="/study/classrooms/create">
                    <PlusCircle className="mr-2 h-4 w-4" /> Create Classroom
                </Link>
            </Button>
        </div>
      </div>

      <section>
        {classrooms.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {classrooms.map((classroom) => (
              <ClassroomCard 
                key={classroom.id} 
                classroom={classroom} 
                currentUserId={currentUser.id}
                onDelete={() => handleDeleteClassroom(classroom.id)}
                onLeave={() => handleLeaveClassroom(classroom.id)}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-16 bg-muted/40 rounded-lg border-2 border-dashed">
            <h3 className="text-2xl font-semibold text-foreground">No Classrooms Yet</h3>
            <p className="text-muted-foreground mt-2 mb-6 max-w-md mx-auto">You haven't joined or created any classrooms. Join one with a code or create your own to get started.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function ClassroomCard({ 
  classroom, 
  currentUserId, 
  onDelete, 
  onLeave 
}: { 
  classroom: Classroom; 
  currentUserId?: string;
  onDelete: () => void;
  onLeave: () => void;
}) {
    const isCreator = currentUserId === classroom.creatorId;

    return (
        <Card className="shadow-md hover:shadow-lg transition-shadow duration-300 flex flex-col group">
            <CardHeader className="pb-2">
                <CardTitle className="truncate">{classroom.name}</CardTitle>
                <CardDescription>Subject: {classroom.subject}</CardDescription>
            </CardHeader>
            <CardContent className="flex-grow pt-2">
                <p className="text-sm text-muted-foreground">Created by: {classroom.creatorName}</p>
                <p className="text-sm text-muted-foreground">{classroom.memberIds.length} members</p>
            </CardContent>
            <CardFooter className="flex gap-2">
                <Button asChild className="flex-1">
                    <Link href={`/study/classrooms/${classroom.id}`}>Enter</Link>
                </Button>
                
                {isCreator ? (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="destructive" size="icon" title="Delete Classroom">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete Classroom?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This action cannot be undone. This will permanently delete the "{classroom.name}" classroom for everyone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={onDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                ) : (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="icon" title="Leave Classroom" className="text-destructive hover:bg-destructive hover:text-destructive-foreground border-destructive">
                        <LogOut className="h-4 w-4" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Leave Classroom?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Are you sure you want to leave the "{classroom.name}" classroom? You will need the joining code to return.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={onLeave} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                          Leave
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
            </CardFooter>
        </Card>
    )
}

function ContentCardSkeleton() {
  return (
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-3/4 mb-2" />
        <Skeleton className="h-4 w-1/2" />
      </CardHeader>
      <CardContent className="space-y-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
      </CardContent>
      <CardFooter>
        <Skeleton className="h-10 w-full" />
      </CardFooter>
    </Card>
  );
}
