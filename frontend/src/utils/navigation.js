/**
 * Resolves a safe in-app fallback route when browser history has no prior entry
 * (e.g. direct URL load, page refresh, deep link, or replace-navigated redirect).
 */
export const getDefaultBackPath = (pathname = '') => {
    if (pathname.startsWith('/partner')) return '/partner';
    if (pathname.startsWith('/delivery')) return '/delivery';
    if (pathname.startsWith('/executive')) return '/executive';
    if (pathname.startsWith('/admin')) return '/admin';
    if (pathname.startsWith('/user')) return '/user';
    return '/';
};

/**
 * Navigates back one step in React Router history when an in-app entry exists;
 * otherwise navigates to `fallback` (or role home) so back buttons never stall or exit the app.
 */
export const safeBack = (navigate, fallback) => {
    if (typeof navigate !== 'function') return;

    const hasInAppHistory =
        typeof window !== 'undefined' &&
        typeof window.history?.state?.idx === 'number' &&
        window.history.state.idx > 0;

    if (hasInAppHistory) {
        navigate(-1);
        return;
    }

    const target =
        fallback ||
        getDefaultBackPath(typeof window !== 'undefined' ? window.location.pathname : '');
    navigate(target, { replace: true });
};
