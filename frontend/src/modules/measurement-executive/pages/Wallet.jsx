import React, { useCallback, useEffect, useState } from 'react';
import PullToRefresh from 'react-simple-pull-to-refresh';
import { toast } from 'react-hot-toast';
import {
    Wallet, ChevronRight, Smartphone, Building2, QrCode, UploadCloud, ArrowDownLeft, ArrowUpRight, ReceiptText,
} from 'lucide-react';
import api from '../../../utils/api';
import useMeasurementStore from '../store/measurementExecutiveStore';
import { PageHeader, Screen, Card, Pill, Loading, Sheet, PrimaryButton, Field, inputClass, EmptyState } from '../components/ui';
import { money, formatDate } from '../utils/format';

const payoutTone = (status) => {
    if (!status || status === 'paid' || status === 'approved') return { label: 'Successful', tone: 'green' };
    if (status === 'pending') return { label: 'Processing', tone: 'amber' };
    return { label: 'Rejected', tone: 'red' };
};

const TxnRow = ({ txn }) => {
    const credit = txn.type === 'credit';
    const status = txn.withdrawalRequest?.status;
    const meta = payoutTone(status);
    return (
        <div className="flex items-center gap-3 py-3">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${credit ? 'bg-emerald-50 text-emerald-600' : 'bg-[#EEE2F6] text-[#6A2A8C]'}`}>
                {credit ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
            </span>
            <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">
                    {txn.order?.orderId ? `Order #${txn.order.orderId}` : txn.category === 'withdrawal' ? 'Payout' : txn.description || 'Transaction'}
                </p>
                <p className="text-[13px] text-gray-500">{formatDate(txn.createdAt)}</p>
                {txn.withdrawalRequest?.proofOfPayment && (
                    <a href={txn.withdrawalRequest.proofOfPayment} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#6A2A8C]">
                        <ReceiptText size={12} /> Receipt
                    </a>
                )}
            </div>
            <div className="text-right">
                <p className={`text-[15.5px] font-bold ${credit ? 'text-emerald-600' : 'text-[#1E1529]'}`}>{credit ? '+' : '−'}{money(txn.amount)}</p>
                {!credit && <Pill tone={meta.tone} className="mt-1 !px-2 !py-0.5 !text-[12px]">{meta.label}</Pill>}
            </div>
        </div>
    );
};

