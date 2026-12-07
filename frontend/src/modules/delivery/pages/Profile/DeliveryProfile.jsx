import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
    User, Bike, IdCard, Landmark, CalendarClock, TrendingUp, Wallet, Bell, Headphones, Settings as SettingsIcon,
    LogOut, Star, Camera, BadgeCheck,
} from 'lucide-react';
import api from '../../../../utils/api';
import useAuthStore from '../../../../store/authStore';
import deliveryService from '../../services/deliveryService';
import BankDetailsSheet from '../../components/BankDetailsSheet';
import { PageHeader, Card, Loading, MenuRow, Sheet, PrimaryButton, Field, inputClass, Toggle } from '../../components/ui';

const kycSummary = (docs = []) => {
    if (docs.length === 0) return 'Action required';
    if (docs.some((d) => d.status === 'rejected')) return 'Re-upload needed';
    if (docs.every((d) => d.status === 'verified')) return 'Verified';
    return 'Under review';
};

const PersonalSheet = ({ open, onClose, profile, onSaved }) => {
    const { user, updateUser } = useAuthStore();
    const fileRef = useRef(null);
    const [form, setForm] = useState({ name: '', phone: '', emergency: '' });
    const [photo, setPhoto] = useState(null);
    const [preview, setPreview] = useState(null);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setForm({
            // Fall back to the logged-in account if the profile did not load
            name: profile?.user?.name || user?.name || '',
            phone: profile?.user?.phoneNumber || user?.phoneNumber || '',
            emergency: profile?.emergencyContact || '',
        });
        setPhoto(null);
        setPreview(profile?.user?.profileImage || user?.profileImage || null);
    }, [open, profile, user]);

    const save = async () => {
        if (!form.name.trim()) return toast.error('Full name is required');
        if (form.emergency && !/^\d{10}$/.test(form.emergency)) return toast.error('Emergency contact must be 10 digits');
        setSaving(true);
        try {
            let profileImage;
            if (photo) {
                const fd = new FormData();
                fd.append('images', photo);
                const up = await api.post('/upload/public/bulk', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
                profileImage = up.data?.data?.[0];
            }
            const res = await deliveryService.updateProfile({
                name: form.name.trim(),
                phoneNumber: form.phone,
                emergencyContact: form.emergency,
                ...(profileImage && { profileImage }),
            });
            updateUser?.({ name: form.name.trim(), phoneNumber: form.phone, ...(profileImage && { profileImage }) });
            onSaved(res.data);
            toast.success('Profile updated');
            onClose();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to update profile');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Sheet fullScreen open={open} onClose={onClose} icon={User} title="Personal Information" subtitle="Keep your details up to date" footer={<PrimaryButton loading={saving} onClick={save}>Save Changes</PrimaryButton>}>
            <button type="button" onClick={() => fileRef.current?.click()} className="relative mx-auto mb-5 block h-20 w-20">
                {preview ? (
                    <img src={preview} alt="Profile" className="h-20 w-20 rounded-full object-cover" />
                ) : (
                    <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#6A2A8C] text-2xl font-bold text-white">{(form.name || 'P').charAt(0).toUpperCase()}</span>
                )}
                <span className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#6A2A8C] shadow ring-1 ring-[#E6DAEE]"><Camera size={14} /></span>
            </button>
            <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) { setPhoto(f); setPreview(URL.createObjectURL(f)); }
                }}
            />
            <div className="space-y-4">
                <Field label="Full name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} /></Field>
                <Field label="Mobile number">
                    <div className="flex gap-2">
                        <span className="flex h-[50px] items-center rounded-2xl bg-[#F6F2F9] px-3.5 text-[16.5px] font-medium text-[#4B3A57]">+91</span>
                        <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} inputMode="numeric" className={inputClass} />
                    </div>
                </Field>
                <Field label="Emergency contact" optional hint="Shown on the SOS screen">
                    <input value={form.emergency} onChange={(e) => setForm({ ...form, emergency: e.target.value.replace(/\D/g, '').slice(0, 10) })} inputMode="numeric" placeholder="10-digit mobile" className={inputClass} />
                </Field>
            </div>
        </Sheet>
    );
};

