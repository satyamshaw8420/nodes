
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { PlusCircle, MessageSquare, Lock, Globe, Settings, Code, FileText, Columns } from "lucide-react";
import type { StudyQuestion } from "@/types";
import { useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useRouter } from "next/navigation";
import { domainOptions } from "@/lib/constants";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import dynamic from 'next/dynamic';
import { Skeleton } from "@/components/ui/skeleton";
import { db } from "@/lib/firebase/client";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";

const Editor = dynamic(() => import('@monaco-editor/react').then(mod => mod.Editor), {
    ssr: false,
    loading: () => <Skeleton className="h-[200px] w-full" />,
});


const createQuestionSchema = z.object({
  questionType: z.enum(['standard', 'coding', 'difference']),
  domain: z.string({ required_error: "Please select a domain." }).min(1, "Please select a domain."),
  questionText: z.string().min(10, "Question must be at least 10 characters.").max(1000),
  
  // Standard and Coding
  answerText: z.string().max(3000).optional(),
  
  // Coding
  starterCode: z.string().max(2000).optional(),

  // Difference
  sharedContext: z.string().max(500).optional(),
  topicA: z.string().max(1500).optional(),
  topicB: z.string().max(1500).optional(),
  
  // Metadata
  areCommentsEnabled: z.boolean().default(true),
  isPublic: z.boolean().default(true),

}).superRefine((data, ctx) => {
    switch(data.questionType) {
        case 'standard':
            if (!data.answerText || data.answerText.length < 1) {
                ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Answer cannot be empty.", path: ["answerText"] });
            }
            break;
        case 'coding':
            if (!data.answerText || data.answerText.length < 1) {
                ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Explanation cannot be empty.", path: ["answerText"] });
            }
            break;
        case 'difference':
             if (!data.topicA || data.topicA.length < 1) {
                ctx.addIssue({ code: z.ZodIssueCode.custom, message: "This field cannot be empty.", path: ["topicA"] });
            }
            if (!data.topicB || data.topicB.length < 1) {
                ctx.addIssue({ code: z.ZodIssueCode.custom, message: "This field cannot be empty.", path: ["topicB"] });
            }
            break;
    }
});

type CreateQuestionFormValues = z.infer<typeof createQuestionSchema>;

interface CreateQuestionFormProps {
  classroomId?: string;
  defaultDomain?: string;
  onSuccess?: () => void;
}

