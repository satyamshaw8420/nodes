
"use client";

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import type { StudyQuestion as StudyQuestionType, LeaderboardEntry } from '@/types';
import { mockLeaderboardData } from '@/lib/mock-data';
import { Skeleton } from '@/components/ui/skeleton';
import { BookOpen, AlertTriangle, ListChecks, Trophy, PlusCircle } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { QuestionListItem } from '@/components/study/question-list-item';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import Link from 'next/link';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogFooter
} from "@/components/ui/alert-dialog";
import { Leaderboard } from '@/components/study/leaderboard';
import { db } from '@/lib/firebase/client';
import { collection, query, where, orderBy, getDocs, Timestamp } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { domainOptions } from '@/lib/constants';


const ALL_DOMAINS_OPTION = "all";

async function getStudyQuestions(domain?: string): Promise<StudyQuestionType[]> {
    const questionsRef = collection(db, 'studyQuestions');
    let q;
    
    // We only want to fetch public questions that are NOT linked to a classroom.
    // In Firestore, checking for 'non-existence' of a field is tricky without a specific structure.
    // Workaround: We query all, and then filter in memory if the dataset is small, or we can add an `isClassroomQuestion` boolean.
    // For now, let's filter after fetching to keep it simple and avoid needing new indexes immediately.
    
    if (domain && domain !== ALL_DOMAINS_OPTION) {
      q = query(questionsRef, where('domain', '==', domain), orderBy('createdAt', 'desc'));
    } else {
      q = query(questionsRef, orderBy('createdAt', 'desc'));
    }
  
    try {
      const querySnapshot = await getDocs(q);
      const allDocs = querySnapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          ...data,
          createdAt: (data.createdAt as Timestamp)?.toDate ? (data.createdAt as Timestamp).toDate() : new Date(),
        } as StudyQuestionType;
      });
      // Filter out questions that have a classroomId or are not public
      return allDocs.filter(q => !q.classroomId && q.isPublic);
    } catch (error: any) {
      if (error.message.includes('indexes')) {
        console.error("Firestore index required. Please check the console for a link to create it.", error);
      } else {
        console.error("Error fetching study questions:", error);
      }
      return [];
    }
}


function StudyPageSkeleton() {
    return (
      <div className="space-y-4">
        {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center justify-between p-4 border rounded-lg">
                <div className="space-y-2">
                    <Skeleton className="h-5 w-72" />
                    <Skeleton className="h-4 w-32" />
                </div>
                <Skeleton className="h-9 w-24 rounded-md" />
            </div>
        ))}
      </div>
    );
}

export default function StudyPage() {
  const { user: currentUser, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const [questions, setQuestions] = useState<StudyQuestionType[]>([]);
  const [selectedDomain, setSelectedDomain] = useState<string>(ALL_DOMAINS_OPTION);
  const [isLoading, setIsLoading] = useState(true);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);

  useEffect(() => {
    setLeaderboardEntries(mockLeaderboardData);
  }, []);

  useEffect(() => {
    if (authLoading) return;
    
    if (currentUser?.domain && domainOptions.includes(currentUser.domain)) {
        setSelectedDomain(currentUser.domain);
    } else {
        setSelectedDomain(ALL_DOMAINS_OPTION);
    }

  }, [currentUser, authLoading]);

  const fetchQuestions = useCallback(async () => {
    setIsLoading(true);
    try {
        const fetchedQuestions = await getStudyQuestions(selectedDomain);
        setQuestions(fetchedQuestions);
    } catch (error) {
        console.error(error);
        toast({ title: 'Error', description: 'Could not load study questions.', variant: 'destructive' });
    }
    setIsLoading(false);
  }, [selectedDomain, toast]);

  useEffect(() => {
    fetchQuestions();
  }, [fetchQuestions]);

  const handleDomainChange = (value: string) => {
    setSelectedDomain(value);
  };

  return (
    <>
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="flex justify-between items-center gap-4">
        <h1 className="text-3xl font-bold text-foreground flex items-center">
          <BookOpen className="w-8 h-8 mr-3 text-primary" />
          Study Hub
        </h1>
        <div className="flex items-center gap-2">
            <Button asChild>
                <Link href="/study/create">
                    <PlusCircle className="mr-2 h-4 w-4" /> Create Question
                </Link>
            </Button>
            <Select
                value={selectedDomain}
                onValueChange={handleDomainChange}
                disabled={isLoading}
            >
                <SelectTrigger className="w-full sm:w-[180px] shadow-sm text-base md:text-sm">
                <SelectValue placeholder="Select a domain..." />
                </SelectTrigger>
                <SelectContent>
                <SelectItem value={ALL_DOMAINS_OPTION}>All Domains</SelectItem>
                {domainOptions.map(domain => (
                    <SelectItem key={domain} value={domain}>{domain}</SelectItem>
                ))}
                </SelectContent>
            </Select>
            <TooltipProvider>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button variant="outline" size="icon" className="shadow-sm" onClick={() => setIsLeaderboardOpen(true)}>
                        <Trophy className="w-5 h-5 text-amber-500" />
                        <span className="sr-only">View Leaderboard</span>
                    </Button>
                </TooltipTrigger>
                <TooltipContent>
                <p>View Leaderboard</p>
                </TooltipContent>
            </Tooltip>
            </TooltipProvider>
        </div>
      </div>

      <Card className="shadow-md">
        <CardHeader>
           <CardTitle className="flex items-center gap-2 text-xl">
             <ListChecks className="w-6 h-6 text-primary" />
             Practice Questions
           </CardTitle>
            <CardDescription>
                Filter questions by domain or browse all available questions to test your knowledge.
            </CardDescription>
        </CardHeader>
        <CardContent className="p-4">
            {!currentUser && !authLoading && (
            <Alert variant="default" className="mb-4 bg-secondary/50 border-primary/30">
                <AlertTriangle className="h-4 w-4 text-primary" />
                <AlertTitle className="text-primary">Sign In for a Personalized Experience</AlertTitle>
                <AlertDescription>
                Sign in to automatically filter questions for your domain.
                </AlertDescription>
            </Alert>
            )}

            {isLoading ? (
                <StudyPageSkeleton />
            ) : questions.length > 0 ? (
                <div className="space-y-3">
                    {questions.map(question => (
                        <QuestionListItem key={question.id} question={question} />
                    ))}
                </div>
            ) : (
                <div className="text-center py-10 text-muted-foreground">
                    <ListChecks className="mx-auto h-12 w-12 mb-4 opacity-50" />
                    <p className="text-lg font-medium text-foreground">No Questions Found</p>
                    <p className="text-sm">No study questions match the selected domain. Be the first to create one!</p>
                </div>
            )}
        </CardContent>
      </Card>
    </div>

    <AlertDialog open={isLeaderboardOpen} onOpenChange={setIsLeaderboardOpen}>
        <AlertDialogContent className="max-w-lg p-0">
             <AlertDialogHeader className="p-6 pb-4">
                <AlertDialogTitle className="flex items-center gap-2 text-xl">
                    <Trophy className="w-6 h-6 text-amber-500" />
                    Weekly Leaderboard
                </AlertDialogTitle>
                <AlertDialogDescription>Top participants and scores for this week.</AlertDialogDescription>
            </AlertDialogHeader>
            <div className="px-6">
                <Leaderboard entries={leaderboardEntries} />
            </div>
             <AlertDialogFooter className="p-6 pt-4 bg-muted/50 rounded-b-lg">
                <AlertDialogCancel>Close</AlertDialogCancel>
             </AlertDialogFooter>
        </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
