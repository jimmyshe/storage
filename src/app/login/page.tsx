'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ShieldCheck, Lock, User as UserIcon, AlertCircle, Eye, EyeOff, KeyRound, CheckCircle2, ArrowRight } from 'lucide-react';
import { PublicUser } from '@/types';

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
  const [selectedUser, setSelectedUser] = useState<PublicUser | null>(null);
  const [pin, setPin] = useState('');

  const [loading, setLoading] = useState(false);
  const [checkingInitial, setCheckingInitial] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lockedInfo, setLockedInfo] = useState<{ locked: boolean; retryAfterSeconds: number } | null>(null);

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
            // If already has active member, redirect directly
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

  // Handle Member Selection / Login
  const handleSelectMember = (user: PublicUser) => {
    setSelectedUser(user);
    setPin('');
    setError(null);
    setLockedInfo(null);

    if (!user.hasPin) {
      // Login directly without PIN
      submitMemberLogin(user.id, '');
    }
  };

  const submitMemberLogin = async (userId: string, pinCode: string) => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'member',
          userId,
          pin: pinCode,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setPin('');
        if (res.status === 429) {
          setLockedInfo({
            locked: true,
            retryAfterSeconds: data.retryAfterSeconds || 900,
          });
        }
        throw new Error(data.error || 'PIN 码验证失败');
      }

      // Member login success! Reload with cookies to guarantee refreshed server components
      if (typeof window !== 'undefined') {
        window.location.href = redirectPath;
      } else {
        router.replace(redirectPath);
      }
    } catch (err: any) {
      setPin('');
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleKeypadPress = (digit: string) => {
    if (loading) return;
    if (pin.length < 4) {
      const newPin = pin + digit;
      setPin(newPin);
      if (selectedUser && newPin.length === 4) {
        submitMemberLogin(selectedUser.id, newPin);
      }
    }
  };

  const handleKeypadDelete = () => {
    if (loading) return;
    setPin((prev) => prev.slice(0, -1));
  };

  // Listen to physical keyboard events during PIN entry
  useEffect(() => {
    if (step !== 'member' || !selectedUser || !selectedUser.hasPin || loading) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleKeypadPress(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleKeypadDelete();
      } else if (e.key === 'Escape' || e.key === 'Delete') {
        e.preventDefault();
        setPin('');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [step, selectedUser, pin, loading]);

  const handleResetGate = async () => {
    await fetch('/api/auth?scope=all', { method: 'DELETE' });
    setStep('gate');
    setHouseholdPassword('');
    setSelectedUser(null);
    setPin('');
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
            {step === 'gate' ? <ShieldCheck className="w-8 h-8 text-white" /> : <UserIcon className="w-8 h-8 text-white" />}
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
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3">
                {users.map((user) => {
                  const isSelected = selectedUser?.id === user.id;
                  return (
                    <button
                      key={user.id}
                      type="button"
                      onClick={() => handleSelectMember(user)}
                      className={`flex flex-col items-center p-4 rounded-2xl border transition-all text-center relative ${
                        isSelected
                          ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-500/20 shadow-sm'
                          : 'border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/40 text-gray-800 dark:text-gray-200 hover:border-emerald-300 dark:hover:border-gray-600'
                      }`}
                    >
                      <span className="text-4xl mb-2 transform hover:scale-110 transition">{user.avatar || '👤'}</span>
                      <span className="text-sm font-semibold truncate w-full">{user.displayName}</span>
                      {user.hasPin && (
                        <span className="absolute top-2 right-2 text-gray-400 dark:text-gray-500">
                          <Lock className="w-3 h-3" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* PIN Code entry if selected member has PIN */}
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

                  {/* Keypad */}
                  <div className="grid grid-cols-3 gap-2 max-w-[240px] mx-auto">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                      <button
                        key={digit}
                        type="button"
                        onClick={() => handleKeypadPress(digit)}
                        disabled={loading}
                        className="h-11 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-lg font-bold text-gray-800 dark:text-gray-100 flex items-center justify-center active:scale-95 transition disabled:opacity-40"
                      >
                        {digit}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setPin('')}
                      disabled={loading}
                      className="h-11 rounded-xl bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 text-xs font-medium text-gray-500 flex items-center justify-center disabled:opacity-40"
                    >
                      清空
                    </button>
                    <button
                      type="button"
                      onClick={() => handleKeypadPress('0')}
                      disabled={loading}
                      className="h-11 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-lg font-bold text-gray-800 dark:text-gray-100 flex items-center justify-center active:scale-95 transition disabled:opacity-40"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      onClick={handleKeypadDelete}
                      disabled={loading}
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

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={handleResetGate}
                  className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition"
                >
                  🔒 退出门禁 / 切换家庭
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-[80vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-emerald-600"></div>
      </div>
    }>
      <LoginContent />
    </Suspense>
  );
}
