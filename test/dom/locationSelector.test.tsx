import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import LocationSelector from '@/components/LocationSelector';

// 入库页场景:LocationSelector 渲染在外层业务 <form> 内部。
// 新建位置弹窗里的表单提交不应冒泡触发外层表单提交,
// 否则外层校验/提交会打断"创建并选中新位置"的流程(误提交入库单)。

function stubFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === 'POST' && url === '/api/locations') {
      return {
        ok: true,
        json: async () => ({
          success: true,
          location: { id: 'loc_new', name: '新位置', parentId: null, icon: '📍', sortOrder: 1, path: '新位置' },
        }),
      } as Response;
    }
    return { ok: true, json: async () => ({ locations: [] }) } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('LocationSelector 嵌套在业务表单内', () => {
  it('新建位置:保存后选中新位置,且不触发外层表单提交', async () => {
    const fetchMock = stubFetch();
    const onOuterSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const onChange = vi.fn();

    render(
      <form onSubmit={onOuterSubmit}>
        <LocationSelector value="" onChange={onChange} />
      </form>
    );

    // 打开位置选择弹窗 → 打开新建位置弹窗
    fireEvent.click(screen.getByText(/请选择存放位置/));
    fireEvent.click(screen.getByText('新建位置'));

    // 结构性断言:真实浏览器(Chrome)中嵌套表单的 submit 事件不冒泡,
    // React 的事件委托挂在 document 冒泡阶段,永远收不到内层表单的提交,
    // 导致原生提交整页重载。弹窗表单必须在 DOM 上脱离外层业务表单(如 portal 到 body)。
    const outerForm = document.querySelector('form');
    expect(outerForm?.querySelector('form')).toBeNull();

    // 填写名称并保存
    fireEvent.change(screen.getByPlaceholderText(/冷冻室中层/), { target: { value: '新位置' } });
    fireEvent.click(screen.getByText('保存位置'));

    // 新位置被创建并选中
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('loc_new'));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/locations',
      expect.objectContaining({ method: 'POST' })
    );

    // 关键断言:内层弹窗的提交不能冒泡到外层业务表单
    expect(onOuterSubmit).not.toHaveBeenCalled();
  });

  it('挂载仅请求一次 GET /api/locations，并在前端本地构建层级树', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        locations: [
          { id: 'loc_root', name: '厨房', parentId: null, icon: '🍳', sortOrder: 1, path: '厨房' },
          {
            id: 'loc_child',
            name: '冰箱',
            parentId: 'loc_root',
            icon: '🧊',
            sortOrder: 2,
            path: '厨房 / 冰箱',
          },
        ],
      }),
    }) as Response);
    vi.stubGlobal('fetch', fetchMock);
    const onChange = vi.fn();

    render(<LocationSelector value="" onChange={onChange} />);

    fireEvent.click(screen.getByText(/请选择存放位置/));

    await waitFor(() => {
      expect(screen.getByText('厨房')).toBeTruthy();
      expect(screen.getByText('冰箱')).toBeTruthy();
    });

    // 只请求一次扁平列表，不再发 ?tree=true
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/locations',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    fireEvent.click(screen.getByText('冰箱'));
    expect(onChange).toHaveBeenCalledWith('loc_child');
  });
});
