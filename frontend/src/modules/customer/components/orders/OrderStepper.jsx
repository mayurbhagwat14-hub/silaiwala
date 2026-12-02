import React from 'react';
import { Check } from 'lucide-react';

/** Small 4-step progress used on all order cards (stitching, fabric, alteration, custom design). */
const OrderStepper = ({ steps, current }) => (
    <div className="flex min-w-0 flex-1 items-start">
        {steps.map((step, i) => {
            const done = i < current;
            const active = i === current;
            const Icon = step.icon;
            return (
                <React.Fragment key={step.label}>
                    {i > 0 && (
                        <span className={`mt-[10px] h-[2px] min-w-[8px] flex-1 rounded-full ${i <= current ? 'bg-[#6A2385]' : 'bg-gray-200'}`} />
                    )}
                    <div className="flex w-[60px] shrink-0 flex-col items-center sm:w-[68px]">
                        <span
                            className={`flex h-[22px] w-[22px] items-center justify-center rounded-full ${
                                done
                                    ? 'bg-[#6A2385] text-white'
                                    : active
                                        ? 'bg-white text-[#6A2385] ring-2 ring-[#6A2385] ring-offset-1'
                                        : 'bg-white text-gray-300 ring-1 ring-gray-300'
                            }`}
                        >
                            {done ? <Check size={12} strokeWidth={3} /> : <Icon size={11} />}
                        </span>
                        <span className={`mt-1 whitespace-nowrap text-center text-[9.5px] leading-tight ${active ? 'font-semibold text-[#6A2385]' : done ? 'font-medium text-[#2A1F33]' : 'text-gray-400'}`}>
                            {step.label}
                        </span>
                    </div>
                </React.Fragment>
            );
        })}
    </div>
);

export default OrderStepper;
