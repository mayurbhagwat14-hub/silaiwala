import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useMeasurementStore from '../store/measurementExecutiveStore';
import PartnerHelpSupport from '../../../shared/components/PartnerHelpSupport';

const HelpSupport = () => {
    const navigate = useNavigate();
    const { profile } = useMeasurementStore();
    const [user] = useState(() => JSON.parse(localStorage.getItem('user') || '{}'));

    return (
        <PartnerHelpSupport
            user={{ ...user, email: user?.email || profile?.user?.email }}
            category="executive"
            appName="Executive"
            fallbackName="Measurement Executive"
            onOpenGuides={() => navigate('/executive/training')}
            backTo="/executive/profile"
        />
    );
};

export default HelpSupport;
