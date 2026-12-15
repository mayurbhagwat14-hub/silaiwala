import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { resolveRazorpayKey, createRazorpayInstance } from '../../../utils/razorpay';
import useOnlinePayment from '../../../shared/hooks/useOnlinePayment';
import { CreditCard, Zap, Calendar, AlertTriangle, Star, ArrowLeft, Check, Package, Percent, Receipt, Clock } from 'lucide-react';
import api from '../services/api';
import toast from 'react-hot-toast';
import useBrandingStore from '../../../store/brandingStore';
import { useTailorAuth } from '../context/AuthContext';
import { Sheet } from '../../../shared/components/PartnerUI';
import { safeBack } from '../../../utils/navigation';

// Light, brand-consistent look per plan theme (content and actions are the same for every theme)
const PLAN_STYLES = {
    elite: {
        card: 'border-amber-200', ring: 'ring-2 ring-amber-400/60', badge: 'bg-amber-100 text-amber-800', badgeText: 'Best Value',
        accent: 'text-amber-700', box: 'bg-amber-50 border-amber-100', boxLabel: 'text-amber-700',
        button: 'bg-amber-500 text-white hover:bg-amber-600 shadow-md shadow-amber-500/20', current: 'bg-amber-100 text-amber-700',
        cta: 'Upgrade Now', Icon: Star, iconClass: 'text-amber-500',
    },
    premium: {
        card: 'border-[#E5D3F0]', ring: 'ring-2 ring-[#843D9B]/40', badge: 'bg-[#843D9B] text-white', badgeText: 'Popular',
        accent: 'text-[#843D9B]', box: 'bg-[#F5EDFA] border-[#E5D3F0]', boxLabel: 'text-[#843D9B]',
        button: 'bg-[#843D9B] text-white hover:bg-[#6B2F7E] shadow-md shadow-[#843D9B]/20', current: 'bg-[#F5EDFA] text-[#843D9B]',
        cta: 'Select Plan', Icon: Zap, iconClass: 'text-[#843D9B]',
    },
    basic: {
        card: 'border-gray-100', ring: 'ring-2 ring-gray-300', badge: 'bg-gray-100 text-gray-700', badgeText: null,
        accent: 'text-gray-500', box: 'bg-gray-50 border-gray-100', boxLabel: 'text-gray-500',
        button: 'bg-gray-900 text-white hover:bg-black', current: 'bg-gray-100 text-gray-500',
        cta: 'Select Plan', Icon: null, iconClass: '',
    },
};

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const orderLimitText = (max) => (max === undefined || max === null || max === -1 ? 'Unlimited orders' : `${max} orders / month`);

