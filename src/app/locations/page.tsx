'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  MapPin,
  Plus,
  FolderPlus,
  Trash2,
  ChevronRight,
  ChevronDown,
  Box,
  Package,
  X,
  AlertCircle,
} from 'lucide-react';
import { Location, Item } from '@/types';

export default function LocationsPage() {
  const [treeLocations, setTreeLocations] = useState<Location[]>([]);
  const [flatLocations, setFlatLocations] = useState<Location[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [locationItems, setLocationItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  // Add modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newLocName, setNewLocName] = useState('');
  const [newLocParentId, setNewLocParentId] = useState<string>('');
  const [newLocIcon, setNewLocIcon] = useState('📍');
  const [submitting, setSubmitting] = useState(false);

  const fetchLocations = async () => {
    try {
      const [resTree, resFlat] = await Promise.all([
        fetch('/api/locations?tree=true'),
        fetch('/api/locations'),
      ]);
      const dataTree = await resTree.json();
      const dataFlat = await resFlat.json();
      setTreeLocations(dataTree.locations || []);
      setFlatLocations(dataFlat.locations || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLocations();
  }, []);

  const fetchItemsForLocation = async (locId: string) => {
    setSelectedLocationId(locId);
    try {
      const res = await fetch(`/api/items?locationId=${locId}`);
      const data = await res.json();
      setLocationItems(data.items || []);
    } catch (e) {
      console.error(e);
    }
  };

  const handleCreateLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocName.trim()) return;

    setSubmitting(true);
    try {
      const res = await fetch('/api/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newLocName.trim(),
          parentId: newLocParentId || null,
          icon: newLocIcon || '📍',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '创建失败');

      await fetchLocations();
      setShowAddModal(false);
      setNewLocName('');
      setNewLocParentId('');
    } catch (err: any) {
      alert(err.message || '新增位置失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteLocation = async (e: React.MouseEvent, locId: string) => {
    e.stopPropagation();
    if (!confirm('确定要删除该存放位置吗？')) return;

    try {
      const res = await fetch(`/api/locations/${locId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '删除失败');

      if (selectedLocationId === locId) {
        setSelectedLocationId(null);
        setLocationItems([]);
      }
      await fetchLocations();
    } catch (err: any) {
      alert(err.message || '删除失败');
    }
  };

  const renderLocationTree = (loc: Location, level = 0) => {
    const isSelected = selectedLocationId === loc.id;
    return (
      <div key={loc.id} className="space-y-1">
        <div
          onClick={() => fetchItemsForLocation(loc.id)}
          style={{ paddingLeft: `${level * 16 + 12}px` }}
          className={`py-2.5 pr-3 rounded-2xl flex items-center justify-between cursor-pointer transition ${
            isSelected
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
              : 'bg-white dark:bg-gray-900 border border-gray-150 dark:border-gray-800 text-gray-800 dark:text-gray-200 hover:border-gray-300'
          }`}
        >
          <div className="flex items-center space-x-2 truncate">
            <span className="text-base">{loc.icon || (level === 0 ? '🏠' : '📂')}</span>
            <span className="text-sm font-semibold truncate">{loc.name}</span>
          </div>

          <div className="flex items-center space-x-1.5" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => {
                setNewLocParentId(loc.id);
                setShowAddModal(true);
              }}
              title="添加子位置"
              className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-emerald-600"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={(e) => handleDeleteLocation(e, loc.id)}
              title="删除位置"
              className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-red-600"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {loc.children && loc.children.length > 0 && (
          <div className="space-y-1 pl-2 border-l border-gray-200 dark:border-gray-800 ml-3">
            {loc.children.map((child) => renderLocationTree(child, level + 1))}
          </div>
        )}
      </div>
    );
  };

  const activeLocObj = flatLocations.find((l) => l.id === selectedLocationId);

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
            <MapPin className="w-6 h-6 text-emerald-600" />
            <span>存放空间与位置</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">按房间、橱柜、抽屉多层级结构归类家庭物品</p>
        </div>

        <button
          onClick={() => {
            setNewLocParentId('');
            setShowAddModal(true);
          }}
          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center space-x-1 shadow-sm shadow-emerald-600/30 active:scale-95 transition"
        >
          <FolderPlus className="w-4 h-4" />
          <span>新建空间</span>
        </button>
      </div>

      {/* Locations Tree */}
      <div className="space-y-2">
        <h2 className="text-xs font-bold text-gray-500 uppercase tracking-wider">空间层级列表 (点击可查看存放物品)</h2>
        {loading ? (
          <div className="py-12 text-center text-sm text-gray-400">正在加载空间数据...</div>
        ) : treeLocations.length === 0 ? (
          <div className="py-12 text-center text-sm text-gray-400 bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800">
            暂无存放空间，请点击上方按钮新建
          </div>
        ) : (
          <div className="space-y-1.5">
            {treeLocations.map((loc) => renderLocationTree(loc, 0))}
          </div>
        )}
      </div>

      {/* Items under selected location */}
      {selectedLocationId && (
        <div className="pt-4 border-t border-gray-200 dark:border-gray-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center space-x-1.5">
              <span>{activeLocObj?.icon || '📍'}</span>
              <span>{activeLocObj?.path || activeLocObj?.name} 内的物品 ({locationItems.length})</span>
            </h3>
            <button
              onClick={() => setSelectedLocationId(null)}
              className="text-xs text-gray-400 hover:text-gray-600"
            >
              关闭
            </button>
          </div>

          {locationItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-gray-400 bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800">
              该空间下暂无存放物品
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {locationItems.map((item) => (
                <Link
                  key={item.id}
                  href={`/items/${item.id}`}
                  className="bg-white dark:bg-gray-900 p-2.5 rounded-xl border border-gray-200 dark:border-gray-800 flex items-center space-x-2.5 hover:border-emerald-400 transition"
                >
                  <div className="w-10 h-10 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 flex-shrink-0">
                    {item.images && item.images.length > 0 ? (
                      <img src={item.images[0]} alt={item.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-sm">
                        {item.categoryIcon || '📦'}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-xs text-gray-900 dark:text-white truncate">{item.name}</p>
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      余量: <span className="font-bold text-emerald-600">{item.quantity}</span> {item.unit}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add New Location Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-gray-900 rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-gray-100 dark:border-gray-800 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-sm text-gray-900 dark:text-white flex items-center space-x-1.5">
                <FolderPlus className="w-4 h-4 text-emerald-600" />
                <span>新建存放空间/位置</span>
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
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">选择图标</label>
                <div className="flex space-x-2 overflow-x-auto pb-1">
                  {['📍', '🍳', '🛋️', '🛏️', '🚿', '🪴', '🧊', '❄️', '🧂', '📺', '👟', '👗', '🕯️', '🪞', '🔨'].map(
                    (emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => setNewLocIcon(emoji)}
                        className={`text-lg p-1.5 rounded-lg border transition ${
                          newLocIcon === emoji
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
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">位置名称</label>
                <input
                  type="text"
                  required
                  placeholder="例如：冷冻室上层、电视柜右抽屉"
                  value={newLocName}
                  onChange={(e) => setNewLocName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">父级空间</label>
                <select
                  value={newLocParentId}
                  onChange={(e) => setNewLocParentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:border-emerald-500"
                >
                  <option value="">-- 无（作为顶级区域，如厨房/客厅）--</option>
                  {flatLocations.map((loc) => (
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
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting || !newLocName.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white transition shadow-sm"
                >
                  {submitting ? '保存中...' : '保存位置'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
