import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ShoppingBag, LayoutGrid } from 'lucide-react';
import { DressFormIcon, AlterationIcon, LehengaIcon, FlowerIcon, FabricIcon } from './ServiceIcons';

const BagIcon = ({ size }) => <ShoppingBag size={size} strokeWidth={1.4} />;
const MoreIcon = ({ size }) => <LayoutGrid size={size} strokeWidth={1.4} />;

/** Quick shortcuts under the hero — horizontal slider, ~4.5 visible on a phone. */
const ITEMS = [
    { label: 'Stitching', icon: DressFormIcon, to: '/user/services' },
    { label: 'Alteration', icon: AlterationIcon, to: '/user/alteration' },
    { label: 'Bridal\nWear', icon: LehengaIcon, to: '/user/tailors?service=bridal' },
    { label: 'Embroidery', icon: FlowerIcon, to: '/user/embroidery' },
    { label: 'Readymade', icon: BagIcon, to: '/user/store', badge: 'New' },
    { label: 'Fabric', icon: FabricIcon, to: '/user/store?type=fabric' },
    { label: 'More', icon: MoreIcon, to: '/user/what-we-offer' },
];

const CategoryRail = () => {
    const navigate = useNavigate();

    return (
        <section className="mt-5">
            <div className="no-scrollbar flex snap-x snap-mandatory gap-1 overflow-x-auto scroll-px-4 px-4 pb-2 pt-2 md:scroll-px-6 md:px-6">
                {ITEMS.map(({ label, icon: ItemIcon, to, badge }) => (
                    <motion.button
                        key={label}
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        onClick={() => navigate(to)}
                        className="flex w-[21%] min-w-[72px] max-w-[96px] shrink-0 snap-start flex-col items-center gap-2"
                    >
                        <span className="relative flex h-[58px] w-[58px] items-center justify-center rounded-full bg-white text-[#6A2385] shadow-[0_8px_18px_-8px_rgba(90,31,110,0.35)] ring-1 ring-[#F3ECF7] sm:h-[68px] sm:w-[68px]">
                            <ItemIcon size={30} />
                            {badge && (
                                <span className="absolute -right-1 -top-1.5 rounded-full bg-[#E5243B] px-1.5 py-px text-[9px] font-bold text-white shadow">
                                    {badge}
                                </span>
                            )}
                        </span>
                        <span className="w-full whitespace-nowrap text-center text-[11px] font-semibold leading-tight text-[#1A1523] sm:text-[12px]">
                            {label.replace('\n', ' ')}
                        </span>
                    </motion.button>
                ))}
            </div>
        </section>
    );
};

export default CategoryRail;
