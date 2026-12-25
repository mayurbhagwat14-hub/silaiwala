import React, { useEffect, useState } from 'react';
import api from '../../../../utils/api';
import { getToken } from '../../../../utils/auth';
import useUserStore from '../../../../store/userStore';
import MembershipBanner from '../MembershipBanner';

/** Membership banner on the home page; hidden while admin has memberships switched off. */
const HomeMembership = () => {
    const [state, setState] = useState({ show: false, membership: null });

    useEffect(() => {
        let alive = true;
        const loggedIn = Boolean(getToken('customer'));
        Promise.all([
            api.get('/subscriptions', { params: { audience: 'customer' } }),
            loggedIn ? useUserStore.getState().fetchProfile() : null,
        ])
            .then(([plans, profile]) => {
                if (!alive) return;
                const enabled = plans.data?.isEnabled !== false;
                const membership = profile?.membership || null;
                // Nothing to sell and nothing to manage → no banner
                setState({ show: enabled && Boolean(membership?.isActive || plans.data?.data?.length), membership });
            })
            .catch(() => { /* optional section — stay hidden on error */ });
        return () => { alive = false; };
    }, []);

    if (!state.show) return null;
    return (
        <section className="mt-5 px-4 md:px-6">
            <MembershipBanner membership={state.membership} />
        </section>
    );
};

export default HomeMembership;
