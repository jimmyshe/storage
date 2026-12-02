'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { AuthStatusResponse, PublicUser, User } from '@/types';
import { requestJson } from '@/lib/transport';
import MemberPinPicker from './MemberPinPicker';

interface Props {
  currentUser: User | null;
  users?: PublicUser[];
  onClose?: () => void;
  onSuccess: (user: User) => void;
  forceSelect?: boolean;
}

export default function UserSelectorModal({
  currentUser,
  users,
  onClose,
  onSuccess,
  forceSelect = false,
}: Props) {
  const router = useRouter();
  const [fallbackUsers, setFallbackUsers] = useState<PublicUser[]>([]);

  useEffect(() => {
    if (users !== undefined) return;
    let cancelled = false;

    requestJson<AuthStatusResponse>('/api/auth')
      .then((data) => {
        if (cancelled) return;
        if (!data.gatePassed) {
          if (typeof window !== 'undefined') {
            window.location.href = '/login';
          } else {
            router.replace('/login');
          }
          return;
        }
        if (data.users) {
          setFallbackUsers(data.users);
        }
      })
      .catch((err) => console.error(err));

    return () => {
      cancelled = true;
    };
  }, [users, router]);

  const effectiveUsers = users ?? fallbackUsers;

  const handleAfterResetGate = () => {
    if (typeof window !== 'undefined') {
      window.location.href = '/login';
    } else {
      router.replace('/login');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-gray-900 rounded-3xl max-w-sm w-full shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-gray-900 dark:text-white">切换家庭成员</h3>
            <p className="text-xs text-gray-500">记录当前操作人，方便协同管理</p>
          </div>
          {onClose && !forceSelect && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-5">
          <MemberPinPicker
            users={effectiveUsers}
            currentUser={currentUser}
            onAuthenticated={onSuccess}
            onResetGate={handleAfterResetGate}
            resetGateLabel="锁定并退出家庭门禁"
          />
        </div>
      </div>
    </div>
  );
}