export function CreateQuestionForm({ classroomId, defaultDomain, onSuccess }: CreateQuestionFormProps = {}) {
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<CreateQuestionFormValues>({
    resolver: zodResolver(createQuestionSchema),
    defaultValues: {
      questionType: "standard",
      domain: defaultDomain || "",
      questionText: "",
      areCommentsEnabled: true,
      isPublic: !classroomId, // Default to false if in classroom
      answerText: "",
      starterCode: "",
      sharedContext: "",
      topicA: "",
      topicB: "",
    },
  });

  const questionType = form.watch("questionType");

  const onSubmit = async (values: CreateQuestionFormValues) => {
    console.log("Submitting question with values:", values);
    if (!currentUser) {
      toast({
        title: "Authentication Required",
        description: "Please sign in to create a question.",
        variant: "destructive",
      });
      return;
    }
    
    setIsSubmitting(true);
    
    try {
        const newQuestionData: Omit<StudyQuestion, 'id'> = {
            authorId: currentUser.id,
            domain: values.domain,
            questionText: values.questionText,
            questionType: values.questionType,
            areCommentsEnabled: values.areCommentsEnabled,
            isPublic: values.isPublic,
            commentsCount: 0,
            createdAt: serverTimestamp(),
            ...(classroomId && { classroomId }), // Include classroomId if it exists
            ...(values.questionType === 'standard' && { answerText: values.answerText }),
            ...(values.questionType === 'coding' && { answerText: values.answerText, starterCode: values.starterCode }),
            ...(values.questionType === 'difference' && { sharedContext: values.sharedContext, topicA: values.topicA, topicB: values.topicB }),
        };

        await addDoc(collection(db, "studyQuestions"), newQuestionData);
        
        toast({
          title: "Question Created!",
          description: classroomId ? "Your question has been added to the classroom." : "Your question has been added to the Study Hub.",
          variant: "default",
        });
        
        form.reset();
        if (onSuccess) {
            onSuccess();
        } else if (!classroomId) {
            router.push('/study');
        }
    } catch (error) {
        console.error("Error creating question:", error);
        toast({ title: 'Error', description: 'Could not create the question.', variant: 'destructive'});
    } finally {
        setIsSubmitting(false);
    }
  };

  const onInvalid = (errors: any) => {
    console.warn("Question form validation failed:", errors);
    toast({
        title: "Validation Error",
        description: "Please check the form for missing fields (Question, Answer/Explanation).",
        variant: "destructive",
    });
  };

  return (
    <Card className="shadow-xl">
      <CardHeader>
        <CardTitle className="text-xl">New Question Details</CardTitle>
        <CardDescription>
            Contribute to the community by adding a new study question.
        </CardDescription>
      </CardHeader>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)}>
          <CardContent className="space-y-6">
             <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <FormField
                control={form.control}
                name="questionType"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel>Question Format</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <FormControl>
                        <SelectTrigger>
                            <SelectValue placeholder="Select a question format" />
                        </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                            <SelectItem value="standard">
                                <span className="flex items-center"><FileText className="w-4 h-4 mr-2" />Standard Q&A</span>
                            </SelectItem>
                            <SelectItem value="coding">
                                <span className="flex items-center"><Code className="w-4 h-4 mr-2" />Coding Challenge</span>
                            </SelectItem>
                            <SelectItem value="difference">
                                <span className="flex items-center"><Columns className="w-4 h-4 mr-2" />Difference Between</span>
                            </SelectItem>
                        </SelectContent>
                    </Select>
                    <FormMessage />
                    </FormItem>
                )}
                />
                <FormField
                control={form.control}
                name="domain"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel>Domain</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <FormControl>
                        <SelectTrigger>
                            <SelectValue placeholder="Select the question's domain" />
                        </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                        {domainOptions.map(option => (
                            <SelectItem key={option} value={option}>{option}</SelectItem>
                        ))}
                        </SelectContent>
                    </Select>
                    <FormMessage />
                    </FormItem>
                )}
                />
             </div>
            
            <FormField
              control={form.control}
              name="questionText"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Question</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="What is your question?"
                      className="resize-y min-h-[100px]"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Conditional Answer Fields */}
            {questionType === 'standard' && (
                <FormField
                    control={form.control}
                    name="answerText"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>Answer</FormLabel>
                        <FormControl>
                            <Textarea placeholder="Provide a detailed answer." className="resize-y min-h-[150px]" {...field}/>
                        </FormControl>
                        <FormMessage />
                        </FormItem>
                    )}
                />
            )}
            {questionType === 'coding' && (
                <div className="space-y-6 p-4 border rounded-md">
                     <FormField
                        control={form.control}
                        name="answerText"
                        render={({ field }) => (
                            <FormItem>
                            <FormLabel>Explanation</FormLabel>
                            <FormControl>
                                <Textarea placeholder="Explain the approach and logic behind the optimal solution." className="resize-y min-h-[120px]" {...field}/>
                            </FormControl>
                            <FormMessage />
                            </FormItem>
                        )}
                    />
                     <FormField
                        control={form.control}
                        name="starterCode"
                        render={({ field }) => (
                            <FormItem>
                            <FormLabel>Starter Code (Optional)</FormLabel>
                            <FormControl>
                               <div className="border rounded-md overflow-hidden">
                                 <Editor
                                    height="200px"
                                    defaultLanguage="javascript"
                                    defaultValue="// some comment"
                                    theme="vs-dark"
                                    value={field.value}
                                    onChange={(value) => field.onChange(value || '')}
                                />
                               </div>
                            </FormControl>
                            <FormMessage />
                            </FormItem>
                        )}
                    />
                </div>
            )}
            {questionType === 'difference' && (
                <div className="space-y-6 p-4 border rounded-md">
                    <FormField
                        control={form.control}
                        name="sharedContext"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Shared Context (Optional)</FormLabel>
                                <FormControl><Input placeholder="e.g., In the context of JavaScript..." {...field} /></FormControl>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <FormField
                            control={form.control}
                            name="topicA"
                            render={({ field }) => (
                                <FormItem>
                                <FormLabel>Topic 1</FormLabel>
                                <FormControl><Textarea placeholder="Explain the first topic..." className="resize-y min-h-[150px]" {...field}/></FormControl>
                                <FormMessage />
                                </FormItem>
                            )}
                        />
                         <FormField
                            control={form.control}
                            name="topicB"
                            render={({ field }) => (
                                <FormItem>
                                <FormLabel>Topic 2</FormLabel>
                                <FormControl><Textarea placeholder="Explain the second topic..." className="resize-y min-h-[150px]" {...field}/></FormControl>
                                <FormMessage />
                                </FormItem>
                            )}
                        />
                    </div>
                </div>
            )}


            {/* Advanced Settings */}
            <div className="space-y-4 pt-4 border-t">
                <h3 className="text-lg font-medium flex items-center gap-2"><Settings className="w-5 h-5"/> Advanced Options</h3>
                 <FormField
                    control={form.control}
                    name="areCommentsEnabled"
                    render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                        <div className="space-y-0.5">
                            <FormLabel className="flex items-center gap-1.5"><MessageSquare className="w-4 h-4"/> Enable Discussions</FormLabel>
                            <FormDescription>Allow users to comment and discuss this question.</FormDescription>
                        </div>
                        <FormControl><Switch checked={field.value} onCheckedChange={field.onChange}/></FormControl>
                        </FormItem>
                    )}
                />
                 <FormField
                    control={form.control}
                    name="isPublic"
                    render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                        <div className="space-y-0.5">
                            <FormLabel className="flex items-center gap-1.5">
                                {field.value ? <Globe className="w-4 h-4"/> : <Lock className="w-4 h-4"/>}
                                {field.value ? 'Public Question' : 'Connections Only'}
                            </FormLabel>
                            <FormDescription>
                                {field.value ? 'Visible to everyone on the platform.' : 'Only visible to your connections.'}
                            </FormDescription>
                        </div>
                        <FormControl><Switch checked={field.value} onCheckedChange={field.onChange}/></FormControl>
                        </FormItem>
                    )}
                />
            </div>


          </CardContent>
          <CardFooter className="border-t pt-6">
            <Button type="submit" disabled={isSubmitting || !currentUser} className="w-full sm:w-auto">
              <PlusCircle className="mr-2 h-4 w-4" />
              {isSubmitting ? "Submitting..." : "Submit Question"}
            </Button>
          </CardFooter>
        </form>
      </Form>
    </Card>
  );
}
