'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { Package, User as UserIcon, History } from 'lucide-react';
import { AuthStatusResponse, PublicUser, User } from '@/types';
import { requestJson } from '@/lib/transport';
import UserSelectorModal from './UserSelectorModal';

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [showUserModal, setShowUserModal] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchAuth = async () => {
    if (pathname === '/login') {
      setLoading(false);
      return;
    }
    try {
      const data = await requestJson<AuthStatusResponse>('/api/auth');
      if (!data.gatePassed) {
        router.replace('/login');
        return;
      }
      setUsers(Array.isArray(data.users) ? data.users : []);
      setCurrentUser(data.currentUser ?? null);
      if (!data.currentUser && pathname !== '/login') {
        setShowUserModal(true);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAuth();
  }, [pathname]);

  // Don't render full navbar action if on /login
  const isLoginPage = pathname === '/login';

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-gray-900/95 backdrop-blur border-b border-gray-200 dark:border-gray-800 transition-colors">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center space-x-2.5 font-bold text-gray-900 dark:text-white">
            <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-sm shadow-emerald-500/20">
              <Package className="w-5 h-5" />
            </div>
            <span className="text-lg tracking-tight">家庭物品管家</span>
          </Link>

          {!isLoginPage && (
            <div className="flex items-center space-x-2">
              <Link
                href="/logs"
                className="p-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-sm flex items-center transition"
                title="出入库流水日志"
              >
                <History className="w-4 h-4" />
              </Link>

              {currentUser ? (
                <button
                  onClick={() => setShowUserModal(true)}
                  className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-100 transition shadow-sm"
                  title="点击切换成员或退出门禁"
                >
                  <span className="text-base leading-none">{currentUser.avatar || '👤'}</span>
                  <span className="max-w-[70px] truncate">{currentUser.displayName}</span>
                </button>
              ) : (
                <button
                  onClick={() => setShowUserModal(true)}
                  className="flex items-center space-x-1 px-3 py-1.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 text-xs font-medium hover:bg-gray-200"
                >
                  <UserIcon className="w-3.5 h-3.5" />
                  <span>选择成员</span>
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {showUserModal && !isLoginPage && (
        <UserSelectorModal
          currentUser={currentUser}
          users={users}
          onClose={() => setShowUserModal(false)}
          onSuccess={(user) => {
            setCurrentUser(user);
            setShowUserModal(false);
            if (typeof window !== 'undefined') {
              window.location.reload();
            } else {
              router.refresh();
            }
          }}
        />
      )}
    </>
  );
}
