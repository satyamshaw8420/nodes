
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Send, PenSquare, Lightbulb, Image as ImageIcon } from "lucide-react";
import type { Post, PostType } from "@/types";
import { useState, useEffect } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useRouter } from "next/navigation";
import { db } from "@/lib/firebase/client";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";


const fileSchema = typeof window !== 'undefined' ? z.instanceof(FileList) : z.any();

const createPostSchema = z.object({
  postType: z.enum(["thought", "idea", "photo"]),
  content: z.string().max(1000).optional(),
  ideaTitle: z.string().max(100).optional(),
  ideaDescription: z.string().max(1000).optional(),
  photo: fileSchema.optional(),
  communityId: z.string().optional(),
}).superRefine((data, ctx) => {
  switch (data.postType) {
    case "thought":
      if (!data.content || data.content.trim().length < 1) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Thought content cannot be empty.", path: ["content"] });
      }
      break;
    case "idea":
      if (!data.ideaTitle || data.ideaTitle.trim().length < 1) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Idea title cannot be empty.", path: ["ideaTitle"] });
      }
      if (!data.ideaDescription || data.ideaDescription.trim().length < 1) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Idea description cannot be empty.", path: ["ideaDescription"] });
      }
      break;
    case "photo":
       if (!data.photo || data.photo.length === 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Please select a photo.", path: ["photo"] });
      }
      break;
  }
});

type CreatePostFormValues = z.infer<typeof createPostSchema>;

interface CreatePostFormProps {
  communityId?: string;
}

export function CreatePostForm({ communityId }: CreatePostFormProps) {
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<PostType>("thought");

  const form = useForm<CreatePostFormValues>({
    resolver: zodResolver(createPostSchema),
    defaultValues: {
      postType: "thought",
      content: "",
      ideaTitle: "",
      ideaDescription: "",
      photo: undefined,
      communityId: communityId || undefined,
    },
  });

  useEffect(() => {
    form.setValue('communityId', communityId || undefined);
  }, [communityId, form]);

  const onSubmit = async (values: CreatePostFormValues) => {
    console.log("Submitting post with values:", values);
    if (!currentUser) {
      toast({
        title: "Authentication Required",
        description: "Please sign in to create a post.",
        variant: "destructive",
      });
      return;
    }

    try {
      const postData: Partial<Post> = {
        userId: currentUser.id,
        authorName: currentUser.name || "Anonymous User",
        authorAvatarUrl: currentUser.avatarUrl || `https://placehold.co/40x40.png`,
        content: values.postType === 'idea' ? values.ideaDescription || "" : values.content || "",
        postType: values.postType,
        likesCount: 0,
        commentsCount: 0,
        timestamp: serverTimestamp(),
      };

      if (values.communityId) {
        postData.communityId = values.communityId;
      }
      
      if (values.postType === "photo") {
        // Using a placeholder as Firebase Storage is deferred
        postData.imageUrl = `https://placehold.co/600x400.png?text=${encodeURIComponent(values.content || 'Photo Post')}`
      }

      if (values.postType === 'idea' && values.ideaTitle) {
        postData.title = values.ideaTitle;
      }


      await addDoc(collection(db, "posts"), postData);

      toast({
        title: `${values.postType.charAt(0).toUpperCase() + values.postType.slice(1)} Shared!`,
        description: "Your content has been shared with the community.",
        variant: "default",
      });

      router.push(values.communityId ? `/community/${values.communityId}` : '/');
    } catch (error) {
        console.error("Error creating post:", error);
        toast({ title: "Error", description: "Failed to create post. Please try again.", variant: "destructive" });
    }
  };

  const onInvalid = (errors: any) => {
    console.warn("Post form validation failed:", errors);
    toast({
        title: "Validation Error",
        description: "Please check the form for missing or incorrect fields.",
        variant: "destructive",
    });
  };

  const handleTabChange = (value: string) => {
    const newTab = value as PostType;
    setActiveTab(newTab);
    // Reset fields to avoid carrying over data between tabs
    form.reset({
        postType: newTab,
        content: "",
        ideaTitle: "",
        ideaDescription: "",
        photo: undefined,
        communityId: communityId || undefined,
    });
    const fileInput = document.getElementById('photo-input') as HTMLInputElement | null;
    if (fileInput) fileInput.value = '';
  }

  return (
    <Card className="mb-6 shadow-md">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)}>
          <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
            <CardHeader className="p-0 border-b">
              <TabsList className="grid w-full grid-cols-3 rounded-none h-14">
                <TabsTrigger value="thought" className="rounded-none text-sm data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent">
                  <PenSquare className="w-5 h-5 mr-2" /> Share a Thought
                </TabsTrigger>
                <TabsTrigger value="idea" className="rounded-none text-sm data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent">
                  <Lightbulb className="w-5 h-5 mr-2" /> Post an Idea
                </TabsTrigger>
                <TabsTrigger value="photo" className="rounded-none text-sm data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent">
                  <ImageIcon className="w-5 h-5 mr-2" /> Upload a Photo
                </TabsTrigger>
              </TabsList>
            </CardHeader>

            <CardContent className="pt-6">
              <TabsContent value="thought" className="m-0 space-y-4">
                <FormField
                  control={form.control}
                  name="content"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="sr-only">What's on your mind?</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="What's on your mind?"
                          className="resize-none min-h-[120px]"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </TabsContent>

              <TabsContent value="idea" className="m-0 space-y-4">
                <FormField
                  control={form.control}
                  name="ideaTitle"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Idea Title</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g., New Project Concept" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="ideaDescription"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Idea Description</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Describe your idea in detail..."
                          className="resize-none min-h-[120px]"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </TabsContent>

              <TabsContent value="photo" className="m-0 space-y-4">
                <FormField
                  control={form.control}
                  name="photo"
                  render={({ field: { onChange, value, ...rest } }) => (
                    <FormItem>
                      <FormLabel>Upload Photo</FormLabel>
                      <FormControl>
                        <Input
                          id="photo-input"
                          type="file"
                          accept="image/*"
                          onChange={(e) => onChange(e.target.files)}
                          {...rest}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="content"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Caption (Optional)</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Add a caption to your photo..."
                          className="resize-none min-h-[80px]"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </TabsContent>
            </CardContent>
          </Tabs>

          <CardFooter className="flex justify-end pt-0">
            {!currentUser ? (
              <Button type="button" variant="outline" onClick={() => router.push('/signin')} className="w-full sm:w-auto">
                Sign In to Post
              </Button>
            ) : (
              <Button type="submit" disabled={form.formState.isSubmitting}>
                <Send className="mr-2 h-4 w-4" />
                {form.formState.isSubmitting ? "Posting..." : "Post"}
              </Button>
            )}
          </CardFooter>
        </form>
      </Form>
    </Card>
  );
}
