
"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';
import {
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuBadge,
} from '@/components/ui/sidebar';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import type { NavItem } from '@/lib/constants';

interface SidebarNavProps {
  items: NavItem[];
  className?: string;
}

export function SidebarNav({ items, className }: SidebarNavProps) {
  const pathname = usePathname();

  if (!items?.length) {
    return null;
  }

  const getAccordionDefaultValue = (itemLabel: string, subItems: NavItem[] = []) => {
    if (subItems.some(subItem => (subItem.href === '/' && pathname === '/') || (subItem.href !== '/' && pathname.startsWith(subItem.href)))) {
      return itemLabel;
    }
    return undefined;
  };


  return (
    <SidebarMenu className={cn("flex flex-col gap-1", className)}>
      {items.map((item, index) => {
        const Icon = item.icon;
        const badgeCount = (item as any).badgeCount;

        if (item.subItems && item.subItems.length > 0) {
          const isAnySubItemActive = item.subItems.some(subItem =>
            (subItem.href === '/' && pathname === '/') || (subItem.href !== '/' && pathname.startsWith(subItem.href))
          );
          return (
            <SidebarMenuItem key={index} className="p-0 list-none"> {/* Ensure li styling is appropriate */}
              <Accordion type="single" collapsible className="w-full" defaultValue={getAccordionDefaultValue(item.label, item.subItems)}>
                <AccordionItem value={item.label} className="border-none">
                  <AccordionTrigger
                    className={cn(
                      "flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-none ring-sidebar-ring transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 [&_svg:last-child]:data-[state=open]:rotate-180",
                      "hover:no-underline",
                      isAnySubItemActive && "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                    )}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="truncate flex-1">{item.label}</span>
                    {/* Chevron is part of AccordionTrigger by default */}
                  </AccordionTrigger>
                  <AccordionContent className="pt-1 pb-0 mt-0.5 space-y-0.5 border-l-2 border-sidebar-border ml-[calc(0.625rem+2px)] pl-3 mr-1"> {/* Adjusted indentation */}
                    {item.subItems.map((subItem, subIndex) => {
                      const SubIcon = subItem.icon;
                      const isSubActive = (subItem.href === '/' && pathname === '/') || (subItem.href !== '/' && pathname.startsWith(subItem.href));
                      const subBadgeCount = (subItem as any).badgeCount;

                      return (
                        <SidebarMenuButton
                          key={subIndex}
                          asChild
                          isActive={isSubActive}
                          tooltip={{ children: subItem.tooltip || subItem.label, className: "capitalize" }}
                          aria-label={subItem.label}
                          className="justify-start w-full h-8 text-xs font-normal pl-2" // Adjusted padding for sub-items
                        >
                          <Link href={subItem.href}>
                            <SubIcon className="h-4 w-4" />
                            <span className="truncate flex-1">{subItem.label}</span>
                            {subBadgeCount > 0 && (
                              <SidebarMenuBadge>{subBadgeCount}</SidebarMenuBadge>
                            )}
                          </Link>
                        </SidebarMenuButton>
                      );
                    })}
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </SidebarMenuItem>
          );
        } else {
          // Regular item
          const isActive = (item.href === '/' && pathname === '/') || (item.href !== '/' && pathname.startsWith(item.href));
          return (
            <SidebarMenuItem key={index}>
              <SidebarMenuButton
                asChild
                isActive={isActive}
                tooltip={{ children: item.tooltip || item.label, className: "capitalize" }}
                aria-label={item.label}
                className="justify-start w-full"
              >
                <Link href={item.href}>
                  <Icon className="h-5 w-5" />
                  <span className="truncate">{item.label}</span>
                  {badgeCount > 0 && (
                    <SidebarMenuBadge>{badgeCount}</SidebarMenuBadge>
                  )}
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        }
      })}
    </SidebarMenu>
  );
}
