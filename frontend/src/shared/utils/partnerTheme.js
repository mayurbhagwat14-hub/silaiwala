import { useEffect, useState } from 'react';
import '../styles/partnerDark.css';

/**
 * Light / dark / system theme for the partner apps ("delivery", "executive") and the
 * customer app ("customer", applied with the "customer-dark" class).
 * The choice is saved per app on the device; dark is applied with the "partner-dark"
 * class on <html> (so sheets rendered in portals are themed too) and only
 * while a partner layout is mounted.
 */
const keyFor = (app) => `${app}_app_theme`;
const EVENT = 'partner-theme-change';
export const THEME_OPTIONS = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'system', label: 'System default', note: 'Follows your phone setting' },
];

export const getPartnerTheme = (app) => {
    try {
        const v = localStorage.getItem(keyFor(app));
        return THEME_OPTIONS.some((o) => o.value === v) ? v : 'light';
    } catch {
        return 'light';
    }
};

export const setPartnerTheme = (app, value) => {
    try { localStorage.setItem(keyFor(app), value); } catch { /* private mode */ }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: value }));
};

const systemPrefersDark = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches;

/** Current saved choice; re-renders when it changes */
export const usePartnerTheme = (app) => {
    const [theme, setTheme] = useState(() => getPartnerTheme(app));
    useEffect(() => {
        const onChange = () => setTheme(getPartnerTheme(app));
        window.addEventListener(EVENT, onChange);
        window.addEventListener('storage', onChange);
        return () => {
            window.removeEventListener(EVENT, onChange);
            window.removeEventListener('storage', onChange);
        };
    }, [app]);
    return theme;
};

/** Call in the app's layout: applies dark mode while mounted, removes it on leave */
export const useApplyPartnerTheme = (app, darkClass = 'partner-dark') => {
    const theme = usePartnerTheme(app);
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
        root.classList.toggle(darkClass, dark);
        const meta = document.querySelector('meta[name="theme-color"]');
        const prevColor = meta?.getAttribute('content');
        if (meta && dark) meta.setAttribute('content', '#121016');
        return () => {
            root.classList.remove(darkClass);
            if (meta && prevColor) meta.setAttribute('content', prevColor);
        };
    }, [dark, darkClass]);
    return dark;
};
