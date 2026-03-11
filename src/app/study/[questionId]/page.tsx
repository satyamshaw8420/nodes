
"use client";

import React, { useState, useEffect, memo, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import type { StudyQuestion, Comment, User } from '@/types';
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronUp, MessageSquare, Play, SendHorizontal, ArrowLeft, Columns } from 'lucide-react';
import { CommentInput } from '@/components/feed/comment-input';
import { CommentListItem } from '@/components/feed/comment-list-item';
import { useAuth } from '@/components/auth/auth-provider';
import { Separator } from '@/components/ui/separator';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { CodePreview } from '@/components/study/code-preview';
import { executeCode } from '@/lib/piston';
import { db } from '@/lib/firebase/client';
import {
  doc,
  getDoc,
  collection,
  query,
  orderBy,
  onSnapshot,
  addDoc,
  serverTimestamp,
  writeBatch,
  increment,
  Timestamp,
} from 'firebase/firestore';


const Editor = dynamic(() => import('@monaco-editor/react').then(mod => mod.Editor), {
  ssr: false,
  loading: () => <Skeleton className="h-[250px] w-full rounded-md" />,
});


function StudyQuestionView({ question }: { question: StudyQuestion }) {
  const [showAnswer, setShowAnswer] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const { user: currentUser } = useAuth();
  const { toast } = useToast();

  // State for user's answers
  const [codeAnswer, setCodeAnswer] = useState(question.starterCode || '');
  const [standardAnswer, setStandardAnswer] = useState('');
  const [differenceAnswerA, setDifferenceAnswerA] = useState('');
  const [differenceAnswerB, setDifferenceAnswerB] = useState('');

  const [selectedLanguage, setSelectedLanguage] = useState('javascript');
  const [showPreview, setShowPreview] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [executionOutput, setExecutionOutput] = useState('');
  const [isExecuting, setIsExecuting] = useState(false);

  useEffect(() => {
    setCodeAnswer(question.starterCode || '');
  }, [question.id, question.starterCode]);

  useEffect(() => {
    if (question.questionType !== 'coding') return;

    switch (selectedLanguage) {
      case 'python':
        setCodeAnswer(question.starterCode && question.starterCode.includes('def ') ? question.starterCode : `def solve():\n  # Your Python code here\n  pass`);
        break;
      case 'java':
        setCodeAnswer(question.starterCode && question.starterCode.includes('class Solution') ? question.starterCode : `public class Solution {\n  public static void main(String[] args) {\n    // Your Java code here\n  }\n}`);
        break;
      case 'cpp':
        setCodeAnswer(question.starterCode && question.starterCode.includes('#include') ? question.starterCode : `#include <iostream>\n\nint main() {\n  // Your C++ code here\n  return 0;\n}`);
        break;
      case 'html':
        setCodeAnswer(question.starterCode && question.starterCode.includes('<!DOCTYPE html>') ? question.starterCode : `<!DOCTYPE html>\n<html>\n<head>\n  <title>Solution</title>\n</head>\n<body>\n  <!-- Your HTML here -->\n</body>\n</html>`);
        break;
      case 'css':
        setCodeAnswer(question.starterCode && question.starterCode.includes('body {') ? question.starterCode : `/* Your CSS styles here */\nbody {\n  \n}`);
        break;
      case 'javascript':
      default:
        setCodeAnswer(question.starterCode || `function solve() {\n  // Your JavaScript code here\n}`);
        break;
    }
  }, [selectedLanguage, question.starterCode, question.questionType]);

  useEffect(() => {
    if (!showComments) return;

    setCommentsLoading(true);
    const commentsQuery = query(collection(db, 'studyQuestions', question.id, 'comments'), orderBy('createdAt', 'asc'));

    const unsubscribe = onSnapshot(commentsQuery, (snapshot) => {
      const fetchedComments: Comment[] = [];
      snapshot.forEach((doc) => {
        const data = doc.data();
        fetchedComments.push({
          id: doc.id,
          ...data
        } as Comment);
      });
      setComments(fetchedComments);
      setCommentsLoading(false);
    }, (error) => {
      console.error("Error fetching comments:", error);
      toast({ title: 'Error', description: 'Could not load comments.', variant: 'destructive' });
      setCommentsLoading(false);
    });

    return () => unsubscribe();
  }, [showComments, question.id, toast]);


  const handleCommentSubmit = useCallback(async (commentText: string) => {
    if (!currentUser) return;
    setIsSubmittingComment(true);

    try {
      const batch = writeBatch(db);
      const questionRef = doc(db, 'studyQuestions', question.id);
      const commentRef = doc(collection(questionRef, 'comments'));

      batch.set(commentRef, {
        postId: question.id, // Keep postId for consistency with other comment types if needed
        userId: currentUser.id,
        userName: currentUser.name || "User",
        userAvatarUrl: currentUser.avatarUrl || `https://placehold.co/40x40.png`,
        content: commentText,
        createdAt: serverTimestamp(),
      });

      batch.update(questionRef, { commentsCount: increment(1) });

      await batch.commit();

    } catch (error) {
      console.error("Error submitting comment:", error);
      toast({ title: 'Error', description: 'Could not submit your comment.', variant: 'destructive' });
    } finally {
      setIsSubmittingComment(false);
    }

  }, [currentUser, question.id, toast]);

  const handleRunCode = useCallback(async () => {
    const webLanguages = ['html', 'css', 'javascript'];
    const isWeb = webLanguages.includes(selectedLanguage);

    setShowPreview(true);

    if (isWeb) {
      toast({
        title: "Running Code",
        description: `Generating preview for your ${selectedLanguage} code...`,
      });
      return;
    }

    // Server-side execution via Piston
    setIsExecuting(true);
    setExecutionOutput('Executing code... please wait.');

    toast({
      title: "Executing Code",
      description: `Sending your ${selectedLanguage} code to the server...`,
    });

    const result = await executeCode(selectedLanguage, codeAnswer);

    if (result) {
      setExecutionOutput(result.run.output || 'Code executed successfully with no output.');
    } else {
      setExecutionOutput('Error: Failed to execute code via Piston API.');
    }
    setIsExecuting(false);
  }, [selectedLanguage, codeAnswer, toast]);

  const handleSubmitSolution = useCallback(async () => {
    if (!currentUser) {
      toast({ title: "Error", description: "You must be logged in to submit a solution.", variant: "destructive" });
      return;
    }

    setIsSubmitting(true);
    let solution: any;
    let solutionType = question.questionType;

    switch (question.questionType) {
      case 'coding':
        solution = codeAnswer;
        break;
      case 'standard':
        solution = standardAnswer;
        break;
      case 'difference':
        solution = { topicA: differenceAnswerA, topicB: differenceAnswerB };
        break;
    }

    try {
      await addDoc(collection(db, 'submissions'), {
        questionId: question.id,
        userId: currentUser.id,
        userName: currentUser.name || "User",
        solution,
        language: solutionType === 'coding' ? selectedLanguage : null,
        type: solutionType,
        createdAt: serverTimestamp(),
        ...(question.classroomId && { classroomId: question.classroomId }),
      });

      toast({
        title: "Success",
        description: "Your solution has been submitted successfully!",
      });
    } catch (error: any) {
      console.error("Error submitting solution:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to submit solution.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  }, [currentUser, question.id, question.questionType, codeAnswer, standardAnswer, differenceAnswerA, differenceAnswerB, selectedLanguage, toast]);

  const renderAnswerSection = () => {
    if (!showAnswer) return null;

    switch (question.questionType) {
      case 'standard':
        return <p className="text-sm text-foreground/90 whitespace-pre-wrap">{question.answerText}</p>;
      case 'coding':
        return <p className="text-sm text-foreground/90 whitespace-pre-wrap">{question.answerText}</p>;
      case 'difference':
        return (
          <div className="space-y-4">
            {question.sharedContext && <p className="text-sm italic text-muted-foreground">{question.sharedContext}</p>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3 border rounded-md">
                <h5 className="font-semibold text-sm mb-1">{question.questionText.split('vs.')[0]?.trim() || 'Topic 1'}</h5>
                <p className="text-sm text-foreground/90 whitespace-pre-wrap">{question.topicA}</p>
              </div>
              <div className="p-3 border rounded-md">
                <h5 className="font-semibold text-sm mb-1">{question.questionText.split('vs.')[1]?.trim() || 'Topic 2'}</h5>
                <p className="text-sm text-foreground/90 whitespace-pre-wrap">{question.topicB}</p>
              </div>
            </div>
          </div>
        )
      default:
        return null;
    }
  }

  const renderSolveSection = () => {
    switch (question.questionType) {
      case 'coding':
        return (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <Label htmlFor={`language-select-${question.id}`} className="mb-1.5 block text-sm font-medium">Language</Label>
                <Select value={selectedLanguage} onValueChange={setSelectedLanguage}>
                  <SelectTrigger id={`language-select-${question.id}`} className="w-full md:w-[200px]">
                    <SelectValue placeholder="Select language" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="javascript">JavaScript</SelectItem>
                    <SelectItem value="python">Python</SelectItem>
                    <SelectItem value="java">Java</SelectItem>
                    <SelectItem value="cpp">C++</SelectItem>
                    <SelectItem value="html">HTML</SelectItem>
                    <SelectItem value="css">CSS</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-4">
              <div className="rounded-md overflow-hidden border">
                <Label htmlFor={`code-editor-${question.id}`} className="sr-only">Your Code</Label>
                <Editor
                  height="400px"
                  language={selectedLanguage}
                  value={codeAnswer}
                  onChange={(value) => setCodeAnswer(value || '')}
                  theme="vs-dark"
                  options={{ minimap: { enabled: false }, fontSize: 14 }}
                />
              </div>
              {showPreview && (
                <div className="h-[400px]">
                  <CodePreview
                    code={codeAnswer}
                    language={selectedLanguage}
                    output={executionOutput}
                    isWebLanguage={['html', 'css', 'javascript'].includes(selectedLanguage)}
                  />
                </div>
              )}
            </div>
          </>
        );
      case 'standard':
        return (
          <div className="mb-4">
            <Label htmlFor={`answer-textarea-${question.id}`} className="mb-1.5 block text-sm font-medium">Your Answer</Label>
            <Textarea
              id={`answer-textarea-${question.id}`}
              placeholder="Type your detailed answer here..."
              value={standardAnswer}
              onChange={(e) => setStandardAnswer(e.target.value)}
              className="min-h-[200px]"
            />
          </div>
        );
      case 'difference':
        return (
          <div className="space-y-4">
            {question.sharedContext && <p className="text-sm italic text-muted-foreground">Context: {question.sharedContext}</p>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor={`diff-A-${question.id}`} className="mb-1.5 block text-sm font-medium">Your Explanation for: {question.questionText.split('vs.')[0]?.trim() || 'Topic 1'}</Label>
                <Textarea id={`diff-A-${question.id}`} value={differenceAnswerA} onChange={e => setDifferenceAnswerA(e.target.value)} className="min-h-[200px]" />
              </div>
              <div>
                <Label htmlFor={`diff-B-${question.id}`} className="mb-1.5 block text-sm font-medium">Your Explanation for: {question.questionText.split('vs.')[1]?.trim() || 'Topic 2'}</Label>
                <Textarea id={`diff-B-${question.id}`} value={differenceAnswerB} onChange={e => setDifferenceAnswerB(e.target.value)} className="min-h-[200px]" />
              </div>
            </div>
          </div>
        )
      default: return null;
    }
  }


  return (
    <Card className="shadow-lg">
      <CardHeader>
        <CardTitle className="text-xl font-semibold text-foreground">{question.questionText}</CardTitle>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="w-fit">{question.domain}</Badge>
          <Badge variant="secondary" className="w-fit capitalize flex items-center gap-1">
            <Columns className="w-3 h-3" />
            {question.questionType}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        {showAnswer && (
          <div className="p-4 bg-muted/50 rounded-md mb-4">
            <h4 className="font-medium text-sm text-primary mb-2">Answer Explanation:</h4>
            {renderAnswerSection()}
          </div>
        )}
        <Button variant="outline" size="sm" onClick={() => setShowAnswer(!showAnswer)} className="mb-6">
          {showAnswer ? <ChevronUp className="mr-2 h-4 w-4" /> : <ChevronDown className="mr-2 h-4 w-4" />}
          {showAnswer ? 'Hide Answer' : 'Show Answer'}
        </Button>

        <div className="mt-6 pt-6 border-t">
          <h4 className="font-medium text-lg text-foreground mb-4">Solve this problem:</h4>

          {renderSolveSection()}

          <div className="flex flex-col sm:flex-row gap-3 mt-4">
            {question.questionType === 'coding' && (
              <Button variant="secondary" onClick={handleRunCode} className="w-full sm:w-auto" disabled={isSubmitting || isExecuting}>
                <Play className="mr-2 h-4 w-4" /> {isExecuting ? 'Running...' : (showPreview ? 'Update Preview' : 'Run Code')}
              </Button>
            )}
            <Button onClick={handleSubmitSolution} className="w-full sm:w-auto" disabled={isSubmitting || isExecuting}>
              <SendHorizontal className="mr-2 h-4 w-4" /> {isSubmitting ? 'Submitting...' : 'Submit Solution'}
            </Button>
          </div>
          {question.questionType === 'coding' && (
            <p className="text-xs text-muted-foreground mt-3 italic">
              Note: Code execution, submission, and validation are simulated for this demo.
            </p>
          )}
        </div>
      </CardContent>
      <CardFooter className="flex-col items-start p-4 border-t">
        <Button variant="ghost" size="sm" onClick={() => setShowComments(!showComments)} className="text-muted-foreground hover:text-primary px-0">
          <MessageSquare className="mr-2 h-4 w-4" />
          Discuss ({question.commentsCount || 0})
          {showComments ? <ChevronUp className="ml-1 h-3 w-3" /> : <ChevronDown className="ml-1 h-3 w-3" />}
        </Button>

        {showComments && (
          <div className="w-full mt-3">
            <Separator className="mb-3" />
            {commentsLoading ? (
              <p className="text-xs text-muted-foreground text-center py-2">Loading comments...</p>
            ) : comments.length > 0 ? (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1 mb-3">
                {comments.map(comment => (
                  <CommentListItem key={comment.id} comment={comment} />
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground text-center py-2">No discussions yet. Start one!</p>
            )}
            {currentUser && question.areCommentsEnabled ? (
              <CommentInput
                postId={question.id}
                onCommentSubmit={handleCommentSubmit}
                isSubmitting={isSubmittingComment}
              />
            ) : (
              <p className="text-xs text-muted-foreground text-center py-2">
                {!currentUser ? 'Please sign in to join the discussion.' : 'Discussions are disabled for this question.'}
              </p>
            )}
          </div>
        )}
      </CardFooter>
    </Card>
  );
}


export default function StudyQuestionPage() {
  const params = useParams();
  const router = useRouter();
  const questionId = params.questionId as string;
  const [question, setQuestion] = useState<StudyQuestion | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setIsLoading(true);
    if (questionId) {
      const questionDocRef = doc(db, 'studyQuestions', questionId);
      const unsubscribe = onSnapshot(questionDocRef, (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setQuestion({
            id: docSnap.id,
            ...data,
            createdAt: (data.createdAt as Timestamp)?.toDate ? (data.createdAt as Timestamp).toDate() : new Date(),
          } as StudyQuestion);
        } else {
          setQuestion(null);
        }
        setIsLoading(false);
      }, (error) => {
        console.error("Error fetching question:", error);
        setQuestion(null);
        setIsLoading(false);
      });
      return () => unsubscribe();
    } else {
      setIsLoading(false);
    }
  }, [questionId]);

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto">
        <Skeleton className="h-9 w-24 mb-6" />
        <Card className="shadow-lg">
          <CardHeader>
            <Skeleton className="h-7 w-3/4 mb-2" />
            <Skeleton className="h-5 w-24" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-9 w-32 mb-6" />
            <Skeleton className="h-64 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!question) {
    return (
      <div className="max-w-4xl mx-auto text-center">
        <h1 className="text-2xl font-bold">Question not found</h1>
        <p className="text-muted-foreground">The requested study question could not be found.</p>
        <Button asChild className="mt-4">
          <Link href="/study">Back to Study Hub</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto">
      <Button variant="outline" onClick={() => router.back()} className="mb-6">
        <ArrowLeft className="mr-2 h-4 w-4" /> Back to Questions
      </Button>
      <StudyQuestionView question={question} />
    </div>
  )
}
