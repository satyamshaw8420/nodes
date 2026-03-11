
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { CalendarPlus, Image as ImageIcon, Tag, PlusCircle, MapPin, Tv2, ClockIcon } from "lucide-react";
import type { Meetup } from "@/types";
import { useAuth } from "@/components/auth/auth-provider";
import { addMockMeetup } from "@/lib/mock-data"; 
import { useRouter } from "next/navigation";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { Switch } from "@/components/ui/switch";

const createMeetupSchema = z.object({
  name: z.string().min(3, "Meetup name must be at least 3 characters.").max(100, "Meetup name is too long."),
  description: z.string().min(10, "Description must be at least 10 characters.").max(1000, "Description is too long."),
  date: z.date({ required_error: "Please select a date for the meetup."}),
  time: z.string().min(1, "Please specify the time.").regex(/^(\d{1,2}:\d{2}\s*(AM|PM))\s*-\s*(\d{1,2}:\d{2}\s*(AM|PM))$/i, "Invalid time format. Use HH:MM AM/PM - HH:MM AM/PM"),
  location: z.string().min(3, "Location must be at least 3 characters long."),
  isOnline: z.boolean().default(false),
  tags: z.string().min(2, "Please add at least one tag.").max(100, "Tags list is too long."),
  imageUrl: z.string().url({ message: "Please enter a valid URL." }).optional().or(z.literal('')),
});

type CreateMeetupFormValues = z.infer<typeof createMeetupSchema>;

