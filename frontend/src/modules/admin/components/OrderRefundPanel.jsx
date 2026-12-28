import React, { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import api from '../../../utils/api';

const rupees = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;

const Row = ({ label, value }) => (
    <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-gray-500">{label}</span>
        <span className="font-bold text-gray-900">{value}</span>
    </div>
);

/** Money side of a cancelled order: shows the refund, or lets the admin decide it. */
const OrderRefundPanel = ({ orderId, onRefunded }) => {
    const [info, setInfo] = useState(null);
    const [failed, setFailed] = useState(false);
    const [amount, setAmount] = useState('');
    const [tailorDeduction, setTailorDeduction] = useState('');
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let active = true;
        setInfo(null);
        setFailed(false);
        api.get(`/admin/orders/${orderId}/refund`)
            .then((res) => {
                if (!active) return;
                const data = res.data.data;
                setInfo(data);
                setAmount(String(data.paid));
                setTailorDeduction(String(data.tailorCredited));
            })
            .catch(() => active && setFailed(true));
        return () => { active = false; };
    }, [orderId]);

    if (failed) return <p className="text-xs font-medium text-red-600">Could not load refund details. Close and reopen the order.</p>;
    if (!info) return <p className="text-xs text-gray-400">Loading refund details…</p>;

    const inRange = (v, max) => v !== '' && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= max;
    const valid = inRange(amount, info.paid) && inRange(tailorDeduction, info.tailorCredited);

    const submit = async () => {
        if (!window.confirm(`Refund ${rupees(amount)} to the customer's wallet and take ${rupees(tailorDeduction)} back from the tailor? This cannot be undone.`)) return;
        setSaving(true);
        try {
            const res = await api.post(`/admin/orders/${orderId}/refund`, {
                amount: Number(amount),
                tailorDeduction: Number(tailorDeduction),
                reason,
            });
            setInfo(res.data.data);
            toast.success('Refund saved');
            onRefunded?.(res.data.data);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Refund failed. No money was moved.');
        } finally {
            setSaving(false);
        }
    };

    const inputCls = 'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-bold text-gray-900 outline-none focus:border-primary';

    return (
        <div className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <h3 className="border-b border-gray-100 pb-2 text-[11.5px] font-black uppercase tracking-widest text-gray-400">Refund</h3>
            {info.status === 'done' ? (
                <div className="space-y-1.5">
                    <Row label="Customer had paid" value={rupees(info.refund?.paidAmount)} />
                    <Row label="Refunded to customer wallet" value={rupees(info.refund?.amount)} />
                    <Row label="Taken back from tailor" value={rupees(info.refund?.tailorDeducted)} />
                    {info.refund?.reason && <p className="pt-1 text-xs text-gray-500">{info.refund.reason}</p>}
                </div>
            ) : info.paid <= 0 ? (
                <p className="text-xs font-medium text-gray-500">The customer had not paid anything, so there is nothing to refund.</p>
            ) : (
                <>
                    <p className="text-xs font-medium text-gray-600">
                        {info.workStarted
                            ? 'Work had already started. Decide how much the customer gets back.'
                            : 'Work had not started, so a full refund is suggested.'}
                    </p>
                    <Row label="Customer paid" value={rupees(info.paid)} />
                    <Row label="Credited to tailor" value={rupees(info.tailorCredited)} />
                    <div className="grid grid-cols-2 gap-3">
                        <label className="text-xs font-medium text-gray-500">
                            Refund to customer (₹)
                            <input type="number" min="0" max={info.paid} step="1" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} />
                        </label>
                        <label className="text-xs font-medium text-gray-500">
                            Take back from tailor (₹)
                            <input type="number" min="0" max={info.tailorCredited} step="1" value={tailorDeduction} onChange={(e) => setTailorDeduction(e.target.value)} className={inputCls} />
                        </label>
                    </div>
                    <label className="block text-xs font-medium text-gray-500">
                        Reason (optional)
                        <input type="text" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} />
                    </label>
                    {!valid && <p className="text-xs font-medium text-red-600">Enter whole amounts up to {rupees(info.paid)} for the customer and {rupees(info.tailorCredited)} for the tailor.</p>}
                    <button
                        type="button"
                        onClick={submit}
                        disabled={!valid || saving}
                        className="w-full rounded-lg bg-primary px-3 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                    >
                        {saving ? 'Saving…' : 'Confirm refund'}
                    </button>
                </>
            )}
        </div>
    );
};

export default OrderRefundPanel;
