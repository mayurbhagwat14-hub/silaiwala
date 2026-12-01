import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { Globe, SunMedium, Bell, Shield, FileText, Info, LogOut, Trash2, Check, AlertTriangle, BellRing } from 'lucide-react';
import api from '../../../utils/api';
import useAuthStore from '../../../store/authStore';
import useBrandingStore from '../../../store/brandingStore';
import { isNotificationSoundMuted, setNotificationSoundMuted } from '../../../utils/audio';
import { PageHeader, Card, MenuRow, Sheet, Toggle, Field, inputClass } from '../components/ui';

const APP_VERSION = import.meta.env.VITE_APP_VERSION || '1.2.0';

const OptionList = ({ options, value }) => (
    <div className="space-y-2">
        {options.map((o) => (
            <div key={o.label} className={`flex items-center justify-between rounded-2xl px-4 py-3.5 ${o.label === value ? 'bg-[#F3E9F9] ring-2 ring-[#6A2A8C]' : 'bg-[#F6F2F9] opacity-60'}`}>
                <span className="text-[14px] font-semibold">{o.label}</span>
                {o.label === value ? <Check size={18} className="text-[#6A2A8C]" /> : <span className="text-[11.5px] text-gray-500">{o.note}</span>}
            </div>
        ))}
    </div>
);

const Settings = () => {
    const navigate = useNavigate();
    const logout = useAuthStore((s) => s.logout);
    const appName = useBrandingStore((s) => s.appName) || 'Sewzella';
    const [sheet, setSheet] = useState(null); // language | theme | notifications | about | delete
    const [soundOn, setSoundOn] = useState(() => !isNotificationSoundMuted('delivery'));
    const [deleteText, setDeleteText] = useState('');
    const [deleting, setDeleting] = useState(false);

    const doLogout = async () => {
        if (!window.confirm('Log out of the app?')) return;
        try {
            const { removeDeviceTokenOnLogout } = await import('../../../hooks/usePushNotifications');
            await removeDeviceTokenOnLogout();
        } catch { /* no push token */ }
        await logout?.();
        navigate('/delivery/login');
    };

    const doDelete = async () => {
        if (deleteText !== 'DELETE') return;
        setDeleting(true);
        try {
            await api.delete('/auth/delete-account');
            await logout?.();
            navigate('/delivery/login');
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to delete account');
        } finally {
            setDeleting(false);
        }
    };

    const sendTestPush = async () => {
        try {
            const { testPushToThisDevice } = await import('../../../hooks/usePushNotifications');
            await testPushToThisDevice();
            toast.success('Test notification sent');
        } catch (err) {
            toast.error(`Test failed: ${err.response?.data?.message || err.message}`);
        }
    };

    const value = (text) => <span className="mr-1 text-[12.5px] text-gray-500">{text}</span>;

    return (
        <div className="min-h-[100dvh] bg-gradient-to-b from-[#FBF7FD] to-white pb-10">
            <PageHeader title="Settings" />
            <div className="space-y-4 px-4">
                <p className="px-1 text-[12px] font-bold uppercase tracking-wider text-[#A79BB2]">App Settings</p>
                <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                    <MenuRow icon={Globe} title="Language" right={value('English')} onClick={() => setSheet('language')} />
                    <MenuRow icon={SunMedium} title="App Theme" right={value('Light')} onClick={() => setSheet('theme')} />
                    <MenuRow icon={Bell} title="Notification Settings" right={value(soundOn ? 'Sound on' : 'Muted')} onClick={() => setSheet('notifications')} />
                </Card>

                <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                    <MenuRow icon={Shield} title="Privacy Policy" onClick={() => navigate('/delivery/legal/privacy-policy')} />
                    <MenuRow icon={FileText} title="Terms & Conditions" onClick={() => navigate('/delivery/legal/terms-and-conditions')} />
                    <MenuRow icon={Info} title={`About ${appName}`} right={value(`v${APP_VERSION}`)} onClick={() => setSheet('about')} />
                </Card>

                <Card className="divide-y divide-[#F3ECF7] overflow-hidden">
                    <MenuRow icon={LogOut} title="Logout" onClick={doLogout} danger chevron={false} />
                    <MenuRow icon={Trash2} title="Delete Account" subtitle="Permanently remove your account" onClick={() => { setDeleteText(''); setSheet('delete'); }} danger />
                </Card>
            </div>

            <Sheet open={sheet === 'language'} onClose={() => setSheet(null)} icon={Globe} title="Language" subtitle="More languages are on the way">
                <OptionList value="English" options={[{ label: 'English' }, { label: 'हिन्दी (Hindi)', note: 'Coming soon' }]} />
            </Sheet>

            <Sheet open={sheet === 'theme'} onClose={() => setSheet(null)} icon={SunMedium} title="App Theme" subtitle="Dark mode is on the way">
                <OptionList value="Light" options={[{ label: 'Light' }, { label: 'Dark', note: 'Coming soon' }]} />
            </Sheet>

            <Sheet open={sheet === 'notifications'} onClose={() => setSheet(null)} icon={Bell} title="Notification Settings">
                <div className="space-y-3">
                    <div className="flex items-center justify-between rounded-2xl bg-[#F6F2F9] px-4 py-3.5">
                        <div>
                            <p className="text-[14px] font-semibold">Alert sound</p>
                            <p className="text-[12px] text-gray-500">Play a sound for new tasks and updates</p>
                        </div>
                        <Toggle
                            checked={soundOn}
                            label="Alert sound"
                            onChange={(on) => { setSoundOn(on); setNotificationSoundMuted('delivery', !on); }}
                        />
                    </div>
                    <button type="button" onClick={sendTestPush} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-3 text-[13.5px] font-semibold text-[#6A2A8C] ring-1 ring-[#E6DAEE]">
                        <BellRing size={16} /> Send a test notification
                    </button>
                </div>
            </Sheet>

            <Sheet open={sheet === 'about'} onClose={() => setSheet(null)} icon={Info} title={`About ${appName}`}>
                <p className="text-[13.5px] leading-relaxed text-[#4B3A57]">
                    {appName} Delivery Partner helps you pick up fabric and stitched outfits from customers and tailors and deliver them safely.
                </p>
                <p className="mt-3 text-[12.5px] text-gray-500">Version {APP_VERSION}</p>
            </Sheet>

            <Sheet
                open={sheet === 'delete'}
                onClose={() => setSheet(null)}
                icon={Trash2}
                title="Delete Account?"
                subtitle="This can't be undone"
                footer={
                    <button type="button" onClick={doDelete} disabled={deleteText !== 'DELETE' || deleting} className="w-full rounded-xl bg-rose-600 py-3.5 text-[14px] font-semibold text-white disabled:opacity-40">
                        {deleting ? 'Deleting…' : 'Delete Forever'}
                    </button>
                }
            >
                <div className="space-y-4">
                    <div className="flex items-start gap-2.5 rounded-2xl bg-rose-50 px-3.5 py-3 text-[12.5px] leading-snug text-rose-700">
                        <AlertTriangle size={17} className="mt-px shrink-0" />
                        Your profile, delivery history and earnings records will be permanently removed.
                    </div>
                    <Field label="Type DELETE to confirm">
                        <input value={deleteText} onChange={(e) => setDeleteText(e.target.value)} placeholder="DELETE" className={`${inputClass} text-center font-semibold tracking-[0.3em]`} />
                    </Field>
                </div>
            </Sheet>
        </div>
    );
};

export default Settings;
