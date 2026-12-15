import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
    User, Landmark, MapPin, Bell, Headphones, ShieldCheck, ChevronRight, LogOut, Trash2, AlertTriangle, BadgeCheck, SunMedium,
} from 'lucide-react';
import PartnerThemePicker from '../../../shared/components/PartnerThemePicker';
import { THEME_OPTIONS, usePartnerTheme } from '../../../shared/utils/partnerTheme';
import useMeasurementStore from '../store/measurementExecutiveStore';
import api from '../../../utils/api';
import { removeToken } from '../../../utils/auth';
import { PageHeader, Screen, Card, Loading, Sheet, PrimaryButton, Field, inputClass, textareaClass, Avatar } from '../components/ui';
import { imageUrl } from '../utils/format';

const Row = ({ icon: Icon, title, subtitle, onClick, danger = false }) => (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#FBF7FD]">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center ${danger ? 'text-rose-500' : 'text-[#6A2A8C]'}`}>
            <Icon size={22} strokeWidth={1.8} />
        </span>
        <span className="min-w-0 flex-1">
            <span className={`block text-[15.5px] font-semibold ${danger ? 'text-rose-600' : 'text-[#1E1529]'}`}>{title}</span>
            {subtitle && <span className="block text-[13.5px] text-gray-500">{subtitle}</span>}
        </span>
        <ChevronRight size={18} className="shrink-0 text-gray-400" />
    </button>
);

const PersonalInfoSheet = ({ open, onClose, user, profile, onSave }) => {
    const [form, setForm] = useState({});
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setForm({
            name: user?.name || '',
            address: profile?.address || '',
            aadharNumber: profile?.aadharNumber || '',
            emergencyContactName: profile?.emergencyContact?.name || '',
            emergencyContactPhone: profile?.emergencyContact?.phone || '',
        });
        setErrors({});
    }, [open, user, profile]);

    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

    const submit = async () => {
        const err = {};
        if (!form.name.trim()) err.name = 'Name is required';
        else if (!/^[A-Za-z\s]+$/.test(form.name)) err.name = 'Name can only contain letters';
        if (!form.address.trim()) err.address = 'Address is required';
        if (form.aadharNumber && !/^\d{12}$/.test(form.aadharNumber)) err.aadharNumber = 'Aadhaar must be 12 digits';
        if (form.emergencyContactName && !/^[A-Za-z\s]+$/.test(form.emergencyContactName)) err.emergencyContactName = 'Only letters allowed';
        if (form.emergencyContactPhone && !/^\d{10}$/.test(form.emergencyContactPhone)) err.emergencyContactPhone = 'Phone must be 10 digits';
        setErrors(err);
        if (Object.keys(err).length) return;

        const payload = { name: form.name.trim(), address: form.address.trim(), aadharNumber: form.aadharNumber || undefined };
        if (form.emergencyContactName || form.emergencyContactPhone) {
            payload.emergencyContact = { name: form.emergencyContactName.trim(), phone: form.emergencyContactPhone };
        }
        setSaving(true);
        try {
            await onSave(payload);
            onClose();
        } finally {
            setSaving(false);
        }
    };

    return (
        <Sheet fullScreen
            open={open}
            onClose={onClose}
            icon={User}
            title="Personal Information"
            subtitle="Keep your details up to date"
            footer={<PrimaryButton loading={saving} onClick={submit}>Save Changes</PrimaryButton>}
        >
            <div className="space-y-4">
                <Field label="Full name" error={errors.name}>
                    <input value={form.name || ''} onChange={set('name')} placeholder="Your name" autoComplete="name" className={inputClass} />
                </Field>
                <Field label="Address" error={errors.address}>
                    <textarea rows={3} value={form.address || ''} onChange={set('address')} placeholder="House, street, city" className={textareaClass} />
                </Field>
                <Field label="Aadhaar number" optional error={errors.aadharNumber} hint="12 digits">
                    <input value={form.aadharNumber || ''} onChange={(e) => setForm((f) => ({ ...f, aadharNumber: e.target.value.replace(/\D/g, '') }))} maxLength={12} inputMode="numeric" placeholder="0000 0000 0000" className={`${inputClass} tracking-wider`} />
                </Field>
            </div>

            <p className="mb-3 mt-6 text-[13px] font-bold uppercase tracking-wider text-[#A79BB2]">Emergency contact</p>
            <div className="space-y-4">
                <Field label="Contact name" optional error={errors.emergencyContactName}>
                    <input value={form.emergencyContactName || ''} onChange={set('emergencyContactName')} placeholder="e.g. Family member" className={inputClass} />
                </Field>
                <Field label="Contact phone" optional error={errors.emergencyContactPhone}>
                    <div className="flex gap-2">
                        <span className="flex h-[50px] items-center rounded-2xl bg-[#F6F2F9] px-3.5 text-[16.5px] font-medium text-[#4B3A57]">+91</span>
                        <input value={form.emergencyContactPhone || ''} onChange={(e) => setForm((f) => ({ ...f, emergencyContactPhone: e.target.value.replace(/\D/g, '') }))} maxLength={10} inputMode="numeric" placeholder="10-digit mobile" className={inputClass} />
                    </div>
                </Field>
            </div>
        </Sheet>
    );
};

