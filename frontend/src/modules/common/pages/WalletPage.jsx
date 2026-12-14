import React, { useCallback, useEffect, useState } from 'react';
import PullToRefresh from 'react-simple-pull-to-refresh';
import { toast } from 'react-hot-toast';
import {
    Wallet, IndianRupee, Clock, History, Banknote, ChevronRight, ArrowDownLeft, ArrowUpRight,
    Smartphone, Building2, QrCode, UploadCloud, ReceiptText, Plus, ShieldCheck,
} from 'lucide-react';
import api from '../../../utils/api';
import useAuthStore from '../../../store/authStore';
import useBrandingStore from '../../../store/brandingStore';
import { createRazorpayInstance, resolveRazorpayKey } from '../../../utils/razorpay';
import { PageHeader, Screen, Card, Loading, Sheet, PrimaryButton, Field, inputClass, Pill, EmptyState } from '../../../shared/components/PartnerUI';

const money = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const formatDate = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const payoutMeta = (status) => {
    if (!status || status === 'paid' || status === 'approved' || status === 'completed') return { label: 'Successful', tone: 'green' };
    if (status === 'pending') return { label: 'Processing', tone: 'amber' };
    return { label: 'Rejected', tone: 'red' };
};

const TxnRow = ({ txn }) => {
    const credit = txn.type === 'credit';
    const meta = payoutMeta(txn.withdrawalRequest?.status);
    return (
        <div className="flex items-center gap-3 py-3">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${credit ? 'bg-emerald-50 text-emerald-600' : 'bg-[#EEE2F6] text-[#6A2A8C]'}`}>
                {credit ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
            </span>
            <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">
                    {txn.order?.orderId ? `Order #${txn.order.orderId}` : txn.category === 'withdrawal' ? 'Payout' : txn.category === 'wallet_topup' ? 'Added to wallet' : txn.description || 'Transaction'}
                </p>
                <p className="text-[13px] text-gray-500">{formatDate(txn.createdAt)}</p>
            </div>
            <div className="text-right">
                <p className={`text-[15.5px] font-bold ${credit ? 'text-emerald-600' : 'text-[#1E1529]'}`}>{credit ? '+' : '−'}{money(txn.amount)}</p>
                {!credit && txn.category === 'withdrawal' && <Pill tone={meta.tone} className="mt-1 !px-2 !py-0.5 !text-[12px]">{meta.label}</Pill>}
            </div>
        </div>
    );
};

// eslint-disable-next-line no-unused-vars
const Row = ({ icon: Icon, label, value, onClick }) => (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 py-3.5 text-left">
        <Icon size={18} className="shrink-0 text-[#6A2A8C]" />
        <span className="flex-1 text-[15px]">{label}</span>
        {value !== undefined && <span className="text-[15.5px] font-bold">{value}</span>}
        <ChevronRight size={17} className="shrink-0 text-gray-400" />
    </button>
);

const emptyBank = { accountName: '', accountNumber: '', ifscCode: '', bankName: '' };
const TOPUP_MIN = 10;
const TOPUP_MAX = 50000;
const TOPUP_CHIPS = [100, 500, 1000, 2000];

