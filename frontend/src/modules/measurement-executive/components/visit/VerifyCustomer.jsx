import React, { useRef, useState } from 'react';
import { Check, RotateCw } from 'lucide-react';
import { PrimaryButton } from '../ui';

const OTP_LENGTH = 6;

const CONSENTS = [
    { key: 'measurement', label: 'Measurement Consent' },
    { key: 'privacy', label: 'Data Privacy Agreement' },
    { key: 'confirmation', label: 'Measurement Confirmation' },
];

/** Phone with an "OTP" bubble and a green tick — the mockup illustration */
const OtpIllustration = () => (
    <svg viewBox="0 0 160 140" className="mx-auto h-36 w-40" aria-hidden="true">
        <circle cx="80" cy="72" r="62" fill="#F1E6F8" />
        <rect x="48" y="22" width="62" height="104" rx="11" fill="#fff" stroke="#6A2A8C" strokeWidth="3.5" />
        <rect x="70" y="29" width="18" height="4" rx="2" fill="#6A2A8C" opacity=".35" />
        <rect x="58" y="44" width="42" height="24" rx="6" fill="#EEE2F6" stroke="#6A2A8C" strokeWidth="2.5" />
        <text x="79" y="61" textAnchor="middle" fontSize="12" fontWeight="700" fill="#6A2A8C" fontFamily="inherit">OTP</text>
        <rect x="58" y="78" width="42" height="5" rx="2.5" fill="#D9C4E6" />
        <rect x="58" y="89" width="30" height="5" rx="2.5" fill="#D9C4E6" />
        <circle cx="108" cy="92" r="17" fill="#22A55A" stroke="#fff" strokeWidth="4" />
        <path d="M100 92.5l5.5 5.5 10-11" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const VerifyCustomer = ({ request, onVerify, verifying, onResend, resending, onComplete, completing }) => {
    const [digits, setDigits] = useState(Array(OTP_LENGTH).fill(''));
    const [consents, setConsents] = useState({ measurement: false, privacy: false, confirmation: false });
    const refs = useRef([]);

    const alreadyVerified = request.status === 'otp_verified';
    const otp = digits.join('');
    const allConsented = CONSENTS.every((c) => consents[c.key]);

    const setDigit = (i, raw) => {
        const clean = raw.replace(/\D/g, '');
        if (!clean) {
            setDigits((d) => d.map((v, idx) => (idx === i ? '' : v)));
            return;
        }
        // Paste / autofill of the whole code
        if (clean.length > 1) {
            const next = clean.slice(0, OTP_LENGTH).split('');
            setDigits(Array.from({ length: OTP_LENGTH }, (_, idx) => next[idx] || ''));
            refs.current[Math.min(next.length, OTP_LENGTH) - 1]?.focus();
            return;
        }
        setDigits((d) => d.map((v, idx) => (idx === i ? clean : v)));
        if (i < OTP_LENGTH - 1) refs.current[i + 1]?.focus();
    };

    const onKeyDown = (i, e) => {
        if (e.key === 'Backspace' && !digits[i] && i > 0) refs.current[i - 1]?.focus();
    };

    return (
        <div className="px-4 pb-4 pt-2 text-center">
            <OtpIllustration />
            <h2 className="mt-2 text-[20px] font-bold">{alreadyVerified ? 'Customer Verified' : 'Verify Customer'}</h2>
            <p className="mx-auto mt-1 max-w-[290px] text-[13px] text-gray-500">
                {alreadyVerified
                    ? 'The customer has confirmed the measurements. Submit to finish this visit.'
                    : `Enter the OTP sent to ${request.customer?.name || "the customer"}'s mobile number`}
            </p>

            {!alreadyVerified && (
                <>
                    <div className="mt-5 flex justify-center gap-2">
                        {digits.map((d, i) => (
                            <input
                                key={i}
                                ref={(el) => { refs.current[i] = el; }}
                                value={d}
                                onChange={(e) => setDigit(i, e.target.value)}
                                onKeyDown={(e) => onKeyDown(i, e)}
                                inputMode="numeric"
                                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                                maxLength={OTP_LENGTH}
                                aria-label={`OTP digit ${i + 1}`}
                                className="h-12 w-11 rounded-xl border border-[#E0D0EA] bg-white text-center text-[19px] font-bold outline-none transition-all focus:border-[#6A2A8C] focus:ring-2 focus:ring-[#6A2A8C]/20"
                            />
                        ))}
                    </div>
                    <button
                        type="button"
                        onClick={onResend}
                        disabled={resending}
                        className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#6A2A8C] disabled:opacity-50"
                    >
                        <RotateCw size={13} className={resending ? 'animate-spin' : ''} /> Resend OTP
                    </button>

                    <div className="mt-5 space-y-1 rounded-2xl bg-white p-3 text-left shadow-[0_6px_24px_-14px_rgba(74,26,99,0.35)] ring-1 ring-[#F0E6F6]">
                        {CONSENTS.map((c) => {
                            const on = consents[c.key];
                            return (
                                <button
                                    key={c.key}
                                    type="button"
                                    role="checkbox"
                                    aria-checked={on}
                                    onClick={() => setConsents((s) => ({ ...s, [c.key]: !s[c.key] }))}
                                    className="flex w-full items-center gap-3 rounded-lg px-1.5 py-2 text-left hover:bg-[#FBF7FD]"
                                >
                                    <span className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full transition-colors ${on ? 'bg-[#22A55A] text-white' : 'ring-2 ring-[#D9C4E6]'}`}>
                                        {on && <Check size={14} strokeWidth={3} />}
                                    </span>
                                    <span className="text-[13.5px] text-[#1E1529]">{c.label}</span>
                                </button>
                            );
                        })}
                    </div>
                    {!allConsented && <p className="mt-2 text-[11.5px] text-gray-500">Confirm all three with the customer to continue.</p>}
                </>
            )}

            <div className="mt-5">
                {alreadyVerified ? (
                    <PrimaryButton onClick={onComplete} loading={completing}>Submit &amp; Complete</PrimaryButton>
                ) : (
                    <PrimaryButton
                        onClick={() => onVerify(otp, consents)}
                        loading={verifying || completing}
                        disabled={otp.length < OTP_LENGTH || !allConsented}
                    >
                        Verify &amp; Continue
                    </PrimaryButton>
                )}
            </div>
        </div>
    );
};

export default VerifyCustomer;