const BankSheet = ({ open, onClose, profile, onSave }) => {
    const [form, setForm] = useState({});
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        const b = profile?.bankDetails || {};
        setForm({ accountName: b.accountName || '', bankName: b.bankName || '', accountNumber: b.accountNumber || '', ifscCode: b.ifscCode || '', upiId: b.upiId || '' });
        setError('');
    }, [open, profile]);

    const submit = async () => {
        const hasBank = form.accountNumber || form.ifscCode || form.bankName || form.accountName;
        if (!hasBank && !form.upiId) return setError('Add bank details or a UPI ID');
        if (hasBank && (!form.accountName || !form.bankName || !form.accountNumber || !form.ifscCode)) return setError('Fill all bank fields');
        if (form.ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.ifscCode)) return setError('IFSC looks wrong (e.g. HDFC0001234)');
        if (form.upiId && !form.upiId.includes('@')) return setError('UPI ID looks wrong (e.g. name@upi)');
        setSaving(true);
        try {
            await onSave({ bankDetails: form });
            onClose();
        } finally {
            setSaving(false);
        }
    };

    const set = (k, fn = (v) => v) => (e) => setForm((f) => ({ ...f, [k]: fn(e.target.value) }));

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

            <p className="mb-3 text-[13px] font-bold uppercase tracking-wider text-[#A79BB2]">Bank account</p>
            <div className="space-y-4">
                <Field label="Account holder name" hint="As printed on your passbook">
                    <input value={form.accountName || ''} onChange={set('accountName')} placeholder="Full name" autoComplete="name" className={inputClass} />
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

