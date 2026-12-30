// Port of modules/customer/components/home/HomeMembership.jsx
import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import useAuthStore from '../../store/authStore';
import useUserStore from '../../store/userStore';
import MembershipBanner from './MembershipBanner';
import { Box } from '../ui/primitives';

/** VIP club banner on Home; hidden while admin has memberships switched off. */
const HomeMembership = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [state, setState] = useState({ show: false, membership: null });

  useEffect(() => {
    let alive = true;
    Promise.all([
      api.get('/subscriptions?audience=customer'),
      isAuthenticated ? useUserStore.getState().fetchProfile() : null,
    ])
      .then(([plans, profile]) => {
        if (!alive) return;
        const enabled = plans.data?.isEnabled !== false;
        const membership = profile?.membership || null;
        // Nothing to sell and nothing to manage → no banner
        setState({ show: enabled && Boolean(membership?.isActive || plans.data?.data?.length), membership });
      })
      .catch(() => { /* optional section: stay hidden on error */ });
    return () => { alive = false; };
  }, [isAuthenticated]);

  if (!state.show) return null;

  return (
    <Box className="px-4">
      <MembershipBanner membership={state.membership} />
    </Box>
  );
};

export default HomeMembership;
