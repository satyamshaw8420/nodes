
import type { LucideIcon } from 'lucide-react';
import type { Timestamp, FieldValue } from 'firebase/firestore';

export interface User {
  id: string; // Firebase UID
  userId: string; // For rule checks
  name: string;
  email: string;
  avatarUrl: string;
  backgroundUrl?: string;
  domain: string;
  stream: string;
  interests: string[];
  radiusPreference: number;
  bio: string;
  location?: {
    latitude: number;
    longitude: number;
  };
  joinedDate: string; // ISO string
  isVerified?: boolean;
  publicVisibility?: boolean;
  // Firebase User properties that might be on the object
  displayName?: string | null;
  photoURL?: string | null;
  createdAt?: Timestamp | FieldValue | Date;
}

export type PostType = 'thought' | 'idea' | 'photo';

export interface Comment {
  id: string;
  postId: string;
  userId: string;
  userName: string;
  userAvatarUrl: string;
  content: string;
  timestamp: Timestamp | Date | string;
  createdAt?: Timestamp | FieldValue | Date;
}

export interface Post {
  id:string;
  userId: string;
  authorName: string;
  authorAvatarUrl: string;
  content: string;
  postType?: PostType;
  title?: string;
  imageUrl?: string;
  communityId?: string;
  likesCount: number;
  commentsCount: number;
  timestamp: Timestamp | FieldValue | string;
}


// --- Real-time Chat Types ---
export interface ChatParticipant extends Pick<User, 'id' | 'name' | 'avatarUrl' | 'email'> {}

export interface Message {
  id: string; // Firestore document ID
  chatId: string; // Parent chat document ID
  senderId: string;
  senderName: string; // Denormalized for display
  senderAvatarUrl: string; // Denormalized for display
  content: string;
  timestamp: Timestamp | Date | string; // Firestore Timestamp on read/write, Date or string for display
  participantIds: string[]; // REQUIRED for new security rule on first message
  isRead?: boolean; // Optional: for read receipts
}

export interface Chat {
  id: string; // Firestore document ID
  participantIds: string[]; // Array of user IDs for querying
  participants: ChatParticipant[]; // Denormalized participant details for easy display
  lastMessage?: {
    content: string;
    senderId: string;
    timestamp: Timestamp | Date | string;
  };
  createdAt: Timestamp | Date; // Firestore Timestamp or serverTimestamp on write, Date on read
  updatedAt: Timestamp | Date; // Firestore Timestamp or serverTimestamp on write, Date on read
  unreadCount?: { [userId: string]: number };
}
// --- End Real-time Chat Types ---


export interface NotificationActor extends Pick<User, 'id' | 'name' | 'avatarUrl'> {}

export interface Notification {
  id: string;
  recipientId: string;
  actorId?: string; // actorId is now optional
  actor: NotificationActor;
  type: 'connection_request' | 'connection_accepted' | 'like' | 'comment' | 'system' | 'community_request';
  message: string;
  isRead: boolean;
  status?: 'pending' | 'accepted' | 'declined'; // For connection requests
  targetLink?: string; // e.g., link to the post that was liked
  communityId?: string; // For community requests
  createdAt: Timestamp | Date;
  updatedAt: Timestamp | Date;
}


export interface Community {
  id:string;
  creatorId: string;
  creatorName: string; // Denormalized for display
  name: string;
  description: string;
  memberCount: number;
  tags: string[];
  imageUrl?: string;
  requiredRadiusForDiscovery?: number;
  privacy: 'public' | 'private'; // Anyone can join vs. request to join
  createdAt: Timestamp | FieldValue | Date;
}

export interface Classroom {
  id: string;
  creatorId: string;
  creatorName: string;
  name: string;
  subject: string;
  classCode: string; // Unique code to join
  memberIds: string[];
  createdAt: Timestamp | FieldValue | Date;
}


export interface Meetup {
  id: string;
  creatorId: string;
  name: string;
  description: string;
  date: string; // ISO string for event date/time
  time: string; // Formatted time string e.g., "6:00 PM - 8:00 PM"
  location: string;
  isOnline?: boolean;
  organizer: Pick<User, 'id' | 'name' | 'avatarUrl'>;
  tags: string[];
  attendeeCount: number;
  imageUrl?: string;
  requiredRadiusForDiscovery?: number;
}

export type QuestionType = 'standard' | 'coding' | 'difference';

export interface StudyQuestion {
  id: string;
  domain: string;
  questionText: string;
  // Standard and Coding question fields
  answerText?: string; 
  // Coding-specific fields
  starterCode?: string;
  // Difference-specific fields
  sharedContext?: string;
  topicA?: string;
  topicB?: string;
  // Metadata
  questionType: QuestionType;
  areCommentsEnabled: boolean;
  isPublic: boolean;
  classroomId?: string;
  authorId: string;
  commentsCount: number;
  createdAt: Timestamp | FieldValue | Date;
}


export interface LeaderboardEntry {
  userId: string;
  userName: string;
  avatarUrl: string;
  score: number;
  participation: number;
}

export interface AppUpdate {
  id: string;
  title: string;
  description: string;
  status: 'Coming Soon' | 'In Development' | 'Beta Testing' | 'Launched';
  estimatedDate?: string;
  icon?: LucideIcon;
  imageUrl?: string;
  tags?: string[];
  version?: string;
}

export interface VerificationRequest {
  userId: string;
  documentUrl: string; // URL from Firebase Storage
  status: 'pending' | 'approved' | 'rejected'; // Status of the request
  submittedAt: Timestamp | Date; // Firestore Timestamp
  reviewedAt?: Timestamp | Date; // Firestore Timestamp
  reviewerNotes?: string; // Optional notes from the admin/reviewer
}

export interface TodoItem {
  id: string;
  text: string;
  completed: boolean;
  dueDate?: string; // ISO string for datetime-local input
  reminded?: boolean;
}
