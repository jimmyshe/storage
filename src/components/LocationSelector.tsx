'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Location } from '@/types';
import { MapPin, ChevronRight, Plus, Check, X, FolderPlus } from 'lucide-react';

interface Props {
  value: string; // selected locationId
  onChange: (locationId: string) => void;
  required?: boolean;
}

export default function LocationSelector({ value, onChange, required = false }: Props) {
  const [locations, setLocations] = useState<Location[]>([]);
  const [treeLocations, setTreeLocations] = useState<Location[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newLocName, setNewLocName] = useState('');
  const [newLocParentId, setNewLocParentId] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const fetchLocations = async () => {
    try {
      const [resAll, resTree] = await Promise.all([
        fetch('/api/locations'),
        fetch('/api/locations?tree=true'),
      ]);
      const dataAll = await resAll.json();
      const dataTree = await resTree.json();
      setLocations(dataAll.locations || []);
      setTreeLocations(dataTree.locations || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchLocations();
  }, []);

  const selectedLoc = locations.find((l) => l.id === value);

  const handleCreateLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    // 本组件可能嵌套在业务表单（如入库页）内：阻止 submit 冒泡触发外层表单提交
    e.stopPropagation();
    if (!newLocName.trim()) return;

    setLoading(true);
    try {
      const res = await fetch('/api/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newLocName.trim(),
          parentId: newLocParentId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '创建失败');

      await fetchLocations();
      onChange(data.location.id);
      setShowAddModal(false);
      setNewLocName('');
      setNewLocParentId('');
      setIsOpen(false);
    } catch (err: any) {
      alert(err.message || '新增位置失败');
    } finally {
      setLoading(false);
    }
  };

  const renderLocationRow = (loc: Location, level = 0) => {
    const isSelected = value === loc.id;
    return (
      <React.Fragment key={loc.id}>
        <button
          type="button"
          onClick={() => {
            onChange(loc.id);
            setIsOpen(false);
          }}
          style={{ paddingLeft: `${level * 18 + 12}px` }}
          className={`w-full py-2.5 pr-3 rounded-xl flex items-center justify-between text-left text-sm transition-all ${
            isSelected
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold border border-emerald-200 dark:border-emerald-800'
              : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800/60'
          }`}
        >
          <div className="flex items-center space-x-2 truncate">
            <span>{loc.icon || (level === 0 ? '📍' : '📂')}</span>
            <span className="truncate">{loc.name}</span>
          </div>
          {isSelected && <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />}
        </button>

        {loc.children &&
          loc.children.map((child) => renderLocationRow(child, level + 1))}
      </React.Fragment>
    );
  };

  return (
    <div>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`w-full px-3.5 py-3 rounded-2xl border text-left flex items-center justify-between transition ${
          value
            ? 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/80 text-gray-900 dark:text-white'
            : 'border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/40 text-gray-400'
        }`}
      >
        <div className="flex items-center space-x-2.5 truncate">
          <MapPin className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span className="truncate text-sm font-medium">
            {selectedLoc ? selectedLoc.path || selectedLoc.name : '请选择存放位置（如：厨房 / 冰箱）'}
          </span>
        </div>
        <ChevronRight className="w-4 h-4 text-gray-400 flex-shrink-0" />
      </button>

      {/* Selection Modal */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in">
          <div className="bg-white dark:bg-gray-900 w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl border border-gray-100 dark:border-gray-800 flex flex-col max-h-[85vh] overflow-hidden">
            {/* Header */}
            <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white text-base">选择存放位置</h3>
                <p className="text-xs text-gray-500">支持多级层级位置，快速分类管理</p>
              </div>
              <div className="flex items-center space-x-1">
                <button
                  type="button"
                  onClick={() => setShowAddModal(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-semibold flex items-center space-x-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>新建位置</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Tree list */}
            <div className="p-3 overflow-y-auto flex-1 space-y-1">
              {treeLocations.length === 0 ? (
                <div className="py-8 text-center text-sm text-gray-400">暂无位置数据</div>
              ) : (
                treeLocations.map((loc) => renderLocationRow(loc, 0))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add New Location Inline Modal — portal 到 body:避免与外层业务表单形成嵌套表单
          (Chrome 中嵌套表单的 submit 事件不冒泡,React 委托在 document 冒泡阶段,会收不到提交) */}
      {showAddModal &&
        createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-gray-100 dark:border-gray-800 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-sm text-gray-900 dark:text-white flex items-center space-x-1.5">
                <FolderPlus className="w-4 h-4 text-emerald-600" />
                <span>新建存放位置</span>
              </h4>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-gray-400 hover:text-gray-600 rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateLocation} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">位置名称</label>
                <input
                  type="text"
                  required
                  placeholder="例如：冷冻室中层、茶几第二抽屉"
                  value={newLocName}
                  onChange={(e) => setNewLocName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">父级位置（可选）</label>
                <select
                  value={newLocParentId}
                  onChange={(e) => setNewLocParentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:border-emerald-500 text-gray-800 dark:text-gray-200"
                >
                  <option value="">-- 无（作为顶级区域，如厨房、客厅）--</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.path || loc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={loading || !newLocName.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white transition shadow-sm"
                >
                  {loading ? '保存中...' : '保存位置'}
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