const MEWallet = () => {
    const { stats, profile, fetchDashboard } = useMeasurementStore();
    const [wallet, setWallet] = useState(null);
    const [allOpen, setAllOpen] = useState(false);
    const [allTxns, setAllTxns] = useState(null);

    const [withdrawOpen, setWithdrawOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState('upi');
    const [upiId, setUpiId] = useState('');
    const [bank, setBank] = useState({ accountName: '', accountNumber: '', ifscCode: '', bankName: '' });
    const [qrFile, setQrFile] = useState(null);

    const load = useCallback(async () => {
        try {
            const res = await api.get('/wallet/dashboard');
            if (res.data.success) setWallet(res.data.data);
        } catch (error) {
            if (error?.name === 'CanceledError') return;
            toast.error('Failed to load wallet');
            setWallet((w) => w || { balance: 0, recentTransactions: [] });
        }
    }, []);

    useEffect(() => {
        load();
        fetchDashboard();
    }, [load, fetchDashboard]);

    // Pre-fill with the payout account saved in Profile → Bank Account Details
    const openWithdraw = () => {
        const saved = profile?.bankDetails || {};
        if (saved.upiId && !upiId) setUpiId(saved.upiId);
        if (saved.accountNumber && !bank.accountNumber) {
            setBank({
                accountName: saved.accountName || '',
                accountNumber: saved.accountNumber || '',
                ifscCode: saved.ifscCode || '',
                bankName: saved.bankName || '',
            });
        }
        if (!saved.upiId && saved.accountNumber) setMethod('bank_transfer');
        setWithdrawOpen(true);
    };

    const openAll = async () => {
        setAllOpen(true);
        try {
            const res = await api.get('/wallet/transactions');
            setAllTxns(res.data?.data || []);
        } catch {
            toast.error('Failed to load transactions');
            setAllTxns([]);
        }
    };

    const balance = wallet?.balance || 0;
    const payouts = (wallet?.recentTransactions || []).filter((t) => t.type !== 'credit');

    const handleWithdraw = async () => {
        const value = parseFloat(amount);
        if (!value || value < 50) return toast.error('Minimum withdrawal amount is ₹50');
        if (value > balance) return toast.error('Insufficient balance');
        if (method === 'upi' && !upiId.includes('@')) return toast.error('Please enter a valid UPI ID');
        if (method === 'bank_transfer' && Object.values(bank).some((v) => !v.trim())) return toast.error('Please fill all bank details');
        if (method === 'qr_code' && !qrFile) return toast.error('Please upload a QR code image');

        setSubmitting(true);
        try {
            let qrUrl = '';
            if (method === 'qr_code') {
                const fd = new FormData();
                fd.append('image', qrFile);
                const up = await api.post('/upload/public', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
                if (!up.data.success) throw new Error('QR upload failed');
                qrUrl = up.data.data;
            }
            const res = await api.post('/wallet/withdraw', {
                amount: value,
                method,
                bankDetails: method === 'upi' ? { upiId } : method === 'bank_transfer' ? { ...bank } : { qrCodeImage: qrUrl },
            });
            if (res.data.success) {
                toast.success('Withdrawal request submitted');
                setWithdrawOpen(false);
                setAmount('');
                setUpiId('');
                setBank({ accountName: '', accountNumber: '', ifscCode: '', bankName: '' });
                setQrFile(null);
                load();
            }
        } catch (error) {
            toast.error(error.response?.data?.message || error.message || 'Withdrawal request failed');
        } finally {
            setSubmitting(false);
        }
    };

    if (!wallet) return <Loading label="Loading wallet…" />;

    const summary = [
        { label: 'This Week', value: stats?.weekEarnings },
        { label: 'This Month', value: stats?.monthEarnings },
        { label: 'Total Earnings', value: stats?.totalEarnings ?? wallet.totalEarned },
    ];

    return (
        <PullToRefresh onRefresh={async () => { await Promise.all([load(), fetchDashboard()]); }}>
            <Screen>
                <PageHeader title="Earnings & Wallet" backTo="/executive/dashboard" />
                <div className="space-y-4 px-4">
                    {/* Balance */}
                    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#7B35A0] to-[#5A1F78] p-5 text-white shadow-[0_14px_30px_-14px_rgba(90,31,120,0.8)]">
                        <div className="flex items-start justify-between">
                            <p className="text-[14.5px] text-white/85">Available Balance</p>
                            <Wallet size={26} strokeWidth={1.7} className="text-white/90" />
                        </div>
                        <div className="mt-2 flex items-end justify-between gap-3">
                            <p className="text-[34px] font-bold leading-none tracking-tight">{money(balance)}</p>
                            <button
                                type="button"
                                onClick={openWithdraw}
                                className="rounded-lg bg-white px-4 py-2 text-[14.5px] font-semibold text-[#6A2A8C] shadow-sm active:scale-95"
                            >
                                Withdraw
                            </button>
                        </div>
                        {wallet.pendingWithdrawals > 0 && (
                            <p className="mt-3 text-[13px] text-white/75">{money(wallet.pendingWithdrawals)} withdrawal in process</p>
                        )}
                    </div>

                    {/* Earnings summary */}
                    <Card className="divide-y divide-[#F3ECF7] px-4">
                        {summary.map((s) => (
                            <button key={s.label} type="button" onClick={openAll} className="flex w-full items-center gap-2 py-3.5 text-left">
                                <ChevronRight size={16} className="text-[#6A2A8C]" />
                                <span className="flex-1 text-[15px]">{s.label}</span>
                                <span className="text-[16.5px] font-bold">{money(s.value)}</span>
                            </button>
                        ))}
                    </Card>

                    {/* Payouts */}
                    <div>
                        <div className="mb-1 flex items-center justify-between">
                            <h3 className="text-[16.5px] font-bold">Recent Payouts</h3>
                            <button type="button" onClick={openAll} className="text-[14px] font-semibold text-[#6A2A8C]">View all</button>
                        </div>
                        {payouts.length === 0 ? (
                            <EmptyState icon={ReceiptText} title="No payouts yet" subtitle="Withdraw your balance to see payouts here." />
                        ) : (
                            <Card className="divide-y divide-[#F3ECF7] px-4">
                                {payouts.map((t) => {
                                    const meta = payoutTone(t.withdrawalRequest?.status);
                                    return (
                                        <div key={t._id} className="flex items-center gap-4 py-3">
                                            <span className="w-16 text-[15.5px] font-bold">{money(t.amount)}</span>
                                            <span className="flex-1 text-[14px] text-gray-500">{formatDate(t.createdAt)}</span>
                                            <Pill tone={meta.tone}>{meta.label}</Pill>
                                        </div>
                                    );
                                })}
                            </Card>
                        )}
                    </div>
                </div>
            </Screen>

            {/* All transactions */}
            <Sheet open={allOpen} onClose={() => setAllOpen(false)} icon={ReceiptText} title="All Transactions" subtitle="Earnings and payouts">
                {!allTxns ? (
                    <Loading label="Loading…" />
                ) : allTxns.length === 0 ? (
                    <p className="py-8 text-center text-sm text-gray-500">No transactions yet.</p>
                ) : (
                    <div className="divide-y divide-[#F3ECF7]">
                        {allTxns.map((t) => <TxnRow key={t._id} txn={t} />)}
                    </div>
                )}
            </Sheet>

            {/* Withdraw */}
            <Sheet
                open={withdrawOpen}
                onClose={() => !submitting && setWithdrawOpen(false)}
                icon={Wallet}
                title="Withdraw Money"
                subtitle={`Available balance ${money(balance)}`}
                footer={
                    <PrimaryButton loading={submitting} onClick={handleWithdraw} disabled={!amount}>
                        {amount ? `Withdraw ${money(amount)}` : 'Request Withdrawal'}
                    </PrimaryButton>
                }
            >
                <div className="space-y-5">
                    {/* Amount */}
                    <div className="rounded-3xl bg-[#F6F2F9] px-4 pb-4 pt-5 text-center">
                        <p className="text-[13.5px] font-semibold text-[#8A7B97]">Enter amount</p>
                        <div className="mt-1 flex items-center justify-center gap-1">
                            <span className="text-[32px] font-bold text-[#A79BB2]">₹</span>
                            <input
                                type="number"
                                inputMode="decimal"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                placeholder="0"
                                aria-label="Withdrawal amount"
                                style={{ width: `${Math.max(String(amount || '0').length, 1) + 1}ch` }}
                                className="min-w-[2ch] max-w-[9ch] bg-transparent text-center text-[38px] font-bold text-[#1E1529] outline-none placeholder:text-[#CFC4D8] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            />
                        </div>
                        <div className="mt-3 flex justify-center gap-2">
                            {[500, 1000, 2000].filter((v) => v <= balance).map((v) => (
                                <button
                                    key={v}
                                    type="button"
                                    onClick={() => setAmount(String(v))}
                                    className={`rounded-full px-3 py-1.5 text-[13.5px] font-semibold ${Number(amount) === v ? 'bg-[#6A2A8C] text-white' : 'bg-white text-[#4B3A57] ring-1 ring-[#E6DAEE]'}`}
                                >
                                    {money(v)}
                                </button>
                            ))}
                            <button
                                type="button"
                                onClick={() => setAmount(String(balance))}
                                className={`rounded-full px-3 py-1.5 text-[13.5px] font-semibold ${Number(amount) === balance && balance > 0 ? 'bg-[#6A2A8C] text-white' : 'bg-white text-[#6A2A8C] ring-1 ring-[#E6DAEE]'}`}
                            >
                                Max
                            </button>
                        </div>
                        <p className="mt-2.5 text-[12.5px] text-[#A79BB2]">Minimum withdrawal ₹50</p>
                    </div>

                    <div>
                        <span className="mb-2 block text-[14.5px] font-semibold text-[#2E2238]">Send to</span>
                        <div className="grid grid-cols-3 gap-2">
                            {[
                                { id: 'upi', label: 'UPI ID', icon: Smartphone },
                                { id: 'bank_transfer', label: 'Bank A/C', icon: Building2 },
                                { id: 'qr_code', label: 'QR Image', icon: QrCode },
                            ].map((m) => (
                                <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => setMethod(m.id)}
                                    className={`flex flex-col items-center gap-1.5 rounded-2xl py-3.5 text-[13.5px] font-semibold transition-colors ${method === m.id ? 'bg-[#F3E9F9] text-[#6A2A8C] ring-2 ring-[#6A2A8C]' : 'bg-[#F6F2F9] text-[#6F6279]'}`}
                                >
                                    <m.icon size={19} /> {m.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {method === 'upi' && (
                        <Field label="UPI ID" hint="Money goes to any UPI app linked to this ID">
                            <input value={upiId} onChange={(e) => setUpiId(e.target.value.trim())} placeholder="yourname@upi" autoCapitalize="none" className={inputClass} />
                        </Field>
                    )}
                    {method === 'bank_transfer' && (
                        <div className="space-y-4">
                            <Field label="Account holder name"><input value={bank.accountName} onChange={(e) => setBank({ ...bank, accountName: e.target.value })} placeholder="Full name" className={inputClass} /></Field>
                            <Field label="Bank name"><input value={bank.bankName} onChange={(e) => setBank({ ...bank, bankName: e.target.value })} placeholder="e.g. HDFC Bank" className={inputClass} /></Field>
                            <Field label="Account number"><input value={bank.accountNumber} onChange={(e) => setBank({ ...bank, accountNumber: e.target.value.replace(/\D/g, '') })} inputMode="numeric" placeholder="0000 0000 0000" className={`${inputClass} tracking-wider`} /></Field>
                            <Field label="IFSC code"><input value={bank.ifscCode} onChange={(e) => setBank({ ...bank, ifscCode: e.target.value.toUpperCase().trim() })} maxLength={11} placeholder="HDFC0001234" className={`${inputClass} uppercase tracking-wider`} /></Field>
                        </div>
                    )}
                    {method === 'qr_code' && (
                        <label className="relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-[#D9C4E6] bg-[#F6F2F9] py-7">
                            <input type="file" accept="image/*" onChange={(e) => setQrFile(e.target.files?.[0] || null)} className="absolute inset-0 opacity-0" />
                            {qrFile ? (
                                <img src={URL.createObjectURL(qrFile)} alt="QR preview" className="h-32 w-32 rounded-lg object-cover" />
                            ) : (
                                <>
                                    <UploadCloud size={26} className="text-[#6A2A8C]" />
                                    <span className="text-[13.5px] font-semibold text-gray-500">Tap to upload QR image</span>
                                </>
                            )}
                        </label>
                    )}
                    <p className="text-center text-[12.5px] text-gray-400">Money is sent to your selected method after admin review.</p>
                </div>
            </Sheet>
        </PullToRefresh>
    );
};

export default MEWallet;