const Profile = () => {
    const navigate = useNavigate();
    const { profile, fetchDashboard, updateProfile } = useMeasurementStore();
    const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || '{}'));
    const [sheet, setSheet] = useState(null); // 'personal' | 'bank' | 'theme' | 'delete'
    const theme = usePartnerTheme('executive');
    const [deleteText, setDeleteText] = useState('');
    const [deleting, setDeleting] = useState(false);

    useEffect(() => { if (!profile) fetchDashboard(); }, [profile, fetchDashboard]);

    if (!profile) return <Loading label="Loading profile…" />;

    const name = user?.name || profile.user?.name || 'Executive';
    const phone = user?.phoneNumber || profile.user?.phoneNumber;

    const save = async (payload, message) => {
        try {
            await updateProfile(payload);
            if (payload.name) {
                const updated = { ...user, name: payload.name };
                localStorage.setItem('user', JSON.stringify(updated));
                setUser(updated);
            }
            toast.success(message);
        } catch (error) {
            toast.error(error?.response?.data?.message || 'Failed to save');
            throw error;
        }
    };

    const handleLogout = async () => {
        if (!window.confirm('Log out of the app?')) return;
        try {
            const { removeDeviceTokenOnLogout } = await import('../../../hooks/usePushNotifications');
            await removeDeviceTokenOnLogout();
        } catch (_) { /* no push token */ }
        removeToken();
        localStorage.removeItem('user');
        navigate('/executive/login');
    };

    const handleDelete = async () => {
        if (deleteText !== 'DELETE') return;
        setDeleting(true);
        try {
            await api.delete('/auth/delete-account');
            removeToken();
            localStorage.removeItem('user');
            navigate('/executive/login');
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to delete account');
        } finally {
            setDeleting(false);
        }
    };

    const bank = profile.bankDetails || {};
    const bankSub = bank.accountNumber ? `${bank.bankName || 'Bank'} ••${String(bank.accountNumber).slice(-4)}` : bank.upiId || 'Manage payout account';

    return (
        <Screen>
            <PageHeader title="Profile Settings" backTo="/executive/dashboard" />
            <div className="space-y-4 px-4">
                <Card className="flex items-center gap-3 p-4">
                    {imageUrl(profile.profilePhoto) || imageUrl(profile.user?.profileImage) ? (
                        <Avatar src={imageUrl(profile.profilePhoto) || imageUrl(profile.user?.profileImage)} name={name} size={52} />
                    ) : (
                        <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-[#6A2A8C] text-xl font-bold text-white">{name.charAt(0).toUpperCase()}</span>
                    )}
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-[17.5px] font-bold">{name}</p>
                        {phone && <p className="text-[14px] text-gray-500">+91 {phone}</p>}
                        <p className="mt-1 flex items-center gap-1 text-[13px] font-semibold text-[#6A2A8C]">
                            <BadgeCheck size={14} /> {profile.verificationStatus === 'verified' ? 'Verified Executive' : 'Under review'}
                            <span className="text-gray-400">· {profile.totalMeasurements || 0} measurements</span>
                        </p>
                    </div>
                </Card>

                <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                    <Row icon={User} title="Personal Information" subtitle="Edit your profile details" onClick={() => setSheet('personal')} />
                    <Row icon={Landmark} title="Bank Account Details" subtitle={bankSub} onClick={() => setSheet('bank')} />
                    <Row icon={MapPin} title="Assigned Service Area" subtitle="View your zones & working hours" onClick={() => navigate('/executive/availability')} />
                    <Row icon={Bell} title="Notifications" subtitle="Manage alerts & updates" onClick={() => navigate('/executive/notifications')} />
                    <Row icon={SunMedium} title="App Theme" subtitle={THEME_OPTIONS.find((o) => o.value === theme)?.label || 'Light'} onClick={() => setSheet('theme')} />
                    <Row icon={Headphones} title="Help & Support" subtitle="Raise a ticket or get help" onClick={() => navigate('/executive/support')} />
                    <Row icon={ShieldCheck} title="Privacy & Terms" subtitle="Legal policies" onClick={() => navigate('/executive/legal/privacy-policy')} />
                </Card>

                <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                    <Row icon={LogOut} title="Logout" subtitle="End this session" onClick={handleLogout} danger />
                    <Row icon={Trash2} title="Delete Account" subtitle="Permanently remove your account" onClick={() => { setDeleteText(''); setSheet('delete'); }} danger />
                </Card>
            </div>

            <PersonalInfoSheet
                open={sheet === 'personal'}
                onClose={() => setSheet(null)}
                user={{ ...user, name }}
                profile={profile}
                onSave={(p) => save(p, 'Profile updated')}
            />
            <Sheet fullScreen open={sheet === 'theme'} onClose={() => setSheet(null)} icon={SunMedium} title="App Theme" subtitle="Saved on this device">
                <PartnerThemePicker app="executive" />
            </Sheet>
            <BankSheet open={sheet === 'bank'} onClose={() => setSheet(null)} profile={profile} onSave={(p) => save(p, 'Bank details saved')} />

            <Sheet
                open={sheet === 'delete'}
                onClose={() => setSheet(null)}
                icon={Trash2}
                title="Delete Account?"
                subtitle="This can't be undone"
                footer={
                    <button
                        type="button"
                        onClick={handleDelete}
                        disabled={deleteText !== 'DELETE' || deleting}
                        className="w-full rounded-xl bg-rose-600 py-3.5 text-[15.5px] font-semibold text-white disabled:opacity-40"
                    >
                        {deleting ? 'Deleting…' : 'Delete Forever'}
                    </button>
                }
            >
                <div className="space-y-4">
                    <div className="flex items-start gap-2.5 rounded-2xl bg-rose-50 px-3.5 py-3 text-[14px] leading-snug text-rose-700">
                        <AlertTriangle size={17} className="mt-px shrink-0" />
                        Your profile, measurement history and earnings records will be permanently removed.
                    </div>
                    <Field label="Type DELETE to confirm">
                        <input value={deleteText} onChange={(e) => setDeleteText(e.target.value)} placeholder="DELETE" autoCapitalize="characters" className={`${inputClass} text-center font-semibold tracking-[0.3em]`} />
                    </Field>
                </div>
            </Sheet>
        </Screen>
    );
};

export default Profile;