export function CreateMeetupForm() {
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const router = useRouter();

  const form = useForm<CreateMeetupFormValues>({
    resolver: zodResolver(createMeetupSchema),
    defaultValues: {
      name: "",
      description: "",
      date: undefined,
      time: "",
      location: "",
      isOnline: false,
      tags: "",
      imageUrl: "",
    },
  });

  const onSubmit = async (values: CreateMeetupFormValues) => {
    console.log("Submitting meetup with values:", values);
    if (!currentUser) {
      toast({
        title: "Authentication Required",
        description: "Please sign in to create a meetup.",
        variant: "destructive",
      });
      return;
    }

    try {
      // Simulate API call delay
      await new Promise(resolve => setTimeout(resolve, 800));
      
      const newMeetup: Meetup = {
        id: `meetup-${Date.now()}`,
        creatorId: currentUser.id,
        name: values.name,
        description: values.description,
        date: values.date.toISOString(),
        time: values.time,
        location: values.location,
        isOnline: values.isOnline,
        organizer: { 
          id: currentUser.id, 
          name: currentUser.name || "Current User", 
          avatarUrl: currentUser.avatarUrl || `https://picsum.photos/seed/${currentUser.id}/40/40` 
        },
        tags: values.tags.split(',').map(tag => tag.trim()).filter(tag => tag.length > 0),
        imageUrl: values.imageUrl || `https://placehold.co/400x200.png?text=${encodeURIComponent(values.name)}`,
        attendeeCount: 1,
      };

      addMockMeetup(newMeetup);

      toast({
        title: "Meetup Created!",
        description: `${values.name} has been successfully scheduled.`,
        variant: "default",
      });
      
      form.reset();
      router.push('/search?tab=meetups');
    } catch (error) {
      console.error("Error creating meetup:", error);
      toast({ 
        title: "Error", 
        description: "Failed to create meetup. Please try again.", 
        variant: "destructive" 
      });
    }
  };

  const onInvalid = (errors: any) => {
    console.warn("Meetup form validation failed:", errors);
    toast({
        title: "Validation Error",
        description: "Please check all fields. Time format must be 'HH:MM AM/PM - HH:MM AM/PM'.",
        variant: "destructive",
    });
  };

  return (
    <Card className="shadow-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-2xl">
            <CalendarPlus className="w-7 h-7 text-primary" /> Create a New Meetup
        </CardTitle>
        <CardDescription>
            Organize an event for students to gather, learn, or socialize.
        </CardDescription>
      </CardHeader>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)}>
          <CardContent className="space-y-6">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Meetup Name</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g., Tech Talk: Future of AI" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="What is this meetup about?"
                      className="resize-none min-h-[100px]"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <FormField
                control={form.control}
                name="date"
                render={({ field }) => (
                    <FormItem className="flex flex-col">
                    <FormLabel>Date</FormLabel>
                    <Popover>
                        <PopoverTrigger asChild>
                        <FormControl>
                            <Button
                            variant={"outline"}
                            className={cn(
                                "w-full pl-3 text-left font-normal",
                                !field.value && "text-muted-foreground"
                            )}
                            >
                            {field.value ? (
                                format(field.value, "PPP")
                            ) : (
                                <span>Pick a date</span>
                            )}
                            <CalendarPlus className="ml-auto h-4 w-4 opacity-50" />
                            </Button>
                        </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                            mode="single"
                            selected={field.value}
                            onSelect={field.onChange}
                            disabled={(date) =>
                                date < new Date(new Date().setHours(0,0,0,0)) // Disable past dates
                            }
                            initialFocus
                        />
                        </PopoverContent>
                    </Popover>
                    <FormMessage />
                    </FormItem>
                )}
                />
                 <FormField
                    control={form.control}
                    name="time"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel className="flex items-center gap-1"><ClockIcon className="w-4 h-4"/> Time</FormLabel>
                        <FormControl>
                            <Input placeholder="e.g., 6:00 PM - 8:00 PM" {...field} />
                        </FormControl>
                        <FormMessage />
                        </FormItem>
                    )}
                />
            </div>
            <FormField
                control={form.control}
                name="isOnline"
                render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                    <div className="space-y-0.5">
                        <FormLabel className="flex items-center gap-1.5"><Tv2 className="w-4 h-4"/> Online Event</FormLabel>
                        <FormDescription>
                        Is this meetup happening online?
                        </FormDescription>
                    </div>
                    <FormControl>
                        <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        />
                    </FormControl>
                    </FormItem>
                )}
            />
             <FormField
                control={form.control}
                name="location"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel className="flex items-center gap-1">
                        {form.watch("isOnline") ? <Tv2 className="w-4 h-4"/> : <MapPin className="w-4 h-4"/>}
                        Location / Platform
                    </FormLabel>
                    <FormControl>
                        <Input placeholder={form.watch("isOnline") ? "e.g., Zoom, Google Meet link" : "e.g., Community Hall, Downtown"} {...field} />
                    </FormControl>
                    <FormMessage />
                    </FormItem>
                )}
            />
            <FormField
              control={form.control}
              name="tags"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-1"><Tag className="w-4 h-4"/> Tags</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g., AI, Tech Talk, Networking" {...field} />
                  </FormControl>
                  <FormDescription>
                    Comma-separated list of relevant tags.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="imageUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-1"><ImageIcon className="w-4 h-4"/> Banner Image URL (Optional)</FormLabel>
                  <FormControl>
                    <Input type="url" placeholder="https://example.com/meetup-banner.png" {...field} />
                  </FormControl>
                  <FormDescription>
                    Link to an image for your meetup banner. If left blank, a placeholder will be used.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
          <CardFooter className="border-t pt-6 flex justify-end">
            {!currentUser ? (
              <Button type="button" variant="outline" onClick={() => router.push('/signin')} className="w-full sm:w-auto">
                Sign In to Schedule Meetup
              </Button>
            ) : (
              <Button type="submit" disabled={form.formState.isSubmitting} className="w-full sm:w-auto">
                <PlusCircle className="mr-2 h-4 w-4" />
                {form.formState.isSubmitting ? "Scheduling..." : "Schedule Meetup"}
              </Button>
            )}
          </CardFooter>
        </form>
      </Form>
    </Card>
  );
}
