'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Lock, LogOut } from 'lucide-react';
import { PublicUser, User } from '@/types';
import { fetchWithTimeout } from '@/lib/utils';

export interface MemberPinPickerProps {
  users: PublicUser[];
  currentUser?: User | null;
  onAuthenticated: (user: User) => void;
  onResetGate?: () => void | Promise<void>;
  resetGateLabel?: string;
}

/**
 * 操作成员 (Active Member) 选择与 PIN 键盘深 module。
 * 统一持有成员网格、无 PIN 直登、4 位 PIN 自动提交、稳定物理键盘监听与 ADR-0004 429 锁定态。
 */
export default function MemberPinPicker({
  users,
  currentUser,
  onAuthenticated,
  onResetGate,
  resetGateLabel = '锁定并退出家庭门禁',
}: MemberPinPickerProps) {
  const [selectedUser, setSelectedUser] = useState<PublicUser | null>(null);
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedInfo, setLockedInfo] = useState<{
    locked: boolean;
    retryAfterSeconds: number;
  } | null>(null);

  const isLocked = Boolean(lockedInfo?.locked);

  // Refs 保持键盘回调与快速连击期间的同步状态读取，避免每次输入数字都重绑 window 监听
  const selectedUserRef = useRef<PublicUser | null>(selectedUser);
  selectedUserRef.current = selectedUser;
  const pinRef = useRef(pin);
  pinRef.current = pin;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;
  const lockedRef = useRef(isLocked);
  lockedRef.current = isLocked;
  const onAuthenticatedRef = useRef(onAuthenticated);
  onAuthenticatedRef.current = onAuthenticated;

  const submitMemberLogin = async (userId: string, pinCode: string) => {
    loadingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const res = await fetchWithTimeout('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'member',
          userId,
          pin: pinCode,
        }),
        timeoutMs: 15000,
      });

      const data = await res.json();
      if (!res.ok) {
        pinRef.current = '';
        setPin('');
        if (res.status === 429) {
          lockedRef.current = true;
          setLockedInfo({
            locked: true,
            retryAfterSeconds: data.retryAfterSeconds || 900,
          });
        }
        throw new Error(data.error || 'PIN 码验证失败');
      }

      onAuthenticatedRef.current(data.user);
    } catch (err: any) {
      pinRef.current = '';
      setPin('');
      setError(err?.message || 'PIN 码验证失败');
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  const handleSelectMember = (user: PublicUser) => {
    if (loadingRef.current) return;

    selectedUserRef.current = user;
    setSelectedUser(user);
    pinRef.current = '';
    setPin('');
    setError(null);
    lockedRef.current = false;
    setLockedInfo(null);

    if (!user.hasPin) {
      void submitMemberLogin(user.id, '');
    }
  };

  const appendDigit = (digit: string) => {
    if (loadingRef.current || lockedRef.current) return;
    const activeUser = selectedUserRef.current;
    if (!activeUser || !activeUser.hasPin) return;
    if (pinRef.current.length >= 4) return;

    const nextPin = pinRef.current + digit;
    pinRef.current = nextPin;
    setPin(nextPin);

    if (nextPin.length === 4) {
      void submitMemberLogin(activeUser.id, nextPin);
    }
  };

  const deleteDigit = () => {
    if (loadingRef.current || lockedRef.current) return;
    const nextPin = pinRef.current.slice(0, -1);
    pinRef.current = nextPin;
    setPin(nextPin);
  };

  const clearPin = () => {
    if (loadingRef.current || lockedRef.current) return;
    pinRef.current = '';
    setPin('');
  };

  const actionsRef = useRef({ appendDigit, deleteDigit, clearPin });
  actionsRef.current = { appendDigit, deleteDigit, clearPin };

  const hasActivePinEntry = Boolean(selectedUser && selectedUser.hasPin);

  useEffect(() => {
    if (!hasActivePinEntry) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (loadingRef.current || lockedRef.current) return;

      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        actionsRef.current.appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        actionsRef.current.deleteDigit();
      } else if (e.key === 'Escape' || e.key === 'Delete') {
        e.preventDefault();
        actionsRef.current.clearPin();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasActivePinEntry]);

  const handleResetGate = async () => {
    if (loadingRef.current || !onResetGate) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWithTimeout('/api/auth?scope=all', {
        method: 'DELETE',
        timeoutMs: 15000,
      });
      if (!res.ok) {
        throw new Error('退出门禁失败');
      }
      await onResetGate();
    } catch (err: any) {
      setError(err?.message || '退出门禁失败');
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        {users.map((user) => {
          const isSelected = selectedUser?.id === user.id;
          const isCurrent = currentUser?.id === user.id;
          return (
            <button
              key={user.id}
              type="button"
              disabled={loading}
              onClick={() => handleSelectMember(user)}
              className={`flex flex-col items-center p-3.5 rounded-2xl border transition-all text-center relative ${
                isSelected
                  ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-500/20 shadow-sm'
                  : 'border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/40 text-gray-800 dark:text-gray-200 hover:border-emerald-300 dark:hover:border-gray-600'
              }`}
            >
              <span className="text-3xl mb-1.5 transform hover:scale-110 transition">
                {user.avatar || '👤'}
              </span>
              <span className="text-xs font-semibold truncate w-full">{user.displayName}</span>
              {user.hasPin && (
                <span className="absolute top-2 right-2 text-gray-400 dark:text-gray-500">
                  <Lock className="w-3 h-3" />
                </span>
              )}
              {isCurrent && (
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5">
                  当前
                </span>
              )}
            </button>
          );
        })}
      </div>

      {selectedUser && selectedUser.hasPin && (
        <div className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-3 animate-in fade-in">
          <div className="text-center">
            <p className="text-xs text-gray-600 dark:text-gray-300">
              请输入 <span className="font-bold text-emerald-600">{selectedUser.displayName}</span> 的 PIN 码
            </p>
            <div className="flex justify-center space-x-3 my-3 min-h-[24px] items-center">
              {loading ? (
                <div className="flex items-center space-x-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <div className="w-3.5 h-3.5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                  <span>正在验证登录...</span>
                </div>
              ) : (
                [0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className={`w-3.5 h-3.5 rounded-full border transition-all ${
                      pin.length > idx
                        ? 'bg-emerald-600 border-emerald-600 scale-110 shadow-sm'
                        : 'border-gray-300 dark:border-gray-600 bg-gray-100 dark:bg-gray-800'
                    }`}
                  />
                ))
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 max-w-[240px] mx-auto">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => appendDigit(digit)}
                disabled={loading || isLocked}
                className="h-11 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-lg font-bold text-gray-800 dark:text-gray-100 flex items-center justify-center active:scale-95 transition disabled:opacity-40"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={clearPin}
              disabled={loading || isLocked}
              className="h-11 rounded-xl bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 text-xs font-medium text-gray-500 flex items-center justify-center disabled:opacity-40"
            >
              清空
            </button>
            <button
              type="button"
              onClick={() => appendDigit('0')}
              disabled={loading || isLocked}
              className="h-11 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-lg font-bold text-gray-800 dark:text-gray-100 flex items-center justify-center active:scale-95 transition disabled:opacity-40"
            >
              0
            </button>
            <button
              type="button"
              onClick={deleteDigit}
              disabled={loading || isLocked}
              className="h-11 rounded-xl bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 text-xs font-medium text-gray-500 flex items-center justify-center disabled:opacity-40"
            >
              删除
            </button>
          </div>
          <p className="text-[11px] text-gray-400 dark:text-gray-500 text-center">
            支持点击数字或直接使用键盘输入
          </p>
        </div>
      )}

      {error && (
        <div className="flex items-center space-x-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs border border-red-200 dark:border-red-900/50">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {onResetGate && (
        <div className="pt-2 border-t border-gray-100 dark:border-gray-800 flex justify-center">
          <button
            type="button"
            disabled={loading}
            onClick={handleResetGate}
            className="flex items-center space-x-1.5 text-xs text-red-500 hover:text-red-700 dark:hover:text-red-400 font-medium py-1 px-3 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition disabled:opacity-40"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{resetGateLabel}</span>
          </button>
        </div>
      )}
    </div>
  );
}
