import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import MemberPinPicker from '@/components/MemberPinPicker';
import UserSelectorModal from '@/components/UserSelectorModal';
import { PublicUser, User } from '@/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));

const pinUser: PublicUser = {
  id: 'u_mom',
  username: 'mom',
  displayName: '妈妈',
  avatar: '👩',
  hasPin: true,
};

const pinUser2: PublicUser = {
  id: 'u_dad',
  username: 'dad',
  displayName: '爸爸',
  avatar: '👨',
  hasPin: true,
};

const noPinUser: PublicUser = {
  id: 'u_kid',
  username: 'kid',
  displayName: '宝宝',
  avatar: '🧒',
  hasPin: false,
};

const activeMom: User = {
  id: 'u_mom',
  username: 'mom',
  displayName: '妈妈',
  avatar: '👩',
};

function okAuthResponse(user: User) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ success: true, user }),
  } as Response;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('MemberPinPicker 深 module', () => {
  it('无 PIN 成员点击后直接提交登录，不展开 PIN 键盘', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      okAuthResponse({ id: 'u_kid', username: 'kid', displayName: '宝宝', avatar: '🧒' })
    );
    vi.stubGlobal('fetch', fetchMock);
    const onAuthenticated = vi.fn();

    render(<MemberPinPicker users={[pinUser, noPinUser]} onAuthenticated={onAuthenticated} />);

    fireEvent.click(screen.getByText('宝宝'));

    expect(screen.queryByText('支持点击数字或直接使用键盘输入')).toBeNull();
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ action: 'member', userId: 'u_kid', pin: '' }),
      })
    );
  });

  it('有 PIN 成员点击键盘第 4 位后自动提交', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okAuthResponse(activeMom));
    vi.stubGlobal('fetch', fetchMock);
    const onAuthenticated = vi.fn();

    render(<MemberPinPicker users={[pinUser, noPinUser]} onAuthenticated={onAuthenticated} />);

    fireEvent.click(screen.getByText('妈妈'));
    expect(screen.getByText('支持点击数字或直接使用键盘输入')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '4' }));

    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith(activeMom));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ action: 'member', userId: 'u_mom', pin: '1234' }),
      })
    );
  });

  it('物理键盘支持 Backspace 退格与 4 位自动提交，输入过程不重复绑定 keydown 监听', async () => {
    const addListenerSpy = vi.spyOn(window, 'addEventListener');
    const keydownRegistrations = () =>
      addListenerSpy.mock.calls.filter(([type]) => type === 'keydown').length;

    const fetchMock = vi.fn().mockResolvedValue(okAuthResponse(activeMom));
    vi.stubGlobal('fetch', fetchMock);
    const onAuthenticated = vi.fn();

    render(
      <div>
        <input data-testid="other-input" />
        <MemberPinPicker users={[pinUser, noPinUser]} onAuthenticated={onAuthenticated} />
      </div>
    );

    fireEvent.click(screen.getByText('妈妈'));
    expect(keydownRegistrations()).toBe(1);

    // 来自输入框内的按键必须忽略
    const otherInput = screen.getByTestId('other-input');
    for (let i = 0; i < 4; i++) {
      fireEvent.keyDown(otherInput, { key: '9' });
    }
    expect(fetchMock).not.toHaveBeenCalled();

    // 真实键盘输入 1 -> 2 -> Backspace -> 2 -> 3 -> 4，期间 keydown 注册次数保持 1
    fireEvent.keyDown(window, { key: '1' });
    fireEvent.keyDown(window, { key: '2' });
    fireEvent.keyDown(window, { key: 'Backspace' });
    fireEvent.keyDown(window, { key: '2' });
    fireEvent.keyDown(window, { key: '3' });
    expect(keydownRegistrations()).toBe(1);

    fireEvent.keyDown(window, { key: '4' });

    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith(activeMom));
    expect(keydownRegistrations()).toBe(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth',
      expect.objectContaining({
        body: JSON.stringify({ action: 'member', userId: 'u_mom', pin: '1234' }),
      })
    );
  });

  it('处理 401 错误清空 PIN 与 ADR-0004 429 锁定禁用键盘', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: 'PIN 码错误，还剩 4 次机会' }),
      } as Response)
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        json: async () => ({
          error: 'PIN 码连续输错 5 次，已被锁定 15 分钟',
          locked: true,
          retryAfterSeconds: 900,
        }),
      } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const onAuthenticated = vi.fn();

    render(<MemberPinPicker users={[pinUser, pinUser2]} onAuthenticated={onAuthenticated} />);

    fireEvent.click(screen.getByText('妈妈'));

    // 1. 401 提示并保持键盘可用
    for (const d of ['0', '0', '0', '0']) {
      fireEvent.keyDown(window, { key: d });
    }
    await waitFor(() => expect(screen.getByText('PIN 码错误，还剩 4 次机会')).toBeTruthy());
    expect((screen.getByRole('button', { name: '1' }) as HTMLButtonElement).disabled).toBe(false);

    // 2. 429 锁定后禁用全部数字键与物理键盘
    for (const d of ['0', '0', '0', '1']) {
      fireEvent.keyDown(window, { key: d });
    }
    await waitFor(() =>
      expect(screen.getByText('PIN 码连续输错 5 次，已被锁定 15 分钟')).toBeTruthy()
    );
    expect((screen.getByRole('button', { name: '1' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '清空' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '删除' }) as HTMLButtonElement).disabled).toBe(true);

    // 锁定期间键盘按 4 次不应发出新请求
    for (const d of ['1', '2', '3', '4']) {
      fireEvent.keyDown(window, { key: d });
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // 切换到其他成员时清除锁定与错误提示
    fireEvent.click(screen.getByText('爸爸'));
    expect(screen.queryByText('PIN 码连续输错 5 次，已被锁定 15 分钟')).toBeNull();
    expect((screen.getByRole('button', { name: '1' }) as HTMLButtonElement).disabled).toBe(false);
    expect(onAuthenticated).not.toHaveBeenCalled();
  });

  it('退出家庭门禁发送 DELETE /api/auth?scope=all 并回调 onResetGate', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    } as Response);
    vi.stubGlobal('fetch', fetchMock);
    const onResetGate = vi.fn();

    render(
      <MemberPinPicker
        users={[pinUser]}
        onAuthenticated={vi.fn()}
        onResetGate={onResetGate}
        resetGateLabel="退出门禁 / 切换家庭"
      />
    );

    fireEvent.click(screen.getByText('退出门禁 / 切换家庭'));

    await waitFor(() => expect(onResetGate).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth?scope=all',
      expect.objectContaining({ method: 'DELETE' })
    );
  });
});

