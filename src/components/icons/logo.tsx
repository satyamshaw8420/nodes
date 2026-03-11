import React, { SVGProps } from 'react';
import Image from 'next/image';

export function Logo({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`flex items-center gap-3 ${className}`} {...props}>
      <div className="relative aspect-square h-10 overflow-hidden rounded-xl shadow-md border border-border/50 transition-transform hover:scale-105 duration-300">
        <img
          src="/logo.png"
          alt="Nodes Icon"
          className="h-full w-full object-cover"
        />
      </div>
      <span className="text-3xl font-bold font-cursive bg-clip-text text-transparent bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] pb-1">
        nodes
      </span>
    </div>
  );
}
