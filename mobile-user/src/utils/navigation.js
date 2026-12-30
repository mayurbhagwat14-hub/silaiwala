// Port of utils/navigation.js: go back when there is a previous screen, otherwise open `fallback`.
import { router } from 'expo-router';

export const safeBack = (navigate, fallback = '/user') => {
  if (typeof navigate !== 'function') return;
  if (router.canGoBack()) navigate(-1);
  else navigate(fallback, { replace: true });
};
