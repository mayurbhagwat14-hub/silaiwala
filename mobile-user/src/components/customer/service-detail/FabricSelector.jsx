// Port of components/service-detail/FabricSelector.jsx
import React, { useState, useEffect } from 'react';
import { Scissors, ShoppingBag, ChevronRight, X, Layers, Check } from 'lucide-react-native';
import { cn } from '../../../lib/cn';
import SafeImg from '../../common/SafeImg';
import api from '../../../lib/api';
import { getImageUrl } from '../../../utils/imageUrl';
import { Sheet } from '../../ui/Sheet';
import Spin from '../../ui/Spin';
import { Box, Txt, Btn, Img, I, Scroll } from '../../ui/primitives';

const FabricSelector = ({ selected, onSelect, selectedFabric, onSelectFabric, tailor }) => {
  const [showFabricPicker, setShowFabricPicker] = useState(false);
  const [fabrics, setFabrics] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!tailor?._id || !showFabricPicker) return;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await api.get(`/tailors/${tailor._id}/fabrics`);
        if (response.data.success) setFabrics(response.data.data);
      } catch (_) {
        setError('Failed to load fabrics. Please try again.');
      } finally {
        setIsLoading(false);
      }
    })();
  }, [tailor?._id, showFabricPicker]);

  return <Box className="relative">
            <Box className="mb-3 flex items-center gap-2.5">
                <Box className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3E9F8] text-[#6A2385]">
                    <I icon={Layers} size={18} />
                </Box>
                <Box className="min-w-0">
                    <Txt className="text-[16.5px] font-bold leading-tight text-[#1A1523]">Fabric Source</Txt>
                    <Txt className="text-[13px] text-gray-500">Use your own fabric or buy from the tailor</Txt>
                </Box>
            </Box>

            <Box className="grid grid-cols-2 gap-3">
                {[{
        key: 'customer',
        icon: Scissors,
        title: "I'll Provide Fabric",
        sub: 'Use my own fabric · we pick it up'
      }, {
        key: 'platform',
        icon: ShoppingBag,
        title: 'Buy from Tailor',
        sub: "Choose from the tailor's fabrics"
      }].map(opt => {
        const active = selected === opt.key;
        const Icon = opt.icon;
        return <Btn key={opt.key} onPress={() => {
          onSelect(opt.key);
          if (opt.key === 'platform' && !selectedFabric && tailor) setShowFabricPicker(true);
        }} className={cn('relative flex items-center gap-2.5 rounded-2xl p-2.5 pr-3 text-left', active ? 'bg-[#FBF7FD] ring-[1.5px] ring-[#CBA8DD]' : 'bg-white ring-1 ring-[#EFE8F4]')}>
                            {active && <Box className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#6A2385] text-white ring-2 ring-white">
                                    <I icon={Check} size={11} strokeWidth={3} />
                                </Box>}
                            <Box className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', active ? 'bg-gradient-to-br from-[#8A3FA6] to-[#5A1A78] text-white' : 'bg-[#F3E9F8] text-[#6A2385]')}>
                                <I icon={Icon} size={17} />
                            </Box>
                            <Box className="min-w-0">
                                <Txt className="block text-[14px] font-bold leading-tight text-[#1A1523]">{opt.title}</Txt>
                                <Txt className="mt-0.5 block text-[12px] leading-snug text-gray-500">{opt.sub}</Txt>
                            </Box>
                        </Btn>;
      })}
            </Box>

            {/* Selected Fabric Info (NEW) */}
            {selectedFabric && selected === 'platform' ? <Box className="mt-3 flex items-center gap-3 rounded-2xl bg-[#FBF7FD] p-3 ring-1 ring-[#E4D6EC]">
                    <Box className="w-12 h-12 rounded-lg overflow-hidden border border-gray-200">
                        <SafeImg src={selectedFabric.image || selectedFabric.images?.[0]} fallbackText={selectedFabric.name} alt={selectedFabric.name} className="w-full h-full object-cover" />
                    </Box>
                    <Box className="flex-1">
                        <Txt className="text-[11.5px] text-gray-500 uppercase font-bold tracking-tight">Selected Fabric</Txt>
                        <Txt className="text-xs font-bold text-gray-900">{selectedFabric.name}</Txt>
                    </Box>
                    <Box className="text-right flex flex-col items-end">
                        <Txt className="text-xs font-bold text-primary">₹{selectedFabric.price}</Txt>
                        <Btn onPress={() => setShowFabricPicker(true)} className="text-[10.5px] text-primary font-bold underline mt-1">
                            Change
                        </Btn>
                    </Box>
                </Box> : selected === 'platform' && !selectedFabric && <Box className="mt-3">
                    {!tailor ? <Box className="p-3 bg-amber-50 rounded-xl border border-amber-100 text-center">
                            <Txt className="text-[11.5px] text-amber-700 font-medium">Please select a tailor first to see their available fabrics.</Txt>
                        </Box> : <Btn onPress={() => setShowFabricPicker(true)} className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#8A3FA6] to-[#5A1A78] p-3 text-[14px] font-semibold text-white shadow-md active:scale-95">
                            <Txt>Select Fabric from {tailor.shopName || 'Tailor Partner'}</Txt> <I icon={ChevronRight} size={14} />
                        </Btn>}
                </Box>}

      <Sheet visible={showFabricPicker && !!tailor} onClose={() => setShowFabricPicker(false)} className="bg-white w-full rounded-t-3xl p-6 pb-12" backdropClassName="bg-black/50">
        <Box className="flex justify-between items-center mb-6">
          <Box className="flex-1">
            <Txt className="text-lg font-bold text-gray-900">Fabrics by {tailor?.shopName || 'Tailor Partner'}</Txt>
            <Txt className="text-xs text-gray-500">Pick a fabric for your outfit</Txt>
          </Box>
          <Btn onPress={() => setShowFabricPicker(false)} className="p-2 bg-gray-100 rounded-full">
            <I icon={X} size={20} />
          </Btn>
        </Box>
        <Scroll style={{ maxHeight: 480 }} contentClassName="pb-4">
          {isLoading ? (
            <Box className="flex flex-col items-center justify-center py-12 gap-3">
              <Spin size={32} color="#843D9B" />
              <Txt className="text-[11.5px] font-bold text-gray-400 uppercase tracking-widest">Fetching Fabrics...</Txt>
            </Box>
          ) : error ? (
            <Box className="items-center py-8">
              <Txt className="text-xs text-red-500 font-medium">{error}</Txt>
              <Btn onPress={() => setShowFabricPicker(false)} className="mt-4 text-[11.5px] font-black uppercase text-primary underline">Go Back</Btn>
            </Box>
          ) : fabrics.length === 0 ? (
            <Box className="items-center py-12 px-6">
              <Box className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-4">
                <I icon={ShoppingBag} size={24} color="#d1d5db" />
              </Box>
              <Txt className="text-gray-400 text-xs font-medium text-center">No fabrics available from this tailor at the moment.</Txt>
            </Box>
          ) : (
            <Box className="grid grid-cols-2 gap-4">
              {fabrics.map((fabric) => (
                <Btn key={fabric._id} onPress={() => { onSelectFabric(fabric); setShowFabricPicker(false); }} className={`p-2 rounded-2xl border text-left ${selectedFabric?._id === fabric._id ? 'border-[#CBA8DD] bg-primary-soft' : 'border-gray-100'}`}>
                  <Box className="aspect-square rounded-xl overflow-hidden mb-2 border border-gray-50">
                    <Img src={getImageUrl(fabric.image || fabric.images?.[0])} alt={fabric.name} className="w-full h-full object-cover" />
                  </Box>
                  <Txt className="text-[12.5px] font-bold text-gray-800 truncate">{fabric.name}</Txt>
                  <Txt className="text-[11.5px] font-bold text-primary">₹{fabric.price}</Txt>
                </Btn>
              ))}
            </Box>
          )}
        </Scroll>
      </Sheet>
        </Box>;
};

export default FabricSelector;