const Subscription = () => {
    const navigate = useNavigate();
    const { user } = useTailorAuth();
    const appName = useBrandingStore((s) => s.appName);
    const onlinePayment = useOnlinePayment();

    const [plans, setPlans] = useState([]);
    const [myPlan, setMyPlan] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSubEnabled, setIsSubEnabled] = useState(true);
    const [busyPlanId, setBusyPlanId] = useState(null);
    const [confirmPlan, setConfirmPlan] = useState(null); // plan waiting for "switch plan?" confirmation

    const loadMyPlan = useCallback(async () => {
        const res = await api.get('/subscriptions/my-plan');
        if (res.data.success) setMyPlan(res.data.data);
    }, []);

    useEffect(() => {
        const fetchData = async () => {
            try {
                const [plansRes] = await Promise.all([api.get('/subscriptions'), loadMyPlan()]);
                if (plansRes.data?.isEnabled === false) {
                    setIsSubEnabled(false);
                    setPlans([]);
                } else if (plansRes.data?.success) {
                    setPlans(plansRes.data.data || []);
                }
            } catch (error) {
                console.error('Error fetching subscription data:', error);
                toast.error('Failed to load subscription plans');
            } finally {
                setIsLoading(false);
            }
        };
        fetchData();
    }, [loadMyPlan]);

    const activePlan = myPlan?.activePlan || null;
    const daysLeft = myPlan?.daysLeft || 0;
    const usage = myPlan?.usage;

    const onActivated = async () => {
        toast.success('Subscription plan activated!');
        await loadMyPlan().catch(() => {});
    };

    const payForPlan = async (plan) => {
        const toastId = toast.loading('Initializing payment...');
        try {
            const rzpOrderRes = await api.post('/subscriptions/create-order', { planId: plan._id });
            toast.dismiss(toastId);
            if (!rzpOrderRes.data.success) throw new Error('Failed to create payment order');
            const rzpOrder = rzpOrderRes.data.data;

            const rzp = await createRazorpayInstance({
                key: resolveRazorpayKey(rzpOrder),
                amount: rzpOrder.amount,
                currency: rzpOrder.currency,
                name: appName || 'Sewzella',
                description: `Subscription: ${plan.name}`,
                order_id: rzpOrder.orderId,
                handler: async (response) => {
                    const verifyId = toast.loading('Verifying payment...');
                    try {
                        const verifyRes = await api.post('/subscriptions/subscribe', {
                            planId: plan._id,
                            razorpay_order_id: response.razorpay_order_id,
                            razorpay_payment_id: response.razorpay_payment_id,
                            razorpay_signature: response.razorpay_signature,
                        });
                        toast.dismiss(verifyId);
                        if (verifyRes.data.success) await onActivated();
                    } catch (err) {
                        toast.dismiss(verifyId);
                        toast.error(err.response?.data?.message || 'Payment verification failed. If money was deducted, the plan will activate automatically shortly.');
                    } finally {
                        setBusyPlanId(null);
                    }
                },
                modal: { ondismiss: () => setBusyPlanId(null) },
                prefill: {
                    name: user?.name || 'Tailor',
                    contact: user?.phoneNumber || '',
                    email: user?.email || '',
                },
                theme: { color: '#843D9B' },
            });
            rzp.on('payment.failed', (response) => {
                toast.error('Payment failed: ' + (response.error?.description || 'please try again'));
                setBusyPlanId(null);
            });
            rzp.open();
        } catch (error) {
            toast.dismiss(toastId);
            toast.error(error.response?.data?.message || error.message || 'Failed to initialize payment');
            setBusyPlanId(null);
        }
    };

    const activateFreePlan = async (plan) => {
        const toastId = toast.loading('Activating plan...');
        try {
            const res = await api.post('/subscriptions/subscribe', { planId: plan._id });
            toast.dismiss(toastId);
            if (res.data.success) await onActivated();
        } catch (error) {
            toast.dismiss(toastId);
            toast.error(error.response?.data?.message || 'Failed to activate plan');
        } finally {
            setBusyPlanId(null);
        }
    };

    const startSubscribe = (plan) => {
        setConfirmPlan(null);
        setBusyPlanId(plan._id);
        if (plan.price > 0) payForPlan(plan);
        else activateFreePlan(plan);
    };

    // Switching to another plan starts it today: the days left on the current one are not carried over
    const handleSelect = (plan) => {
        if (activePlan && activePlan._id !== plan._id && daysLeft > 0) {
            setConfirmPlan(plan);
            return;
        }
        startSubscribe(plan);
    };

    if (isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#843D9B]"></div>
            </div>
        );
    }

    const maxOrders = usage?.maxOrdersPerMonth;
    const limited = typeof maxOrders === 'number' && maxOrders > 0;
    const usedPct = limited ? Math.min(100, Math.round(((usage?.ordersThisMonth || 0) / maxOrders) * 100)) : 0;

    return (
        <div className="space-y-3 md:space-y-4 animate-in fade-in duration-500 bg-white min-h-full px-3 pt-3 pb-24 md:p-0">
            <header className="flex items-center gap-3 px-1">
                <button type="button" onClick={() => safeBack(navigate, '/partner/settings')} aria-label="Go back" className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#F5EEF9]">
                    <ArrowLeft size={21} />
                </button>
                <div>
                    <h1 className="text-[18.5px] font-bold leading-tight tracking-tight text-[#1E1529]">Subscription Plan</h1>
                    <p className="text-[13px] text-gray-500">Your plan, order limit and payments</p>
                </div>
            </header>

            {!isSubEnabled ? (
                <div className="rounded-2xl border border-gray-100 bg-gray-50 p-5 text-center">
                    <p className="text-base font-bold text-gray-900">Subscriptions are turned off</p>
                    <p className="mt-1 text-sm text-gray-500">{appName} is not charging partner subscriptions right now. You can take orders without a plan.</p>
                </div>
            ) : (
                <>
                    {/* Current Plan Card */}
                    {activePlan ? (
                        <div className="bg-gradient-to-br from-[#6B2F7E] via-[#843D9B] to-[#9B5BB0] p-5 md:p-7 rounded-2xl text-white relative overflow-hidden shadow-lg shadow-[#843D9B]/20">
                            <div className="absolute top-0 right-0 p-5 opacity-10 pointer-events-none"><Zap size={96} /></div>
                            <div className="relative z-10">
                                <div className="flex justify-between items-start gap-3 mb-4">
                                    <div className="min-w-0">
                                        <span className="bg-white/15 border border-white/20 px-2.5 py-1 rounded-full text-[11.5px] font-semibold uppercase tracking-wider">Active Plan</span>
                                        <h3 className="text-2xl font-bold mt-2.5 tracking-tight truncate">{activePlan.name}</h3>
                                        <p className="text-sm text-white/80 mt-0.5">{activePlan.price > 0 ? `₹${activePlan.price} / ${activePlan.billingCycle}` : 'Free plan'}</p>
                                    </div>
                                    <div className={`shrink-0 rounded-xl px-3 py-2 text-center ${daysLeft <= 7 ? 'bg-amber-400 text-amber-950' : 'bg-white/15'}`}>
                                        <p className="text-xl font-bold leading-none">{daysLeft}</p>
                                        <p className="text-[11px] font-semibold uppercase mt-1">{daysLeft === 1 ? 'day left' : 'days left'}</p>
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-white/15">
                                    <div>
                                        <p className="text-white/70 text-[12.5px] font-medium mb-0.5 flex items-center gap-1"><Calendar size={12} /> Valid till</p>
                                        <p className="text-sm font-semibold">{fmtDate(myPlan.planExpiryDate)}</p>
                                    </div>
                                    <div>
                                        <p className="text-white/70 text-[12.5px] font-medium mb-0.5 flex items-center gap-1"><Percent size={12} /> Commission</p>
                                        <p className="text-sm font-semibold">
                                            {typeof myPlan.commissionPercentage === 'number' ? `${myPlan.commissionPercentage}%` : activePlan.commissionRange || '—'}
                                        </p>
                                    </div>
                                </div>
                                {daysLeft <= 7 && activePlan.price > 0 && (
                                    <p className="mt-4 rounded-xl bg-white/15 px-3 py-2 text-[13px]">Your plan ends soon. Renew below — the new days are added after {fmtDate(myPlan.planExpiryDate)}.</p>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="bg-red-50 border border-red-100 p-4 rounded-2xl flex items-center gap-3">
                            <div className="h-11 w-11 bg-white rounded-xl flex items-center justify-center text-red-500 shrink-0"><AlertTriangle size={22} /></div>
                            <div>
                                <h3 className="text-base font-bold text-red-600">{myPlan?.expiredPlan ? `${myPlan.expiredPlan.name} expired` : 'No Active Plan'}</h3>
                                <p className="text-xs text-red-500/80 mt-0.5">
                                    {myPlan?.expiredPlan ? `Ended on ${fmtDate(myPlan.expiredPlan.expiredOn)}. ` : ''}Select a plan below to activate it.
                                </p>
                            </div>
                        </div>
                    )}

                    {/* This month's usage */}
                    {activePlan && usage && (
                        <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
                            <div className="flex items-center justify-between gap-3">
                                <p className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Package size={16} className="text-[#843D9B]" /> Orders accepted this month</p>
                                <p className="text-sm font-bold text-gray-900">
                                    {usage.ordersThisMonth}{limited ? ` / ${maxOrders}` : ''}
                                </p>
                            </div>
                            {limited ? (
                                <>
                                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
                                        <div className={`h-full rounded-full ${usedPct >= 100 ? 'bg-red-500' : usedPct >= 80 ? 'bg-amber-500' : 'bg-[#843D9B]'}`} style={{ width: `${usedPct}%` }} />
                                    </div>
                                    <p className={`mt-2 text-[12.5px] ${usedPct >= 100 ? 'font-semibold text-red-600' : 'text-gray-500'}`}>
                                        {usedPct >= 100
                                            ? 'Limit reached — upgrade your plan to accept more orders this month.'
                                            : `${maxOrders - usage.ordersThisMonth} more orders can be accepted this month.`}
                                    </p>
                                </>
                            ) : (
                                <p className="mt-1 text-[12.5px] text-gray-500">Your plan has no monthly order limit.</p>
                            )}
                        </div>
                    )}

                    {/* Pricing Plans */}
                    <div className="space-y-3 pt-1">
                        <h4 className="px-1 text-[12.5px] font-semibold text-gray-500 uppercase tracking-wider">Available Plans</h4>

                        {plans.length === 0 && (
                            <p className="rounded-2xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500">No plans are available right now.</p>
                        )}

                        {plans.map((plan) => {
                            const isCurrentPlan = activePlan?._id === plan._id;
                            // Paid plan can be renewed in its last 7 days; the new days are added on top
                            const canRenew = isCurrentPlan && plan.price > 0 && daysLeft <= 7;
                            const locked = isCurrentPlan && !canRenew;
                            const needsOnline = plan.price > 0;
                            const unavailable = needsOnline && !onlinePayment && !locked;
                            const busy = busyPlanId === plan._id;
                            const st = PLAN_STYLES[plan.theme] || PLAN_STYLES.basic;
                            const ThemeIcon = st.Icon;

                            return (
                                <div key={plan._id} className={`bg-white border ${st.card} ${isCurrentPlan ? st.ring : ''} p-4 rounded-2xl relative overflow-hidden shadow-sm`}>
                                    {ThemeIcon && (
                                        <div className="absolute top-0 right-0 p-3 opacity-[0.07] pointer-events-none">
                                            <ThemeIcon size={64} fill={plan.theme === 'elite' ? 'currentColor' : 'none'} className={st.iconClass} />
                                        </div>
                                    )}
                                    <div className="flex justify-between items-start gap-3 relative z-10">
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                                                {plan.isPopular && st.badgeText && <span className={`${st.badge} text-[11.5px] font-semibold px-2 py-0.5 rounded-full`}>{st.badgeText}</span>}
                                                {isCurrentPlan && <span className="bg-emerald-50 text-emerald-700 text-[11.5px] font-semibold px-2 py-0.5 rounded-full">Your plan</span>}
                                            </div>
                                            <p className="text-base font-bold text-gray-900">{plan.name}</p>
                                            {plan.description && <p className="text-[12.5px] text-gray-500 mt-0.5">{plan.description}</p>}
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="text-lg font-bold text-gray-900 leading-tight">{plan.price === 0 ? 'Free' : `₹${plan.price}`}</p>
                                            <p className="text-[11.5px] text-gray-400 font-medium uppercase tracking-wide mt-0.5">{plan.billingCycle}</p>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-3 gap-2 mt-3 relative z-10">
                                        <div className="rounded-xl bg-gray-50 px-2 py-2 text-center">
                                            <p className="text-[11px] text-gray-500">Validity</p>
                                            <p className="text-[13px] font-semibold text-gray-900">{plan.durationDays || 30} days</p>
                                        </div>
                                        <div className="rounded-xl bg-gray-50 px-2 py-2 text-center">
                                            <p className="text-[11px] text-gray-500">Orders</p>
                                            <p className="text-[13px] font-semibold text-gray-900">{plan.maxOrdersPerMonth === -1 || plan.maxOrdersPerMonth == null ? 'Unlimited' : `${plan.maxOrdersPerMonth}/mo`}</p>
                                        </div>
                                        <div className="rounded-xl bg-gray-50 px-2 py-2 text-center">
                                            <p className="text-[11px] text-gray-500">Commission</p>
                                            <p className="text-[13px] font-semibold text-gray-900">{plan.commissionPercentage ? `${plan.commissionPercentage}%` : plan.commissionRange || '—'}</p>
                                        </div>
                                    </div>

                                    {plan.features?.length > 0 && (
                                        <div className={`${st.box} border rounded-xl p-3 mt-3 relative z-10`}>
                                            <span className={`${st.boxLabel} font-semibold uppercase tracking-wide text-[11.5px] block mb-1.5`}>Key Benefits</span>
                                            <ul className="space-y-1">
                                                {plan.features.map((f, i) => (
                                                    <li key={i} className="flex items-start gap-1.5 text-xs text-gray-700"><Check size={13} className={`mt-px shrink-0 ${st.boxLabel}`} /> {f}</li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}

                                    <button
                                        type="button"
                                        onClick={() => handleSelect(plan)}
                                        disabled={locked || unavailable || !!busyPlanId}
                                        className={`w-full mt-3 py-2.5 rounded-xl font-semibold text-sm transition-all relative z-10 disabled:cursor-not-allowed ${locked ? st.current : unavailable ? 'bg-gray-100 text-gray-400' : `${st.button} active:scale-[0.98] disabled:opacity-60`}`}
                                    >
                                        {busy ? 'Please wait…'
                                            : locked ? `Current Plan · ${daysLeft} days left`
                                            : unavailable ? 'Online payment unavailable'
                                            : canRenew ? `Renew (+${plan.durationDays || 30} days)`
                                            : plan.price === 0 ? 'Activate Free Plan'
                                            : `${st.cta} · Pay ₹${plan.price}`}
                                    </button>
                                </div>
                            );
                        })}
                    </div>

                    {/* Payment history */}
                    {myPlan?.payments?.length > 0 && (
                        <div className="space-y-2 pt-1">
                            <h4 className="px-1 text-[12.5px] font-semibold text-gray-500 uppercase tracking-wider">Payment History</h4>
                            <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white shadow-sm">
                                {myPlan.payments.map((p) => (
                                    <div key={p._id} className="flex items-center gap-3 px-4 py-3">
                                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F5EDFA] text-[#843D9B]"><Receipt size={16} /></span>
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-semibold text-gray-900">{p.planName || 'Plan'} · {p.durationDays || 30} days</p>
                                            <p className="flex items-center gap-1 text-[12px] text-gray-500"><Clock size={11} /> Paid {fmtDate(p.paidAt)} · valid till {fmtDate(p.validTill)}</p>
                                        </div>
                                        <p className="shrink-0 text-sm font-bold text-gray-900">₹{p.amount}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="bg-amber-50 border border-amber-100 p-4 rounded-2xl flex gap-3">
                        <div className="h-9 w-9 flex items-center justify-center bg-white rounded-xl text-amber-500 shrink-0"><CreditCard size={18} /></div>
                        <div>
                            <p className="text-sm font-semibold text-amber-700">How plans work</p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs leading-relaxed text-gray-600">
                                <li>The order limit counts orders you accept from the 1st of each month.</li>
                                <li>Renew a paid plan in its last 7 days — the new days are added after the current end date.</li>
                                <li>Switching to a different plan starts it today; days left on the old plan are not carried over.</li>
                                <li>When a plan expires its benefits stop until you take a plan again.</li>
                            </ul>
                        </div>
                    </div>
                </>
            )}

            {/* Switch plan confirmation */}
            <Sheet
                open={!!confirmPlan}
                onClose={() => setConfirmPlan(null)}
                icon={AlertTriangle}
                title={`Switch to ${confirmPlan?.name || ''}?`}
                subtitle="Your current plan ends now"
                footer={
                    <div className="flex gap-3">
                        <button type="button" onClick={() => setConfirmPlan(null)} className="h-[52px] flex-1 rounded-2xl bg-[#F5F1F8] text-[16px] font-semibold text-[#4B3A57]">Cancel</button>
                        <button type="button" onClick={() => startSubscribe(confirmPlan)} className="h-[52px] flex-1 rounded-2xl bg-[#843D9B] text-[16px] font-semibold text-white">Switch</button>
                    </div>
                }
            >
                <p className="text-sm leading-relaxed text-gray-600">
                    You have <b>{daysLeft} days</b> left on <b>{activePlan?.name}</b>. {confirmPlan?.name} starts today for {confirmPlan?.durationDays || 30} days
                    ({orderLimitText(confirmPlan?.maxOrdersPerMonth)}) and the remaining days of your current plan are not carried over.
                </p>
            </Sheet>
        </div>
    );
};

export default Subscription;
