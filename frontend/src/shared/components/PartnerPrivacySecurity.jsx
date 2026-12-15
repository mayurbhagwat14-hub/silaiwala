/**
 * "Privacy & Security" page body for the partner apps:
 * change / set the account password and open the legal documents.
 *
 * @param {string} legalBase  route prefix of the legal pages, e.g. '/partner/legal'
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Eye, EyeOff, FileText, KeyRound, Lock, ShieldCheck, ChevronRight } from 'lucide-react';
import api from '../../utils/api';
import { Field, inputClass, PrimaryButton } from './PartnerUI';

const PasswordInput = ({ value, onChange, placeholder, autoComplete }) => {
    const [show, setShow] = useState(false);
    return (
        <div className="relative">
            <input
                type={show ? 'text' : 'password'}
                value={value}
                onChange={onChange}
                placeholder={placeholder}
                autoComplete={autoComplete}
                className={`${inputClass} pr-12`}
            />
            <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-gray-400 hover:text-gray-600"
            >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
        </div>
    );
};

// eslint-disable-next-line no-unused-vars
const LegalRow = ({ to, icon: Icon, title, subtitle }) => (
    <Link to={to} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-gray-50">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F5EDFA] text-[#843D9B]">
            <Icon size={18} />
        </span>
        <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-gray-900">{title}</span>
            <span className="block truncate text-[12.5px] text-gray-500">{subtitle}</span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-gray-300" />
    </Link>
);

const PartnerPrivacySecurity = ({ legalBase }) => {
    const [hasPassword, setHasPassword] = useState(null); // null = loading
    const [form, setForm] = useState({ current: '', next: '', confirm: '' });
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let alive = true;
        api.get('/auth/password-status')
            .then((res) => { if (alive) setHasPassword(Boolean(res.data?.data?.hasPassword)); })
            .catch(() => { if (alive) setHasPassword(true); });
        return () => { alive = false; };
    }, []);

    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

    const submit = async (e) => {
        e.preventDefault();
        const err = {};
        if (hasPassword && !form.current) err.current = 'Enter your current password';
        if (form.next.length < 6) err.next = 'At least 6 characters';
        if (form.next !== form.confirm) err.confirm = 'Passwords do not match';
        setErrors(err);
        if (Object.keys(err).length) return;

        setSaving(true);
        try {
            await api.patch('/auth/change-password', {
                currentPassword: hasPassword ? form.current : undefined,
                newPassword: form.next,
            });
            toast.success(hasPassword ? 'Password changed' : 'Password set — you can now log in with it');
            setForm({ current: '', next: '', confirm: '' });
            setHasPassword(true);
        } catch (error) {
            const message = error.response?.data?.message || 'Could not update password';
            if (/current password/i.test(message)) setErrors({ current: message });
            else toast.error(message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-6">
            <section>
                <h2 className="mb-2 px-1 text-[12.5px] font-semibold uppercase tracking-wider text-gray-400">
                    {hasPassword === false ? 'Set a password' : 'Change password'}
                </h2>
                <form onSubmit={submit} className="space-y-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
                    {hasPassword === null ? (
                        <div className="flex justify-center py-6">
                            <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#843D9B]/20 border-t-[#843D9B]" />
                        </div>
                    ) : (
                        <>
                            {hasPassword === false && (
                                <p className="flex items-start gap-2 rounded-xl bg-[#F5EDFA] px-3.5 py-3 text-[13.5px] text-[#6A2A8C]">
                                    <KeyRound size={16} className="mt-0.5 shrink-0" />
                                    You sign in with OTP. Set a password to also log in with your number and password.
                                </p>
                            )}
                            {hasPassword && (
                                <Field label="Current password" error={errors.current}>
                                    <PasswordInput value={form.current} onChange={set('current')} placeholder="Current password" autoComplete="current-password" />
                                </Field>
                            )}
                            <Field label="New password" error={errors.next} hint="At least 6 characters">
                                <PasswordInput value={form.next} onChange={set('next')} placeholder="New password" autoComplete="new-password" />
                            </Field>
                            <Field label="Confirm new password" error={errors.confirm}>
                                <PasswordInput value={form.confirm} onChange={set('confirm')} placeholder="Re-enter new password" autoComplete="new-password" />
                            </Field>
                            <PrimaryButton type="submit" loading={saving} icon={Lock}>
                                {hasPassword ? 'Update Password' : 'Set Password'}
                            </PrimaryButton>
                        </>
                    )}
                </form>
            </section>

            <section>
                <h2 className="mb-2 px-1 text-[12.5px] font-semibold uppercase tracking-wider text-gray-400">Legal</h2>
                <div className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
                    <LegalRow to={`${legalBase}/privacy-policy`} icon={ShieldCheck} title="Privacy Policy" subtitle="How we collect and use your data" />
                    <LegalRow to={`${legalBase}/terms`} icon={FileText} title="Terms & Conditions" subtitle="Rules for using the partner app" />
                </div>
            </section>

            <p className="flex items-start gap-2 rounded-2xl bg-[#F1FAF4] px-4 py-3 text-[13px] leading-snug text-emerald-800">
                <ShieldCheck size={16} className="mt-px shrink-0 text-emerald-600" />
                Your password is stored encrypted. We never share your shop or payout details with third parties.
            </p>
        </div>
    );
};

export default PartnerPrivacySecurity;
