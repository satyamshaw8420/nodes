

"use client"; 

import React, { useState, useEffect, useCallback, useMemo, useContext, useRef } from 'react';
import { UserProfileCard } from '@/components/profile/user-profile-card';
import { DiscoverFilters } from '@/components/discover/discover-filters';
import type { User, Community, Meetup } from '@/types';
import { Skeleton } from '@/components/ui/skeleton';
import type { z } from 'zod';
import type { discoverFiltersSchema } from '@/components/discover/discover-filters';
import { Search as SearchIcon, Users2 as CommunitiesIcon, Users as StudentsIcon, CalendarClock, AlertTriangle } from 'lucide-react';
import { useAuth, useBlockedUsers } from '@/components/auth/auth-provider';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CommunityCard } from '@/components/community/community-card'; 
import { MeetupCard } from '@/components/meetup/meetup-card';
import { db } from '@/lib/firebase/client';
import { collection, getDocs, query, where, documentId, startAt, endAt, orderBy, or, and, QueryConstraint, Timestamp } from "firebase/firestore";
import { addMockMeetup, mockMeetups } from '@/lib/mock-data';


type DiscoverFiltersValues = z.infer<typeof discoverFiltersSchema>;

async function getSearchedUsers(filters: DiscoverFiltersValues, currentUserId?: string | null, blockedUserIds?: string[]): Promise<User[]> {
  const usersRef = collection(db, 'users');
  const constraints: QueryConstraint[] = [];

  if (filters.domain) {
    constraints.push(where('domain', '==', filters.domain));
  }
  
  // This is a simplified search. For full-text search, a dedicated service like Algolia would be better.
  if (filters.searchTerm) {
    const searchTermLower = filters.searchTerm.toLowerCase();
    // Firestore doesn't support case-insensitive `contains` or logical OR on different fields in this manner.
    // We will query by name prefix and then filter interests client-side.
     constraints.push(where("name", ">=", filters.searchTerm));
     constraints.push(where("name", "<=", filters.searchTerm + "\uf8ff"));
  }

  try {
    const finalQuery = query(usersRef, ...constraints);
    const querySnapshot = await getDocs(finalQuery);

    let fetchedUsers: User[] = [];
    querySnapshot.forEach((doc) => {
      fetchedUsers.push({ id: doc.id, ...doc.data() } as User);
    });
    
    // Perform remaining client-side filtering
    let filteredUsers = fetchedUsers;

    // Additional client-side filtering for interests if a search term is present
    if (filters.searchTerm) {
      const searchTermLower = filters.searchTerm.toLowerCase();
      filteredUsers = filteredUsers.filter(user => 
        user.name.toLowerCase().includes(searchTermLower) ||
        (user.interests && user.interests.some(interest => interest.toLowerCase().includes(searchTermLower)))
      );
    }
    
    // Filter out the current user
    if (currentUserId) {
      filteredUsers = filteredUsers.filter(u => u.id !== currentUserId);
    }
    
    // Filter out blocked users
    if (blockedUserIds && blockedUserIds.length > 0) {
      filteredUsers = filteredUsers.filter(user => !blockedUserIds.includes(user.id));
    }

    // Filter by radius (placeholder logic)
    if (filters.radius) {
      filteredUsers = filteredUsers.filter(user => user.radiusPreference <= filters.radius!);
    }

    return filteredUsers;
  } catch (error) {
    console.error("Error fetching users from Firestore:", error);
    return [];
  }
}


async function getFilteredCommunities(searchTerm?: string): Promise<Community[]> {
  try {
    const communitiesRef = collection(db, 'communities');
    const q = query(communitiesRef); // Removed orderBy to prevent index requirement
    const querySnapshot = await getDocs(q);

    let communities: Community[] = [];
    querySnapshot.forEach(doc => {
      const data = doc.data();
      const createdAt = data.createdAt;
      communities.push({
        id: doc.id,
        ...data,
        createdAt: createdAt && typeof createdAt.toDate === 'function' ? createdAt.toDate() : new Date()
      } as Community);
    });

    // Sort on the client side
    communities.sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime());

    if (searchTerm) {
      const lowercasedTerm = searchTerm.toLowerCase();
      return communities.filter(community => 
        community.name.toLowerCase().includes(lowercasedTerm) ||
        community.tags.some(tag => tag.toLowerCase().includes(lowercasedTerm))
      );
    }

    return communities;
  } catch (error) {
    console.error("Error fetching communities:", error);
    return [];
  }
}

