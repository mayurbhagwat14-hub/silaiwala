import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Filter, MoreHorizontal, X, User, MapPin, CheckCircle2, Scissors, Building, Star, Mail, Phone, Clock, FileText, Ban, Truck, RefreshCw, ChevronDown } from 'lucide-react';
import api from '../../../utils/api';
import { toast } from 'react-hot-toast';
import { DocumentViewerModal, AdminDocumentGrid } from '../components/DocumentViewerModal';

// Shiprocket pickup setup: same rules the backend enforces
const PLACE_RE = /^[A-Za-z][A-Za-z\s.'-]{1,49}$/;
const placeError = (label, value) => {
    const v = String(value || '').trim();
    if (!v) return '';
    if (!/^[A-Za-z\s.'-]+$/.test(v)) return `${label} can contain only letters`;
    if (!PLACE_RE.test(v)) return `${label} must be 2 to 50 letters`;
    return '';
};
const pincodeError = (value) => {
    const v = String(value || '');
    if (!v) return '';
    if (v.length !== 6) return 'Pincode must be 6 digits';
    if (v[0] === '0') return 'Pincode cannot start with 0';
    return '';
};
const shiprocketFormValid = (f) =>
    PLACE_RE.test(String(f.city || '').trim()) &&
    PLACE_RE.test(String(f.state || '').trim()) &&
    /^[1-9]\d{5}$/.test(String(f.pincode || '')) &&
    String(f.address || '').length >= 10 && /\d/.test(f.address);

const COMMISSION_SOURCE = {
    own: 'Rate set for this tailor',
    plan: 'Rate from the active subscription plan',
    default: 'Global default (Services → Pricing & Commissions)',
};

/** Rates come resolved from the server, so this always shows what new orders are charged */
const commissionView = (c) => ({
    commission: !c ? '—' : c.stitching === c.readymade ? `${c.stitching}%` : `${c.stitching}% / ${c.readymade}% ready-made`,
    commissionRaw: c?.stitching ?? '',
    commissionSource: c?.source || 'default',
});

const AdminTailors = () => {
    const [selectedTab, setSelectedTab] = useState('All Tailors');
    const [selectedTailor, setSelectedTailor] = useState(null);
    const [selectedApp, setSelectedApp] = useState(null);
    const [previewDoc, setPreviewDoc] = useState(null);
    const [tailorsData, setTailorsData] = useState([]);
    const [pendingData, setPendingData] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [isEditCommissionModalOpen, setIsEditCommissionModalOpen] = useState(false);
    const [newCommission, setNewCommission] = useState('');
    const [isUpdatingCommission, setIsUpdatingCommission] = useState(false);
    
    // Shiprocket location edit state
    const [isEditLocationModalOpen, setIsEditLocationModalOpen] = useState(false);
    const [newShiprocketLocation, setNewShiprocketLocation] = useState('');
    const [isUpdatingLocation, setIsUpdatingLocation] = useState(false);
    const [isRetryingShiprocket, setIsRetryingShiprocket] = useState(false);
    const [showAdvancedOverride, setShowAdvancedOverride] = useState(false);
    const [isShiprocketSetupModalOpen, setIsShiprocketSetupModalOpen] = useState(false);
    const [shiprocketSetupForm, setShiprocketSetupForm] = useState({ city: '', state: '', pincode: '', address: '' });

    const tabs = ['All Tailors', 'Pending Applications'];

    const fetchData = async () => {
        setIsLoading(true);
        try {
            const [allRes, pendingRes] = await Promise.all([
                api.get('/admin/users?role=tailor'),
                api.get('/admin/tailors/pending')
            ]);
            
            setTailorsData(allRes.data.data.map(t => ({
                id: t._id,
                name: t.name,
                joined: new Date(t.createdAt).toLocaleDateString(),
                specialty: t.profile?.specializations?.join(', ') || 'General Tailoring',
                location: t.profile?.location?.address || 'Not Provided',
                rawAddress: t.profile?.location?.address || '',
                city: t.profile?.location?.city || '',
                state: t.profile?.location?.state || '',
                pincode: t.profile?.location?.pincode || '',
                // Real rating only: tailors with no reviews (new / pending) have none yet
                rating: (t.profile?.totalReviews > 0 && t.profile?.rating > 0) ? Number(t.profile.rating).toFixed(1) : null,
                reviewCount: t.profile?.totalReviews || 0,
                ...commissionView(t.commission),
                status: t.isActive ? 'Approved' : (t.isVerified ? 'Suspended' : 'Pending'),
                email: t.email,
                phone: t.phoneNumber,
                documents: t.profile?.documents || [],
                shopName: t.profile?.shopName,
                experience: t.profile?.experienceInYears,
                bio: t.profile?.bio,
                shiprocketPickupLocation: t.profile?.shiprocketPickupLocation || '',
                isShiprocketConfigured: t.profile?.isShiprocketConfigured || false
            })));

            setPendingData(pendingRes.data.data.map(t => ({
                id: t._id,
                name: t.name,
                email: t.email,
                phone: t.phoneNumber,
                status: 'Pending Review',
                specialty: t.profile?.specializations?.join(', ') || 'General Tailoring',
                location: t.profile?.location?.address || 'Not Provided',
                submittedDate: new Date(t.createdAt).toLocaleDateString(),
                documents: t.profile?.documents || [],
                bio: t.profile?.bio,
                experience: t.profile?.experienceInYears,
                shopName: t.profile?.shopName
            })));

        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            console.error('Error fetching tailors:', error);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const handleApprove = async (id) => {
        try {
            await api.put(`/admin/tailors/${id}/approve`);
            setSelectedApp(null);
            toast.success('Tailor approved successfully');
            fetchData();
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            console.error('Approval failed', error);
        }
    };

    const handleReject = async (id) => {
        const reason = window.prompt("Enter reason for rejection (e.g. 'Aadhar card is not clear'):");
        if (!reason) {
            toast.error('Rejection reason is required');
            return;
        }

        try {
            await api.put(`/admin/tailors/${id}/reject`, { reason });
            setSelectedApp(null);
            toast.success('Tailor application rejected');
            fetchData();
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            console.error('Rejection failed', error);
        }
    };

    /** @param {number|null} value null = follow the global default */
    const handleEditCommission = async (value) => {
        if (!selectedTailor) return;
        if (value !== null && !(value >= 0 && value <= 100)) return toast.error('Enter a percentage from 0 to 100');
        
        setIsUpdatingCommission(true);
        try {
            const res = await api.put(`/admin/tailors/${selectedTailor.id}/commission`, {
                commissionPercentage: value
            });
            
            toast.success('Commission updated successfully');
            
            setSelectedTailor(prev => ({ ...prev, ...commissionView(res.data.commission) }));
            
            setIsEditCommissionModalOpen(false);
            fetchData();
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            toast.error(error.response?.data?.message || 'Failed to update commission');
        } finally {
            setIsUpdatingCommission(false);
        }
    };

    const handleEditShiprocketLocation = async () => {
        if (!selectedTailor) return;
        
        setIsUpdatingLocation(true);
        try {
            await api.put(`/admin/tailors/${selectedTailor.id}/shiprocket-location`, {
                shiprocketPickupLocation: newShiprocketLocation
            });
            
            toast.success('Shiprocket location updated successfully');
            
            // Update local state
            setSelectedTailor(prev => ({
                ...prev,
                shiprocketPickupLocation: newShiprocketLocation
            }));
            
            setIsEditLocationModalOpen(false);
            fetchData();
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            toast.error(error.response?.data?.message || 'Failed to update location');
        } finally {
            setIsUpdatingLocation(false);
        }
    };

    const handleRetryShiprocketSetup = async () => {
        if (!selectedTailor) return;
        
        setIsRetryingShiprocket(true);
        try {
            const body = {};
            if (shiprocketSetupForm.city) body.city = shiprocketSetupForm.city.trim();
            if (shiprocketSetupForm.state) body.state = shiprocketSetupForm.state.trim();
            if (shiprocketSetupForm.pincode) body.pincode = shiprocketSetupForm.pincode;
            if (shiprocketSetupForm.address) body.address = shiprocketSetupForm.address;

            const res = await api.post(`/admin/tailors/${selectedTailor.id}/shiprocket-setup`, body);
            
            toast.success(res.data?.message || 'Shiprocket pickup location created successfully');
            
            setSelectedTailor(prev => ({
                ...prev,
                shiprocketPickupLocation: res.data?.data?.shiprocketPickupLocation || prev.shiprocketPickupLocation,
                isShiprocketConfigured: true
            }));
            
            setIsShiprocketSetupModalOpen(false);
            setShiprocketSetupForm({ city: '', state: '', pincode: '', address: '' });
            fetchData();
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            toast.error(error.response?.data?.message || 'Failed to setup Shiprocket pickup location');
        } finally {
            setIsRetryingShiprocket(false);
        }
    };

    const openShiprocketSetupModal = async () => {
        setIsRetryingShiprocket(true);
        try {
            const res = await api.get(`/admin/tailors/${selectedTailor.id}`);
            const profile = res.data?.data?.profile;
            setShiprocketSetupForm({
                city: profile?.location?.city || selectedTailor?.city || '',
                state: profile?.location?.state || selectedTailor?.state || '',
                pincode: profile?.location?.pincode || selectedTailor?.pincode || '',
                address: profile?.location?.address || selectedTailor?.rawAddress || ''
            });
            setIsShiprocketSetupModalOpen(true);
        } catch (error) {
            console.error("Failed to fetch tailor profile details", error);
            toast.error("Could not fetch latest address details");
            // Fallback to local state if fetch fails
            setShiprocketSetupForm({
                city: selectedTailor?.city || '',
                state: selectedTailor?.state || '',
                pincode: selectedTailor?.pincode || '',
                address: selectedTailor?.rawAddress || ''
            });
            setIsShiprocketSetupModalOpen(true);
        } finally {
            setIsRetryingShiprocket(false);
        }
    };

    const getStatusStyle = (status) => {
        switch (status) {
            case 'Approved': return 'bg-green-100 text-green-700 border-green-200';
            case 'Pending Review': 
            case 'Pending': return 'bg-orange-100 text-orange-700 border-orange-200';
            case 'Suspended': return 'bg-red-100 text-red-700 border-red-200';
            default: return 'bg-gray-100 text-gray-700 border-gray-200';
        }
    };

    const filteredTailors = tailorsData.filter(t => 
        t.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
        t.email.toLowerCase().includes(searchQuery.toLowerCase()) || 
        t.phone.includes(searchQuery) ||
        t.specialty.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.location.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const filteredPending = pendingData.filter(t => 
        t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.specialty.toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
        <div className="h-full flex flex-col space-y-6 relative">
            <div>
                <h1 className="text-2xl font-black text-gray-900 tracking-tight">Tailor Management</h1>
                <p className="text-xs text-gray-500 font-medium mt-1">Manage vendor applications, performance, and commissions</p>
            </div>

            {/* Controls */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                <div className="flex bg-gray-50 p-1 rounded-xl w-full sm:w-auto overflow-x-auto no-scrollbar">
                    {tabs.map(tab => (
                        <button
                            key={tab}
                            onClick={() => setSelectedTab(tab)}
                            className={`px-4 py-2 text-xs font-bold rounded-lg whitespace-nowrap transition-all flex items-center gap-2 ${selectedTab === tab ? 'bg-white text-primary shadow-sm' : 'text-gray-500 hover:text-gray-900'}`}
                        >
                            {tab}
                            {tab === 'Pending Applications' && (
                                <span className={`px-1.5 py-0.5 rounded-full text-[10.5px] ${selectedTab === tab ? 'bg-orange-100 text-orange-600' : 'bg-gray-200 text-gray-500'}`}>
                                    {pendingData.length}
                                </span>
                            )}
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-3 w-full sm:w-auto">
                    <div className="relative flex-1 sm:w-64">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input 
                            type="text" 
                            placeholder="Search tailors..." 
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-9 pr-4 py-2 text-xs font-semibold bg-gray-50 border border-transparent focus:border-gray-200 rounded-xl outline-none transition-all" 
                        />
                    </div>
                </div>
            </div>

            {/* Content Area */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm flex-1 overflow-hidden flex flex-col relative">
                {isLoading && (
                     <div className="w-full h-1 bg-gray-100 overflow-hidden absolute top-0 left-0 z-10">
                         <div className="h-full bg-primary animate-pulse w-1/3"></div>
                     </div>
                )}
                {selectedTab === 'All Tailors' ? (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left whitespace-nowrap">
                            <thead>
                                <tr className="bg-gray-50/50 text-gray-400 font-bold text-[11.5px] uppercase tracking-[0.2em] border-b border-gray-100">
                                    <th className="px-6 py-4">Tailor Details</th>
                                    <th className="px-6 py-4">Contact Info</th>
                                    <th className="px-6 py-4">Shop Info</th>
                                    <th className="px-6 py-4">Specialty & Location</th>
                                    <th className="px-6 py-4">Performance</th>
                                    <th className="px-6 py-4">Commission</th>
                                    <th className="px-6 py-4">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {filteredTailors.map((tailor) => (
                                    <tr
                                        key={tailor.id}
                                        onClick={() => setSelectedTailor(tailor)}
                                        className="hover:bg-primary/5 transition-colors cursor-pointer group"
                                    >
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-3">
                                                <div className="h-10 w-10 rounded-xl bg-gray-100 border border-gray-200 flex items-center justify-center text-primary font-black text-sm">
                                                    {tailor.name.charAt(0)}
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className="text-sm font-bold text-gray-900 group-hover:text-primary transition-colors">{tailor.name}</span>
                                                    <span className="text-[11.5px] text-gray-400 font-medium">Joined {tailor.joined}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex flex-col">
                                                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                                                    <Mail size={12} className="text-gray-400" /> {tailor.email}
                                                </div>
                                                <div className="flex items-center gap-1.5 text-[11.5px] text-gray-500 font-medium mt-0.5">
                                                    <Phone size={10} className="text-gray-400" /> {tailor.phone}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex flex-col">
                                                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                                                    <Building size={12} className="text-gray-400" /> {tailor.shopName || 'Independent'}
                                                </div>
                                                <div className="flex items-center gap-1.5 text-[11.5px] text-gray-500 font-medium mt-0.5">
                                                    <Star size={10} className="text-gray-400" /> {tailor.experience ? `${tailor.experience} Years Exp.` : 'New'}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex flex-col">
                                                <span className="text-xs font-bold text-gray-700">{tailor.specialty}</span>
                                                <span className="text-[11.5px] text-gray-500 font-medium">{tailor.location}</span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex flex-col gap-1">
                                                <div className="flex items-center gap-1 text-[12.5px] font-bold text-orange-500">
                                                    {tailor.rating ? <><Star size={12} className="fill-orange-500" /> {tailor.rating}</> : <span className="text-gray-400 font-semibold">No ratings yet</span>}
                                                </div>
                                                <span className="text-[11.5px] text-gray-500 font-medium">{tailor.reviewCount} {tailor.reviewCount === 1 ? 'Review' : 'Reviews'}</span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-xs font-black text-gray-900">{tailor.commission}</td>
                                        <td className="px-6 py-4">
                                            <span className={`px-2 py-1 rounded-lg text-[10.5px] font-black border uppercase tracking-wider ${getStatusStyle(tailor.status)}`}>
                                                {tailor.status}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 overflow-y-auto h-full">
                        {filteredPending.length > 0 ? (
                            filteredPending.map((app) => (
                                <div key={app.id} className="bg-white border text-left border-gray-100 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
                                    <div>
                                        <div className="flex justify-between items-start">
                                            <div className="h-12 w-12 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-center text-primary font-black text-lg">
                                                {app.name.charAt(0)}
                                            </div>
                                            <span className={`px-2 py-1 rounded-lg text-[10.5px] font-black border uppercase tracking-wider ${getStatusStyle(app.status)}`}>
                                                {app.status}
                                            </span>
                                        </div>
                                        <h3 className="text-base font-black text-gray-900 mt-4">{app.name}</h3>
                                        <div className="flex items-center gap-1.5 mt-1 text-xs text-gray-500 font-medium">
                                            <Scissors size={12} className="text-gray-400" /> {app.specialty}
                                        </div>
                                        <div className="flex gap-4 mt-4 text-[11.5px] text-gray-400 font-bold">
                                            <div className="flex items-center gap-1">
                                                <MapPin size={12} /> {app.location}
                                            </div>
                                            <div className="flex items-center gap-1">
                                                <Clock size={12} /> {app.submittedDate}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="mt-6 flex gap-3">
                                        <button onClick={() => setSelectedApp(app)} className="flex-1 py-2.5 bg-gray-50 text-primary hover:bg-primary hover:text-white transition-colors text-xs font-black uppercase tracking-widest rounded-xl border border-gray-100">
                                            Review Docs
                                        </button>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <div className="col-span-full flex flex-col items-center justify-center py-24 text-gray-400">
                                <FileText size={48} className="mb-4 opacity-20" />
                                <p className="text-lg font-black text-gray-900 uppercase tracking-widest">No Data Found</p>
                                <p className="text-xs font-medium mt-2 max-w-sm text-center">There are no pending applications at the moment.</p>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Tailor Detail Drawer */}
            <AnimatePresence>
                {selectedTailor && (
                    <>
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40"
                            onClick={() => setSelectedTailor(null)}
                        />
                        <motion.div
                            initial={{ x: '100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '100%' }}
                            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                            className="fixed top-0 right-0 h-full w-full sm:w-[450px] bg-white shadow-2xl z-50 flex flex-col border-l border-gray-100"
                        >
                            <div className="p-6 border-b border-gray-100 flex justify-between items-start bg-gradient-to-br from-primary to-primary-dark text-white">
                                <div className="flex items-center gap-4">
                                    <div className="h-16 w-16 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white font-black text-2xl">
                                        {selectedTailor.name.charAt(0)}
                                    </div>
                                    <div>
                                        <h2 className="text-xl font-black tracking-tight">{selectedTailor.name}</h2>
                                        <p className="text-xs text-white/60 font-bold mt-1 flex items-center gap-1.5">
                                            <Scissors size={12} /> {selectedTailor.specialty}
                                        </p>
                                        <div className="flex gap-3 mt-2">
                                            <div className="inline-block px-2 py-0.5 rounded text-[10.5px] uppercase tracking-wider font-bold bg-white/10 text-white border border-white/20">
                                                {selectedTailor.status}
                                            </div>
                                            <div className="flex items-center gap-1 text-[11.5px] font-bold text-white/80">
                                                <Star size={10} /> {selectedTailor.experience || 0} Yrs Exp.
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                <button
                                    onClick={() => setSelectedTailor(null)}
                                    className="p-2 text-white/50 hover:text-white hover:bg-white/10 rounded-full transition-all"
                                >
                                    <X size={20} />
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar bg-[#fbfcfb]">

                                {/* Contact Info & Bio */}
                                <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-3">
                                    <div className="flex items-center gap-3 text-sm font-medium text-gray-700">
                                        <Building size={16} className="text-primary opacity-70" /> {selectedTailor.shopName || 'Independent'}
                                    </div>
                                    <div className="flex items-center gap-3 text-sm font-medium text-gray-700">
                                        <Phone size={16} className="text-primary opacity-70" /> {selectedTailor.phone}
                                    </div>
                                    <div className="flex items-center gap-3 text-sm font-medium text-gray-700">
                                        <Mail size={16} className="text-primary opacity-70" /> {selectedTailor.email}
                                    </div>
                                    <div className="flex items-center gap-3 text-sm font-medium text-gray-700">
                                        <MapPin size={16} className="text-primary opacity-70" /> {selectedTailor.location}
                                    </div>
                                    {selectedTailor.bio && (
                                        <div className="pt-2 mt-2 border-t border-gray-50">
                                            <p className="text-xs italic text-gray-500 font-medium">"{selectedTailor.bio}"</p>
                                        </div>
                                    )}
                                </div>

                                {/* Performance Stats */}
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="bg-white border border-gray-100 p-4 rounded-2xl shadow-sm text-center">
                                        <div className="flex justify-center mb-1 text-orange-500"><Star size={20} className="fill-orange-500" /></div>
                                        <p className="text-2xl font-black text-gray-900">{selectedTailor.rating || '—'}</p>
                                        <p className="text-[11.5px] text-gray-400 font-bold uppercase tracking-widest mt-1">Rating</p>
                                    </div>
                                    <div className="bg-white border border-gray-100 p-4 rounded-2xl shadow-sm text-center">
                                        <div className="flex justify-center mb-1 text-primary"><CheckCircle2 size={20} /></div>
                                        <p className="text-2xl font-black text-gray-900">{selectedTailor.reviewCount}</p>
                                        <p className="text-[11.5px] text-gray-400 font-bold uppercase tracking-widest mt-1">Reviews</p>
                                    </div>
                                </div>

                                {/* Manage Settings */}
                                <div className="space-y-3">
                                    <h3 className="text-[11.5px] font-black uppercase text-gray-400 tracking-widest flex items-center gap-2">
                                        <Building size={12} /> Management Details
                                    </h3>
                                    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                                        <div className="flex justify-between items-center pb-4 border-b border-gray-50">
                                            <div>
                                                <p className="text-xs font-bold text-gray-600">Platform Commission</p>
                                                <p className="text-[11.5px] text-gray-400 font-medium">{COMMISSION_SOURCE[selectedTailor.commissionSource]}</p>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <span className="text-lg font-black text-gray-900">{selectedTailor.commission}</span>
                                                <button 
                                                    onClick={() => {
                                                        setNewCommission(selectedTailor.commissionRaw);
                                                        setIsEditCommissionModalOpen(true);
                                                    }}
                                                    className="text-[11.5px] text-primary hover:underline font-bold"
                                                >
                                                    Edit
                                                </button>
                                            </div>
                                        </div>
                                        <div className="flex justify-between items-center py-4 border-b border-gray-50">
                                            <div>
                                                <p className="text-xs font-bold text-gray-600">Shiprocket Pickup Location</p>
                                                <p className="text-[11.5px] text-gray-400 font-medium">Auto-created when tailor is approved</p>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                {selectedTailor.isShiprocketConfigured ? (
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-green-50 text-green-700 text-[11.5px] font-black rounded-full border border-green-100">
                                                        <CheckCircle2 size={10} /> {selectedTailor.shiprocketPickupLocation}
                                                    </span>
                                                ) : (
                                                    <div className="flex items-center gap-2">
                                                        <span className="inline-flex items-center gap-1 px-2 py-1 bg-amber-50 text-amber-700 text-[11.5px] font-black rounded-full border border-amber-100">
                                                            Not Configured
                                                        </span>
                                                        <button 
                                                            onClick={openShiprocketSetupModal}
                                                            disabled={isRetryingShiprocket}
                                                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-primary/10 text-primary text-[11.5px] font-black rounded-full hover:bg-primary/20 transition-colors disabled:opacity-50"
                                                        >
                                                            <RefreshCw size={10} className={isRetryingShiprocket ? 'animate-spin' : ''} />
                                                            {isRetryingShiprocket ? 'Setting up...' : 'Setup Now'}
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        {/* Advanced override — collapsible */}
                                        <div className="pt-3 border-b border-gray-50 pb-3">
                                            <button 
                                                onClick={() => setShowAdvancedOverride(!showAdvancedOverride)}
                                                className="flex items-center gap-1 text-[11.5px] font-bold text-gray-400 hover:text-gray-600 transition-colors"
                                            >
                                                <ChevronDown size={10} className={`transition-transform ${showAdvancedOverride ? 'rotate-180' : ''}`} />
                                                Manual Override
                                            </button>
                                            {showAdvancedOverride && (
                                                <div className="mt-2 flex items-center gap-2">
                                                    <span className="text-[11.5px] text-gray-400 font-medium">Current:</span>
                                                    <span className="text-xs font-bold text-gray-700 truncate max-w-[120px]" title={selectedTailor.shiprocketPickupLocation || 'Primary'}>
                                                        {selectedTailor.shiprocketPickupLocation || 'Primary'}
                                                    </span>
                                                    <button 
                                                        onClick={() => {
                                                            setNewShiprocketLocation(selectedTailor.shiprocketPickupLocation || '');
                                                            setIsEditLocationModalOpen(true);
                                                        }}
                                                        className="text-[11.5px] text-primary hover:underline font-bold"
                                                    >
                                                        Edit
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                        <div className="flex justify-between items-center pt-4">
                                            <div>
                                                <p className="text-xs font-bold text-gray-600">Joined Date</p>
                                            </div>
                                            <span className="text-xs font-black text-gray-900">{selectedTailor.joined}</span>
                                        </div>
                                    </div>
                                </div>

                                {/* Documents Section in Drawer */}
                                <div className="space-y-3">
                                    <AdminDocumentGrid 
                                        documents={selectedTailor.documents}
                                        onPreview={(doc) => setPreviewDoc(doc)}
                                        title="Tailor Verified Documents"
                                    />
                                </div>
                            </div>

                            {/* Actions */}
                            <div className="p-6 border-t border-gray-100 bg-white grid grid-cols-2 gap-3">
                                {selectedTailor.status === 'Pending' || selectedTailor.status === 'Pending Review' ? (
                                    <>
                                        <button onClick={() => { handleReject(selectedTailor.id); setSelectedTailor(null); }} className="px-4 py-3 border border-red-100 bg-red-50 text-red-600 text-xs font-black rounded-xl hover:bg-red-100 transition-colors uppercase tracking-widest flex items-center justify-center gap-2">
                                            <Ban size={14} /> Reject
                                        </button>
                                        <button onClick={() => { handleApprove(selectedTailor.id); setSelectedTailor(null); }} className="px-4 py-3 bg-primary text-white text-xs font-black rounded-xl hover:bg-primary-dark shadow-lg shadow-green-900/20 transition-all uppercase tracking-widest flex items-center justify-center gap-2">
                                            <CheckCircle2 size={14} /> Approve
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <button className="px-4 py-3 border border-red-100 bg-red-50 text-red-600 text-xs font-black rounded-xl hover:bg-red-100 transition-colors uppercase tracking-widest flex items-center justify-center gap-2">
                                            <Ban size={14} /> Suspend
                                        </button>
                                        <button className="px-4 py-3 bg-primary text-white text-xs font-black rounded-xl hover:bg-primary-dark shadow-lg shadow-green-900/20 transition-all uppercase tracking-widest flex items-center justify-center gap-2">
                                            View Payouts
                                        </button>
                                    </>
                                )}
                            </div>
                        </motion.div>
                    </>
                )}

                {/* Application Review Modal */}
                {selectedApp && (
                    <>
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
                            onClick={() => setSelectedApp(null)}
                        >
                            <motion.div
                                initial={{ scale: 0.95, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.95, opacity: 0 }}
                                onClick={(e) => e.stopPropagation()}
                                className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
                            >
                                <div className="p-6 border-b border-gray-100 flex justify-between items-center">
                                    <h2 className="text-lg font-black tracking-tight text-gray-900">Review Application</h2>
                                    <button onClick={() => setSelectedApp(null)} className="p-2 bg-gray-50 text-gray-400 hover:text-gray-900 rounded-full transition-colors">
                                        <X size={20} />
                                    </button>
                                </div>

                                <div className="p-6 flex-1 overflow-y-auto space-y-8 custom-scrollbar">
                                    <div className="flex items-center gap-6">
                                        <div className="h-20 w-20 rounded-2xl bg-primary/10 flex items-center justify-center text-primary font-black text-3xl">
                                            {selectedApp.name.charAt(0)}
                                        </div>
                                        <div>
                                            <h3 className="text-2xl font-black text-gray-900">{selectedApp.name}</h3>
                                            <p className="text-sm font-bold text-primary">{selectedApp.specialty}</p>
                                            <div className="flex flex-col gap-1 mt-2">
                                                <div className="flex items-center gap-2 text-xs font-medium text-gray-600">
                                                    <Mail size={12} className="text-gray-400" /> {selectedApp.email}
                                                </div>
                                                <div className="flex items-center gap-2 text-xs font-medium text-gray-600">
                                                    <Phone size={12} className="text-gray-400" /> {selectedApp.phone}
                                                </div>
                                            </div>
                                            <div className="flex gap-4 mt-3">
                                                <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-gray-500 uppercase tracking-widest">
                                                    <Building size={14} /> {selectedApp.shopName || 'Independent'}
                                                </div>
                                                <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-gray-500 uppercase tracking-widest">
                                                    <Star size={14} /> {selectedApp.experience || 0} Years Exp.
                                                </div>
                                            </div>
                                            <p className="text-xs font-medium text-gray-400 mt-2">{selectedApp.location}</p>
                                        </div>
                                    </div>

                                    {/* Application KYC Documents */}
                                    <AdminDocumentGrid
                                        documents={selectedApp.documents}
                                        onPreview={(doc) => setPreviewDoc(doc)}
                                        title="Tailor KYC & Business Documents"
                                    />

                                    {selectedApp.bio && (
                                        <div className="space-y-2">
                                            <h4 className="text-[11.5px] font-black uppercase tracking-widest text-gray-400">Professional Bio</h4>
                                            <p className="text-sm font-medium text-gray-600 italic bg-gray-50 p-4 rounded-xl border border-gray-100">
                                                "{selectedApp.bio}"
                                            </p>
                                        </div>
                                    )}
                                </div>

                                <div className="p-6 border-t border-gray-100 bg-gray-50 grid grid-cols-2 gap-4">
                                    <button onClick={() => handleReject(selectedApp.id)} className="py-3 bg-white border border-gray-200 text-red-600 text-xs font-black rounded-xl hover:bg-red-50 hover:border-red-100 transition-colors uppercase tracking-widest">
                                        Reject
                                    </button>
                                    <button onClick={() => handleApprove(selectedApp.id)} className="py-3 bg-primary text-white text-xs font-black rounded-xl hover:bg-primary-dark shadow-lg shadow-green-900/20 transition-all uppercase tracking-widest">
                                        Approve Profile
                                    </button>
                                </div>
                            </motion.div>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>

            {/* Edit Commission Modal */}
            <AnimatePresence>
                {isEditCommissionModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
                        onClick={() => !isUpdatingCommission && setIsEditCommissionModalOpen(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden flex flex-col p-6"
                        >
                            <h3 className="text-lg font-black text-gray-900 mb-2">Edit Commission</h3>
                            <p className="text-xs text-gray-500 font-medium mb-6">Set the percentage taken per order for {selectedTailor?.name}. Applies to new orders only.</p>
                            
                            <div className="relative mb-6">
                                <input 
                                    type="number"
                                    min="0"
                                    max="100"
                                    value={newCommission}
                                    onChange={(e) => setNewCommission(e.target.value)}
                                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl font-bold text-gray-900 focus:outline-none focus:border-primary pr-12"
                                    placeholder="20"
                                />
                                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 font-bold">%</span>
                            </div>
                            
                            {selectedTailor?.commissionSource !== 'default' && (
                                <button
                                    onClick={() => handleEditCommission(null)}
                                    disabled={isUpdatingCommission}
                                    className="self-start mb-4 text-xs font-bold text-primary hover:underline disabled:opacity-50"
                                >
                                    Use global default instead
                                </button>
                            )}

                            <div className="flex gap-3 mt-2">
                                <button 
                                    onClick={() => setIsEditCommissionModalOpen(false)}
                                    disabled={isUpdatingCommission}
                                    className="flex-1 py-3 bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors text-xs font-black uppercase tracking-widest rounded-xl disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button 
                                    onClick={() => handleEditCommission(Number(newCommission))}
                                    disabled={isUpdatingCommission || newCommission === ''}
                                    className="flex-1 py-3 bg-primary text-white hover:bg-primary-dark transition-colors text-xs font-black uppercase tracking-widest rounded-xl disabled:opacity-50 flex justify-center items-center gap-2 shadow-lg shadow-primary/20"
                                >
                                    {isUpdatingCommission ? 'Saving...' : 'Save'}
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Edit Shiprocket Location Modal */}
            <AnimatePresence>
                {isEditLocationModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
                        onClick={() => !isUpdatingLocation && setIsEditLocationModalOpen(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden flex flex-col p-6"
                        >
                            <h3 className="text-lg font-black text-gray-900 mb-2">Shiprocket Location</h3>
                            <p className="text-xs text-gray-500 font-medium mb-6">Enter the exact Pickup Location Name mapped in Shiprocket for {selectedTailor?.name}</p>
                            
                            <div className="relative mb-6">
                                <input 
                                    type="text"
                                    value={newShiprocketLocation}
                                    onChange={(e) => setNewShiprocketLocation(e.target.value)}
                                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl font-bold text-gray-900 focus:outline-none focus:border-primary"
                                    placeholder="e.g. Raju_Tailor_Delhi_01"
                                />
                            </div>
                            
                            <div className="flex gap-3 mt-2">
                                <button 
                                    onClick={() => setIsEditLocationModalOpen(false)}
                                    disabled={isUpdatingLocation}
                                    className="flex-1 py-3 bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors text-xs font-black uppercase tracking-widest rounded-xl disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button 
                                    onClick={handleEditShiprocketLocation}
                                    disabled={isUpdatingLocation}
                                    className="flex-1 py-3 bg-primary text-white hover:bg-primary-dark transition-colors text-xs font-black uppercase tracking-widest rounded-xl disabled:opacity-50 flex justify-center items-center gap-2 shadow-lg shadow-primary/20"
                                >
                                    {isUpdatingLocation ? 'Saving...' : 'Save'}
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Shiprocket Setup Modal */}
            <AnimatePresence>
                {isShiprocketSetupModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
                        onClick={() => !isRetryingShiprocket && setIsShiprocketSetupModalOpen(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden flex flex-col p-6"
                        >
                            <h3 className="text-lg font-black text-gray-900 mb-1">Shiprocket Pickup Setup</h3>
                            <p className="text-xs text-gray-500 font-medium mb-6">
                                Provide the tailor's address details to create their Shiprocket pickup location. These will be saved to their profile.
                            </p>
                            
                            <div className="space-y-4 mb-6">
                                <div>
                                    <label className="text-[11.5px] font-black uppercase tracking-widest text-gray-400 mb-1.5 block">Street Address *</label>
                                    <input 
                                        type="text"
                                        value={shiprocketSetupForm.address}
                                        onChange={(e) => setShiprocketSetupForm(prev => ({ ...prev, address: e.target.value }))}
                                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl font-bold text-sm text-gray-900 focus:outline-none focus:border-primary"
                                        placeholder="e.g. 123 Main Road, Sector 5"
                                    />
                                    {shiprocketSetupForm.address && (shiprocketSetupForm.address.length < 10 || !/\d/.test(shiprocketSetupForm.address)) && (
                                        <p className="text-[11.5px] text-red-500 font-bold mt-1.5">
                                            Must be at least 10 chars and include a house/flat/road number.
                                        </p>
                                    )}
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-[11.5px] font-black uppercase tracking-widest text-gray-400 mb-1.5 block">City *</label>
                                        <input 
                                            type="text"
                                            value={shiprocketSetupForm.city}
                                            onChange={(e) => setShiprocketSetupForm(prev => ({ ...prev, city: e.target.value.replace(/[^A-Za-zs.'-]/g, '').slice(0, 50) }))}
                                            className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl font-bold text-sm text-gray-900 focus:outline-none focus:border-primary"
                                            placeholder="e.g. Delhi"
                                        />
                                        {placeError('City', shiprocketSetupForm.city) && <p className="text-[11.5px] text-red-500 font-bold mt-1.5">{placeError('City', shiprocketSetupForm.city)}</p>}
                                    </div>
                                    <div>
                                        <label className="text-[11.5px] font-black uppercase tracking-widest text-gray-400 mb-1.5 block">State *</label>
                                        <input 
                                            type="text"
                                            value={shiprocketSetupForm.state}
                                            onChange={(e) => setShiprocketSetupForm(prev => ({ ...prev, state: e.target.value.replace(/[^A-Za-zs.'-]/g, '').slice(0, 50) }))}
                                            className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl font-bold text-sm text-gray-900 focus:outline-none focus:border-primary"
                                            placeholder="e.g. Delhi"
                                        />
                                        {placeError('State', shiprocketSetupForm.state) && <p className="text-[11.5px] text-red-500 font-bold mt-1.5">{placeError('State', shiprocketSetupForm.state)}</p>}
                                    </div>
                                </div>
                                <div>
                                    <label className="text-[11.5px] font-black uppercase tracking-widest text-gray-400 mb-1.5 block">Pincode *</label>
                                    <input 
                                        type="text"
                                        maxLength={6}
                                        value={shiprocketSetupForm.pincode}
                                        onChange={(e) => setShiprocketSetupForm(prev => ({ ...prev, pincode: e.target.value.replace(/\D/g, '') }))}
                                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl font-bold text-sm text-gray-900 focus:outline-none focus:border-primary"
                                        placeholder="e.g. 110001"
                                    />
                                    {pincodeError(shiprocketSetupForm.pincode) && <p className="text-[11.5px] text-red-500 font-bold mt-1.5">{pincodeError(shiprocketSetupForm.pincode)}</p>}
                                </div>
                            </div>
                            
                            <div className="flex gap-3">
                                <button 
                                    onClick={() => setIsShiprocketSetupModalOpen(false)}
                                    disabled={isRetryingShiprocket}
                                    className="flex-1 py-3 bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors text-xs font-black uppercase tracking-widest rounded-xl disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button 
                                    onClick={handleRetryShiprocketSetup}
                                    disabled={isRetryingShiprocket || !shiprocketFormValid(shiprocketSetupForm)}
                                    className="flex-1 py-3 bg-primary text-white hover:bg-primary-dark transition-colors text-xs font-black uppercase tracking-widest rounded-xl disabled:opacity-50 flex justify-center items-center gap-2 shadow-lg shadow-primary/20"
                                >
                                    <Truck size={14} />
                                    {isRetryingShiprocket ? 'Creating...' : 'Create Pickup Location'}
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Document Lightbox / Viewer Modal */}
            <DocumentViewerModal
                doc={previewDoc}
                isOpen={!!previewDoc}
                onClose={() => setPreviewDoc(null)}
            />
        </div>
    );
};

export default AdminTailors;
