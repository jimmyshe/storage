import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import CategorySelector from '@/components/CategorySelector';

// 与 LocationSelector 相同的嵌套表单场景:
// 新建分类弹窗里的表单提交不应冒泡触发外层业务表单提交。

function stubFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === 'POST' && url === '/api/categories') {
      return {
        ok: true,
        json: async () => ({
          success: true,
          category: { id: 'cat_new', name: '新分类', icon: '📦', color: '#16a34a', sortOrder: 1 },
        }),
      } as Response;
    }
    return { ok: true, json: async () => ({ categories: [] }) } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CategorySelector 嵌套在业务表单内', () => {
  it('新建分类:保存后选中新分类,且不触发外层表单提交', async () => {
    const fetchMock = stubFetch();
    const onOuterSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const onChange = vi.fn();

    render(
      <form onSubmit={onOuterSubmit}>
        <CategorySelector value="" onChange={onChange} />
      </form>
    );

    // 打开新建分类弹窗
    fireEvent.click(screen.getByText('自定义分类'));

    // 结构性断言:弹窗表单不能嵌套在外层业务表单内(Chrome 嵌套表单 submit 不冒泡)
    const outerForm = document.querySelector('form');
    expect(outerForm?.querySelector('form')).toBeNull();

    // 填写名称并保存
    fireEvent.change(screen.getByPlaceholderText(/冷冻速食/), { target: { value: '新分类' } });
    fireEvent.click(screen.getByText('保存分类'));

    // 新分类被创建并选中
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('cat_new'));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/categories',
      expect.objectContaining({ method: 'POST' })
    );

    // 关键断言:内层弹窗的提交不能冒泡到外层业务表单
    expect(onOuterSubmit).not.toHaveBeenCalled();
  });

  it('延迟返回的分类列表不会覆盖父组件已回填的 categoryId', async () => {
    let resolveFetch!: (res: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          })
      )
    );

    const onChange = vi.fn();
    const { rerender } = render(<CategorySelector value="" onChange={onChange} />);

    // 模拟模板异步加载先于 /api/categories 完成，父组件已设置好模板分类
    rerender(<CategorySelector value="cat_meds" onChange={onChange} />);

    resolveFetch({
      ok: true,
      json: async () => ({
        categories: [
          { id: 'cat_first', name: '食品', icon: '🍎', color: '#16a34a', sortOrder: 1 },
          { id: 'cat_meds', name: '药品', icon: '💊', color: '#ef4444', sortOrder: 2 },
        ],
      }),
    } as Response);

    await waitFor(() => expect(screen.getByText('药品')).toBeTruthy());
    expect(onChange).not.toHaveBeenCalled();
  });
});
