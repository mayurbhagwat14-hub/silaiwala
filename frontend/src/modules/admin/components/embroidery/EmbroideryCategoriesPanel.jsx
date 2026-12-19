import React, { useState } from 'react';
import { Plus, Edit2, Trash2, ToggleLeft, ToggleRight, X, Layers } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../../../utils/api';

const EMPTY = { name: '', description: '', sortOrder: 0, isActive: true };
const inputCls = 'w-full px-4 py-3 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-900 outline-none focus:border-[#843D9B] transition-colors shadow-sm';
const labelCls = 'block text-[11.5px] font-semibold uppercase text-gray-500 tracking-wider mb-1.5';

// Sections shown on the customer Embroidery Hub: name, subtitle, order, visibility.
const EmbroideryCategoriesPanel = ({ categories, isLoading, onChanged }) => {
    const [editing, setEditing] = useState(null); // null = closed, {} = new, category = edit
    const [form, setForm] = useState(EMPTY);
    const [isSaving, setIsSaving] = useState(false);

    const openNew = () => {
        const nextOrder = categories.reduce((m, c) => Math.max(m, c.sortOrder || 0), 0) + 1;
        setForm({ ...EMPTY, sortOrder: nextOrder });
        setEditing({});
    };

    const openEdit = (cat) => {
        setForm({ name: cat.name, description: cat.description || '', sortOrder: cat.sortOrder || 0, isActive: cat.isActive });
        setEditing(cat);
    };

    const save = async () => {
        if (!form.name.trim()) return toast.error('Category name is required');
        setIsSaving(true);
        try {
            const body = { ...form, name: form.name.trim(), sortOrder: Number(form.sortOrder) || 0 };
            if (editing?._id) {
                await api.put(`/style-addons/embroidery-categories/${editing._id}`, body);
                toast.success('Category updated');
            } else {
                await api.post('/style-addons/embroidery-categories', body);
                toast.success('Category created');
            }
            setEditing(null);
            onChanged();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to save category');
        } finally {
            setIsSaving(false);
        }
    };

    const toggleActive = async (cat) => {
        try {
            await api.put(`/style-addons/embroidery-categories/${cat._id}`, { isActive: !cat.isActive });
            toast.success(cat.isActive ? 'Category hidden from customers' : 'Category visible to customers');
            onChanged();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to update category');
        }
    };

    const remove = async (cat) => {
        if (!window.confirm(`Delete category "${cat.name}"?`)) return;
        try {
            await api.delete(`/style-addons/embroidery-categories/${cat._id}`);
            toast.success('Category deleted');
            onChanged();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to delete category');
        }
    };

    return (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm flex-1 overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-gray-100">
                <p className="text-xs text-gray-500 font-medium">
                    Categories appear as sections on the customer Embroidery Hub, in the order below (lowest number first).
                </p>
                <button
                    onClick={openNew}
                    className="flex items-center gap-2 px-4 py-2 bg-[#843D9B] text-white text-xs font-semibold rounded-xl hover:bg-[#6B2F7E] transition-all uppercase tracking-wider shrink-0"
                >
                    <Plus size={14} /> Add Category
                </button>
            </div>

            {isLoading ? (
                <div className="flex-1 flex items-center justify-center p-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-[#843D9B]" />
                </div>
            ) : categories.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-gray-400 space-y-3 p-12">
                    <Layers size={48} className="opacity-20" />
                    <p className="text-sm font-semibold">No categories yet</p>
                </div>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead>
                            <tr className="bg-gray-50/50 text-gray-400 font-semibold text-[11.5px] uppercase tracking-wider border-b border-gray-100">
                                <th className="px-6 py-4 w-20">Order</th>
                                <th className="px-6 py-4">Category</th>
                                <th className="px-6 py-4">Designs</th>
                                <th className="px-6 py-4">Status</th>
                                <th className="px-6 py-4 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {categories.map(cat => (
                                <tr key={cat._id} className="hover:bg-[#843D9B]/5 transition-colors">
                                    <td className="px-6 py-4 text-sm font-bold text-gray-500">{cat.sortOrder || 0}</td>
                                    <td className="px-6 py-4">
                                        <div className="flex flex-col">
                                            <span className="text-sm font-bold text-gray-900">{cat.name}</span>
                                            <span className="text-[11.5px] text-gray-400 font-medium line-clamp-1 max-w-[360px]">
                                                {cat.description || <em>No subtitle (customers see none)</em>}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-sm font-semibold text-gray-600">{cat.addonCount}</td>
                                    <td className="px-6 py-4">
                                        <button
                                            onClick={() => toggleActive(cat)}
                                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border transition-all ${cat.isActive
                                                ? 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100'
                                                : 'bg-gray-50 text-gray-400 border-gray-200 hover:bg-gray-100'}`}
                                        >
                                            {cat.isActive ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                                            {cat.isActive ? 'Visible' : 'Hidden'}
                                        </button>
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        <div className="flex justify-end gap-2">
                                            <button onClick={() => openEdit(cat)} className="p-2 text-gray-400 hover:text-primary hover:bg-primary/10 rounded-xl transition-all">
                                                <Edit2 size={16} />
                                            </button>
                                            <button
                                                onClick={() => remove(cat)}
                                                disabled={cat.addonCount > 0}
                                                title={cat.addonCount > 0 ? 'Move or delete its designs first' : 'Delete'}
                                                className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {editing && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setEditing(null)}>
                    <div onClick={e => e.stopPropagation()} className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
                        <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                            <h2 className="text-lg font-bold tracking-tight text-gray-900">{editing._id ? 'Edit Category' : 'New Category'}</h2>
                            <button onClick={() => setEditing(null)} className="p-2 bg-white border border-gray-200 text-gray-400 hover:text-gray-900 rounded-full shadow-sm">
                                <X size={20} />
                            </button>
                        </div>
                        <div className="p-6 space-y-5">
                            <div>
                                <label className={labelCls}>Name *</label>
                                <input className={inputCls} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Bead / Decorative Work" />
                                {editing._id && form.name.trim() !== editing.name && editing.addonCount > 0 && (
                                    <p className="text-[11px] text-amber-600 mt-1.5">Its {editing.addonCount} design(s) will move to the new name.</p>
                                )}
                            </div>
                            <div>
                                <label className={labelCls}>Subtitle</label>
                                <input className={inputCls} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="e.g. Stones, pearls and sequins for festive outfits" />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className={labelCls}>Display Order</label>
                                    <input type="number" className={inputCls} value={form.sortOrder} onChange={e => setForm({ ...form, sortOrder: e.target.value })} />
                                </div>
                                <div>
                                    <label className={labelCls}>Visible to customers</label>
                                    <button
                                        type="button"
                                        onClick={() => setForm({ ...form, isActive: !form.isActive })}
                                        className={`w-full px-4 py-3 rounded-xl text-sm font-semibold border flex items-center gap-2 ${form.isActive ? 'bg-green-50 text-green-700 border-green-200' : 'bg-gray-50 text-gray-500 border-gray-200'}`}
                                    >
                                        {form.isActive ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                                        {form.isActive ? 'Visible' : 'Hidden'}
                                    </button>
                                </div>
                            </div>
                        </div>
                        <div className="p-6 border-t border-gray-100 bg-gray-50/50 flex justify-end gap-3">
                            <button onClick={() => setEditing(null)} className="px-6 py-3 bg-white border border-gray-200 text-gray-600 text-xs font-semibold rounded-xl hover:bg-gray-50 uppercase tracking-wider">Cancel</button>
                            <button onClick={save} disabled={isSaving} className="px-6 py-3 bg-[#843D9B] text-white text-xs font-semibold rounded-xl hover:bg-[#6B2F7E] uppercase tracking-wider disabled:opacity-50">
                                {isSaving ? 'Saving...' : 'Save'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default EmbroideryCategoriesPanel;
