import React, { useState } from 'react';
import { Wallet } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../../utils/api';

const rs = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;
const input = 'w-full p-3 bg-white border border-gray-200 rounded-xl text-xs font-bold outline-none focus:border-primary';

/** Paid / balance for one bulk order, plus recording cash payments and refunding a cancelled order. */
const BulkOrderMoney = ({ order, onUpdated }) => {
    const [amount, setAmount] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);

    const money = order.money;
    if (!money?.total) return null;

    const cancelled = ['cancelled', 'rejected'].includes(order.status);
    const canRecord = !cancelled && money.balance > 0;
    const max = money.refundPending ? money.paid : money.balance;

    const submit = async (e) => {
        e.preventDefault();
        const value = Number(amount);
        if (amount === '' || !(value >= 0) || value > max || (!money.refundPending && value === 0)) {
            toast.error(`Enter an amount up to ${rs(max)}`);
            return;
        }
        const question = money.refundPending
            ? `Refund ${rs(value)} of ${rs(money.paid)} to the customer's wallet? This can be done only once.`
            : `Record ${rs(value)} as received for ${order.orderId}?`;
        if (!window.confirm(question)) return;

        setBusy(true);
        try {
            const res = money.refundPending
                ? await api.post(`/bulk-orders/${order._id}/refund`, { amount: value, reason: note })
                : await api.post(`/bulk-orders/${order._id}/payments`, { amount: value, note, paidBefore: money.paid });
            toast.success(money.refundPending ? 'Refund saved' : 'Payment recorded');
            setAmount('');
            setNote('');
            onUpdated(res.data.data);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not save. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="bg-emerald-50/40 border border-emerald-100 p-6 rounded-[2rem] space-y-4">
            <div className="flex items-center gap-2 text-emerald-700">
                <Wallet size={18} strokeWidth={3} />
                <h3 className="text-sm font-black uppercase tracking-widest">Payments</h3>
            </div>

            <div className="grid grid-cols-3 gap-3">
                {[['Total', money.total], ['Paid', money.paid], ['Balance', money.balance]].map(([label, value]) => (
                    <div key={label}>
                        <p className="text-[10.5px] text-gray-500 font-bold uppercase">{label}</p>
                        <p className="text-sm font-black text-gray-900">{rs(value)}</p>
                    </div>
                ))}
            </div>

            {order.payments?.length > 0 && (
                <ul className="space-y-1">
                    {order.payments.map((p, i) => (
                        <li key={p._id || i} className="flex justify-between gap-3 text-[11.5px] font-medium text-gray-600">
                            <span>
                                {new Date(p.at).toLocaleDateString()} · {p.method === 'offline' ? 'Cash / bank' : 'Online'}{p.note ? ` · ${p.note}` : ''}
                            </span>
                            <span className="font-black text-gray-800">{rs(p.amount)}</span>
                        </li>
                    ))}
                </ul>
            )}

            {order.refund?.at && (
                <p className="text-xs font-bold text-gray-700">
                    {order.refund.amount > 0 ? `${rs(order.refund.amount)} refunded to the customer's wallet.` : 'Closed without a refund.'}
                </p>
            )}

            {(money.refundPending || canRecord) && (
                <form onSubmit={submit} className="space-y-2 border-t border-emerald-100 pt-4">
                    <p className="text-[11.5px] font-black uppercase text-gray-600">
                        {money.refundPending ? 'Refund to customer wallet' : 'Record cash / bank payment'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                        <input
                            type="number" min="0" max={max} step="any" aria-label="Amount in rupees" placeholder={`Up to ${rs(max)}`}
                            value={amount} onChange={(e) => setAmount(e.target.value)} className={input}
                        />
                        <input
                            type="text" aria-label="Note" placeholder={money.refundPending ? 'Reason' : 'Note, e.g. UTR number'}
                            value={note} onChange={(e) => setNote(e.target.value)} className={input}
                        />
                    </div>
                    <button type="submit" disabled={busy} className="w-full py-3 bg-emerald-600 text-white rounded-xl text-[11.5px] font-black uppercase tracking-widest disabled:opacity-60">
                        {busy ? 'Saving...' : money.refundPending ? 'Refund' : 'Record Payment'}
                    </button>
                </form>
            )}
        </div>
    );
};

export default BulkOrderMoney;
