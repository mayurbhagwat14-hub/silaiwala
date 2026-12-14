import React from 'react';
import { Wallet, Check } from 'lucide-react';
import { walletSplit } from '../utils/walletSplit';

const money = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

/** "Use wallet balance" checkbox row shown above a pay button; hidden when the wallet is empty */
const WalletPayToggle = ({ balance, due, checked, onChange, className = '' }) => {
    if (!(balance > 0) || !(due > 0)) return null;
    const { fromWallet, online, coversAll } = walletSplit(balance, due, checked);
    return (
        <button
            type="button"
            onClick={() => onChange(!checked)}
            aria-pressed={checked}
            className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 transition-colors ${checked ? 'bg-[#FBF7FD] ring-[#D9C4E6]' : 'bg-white ring-gray-200'} ${className}`}
        >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3E9F9] text-[#6A2A8C]">
                <Wallet size={17} />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-bold text-[#1A1523]">Use wallet balance</span>
                <span className="block text-[12px] text-gray-500">
                    {checked
                        ? (coversAll ? `${money(fromWallet)} from wallet · nothing to pay online` : `${money(fromWallet)} from wallet · ${money(online)} online`)
                        : `Available ${money(balance)}`}
                </span>
            </span>
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${checked ? 'bg-[#843D9B] text-white' : 'ring-2 ring-gray-300'}`}>
                {checked && <Check size={14} strokeWidth={3} />}
            </span>
        </button>
    );
};

export default WalletPayToggle;
