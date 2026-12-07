import { useEffect, useState } from 'react';
import '../styles/partnerDark.css';

/**
 * Light / dark / system theme for the delivery partner app.
 * The choice is saved per device; dark is applied with the "partner-dark"
 * class on <html> (so sheets rendered in portals are themed too) and only
 * while a partner layout is mounted.
 */
const KEY = 'delivery_app_theme';
const EVENT = 'partner-theme-change';
export const THEME_OPTIONS = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'system', label: 'System default', note: 'Follows your phone setting' },
];

export const getPartnerTheme = () => {
    try {
        const v = localStorage.getItem(KEY);
        return THEME_OPTIONS.some((o) => o.value === v) ? v : 'light';
    } catch {
        return 'light';
    }
};

export const setPartnerTheme = (value) => {
    try { localStorage.setItem(KEY, value); } catch { /* private mode */ }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: value }));
};

const systemPrefersDark = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches;

/** Current saved choice; re-renders when it changes */
export const usePartnerTheme = () => {
    const [theme, setTheme] = useState(getPartnerTheme);
    useEffect(() => {
        const onChange = () => setTheme(getPartnerTheme());
        window.addEventListener(EVENT, onChange);
        window.addEventListener('storage', onChange);
        return () => {
            window.removeEventListener(EVENT, onChange);
            window.removeEventListener('storage', onChange);
        };
    }, []);
    return theme;
};

/** Call in the partner layout: applies dark mode while mounted, removes it on leave */
export const useApplyPartnerTheme = () => {
    const theme = usePartnerTheme();
    const [systemDark, setSystemDark] = useState(systemPrefersDark);

    useEffect(() => {
        const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
        if (!mq) return undefined;
        const onChange = (e) => setSystemDark(e.matches);
        mq.addEventListener?.('change', onChange);
        return () => mq.removeEventListener?.('change', onChange);
    }, []);

    const dark = theme === 'dark' || (theme === 'system' && systemDark);
    useEffect(() => {
        const root = document.documentElement;
        root.classList.toggle('partner-dark', dark);
        const meta = document.querySelector('meta[name="theme-color"]');
        const prevColor = meta?.getAttribute('content');
        if (meta && dark) meta.setAttribute('content', '#121016');
        return () => {
            root.classList.remove('partner-dark');
            if (meta && prevColor) meta.setAttribute('content', prevColor);
        };
    }, [dark]);
    return dark;
};
