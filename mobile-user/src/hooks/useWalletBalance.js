// Port of modules/customer/hooks/useWalletBalance.js
import { useCallback, useEffect, useState } from 'react';
import api from '../lib/api';

const readBalance = () => api.get('/wallet/dashboard')
    .then((res) => Math.floor(Number(res.data?.data?.balance) || 0))
    .catch(() => 0);

/** Customer wallet balance (₹). `refresh` re-reads it, e.g. after a payment. */
const useWalletBalance = (enabled = true) => {
    const [balance, setBalance] = useState(0);
    const refresh = useCallback(() => readBalance().then(setBalance), []);
    useEffect(() => {
        if (!enabled) return undefined;
        let alive = true;
        readBalance().then((b) => { if (alive) setBalance(b); });
        return () => { alive = false; };
    }, [enabled]);
    return { balance, refresh };
};

export default useWalletBalance;
