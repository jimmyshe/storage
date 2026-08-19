'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutGrid, PlusCircle, History, ClockAlert, MapPin } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function BottomNav() {
  const pathname = usePathname();

  // Hide bottom nav on specific fullscreen pages if needed
  if (pathname === '/login') return null;

  const navItems = [
    {
      label: '物品',
      href: '/',
      icon: LayoutGrid,
      isActive: pathname === '/' || pathname.startsWith('/items'),
    },
    {
      label: '入库',
      href: '/inbound',
      icon: PlusCircle,
      isActive: pathname === '/inbound',
      highlight: true,
    },
    {
      label: '临期',
      href: '/expiry',
      icon: ClockAlert,
      isActive: pathname === '/expiry',
    },
    {
      label: '流水',
      href: '/logs',
      icon: History,
      isActive: pathname === '/logs',
    },
    {
      label: '位置',
      href: '/locations',
      icon: MapPin,
      isActive: pathname === '/locations',
    },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-gray-900/95 backdrop-blur border-t border-gray-200 dark:border-gray-800 pb-safe">
      <div className="max-w-5xl mx-auto px-2 h-16 flex items-center justify-around">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-col items-center justify-center flex-1 py-1 text-xs font-medium transition-all',
                item.isActive
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
              )}
            >
              <div
                className={cn(
                  'p-1 rounded-xl transition-all',
                  item.highlight && item.isActive
                    ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                    : item.highlight
                    ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                    : ''
                )}
              >
                <Icon className={cn('w-5 h-5', item.highlight && item.isActive ? 'text-white' : '')} />
              </div>
              <span className="mt-0.5">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
