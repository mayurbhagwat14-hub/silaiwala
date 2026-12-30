// Port of the parts of shared/components/PartnerUI.jsx used by customer pages, plus the page shell
// (fixed header / scrolling body / fixed footer) those pages build with sticky and fixed on the web.
import React from 'react';
import { RefreshControl } from 'react-native';
import { ArrowLeft, X } from 'lucide-react-native';
import { useNavigate } from '../../lib/nav';
import { safeBack } from '../../utils/navigation';
import Screen from '../common/Screen';
import { Sheet as BaseSheet } from '../ui/Sheet';
import Spin from '../ui/Spin';
import { Box, Txt, Btn, I, Scroll } from '../ui/primitives';

export const Page = ({ header, footer, bg = 'bg-white', contentClassName = '', scrollRef, onRefresh, refreshing = false, children }) => (
  <Screen className="bg-white">
    {header}
    <Scroll
      ref={scrollRef}
      className={`flex-1 ${bg}`}
      contentClassName="grow"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#6A2A8C']} /> : undefined}
    >
      <Box className={`text-[#1E1529] ${contentClassName}`}>{children}</Box>
    </Scroll>
    {footer}
  </Screen>
);

/** Bar with a back arrow, title, optional second line and right slot. */
export const TopBar = ({ title, subtitle, onBack, right = null }) => (
  <Box className="flex items-center gap-3 border-b border-[#F3ECF7] bg-white px-4 py-3">
    <Btn onPress={onBack} accessibilityLabel="Go back" className="-ml-1.5 flex h-9 w-9 items-center justify-center rounded-full">
      <I icon={ArrowLeft} size={21} color="#1E1529" />
    </Btn>
    <Box className="min-w-0 flex-1">
      <Txt className="text-[18px] font-bold leading-tight text-[#1E1529]" numberOfLines={1}>{title}</Txt>
      {subtitle ? <Txt className="text-[13px] text-gray-500" numberOfLines={1}>{subtitle}</Txt> : null}
    </Box>
    {right}
  </Box>
);

export const PageHeader = ({ title, onBack, right = null, backTo }) => {
  const navigate = useNavigate();
  return <TopBar title={title} right={right} onBack={onBack || (() => (backTo ? navigate(backTo) : safeBack(navigate)))} />;
};

export const Loading = ({ label = 'Loading…' }) => (
  <Box className="flex flex-1 flex-col items-center justify-center gap-3 py-24">
    <Spin size={32} color="#6A2A8C" />
    {label ? <Txt className="text-sm font-medium text-gray-500">{label}</Txt> : null}
  </Box>
);

export const EmptyState = ({ icon, title, subtitle }) => (
  <Box className="flex flex-col items-center rounded-2xl border border-dashed border-[#E3D3EE] bg-white px-6 py-12 text-center">
    {icon && (
      <Box className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F5EEF9]">
        <I icon={icon} size={22} color="#6A2A8C" />
      </Box>
    )}
    <Txt className="text-sm font-semibold text-[#1E1529]">{title}</Txt>
    {subtitle && <Txt className="mt-1 text-xs text-gray-500">{subtitle}</Txt>}
  </Box>
);

/** Bottom sheet with a title row and an optional sticky footer. */
export const Sheet = ({ open, onClose, title, subtitle, icon, children, footer }) => (
  <BaseSheet visible={!!open} onClose={onClose} className="bg-white rounded-t-[28px]" backdropClassName="bg-[#1E1529]/55">
    <Box className="px-5 pb-3 pt-2.5">
      <Box className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#E3D6EC]" style={{ width: 40 }} />
      <Box className="flex items-center gap-3">
        {icon && (
          <Box className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F5EEF9]">
            <I icon={icon} size={19} color="#6A2A8C" />
          </Box>
        )}
        <Box className="min-w-0 flex-1">
          <Txt className="text-[17.5px] font-bold text-[#1E1529]" numberOfLines={1}>{title}</Txt>
          {subtitle ? <Txt className="text-[13.5px] text-gray-500" numberOfLines={1}>{subtitle}</Txt> : null}
        </Box>
        <Btn onPress={onClose} accessibilityLabel="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F6F2F9]">
          <I icon={X} size={18} color="#4B3A57" />
        </Btn>
      </Box>
    </Box>
    <Scroll style={{ flexGrow: 0, flexShrink: 1 }} contentClassName="px-5 pb-5">{children}</Scroll>
    {footer ? <Box className="border-t border-[#F3ECF7] px-5 pb-4 pt-3">{footer}</Box> : null}
  </BaseSheet>
);
