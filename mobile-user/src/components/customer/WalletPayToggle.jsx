// Port of modules\customer\components\WalletPayToggle.jsx (converted with scripts/web2rn.js, then reviewed)
import React from "react";
import { Wallet, Check } from "lucide-react-native";
import { walletSplit } from '../../utils/walletSplit';
import { Box, Btn, Txt, I, Scroll } from '../ui/primitives';
const money = n => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

/** "Use wallet balance" checkbox row shown above a pay button; hidden when the wallet is empty */
const WalletPayToggle = ({
  balance,
  due,
  checked,
  onChange,
  className = ''
}) => {
  if (!(balance > 0) || !(due > 0)) return null;
  const {
    fromWallet,
    online,
    coversAll
  } = walletSplit(balance, due, checked);
  return <Btn onPress={() => onChange(!checked)} aria-pressed={checked} className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 transition-colors ${checked ? 'bg-[#FBF7FD] ring-[#D9C4E6]' : 'bg-white ring-gray-200'} ${className}`}>
            <Box className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3E9F9] text-[#6A2A8C]">
                <I icon={Wallet} size={17} />
            </Box>
            <Box className="min-w-0 flex-1">
                <Txt className="block text-[13.5px] font-bold text-[#1A1523]">Use wallet balance</Txt>
                <Txt className="block text-[12px] text-gray-500">
                    {checked ? coversAll ? `${money(fromWallet)} from wallet · nothing to pay online` : `${money(fromWallet)} from wallet · ${money(online)} online` : `Available ${money(balance)}`}
                </Txt>
            </Box>
            <Box className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${checked ? 'bg-[#843D9B] text-white' : 'ring-2 ring-gray-300'}`}>
                {checked && <I icon={Check} size={14} strokeWidth={3} />}
            </Box>
        </Btn>;
};
export default WalletPayToggle;