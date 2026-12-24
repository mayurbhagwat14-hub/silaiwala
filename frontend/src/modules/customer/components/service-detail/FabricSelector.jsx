import React, { useState, useEffect } from 'react';
import { Scissors, ShoppingBag, ChevronRight, X, Loader2, Layers, Check } from 'lucide-react';
import { cn } from '../../../../utils/cn';
import api from '../../../../utils/api';
import SafeImg from '../../../../components/Common/SafeImg';

const FabricSelector = ({ selected, onSelect, selectedFabric, onSelectFabric, tailor }) => {
    const [showFabricPicker, setShowFabricPicker] = useState(false);
    const [fabrics, setFabrics] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchFabrics = async () => {
            if (!tailor?._id || !showFabricPicker) return;
            
            setIsLoading(true);
            setError(null);
            try {
                const response = await api.get(`/tailors/${tailor._id}/fabrics`);
                if (response.data.success) {
                    setFabrics(response.data.data);
                }
            } catch (err) {
                console.error('Error fetching fabrics:', err);
                setError('Failed to load fabrics. Please try again.');
            } finally {
                setIsLoading(false);
            }
        };

        fetchFabrics();
    }, [tailor?._id, showFabricPicker]);

    return (
        <div className="relative">
            <div className="mb-3 flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3E9F8] text-[#6A2385]">
                    <Layers size={18} />
                </span>
                <div className="min-w-0">
                    <h3 className="text-[16.5px] font-bold leading-tight text-[#1A1523]">Fabric Source</h3>
                    <p className="text-[13px] text-gray-500">Use your own fabric or buy from the tailor</p>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
                {[
                    { key: 'customer', icon: Scissors, title: "I'll Provide Fabric", sub: 'Use my own fabric · we pick it up' },
                    { key: 'platform', icon: ShoppingBag, title: 'Buy from Tailor', sub: "Choose from the tailor's fabrics" },
                ].map((opt) => {
                    const active = selected === opt.key;
                    const Icon = opt.icon;
                    return (
                        <button
                            key={opt.key}
                            type="button"
                            onClick={() => {
                                onSelect(opt.key);
                                if (opt.key === 'platform' && !selectedFabric && tailor) setShowFabricPicker(true);
                            }}
                            className={cn(
                                'relative flex items-center gap-2.5 rounded-2xl p-2.5 pr-3 text-left transition-all',
                                active ? 'bg-[#FBF7FD] ring-[1.5px] ring-[#CBA8DD]' : 'bg-white ring-1 ring-[#EFE8F4] hover:ring-[#D9C2E6]'
                            )}
                        >
                            {active && (
                                <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#6A2385] text-white ring-2 ring-white">
                                    <Check size={11} strokeWidth={3} />
                                </span>
                            )}
                            <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', active ? 'bg-gradient-to-br from-[#8A3FA6] to-[#5A1A78] text-white' : 'bg-[#F3E9F8] text-[#6A2385]')}>
                                <Icon size={17} />
                            </span>
                            <span className="min-w-0">
                                <span className="block text-[14px] font-bold leading-tight text-[#1A1523]">{opt.title}</span>
                                <span className="mt-0.5 block text-[12px] leading-snug text-gray-500">{opt.sub}</span>
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Selected Fabric Info (NEW) */}
            {selectedFabric && selected === 'platform' ? (
                <div className="mt-3 flex items-center gap-3 rounded-2xl bg-[#FBF7FD] p-3 ring-1 ring-[#E4D6EC] animate-in fade-in slide-in-from-top-2">
                    <div className="w-12 h-12 rounded-lg overflow-hidden border border-gray-200">
                        <SafeImg src={selectedFabric.image || selectedFabric.images?.[0]} fallbackText={selectedFabric.name} alt={selectedFabric.name} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1">
                        <p className="text-[11.5px] text-gray-500 uppercase font-bold tracking-tight">Selected Fabric</p>
                        <h4 className="text-xs font-bold text-gray-900">{selectedFabric.name}</h4>
                    </div>
                    <div className="text-right flex flex-col items-end">
                        <p className="text-xs font-bold text-primary">₹{selectedFabric.price}</p>
                        <button
                            onClick={() => setShowFabricPicker(true)}
                            className="text-[10.5px] text-primary font-bold underline mt-1"
                        >
                            Change
                        </button>
                    </div>
                </div>
            ) : selected === 'platform' && !selectedFabric && (
                <div className="mt-3">
                    {!tailor ? (
                        <div className="p-3 bg-amber-50 rounded-xl border border-amber-100 text-center">
                            <p className="text-[11.5px] text-amber-700 font-medium">Please select a tailor first to see their available fabrics.</p>
                        </div>
                    ) : (
                        <button
                            onClick={() => setShowFabricPicker(true)}
                            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#8A3FA6] to-[#5A1A78] p-3 text-[14px] font-semibold text-white shadow-md transition-transform active:scale-95"
                        >
                            Select Fabric from {tailor.shopName || 'Tailor Partner'} <ChevronRight size={14} />
                        </button>
                    )}
                </div>
            )}

            {/* Fabric Picker Modal (Simplified) */}
            {showFabricPicker && tailor && (
                <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-end justify-center p-4">
                    <div className="bg-white w-full max-w-md rounded-t-3xl p-6 pb-12 animate-in slide-in-from-bottom duration-300">
                        <div className="flex justify-between items-center mb-6">
                            <div>
                                <h3 className="text-lg font-bold text-gray-900">Fabrics by {tailor.shopName || 'Tailor Partner'}</h3>
                                <p className="text-xs text-gray-500">Pick a fabric for your outfit</p>
                            </div>
                            <button onClick={() => setShowFabricPicker(false)} className="p-2 bg-gray-100 rounded-full">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="max-h-[60vh] overflow-y-auto no-scrollbar pb-4">
                            {isLoading ? (
                                <div className="flex flex-col items-center justify-center py-12 gap-3">
                                    <Loader2 className="animate-spin text-primary" size={32} />
                                    <p className="text-[11.5px] font-bold text-gray-400 uppercase tracking-widest">Fetching Fabrics...</p>
                                </div>
                            ) : error ? (
                                <div className="text-center py-8">
                                    <p className="text-xs text-error font-medium">{error}</p>
                                    <button 
                                        onClick={() => setShowFabricPicker(false)}
                                        className="mt-4 text-[11.5px] font-black uppercase text-primary underline"
                                    >
                                        Go Back
                                    </button>
                                </div>
                            ) : fabrics.length === 0 ? (
                                <div className="text-center py-12 px-6">
                                    <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
                                        <ShoppingBag size={24} className="text-gray-300" />
                                    </div>
                                    <p className="text-gray-400 text-xs font-medium">No fabrics available from this tailor at the moment.</p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 gap-4">
                                    {fabrics.map(fabric => (
                                        <div
                                            key={fabric._id}
                                            onClick={() => {
                                                onSelectFabric(fabric);
                                                setShowFabricPicker(false);
                                            }}
                                            className={cn(
                                                "p-2 rounded-2xl border transition-all cursor-pointer group",
                                                selectedFabric?._id === fabric._id ? "border-[#CBA8DD] bg-primary-soft" : "border-gray-100 hover:border-gray-200"
                                            )}
                                        >
                                            <div className="aspect-square rounded-xl overflow-hidden mb-2 border border-gray-50">
                                                <SafeImg src={fabric.image || fabric.images?.[0]} fallbackText={fabric.name} alt={fabric.name} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                                            </div>
                                            <h4 className="text-[12.5px] font-bold text-gray-800 truncate">{fabric.name}</h4>
                                            <p className="text-[11.5px] font-bold text-primary">₹{fabric.price}</p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default FabricSelector;