const DeliveryProfile = () => {
    const navigate = useNavigate();
    const { user, logout } = useAuthStore();
    const { isOnline, toggleAvailability } = useOutletContext() || {};
    const [profile, setProfile] = useState(null);
    const [sheet, setSheet] = useState(null); // personal | bank

    useEffect(() => {
        deliveryService.getProfile()
            .then((res) => setProfile(res.data || {}))
            .catch(() => setProfile({}));
    }, []);

    if (!profile) return <Loading label="Loading profile…" />;

    const name = profile.user?.name || user?.name || 'Partner';
    const photo = profile.user?.profileImage || user?.profileImage;
    const bank = profile.bankDetails || {};

    const doLogout = async () => {
        if (!window.confirm('Log out of the app?')) return;
        try {
            const { removeDeviceTokenOnLogout } = await import('../../../../hooks/usePushNotifications');
            await removeDeviceTokenOnLogout();
        } catch { /* no push token */ }
        await logout?.();
        navigate('/delivery/login');
    };

    return (
        <div className="min-h-[100dvh] bg-white pb-28">
            <PageHeader title="Profile" backTo="/delivery/dashboard" />
            <div className="space-y-4 px-4">
                <Card className="p-4">
                    <div className="flex items-center gap-3.5">
                        {photo ? (
                            <img src={photo} alt={name} className="h-16 w-16 shrink-0 rounded-full object-cover" />
                        ) : (
                            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#6A2A8C] text-2xl font-bold text-white">{name.charAt(0).toUpperCase()}</span>
                        )}
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-[18.5px] font-bold">{name}</p>
                            {profile.user?.phoneNumber && <p className="text-[14px] text-gray-500">+91 {profile.user.phoneNumber}</p>}
                            <p className="mt-1 flex items-center gap-2 text-[13.5px]">
                                <span className="flex items-center gap-0.5 font-semibold text-amber-600"><Star size={13} className="fill-amber-400 text-amber-400" /> {profile.rating ? Number(profile.rating).toFixed(1) : 'New'}</span>
                                <span className="text-gray-300">•</span>
                                <span className="text-gray-500">{profile.totalDeliveries || 0} deliveries</span>
                            </p>
                        </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between rounded-xl bg-[#F6F2F9] px-3.5 py-2.5">
                        <span className="flex items-center gap-2 text-[14.5px] font-semibold">
                            <span className={`h-2.5 w-2.5 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                            {isOnline ? 'Online — receiving tasks' : 'Offline'}
                        </span>
                        <Toggle checked={Boolean(isOnline)} onChange={() => toggleAvailability?.()} label="Online status" />
                    </div>
                </Card>

                <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                    <MenuRow icon={User} title="Personal Information" subtitle="Name, phone, emergency contact" onClick={() => setSheet('personal')} />
                    <MenuRow icon={Bike} title="Vehicle Details" subtitle={[profile.vehicleNumber, profile.vehicleModel].filter(Boolean).join(' · ') || 'Add your vehicle'} onClick={() => navigate('/delivery/vehicle')} />
                    <MenuRow
                        icon={IdCard}
                        title="KYC & Documents"
                        subtitle={kycSummary(profile.documents)}
                        right={kycSummary(profile.documents) === 'Verified' ? <BadgeCheck size={18} className="text-emerald-500" /> : null}
                        onClick={() => navigate('/delivery/kyc')}
                    />
                    <MenuRow icon={Landmark} title="Bank Account Details" subtitle={bank.accountNumber ? `${bank.bankName || 'Bank'} ••${String(bank.accountNumber).slice(-4)}` : bank.upiId || 'Manage payout account'} onClick={() => setSheet('bank')} />
                    <MenuRow icon={CalendarClock} title="Shift & Availability" subtitle="Working hours and days" onClick={() => navigate('/delivery/shift')} />
                </Card>

                <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                    <MenuRow icon={TrendingUp} title="Performance" subtitle="Rating and delivery stats" onClick={() => navigate('/delivery/performance')} />
                    <MenuRow icon={Wallet} title="Earnings History" subtitle="Daily, weekly and monthly" onClick={() => navigate('/delivery/earnings')} />
                    <MenuRow icon={Bell} title="Notifications" subtitle="Orders, payments and offers" onClick={() => navigate('/delivery/notifications')} />
                    <MenuRow icon={Headphones} title="Help & Support" subtitle="Tickets, chat and call" onClick={() => navigate('/delivery/support')} />
                    <MenuRow icon={SettingsIcon} title="Settings" subtitle="Language, alerts, privacy" onClick={() => navigate('/delivery/settings')} />
                </Card>

                <Card className="overflow-hidden">
                    <MenuRow icon={LogOut} title="Logout" onClick={doLogout} danger chevron={false} />
                </Card>
            </div>

            <PersonalSheet open={sheet === 'personal'} onClose={() => setSheet(null)} profile={profile} onSaved={(p) => p && setProfile(p)} />
            <BankDetailsSheet open={sheet === 'bank'} onClose={() => setSheet(null)} bankDetails={bank} onSaved={(p) => p && setProfile(p)} />
        </div>
    );
};

export default DeliveryProfile;