describe('UserSelectorModal 复用与无冗余请求', () => {
  it('传入 users 时跳过 GET /api/auth、默认不展开 PIN 键盘，且支持 429 锁定', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({
        error: 'PIN 码连续输错 5 次，已被锁定 15 分钟',
        locked: true,
        retryAfterSeconds: 900,
      }),
    } as Response);
    vi.stubGlobal('fetch', fetchMock);

    render(
      <UserSelectorModal
        currentUser={activeMom}
        users={[pinUser, noPinUser]}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />
    );

    // Q2B: 透传 users 时挂载不发起 GET /api/auth
    expect(fetchMock).not.toHaveBeenCalled();
    // Q3A: 高亮「当前」标签但不预展开 PIN 键盘
    expect(screen.getByText('当前')).toBeTruthy();
    expect(screen.queryByText('支持点击数字或直接使用键盘输入')).toBeNull();

    // 点击成员后才展开 PIN 键盘并响应 429 锁定
    fireEvent.click(screen.getByText('妈妈'));
    expect(screen.getByText('支持点击数字或直接使用键盘输入')).toBeTruthy();

    for (const d of ['1', '2', '3', '4']) {
      fireEvent.keyDown(window, { key: d });
    }
    await waitFor(() =>
      expect(screen.getByText('PIN 码连续输错 5 次，已被锁定 15 分钟')).toBeTruthy()
    );
    expect((screen.getByRole('button', { name: '1' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
