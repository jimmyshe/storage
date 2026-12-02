'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Category } from '@/types';
import { requestJson } from '@/lib/transport';
import { Tag, Plus, X } from 'lucide-react';

interface Props {
  value: string; // selected categoryId
  onChange: (categoryId: string, source?: 'default') => void;
}

export default function CategorySelector({ value, onChange }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('📦');
  const [loading, setLoading] = useState(false);

  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const fetchCategories = async () => {
    try {
      const data = await requestJson<{ categories?: Category[] }>('/api/categories');
      setCategories(data.categories || []);
      // If no value selected and categories exist, select first by default
      if (!valueRef.current && data.categories && data.categories.length > 0) {
        onChangeRef.current(data.categories[0].id, 'default');
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    // 本组件可能嵌套在业务表单（如入库页）内：阻止 submit 冒泡触发外层表单提交
    e.stopPropagation();
    if (!newCatName.trim()) return;

    setLoading(true);
    try {
      const data = await requestJson<{ category: Category }>('/api/categories', {
        method: 'POST',
        json: {
          name: newCatName.trim(),
          icon: newCatIcon || '📦',
        },
        fallbackError: '创建失败',
      });

      await fetchCategories();
      onChange(data.category.id);
      setShowAddModal(false);
      setNewCatName('');
    } catch (err: any) {
      alert(err.message || '新增分类失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      {/* Category Pills Slider / Grid */}
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => {
          const isSelected = value === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onChange(cat.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center space-x-1.5 transition-all ${
                isSelected
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30 scale-105'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              <span>{cat.icon || '🏷️'}</span>
              <span>{cat.name}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="px-2.5 py-1.5 rounded-xl text-xs font-medium border border-dashed border-gray-300 dark:border-gray-700 text-gray-500 hover:text-emerald-600 hover:border-emerald-500 flex items-center space-x-1 transition"
        >
          <Plus className="w-3 h-3" />
          <span>自定义分类</span>
        </button>
      </div>

      {/* Add New Category Modal — portal 到 body:避免与外层业务表单形成嵌套表单
          (Chrome 中嵌套表单的 submit 事件不冒泡,React 委托在 document 冒泡阶段,会收不到提交) */}
      {showAddModal &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in">
            <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-xs w-full p-5 shadow-2xl border border-gray-100 dark:border-gray-800 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-sm text-gray-900 dark:text-white flex items-center space-x-1.5">
                  <Tag className="w-4 h-4 text-emerald-600" />
                  <span>新建物品分类</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="p-1 text-gray-400 hover:text-gray-600 rounded-full"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreate} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    选择图标
                  </label>
                  <div className="flex space-x-2">
                    {['📦', '🍎', '🥤', '💊', '🧴', '🧼', '🍼', '🔌', '🧰', '👕', '📑', '🎮'].map(
                      (emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => setNewCatIcon(emoji)}
                          className={`text-lg p-1.5 rounded-lg border transition ${
                            newCatIcon === emoji
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40'
                              : 'border-transparent hover:bg-gray-100 dark:hover:bg-gray-800'
                          }`}
                        >
                          {emoji}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    分类名称
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="例如：冷冻速食、五金配件"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex space-x-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="flex-1 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={loading || !newCatName.trim()}
                    className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white"
                  >
                    {loading ? '保存中...' : '保存分类'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