const WalletPage = () => {
    const [wallet, setWallet] = useState(null);
    const [sheet, setSheet] = useState(null); // topup | withdraw | history | payouts
    const [topupAmount, setTopupAmount] = useState('');
    const [paying, setPaying] = useState(false);
    const user = useAuthStore((st) => st.user);
    const appName = useBrandingStore((st) => st.appName);
    const [allTxns, setAllTxns] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState('upi');
    const [upiId, setUpiId] = useState('');
    const [bank, setBank] = useState(emptyBank);
    const [qrFile, setQrFile] = useState(null);

    const load = useCallback(async () => {
        try {
            const res = await api.get('/wallet/dashboard');
            if (res.data?.success) setWallet(res.data.data);
        } catch (error) {
            if (error?.name === 'CanceledError') return;
            toast.error('Could not load wallet details');
            setWallet((w) => w || { balance: 0, recentTransactions: [] });
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const openHistory = async () => {
        setSheet('history');
        setAllTxns(null);
        try {
            const res = await api.get('/wallet/transactions');
            setAllTxns(res.data?.data || []);
        } catch {
            setAllTxns([]);
        }
    };

    const balance = wallet?.balance || 0;

    const handleWithdraw = async () => {
        const value = parseFloat(amount);
        if (!value || value < 50) return toast.error('Minimum withdrawal amount is ₹50');
        if (value > balance) return toast.error('Insufficient balance');
        if (method === 'upi' && !upiId.includes('@')) return toast.error('Please enter a valid UPI ID');
        if (method === 'bank_transfer' && Object.values(bank).some((v) => !String(v).trim())) return toast.error('Please fill all bank details');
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
                setSheet(null);
                setAmount('');
                setQrFile(null);
                load();
            }
        } catch (error) {
            toast.error(error.response?.data?.message || error.message || 'Withdrawal request failed');
        } finally {
            setSubmitting(false);
        }
    };

    const handleTopup = async () => {
        const value = Math.round(Number(topupAmount));
        if (!value || value < TOPUP_MIN) return toast.error(`Minimum amount is ₹${TOPUP_MIN}`);
        if (value > TOPUP_MAX) return toast.error(`You can add up to ${money(TOPUP_MAX)} at a time`);
        setPaying(true);
        try {
            const res = await api.post('/wallet/topup/order', { amount: value });
            const order = res.data?.data;
            if (!order?.id) throw new Error('Could not start payment');
            const rzp = await createRazorpayInstance({
                key: resolveRazorpayKey(order),
                amount: order.amount,
                currency: order.currency || 'INR',
                order_id: order.id,
                name: appName || 'Sewzella',
                description: 'Add money to wallet',
                prefill: { name: user?.name || '', email: user?.email || '', contact: user?.phoneNumber || user?.phone || '' },
                theme: { color: '#843D9B' },
                modal: { ondismiss: () => setPaying(false) },
                handler: async (payment) => {
                    try {
                        const v = await api.post('/wallet/topup/verify', payment);
                        toast.success(`${money(v.data?.data?.amount ?? value)} added to your wallet`);
                        setSheet(null);
                        setTopupAmount('');
                        load();
                    } catch (err) {
                        toast.error(err.response?.data?.message || 'Payment received but could not be confirmed. It will be added shortly.');
                    } finally {
                        setPaying(false);
                    }
                },
            });
            rzp.on?.('payment.failed', (r) => {
                toast.error(r?.error?.description || 'Payment failed. Please try again.');
                setPaying(false);
            });
            rzp.open();
        } catch (error) {
            toast.error(error.response?.data?.message || error.message || 'Could not start payment');
            setPaying(false);
        }
    };

    if (!wallet) return <Loading label="Loading wallet…" />;

    const recent = wallet.recentTransactions || [];
    const payouts = recent.filter((t) => t.category === 'withdrawal');

    return (
        <PullToRefresh onRefresh={load}>
            <Screen>
                <PageHeader title="Wallet" />
                <div className="space-y-4 px-4">
                    {/* Balance */}
                    <div className="rounded-2xl bg-gradient-to-br from-[#7B35A0] to-[#5A1F78] p-5 text-white shadow-[0_14px_30px_-14px_rgba(90,31,120,0.8)]">
                        <div className="flex items-center gap-3">
                            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15"><Wallet size={22} /></span>
                            <div>
                                <p className="text-[14px] text-white/80">Available Balance</p>
                                <p className="text-[30px] font-bold leading-none tracking-tight">{money(balance)}</p>
                            </div>
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-2.5">
                            <button
                                type="button"
                                onClick={() => setSheet('topup')}
                                className="flex items-center justify-center gap-1.5 rounded-xl bg-white py-2.5 text-[15px] font-semibold text-[#6A2A8C] active:scale-[0.98]"
                            >
                                <Plus size={17} strokeWidth={2.5} /> Add Money
                            </button>
                            <button
                                type="button"
                                onClick={() => setSheet('withdraw')}
                                className="rounded-xl bg-white/15 py-2.5 text-[15px] font-semibold text-white ring-1 ring-white/30 active:scale-[0.98]"
                            >
                                Withdraw
                            </button>
                        </div>
                        {wallet.pendingWithdrawals > 0 && (
                            <p className="mt-3 text-[13px] text-white/75">{money(wallet.pendingWithdrawals)} withdrawal in process</p>
                        )}
                    </div>

                    <Card className="divide-y divide-[#F3ECF7] px-4">
                        <Row icon={IndianRupee} label="Total Payouts" value={money(wallet.totalWithdrawn)} onClick={() => setSheet('payouts')} />
                        <Row icon={Clock} label="Pending Payout" value={money(wallet.pendingWithdrawals)} onClick={() => setSheet('payouts')} />
                    </Card>

                    <Card className="divide-y divide-[#F3ECF7] px-4">
                        <Row icon={History} label="Transaction History" onClick={openHistory} />
                        <Row icon={Banknote} label="Payouts" onClick={() => setSheet('payouts')} />
                    </Card>

                    {/* Recent */}
                    <div>
                        <div className="mb-1 flex items-center justify-between">
                            <h3 className="text-[16.5px] font-bold">Recent Activity</h3>
                            {recent.length > 0 && <button type="button" onClick={openHistory} className="text-[14px] font-semibold text-[#6A2A8C]">View all</button>}
                        </div>
                        {recent.length === 0 ? (
                            <EmptyState icon={ReceiptText} title="No transactions yet" subtitle="Money you add, refunds and rewards will show here." />
                        ) : (
                            <Card className="divide-y divide-[#F3ECF7] px-4">
                                {recent.slice(0, 5).map((t) => <TxnRow key={t._id} txn={t} />)}
                            </Card>
                        )}
                    </div>
                </div>
            </Screen>

            {/* Add money */}
            <Sheet
                open={sheet === 'topup'}
                onClose={() => !paying && setSheet(null)}
                icon={Plus}
                title="Add Money"
                subtitle={`Current balance ${money(balance)}`}
                footer={<PrimaryButton loading={paying} onClick={handleTopup} disabled={!topupAmount}>{topupAmount ? `Add ${money(topupAmount)}` : 'Enter amount'}</PrimaryButton>}
            >
                <div className="space-y-5">
                    <div className="rounded-3xl bg-[#F6F2F9] px-4 pb-4 pt-5 text-center">
                        <p className="text-[13.5px] font-semibold text-[#8A7B97]">Enter amount</p>
                        <div className="mt-1 flex items-center justify-center gap-1">
                            <span className="text-[32px] font-bold text-[#A79BB2]">₹</span>
                            <input
                                type="number"
                                inputMode="numeric"
                                value={topupAmount}
                                onChange={(e) => setTopupAmount(e.target.value.replace(/\D/g, '').slice(0, 5))}
                                placeholder="0"
                                aria-label="Amount to add"
                                style={{ width: `${Math.max(String(topupAmount || '0').length, 1) + 1}ch` }}
                                className="min-w-[2ch] max-w-[9ch] bg-transparent text-center text-[38px] font-bold text-[#1E1529] outline-none placeholder:text-[#CFC4D8] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            />
                        </div>
                        <div className="mt-3 flex flex-wrap justify-center gap-2">
                            {TOPUP_CHIPS.map((v) => (
                                <button key={v} type="button" onClick={() => setTopupAmount(String(v))} className={`rounded-full px-3 py-1.5 text-[13.5px] font-semibold ${Number(topupAmount) === v ? 'bg-[#6A2A8C] text-white' : 'bg-white text-[#4B3A57] ring-1 ring-[#E6DAEE]'}`}>+{money(v)}</button>
                            ))}
                        </div>
                        <p className="mt-2.5 text-[12.5px] text-[#A79BB2]">Min {money(TOPUP_MIN)} · Max {money(TOPUP_MAX)}</p>
                    </div>
                    <p className="flex items-center justify-center gap-1.5 text-center text-[12.5px] text-gray-500">
                        <ShieldCheck size={15} className="text-emerald-600" /> Secure payment via UPI, cards or net banking
                    </p>
                </div>
            </Sheet>

            {/* Withdraw */}
            <Sheet
                open={sheet === 'withdraw'}
                onClose={() => !submitting && setSheet(null)}
                icon={Wallet}
                title="Withdraw Money"
                subtitle={`Available balance ${money(balance)}`}
                footer={<PrimaryButton loading={submitting} onClick={handleWithdraw} disabled={!amount}>{amount ? `Withdraw ${money(amount)}` : 'Request Withdrawal'}</PrimaryButton>}
            >
                <div className="space-y-5">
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
                            {[500, 1000].filter((v) => v <= balance).map((v) => (
                                <button key={v} type="button" onClick={() => setAmount(String(v))} className={`rounded-full px-3 py-1.5 text-[13.5px] font-semibold ${Number(amount) === v ? 'bg-[#6A2A8C] text-white' : 'bg-white text-[#4B3A57] ring-1 ring-[#E6DAEE]'}`}>{money(v)}</button>
                            ))}
                            <button type="button" onClick={() => setAmount(String(balance))} className="rounded-full bg-white px-3 py-1.5 text-[13.5px] font-semibold text-[#6A2A8C] ring-1 ring-[#E6DAEE]">Max</button>
                        </div>
                        <p className="mt-2.5 text-[12.5px] text-[#A79BB2]">Minimum withdrawal ₹50</p>
                    </div>
                    <div>
                        <span className="mb-2 block text-[14.5px] font-semibold text-[#2E2238]">Send to</span>
                        <div className="grid grid-cols-3 gap-2">
                            {[{ id: 'upi', label: 'UPI ID', icon: Smartphone }, { id: 'bank_transfer', label: 'Bank A/C', icon: Building2 }, { id: 'qr_code', label: 'QR Image', icon: QrCode }].map((m) => (
                                <button key={m.id} type="button" onClick={() => setMethod(m.id)} className={`flex flex-col items-center gap-1.5 rounded-2xl py-3.5 text-[13.5px] font-semibold ${method === m.id ? 'bg-[#F3E9F9] text-[#6A2A8C] ring-2 ring-[#6A2A8C]' : 'bg-[#F6F2F9] text-[#6F6279]'}`}>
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
                            {qrFile ? <img src={URL.createObjectURL(qrFile)} alt="QR preview" className="h-32 w-32 rounded-lg object-cover" /> : (
                                <><UploadCloud size={26} className="text-[#6A2A8C]" /><span className="text-[13.5px] font-semibold text-gray-500">Tap to upload QR image</span></>
                            )}
                        </label>
                    )}
                    <p className="text-center text-[12.5px] text-gray-400">Money is sent to your selected method after admin review.</p>
                </div>
            </Sheet>

            {/* Transactions */}
            <Sheet open={sheet === 'history'} onClose={() => setSheet(null)} icon={ReceiptText} title="Transaction History" subtitle="Credits and payouts">
                {!allTxns ? <Loading label="Loading…" /> : allTxns.length === 0 ? (
                    <p className="py-8 text-center text-sm text-gray-500">No transactions yet.</p>
                ) : (
                    <div className="divide-y divide-[#F3ECF7]">{allTxns.map((t) => <TxnRow key={t._id} txn={t} />)}</div>
                )}
            </Sheet>

            {/* Payouts */}
            <Sheet open={sheet === 'payouts'} onClose={() => setSheet(null)} icon={Banknote} title="Payouts" subtitle="Withdrawals to your bank / UPI">
                {payouts.length === 0 ? (
                    <EmptyState icon={Banknote} title="No payouts yet" subtitle="Withdraw your balance to see payouts here." />
                ) : (
                    <div className="divide-y divide-[#F3ECF7]">
                        {payouts.map((t) => {
                            const meta = payoutMeta(t.withdrawalRequest?.status);
                            return (
                                <div key={t._id} className="flex items-center gap-4 py-3">
                                    <span className="w-20 text-[15.5px] font-bold">{money(t.amount)}</span>
                                    <span className="flex-1 text-[14px] text-gray-500">{formatDate(t.createdAt)}</span>
                                    <Pill tone={meta.tone}>{meta.label}</Pill>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Sheet>
        </PullToRefresh>
    );
};

export default WalletPage;
