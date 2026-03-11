
"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarTrigger,
  SidebarInset,
  SidebarSeparator,
  SidebarMenuButton,
} from '@/components/ui/sidebar';
import { Button } from "@/components/ui/button";
import { ScrollArea } from '@/components/ui/scroll-area';
import { Logo } from '@/components/icons/logo';
import { mainNavItems, userNavItems } from '@/lib/constants';
import { SidebarNav } from './sidebar-nav';
import { LogOut, UserCircle, Users, UserPlus, ListChecks } from 'lucide-react';
import { useAuth, useAllChats } from '@/components/auth/auth-provider';
import { usePathname, useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import dynamic from 'next/dynamic';
// Alias imports from ui/sheet to avoid potential naming conflicts with dynamically imported AlertDialog parts
import { Sheet, SheetContent, SheetHeader as ActualSheetHeader, SheetTitle as ActualSheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { FloatingTodoList } from '@/components/todo/floating-todo-list';

// Lazy load AlertDialog
const AlertDialog = dynamic(() => import('@/components/ui/alert-dialog').then(mod => mod.AlertDialog));
const AlertDialogAction = dynamic(() => import('@/components/ui/alert-dialog').then(mod => mod.AlertDialogAction));
const AlertDialogCancel = dynamic(() => import('@/components/ui/alert-dialog').then(mod => mod.AlertDialogCancel));
const AlertDialogContent = dynamic(() => import('@/components/ui/alert-dialog').then(mod => mod.AlertDialogContent));
const AlertDialogDescription = dynamic(() => import('@/components/ui/alert-dialog').then(mod => mod.AlertDialogDescription));
const AlertDialogFooter = dynamic(() => import('@/components/ui/alert-dialog').then(mod => mod.AlertDialogFooter));
// AlertDialogHeader and AlertDialogTitle are implicitly part of the AlertDialog dynamic import
const DynamicAlertDialogHeader = dynamic(() => import('@/components/ui/alert-dialog').then(mod => mod.AlertDialogHeader));
const DynamicAlertDialogTitle = dynamic(() => import('@/components/ui/alert-dialog').then(mod => mod.AlertDialogTitle));


export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, signOutUser, loading, pendingConnectionRequestsCount } = useAuth();
  const { totalUnreadCount } = useAllChats();
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const [isAccountOptionsOpen, setIsAccountOptionsOpen] = useState(false);
  const [isTodoListOpen, setIsTodoListOpen] = useState(false);

  useEffect(() => {
    if (!loading) {
      const isAuthPage = pathname === '/signin' || pathname === '/signup' || pathname === '/accounts';
      
      // Check if current path or its parent requires authentication
      const checkRequiresAuth = () => {
        for (const item of mainNavItems) {
          if (item.href === pathname && item.requiresAuth) return true;
          if (item.subItems) {
            for (const subItem of item.subItems) {
              if (subItem.href === pathname && (subItem.requiresAuth || item.requiresAuth)) return true;
            }
          }
        }
        return false;
      };

      if (user && isAuthPage) {
        router.replace('/');
      } else if (!user && !isAuthPage && checkRequiresAuth()) {
        toast({ title: "Login Required", description: "Please sign in to access this page." });
        router.replace('/signin');
      }
    }
  }, [user, loading, pathname, router, toast]);

  if (pathname === "/signin" || pathname === "/signup" || pathname === "/accounts") {
    return <>{children}</>;
  }

  const getInitials = (name: string | null | undefined) => {
    if (!name) return "?";
    return name.split(' ').map(n => n[0]).join('').toUpperCase();
  };

  const handleLogout = () => {
    signOutUser();
    setIsAccountOptionsOpen(false);
  };

  const handleSwitchAccounts = () => {
    router.push('/accounts');
    setIsAccountOptionsOpen(false);
  };

  const handleAddAccount = () => {
    signOutUser();
    router.push('/signup');
    setIsAccountOptionsOpen(false);
  }

  const navItemsWithBadges = mainNavItems.map(item => {
    if (item.href === '/messages') {
      return { ...item, badgeCount: totalUnreadCount };
    }
    if (item.href === '/connections') {
      return {
        ...item,
        subItems: item.subItems?.map(subItem => {
          if (subItem.href === '/connections') {
            return { ...subItem, badgeCount: pendingConnectionRequestsCount || 0 };
          }
          return subItem;
        })
      };
    }
    return item;
  });


  return (
    <>
      <SidebarProvider defaultOpen={true}>
        <Sidebar collapsible="icon" variant="sidebar" side="left" className="border-r">
          <SidebarHeader className="p-4 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2">
              <Logo className="h-8 w-auto" />
            </Link>
          </SidebarHeader>
          <SidebarContent asChild>
            <ScrollArea className="h-full p-2">
              <SidebarNav items={navItemsWithBadges} />
            </ScrollArea>
          </SidebarContent>
          <SidebarSeparator />
          <SidebarFooter className="p-2">
            <SidebarNav items={userNavItems} />
            {user && !loading && (
              <div className="mt-auto">
                <SidebarMenuButton
                  tooltip={{ children: "Account Options", className: "capitalize" }}
                  aria-label="Account Options"
                  className="justify-start w-full"
                  onClick={() => setIsAccountOptionsOpen(true)}
                >
                  <Avatar className="h-5 w-5 mr-0" data-ai-hint="user avatar small">
                    <AvatarImage src={user.avatarUrl || user.photoURL || undefined} alt={user.name || user.displayName || "User"} />
                    <AvatarFallback>{getInitials(user.name || user.displayName)}</AvatarFallback>
                  </Avatar>
                  <span className="truncate">{user.name || user.displayName}</span>
                </SidebarMenuButton>
              </div>
            )}
            {!user && !loading && (
              <div className="mt-auto">
                <SidebarMenuButton
                  tooltip={{ children: "Sign In / Sign Up", className: "capitalize" }}
                  aria-label="Sign In / Sign Up"
                  className="justify-start w-full"
                  onClick={() => router.push('/signin')}
                >
                  <UserCircle className="h-5 w-5" />
                  <span className="truncate">Account</span>
                </SidebarMenuButton>
              </div>
            )}
          </SidebarFooter>
        </Sidebar>
        <SidebarInset className="flex flex-col">
          <header className="sticky top-0 z-10 flex h-14 items-center gap-4 border-b bg-background/80 backdrop-blur-sm px-6 md:hidden">
            <SidebarTrigger />
            <Link href="/" className="flex items-center">
              <Logo className="h-6 w-auto" />
            </Link>
            <div className="ml-auto">
              {user && !loading && (
                <Avatar className="h-8 w-8" data-ai-hint="user avatar">
                  <AvatarImage src={user.avatarUrl || user.photoURL || undefined} alt={user.name || user.displayName || "User"} />
                  <AvatarFallback>{getInitials(user.name || user.displayName)}</AvatarFallback>
                </Avatar>
              )}
            </div>
          </header>
          <ScrollArea className="flex-1">
            <main className="p-4 sm:p-6 lg:p-8 relative">
              {children}
            </main>
          </ScrollArea>
        </SidebarInset>
      </SidebarProvider>

      <Sheet open={isTodoListOpen} onOpenChange={setIsTodoListOpen}>
        <SheetTrigger asChild>
          <Button
            variant="default"
            size="icon"
            className="fixed bottom-6 right-6 h-14 w-14 rounded-full shadow-lg z-50"
            aria-label="Open To-Do List"
          >
            <ListChecks className="h-6 w-6" />
          </Button>
        </SheetTrigger>
        <SheetContent side="right" className="w-full sm:max-w-md p-0 border-l">
          <ActualSheetHeader className="sr-only">
            <ActualSheetTitle>To-Do List and Reminders</ActualSheetTitle>
          </ActualSheetHeader>
          <FloatingTodoList />
        </SheetContent>
      </Sheet>


      {isAccountOptionsOpen && AlertDialog && AlertDialogContent && DynamicAlertDialogHeader && AlertDialogDescription && AlertDialogFooter && AlertDialogCancel && AlertDialogAction && DynamicAlertDialogTitle && (
        <AlertDialog open={isAccountOptionsOpen} onOpenChange={setIsAccountOptionsOpen}>
          <AlertDialogContent>
            <DynamicAlertDialogHeader>
              <DynamicAlertDialogTitle>Account Options</DynamicAlertDialogTitle>
              <AlertDialogDescription>
                Manage your account or sign out.
              </AlertDialogDescription>
            </DynamicAlertDialogHeader>
            <AlertDialogFooter className="flex-col sm:flex-col sm:space-x-0 gap-2">
              <Button variant="outline" onClick={handleSwitchAccounts} className="w-full justify-start">
                <Users className="mr-2 h-4 w-4" /> Switch or Manage Accounts
              </Button>
              <Button variant="outline" onClick={handleAddAccount} className="w-full justify-start">
                <UserPlus className="mr-2 h-4 w-4" /> Add Account
              </Button>
              <Button variant="destructive" onClick={handleLogout} className="w-full justify-start">
                <LogOut className="mr-2 h-4 w-4" /> Logout
              </Button>
              <AlertDialogCancel className="w-full mt-2 sm:mt-2">Cancel</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
