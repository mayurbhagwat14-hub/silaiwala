import React, { useEffect, useState } from 'react';
import { ToggleLeft, ToggleRight } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../../../utils/api';

const inputCls = 'w-full px-4 py-3 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-900 outline-none focus:border-[#843D9B] transition-colors shadow-sm';
const labelCls = 'block text-[11.5px] font-semibold uppercase text-gray-500 tracking-wider mb-1.5';

// Text shown on the customer Embroidery Hub page (header + pricing note).
const EmbroideryHubContentPanel = () => {
    const [form, setForm] = useState(null);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        api.get('/style-addons/embroidery-hub')
            .then(res => setForm(res.data.data.config))
            .catch(() => toast.error('Failed to load page content'));
    }, []);

    const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

    const save = async () => {
        if (!form.title?.trim()) return toast.error('Page title is required');
        setIsSaving(true);
        try {
            const { title, subtitle, policyTitle, policySubtitle, policyText, showPolicy } = form;
            const res = await api.put('/style-addons/embroidery-hub/config', { title, subtitle, policyTitle, policySubtitle, policyText, showPolicy });
            setForm(res.data.data);
            toast.success('Page content saved');
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to save');
        } finally {
            setIsSaving(false);
        }
    };

    if (!form) {
        return (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm flex-1 flex items-center justify-center p-12">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-[#843D9B]" />
            </div>
        );
    }

    return (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-8 max-w-2xl">
            <section className="space-y-4">
                <h3 className="text-sm font-bold text-gray-900">Page Header</h3>
                <div>
                    <label className={labelCls}>Title *</label>
                    <input className={inputCls} value={form.title} onChange={set('title')} placeholder="Embroidery Hub" />
                </div>
                <div>
                    <label className={labelCls}>Subtitle</label>
                    <input className={inputCls} value={form.subtitle} onChange={set('subtitle')} placeholder="Custom Art for your outfits" />
                </div>
            </section>

            <section className="space-y-4">
                <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-gray-900">Pricing Note (bottom card)</h3>
                    <button
                        type="button"
                        onClick={() => setForm({ ...form, showPolicy: !form.showPolicy })}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border ${form.showPolicy ? 'bg-green-50 text-green-700 border-green-200' : 'bg-gray-50 text-gray-400 border-gray-200'}`}
                    >
                        {form.showPolicy ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                        {form.showPolicy ? 'Shown' : 'Hidden'}
                    </button>
                </div>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className={labelCls}>Heading</label>
                        <input className={inputCls} value={form.policyTitle} onChange={set('policyTitle')} placeholder="Pricing Policy" />
                    </div>
                    <div>
                        <label className={labelCls}>Sub-heading</label>
                        <input className={inputCls} value={form.policySubtitle} onChange={set('policySubtitle')} placeholder="Standard rates per outfit" />
                    </div>
                </div>
                <div>
                    <label className={labelCls}>Text</label>
                    <textarea rows={4} className={`${inputCls} resize-none`} value={form.policyText} onChange={set('policyText')} />
                </div>
            </section>

            <div className="flex justify-end">
                <button onClick={save} disabled={isSaving} className="px-6 py-3 bg-[#843D9B] text-white text-xs font-semibold rounded-xl hover:bg-[#6B2F7E] shadow-lg shadow-[#843D9B]/20 uppercase tracking-wider disabled:opacity-50">
                    {isSaving ? 'Saving...' : 'Save Content'}
                </button>
            </div>
        </div>
    );
};

export default EmbroideryHubContentPanel;