async function getFilteredMeetups(searchTerm?: string): Promise<Meetup[]> {
  return new Promise((resolve) => {
    let filteredMeetups = [...mockMeetups];
    if (searchTerm) {
      const lowercasedTerm = searchTerm.toLowerCase();
      filteredMeetups = filteredMeetups.filter(m => 
        m.name.toLowerCase().includes(lowercasedTerm) ||
        m.tags.some(tag => tag.toLowerCase().includes(lowercasedTerm))
      );
    }
    setTimeout(() => {
      resolve(filteredMeetups);
    }, 200);
  });
}


export default function SearchPage() {
  const { user: currentUser } = useAuth();
  const { blockedUserIds } = useBlockedUsers();
  const [users, setUsers] = useState<User[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [meetups, setMeetups] = useState<Meetup[]>([]);

  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [isLoadingCommunities, setIsLoadingCommunities] = useState(true);
  const [isLoadingMeetups, setIsLoadingMeetups] = useState(true);
  
  const [filters, setFilters] = useState<DiscoverFiltersValues>({ radius: 10, searchTerm: "", domain: "" });

  const [activeTab, setActiveTab] = useState("students");
  
  // Memoize the initial filters to prevent re-initialization of child components
  const initialFiltersRef = useRef<DiscoverFiltersValues>(filters);
  
  useEffect(() => {
    // Update the ref when filters change
    initialFiltersRef.current = filters;
  }, [filters]);

  const fetchUsers = useCallback(async (filtersToUse: DiscoverFiltersValues) => {
    setIsLoadingUsers(true);
    const blockedIdsArray = Array.from(blockedUserIds);
    const fetchedUsers = await getSearchedUsers(filtersToUse, currentUser?.id, blockedIdsArray);
    setUsers(fetchedUsers);
    setIsLoadingUsers(false);
  }, [currentUser?.id, blockedUserIds]); 

  const fetchCommunitiesData = useCallback(async (filtersToUse: DiscoverFiltersValues) => {
    setIsLoadingCommunities(true);
    const fetchedCommunities = await getFilteredCommunities(filtersToUse.searchTerm);
    setCommunities(fetchedCommunities);
    setIsLoadingCommunities(false);
  }, []);

  const fetchMeetupsData = useCallback(async (filtersToUse: DiscoverFiltersValues) => {
    setIsLoadingMeetups(true);
    const fetchedMeetups = await getFilteredMeetups(filtersToUse.searchTerm);
    setMeetups(fetchedMeetups);
    setIsLoadingMeetups(false);
  }, []);


  useEffect(() => {
    if (activeTab === "students") {
      fetchUsers(filters);
    } else if (activeTab === "communities") {
      fetchCommunitiesData(filters);
    } else if (activeTab === "meetups") {
      fetchMeetupsData(filters);
    }
  }, [activeTab, filters, fetchUsers, fetchCommunitiesData, fetchMeetupsData]); 

  const handleFilterChange = useCallback((newFilters: DiscoverFiltersValues) => {
    setFilters(prev => {
        // Prevent re-render if filters haven't actually changed
        return JSON.stringify(prev) === JSON.stringify(newFilters) ? prev : newFilters;
    });
  }, []);
  
  useEffect(() => {
    const handleMeetupsUpdate = () => {
        if(activeTab === "meetups") fetchMeetupsData(filters);
    }

    window.addEventListener('mockMeetupsUpdated', handleMeetupsUpdate);

    return () => {
      window.removeEventListener('mockMeetupsUpdated', handleMeetupsUpdate);
    };
  }, [activeTab, filters, fetchMeetupsData]);


  return (
    <div className="container mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-center mb-8 gap-4">
        <h1 className="text-3xl font-bold text-foreground flex items-center">
          <SearchIcon className="w-8 h-8 mr-2 text-primary" /> 
          Search
        </h1>
      </div>

      <Tabs defaultValue="students" value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-1 sm:grid-cols-3 mb-6">
          <TabsTrigger value="students">
            <StudentsIcon className="w-5 h-5 mr-2" /> Students
          </TabsTrigger>
          <TabsTrigger value="communities">
            <CommunitiesIcon className="w-5 h-5 mr-2" /> Communities
          </TabsTrigger>
          <TabsTrigger value="meetups">
            <CalendarClock className="w-5 h-5 mr-2" /> Meetups
          </TabsTrigger>
        </TabsList>

        <TabsContent value="students">
          <DiscoverFilters onFilterChange={handleFilterChange} initialValues={{ radius: 10, searchTerm: "", domain: "" }}/>
          <section id="students-section" className="mt-8">
            {isLoadingUsers ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[...Array(3)].map((_, i) => (
                    <UserCardSkeleton key={`user-skel-${i}`} />
                ))}
                </div>
            ) : users.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {users.map((user) => (
                    <UserProfileCard key={user.id} user={user} className="shadow-md hover:shadow-lg transition-shadow duration-300" />
                ))}
                </div>
            ) : (
                <Card className="shadow-sm border-dashed border-muted-foreground/30">
                <CardContent className="p-10 text-center flex flex-col items-center">
                    <SearchIcon className="mx-auto h-20 w-20 text-muted-foreground/70 mb-6" />
                    <h3 className="text-2xl font-semibold mb-2 text-foreground">No Students Found</h3>
                    <p className="text-muted-foreground max-w-md">
                    Try adjusting your search term or filters. Broaden your criteria to discover more students.
                    </p>
                </CardContent>
                </Card>
            )}
          </section>
        </TabsContent>

        <TabsContent value="communities">
           <DiscoverFilters onFilterChange={handleFilterChange} initialValues={{ radius: 10, searchTerm: "", domain: "" }} showDomainFilter={false} showRadiusFilter={false} />
          <section id="communities-section" className="mt-8">
            {isLoadingCommunities ? (
               <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[...Array(3)].map((_, i) => (
                    <ContentCardSkeleton key={`comm-skel-${i}`} />
                ))}
                </div>
            ) : communities.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {communities.map((community) => (
                  <CommunityCard key={community.id} community={community} />
                ))}
              </div>
            ) : (
              <Card className="shadow-sm border-dashed border-muted-foreground/30">
                <CardContent className="p-10 text-center flex flex-col items-center">
                  <AlertTriangle className="mx-auto h-20 w-20 text-amber-500/70 mb-6" />
                  <h3 className="text-2xl font-semibold mb-2 text-foreground">No Communities Found</h3>
                  <p className="text-muted-foreground max-w-md">
                    No communities could be found. Try creating one!
                  </p>
                </CardContent>
              </Card>
            )}
          </section>
        </TabsContent>

        <TabsContent value="meetups">
           <DiscoverFilters onFilterChange={handleFilterChange} initialValues={{ radius: 10, searchTerm: "", domain: "" }} showDomainFilter={false} />
          <section id="meetups-section" className="mt-8">
           {isLoadingMeetups ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[...Array(3)].map((_, i) => (
                    <ContentCardSkeleton key={`meetup-skel-${i}`} />
                ))}
                </div>
            ) : meetups.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {meetups.map((meetup) => (
                  <MeetupCard key={meetup.id} meetup={meetup} />
                ))}
              </div>
            ) : (
              <Card className="shadow-sm border-dashed border-muted-foreground/30">
                <CardContent className="p-10 text-center flex flex-col items-center">
                  <AlertTriangle className="mx-auto h-20 w-20 text-amber-500/70 mb-6" />
                  <h3 className="text-2xl font-semibold mb-2 text-foreground">No Meetups Found</h3>
                  <p className="text-muted-foreground max-w-md">
                    No meetups are scheduled. Try creating one!
                  </p>
                </CardContent>
              </Card>
            )}
          </section>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function UserCardSkeleton() { 
  return (
    <div className="p-4 border rounded-lg shadow-sm bg-card">
      <div className="flex flex-col items-center">
        <Skeleton className="h-24 w-24 rounded-full mb-4" />
        <Skeleton className="h-6 w-3/4 mb-2" />
        <Skeleton className="h-4 w-1/2 mb-4" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <div className="flex space-x-2 pt-2">
          <Skeleton className="h-6 w-16 rounded-full" />
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-6 w-12 rounded-full" />
        </div>
      </div>
       <div className="flex gap-2 pt-4 border-t mt-4">
          <Skeleton className="h-9 flex-1 rounded-md" />
          <Skeleton className="h-9 flex-1 rounded-md" />
        </div>
    </div>
  );
}

function ContentCardSkeleton() { 
  return (
    <Card className="shadow-sm overflow-hidden rounded-xl">
      <Skeleton className="h-32 w-full" /> 
      <CardContent className="p-4">
        <Skeleton className="h-6 w-3/4 mb-2" />
        <Skeleton className="h-4 w-1/2 mb-3" />
        <Skeleton className="h-4 w-full mb-1" />
        <Skeleton className="h-4 w-full mb-1" />
        <Skeleton className="h-4 w-5/6 mb-3" />
         <div className="flex flex-wrap gap-1">
            <Skeleton className="h-5 w-16 rounded-full" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
      </CardContent>
      <CardContent className="p-3 border-t">
        <Skeleton className="h-9 w-full rounded-md" />
      </CardContent>
    </Card>
  );
}

    

    




    
    

    
