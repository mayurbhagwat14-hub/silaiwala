import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Crown, Edit2, ImagePlus, Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../../utils/api';
import { getImageUrl } from '../../../utils/imageUrl';
import { sanitizeMeasurementFields } from '../../../utils/measurementFields';
import MeasurementFieldsBuilder from '../components/MeasurementFieldsBuilder';

const f = (key, label, placeholder, isRequired = true) => ({ type: 'field', key, label, placeholder, isRequired });
const h = (key, label) => ({ type: 'heading', key, label });

const BRIDAL_MEASUREMENT_PRESETS = [
    {
        key: 'lehenga',
        name: 'Bridal Lehenga (Choli + Skirt)',
        fields: [
            h('heading_choli', 'Choli / Blouse'),
            f('bust', 'Bust', '34'), f('underBust', 'Under Bust', '30'), f('shoulder', 'Shoulder', '14'),
            f('blouseLength', 'Blouse Length', '15'), f('sleeveLength', 'Sleeve Length', '12'),
            f('armhole', 'Armhole', '16'), f('frontNeck', 'Front Neck Depth', '7'), f('backNeck', 'Back Neck Depth', '9'),
            h('heading_skirt', 'Lehenga Skirt'),
            f('waist', 'Waist', '28'), f('hips', 'Hips', '38'), f('skirtLength', 'Skirt Length', '42'),
        ],
    },
    {
        key: 'sharara',
        name: 'Sharara / Gharara Suit',
        fields: [
            h('heading_kurta', 'Kurta'),
            f('bust', 'Bust', '34'), f('waist', 'Waist', '28'), f('hips', 'Hips', '38'), f('shoulder', 'Shoulder', '14'),
            f('kurtaLength', 'Kurta Length', '32'), f('sleeveLength', 'Sleeve Length', '16'), f('frontNeck', 'Front Neck Depth', '7'),
            h('heading_bottom', 'Sharara'),
            f('bottomWaist', 'Bottom Waist', '28'), f('bottomLength', 'Bottom Length', '40'),
        ],
    },
    {
        key: 'pheran',
        name: 'Pheran / Long Gown',
        fields: [
            f('bust', 'Bust', '34'), f('waist', 'Waist', '28'), f('hips', 'Hips', '38'), f('shoulder', 'Shoulder', '14'),
            f('fullLength', 'Full Length', '52'), f('sleeveLength', 'Sleeve Length', '20'), f('sleeveOpening', 'Sleeve Opening', '10', false),
            f('frontNeck', 'Front Neck Depth', '7', false),
        ],
    },
];

const EMPTY_FORM = {
    name: '',
    description: '',
    price: '',
    deliveryTime: '',
    images: [],
    measurementFields: [],
    sortOrder: 0,
    isActive: true,
};

const inputCls = 'w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-900 outline-none focus:border-primary transition-colors';

const isCancel = (e) => e?.name === 'CanceledError' || String(e?.message || '').toLowerCase().includes('cancel');

