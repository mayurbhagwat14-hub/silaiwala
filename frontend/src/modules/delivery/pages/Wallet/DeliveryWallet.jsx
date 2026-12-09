import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PullToRefresh from 'react-simple-pull-to-refresh';
import { toast } from 'react-hot-toast';
import {
    Wallet, CalendarRange, IndianRupee, Clock, History, Banknote, Landmark, ChevronRight, ArrowDownLeft, ArrowUpRight,
    Smartphone, Building2, QrCode, UploadCloud, ReceiptText, AlertCircle, Coins,
} from 'lucide-react';
import api from '../../../../utils/api';
import { resolveRazorpayKey, createRazorpayInstance } from '../../../../utils/razorpay';
import useOnlinePayment from '../../../../shared/hooks/useOnlinePayment';
import useBrandingStore from '../../../../store/brandingStore';
import deliveryService from '../../services/deliveryService';
import BankDetailsSheet from '../../components/BankDetailsSheet';
import { PageHeader, Card, Loading, Sheet, PrimaryButton, Field, inputClass, Pill, EmptyState } from '../../components/ui';
import { money, formatDate } from '../../utils/format';

const payoutMeta = (status) => {
    if (!status || status === 'paid' || status === 'approved') return { label: 'Successful', tone: 'green' };
    if (status === 'pending') return { label: 'Processing', tone: 'amber' };
    return { label: 'Rejected', tone: 'red' };
};

const TxnRow = ({ txn }) => {
    const credit = txn.type === 'credit';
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
            </div>
            <p className={`text-[15.5px] font-bold ${credit ? 'text-emerald-600' : ''}`}>{credit ? '+' : '−'}{money(txn.amount)}</p>
        </div>
    );
};

const Row = ({ icon: Icon, label, value, onClick }) => (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 py-3.5 text-left">
        <Icon size={18} className="shrink-0 text-[#6A2A8C]" />
        <span className="flex-1 text-[15px]">{label}</span>
        {value !== undefined && <span className="text-[15.5px] font-bold">{value}</span>}
        <ChevronRight size={17} className="shrink-0 text-gray-400" />
    </button>
);

