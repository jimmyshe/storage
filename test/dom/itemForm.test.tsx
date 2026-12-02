import React from 'react';
import dayjs from 'dayjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ItemForm from '@/components/ItemForm';

vi.mock('@/lib/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/utils')>();
  return {
    ...actual,
    compressImage: vi.fn(async (file: File) => file),
  };
});

function stubBaseFetch(options?: {
  uploadHandler?: () => Promise<Response>;
  recognitionHandler?: () => Promise<Response>;
}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/categories') {
      return {
        ok: true,
        json: async () => ({
          categories: [
            { id: 'cat_food', name: '食品', icon: '🍎', color: '#16a34a', sortOrder: 1 },
            { id: 'cat_med', name: '药品', icon: '💊', color: '#ef4444', sortOrder: 2 },
          ],
        }),
      } as Response;
    }
    if (url === '/api/locations' || url === '/api/locations?tree=true') {
      return {
        ok: true,
        json: async () => ({
          locations: [
            {
              id: 'loc_kitchen',
              name: '厨房',
              parentId: null,
              icon: '🍳',
              sortOrder: 1,
              path: '厨房',
              children: [],
            },
          ],
        }),
      } as Response;
    }
    if (url === '/api/upload') {
      if (options?.uploadHandler) {
        return options.uploadHandler();
      }
      return {
        ok: true,
        json: async () => ({
          success: true,
          urls: ['/api/images/uploaded.jpg'],
        }),
      } as Response;
    }
    if (url === '/api/items/recognize' && options?.recognitionHandler) {
      return options.recognitionHandler();
    }
    return { ok: true, json: async () => ({}) } as Response;
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ItemForm 深表单 module', () => {
  it('确认识别建议后填入到期日，保留请求期间手填的名称及分类', async () => {
    let finishRecognition!: (response: Response) => void;
    const response = new Promise<Response>((resolve) => {
      finishRecognition = resolve;
    });
    stubBaseFetch({ recognitionHandler: () => response });
    const onSubmit = vi.fn(async () => {});
    render(
      <ItemForm
        mode="inbound"
        initialValues={{ images: ['/api/images/front.jpg'] }}
        onSubmit={onSubmit}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '识别并填表' }));
    const name = screen.getByLabelText<HTMLInputElement>(/物品名称/);
    const expiry = screen.getByLabelText<HTMLInputElement>(/保质期至/);
    fireEvent.change(name, { target: { value: '手填物品' } });
    fireEvent.click(await screen.findByRole('button', { name: /药品/ }));
    finishRecognition({
      ok: true,
      json: async () => ({
        suggestion: {
          name: '识别物品',
          category: { id: 'cat_food', name: '食品' },
          expiry: { date: '2028-02-29', text: '有效期至 2028.02.29' },
        },
      }),
    } as Response);

    const apply = await screen.findByRole('button', { name: '采用建议' });
    expect(screen.getByText(/有效期至 2028\.02\.29/)).toBeTruthy();
    expect(expiry.value).toBe('');
    fireEvent.click(apply);
    expect(expiry.value).toBe('2028-02-29');
    expect(name.value).toBe('手填物品');
    fireEvent.click(screen.getByText(/请选择存放位置/));
    fireEvent.click(await screen.findByText('厨房'));
    fireEvent.click(screen.getByRole('button', { name: '确认入库' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ name: '手填物品', categoryId: 'cat_med', expiryDate: '2028-02-29' })
    );
  });

  it('入库模式：步进、单位芯片、保质期预设与规范化载荷输出', async () => {
    stubBaseFetch();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    const onSubmit = vi.fn(async () => {});

    render(<ItemForm mode="inbound" onSubmit={onSubmit} />);

    // 等待分类与位置列表就绪（CategorySelector 会自动选中第一个分类 cat_food）
    await waitFor(() => expect(screen.getByText('食品')).toBeTruthy());

    // 选择存放位置
    fireEvent.click(screen.getByText(/请选择存放位置/));
    await waitFor(() => expect(screen.getByText('厨房')).toBeTruthy());
    fireEvent.click(screen.getByText('厨房'));

    // 填写名称、步进增加数量、选单位芯片与保质期预设
    fireEvent.change(screen.getByLabelText(/物品名称/), { target: { value: '  鲜牛奶  ' } });
    fireEvent.click(screen.getByRole('button', { name: '增加数量' }));
    fireEvent.click(screen.getByRole('button', { name: '瓶' }));
    fireEvent.click(screen.getByRole('button', { name: '1个月' }));

    fireEvent.click(screen.getByRole('button', { name: '确认入库' }));

    const expectedExpiry = dayjs().add(1, 'month').format('YYYY-MM-DD');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      name: '鲜牛奶',
      categoryId: 'cat_food',
      locationId: 'loc_kitchen',
      quantity: 2,
      unit: '瓶',
      images: [],
      productionDate: null,
      expiryDate: expectedExpiry,
      paoDays: null,
      openedAt: null,
      price: null,
      notes: null,
    });
  });

  it('编辑模式：允许数量步进归零、保留 price=0 与已有 PAO 状态', async () => {
    stubBaseFetch();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    const onSubmit = vi.fn(async () => {});

    render(
      <ItemForm
        mode="edit"
        initialValues={{
          name: '眼药水',
          categoryId: 'cat_med',
          locationId: 'loc_kitchen',
          quantity: 1,
          unit: '支',
          price: 0,
          paoDays: 30,
          openedAt: '2026-08-01',
          notes: '避光',
        }}
        onSubmit={onSubmit}
      />
    );

    await waitFor(() => expect(screen.getByText('药品')).toBeTruthy());

    // 1 -> 0，再点一次仍钳制在 0（不触发 0 || 1 回退）
    const decBtn = screen.getByRole('button', { name: '减少数量' });
    fireEvent.click(decBtn);
    fireEvent.click(decBtn);

    expect((screen.getByLabelText(/库存余量/) as HTMLInputElement).value).toBe('0');

    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      name: '眼药水',
      categoryId: 'cat_med',
      locationId: 'loc_kitchen',
      quantity: 0,
      unit: '支',
      images: [],
      productionDate: null,
      expiryDate: null,
      paoDays: 30,
      openedAt: '2026-08-01',
      price: 0,
      notes: '避光',
    });
  });

  it('允许清空数量输入框；校验区分入库 (>0) 与编辑 (>=0)', async () => {
    stubBaseFetch();
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const inboundSubmit = vi.fn(async () => {});

    const { unmount } = render(
      <ItemForm
        mode="inbound"
        initialValues={{
          name: '苹果',
          categoryId: 'cat_food',
          locationId: 'loc_kitchen',
          quantity: 1,
        }}
        onSubmit={inboundSubmit}
      />
    );

    const qtyInput = screen.getByLabelText(/入库数量/) as HTMLInputElement;
    fireEvent.change(qtyInput, { target: { value: '' } });
    expect(qtyInput.value).toBe('');

    const form = qtyInput.closest('form')!;
    fireEvent.submit(form);
    expect(alertSpy).toHaveBeenCalledWith('入库数量必须大于 0');
    expect(inboundSubmit).not.toHaveBeenCalled();

    fireEvent.change(qtyInput, { target: { value: '0' } });
    fireEvent.submit(form);
    expect(alertSpy).toHaveBeenCalledWith('入库数量必须大于 0');
    expect(inboundSubmit).not.toHaveBeenCalled();

    unmount();

    const editSubmit = vi.fn(async () => {});
    render(
      <ItemForm
        mode="edit"
        initialValues={{
          name: '苹果',
          categoryId: 'cat_food',
          locationId: 'loc_kitchen',
          quantity: 1,
        }}
        onSubmit={editSubmit}
      />
    );

    const editQtyInput = screen.getByLabelText(/库存余量/) as HTMLInputElement;
    fireEvent.change(editQtyInput, { target: { value: '' } });
    const editForm = editQtyInput.closest('form')!;
    fireEvent.submit(editForm);
    expect(alertSpy).toHaveBeenCalledWith('库存余量不能小于 0');
    expect(editSubmit).not.toHaveBeenCalled();

    fireEvent.change(editQtyInput, { target: { value: '0' } });
    fireEvent.submit(editForm);
    await waitFor(() =>
      expect(editSubmit).toHaveBeenCalledWith(expect.objectContaining({ quantity: 0 }))
    );
  });

  it('PAO 开关与本地开封日期不变量：关闭 PAO 时强制清空 paoDays 与 openedAt', async () => {
    stubBaseFetch();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    const onSubmit = vi.fn(async () => {});

    render(
      <ItemForm
        mode="inbound"
        initialValues={{
          name: '鲜奶',
          categoryId: 'cat_food',
          locationId: 'loc_kitchen',
        }}
        onSubmit={onSubmit}
      />
    );

    // 开启 PAO → 默认 30 天，勾选入库时已开封 → 默认本地今天
    fireEvent.click(screen.getByRole('button', { name: '+ 开启' }));
    expect((screen.getByLabelText(/开封后有效天数/) as HTMLInputElement).value).toBe('30');

    fireEvent.click(screen.getByLabelText(/入库时已开封/));
    const openedInput = screen.getByLabelText(/开封日期/) as HTMLInputElement;
    expect(openedInput.value).toBe(dayjs().format('YYYY-MM-DD'));

    // 关闭 PAO 后提交，必须同时清空 paoDays 和 openedAt
    fireEvent.click(screen.getByRole('button', { name: '已开启' }));
    fireEvent.click(screen.getByRole('button', { name: '确认入库' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        paoDays: null,
        openedAt: null,
      })
    );
  });

  it('编辑模式具备 ADR-0006 照片上传互斥锁：上传中禁用并拦截提交，完成后透出图片 URL', async () => {
    let resolveUpload!: (res: Response) => void;
    stubBaseFetch({
      uploadHandler: () =>
        new Promise<Response>((resolve) => {
          resolveUpload = resolve;
        }),
    });
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const onSubmit = vi.fn(async () => {});

    render(
      <ItemForm
        mode="edit"
        initialValues={{
          name: '测试物品',
          categoryId: 'cat_food',
          locationId: 'loc_kitchen',
        }}
        onSubmit={onSubmit}
      />
    );

    const albumInput = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    const file = new File(['img'], 'photo.jpg', { type: 'image/jpeg' });
    fireEvent.change(albumInput, { target: { files: [file] } });

    await waitFor(() => {
      const btn = screen.getByRole('button', { name: /照片上传中/ }) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
    });

    const form = screen.getByLabelText(/物品名称/).closest('form')!;
    fireEvent.submit(form);
    expect(alertSpy).toHaveBeenCalledWith('照片仍在上传中，请稍候再提交');
    expect(onSubmit).not.toHaveBeenCalled();

    resolveUpload({
      ok: true,
      json: async () => ({
        success: true,
        urls: ['/api/images/uploaded.jpg'],
      }),
    } as Response);

    await waitFor(() => {
      const btn = screen.getByRole('button', { name: '保存修改' }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });

    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        images: ['/api/images/uploaded.jpg'],
      })
    );
  });

  it('提交失败时弹窗提示并完整保留表单草稿状态', async () => {
    stubBaseFetch();
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error('网络请求超时'));

    render(
      <ItemForm
        mode="edit"
        initialValues={{
          name: '原始名称',
          categoryId: 'cat_food',
          locationId: 'loc_kitchen',
          notes: '保留备注',
        }}
        onSubmit={onSubmit}
      />
    );

    const nameInput = screen.getByLabelText(/物品名称/) as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: '改后名称' } });

    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('网络请求超时'));
    const submitBtn = screen.getByRole('button', { name: '保存修改' }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    expect(nameInput.value).toBe('改后名称');
    expect((screen.getByLabelText(/备注说明/) as HTMLTextAreaElement).value).toBe('保留备注');
  });

  it('照片上传超时或失败时解除上传中互斥锁并恢复提交按钮可用', async () => {
    stubBaseFetch({
      uploadHandler: () =>
        Promise.reject(new Error('网络请求超时（30秒未响应），请检查网络连接后重试')),
    });
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    render(
      <ItemForm
        mode="edit"
        initialValues={{
          name: '测试物品',
          categoryId: 'cat_food',
          locationId: 'loc_kitchen',
        }}
        onSubmit={vi.fn(async () => {})}
      />
    );

    const albumInput = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    const file = new File(['img'], 'photo.jpg', { type: 'image/jpeg' });
    fireEvent.change(albumInput, { target: { files: [file] } });

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith('网络请求超时（30秒未响应），请检查网络连接后重试')
    );
    const submitBtn = screen.getByRole('button', { name: '保存修改' }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
  });
});
