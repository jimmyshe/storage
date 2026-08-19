'use client';

import React, { useState, useEffect } from 'react';
import { User } from '@/types';
import { X, Lock, CheckCircle2, AlertCircle } from 'lucide-react';

interface Props {
  currentUser: User | null;
  onClose?: () => void;
  onSuccess: (user: User) => void;
  forceSelect?: boolean;
}

interface PublicUser extends User {
  hasPin: boolean;
}

export default function UserSelectorModal({ currentUser, onClose, onSuccess, forceSelect = false }: Props) {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [selectedUser, setSelectedUser] = useState<PublicUser | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/auth')
      .then((res) => res.json())
      .then((data) => {
        if (data.users) {
          setUsers(data.users);
          if (currentUser) {
            const match = data.users.find((u: PublicUser) => u.id === currentUser.id);
            if (match) setSelectedUser(match);
          }
        }
      })
      .catch((err) => console.error(err));
  }, [currentUser]);

  const handleSelectMember = (user: PublicUser) => {
    setSelectedUser(user);
    setPin('');
    setError(null);
    if (!user.hasPin) {
      // Login directly
      submitLogin(user.id, '');
    }
  };

  const submitLogin = async (userId: string, pinCode: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, pin: pinCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '登录验证失败');
      }
      onSuccess(data.user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    submitLogin(selectedUser.id, pin);
  };

  const handleKeypadPress = (val: string) => {
    if (pin.length < 6) {
      const newPin = pin + val;
      setPin(newPin);
      if (selectedUser && selectedUser.hasPin && newPin.length === 4) {
        submitLogin(selectedUser.id, newPin);
      }
    }
  };

  const handleKeypadDelete = () => {
    setPin((prev) => prev.slice(0, -1));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-sm w-full shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-gray-900 dark:text-white">选择家庭成员</h3>
            <p className="text-xs text-gray-500">记录当前操作人，方便协同管理</p>
          </div>
          {onClose && !forceSelect && (
            <button
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-5">
          {/* User grid */}
          <div className="grid grid-cols-3 gap-3">
            {users.map((user) => {
              const isSelected = selectedUser?.id === user.id;
              const isCurrent = currentUser?.id === user.id;
              return (
                <button
                  key={user.id}
                  onClick={() => handleSelectMember(user)}
                  className={`flex flex-col items-center p-3 rounded-xl border transition-all text-center relative ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-500/20'
                      : 'border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/40 text-gray-800 dark:text-gray-200 hover:border-gray-300 dark:hover:border-gray-600'
                  }`}
                >
                  <span className="text-3xl mb-1.5 transform hover:scale-110 transition">{user.avatar || '👤'}</span>
                  <span className="text-xs font-semibold truncate w-full">{user.displayName}</span>
                  {user.hasPin && (
                    <span className="absolute top-1.5 right-1.5 text-gray-400 dark:text-gray-500">
                      <Lock className="w-2.5 h-2.5" />
                    </span>
                  )}
                  {isCurrent && (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5">当前</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* PIN entry if user has pin */}
          {selectedUser && selectedUser.hasPin && (
            <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-3">
              <div className="text-center">
                <p className="text-xs text-gray-600 dark:text-gray-300">
                  请输入 <span className="font-semibold text-emerald-600">{selectedUser.displayName}</span> 的 PIN 码
                </p>
                <div className="flex justify-center space-x-2.5 my-3">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className={`w-3.5 h-3.5 rounded-full border transition-all ${
                        pin.length > idx
                          ? 'bg-emerald-600 border-emerald-600 scale-110 shadow-sm'
                          : 'border-gray-300 dark:border-gray-600 bg-gray-100 dark:bg-gray-800'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Number keypad for easy mobile touching */}
              <div className="grid grid-cols-3 gap-2 max-w-[240px] mx-auto">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => handleKeypadPress(digit)}
                    className="h-11 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-lg font-bold text-gray-800 dark:text-gray-100 flex items-center justify-center active:scale-95 transition"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPin('')}
                  className="h-11 rounded-xl bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 text-xs font-medium text-gray-500 flex items-center justify-center"
                >
                  清空
                </button>
                <button
                  type="button"
                  onClick={() => handleKeypadPress('0')}
                  className="h-11 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-lg font-bold text-gray-800 dark:text-gray-100 flex items-center justify-center active:scale-95 transition"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={handleKeypadDelete}
                  className="h-11 rounded-xl bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 text-xs font-medium text-gray-500 flex items-center justify-center"
                >
                  删除
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-center space-x-1.5 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
