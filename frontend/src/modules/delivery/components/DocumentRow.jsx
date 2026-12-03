import React, { useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { Loader2, Upload, Eye } from 'lucide-react';
import deliveryService from '../services/deliveryService';

/** Document types the partner can upload; `aliases` = older names already stored */
export const DOC_TYPES = {
    aadhar: { name: 'Aadhar Card', aliases: ['Aadhar/Voter ID', 'Aadhaar Card', 'Aadhar'] },
    pan: { name: 'PAN Card', aliases: [] },
    license: { name: 'Driving License', aliases: [] },
    rc: { name: 'Vehicle RC', aliases: ['RC'] },
    insurance: { name: 'Insurance', aliases: ['Vehicle Insurance'] },
    pollution: { name: 'Pollution Certificate', aliases: ['Pollution', 'PUC'] },
};

export const findDoc = (documents = [], type) => {
    const t = DOC_TYPES[type];
    return documents.find((d) => d.name === t.name || t.aliases.includes(d.name)) || null;
};

const STATUS = {
    verified: { label: 'Verified', cls: 'bg-emerald-50 text-emerald-600' },
    pending: { label: 'Under review', cls: 'bg-amber-50 text-amber-700' },
    rejected: { label: 'Rejected', cls: 'bg-rose-50 text-rose-600' },
};

/** One document: status pill, view link and upload / re-upload */
const DocumentRow = ({ type, icon: Icon, documents, onUploaded, compact = false }) => {
    const inputRef = useRef(null);
    const [busy, setBusy] = useState(false);
    const doc = findDoc(documents, type);
    const meta = doc ? STATUS[doc.status] || STATUS.pending : null;
    const name = DOC_TYPES[type].name;

    const handleFile = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (file.size > 8 * 1024 * 1024) return toast.error('File is too large (max 8 MB)');
        setBusy(true);
        try {
            const url = await deliveryService.uploadImage(file);
            if (!url) throw new Error('Upload failed');
            const res = await deliveryService.submitDocuments([{ name, url }]);
            toast.success(`${name} uploaded — under review`);
            onUploaded?.(res.data);
        } catch (err) {
            toast.error(err.response?.data?.message || err.message || 'Upload failed');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className={`flex items-center gap-3 ${compact ? 'py-2.5' : 'px-4 py-3.5'}`}>
            {Icon && <Icon size={20} strokeWidth={1.8} className="shrink-0 text-[#6A2A8C]" />}
            <div className="min-w-0 flex-1">
                <p className="text-[15.5px] font-semibold">{name}</p>
                {doc?.url ? (
                    <a href={doc.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13.5px] font-medium text-[#6A2A8C]">
                        <Eye size={12} /> View
                    </a>
                ) : (
                    <p className="text-[13.5px] text-gray-400">Not uploaded</p>
                )}
            </div>
            {meta && <span className={`rounded-full px-2.5 py-1 text-[12.5px] font-semibold ${meta.cls}`}>{meta.label}</span>}
            {doc?.status !== 'verified' && (
                <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    disabled={busy}
                    aria-label={`${doc ? 'Re-upload' : 'Upload'} ${name}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F5EEF9] text-[#6A2A8C] disabled:opacity-60"
                >
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                </button>
            )}
            <input ref={inputRef} type="file" accept="image/*,application/pdf" onChange={handleFile} className="hidden" />
        </div>
    );
};

export default DocumentRow;