const AdminBridalOutfits = () => {
    const [outfits, setOutfits] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [isSaving, setIsSaving] = useState(false);
    const [isUploading, setIsUploading] = useState(false);

    const fetchOutfits = async () => {
        setIsLoading(true);
        try {
            const res = await api.get('/bridal/admin/outfits');
            setOutfits(res.data?.data || []);
        } catch (e) {
            if (isCancel(e)) return;
            toast.error(e?.response?.data?.message || 'Failed to load bridal outfits');
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => { fetchOutfits(); }, []);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return q ? outfits.filter((o) => o.name.toLowerCase().includes(q)) : outfits;
    }, [outfits, search]);

    const openAdd = () => {
        setEditing(null);
        setForm(EMPTY_FORM);
        setIsModalOpen(true);
    };

    const openEdit = (outfit) => {
        setEditing(outfit);
        setForm({
            name: outfit.name || '',
            description: outfit.description || '',
            price: outfit.price ?? '',
            deliveryTime: outfit.deliveryTime || '',
            images: outfit.images || [],
            measurementFields: outfit.measurementFields || [],
            sortOrder: outfit.sortOrder ?? 0,
            isActive: outfit.isActive !== false,
        });
        setIsModalOpen(true);
    };

    const uploadImages = async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if (!files.length) return;
        setIsUploading(true);
        try {
            const urls = [];
            for (const file of files) {
                const fd = new FormData();
                fd.append('image', file);
                const res = await api.post('/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
                if (res.data?.data) urls.push(res.data.data);
            }
            setForm((prev) => ({ ...prev, images: [...prev.images, ...urls] }));
        } catch (err) {
            if (!isCancel(err)) toast.error('Image upload failed');
        } finally {
            setIsUploading(false);
        }
    };

    const removeImage = (idx) => setForm((prev) => ({ ...prev, images: prev.images.filter((_, i) => i !== idx) }));

    const handleSave = async () => {
        if (!form.name.trim()) return toast.error('Outfit name is required');
        const price = Number(form.price);
        if (form.price === '' || !Number.isFinite(price) || price < 0) return toast.error('Enter a valid price');
        if (!form.images.length) return toast.error('Add at least one image');
        const measurementFields = sanitizeMeasurementFields(form.measurementFields);
        if (!measurementFields.some((x) => x.type !== 'heading')) return toast.error('Add at least one measurement field');

        const payload = { ...form, name: form.name.trim(), price, measurementFields, sortOrder: Number(form.sortOrder) || 0 };
        setIsSaving(true);
        try {
            if (editing) await api.put(`/bridal/admin/outfits/${editing._id}`, payload);
            else await api.post('/bridal/admin/outfits', payload);
            toast.success(editing ? 'Outfit updated' : 'Outfit added');
            setIsModalOpen(false);
            fetchOutfits();
        } catch (e) {
            if (!isCancel(e)) toast.error(e?.response?.data?.message || 'Failed to save outfit');
        } finally {
            setIsSaving(false);
        }
    };

    const toggleActive = async (outfit) => {
        try {
            await api.put(`/bridal/admin/outfits/${outfit._id}`, { isActive: !outfit.isActive });
            setOutfits((prev) => prev.map((o) => (o._id === outfit._id ? { ...o, isActive: !o.isActive } : o)));
        } catch (e) {
            if (!isCancel(e)) toast.error('Failed to update status');
        }
    };

    const handleDelete = async (outfit) => {
        if (!window.confirm(`Delete "${outfit.name}"? Customers will no longer see it.`)) return;
        try {
            await api.delete(`/bridal/admin/outfits/${outfit._id}`);
            setOutfits((prev) => prev.filter((o) => o._id !== outfit._id));
            toast.success('Outfit deleted');
        } catch (e) {
            if (!isCancel(e)) toast.error('Failed to delete outfit');
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2">
                        <Crown className="text-primary" size={24} /> Bridal Outfits
                    </h1>
                    <p className="text-sm text-gray-500 font-medium mt-1">Outfits customers can book for bridal stitching, with price and measurement form.</p>
                </div>
                <button onClick={openAdd} className="inline-flex items-center gap-2 px-5 py-3 bg-primary text-white text-xs font-black rounded-xl uppercase tracking-widest shadow-sm hover:opacity-90">
                    <Plus size={16} /> Add Outfit
                </button>
            </div>

            <div className="relative max-w-md">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search outfits…" className={`${inputCls} pl-11 bg-white`} />
            </div>

            {isLoading ? (
                <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={28} /></div>
            ) : filtered.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-100 py-16 text-center">
                    <Crown className="mx-auto text-gray-300" size={36} />
                    <p className="mt-3 font-bold text-gray-700">{outfits.length ? 'No outfits match your search' : 'No bridal outfits yet'}</p>
                    {!outfits.length && <p className="text-sm text-gray-400 mt-1">Add your first outfit to show it to customers.</p>}
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                    {filtered.map((o) => {
                        const fieldCount = (o.measurementFields || []).filter((x) => x.type !== 'heading').length;
                        return (
                            <div key={o._id} className={`bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm ${o.isActive ? '' : 'opacity-60'}`}>
                                <div className="relative aspect-[4/3] bg-gray-100">
                                    {o.images?.[0] && <img src={getImageUrl(o.images[0])} alt={o.name} className="h-full w-full object-cover" />}
                                    {o.images?.length > 1 && (
                                        <span className="absolute bottom-2 right-2 rounded-lg bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white">+{o.images.length - 1}</span>
                                    )}
                                </div>
                                <div className="p-4">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <h3 className="font-black text-gray-900 truncate">{o.name}</h3>
                                            <p className="text-xs text-gray-500 font-medium mt-0.5">
                                                {fieldCount} measurement fields{o.deliveryTime ? ` · ${o.deliveryTime}` : ''}
                                            </p>
                                        </div>
                                        <p className="text-lg font-black text-primary shrink-0">₹{Number(o.price).toLocaleString('en-IN')}</p>
                                    </div>
                                    <div className="mt-4 flex items-center justify-between">
                                        <label className="relative inline-flex items-center cursor-pointer gap-2">
                                            <input type="checkbox" className="sr-only peer" checked={o.isActive} onChange={() => toggleActive(o)} />
                                            <div className="w-10 h-6 bg-gray-200 rounded-full peer peer-checked:after:translate-x-4 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                                            <span className="text-xs font-bold text-gray-600">{o.isActive ? 'Active' : 'Hidden'}</span>
                                        </label>
                                        <div className="flex gap-2">
                                            <button onClick={() => openEdit(o)} className="p-2 rounded-lg bg-gray-50 text-gray-600 hover:text-primary" title="Edit"><Edit2 size={16} /></button>
                                            <button onClick={() => handleDelete(o)} className="p-2 rounded-lg bg-gray-50 text-gray-600 hover:text-rose-500" title="Delete"><Trash2 size={16} /></button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <AnimatePresence>
                {isModalOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/40" onClick={() => !isSaving && setIsModalOpen(false)} />
                        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className="relative w-full max-w-3xl max-h-[90vh] flex flex-col bg-white rounded-3xl shadow-2xl overflow-hidden">
                            <div className="flex items-center justify-between p-6 border-b border-gray-100">
                                <h2 className="text-lg font-black text-gray-900">{editing ? 'Edit Bridal Outfit' : 'Add Bridal Outfit'}</h2>
                                <button onClick={() => setIsModalOpen(false)} disabled={isSaving} className="p-2 rounded-lg hover:bg-gray-50"><X size={18} /></button>
                            </div>

                            <div className="flex-1 overflow-y-auto p-6 space-y-5">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="md:col-span-2">
                                        <label className="block text-xs font-bold text-gray-700 mb-1.5">Outfit Name *</label>
                                        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Bridal Lehenga" className={inputCls} />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-gray-700 mb-1.5">Stitching Price (₹) *</label>
                                        <input type="number" min={0} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="8000" className={inputCls} />
                                        <p className="text-[11.5px] text-gray-400 font-medium mt-1">Tailor fabric price is added on top when the customer picks one.</p>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-gray-700 mb-1.5">Estimated Time</label>
                                        <input value={form.deliveryTime} onChange={(e) => setForm({ ...form, deliveryTime: e.target.value })} placeholder="e.g. 15-20 days" className={inputCls} />
                                    </div>
                                    <div className="md:col-span-2">
                                        <label className="block text-xs font-bold text-gray-700 mb-1.5">Description</label>
                                        <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What's included, work details…" className={inputCls} />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-gray-700 mb-1.5">Display Order</label>
                                        <input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} className={inputCls} />
                                        <p className="text-[11.5px] text-gray-400 font-medium mt-1">Lower numbers show first.</p>
                                    </div>
                                    <div className="flex items-end">
                                        <label className="flex items-center gap-2 cursor-pointer pb-3">
                                            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="h-4 w-4 accent-primary" />
                                            <span className="text-sm font-bold text-gray-700">Visible to customers</span>
                                        </label>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-2">Images *</label>
                                    <div className="flex flex-wrap gap-3">
                                        {form.images.map((img, i) => (
                                            <div key={`${img}-${i}`} className="relative h-24 w-24 rounded-xl overflow-hidden border border-gray-200">
                                                <img src={getImageUrl(img)} alt="" className="h-full w-full object-cover" />
                                                <button onClick={() => removeImage(i)} className="absolute top-1 right-1 rounded-full bg-black/60 p-1 text-white"><X size={12} /></button>
                                                {i === 0 && <span className="absolute bottom-0 inset-x-0 bg-primary/90 text-center text-[10px] font-bold text-white">Cover</span>}
                                            </div>
                                        ))}
                                        <label className={`h-24 w-24 flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gray-200 text-gray-400 cursor-pointer hover:border-primary hover:text-primary ${isUploading ? 'pointer-events-none opacity-60' : ''}`}>
                                            {isUploading ? <Loader2 size={20} className="animate-spin" /> : <ImagePlus size={20} />}
                                            <span className="text-[11px] font-bold">{isUploading ? 'Uploading' : 'Add'}</span>
                                            <input type="file" accept="image/*" multiple className="hidden" onChange={uploadImages} />
                                        </label>
                                    </div>
                                </div>

                                <MeasurementFieldsBuilder
                                    fields={form.measurementFields}
                                    onChange={(next) => setForm((prev) => ({ ...prev, measurementFields: next }))}
                                    presets={BRIDAL_MEASUREMENT_PRESETS}
                                    onLoadPreset={(preset) => {
                                        setForm((prev) => ({ ...prev, measurementFields: [...preset.fields] }));
                                        toast.success(`Loaded ${preset.name} fields`);
                                    }}
                                />
                            </div>

                            <div className="p-6 border-t border-gray-100 bg-gray-50/50 flex justify-end gap-3">
                                <button onClick={() => setIsModalOpen(false)} disabled={isSaving} className="px-6 py-3 bg-white border border-gray-200 text-gray-600 text-xs font-black rounded-xl uppercase tracking-widest">Cancel</button>
                                <button onClick={handleSave} disabled={isSaving || isUploading} className="inline-flex items-center gap-2 px-6 py-3 bg-primary text-white text-xs font-black rounded-xl uppercase tracking-widest disabled:opacity-60">
                                    {isSaving && <Loader2 size={14} className="animate-spin" />} {editing ? 'Save Changes' : 'Add Outfit'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default AdminBridalOutfits;
