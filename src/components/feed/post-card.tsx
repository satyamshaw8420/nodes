
"use client";
import type { Post, User, Comment, Community } from '@/types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { ThumbsUp, MessageCircle, Share2, User as UserIcon, ChevronDown, ChevronUp, Link as LinkIcon, Users, Bookmark } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import Image from 'next/image';
import { useState, useEffect, memo, useCallback, useContext } from 'react';
import { useAuth, useLikedPosts, useSavedPosts } from '@/components/auth/auth-provider';
import { useToast } from '@/hooks/use-toast';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import Link from 'next/link';
import { CommentListItem } from './comment-list-item';
import { CommentInput } from './comment-input';
import { Skeleton } from '@/components/ui/skeleton';
import dynamic from 'next/dynamic';
import { db } from '@/lib/firebase/client';
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  addDoc,
  serverTimestamp,
  doc,
  updateDoc,
  increment,
  type Timestamp,
  getDoc,
  writeBatch,
  deleteDoc,
  runTransaction
} from 'firebase/firestore';


const SharePostDialog = dynamic(() => import('./share-post-dialog').then(mod => mod.SharePostDialog));

interface PostCardProps {
  post: Post;
}

const PostCardComponent = ({ post: initialPost }: PostCardProps) => {
  const { user: currentUser } = useAuth();
  const { likedPostIds, toggleLike: toggleLikeInContext } = useLikedPosts();
  const { savedPostIds, toggleSave: toggleSaveInContext } = useSavedPosts();
  const { toast } = useToast();

  const [likesCount, setLikesCount] = useState(initialPost.likesCount);
  const [commentsCount, setCommentsCount] = useState(initialPost.commentsCount);
  const [authorDetails, setAuthorDetails] = useState<User | null>(null);
  const [communityDetails, setCommunityDetails] = useState<Community | null>(null);

  const [showComments, setShowComments] = useState(false);
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);
  const [formattedTimestamp, setFormattedTimestamp] = useState<string>('');

  const isLiked = likedPostIds.has(initialPost.id);
  const isSaved = savedPostIds.has(initialPost.id);


  const getInitials = (name: string) => {
    if (!name) return '?';
    const names = name.split(' ');
    return names.map((n) => n[0]).join('').toUpperCase();
  };

  useEffect(() => {
    if (initialPost.timestamp) {
      setFormattedTimestamp(formatDistanceToNow(new Date(initialPost.timestamp), { addSuffix: true }));
    }

    getDoc(doc(db, 'users', initialPost.userId)).then(docSnap => {
      if (docSnap.exists()) {
        setAuthorDetails({ id: docSnap.id, ...docSnap.data() } as User);
      }
    });

    if (initialPost.communityId && currentUser) { // <-- FIX: Check for currentUser
      getDoc(doc(db, 'communities', initialPost.communityId)).then(docSnap => {
        if (docSnap.exists()) {
          setCommunityDetails({ id: docSnap.id, ...docSnap.data() } as Community);
        }
      }).catch(error => {
        // This catch block can help debug silent failures if needed.
        console.error("Error fetching community details in PostCard:", error);
      });
    }

  }, [initialPost, currentUser]); // <-- FIX: Add currentUser to dependency array


  useEffect(() => {
    if (!showComments || !initialPost.id) return;

    setCommentsLoading(true);
    const commentsQuery = query(
      collection(db, 'posts', initialPost.id, 'comments'),
      orderBy('timestamp', 'asc')
    );

    const unsubscribe = onSnapshot(commentsQuery, (snapshot) => {
      const fetchedComments: Comment[] = [];
      snapshot.forEach((doc) => {
        const data = doc.data();
        fetchedComments.push({
          id: doc.id,
          postId: initialPost.id,
          userId: data.userId,
          userName: data.userName,
          userAvatarUrl: data.userAvatarUrl,
          content: data.content,
          timestamp: data.timestamp as Timestamp,
        });
      });
      setComments(fetchedComments);
      setCommentsLoading(false);
    }, (error) => {
      console.error("Error fetching comments: ", error);
      toast({ title: "Error", description: "Could not load comments.", variant: "destructive" });
      setCommentsLoading(false);
    });

    return () => unsubscribe();
  }, [showComments, initialPost.id, toast]);


  const handleLikeToggle = useCallback(async () => {
    if (!currentUser) {
      toast({ title: "Authentication Required", description: "Please sign in to like posts.", variant: "destructive" });
      return;
    }

    const postRef = doc(db, 'posts', initialPost.id);
    const likeRef = doc(db, 'users', currentUser.id, 'likedPosts', initialPost.id);

    // Optimistic UI update
    toggleLikeInContext(initialPost.id);
    setLikesCount(prev => isLiked ? prev - 1 : prev + 1);

    try {
      await runTransaction(db, async (transaction) => {
        const postDoc = await transaction.get(postRef);
        if (!postDoc.exists()) {
          throw "Post does not exist!";
        }

        if (isLiked) { // Currently liked, so we are unliking
          transaction.update(postRef, { likesCount: increment(-1) });
          transaction.delete(likeRef);
        } else { // Currently not liked, so we are liking
          transaction.update(postRef, { likesCount: increment(1) });
          transaction.set(likeRef, { postId: initialPost.id, timestamp: serverTimestamp() });
        }
      });
    } catch (error) {
      console.error("Like transaction failed: ", error);
      // Revert optimistic update on failure
      toggleLikeInContext(initialPost.id);
      setLikesCount(prev => isLiked ? prev + 1 : prev - 1);
      toast({ title: "Error", description: "Could not update like status.", variant: "destructive" });
    }
  }, [currentUser, isLiked, initialPost.id, toast, toggleLikeInContext]);

  const handleSaveToggle = useCallback(async () => {
    if (!currentUser) {
      toast({ title: "Authentication Required", description: "Please sign in to save posts.", variant: "destructive" });
      return;
    }

    const saveRef = doc(db, 'users', currentUser.id, 'savedPosts', initialPost.id);

    // Optimistic update
    toggleSaveInContext(initialPost.id);

    try {
      if (isSaved) { // Currently saved, so unsave
        await deleteDoc(saveRef);
        toast({ description: "Post unsaved." });
      } else { // Not saved, so save it
        await setDoc(saveRef, { postId: initialPost.id, timestamp: serverTimestamp() });
        toast({ description: "Post saved!" });
      }
    } catch (error) {
      // Revert UI on failure
      toggleSaveInContext(initialPost.id);
      console.error("Error saving post:", error);
      toast({ title: "Error", description: "Could not save the post.", variant: "destructive" });
    }
  }, [currentUser, isSaved, initialPost.id, toast, toggleSaveInContext]);


  const handleCommentSubmit = useCallback(async (commentText: string) => {
    if (!currentUser) {
      toast({ title: "Authentication Required", description: "Please sign in to comment.", variant: "destructive" });
      return;
    }
    setIsSubmittingComment(true);

    try {
      const batch = writeBatch(db);

      // 1. Add new comment to subcollection
      const newCommentRef = doc(collection(db, 'posts', initialPost.id, 'comments'));
      batch.set(newCommentRef, {
        postId: initialPost.id,
        userId: currentUser.id,
        userName: currentUser.name || "Anonymous",
        userAvatarUrl: currentUser.avatarUrl || `https://placehold.co/40x40.png`,
        content: commentText,
        timestamp: serverTimestamp(),
      });

      // 2. Increment comments count on the post
      const postRef = doc(db, 'posts', initialPost.id);
      batch.update(postRef, { commentsCount: increment(1) });

      await batch.commit();

      setCommentsCount(prev => prev + 1); // Optimistic update for UI

      toast({ title: "Comment Posted", description: "Your comment has been added." });
    } catch (error) {
      console.error("Error posting comment:", error);
      toast({ title: "Error", description: "Failed to post comment.", variant: "destructive" });
    } finally {
      setIsSubmittingComment(false);
    }
  }, [currentUser, initialPost.id, toast]);

  const handleCopyLink = useCallback(() => {
    const postUrl = `${window.location.origin}/post/${initialPost.id}`;
    navigator.clipboard.writeText(postUrl)
      .then(() => toast({ description: "Link copied to clipboard!" }))
      .catch(err => {
        console.error("Failed to copy link: ", err);
        toast({ description: "Failed to copy link.", variant: "destructive" });
      });
  }, [initialPost.id, toast]);

  const handleOpenShareDialog = useCallback(() => {
    if (!currentUser) {
      toast({ title: "Authentication Required", description: "Please sign in to share posts.", variant: "destructive" });
      return;
    }
    setIsShareDialogOpen(true);
  }, [currentUser, toast]);

  const handleActualShare = useCallback((selectedFriendIds: string[], message: string) => {
    console.log(`Sharing post ${initialPost.id} with friends: ${selectedFriendIds.join(', ')}. Message: ${message}`);
    toast({ title: "Post Shared", description: `Shared with ${selectedFriendIds.length} friend(s). (Simulated)` });
  }, [initialPost.id, toast]);

  return (
    <>
      <Card className="overflow-hidden shadow-md hover:shadow-lg transition-shadow duration-300">
        <CardHeader className="flex flex-row items-center gap-3 p-4">
          <Popover>
            <PopoverTrigger asChild>
              <Avatar className="h-10 w-10 cursor-pointer" data-ai-hint="profile avatar">
                <AvatarImage src={authorDetails?.avatarUrl} alt={authorDetails?.name} />
                <AvatarFallback>{getInitials(authorDetails?.name || '')}</AvatarFallback>
              </Avatar>
            </PopoverTrigger>
            <PopoverContent className="w-80 z-50">
              {authorDetails ? (
                <div className="grid gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      <Avatar className="h-12 w-12" data-ai-hint="profile avatar large">
                        <AvatarImage src={authorDetails.avatarUrl} alt={authorDetails.name} />
                        <AvatarFallback>{getInitials(authorDetails.name)}</AvatarFallback>
                      </Avatar>
                      <div>
                        <h4 className="font-semibold">{authorDetails.name}</h4>
                        <p className="text-sm text-muted-foreground">
                          {authorDetails.domain} - {authorDetails.stream}
                        </p>
                      </div>
                    </div>
                    <p className="text-sm text-muted-foreground line-clamp-3">{authorDetails.bio}</p>
                  </div>
                  <Button asChild className="w-full">
                    <Link href={`/user/${authorDetails.id}`}>
                      <UserIcon className="mr-2 h-4 w-4" /> View Profile
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-12 w-12 rounded-full" />
                    <div>
                      <Skeleton className="h-5 w-24 mb-1" />
                      <Skeleton className="h-4 w-16" />
                    </div>
                  </div>
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-9 w-full" />
                </div>
              )}
            </PopoverContent>
          </Popover>
          <div className="grid gap-0.5">
            <div className="flex items-center gap-2">
              <div className="font-semibold text-sm hover:underline">
                <Link href={`/user/${initialPost.userId}`}>{authorDetails?.name || <Skeleton className="h-4 w-24" />}</Link>
              </div>
              {communityDetails && (
                <>
                  <span className="text-sm text-muted-foreground">&middot;</span>
                  <div className="text-xs font-medium text-muted-foreground">
                    Posted in <Link href={`/community/${communityDetails.id}`} className="hover:underline text-primary">{communityDetails.name}</Link>
                  </div>
                </>
              )}
            </div>
            <div className="text-xs text-muted-foreground">
              {formattedTimestamp || <Skeleton className="h-3 w-20 inline-block" />}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4 pt-0">
          {initialPost.postType === 'idea' && initialPost.title && (
            <h2 className="text-xl font-semibold mb-2 text-foreground">{initialPost.title}</h2>
          )}
          {initialPost.postType === 'photo' && initialPost.imageUrl && (
            <div className="relative w-full aspect-video rounded-md overflow-hidden mb-3" data-ai-hint="user uploaded image">
              <Image
                src={initialPost.imageUrl}
                alt={initialPost.title || initialPost.content.substring(0, 50) || 'User uploaded image'}
                fill
                style={{ objectFit: 'cover' }}
                sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
              />
            </div>
          )}
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{initialPost.content}</p>
        </CardContent>
        <CardFooter className="p-4 pt-2 border-t flex-col items-stretch">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-primary" onClick={handleLikeToggle}>
                <ThumbsUp className={`mr-2 h-4 w-4 ${isLiked ? 'fill-primary text-primary' : ''}`} /> {likesCount}
              </Button>
              <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-primary" onClick={() => setShowComments(!showComments)}>
                <MessageCircle className="mr-2 h-4 w-4" /> {commentsCount}
                {showComments ? <ChevronUp className="ml-1 h-3 w-3" /> : <ChevronDown className="ml-1 h-3 w-3" />}
              </Button>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-primary">
                    <Share2 className="mr-2 h-4 w-4" /> Share
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-2">
                  <div className="flex flex-col gap-1">
                    <Button variant="ghost" size="sm" onClick={handleCopyLink} className="justify-start">
                      <LinkIcon className="mr-2 h-4 w-4" /> Copy Link
                    </Button>
                    <Button variant="ghost" size="sm" onClick={handleOpenShareDialog} className="justify-start">
                      <Users className="mr-2 h-4 w-4" /> Share with Friends
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary" onClick={handleSaveToggle}>
              <Bookmark className={`h-5 w-5 ${isSaved ? 'fill-primary text-primary' : ''}`} />
              <span className="sr-only">{isSaved ? 'Unsave Post' : 'Save Post'}</span>
            </Button>
          </div>
          {showComments && (
            <div className="mt-4 pt-4 border-t">
              <h4 className="text-sm font-semibold mb-2 text-foreground">Comments</h4>
              {commentsLoading ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-3"><Skeleton className="h-8 w-8 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-1/2" /></div></div>
                </div>
              ) : comments.length > 0 ? (
                <div className="space-y-1 max-h-60 overflow-y-auto pr-2">
                  {comments.map(comment => (
                    <CommentListItem key={comment.id} comment={comment} />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground text-center py-2">No comments yet. Be the first to comment!</p>
              )}
              <CommentInput
                postId={initialPost.id}
                onCommentSubmit={handleCommentSubmit}
                isSubmitting={isSubmittingComment}
              />
            </div>
          )}
        </CardFooter>
      </Card>
      {currentUser && isShareDialogOpen && (
        <SharePostDialog
          isOpen={isShareDialogOpen}
          onOpenChange={setIsShareDialogOpen}
          post={initialPost}
          currentUser={currentUser}
          onShare={handleActualShare}
        />
      )}
    </>
  );
}

export const PostCard = memo(PostCardComponent);
