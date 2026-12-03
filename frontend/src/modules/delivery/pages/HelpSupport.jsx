import React from 'react';
import { useOutletContext } from 'react-router-dom';
import useAuthStore from '../../../store/authStore';
import PartnerHelpSupport from '../../../shared/components/PartnerHelpSupport';

const HelpSupport = () => {
    const { user } = useAuthStore();
    const { openSOS, platformSettings } = useOutletContext() || {};

    return (
        <PartnerHelpSupport
            user={user}
            category="delivery"
            appName="Delivery"
            fallbackName="Delivery Partner"
            openSOS={openSOS}
            platformSettings={platformSettings}
        />
    );
};

export default HelpSupport;