const DeliveryWallet = () => {
    const navigate = useNavigate();
    const appName = useBrandingStore((s) => s.appName);
    const [wallet, setWallet] = useState(null);
    const [deposits, setDeposits] = useState([]);
    const [monthTotal, setMonthTotal] = useState(0);
    const [profile, setProfile] = useState(null);

    const [sheet, setSheet] = useState(null); // withdraw | history | payouts | deposit | bank
    const [allTxns, setAllTxns] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState('upi');
    const [upiId, setUpiId] = useState('');
    const [bank, setBank] = useState({ accountName: '', accountNumber: '', ifscCode: '', bankName: '' });
    const [qrFile, setQrFile] = useState(null);
    const onlinePayment = useOnlinePayment();
    const [depositAmount, setDepositAmount] = useState('');
    const [depositRemarks, setDepositRemarks] = useState('');

    const load = useCallback(async () => {
        const [w, d, i, p] = await Promise.allSettled([
            api.get('/wallet/dashboard'),
            api.get('/deliveries/cod-deposit/history'),
            deliveryService.getInsights(),
            deliveryService.getProfile(),
        ]);
        if (w.status === 'fulfilled' && w.value.data?.success) setWallet(w.value.data.data);
        else setWallet((cur) => cur || { balance: 0, recentTransactions: [] });
        if (d.status === 'fulfilled' && d.value.data?.success) setDeposits(d.value.data.data || []);
        if (i.status === 'fulfilled' && i.value?.success) setMonthTotal(i.value.data?.earnings?.monthTotal || 0);
        if (p.status === 'fulfilled' && p.value?.success) setProfile(p.value.data);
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

    const openWithdraw = () => {
        const saved = profile?.bankDetails || {};
        if (saved.upiId && !upiId) setUpiId(saved.upiId);
        if (saved.accountNumber && !bank.accountNumber) {
            setBank({ accountName: saved.accountName || '', accountNumber: saved.accountNumber, ifscCode: saved.ifscCode || '', bankName: saved.bankName || '' });
            if (!saved.upiId) setMethod('bank_transfer');
        }
        setSheet('withdraw');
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

    const handleDeposit = async () => {
        const value = parseFloat(depositAmount);
        if (!value || value <= 0) return toast.error('Please enter a valid amount');
        if (value > (wallet?.codWalletBalance || 0)) return toast.error('Amount exceeds your collected cash');
        setSubmitting(true);
        try {
            const orderRes = await api.post('/deliveries/cod-deposit/razorpay/create', { amount: value, remarks: depositRemarks });
            if (!orderRes.data.success) throw new Error('Could not start the payment');
            const rzp = await createRazorpayInstance({
                key: resolveRazorpayKey(orderRes.data.data),
                amount: orderRes.data.data.amount,
                currency: 'INR',
                name: appName,
                description: 'COD Cash Deposit',
                order_id: orderRes.data.data.id,
                handler: async (response) => {
                    try {
                        const verify = await api.post('/deliveries/cod-deposit/razorpay/verify', {
                            razorpay_order_id: response.razorpay_order_id,
                            razorpay_payment_id: response.razorpay_payment_id,
                            razorpay_signature: response.razorpay_signature,
                            depositId: orderRes.data.depositId,
                        });
                        if (verify.data.success) {
                            toast.success('Cash deposit successful');
                            setSheet(null);
                            setDepositAmount('');
                            setDepositRemarks('');
                            load();
                        }
                    } catch (err) {
                        toast.error(err.response?.data?.message || 'Payment verification failed');
                    }
                },
                theme: { color: '#6A2A8C' },
            });
            rzp.on('payment.failed', (r) => toast.error(r.error?.description || 'Payment failed'));
            rzp.open();
        } catch (error) {
            toast.error(error.response?.data?.message || error.message || 'Failed to start deposit');
        } finally {
            setSubmitting(false);
        }
    };

    if (!wallet) return <Loading label="Loading wallet…" />;

    const payouts = (wallet.recentTransactions || []).filter((t) => t.type !== 'credit');
    const bankSaved = profile?.bankDetails?.accountNumber;

    return (
        <PullToRefresh onRefresh={load}>
            <div className="min-h-[100dvh] bg-white pb-28">
                <PageHeader title="Wallet" backTo="/delivery/dashboard" />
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
                        <div className="mt-4 grid grid-cols-2 gap-2">
                            <button type="button" onClick={openWithdraw} className="rounded-xl bg-white py-2.5 text-[15px] font-semibold text-[#6A2A8C] active:scale-[0.98]">Withdraw</button>
                            <button type="button" onClick={() => setSheet('bank')} className="rounded-xl bg-white/15 py-2.5 text-[15px] font-semibold text-white ring-1 ring-white/30 active:scale-[0.98]">
                                {bankSaved ? 'Edit Bank' : 'Add Bank'}
                            </button>
                        </div>
                    </div>

                    <Card className="divide-y divide-[#F3ECF7] px-4">
                        <Row icon={CalendarRange} label="This Month Earnings" value={money(monthTotal)} onClick={() => navigate('/delivery/earnings')} />
                        <Row icon={IndianRupee} label="Total Earnings" value={money(wallet.totalEarned)} onClick={() => navigate('/delivery/earnings')} />
                        <Row icon={Clock} label="Pending Payout" value={money(wallet.pendingWithdrawals)} onClick={() => setSheet('payouts')} />
                    </Card>

                    <Card className="divide-y divide-[#F3ECF7] px-4">
                        <Row icon={History} label="Transaction History" onClick={openHistory} />
                        <Row icon={Banknote} label="Payouts" onClick={() => setSheet('payouts')} />
                        <Row icon={Landmark} label="Bank Account" value={bankSaved ? `••${String(bankSaved).slice(-4)}` : undefined} onClick={() => setSheet('bank')} />
                    </Card>

                    {/* COD cash */}
                    <Card className="p-4">
                        <div className="flex items-center justify-between">
                            <p className="flex items-center gap-2 text-[15.5px] font-bold"><Coins size={18} className="text-[#6A2A8C]" /> Cash Collected (COD)</p>
                            {wallet.cashBlocked && <Pill tone="red"><AlertCircle size={12} /> Limit reached</Pill>}
                        </div>
                        {wallet.cashBlocked && (
                            <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2.5 text-[13.5px] text-rose-700">
                                You've reached your cash limit. Deposit the collected cash to keep receiving tasks.
                            </p>
                        )}
                        <div className="mt-3 flex items-end justify-between rounded-xl bg-[#F6F2F9] px-3.5 py-3">
                            <div>
                                <p className="text-[13px] text-gray-500">To deposit</p>
                                <p className="text-[24px] font-bold">{money(wallet.codWalletBalance)}</p>
                            </div>
                            {onlinePayment && <button
                                type="button"
                                disabled={!wallet.codWalletBalance}
                                onClick={() => setSheet('deposit')}
                                className="rounded-xl bg-[#6A2A8C] px-4 py-2.5 text-[14.5px] font-semibold text-white disabled:opacity-40"
                            >
                                Deposit Cash
                            </button>}
                        </div>
                        {deposits.length > 0 && (
                            <div className="mt-3 divide-y divide-[#F3ECF7]">
                                {deposits.slice(0, 3).map((d) => (
                                    <div key={d._id || d.createdAt} className="flex items-center justify-between py-2.5 text-[14.5px]">
                                        <span>{money(d.amount)} <span className="text-gray-400">· {formatDate(d.createdAt)}</span></span>
                                        <Pill tone={d.status === 'approved' ? 'green' : d.status === 'rejected' ? 'red' : 'amber'}>{d.status}</Pill>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>
                </div>
            </div>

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
                                className="min-w-[2ch] max-w-[9ch] bg-transparent text-center text-[38px] font-bold outline-none placeholder:text-[#CFC4D8] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                            />
                        </div>
                        <div className="mt-3 flex justify-center gap-2">
                            {[500, 1000].filter((v) => v <= balance).map((v) => (
                                <button key={v} type="button" onClick={() => setAmount(String(v))} className={`rounded-full px-3 py-1.5 text-[13.5px] font-semibold ${Number(amount) === v ? 'bg-[#6A2A8C] text-white' : 'bg-white ring-1 ring-[#E6DAEE]'}`}>{money(v)}</button>
                            ))}
                            <button type="button" onClick={() => setAmount(String(balance))} className="rounded-full bg-white px-3 py-1.5 text-[13.5px] font-semibold text-[#6A2A8C] ring-1 ring-[#E6DAEE]">Max</button>
                        </div>
                        <p className="mt-2.5 text-[12.5px] text-[#A79BB2]">Minimum withdrawal ₹50</p>
                    </div>
                    <div>
                        <span className="mb-2 block text-[14.5px] font-semibold">Send to</span>
                        <div className="grid grid-cols-3 gap-2">
                            {[{ id: 'upi', label: 'UPI ID', icon: Smartphone }, { id: 'bank_transfer', label: 'Bank A/C', icon: Building2 }, { id: 'qr_code', label: 'QR Image', icon: QrCode }].map((m) => (
                                <button key={m.id} type="button" onClick={() => setMethod(m.id)} className={`flex flex-col items-center gap-1.5 rounded-2xl py-3.5 text-[13.5px] font-semibold ${method === m.id ? 'bg-[#F3E9F9] text-[#6A2A8C] ring-2 ring-[#6A2A8C]' : 'bg-[#F6F2F9] text-[#6F6279]'}`}>
                                    <m.icon size={19} /> {m.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    {method === 'upi' && (
                        <Field label="UPI ID"><input value={upiId} onChange={(e) => setUpiId(e.target.value.trim())} placeholder="yourname@upi" className={inputClass} /></Field>
                    )}
                    {method === 'bank_transfer' && (
                        <div className="space-y-4">
                            <Field label="Account holder name"><input value={bank.accountName} onChange={(e) => setBank({ ...bank, accountName: e.target.value })} className={inputClass} /></Field>
                            <Field label="Bank name"><input value={bank.bankName} onChange={(e) => setBank({ ...bank, bankName: e.target.value })} className={inputClass} /></Field>
                            <Field label="Account number"><input value={bank.accountNumber} onChange={(e) => setBank({ ...bank, accountNumber: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={inputClass} /></Field>
                            <Field label="IFSC code"><input value={bank.ifscCode} onChange={(e) => setBank({ ...bank, ifscCode: e.target.value.toUpperCase().trim() })} maxLength={11} className={`${inputClass} uppercase`} /></Field>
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
                </div>
            </Sheet>

            {/* Deposit COD */}
            <Sheet
                open={sheet === 'deposit'}
                onClose={() => !submitting && setSheet(null)}
                icon={Coins}
                title="Deposit Cash"
                subtitle={`Collected cash ${money(wallet.codWalletBalance)}`}
                footer={<PrimaryButton loading={submitting} onClick={handleDeposit} disabled={!depositAmount}>Pay {depositAmount ? money(depositAmount) : ''} Online</PrimaryButton>}
            >
                <div className="space-y-4">
                    <Field label="Amount (₹)" hint="Pay online with UPI / card — it clears your cash dues instantly">
                        <div className="flex gap-2">
                            <input type="number" inputMode="decimal" value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} placeholder="0" className={inputClass} />
                            <button type="button" onClick={() => setDepositAmount(String(wallet.codWalletBalance || 0))} className="shrink-0 rounded-2xl bg-[#F6F2F9] px-4 text-[14.5px] font-semibold text-[#6A2A8C]">Full</button>
                        </div>
                    </Field>
                    <Field label="Remarks" optional>
                        <input value={depositRemarks} onChange={(e) => setDepositRemarks(e.target.value)} placeholder="e.g. Cash from 3 orders" className={inputClass} />
                    </Field>
                </div>
            </Sheet>

            {/* Transactions */}
            <Sheet open={sheet === 'history'} onClose={() => setSheet(null)} icon={ReceiptText} title="Transaction History" subtitle="Earnings and payouts">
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

            <BankDetailsSheet open={sheet === 'bank'} onClose={() => setSheet(null)} bankDetails={profile?.bankDetails} onSaved={(p) => p && setProfile(p)} />
        </PullToRefresh>
    );
};

export default DeliveryWallet;
