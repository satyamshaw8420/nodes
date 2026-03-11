
"use client";

import { useState, useEffect, useCallback, use } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/auth/auth-provider';
import type { Classroom } from '@/types';
import { db } from '@/lib/firebase/client';
import { doc, getDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, School, Share2, Clipboard, Users, AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { CreateQuestionForm } from '@/components/study/create-question-form';
import type { StudyQuestion } from '@/types';
import { QuestionListItem } from '@/components/study/question-list-item';
import { collection, query, where, orderBy, getDocs, Timestamp } from 'firebase/firestore';

async function getClassroomDetails(classroomId: string): Promise<Classroom | null> {
  const docRef = doc(db, 'classrooms', classroomId);
  const docSnap = await getDoc(docRef);
  return docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } as Classroom : null;
}

export default function ClassroomPage({ params }: { params: Promise<{ classroomId: string }> }) {
  const { classroomId } = use(params);
  const router = useRouter();
  const { user: currentUser, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [questions, setQuestions] = useState<StudyQuestion[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]); // Using any for submissions for now
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const fetchClassroomData = useCallback(async () => {
    if (!classroomId) return;
    
    // Fetch Questions
    const qRef = collection(db, 'studyQuestions');
    const qQuery = query(qRef, where('classroomId', '==', classroomId), orderBy('createdAt', 'desc'));
    const qSnapshot = await getDocs(qQuery);
    const fetchedQuestions = qSnapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        createdAt: (data.createdAt as Timestamp)?.toDate ? (data.createdAt as Timestamp).toDate() : new Date(),
      } as StudyQuestion;
    });
    setQuestions(fetchedQuestions);

    // Fetch Submissions
    const sRef = collection(db, 'submissions');
    let sQuery;
    
    if (classroom?.creatorId === currentUser?.id) {
       // Creator sees all submissions for this classroom
       sQuery = query(sRef, where('classroomId', '==', classroomId), orderBy('createdAt', 'desc'));
    } else if (currentUser) {
       // Member sees only their own submissions for this classroom
       sQuery = query(sRef, where('classroomId', '==', classroomId), where('userId', '==', currentUser.id), orderBy('createdAt', 'desc'));
    }

    if (sQuery) {
      const sSnapshot = await getDocs(sQuery);
      setSubmissions(sSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }
  }, [classroomId, classroom?.creatorId, currentUser]);


  useEffect(() => {
    const fetchClassroom = async () => {
      if (!currentUser || !classroomId) return;
      setIsLoading(true);
      const details = await getClassroomDetails(classroomId);
      if (details) {
        if (details.memberIds.includes(currentUser.id)) {
          setClassroom(details);
        } else {
          setAccessDenied(true);
        }
      }
      setIsLoading(false);
    };

    if (!authLoading) {
      fetchClassroom();
    }
  }, [classroomId, currentUser, authLoading]);

  // Fetch extra data when classroom is loaded
  useEffect(() => {
    if (classroom) {
      fetchClassroomData();
    }
  }, [classroom, fetchClassroomData]);


  const handleCopyCode = useCallback(() => {
    if (!classroom?.classCode) return;
    navigator.clipboard.writeText(classroom.classCode)
      .then(() => toast({ description: "Class code copied to clipboard!" }))
      .catch(() => toast({ description: "Failed to copy code.", variant: "destructive" }));
  }, [classroom, toast]);


  if (isLoading || authLoading) {
    return (
      <div className="max-w-4xl mx-auto">
        <Skeleton className="h-9 w-24 mb-6" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div className="text-center p-10 max-w-md mx-auto">
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle className="flex items-center justify-center gap-2 text-destructive">
              <AlertTriangle /> Access Denied
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">You are not a member of this classroom. Please use the class code to join.</p>
            <Button asChild className="mt-4">
              <Link href="/study/classrooms">Go to Classrooms</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!classroom) {
    return <div className="text-center p-10">Classroom not found.</div>;
  }

  const isCreator = currentUser?.id === classroom.creatorId;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <Button variant="outline" onClick={() => router.back()} className="mb-2">
        <ArrowLeft className="mr-2 h-4 w-4" /> Back to Classrooms
      </Button>

      <Card>
        <CardHeader>
          <div className="flex justify-between items-start">
            <div>
              <CardTitle className="text-3xl font-bold flex items-center gap-3">
                <School className="w-8 h-8 text-primary" />
                {classroom.name}
              </CardTitle>
              <CardDescription className="mt-2">Subject: {classroom.subject}</CardDescription>
            </div>
            <Card className="p-3 bg-muted">
              <p className="text-sm text-muted-foreground">Class Code</p>
              <div className="flex items-center gap-2">
                <p className="text-2xl font-mono font-bold tracking-widest">{classroom.classCode}</p>
                <Button size="icon" variant="ghost" onClick={handleCopyCode}>
                  <Clipboard className="w-5 h-5" />
                </Button>
              </div>
            </Card>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-4 items-center text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5"><Users className="w-4 h-4 text-primary" /> <strong>{classroom.memberIds.length}</strong> members</span>
            <span className="text-muted-foreground">•</span>
            <span>Created by <strong>{classroom.creatorName}</strong></span>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="stream" className="w-full">
        <TabsList className="w-full justify-start border-b rounded-none h-auto p-0 bg-transparent">
          <TabsTrigger value="stream" className="data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-6 py-3">
            Stream
          </TabsTrigger>
          <TabsTrigger value="practice" className="data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-6 py-3">
            Practice Questions
          </TabsTrigger>
          {isCreator && (
            <TabsTrigger value="submissions" className="data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-6 py-3">
              Submissions
            </TabsTrigger>
          )}
        </TabsList>
        
        <TabsContent value="stream" className="pt-6">
          <Card className="min-h-[300px] flex items-center justify-center border-dashed">
            <div className="text-center text-muted-foreground">
              <h3 className="text-xl font-semibold">Classroom Stream</h3>
              <p>(Content like posts and announcements will appear here)</p>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="practice" className="pt-6 space-y-4">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-xl font-semibold">Practice Questions</h3>
            {isCreator && (
              <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <DialogTrigger asChild>
                  <Button>Create Question</Button>
                </DialogTrigger>
                <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Create a Practice Question</DialogTitle>
                    <DialogDescription>
                      This question will only be visible to members of {classroom.name}.
                    </DialogDescription>
                  </DialogHeader>
                  <CreateQuestionForm 
                    classroomId={classroom.id} 
                    defaultDomain={classroom.subject} 
                    onSuccess={() => {
                      setIsDialogOpen(false);
                      fetchClassroomData();
                    }} 
                  />
                </DialogContent>
              </Dialog>
            )}
          </div>

          {questions.length > 0 ? (
            <div className="space-y-3">
              {questions.map(question => (
                <QuestionListItem key={question.id} question={question} />
              ))}
            </div>
          ) : (
            <div className="text-center py-10 bg-muted/40 rounded-lg border-2 border-dashed">
              <p className="text-muted-foreground">No practice questions have been added to this classroom yet.</p>
            </div>
          )}
        </TabsContent>

        {isCreator && (
          <TabsContent value="submissions" className="pt-6">
            <h3 className="text-xl font-semibold mb-4">Student Submissions</h3>
            {submissions.length > 0 ? (
              <div className="space-y-4">
                {submissions.map((sub: any) => {
                  const q = questions.find(q => q.id === sub.questionId);
                  return (
                    <Card key={sub.id} className="p-4">
                      <div className="flex justify-between mb-2">
                        <span className="font-semibold">{sub.userName}</span>
                        <span className="text-xs text-muted-foreground">
                          {sub.createdAt?.toDate ? sub.createdAt.toDate().toLocaleDateString() : 'Recent'}
                        </span>
                      </div>
                      <p className="text-sm font-medium mb-1">Q: {q?.questionText || 'Unknown Question'}</p>
                      <div className="bg-muted p-3 rounded-md text-sm mt-2 font-mono whitespace-pre-wrap">
                        {typeof sub.solution === 'string' ? sub.solution : JSON.stringify(sub.solution, null, 2)}
                      </div>
                    </Card>
                  )
                })}
              </div>
            ) : (
              <div className="text-center py-10 bg-muted/40 rounded-lg border-2 border-dashed">
                <p className="text-muted-foreground">No submissions yet.</p>
              </div>
            )}
          </TabsContent>
        )}
      </Tabs>

    </div>
  );
}
