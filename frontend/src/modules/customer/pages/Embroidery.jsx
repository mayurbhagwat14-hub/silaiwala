import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '../../../utils/cn';
import api from '../../../utils/api';
import DesignDetailModal from '../components/DesignDetailModal';
import { getPendingEmbroidery, setPendingEmbroidery } from '../utils/pendingEmbroidery';

import { ArrowLeft, Sparkles, Scissors, ShoppingBag, CheckCircle2, ChevronRight, Info, Loader2, Feather } from 'lucide-react';

const EmbroideryPage = () => {
    const navigate = useNavigate();
    // { categoryId: [design] } — restored from the session so coming back keeps the picks
    const [selectedDesigns, setSelectedDesigns] = useState(() => getPendingEmbroidery().reduce((acc, a) => {
        const cat = a.categoryId || 'general';
        (acc[cat] = acc[cat] || []).push({ id: a._id, name: a.name, price: a.price, image: a.image, categoryId: cat, category: a.category });
        return acc;
    }, {}));
    const [categories, setCategories] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [detailDesign, setDetailDesign] = useState(null);
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);

    useEffect(() => {
        const fetchAddons = async () => {
            try {
                const res = await api.get('/style-addons?isActive=true&addonType=embroidery');
                if (res.data.success) {
                    // Group add-ons by category
                    const grouped = res.data.data.reduce((acc, addon) => {
                        const cat = addon.category || 'General';
                        if (!acc[cat]) {
                            acc[cat] = {
                                id: cat.toLowerCase().replace(/\s+/g, '-'),
                                name: cat,
                                description: `Premium ${cat} additions & finishes`,
                                designs: []
                            };
                        }
                        acc[cat].designs.push({
                            id: addon._id,
                            name: addon.name,
                            price: addon.price,
                            image: addon.image,
                            description: addon.description,
                            referenceImages: addon.referenceImages,
                            categoryId: cat.toLowerCase().replace(/\s+/g, '-'),
                            category: cat
                        });
                        return acc;
                    }, {});
                    setCategories(Object.values(grouped).sort((a, b) => a.name.localeCompare(b.name)));
                }
            } catch (error) {
                console.error('Failed to fetch embellishments:', error);
            } finally {
                setIsLoading(false);
            }
        };

        fetchAddons();
    }, []);

    const toggleDesign = (categoryId, design) => {
        setSelectedDesigns(prev => {
            const current = prev[categoryId] || [];
            if (current.find(d => d.id === design.id)) {
                return { ...prev, [categoryId]: current.filter(d => d.id !== design.id) };
            }
            return { ...prev, [categoryId]: [...current, design] };
        });
    };

    const picked = Object.values(selectedDesigns).flat();
    const total = picked.reduce((sum, d) => sum + (Number(d.price) || 0), 0);

    // Keep picks for the next stitching service the customer configures
    useEffect(() => {
        setPendingEmbroidery(picked.map((d) => ({
            _id: d.id,
            name: d.name,
            price: Number(d.price) || 0,
            image: d.image,
            category: d.category,
            categoryId: d.categoryId,
            addonType: 'embroidery',
        })));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedDesigns]);

    return (
        <div className="min-h-screen bg-white pb-40 font-sans selection:bg-[#843D9B] selection:text-white">
            {/* Header */}
            <div className="sticky top-0 z-50 bg-white/80 backdrop-blur-xl border-b border-gray-100">
                <div className="px-5 py-6 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <button onClick={() => navigate('/user')} className="p-2 -ml-2 rounded-full hover:bg-gray-100 transition-all active:scale-90">
                            <ArrowLeft size={22} className="text-gray-900" />
                        </button>
                        <div>
                            <h1 className="text-lg font-black text-gray-900 leading-none">Embroidery Hub</h1>
                            <p className="text-[11.5px] text-primary font-bold uppercase tracking-widest mt-1">Custom Art for your outfits</p>
                        </div>
                    </div>
                    <div className="w-10 h-10 rounded-2xl bg-[#843D9B] flex items-center justify-center text-[#E2C17D] shadow-lg shadow-[#843D9B]/20">
                        <Feather size={20} />
                    </div>
                </div>
            </div>

            <div className="max-w-2xl mx-auto px-4 mt-6 space-y-8">
                {isLoading ? (
                    <div className="flex flex-col items-center justify-center py-20">
                        <Loader2 className="w-8 h-8 text-primary animate-spin" />
                        <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mt-4">Loading Designs...</p>
                    </div>
                ) : categories.length > 0 ? (
                    categories.map((category) => (
                        <section key={category.id} className="space-y-4">
                            <div className="flex justify-between items-end px-2">
                                <div>
                                    <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest">{category.name}</h3>
                                    <p className="text-[11.5px] text-gray-400 font-bold">{category.description}</p>
                                </div>
                                {selectedDesigns[category.id]?.length > 0 && (
                                    <span className="text-[11.5px] font-black text-primary bg-indigo-50 px-2 py-0.5 rounded-full uppercase">
                                        {selectedDesigns[category.id].length} Selected
                                    </span>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                {category.designs.map((design) => {
                                    const isSelected = selectedDesigns[category.id]?.find(d => d.id === design.id);
                                    return (
                                        <motion.div
                                            key={design.id}
                                            whileTap={{ scale: 0.98 }}
                                            onClick={() => {
                                                setDetailDesign(design);
                                                setIsDetailModalOpen(true);
                                            }}
                                            className={cn(
                                                "relative bg-white rounded-[2rem] overflow-hidden border transition-all cursor-pointer group",
                                                isSelected ? "border-primary shadow-md ring-1 ring-primary/20" : "border-gray-100 shadow-sm hover:border-indigo-200"
                                            )}
                                        >
                                            <div className="aspect-[4/3] relative">
                                                <img src={design.image} alt={design.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                                                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                                                {isSelected && (
                                                    <div className="absolute top-3 right-3 bg-primary text-white p-1 rounded-full shadow-lg">
                                                        <CheckCircle2 size={14} />
                                                    </div>
                                                )}
                                                <div className="absolute bottom-3 left-4">
                                                    <p className="text-[12.5px] font-black text-white uppercase tracking-wider">{design.name}</p>
                                                    <p className="text-[11.5px] font-bold text-white/80">₹{design.price}</p>
                                                </div>
                                            </div>
                                        </motion.div>
                                    );
                                })}
                            </div>
                        </section>
                    ))
                ) : (
                    <div className="bg-white rounded-[2rem] p-10 text-center border border-dashed border-gray-200">
                        <Sparkles className="w-10 h-10 text-gray-200 mx-auto mb-4" />
                        <h3 className="text-sm font-black text-gray-900 uppercase">No Designs Available</h3>
                        <p className="text-[11.5px] text-gray-400 mt-2">Come back later for new premium embellishments.</p>
                    </div>
                )}

                {/* Info Card */}
                <div className="bg-white rounded-[2rem] p-6 shadow-sm border border-gray-100 mb-10">
                    <div className="flex items-center gap-3 mb-4">
                        <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-primary">
                            <Info size={18} />
                        </div>
                        <div>
                            <h3 className="text-xs font-black text-gray-900 uppercase tracking-widest">Pricing Policy</h3>
                            <p className="text-[11.5px] text-gray-400 font-bold">Standard rates per outfit</p>
                        </div>
                    </div>
                    <p className="text-[12.5px] text-gray-500 font-medium leading-relaxed">
                        Embellishment prices are indicative and may vary based on the length and density of the work. Our master will provide a final quote upon fabric inspection.
                    </p>
                </div>
            </div>



            {/* Selection bar → pick the outfit to stitch with these designs */}
            <AnimatePresence>
                {picked.length > 0 && (
                    <motion.div
                        initial={{ y: 80, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 80, opacity: 0 }}
                        className="fixed inset-x-0 bottom-0 z-[60] border-t border-gray-100 bg-white px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-10px_30px_-20px_rgba(42,15,56,0.5)]"
                    >
                        <div className="mx-auto flex max-w-2xl items-center gap-3">
                            <div className="min-w-0 flex-1">
                                <p className="text-[12.5px] font-semibold text-gray-500">{picked.length} design{picked.length > 1 ? 's' : ''} selected</p>
                                <p className="text-[20px] font-extrabold leading-tight text-[#1A1523]">+₹{total.toLocaleString('en-IN')}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedDesigns({})}
                                className="shrink-0 rounded-full px-3 py-2 text-[13.5px] font-semibold text-gray-500 hover:bg-gray-50"
                            >
                                Clear
                            </button>
                            <button
                                type="button"
                                onClick={() => navigate('/user/services')}
                                className="flex shrink-0 items-center gap-1 rounded-full bg-[#843D9B] px-5 py-3 text-[14.5px] font-bold text-white shadow-lg shadow-[#843D9B]/25 active:scale-95"
                            >
                                Choose Outfit <ChevronRight size={17} />
                            </button>
                        </div>
                        <p className="mx-auto mt-1.5 max-w-2xl text-[11.5px] text-gray-400">Designs will be added to the next outfit you configure.</p>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Design Detail Modal */}
            {isDetailModalOpen && detailDesign && (
                <DesignDetailModal 
                    design={detailDesign}
                    isSelected={selectedDesigns[detailDesign.categoryId]?.find(d => d.id === detailDesign.id)}
                    onToggle={() => toggleDesign(detailDesign.categoryId, detailDesign)}
                    onClose={() => setIsDetailModalOpen(false)}
                />
            )}
        </div>
    );
};

export default EmbroideryPage;
