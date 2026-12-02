'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ShieldCheck,
  User as UserIcon,
  AlertCircle,
  Eye,
  EyeOff,
  ArrowRight,
} from 'lucide-react';
import { PublicUser } from '@/types';
import MemberPinPicker from '@/components/MemberPinPicker';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectPath = searchParams.get('redirect') || '/';

  // Step 1: Gate, Step 2: Member Select
  const [step, setStep] = useState<'gate' | 'member'>('gate');
  const [householdPassword, setHouseholdPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);

  const [users, setUsers] = useState<PublicUser[]>([]);

  const [loading, setLoading] = useState(false);
  const [checkingInitial, setCheckingInitial] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lockedInfo, setLockedInfo] = useState<{
    locked: boolean;
    retryAfterSeconds: number;
  } | null>(null);

  // Check initial gate state
  useEffect(() => {
    fetch('/api/auth')
      .then((res) => res.json())
      .then((data) => {
        if (data.gatePassed) {
          setStep('member');
          if (data.users && data.users.length > 0) {
            setUsers(data.users);
          }
          if (data.currentUser) {
            if (typeof window !== 'undefined') {
              window.location.href = redirectPath;
            } else {
              router.replace(redirectPath);
            }
          }
        } else {
          setStep('gate');
        }
      })
      .catch((err) => console.error('Failed to fetch auth status:', err))
      .finally(() => setCheckingInitial(false));
  }, [redirectPath, router]);

  // Handle Gate Verification Submit
  const handleGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!householdPassword.trim()) {
      setError('请输入家庭门禁口令');
      return;
    }

    setLoading(true);
    setError(null);
    setLockedInfo(null);

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'gate',
          householdPassword: householdPassword.trim(),
          rememberDevice,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429) {
          setLockedInfo({
            locked: true,
            retryAfterSeconds: data.retryAfterSeconds || 900,
          });
        }
        throw new Error(data.error || '门禁验证失败');
      }

      // Gate success! Fetch member list
      const authRes = await fetch('/api/auth');
      const authData = await authRes.json();
      if (authData.users) {
        setUsers(authData.users);
      }
      setStep('member');
      setError(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleMemberAuthenticated = () => {
    if (typeof window !== 'undefined') {
      window.location.href = redirectPath;
    } else {
      router.replace(redirectPath);
    }
  };

  const handleAfterResetGate = () => {
    setStep('gate');
    setHouseholdPassword('');
    setError(null);
    setLockedInfo(null);
  };

  if (checkingInitial) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-3xl max-w-md w-full shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden transition-all duration-300">
        {/* Header decoration */}
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 p-6 text-white text-center relative">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center mb-3 shadow-inner">
            {step === 'gate' ? (
              <ShieldCheck className="w-8 h-8 text-white" />
            ) : (
              <UserIcon className="w-8 h-8 text-white" />
            )}
          </div>
          <h2 className="text-xl font-extrabold tracking-tight">家庭物品管家</h2>
          <p className="text-xs text-emerald-100 mt-1">
            {step === 'gate' ? '公网安全防护 · 家庭门禁验证' : '欢迎回家 · 请选择当前操作成员'}
          </p>
        </div>

        <div className="p-6 space-y-6">
          {/* STEP 1: Household Gate Form */}
          {step === 'gate' && (
            <form onSubmit={handleGateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  家庭访问口令
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={householdPassword}
                    onChange={(e) => setHouseholdPassword(e.target.value)}
                    placeholder="请输入家庭门禁口令"
                    autoFocus
                    disabled={loading || Boolean(lockedInfo?.locked)}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm transition pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1.5">
                  阻挡未授权网络扫描，验证通过后方可访问家庭物资数据
                </p>
              </div>

              <div className="flex items-center justify-between">
                <label className="flex items-center space-x-2 text-xs text-gray-600 dark:text-gray-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                  />
                  <span>记住这台设备 (90天免输入门禁)</span>
                </label>
              </div>

              {error && (
                <div className="flex items-center space-x-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs border border-red-200 dark:border-red-900/50">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || Boolean(lockedInfo?.locked)}
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-medium text-sm flex items-center justify-center space-x-2 transition shadow-md shadow-emerald-600/20 disabled:opacity-50"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <span>验证门禁口令</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* STEP 2: Active Member Selection */}
          {step === 'member' && (
            <MemberPinPicker
              users={users}
              onAuthenticated={handleMemberAuthenticated}
              onResetGate={handleAfterResetGate}
              resetGateLabel="退出门禁 / 切换家庭"
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[80vh] flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-emerald-600"></div>
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
