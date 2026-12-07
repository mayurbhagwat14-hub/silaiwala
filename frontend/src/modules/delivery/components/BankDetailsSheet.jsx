import React, { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { Landmark, ShieldCheck } from 'lucide-react';
import deliveryService from '../services/deliveryService';
import { Sheet, PrimaryButton, Field, inputClass } from './ui';

/** Payout account (bank + optional UPI) saved on the delivery profile */
const BankDetailsSheet = ({ open, onClose, bankDetails, onSaved }) => {
    const [form, setForm] = useState({});
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        const b = bankDetails || {};
        setForm({ accountName: b.accountName || '', bankName: b.bankName || '', accountNumber: b.accountNumber || '', ifscCode: b.ifscCode || '', upiId: b.upiId || '' });
        setError('');
    }, [open, bankDetails]);

    const set = (k, fn = (v) => v) => (e) => setForm((f) => ({ ...f, [k]: fn(e.target.value) }));

    const submit = async () => {
        const hasBank = form.accountNumber || form.ifscCode || form.bankName || form.accountName;
        if (!hasBank && !form.upiId) return setError('Add bank details or a UPI ID');
        if (hasBank && (!form.accountName.trim() || !form.bankName.trim() || !form.accountNumber || !form.ifscCode)) return setError('Fill all bank fields');
        if (form.ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.ifscCode)) return setError('IFSC looks wrong (e.g. HDFC0001234)');
        if (form.upiId && !form.upiId.includes('@')) return setError('UPI ID looks wrong (e.g. name@upi)');
        setSaving(true);
        try {
            const res = await deliveryService.updateProfile({ bankDetails: form });
            toast.success('Bank details saved');
            onSaved?.(res.data);
            onClose();
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to save');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Sheet fullScreen
            open={open}
            onClose={onClose}
            icon={Landmark}
            title="Bank Account Details"
            subtitle="Your earnings are paid out to this account"
            footer={<PrimaryButton loading={saving} onClick={submit}>Save Details</PrimaryButton>}
        >
            <div className="mb-4 flex items-start gap-2.5 rounded-2xl bg-[#F1FAF4] px-3.5 py-3 text-[13.5px] leading-snug text-emerald-800">
                <ShieldCheck size={17} className="mt-px shrink-0 text-emerald-600" />
                Details are stored securely and only used for your payouts.
            </div>
            <div className="space-y-4">
                <Field label="Account holder name" hint="As printed on your passbook">
                    <input value={form.accountName || ''} onChange={set('accountName')} placeholder="Full name" className={inputClass} />
                </Field>
                <Field label="Bank name">
                    <input value={form.bankName || ''} onChange={set('bankName')} placeholder="e.g. State Bank of India" className={inputClass} />
                </Field>
                <Field label="Account number">
                    <input value={form.accountNumber || ''} onChange={set('accountNumber', (v) => v.replace(/\D/g, ''))} inputMode="numeric" placeholder="0000 0000 0000" className={`${inputClass} tracking-wider`} />
                </Field>
                <Field label="IFSC code" hint="11 characters, e.g. SBIN0001234">
                    <input value={form.ifscCode || ''} onChange={set('ifscCode', (v) => v.toUpperCase().trim())} maxLength={11} placeholder="SBIN0001234" className={`${inputClass} uppercase tracking-wider`} />
                </Field>
            </div>
            <div className="my-5 flex items-center gap-3 text-[13px] font-bold uppercase tracking-wider text-[#A79BB2]">
                <span className="h-px flex-1 bg-[#EEE6F3]" /> or <span className="h-px flex-1 bg-[#EEE6F3]" />
            </div>
            <Field label="UPI ID" optional hint="Faster payouts to any UPI app">
                <input value={form.upiId || ''} onChange={set('upiId', (v) => v.trim())} placeholder="name@upi" autoCapitalize="none" className={inputClass} />
            </Field>
            {error && <p className="mt-4 rounded-xl bg-rose-50 px-3.5 py-2.5 text-[14px] font-medium text-rose-600">{error}</p>}
        </Sheet>
    );
};

export default BankDetailsSheet;
