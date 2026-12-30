// Port of modules/customer/utils/walletSplit.js
/** Wallet split for an amount due: what the wallet covers and what is left to pay online */
export const walletSplit = (balance, due, useWallet) => {
    const fromWallet = useWallet ? Math.min(Math.floor(Number(balance) || 0), Math.round(Number(due) || 0)) : 0;
    const online = Math.max(0, Math.round(Number(due) || 0) - fromWallet);
    return { fromWallet, online, coversAll: fromWallet > 0 && online === 0 };
};
