import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Image as ImageIcon, Send, FileText, Bell, Plus, Edit2, Trash2, Smartphone, Megaphone, X, ArrowUp, ArrowDown, RefreshCw, Upload, Eye, EyeOff, Check, Layers, ExternalLink } from 'lucide-react';
import api from '../../../utils/api';
import { toast } from 'react-hot-toast';
import { isUploadedBannerImage } from '../../../utils/bannerImage';
import { uploadVideoInChunks } from '../../../utils/videoChunkUploader';
import { SOCKET_URL } from '../../../config/constants';
import SocialLinksPanel from '../components/SocialLinksPanel';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

const resolveCatImage = (img) => {
    if (!img) return '';
    if (img.startsWith('http') || img.startsWith('data:') || img.startsWith('/landing/')) return img;
    const separator = img.startsWith('/') ? '' : '/';
    return `${SOCKET_URL}${separator}${img}`;
};
const AdminCMS = () => {
    const [selectedTab, setSelectedTab] = useState('Banners');
    const [isAddBannerModalOpen, setIsAddBannerModalOpen] = useState(false);
    const [isEditingBanner, setIsEditingBanner] = useState(false);
    const [editBannerId, setEditBannerId] = useState(null);

    // Banner States
    const [bannersData, setBannersData] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const emptyBanner = () => ({
        title: '',
        subtitle: '',
        badge: '',
        color: 'bg-gradient-to-br from-[#843D9B] to-[#ff85a2]',
        targetLocation: 'Home Page - Top Carousel',
        image: '',
    });

    const [newBanner, setNewBanner] = useState(emptyBanner());
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isImageUploading, setIsImageUploading] = useState(false);

    // CMS Content (Legal/FAQ)
    const [cmsContent, setCmsContent] = useState([]);
    const [isAddContentModalOpen, setIsAddContentModalOpen] = useState(false);
    const [newContent, setNewContent] = useState({ title: '', content: '', type: 'legal', slug: '', category: 'general' });
    const [isEditing, setIsEditing] = useState(false);
    const [editId, setEditId] = useState(null);

    // Notification States
    const [notification, setNotification] = useState({ title: '', message: '', targetAudience: 'customer' });
    const [isSending, setIsSending] = useState(false);

    // Landing Categories States
    const [landingCategories, setLandingCategories] = useState([]);
    const [isLandingModalOpen, setIsLandingModalOpen] = useState(false);
    const [editingLandingIndex, setEditingLandingIndex] = useState(null);
    const [currentLandingCat, setCurrentLandingCat] = useState({
        title: '',
        desc: '',
        img: '',
        link: '/user/services',
        isActive: true,
    });
    const [isUploadingLandingImg, setIsUploadingLandingImg] = useState(false);
    const [isSavingLanding, setIsSavingLanding] = useState(false);

    // Notification Logs
    const [isLogsModalOpen, setIsLogsModalOpen] = useState(false);
    const [notificationLogs, setNotificationLogs] = useState([]);
    const [isFetchingLogs, setIsFetchingLogs] = useState(false);

    const fetchNotificationLogs = async () => {
        setIsFetchingLogs(true);
        try {
            const res = await api.get('/admin/cms/notifications/logs');
            setNotificationLogs(res.data.data || []);
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            console.error('Failed to fetch logs:', error);
            toast.error('Failed to fetch notification logs');
        } finally {
            setIsFetchingLogs(false);
        }
    };

    useEffect(() => {
        if (isLogsModalOpen) {
            fetchNotificationLogs();
        }
    }, [isLogsModalOpen]);

    const tabs = ['Banners', 'Landing Categories', 'Notifications', 'Pages', 'FAQs', 'Measurement Video', 'Social Links'];

    const fetchData = async () => {
        setIsLoading(true);
        try {
            if (selectedTab === 'Banners') {
                const res = await api.get('/admin/cms/banners');
                setBannersData(res.data.data);
            } else if (selectedTab === 'Landing Categories') {
                const res = await api.get('/admin/landing-categories');
                setLandingCategories(res.data.data || []);
            } else if (selectedTab === 'Pages') {
                const res = await api.get('/admin/cms/content?type=legal');
                setCmsContent(res.data.data);
            } else if (selectedTab === 'FAQs') {
                const res = await api.get('/admin/cms/content?type=faq');
                setCmsContent(res.data.data);
            } else if (selectedTab === 'Measurement Video') {
                const res = await api.get('/admin/cms/content?type=video');
                setCmsContent(res.data.data);
            }
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            console.error(`Error fetching ${selectedTab}:`, error);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [selectedTab]);

    const handleDeleteBanner = async (id) => {
        if (!window.confirm('Are you sure you want to delete this banner?')) return;
        try {
            await api.delete(`/admin/cms/banners/${id}`);
            fetchData();
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            console.error('Failed to delete banner:', error);
        }
    };

    // Flip a banner between Active and Inactive straight from its card (optimistic, rolled back on failure)
    const handleToggleBannerStatus = async (banner) => {
        const nextStatus = banner.status === 'Active' ? 'Inactive' : 'Active';
        setBannersData((prev) => prev.map((b) => (b._id === banner._id ? { ...b, status: nextStatus } : b)));
        try {
            await api.put(`/admin/cms/banners/${banner._id}`, { status: nextStatus });
            toast.success(`Banner ${nextStatus === 'Active' ? 'activated' : 'deactivated'}`);
        } catch (error) {
            setBannersData((prev) => prev.map((b) => (b._id === banner._id ? { ...b, status: banner.status } : b)));
            toast.error(error.response?.data?.message || 'Failed to update banner status');
        }
    };

    const handleDeleteContent = async (id) => {
        if (!window.confirm('Are you sure you want to delete this content?')) return;
        try {
            await api.delete(`/admin/cms/content/${id}`);
            fetchData();
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            console.error('Failed to delete content:', error);
        }
    };

    const handleCreateBanner = async () => {
        if (!newBanner.title?.trim()) {
            toast.error('Banner title is required');
            return;
        }
        if (!isUploadedBannerImage(newBanner.image)) {
            toast.error('Please upload a banner image. Default or placeholder images are not allowed.');
            return;
        }
        setIsSubmitting(true);
        try {
            if (isEditingBanner) {
                await api.put(`/admin/cms/banners/${editBannerId}`, newBanner);
                toast.success('Banner updated successfully');
            } else {
                await api.post('/admin/cms/banners', newBanner);
                toast.success('Banner published successfully');
            }
            setIsAddBannerModalOpen(false);
            setNewBanner(emptyBanner());
            setIsEditingBanner(false);
            setEditBannerId(null);
            fetchData();
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            console.error('Failed to save banner:', error);
            toast.error(error.response?.data?.message || 'Failed to save banner');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleEditBanner = (banner) => {
        setNewBanner({
            title: banner.title,
            subtitle: banner.subtitle || '',
            badge: banner.badge || '',
            color: banner.color || 'bg-gradient-to-br from-[#843D9B] to-[#ff85a2]',
            targetLocation: banner.targetLocation || 'Home Page - Top Carousel',
            image: banner.image || ''
        });
        setEditBannerId(banner._id);
        setIsEditingBanner(true);
        setIsAddBannerModalOpen(true);
    };

    const handleCreateContent = async () => {
        if (!newContent.title || !newContent.content) return toast.error('Please provide Title and Video/Content link');
        setIsSubmitting(true);
        try {
            const targetType = selectedTab === 'Measurement Video' ? 'video' : (selectedTab === 'Pages' ? 'legal' : 'faq');
            const payload = { ...newContent, type: targetType };
            if (!payload.slug) payload.slug = payload.title.toLowerCase().replace(/ /g, '-');

            let targetEditId = editId;
            if (!targetEditId && (selectedTab === 'Measurement Video' || payload.type === 'video') && cmsContent?.length > 0) {
                const existing = cmsContent.find(item => item.slug === payload.slug || item.type === 'video');
                if (existing) targetEditId = existing._id;
            }

            if (targetEditId) {
                await api.put(`/admin/cms/content/${targetEditId}`, payload);
                toast.success('Content updated successfully');
            } else {
                await api.post('/admin/cms/content', payload);
                toast.success('Content published successfully');
            }

            setIsAddContentModalOpen(false);
            setNewContent({ title: '', content: '', type: 'legal', slug: '', category: 'general' });
            setIsEditing(false);
            setEditId(null);
            fetchData();
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            console.error('Failed to save content:', error);
            toast.error(error.response?.data?.message || 'Failed to save content');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleEditContent = (item) => {
        setNewContent({
            title: item.title,
            content: item.content,
            type: item.type,
            slug: item.slug || '',
            category: item.category || 'general'
        });
        setEditId(item._id);
        setIsEditing(true);
        setIsAddContentModalOpen(true);
    };

    const handleSendBroadcast = async () => {
        if (!notification.title || !notification.message) return toast.error('Please fill all fields');
        setIsSending(true);
        try {
            await api.post('/admin/cms/notifications/broadcast', notification);
            toast.success('Broadcast sent successfully');
            setNotification({ title: '', message: '', targetAudience: 'customer' });
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            console.error('Failed to send broadcast:', error);
            toast.error('Failed to send broadcast');
        } finally {
            setIsSending(false);
        }
    };

    const handleImageUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('image', file);
        formData.append('folder', 'banners');

        setIsImageUploading(true);
        try {
            const res = await api.post('/upload', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            const uploadedUrl = res.data?.data || res.data?.fileUrl;
            if (!uploadedUrl) throw new Error('No image URL returned');
            setNewBanner({ ...newBanner, image: uploadedUrl });
            toast.success('Image uploaded successfully');
        } catch (error) {
            if (error?.name === 'CanceledError' || error?.message?.toLowerCase().includes('cancel')) return;
            console.error('Upload failed:', error);
            toast.error('Image upload failed');
        } finally {
            setIsImageUploading(false);
        }
    };

    const [isVideoUploading, setIsVideoUploading] = useState(false);
    const [videoUploadProgress, setVideoUploadProgress] = useState(0);
    const [videoUploadStatus, setVideoUploadStatus] = useState('');

    const handleVideoFileUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // Reset file input so user can pick the same file again if needed
        e.target.value = '';

        setIsVideoUploading(true);
        setVideoUploadProgress(0);
        setVideoUploadStatus('Starting chunked upload...');

        try {
            const uploadedUrl = await uploadVideoInChunks(file, {
                chunkSize: 512 * 1024, // 512KB safe chunks (fits under default Nginx 1MB limit)
                onProgress: ({ percent, status }) => {
                    setVideoUploadProgress(percent);
                    setVideoUploadStatus(status);
                }
            });

            setNewContent(prev => ({ ...prev, content: uploadedUrl }));
            toast.success('Video file uploaded successfully! 🎉');
        } catch (error) {
            console.error('Video chunk upload failed:', error);
            toast.error(error.message || 'Video upload failed. Please try again.');
        } finally {
            setIsVideoUploading(false);
            setVideoUploadProgress(0);
            setVideoUploadStatus('');
        }
    };

    const handleOpenAddLandingCat = () => {
        setEditingLandingIndex(null);
        setCurrentLandingCat({
            title: '',
            desc: '',
            img: '',
            link: '/user/services',
            isActive: true,
        });
        setIsLandingModalOpen(true);
    };

    const handleOpenEditLandingCat = (index) => {
        setEditingLandingIndex(index);
        setCurrentLandingCat({ ...landingCategories[index] });
        setIsLandingModalOpen(true);
    };

    const handleLandingImgUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('image', file);
        formData.append('folder', 'landing-categories');

        setIsUploadingLandingImg(true);
        try {
            const res = await api.post('/upload', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            const uploadedUrl = res.data?.data || res.data?.fileUrl;
            if (!uploadedUrl) throw new Error('No image URL returned');
            setCurrentLandingCat(prev => ({ ...prev, img: uploadedUrl }));
            toast.success('Category photo uploaded successfully');
        } catch (error) {
            console.error('Upload failed:', error);
            toast.error('Failed to upload image');
        } finally {
            setIsUploadingLandingImg(false);
        }
    };

    const handleSaveLandingCat = async (e) => {
        e.preventDefault();
        if (!currentLandingCat.title?.trim()) {
            toast.error('Please enter category title');
            return;
        }
        if (!currentLandingCat.img?.trim()) {
            toast.error('Please upload or provide a category photo');
            return;
        }

        setIsSavingLanding(true);
        try {
            const updatedList = [...landingCategories];
            if (editingLandingIndex !== null) {
                updatedList[editingLandingIndex] = currentLandingCat;
            } else {
                updatedList.push(currentLandingCat);
            }

            const res = await api.put('/admin/landing-categories', { categories: updatedList });
            if (res.data?.success) {
                setLandingCategories(res.data.data || updatedList);
                toast.success(editingLandingIndex !== null ? 'Category updated' : 'Category added');
                setIsLandingModalOpen(false);
            }
        } catch (error) {
            console.error('Save failed:', error);
            toast.error('Failed to save category');
        } finally {
            setIsSavingLanding(false);
        }
    };

    const handleDeleteLandingCat = async (index) => {
        if (!window.confirm(`Delete "${landingCategories[index]?.title}" from landing page?`)) return;
        const updatedList = landingCategories.filter((_, i) => i !== index);
        try {
            const res = await api.put('/admin/landing-categories', { categories: updatedList });
            if (res.data?.success) {
                setLandingCategories(res.data.data || updatedList);
                toast.success('Category removed');
            }
        } catch (error) {
            toast.error('Failed to delete category');
        }
    };

    const handleMoveLandingCat = async (index, direction) => {
        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= landingCategories.length) return;

        const updatedList = [...landingCategories];
        const temp = updatedList[index];
        updatedList[index] = updatedList[targetIndex];
        updatedList[targetIndex] = temp;

        setLandingCategories(updatedList);
        try {
            await api.put('/admin/landing-categories', { categories: updatedList });
            toast.success('Order updated');
        } catch (error) {
            toast.error('Failed to save order');
        }
    };

    const handleToggleLandingCatActive = async (index) => {
        const updatedList = [...landingCategories];
        updatedList[index] = {
            ...updatedList[index],
            isActive: updatedList[index].isActive === false ? true : false,
        };
        setLandingCategories(updatedList);
        try {
            await api.put('/admin/landing-categories', { categories: updatedList });
            toast.success(`Category ${updatedList[index].isActive ? 'activated' : 'hidden'}`);
        } catch (error) {
            toast.error('Failed to update status');
        }
    };

    const handleResetLandingCats = async () => {
        if (!window.confirm('Reset all landing page categories back to default 6 categories?')) return;
        try {
            const res = await api.post('/admin/landing-categories/reset');
            if (res.data?.success) {
                setLandingCategories(res.data.data || []);
                toast.success('Reset to default categories');
            }
        } catch (error) {
            toast.error('Failed to reset categories');
        }
    };

    const getStatusStyle = (status) => {
        switch (status) {
            case 'Active': return 'bg-green-100 text-green-700 border-green-200';
            case 'Scheduled': return 'bg-blue-100 text-blue-700 border-blue-200';
            default: return 'bg-gray-100 text-gray-700 border-gray-200';
        }
    };

    return (
        <div className="h-full flex flex-col space-y-6 relative">
            <div className="flex justify-between items-start">
                <div>
                    <h1 className="text-2xl font-black text-gray-900 tracking-tight">Content Management</h1>
                    <p className="text-xs text-gray-500 font-medium mt-1">Manage app content, push notifications, and legal documents</p>
                </div>
                {selectedTab === 'Banners' && (
                    <button
                        onClick={() => {
                            setIsEditingBanner(false);
                            setEditBannerId(null);
                            setNewBanner(emptyBanner());
                            setIsAddBannerModalOpen(true);
                        }}
                        className="flex items-center gap-2 px-4 py-2.5 bg-primary text-white text-xs font-black rounded-xl hover:bg-primary-dark shadow-lg shadow-green-900/20 transition-all uppercase tracking-widest"
                    >
                        <Plus size={16} /> Add Banner
                    </button>
                )}
                {selectedTab === 'Landing Categories' && (
                    <div className="flex items-center gap-2">
                        <button
                            onClick={handleResetLandingCats}
                            className="flex items-center gap-2 px-3.5 py-2.5 bg-gray-100 text-gray-700 hover:text-gray-900 text-xs font-black rounded-xl hover:bg-gray-200 transition-all uppercase tracking-wider cursor-pointer"
                            title="Reset to 6 default categories"
                        >
                            <RefreshCw size={14} /> Reset Defaults
                        </button>
                        <button
                            onClick={handleOpenAddLandingCat}
                            className="flex items-center gap-2 px-4 py-2.5 bg-primary text-white text-xs font-black rounded-xl hover:bg-primary-dark shadow-lg shadow-purple-900/20 transition-all uppercase tracking-widest cursor-pointer"
                        >
                            <Plus size={16} /> Add Category
                        </button>
                    </div>
                )}
                {(selectedTab === 'Pages' || selectedTab === 'FAQs') && (
                    <button
                        onClick={() => {
                            setIsEditing(false);
                            setEditId(null);
                            setNewContent({ title: '', content: '', type: 'legal', slug: '', category: 'general' });
                            setIsAddContentModalOpen(true);
                        }}
                        className="flex items-center gap-2 px-4 py-2.5 bg-primary text-white text-xs font-black rounded-xl hover:bg-primary-dark shadow-lg shadow-green-900/20 transition-all uppercase tracking-widest"
                    >
                        <Plus size={16} /> Add {selectedTab === 'Pages' ? 'Document' : 'FAQ'}
                    </button>
                )}
                {selectedTab === 'Measurement Video' && (
                    <button
                        onClick={() => {
                            if (cmsContent && cmsContent.length > 0) {
                                const existing = cmsContent[0];
                                setNewContent({
                                    title: existing.title || 'How to Measure Body Guide',
                                    content: existing.content || '',
                                    type: 'video',
                                    slug: existing.slug || 'measurement-guide-video',
                                    category: existing.category || 'customer'
                                });
                                setEditId(existing._id);
                                setIsEditing(true);
                            } else {
                                setIsEditing(false);
                                setEditId(null);
                                setNewContent({
                                    title: 'How to Measure Body Guide',
                                    content: '',
                                    type: 'video',
                                    slug: 'measurement-guide-video',
                                    category: 'customer'
                                });
                            }
                            setIsAddContentModalOpen(true);
                        }}
                        className="flex items-center gap-2 px-4 py-2.5 bg-primary-dark text-white text-xs font-black rounded-xl hover:bg-purple-800 shadow-lg shadow-purple-900/20 transition-all uppercase tracking-widest cursor-pointer"
                    >
                        <Plus size={16} /> {cmsContent && cmsContent.length > 0 ? 'Edit Guide Video' : 'Add Guide Video'}
                    </button>
                )}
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
                        </button>
                    ))}
                </div>
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-y-auto pb-6 relative">
                {isLoading && (
                    <div className="w-full h-1 bg-gray-100 overflow-hidden absolute top-0 left-0 z-10">
                        <div className="h-full bg-primary animate-pulse w-1/3"></div>
                    </div>
                )}
                {selectedTab === 'Banners' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {bannersData.map(banner => (
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                key={banner._id}
                                className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden group"
                            >
                                <div className="h-40 bg-gray-100 relative overflow-hidden">
                                    <img src={banner.image} alt={banner.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                                    <div className="absolute top-3 left-3">
                                        <span className={`px-2 py-1 rounded-lg text-[10.5px] font-black border uppercase tracking-wider backdrop-blur-md ${getStatusStyle(banner.status)}`}>
                                            {banner.status}
                                        </span>
                                    </div>
                                    <div className="absolute top-3 right-3 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button onClick={() => handleEditBanner(banner)} className="p-1.5 bg-white text-gray-700 hover:text-primary shadow-sm rounded-lg transition-colors">
                                            <Edit2 size={14} />
                                        </button>
                                        <button onClick={() => handleDeleteBanner(banner._id)} className="p-1.5 bg-white text-gray-700 hover:text-red-600 shadow-sm rounded-lg transition-colors">
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                                <div className="p-4 flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <h3 className="text-sm font-black text-gray-900 truncate">{banner.title}</h3>
                                        <p className="text-[11.5px] text-gray-500 font-bold uppercase tracking-widest mt-1">Placement: {banner.targetLocation}</p>
                                    </div>
                                    <button
                                        type="button"
                                        role="switch"
                                        aria-checked={banner.status === 'Active'}
                                        aria-label={banner.status === 'Active' ? 'Deactivate banner' : 'Activate banner'}
                                        title={banner.status === 'Active' ? 'Click to deactivate' : 'Click to activate'}
                                        onClick={() => handleToggleBannerStatus(banner)}
                                        className={`relative shrink-0 w-11 h-6 rounded-full transition-colors duration-200 ${banner.status === 'Active' ? 'bg-emerald-500' : 'bg-gray-300'}`}
                                    >
                                        <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${banner.status === 'Active' ? 'translate-x-5' : 'translate-x-0'}`} />
                                    </button>
                                </div>
                            </motion.div>
                        ))}
                    </div>
                )}

                {selectedTab === 'Landing Categories' && (
                    <div className="space-y-6">
                        {/* Information Banner */}
                        <div className="bg-gradient-to-r from-purple-50 via-pink-50/40 to-purple-50/20 border border-purple-200/80 p-5 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="flex items-start gap-3.5">
                                <div className="w-10 h-10 rounded-xl bg-[#843D9B] text-white flex items-center justify-center shrink-0 shadow-md shadow-purple-900/20">
                                    <Layers size={20} />
                                </div>
                                <div>
                                    <h3 className="text-sm font-black text-gray-900">Landing Page: "Popular Categories"</h3>
                                    <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">
                                        These categories appear on the main website homepage with their customized photos, titles, and descriptions. Click any card to edit its photo or details.
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[12.5px] font-bold text-purple-700 bg-purple-100/80 px-3 py-1 rounded-full border border-purple-200">
                                    {landingCategories.length} Categories Live
                                </span>
                            </div>
                        </div>

                        {/* Categories Grid */}
                        {landingCategories.length === 0 ? (
                            <div className="bg-white border border-gray-100 rounded-3xl p-12 text-center shadow-sm">
                                <ImageIcon size={44} className="mx-auto text-gray-300 mb-3" />
                                <h4 className="text-base font-bold text-gray-800">No Landing Categories Found</h4>
                                <p className="text-xs text-gray-500 mt-1 mb-5">Click below to restore the standard 6 categories or add a new one.</p>
                                <div className="flex items-center justify-center gap-3">
                                    <button
                                        onClick={handleResetLandingCats}
                                        className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
                                    >
                                        <RefreshCw size={14} /> Restore Defaults
                                    </button>
                                    <button
                                        onClick={handleOpenAddLandingCat}
                                        className="px-5 py-2.5 bg-primary hover:bg-primary-dark text-white text-xs font-bold rounded-xl transition-colors flex items-center gap-2 shadow-sm cursor-pointer"
                                    >
                                        <Plus size={14} /> Add Category
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                {landingCategories.map((cat, idx) => {
                                    const imageSrc = resolveCatImage(cat.img);
                                    const isActive = cat.isActive !== false;
                                    return (
                                        <motion.div
                                            initial={{ opacity: 0, y: 15 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            transition={{ delay: idx * 0.04 }}
                                            key={cat._id || cat.title || idx}
                                            className={`bg-white rounded-2xl border transition-all duration-300 overflow-hidden group shadow-sm hover:shadow-md ${isActive ? 'border-gray-200/80' : 'border-gray-200 opacity-60 bg-gray-50/50'}`}
                                        >
                                            {/* Image container in 4:5 ratio matching landing page */}
                                            <div className="relative aspect-[4/5] bg-gray-100 overflow-hidden">
                                                <img
                                                    src={imageSrc}
                                                    alt={cat.title}
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                                    onError={(e) => {
                                                        e.target.src = '/landing/category_womens_wear.png';
                                                    }}
                                                />

                                                {/* Status Pill Badge */}
                                                <div className="absolute top-3 left-3 z-10">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleToggleLandingCatActive(idx)}
                                                        className={`px-2.5 py-1 rounded-lg text-[10.5px] font-black border uppercase tracking-wider backdrop-blur-md cursor-pointer flex items-center gap-1 shadow-sm transition-transform active:scale-95 ${isActive ? 'bg-emerald-500/90 text-white border-emerald-600' : 'bg-gray-800/80 text-white border-gray-700'}`}
                                                        title="Click to toggle visibility on landing page"
                                                    >
                                                        {isActive ? <Eye size={10} /> : <EyeOff size={10} />}
                                                        {isActive ? 'Active' : 'Hidden'}
                                                    </button>
                                                </div>

                                                {/* Reorder and Action Buttons on Hover */}
                                                <div className="absolute top-3 right-3 flex items-center gap-1.5 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity z-10">
                                                    {/* Move Up */}
                                                    <button
                                                        disabled={idx === 0}
                                                        onClick={() => handleMoveLandingCat(idx, 'up')}
                                                        className="p-1.5 bg-white/90 hover:bg-white text-gray-700 shadow-sm rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                                        title="Move earlier"
                                                    >
                                                        <ArrowUp size={14} />
                                                    </button>
                                                    {/* Move Down */}
                                                    <button
                                                        disabled={idx === landingCategories.length - 1}
                                                        onClick={() => handleMoveLandingCat(idx, 'down')}
                                                        className="p-1.5 bg-white/90 hover:bg-white text-gray-700 shadow-sm rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                                        title="Move later"
                                                    >
                                                        <ArrowDown size={14} />
                                                    </button>
                                                    {/* Edit */}
                                                    <button
                                                        onClick={() => handleOpenEditLandingCat(idx)}
                                                        className="p-1.5 bg-white text-gray-700 hover:text-primary shadow-sm rounded-lg transition-colors cursor-pointer"
                                                        title="Edit photo & details"
                                                    >
                                                        <Edit2 size={14} />
                                                    </button>
                                                    {/* Delete */}
                                                    <button
                                                        onClick={() => handleDeleteLandingCat(idx)}
                                                        className="p-1.5 bg-white text-gray-700 hover:text-red-600 shadow-sm rounded-lg transition-colors cursor-pointer"
                                                        title="Remove from landing page"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>

                                                {/* Quick Overlay button to change photo */}
                                                <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/70 via-black/30 to-transparent flex items-center justify-between opacity-0 group-hover:opacity-100 transition-opacity">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenEditLandingCat(idx)}
                                                        className="text-[12.5px] font-bold text-white bg-white/20 hover:bg-white/30 backdrop-blur-sm px-3 py-1 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                                                    >
                                                        <Upload size={12} /> Change Photo
                                                    </button>
                                                    <span className="text-[11.5px] text-white/80 font-bold uppercase tracking-wider">
                                                        Position #{idx + 1}
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Details */}
                                            <div className="p-4">
                                                <div className="flex justify-between items-start gap-2 mb-1.5">
                                                    <h3 className="text-sm font-black text-gray-900 group-hover:text-primary transition-colors">
                                                        {cat.title}
                                                    </h3>
                                                    {cat.link && (
                                                        <span className="text-[11.5px] text-gray-400 flex items-center gap-1 font-mono shrink-0">
                                                            {cat.link}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-xs text-gray-500 leading-snug line-clamp-2">
                                                    {cat.desc || 'No description provided'}
                                                </p>

                                                <div className="mt-3.5 pt-3 border-t border-gray-100 flex items-center justify-between">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenEditLandingCat(idx)}
                                                        className="text-[12.5px] font-bold text-primary hover:text-primary-dark flex items-center gap-1 cursor-pointer"
                                                    >
                                                        Edit Photo & Details <Edit2 size={11} />
                                                    </button>
                                                    <span className="text-[11.5px] font-bold text-gray-400">
                                                        Slot {idx + 1} of {landingCategories.length}
                                                    </span>
                                                </div>
                                            </div>
                                        </motion.div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {selectedTab === 'Notifications' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-6">
                            <div>
                                <h3 className="text-sm font-black text-gray-900 flex items-center gap-2 tracking-tight">
                                    <Megaphone size={18} className="text-primary" />
                                    Broadcast Push Notification
                                </h3>
                                <p className="text-[11.5px] text-gray-500 font-medium mt-1">Send manual alerts to all active users</p>
                            </div>

                            <div className="space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Target Audience</label>
                                    <select
                                        value={notification.targetAudience}
                                        onChange={e => setNotification({ ...notification, targetAudience: e.target.value })}
                                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-900 outline-none focus:border-primary transition-colors appearance-none"
                                    >
                                        <option value="customer">All Customers</option>
                                        <option value="tailor">All Tailors</option>
                                        <option value="delivery">Delivery Partners</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Notification Title</label>
                                    <input
                                        type="text"
                                        value={notification.title}
                                        onChange={e => setNotification({ ...notification, title: e.target.value })}
                                        placeholder="e.g. 50% Off on Stitching"
                                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-900 outline-none focus:border-primary transition-colors"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Message Body</label>
                                    <textarea
                                        rows={4}
                                        value={notification.message}
                                        onChange={e => setNotification({ ...notification, message: e.target.value })}
                                        placeholder="Type your message here..."
                                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-900 outline-none focus:border-primary transition-colors resize-none"
                                    ></textarea>
                                </div>
                                <button
                                    onClick={handleSendBroadcast}
                                    disabled={isSending}
                                    className="w-full py-3 bg-primary text-white text-xs font-black rounded-xl hover:bg-primary-dark shadow-lg shadow-green-900/20 transition-all uppercase tracking-widest flex justify-center items-center gap-2 disabled:opacity-50"
                                >
                                    {isSending ? <div className="w-5 h-5 border-2 border-white border-t-transparent animate-spin rounded-full" /> : <Send size={16} />}
                                    {isSending ? 'Sending...' : 'Send Broadcast'}
                                </button>
                            </div>
                        </div>

                        <div className="bg-gradient-to-br from-primary to-primary-dark p-6 rounded-2xl shadow-sm text-white flex flex-col items-center justify-center text-center relative overflow-hidden group">
                            <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                                <Smartphone size={100} />
                            </div>
                            <Smartphone size={48} className="text-white/80 mb-4 relative z-10" />
                            <h3 className="text-lg font-black tracking-tight relative z-10">Automated Flows</h3>
                            <p className="text-xs text-white/70 mt-2 max-w-sm relative z-10">Transactional notifications (order updates, shipping, payments) are handled automatically by the system algorithms.</p>
                            <button onClick={() => setIsLogsModalOpen(true)} className="mt-6 px-6 py-2.5 bg-white text-primary text-[11.5px] font-black rounded-xl hover:shadow-lg transition-all uppercase tracking-widest relative z-10">
                                View Notification Logs
                            </button>
                        </div>
                    </div>
                )}

                {selectedTab === 'Pages' && (
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                        <table className="w-full text-left whitespace-nowrap">
                            <thead>
                                <tr className="bg-gray-50/50 text-gray-400 font-bold text-[11.5px] uppercase tracking-[0.2em] border-b border-gray-100">
                                    <th className="px-6 py-4">Document Title</th>
                                    <th className="px-6 py-4">Last Updated</th>
                                    <th className="px-6 py-4">Status</th>
                                    <th className="px-6 py-4 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {cmsContent.map((doc, i) => (
                                    <tr key={i} className="hover:bg-primary/5 transition-colors group">
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-3">
                                                <div className="p-2 bg-gray-100 text-gray-500 rounded-lg group-hover:text-primary group-hover:bg-primary/10 transition-colors">
                                                    <FileText size={16} />
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className="text-sm font-bold text-gray-900 group-hover:text-primary transition-colors">{doc.title}</span>
                                                    <span className="text-[11.5px] text-gray-400 font-medium">/{doc.slug}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className="text-xs font-bold text-gray-500">{new Date(doc.updatedAt).toLocaleDateString()}</span>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className={`px-2 py-1 rounded-lg text-[10.5px] font-black border uppercase tracking-wider ${doc.isActive ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}`}>
                                                {doc.isActive ? 'Published' : 'Draft'}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-right">
                                            <div className="flex justify-end gap-2">
                                                <button
                                                    onClick={() => handleEditContent(doc)}
                                                    className="px-4 py-2 bg-gray-50 text-primary text-[11.5px] font-black rounded-lg hover:bg-gray-100 uppercase tracking-widest border border-gray-200"
                                                >
                                                    Edit
                                                </button>
                                                <button onClick={() => handleDeleteContent(doc._id)} className="p-2 text-gray-400 hover:text-red-500 transition-colors">
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {cmsContent.length === 0 && (
                                    <tr>
                                        <td colSpan="4" className="px-6 py-12 text-center text-gray-400 text-xs font-bold">No legal documents found.</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}

                {selectedTab === 'FAQs' && (
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                        <table className="w-full text-left whitespace-nowrap">
                            <thead>
                                <tr className="bg-gray-50/50 text-gray-400 font-bold text-[11.5px] uppercase tracking-[0.2em] border-b border-gray-100">
                                    <th className="px-6 py-4">Question</th>
                                    <th className="px-6 py-4">Category</th>
                                    <th className="px-6 py-4">Status</th>
                                    <th className="px-6 py-4 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {cmsContent.map((faq, i) => (
                                    <tr key={i} className="hover:bg-primary/5 transition-colors group">
                                        <td className="px-6 py-4 max-w-md">
                                            <span className="text-sm font-bold text-gray-900 group-hover:text-primary transition-colors block truncate">{faq.title}</span>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className="text-[11.5px] font-black uppercase text-gray-400 tracking-widest">{faq.category}</span>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className={`px-2 py-1 rounded-lg text-[10.5px] font-black border uppercase tracking-wider ${faq.isActive ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}`}>
                                                {faq.isActive ? 'Active' : 'Hidden'}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-right">
                                            <div className="flex justify-end gap-2">
                                                <button
                                                    onClick={() => handleEditContent(faq)}
                                                    className="px-4 py-2 bg-gray-50 text-primary text-[11.5px] font-black rounded-lg hover:bg-gray-100 uppercase tracking-widest border border-gray-200"
                                                >
                                                    Edit
                                                </button>
                                                <button onClick={() => handleDeleteContent(faq._id)} className="p-2 text-gray-400 hover:text-red-500 transition-colors">
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {cmsContent.length === 0 && (
                                    <tr>
                                        <td colSpan="4" className="px-6 py-12 text-center text-gray-400 text-xs font-bold">No FAQs found.</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}

                {selectedTab === 'Social Links' && <SocialLinksPanel />}

                {selectedTab === 'Measurement Video' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {cmsContent.map((vid) => (
                            <div key={vid._id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden flex flex-col">
                                <div className="p-4 bg-purple-50/50 border-b border-gray-100 flex items-center justify-between">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <div className="w-8 h-8 rounded-xl bg-purple-100 text-primary flex items-center justify-center font-bold shrink-0">
                                            🎥
                                        </div>
                                        <div className="min-w-0">
                                            <h4 className="text-sm font-extrabold text-gray-900 truncate">{vid.title}</h4>
                                            <span className="text-[11.5px] text-gray-400 font-mono">/{vid.slug}</span>
                                        </div>
                                    </div>
                                    <span className={`px-2 py-1 rounded-lg text-[10.5px] font-black border uppercase tracking-wider shrink-0 ${vid.isActive ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'}`}>
                                        {vid.isActive ? 'Published' : 'Hidden'}
                                    </span>
                                </div>

                                <div className="p-4 flex-1 space-y-3">
                                    <div className="aspect-video w-full bg-slate-900 rounded-xl overflow-hidden shadow-inner flex items-center justify-center relative">
                                        {vid.content?.includes('youtube') || vid.content?.includes('youtu.be') ? (
                                            <iframe 
                                                className="w-full h-full"
                                                src={vid.content.includes('embed') ? vid.content : `https://www.youtube-nocookie.com/embed/${vid.content.includes('watch?v=') ? vid.content.split('watch?v=')[1]?.split('&')[0] : vid.content.split('youtu.be/')[1]?.split('?')[0]}`} 
                                                title={vid.title}
                                                allowFullScreen
                                            />
                                        ) : (
                                            <video src={vid.content} controls className="w-full h-full object-contain" />
                                        )}
                                    </div>
                                    <div className="text-[12.5px] text-gray-600 truncate font-mono bg-gray-50 p-2.5 rounded-xl border border-gray-100 flex items-center justify-between">
                                        <span className="truncate"><span className="font-bold text-gray-400">URL:</span> {vid.content}</span>
                                    </div>
                                </div>

                                <div className="p-3.5 bg-gray-50/50 border-t border-gray-100 flex justify-end gap-2">
                                    <button
                                        onClick={() => handleEditContent(vid)}
                                        className="px-4 py-2 bg-white text-primary text-[11.5px] font-black rounded-lg hover:bg-purple-50 uppercase tracking-widest border border-purple-200 shadow-2xs cursor-pointer"
                                    >
                                        Edit Video
                                    </button>
                                    <button onClick={() => handleDeleteContent(vid._id)} className="p-2 text-gray-400 hover:text-red-500 transition-colors cursor-pointer">
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            </div>
                        ))}
                        {cmsContent.length === 0 && (
                            <div className="col-span-full bg-white rounded-2xl p-12 border border-gray-100 text-center space-y-3">
                                <div className="w-12 h-12 rounded-2xl bg-purple-50 text-primary flex items-center justify-center mx-auto text-2xl">
                                    🎥
                                </div>
                                <h3 className="text-sm font-extrabold text-gray-800">No Measurement Guide Video Added Yet</h3>
                                <p className="text-xs text-gray-500 max-w-sm mx-auto">
                                    Add a YouTube video link or upload an MP4 video to show in the Measurement Guide modal for customers.
                                </p>
                                <button
                                    onClick={() => {
                                        setIsEditing(false);
                                        setEditId(null);
                                        setNewContent({
                                            title: 'How to Measure Body Guide',
                                            content: '',
                                            type: 'video',
                                            slug: 'measurement-guide-video',
                                            category: 'customer'
                                        });
                                        setIsAddContentModalOpen(true);
                                    }}
                                    className="px-5 py-2.5 bg-primary-dark text-white text-xs font-black rounded-xl hover:bg-purple-800 shadow-md cursor-pointer inline-flex items-center gap-1.5"
                                >
                                    <Plus size={15} /> Add Guide Video Now
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Add Banner Modal */}
            <AnimatePresence>
                {isAddBannerModalOpen && (
                    <>
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
                            onClick={() => setIsAddBannerModalOpen(false)}
                        >
                            <motion.div
                                initial={{ scale: 0.95, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.95, opacity: 0 }}
                                onClick={(e) => e.stopPropagation()}
                                className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden flex flex-col"
                            >
                                <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                                    <h2 className="text-lg font-black tracking-tight text-gray-900">{isEditingBanner ? 'Edit Banner' : 'Upload Banner'}</h2>
                                    <button onClick={() => setIsAddBannerModalOpen(false)} className="p-2 bg-white border border-gray-200 text-gray-400 hover:text-gray-900 rounded-full transition-colors shadow-sm">
                                        <X size={20} />
                                    </button>
                                </div>
                                <div className="p-6 space-y-5 flex-1 bg-white">
                                    <div>
                                        <label className="block text-[11.5px] font-black uppercase text-gray-500 tracking-widest mb-1.5">Banner Title (Internal)</label>
                                        <input type="text" value={newBanner.title} onChange={e => setNewBanner({ ...newBanner, title: e.target.value })} placeholder="e.g. Diwali Flash Sale" className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 outline-none focus:border-primary transition-colors" />
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-[11.5px] font-black uppercase text-gray-500 tracking-widest mb-1.5">Subtitle (Public)</label>
                                            <input type="text" value={newBanner.subtitle} onChange={e => setNewBanner({ ...newBanner, subtitle: e.target.value })} placeholder="e.g. On your first custom stitching order" className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 outline-none focus:border-primary transition-colors" />
                                        </div>
                                        <div>
                                            <label className="block text-[11.5px] font-black uppercase text-gray-500 tracking-widest mb-1.5">Badge Text</label>
                                            <input type="text" value={newBanner.badge} onChange={e => setNewBanner({ ...newBanner, badge: e.target.value })} placeholder="e.g. LIMITED OFFER" className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 outline-none focus:border-primary transition-colors" />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-[11.5px] font-black uppercase text-gray-500 tracking-widest mb-1.5">Placement Location</label>
                                            <select value={newBanner.targetLocation} onChange={e => setNewBanner({ ...newBanner, targetLocation: e.target.value })} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 outline-none focus:border-primary transition-colors appearance-none">
                                                <option value="Store Tab - Header Banner">Store Page - Top Banner (/user/store)</option>
                                                <option value="Home Page - Top Carousel">Home Page - Top Carousel</option>
                                                <option value="Promotional Popup">Promotional Popup</option>
                                                <option value="Partner App - Dashboard Banner">Partner App - Dashboard Banner</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[11.5px] font-black uppercase text-gray-500 tracking-widest mb-1.5">Gradient Color (Tailwind)</label>
                                            <select value={newBanner.color} onChange={e => setNewBanner({ ...newBanner, color: e.target.value })} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 outline-none focus:border-primary transition-colors appearance-none">
                                                <option value="bg-gradient-to-br from-[#843D9B] to-[#ff85a2]">SilaiWala Pink</option>
                                                <option value="bg-gradient-to-br from-[#1e3e5a] to-[#2d5a8c]">Deep Ocean Blue</option>
                                                <option value="bg-gradient-to-br from-[#5a1e3e] to-[#8c2d5a]">Luxury Purple</option>
                                                <option value="bg-gradient-to-br from-[#1e3932] to-[#2d5246]">Classic Emerald</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div>
                                        <div className="flex justify-between items-end mb-1.5">
                                            <label className="block text-[11.5px] font-black uppercase text-gray-500 tracking-widest">Banner Image *</label>
                                            <span className="text-[10.5px] font-medium text-gray-400">Recommended: 1200×400 (3:1)</span>
                                        </div>
                                        <div className="flex flex-col gap-3">
                                            <div className="relative">
                                                <input
                                                    type="file"
                                                    accept="image/jpeg,image/png,image/webp,image/*"
                                                    onChange={handleImageUpload}
                                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                                                    disabled={isImageUploading}
                                                />
                                                <button
                                                    type="button"
                                                    className="w-full py-4 bg-gray-50 border-2 border-dashed border-gray-200 rounded-xl hover:bg-gray-100 hover:border-primary/40 transition-colors flex flex-col items-center justify-center gap-2"
                                                >
                                                    {isImageUploading ? (
                                                        <div className="w-6 h-6 border-2 border-primary border-t-transparent animate-spin rounded-full" />
                                                    ) : (
                                                        <ImageIcon size={24} className="text-gray-400" />
                                                    )}
                                                    <span className="text-[11.5px] font-black uppercase tracking-widest text-gray-600">
                                                        {newBanner.image ? 'Change Image' : 'Upload Banner Image'}
                                                    </span>
                                                    <span className="text-[10.5px] text-gray-400 font-medium">JPG, PNG or WEBP — upload required</span>
                                                </button>
                                            </div>
                                            {newBanner.image && isUploadedBannerImage(newBanner.image) && (
                                                <div className="h-32 w-full rounded-xl border border-gray-100 overflow-hidden bg-gray-50 relative group">
                                                    <img src={newBanner.image} alt="Preview" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                                                    <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                        <span className="text-[11.5px] font-black text-white uppercase tracking-widest bg-black/40 px-3 py-1.5 rounded-lg backdrop-blur-sm">Live Preview</span>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setNewBanner({ ...newBanner, image: '' })}
                                                        className="absolute top-2 right-2 p-1.5 bg-white/90 text-red-600 rounded-lg text-[11.5px] font-black uppercase shadow-sm hover:bg-white"
                                                    >
                                                        Remove
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <div className="p-6 border-t border-gray-100 bg-gray-50/50 flex justify-end gap-3 rounded-b-3xl">
                                    <button onClick={() => setIsAddBannerModalOpen(false)} className="px-6 py-3 bg-white border border-gray-200 text-gray-600 text-xs font-black rounded-xl hover:bg-gray-50 transition-colors uppercase tracking-widest">
                                        Cancel
                                    </button>
                                    <button disabled={isSubmitting} onClick={handleCreateBanner} className="px-6 py-3 bg-primary text-white text-xs font-black rounded-xl hover:bg-primary-dark shadow-lg shadow-green-900/20 transition-all uppercase tracking-widest disabled:opacity-50">
                                        {isSubmitting ? (isEditingBanner ? 'Updating...' : 'Publishing...') : (isEditingBanner ? 'Update Banner' : 'Publish Banner')}
                                    </button>
                                </div>
                            </motion.div>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>

            {/* Add Content Modal (Legal/FAQ) */}
            <AnimatePresence>
                {isAddContentModalOpen && (
                    <>
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
                            onClick={() => setIsAddContentModalOpen(false)}
                        >
                            <motion.div
                                initial={{ scale: 0.95, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.95, opacity: 0 }}
                                onClick={(e) => e.stopPropagation()}
                                className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden flex flex-col"
                            >
                                <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                                    <h2 className="text-lg font-black tracking-tight text-gray-900">
                                        {isEditing ? 'Edit' : 'Add'} {(selectedTab === 'Measurement Video' || newContent.type === 'video') ? 'Measurement Guide Video' : (selectedTab === 'Pages' ? 'Page Document' : 'FAQ')}
                                    </h2>
                                    <button onClick={() => setIsAddContentModalOpen(false)} className="p-2 bg-white border border-gray-200 text-gray-400 hover:text-gray-900 rounded-full transition-colors shadow-sm">
                                        <X size={20} />
                                    </button>
                                </div>
                                <div className="p-6 space-y-5 flex-1 bg-white overflow-y-auto max-h-[70vh]">
                                    <div>
                                        <label className="block text-[11.5px] font-black uppercase text-gray-500 tracking-widest mb-1.5">
                                            {(selectedTab === 'Measurement Video' || newContent.type === 'video') ? 'Video Title' : (selectedTab === 'Pages' ? 'Document Title' : 'Question')}
                                        </label>
                                        <input 
                                            type="text" 
                                            value={newContent.title} 
                                            onChange={e => setNewContent({ ...newContent, title: e.target.value })} 
                                            placeholder={(selectedTab === 'Measurement Video' || newContent.type === 'video') ? "e.g. How to Measure Body Guide" : (selectedTab === 'Pages' ? "e.g. Privacy Policy" : "e.g. How to track my order?")} 
                                            className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 outline-none focus:border-primary transition-colors" 
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-[11.5px] font-black uppercase text-gray-500 tracking-widest mb-1.5">URL Slug</label>
                                            <input 
                                                type="text" 
                                                value={newContent.slug} 
                                                onChange={e => setNewContent({ ...newContent, slug: e.target.value })} 
                                                placeholder="e.g. measurement-guide-video" 
                                                className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 outline-none focus:border-primary transition-colors" 
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11.5px] font-black uppercase text-gray-500 tracking-widest mb-1.5">Category</label>
                                            <select value={newContent.category} onChange={e => setNewContent({ ...newContent, category: e.target.value })} className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 outline-none focus:border-primary transition-colors appearance-none">
                                                <option value="customer">Customer</option>
                                                <option value="general">General</option>
                                                <option value="tailor">Tailor</option>
                                                <option value="executive">Measurement Executive</option>
                                            </select>
                                        </div>
                                    </div>

                                    {(selectedTab === 'Measurement Video' || newContent.type === 'video') ? (
                                        <div className="space-y-4">
                                            <div>
                                                <div className="flex justify-between items-center mb-1.5">
                                                    <label className="block text-[11.5px] font-black uppercase text-gray-500 tracking-widest">
                                                        Video URL or Upload Video File
                                                    </label>
                                                    <label className="cursor-pointer text-xs font-bold text-primary bg-purple-100 hover:bg-purple-200 border border-purple-200 px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 shadow-2xs">
                                                        {isVideoUploading ? (
                                                            <span className="flex items-center gap-1.5 text-purple-700">
                                                                <span className="w-3 h-3 border-2 border-purple-700 border-t-transparent animate-spin rounded-full"></span>
                                                                Uploading {videoUploadProgress}%
                                                            </span>
                                                        ) : (
                                                            <>
                                                                <span>📁 Upload Video File</span>
                                                                <input 
                                                                    type="file" 
                                                                    accept="video/mp4,video/webm,video/quicktime,video/*" 
                                                                    onChange={handleVideoFileUpload} 
                                                                    className="hidden" 
                                                                    disabled={isVideoUploading}
                                                                />
                                                            </>
                                                        )}
                                                    </label>
                                                </div>

                                                {/* Chunked Upload Real-Time Progress Bar */}
                                                {isVideoUploading && (
                                                    <div className="mb-3.5 p-3.5 bg-gradient-to-br from-purple-50 via-pink-50/50 to-purple-50/30 border border-purple-200/90 rounded-2xl shadow-xs">
                                                        <div className="flex justify-between items-center text-xs font-bold mb-2">
                                                            <span className="text-purple-900 flex items-center gap-2">
                                                                <span className="relative flex h-2 w-2">
                                                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-purple-400 opacity-75"></span>
                                                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-purple-600"></span>
                                                                </span>
                                                                {videoUploadStatus || 'Uploading chunks...'}
                                                            </span>
                                                            <span className="text-purple-800 font-extrabold text-xs px-2 py-0.5 bg-purple-100/90 rounded-full border border-purple-200">
                                                                {videoUploadProgress}%
                                                            </span>
                                                        </div>
                                                        {/* Progress Track & Bar */}
                                                        <div className="w-full bg-purple-200/60 h-2.5 rounded-full overflow-hidden p-0.5 shadow-inner">
                                                            <div 
                                                                className="bg-gradient-to-r from-purple-600 via-pink-500 to-[#FD0053] h-full rounded-full transition-all duration-300 ease-out shadow-xs"
                                                                style={{ width: `${Math.max(3, videoUploadProgress)}%` }}
                                                            />
                                                        </div>
                                                        <div className="flex justify-between items-center text-[11.5px] text-purple-600/80 mt-1.5 font-semibold">
                                                            <span>Chunked Transfer: 512KB per piece</span>
                                                            <span>Please keep window open</span>
                                                        </div>
                                                    </div>
                                                )}

                                                <input 
                                                    type="text" 
                                                    value={newContent.content} 
                                                    onChange={e => setNewContent({ ...newContent, content: e.target.value })} 
                                                    placeholder="https://www.youtube.com/watch?v=... or click Upload Video File" 
                                                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 outline-none focus:border-primary transition-colors" 
                                                />
                                                <p className="text-[11.5px] text-gray-400 mt-1.5 font-medium leading-relaxed">
                                                    💡 <b>Option 1:</b> Click <b>Upload Video File</b> to pick any video (1 min, 2 min, 5 min+) from your PC. It will automatically upload in smooth 512KB chunks.<br />
                                                    💡 <b>Option 2:</b> Or paste a YouTube video link (e.g. https://www.youtube.com/watch?v=...) directly into the field above.
                                                </p>
                                            </div>

                                            {/* Video Live Preview */}
                                            {newContent.content && (
                                                <div>
                                                    <label className="block text-[11.5px] font-black uppercase text-primary tracking-widest mb-1.5">
                                                        Video Live Preview
                                                    </label>
                                                    <div className="aspect-video w-full bg-slate-900 rounded-2xl overflow-hidden shadow-inner flex items-center justify-center relative border border-purple-200">
                                                        {newContent.content.includes('youtube') || newContent.content.includes('youtu.be') ? (
                                                            <iframe 
                                                                className="w-full h-full"
                                                                src={newContent.content.includes('embed') ? newContent.content : `https://www.youtube-nocookie.com/embed/${newContent.content.includes('watch?v=') ? newContent.content.split('watch?v=')[1]?.split('&')[0] : newContent.content.split('youtu.be/')[1]?.split('?')[0]}`} 
                                                                title="Video Preview"
                                                                allowFullScreen
                                                            />
                                                        ) : (
                                                            <video src={newContent.content} controls className="w-full h-full object-contain" />
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <div>
                                            <label className="block text-[11.5px] font-black uppercase text-gray-500 tracking-widest mb-1.5">{selectedTab === 'Pages' ? 'Full Content (Markdown/HTML supported)' : 'Answer Content'}</label>
                                            <ReactQuill theme="snow" value={newContent.content} onChange={content => setNewContent({ ...newContent, content })} className="bg-white rounded-xl mb-4" />
                                        </div>
                                    )}
                                </div>
                                <div className="p-6 border-t border-gray-100 bg-gray-50/50 flex justify-end gap-3 rounded-b-3xl">
                                    <button onClick={() => setIsAddContentModalOpen(false)} className="px-6 py-3 bg-white border border-gray-200 text-gray-600 text-xs font-black rounded-xl hover:bg-gray-50 transition-colors uppercase tracking-widest cursor-pointer">
                                        Cancel
                                    </button>
                                    <button disabled={isSubmitting} onClick={handleCreateContent} className="px-6 py-3 bg-primary text-white text-xs font-black rounded-xl hover:bg-primary-dark shadow-lg shadow-green-900/20 transition-all uppercase tracking-widest disabled:opacity-50 cursor-pointer">
                                        {isSubmitting ? 'Saving...' : (isEditing ? 'Update Content' : 'Publish Content')}
                                    </button>
                                </div>
                            </motion.div>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>

            {/* Notification Logs Modal */}
            <AnimatePresence>
                {isLogsModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
                        onClick={() => setIsLogsModalOpen(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
                        >
                            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                                <div>
                                    <h2 className="text-lg font-black tracking-tight text-gray-900">Notification Logs</h2>
                                    <p className="text-[11.5px] text-gray-500 font-bold uppercase tracking-widest mt-1">Recent Automated & Broadcast Alerts</p>
                                </div>
                                <button onClick={() => setIsLogsModalOpen(false)} className="p-2 bg-white border border-gray-200 text-gray-400 hover:text-gray-900 rounded-full transition-colors shadow-sm">
                                    <X size={20} />
                                </button>
                            </div>
                            
                            <div className="flex-1 overflow-y-auto p-0">
                                {isFetchingLogs ? (
                                    <div className="flex flex-col items-center justify-center h-64 space-y-4">
                                        <div className="w-8 h-8 border-4 border-primary border-t-transparent animate-spin rounded-full"></div>
                                        <span className="text-xs font-bold text-gray-500 uppercase tracking-widest">Loading Logs...</span>
                                    </div>
                                ) : notificationLogs.length === 0 ? (
                                    <div className="flex flex-col items-center justify-center h-64 space-y-2">
                                        <Bell size={32} className="text-gray-300" />
                                        <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">No logs found</span>
                                    </div>
                                ) : (
                                    <table className="w-full text-left whitespace-nowrap">
                                        <thead>
                                            <tr className="bg-gray-50/50 text-gray-400 font-bold text-[11.5px] uppercase tracking-[0.2em] border-b border-gray-100 sticky top-0 backdrop-blur-md">
                                                <th className="px-6 py-4">Date/Time</th>
                                                <th className="px-6 py-4">Type</th>
                                                <th className="px-6 py-4">Title & Message</th>
                                                <th className="px-6 py-4">Recipient</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-50">
                                            {notificationLogs.map((log, i) => (
                                                <tr key={i} className="hover:bg-primary/5 transition-colors group">
                                                    <td className="px-6 py-4">
                                                        <span className="text-xs font-bold text-gray-900 block">{new Date(log.createdAt).toLocaleDateString()}</span>
                                                        <span className="text-[11.5px] font-medium text-gray-500">{new Date(log.createdAt).toLocaleTimeString()}</span>
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        <span className="px-2 py-1 rounded-lg text-[10.5px] font-black border uppercase tracking-wider bg-blue-50 text-blue-700 border-blue-200">
                                                            {log.type}
                                                        </span>
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        <span className="text-sm font-bold text-gray-900 block truncate max-w-sm">{log.title}</span>
                                                        <span className="text-[11.5px] font-medium text-gray-500 block truncate max-w-sm">{log.message}</span>
                                                    </td>
                                                    <td className="px-6 py-4">
                                                        {log.recipient ? (
                                                            <div className="flex flex-col">
                                                                <span className="text-xs font-bold text-gray-900">{log.recipient.name || 'Unknown'}</span>
                                                                <span className="text-[10.5px] font-medium text-gray-400 uppercase tracking-widest">{log.recipient.role || 'User'}</span>
                                                            </div>
                                                        ) : (
                                                            <span className="text-xs font-bold text-gray-400">System</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Landing Category Add/Edit Modal */}
            <AnimatePresence>
                {isLandingModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto"
                        onClick={() => setIsLandingModalOpen(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden flex flex-col my-8"
                        >
                            {/* Modal Header */}
                            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                                <div>
                                    <h2 className="text-lg font-black tracking-tight text-gray-900">
                                        {editingLandingIndex !== null ? 'Edit Landing Category' : 'Add Landing Category'}
                                    </h2>
                                    <p className="text-[11.5px] text-gray-500 font-bold uppercase tracking-widest mt-1">
                                        Update Photo & Details for Homepage "Popular Categories"
                                    </p>
                                </div>
                                <button
                                    onClick={() => setIsLandingModalOpen(false)}
                                    className="p-2 bg-white border border-gray-200 text-gray-400 hover:text-gray-900 rounded-full transition-colors shadow-sm cursor-pointer"
                                >
                                    <X size={20} />
                                </button>
                            </div>

                            {/* Modal Body */}
                            <form onSubmit={handleSaveLandingCat} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                                {/* Photo Upload & Preview */}
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                                        Category Photo <span className="text-red-500">*</span>
                                    </label>
                                    
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                                        {/* Image Preview Box */}
                                        <div className="aspect-[4/5] bg-gray-100 rounded-2xl border-2 border-dashed border-gray-200 overflow-hidden relative flex items-center justify-center group">
                                            {currentLandingCat.img ? (
                                                <>
                                                    <img
                                                        src={resolveCatImage(currentLandingCat.img)}
                                                        alt="Preview"
                                                        className="w-full h-full object-cover"
                                                        onError={(e) => {
                                                            e.target.src = '/landing/category_womens_wear.png';
                                                        }}
                                                    />
                                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                        <label className="px-3 py-1.5 bg-white text-gray-900 text-xs font-bold rounded-lg cursor-pointer shadow-md flex items-center gap-1.5 hover:bg-gray-50">
                                                            <Upload size={14} /> Replace Photo
                                                            <input
                                                                type="file"
                                                                accept="image/*"
                                                                onChange={handleLandingImgUpload}
                                                                className="hidden"
                                                                disabled={isUploadingLandingImg}
                                                            />
                                                        </label>
                                                    </div>
                                                </>
                                            ) : (
                                                <div className="text-center p-4">
                                                    <ImageIcon size={32} className="mx-auto text-gray-300 mb-2" />
                                                    <p className="text-[12.5px] text-gray-400 font-bold uppercase tracking-wider">No Photo Selected</p>
                                                </div>
                                            )}

                                            {isUploadingLandingImg && (
                                                <div className="absolute inset-0 bg-white/80 backdrop-blur-xs flex flex-col items-center justify-center gap-2">
                                                    <div className="w-6 h-6 border-2 border-primary border-t-transparent animate-spin rounded-full"></div>
                                                    <span className="text-[11.5px] font-bold text-primary uppercase tracking-wider">Uploading...</span>
                                                </div>
                                            )}
                                        </div>

                                        {/* Upload Controls */}
                                        <div className="space-y-3">
                                            <div>
                                                <label className="block text-[12.5px] font-bold text-gray-500 mb-1">
                                                    Option A: Upload from Device
                                                </label>
                                                <label className="w-full px-4 py-2.5 bg-primary/10 hover:bg-primary/15 text-primary border border-primary/20 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors">
                                                    <Upload size={14} /> Choose Photo File
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        onChange={handleLandingImgUpload}
                                                        className="hidden"
                                                        disabled={isUploadingLandingImg}
                                                    />
                                                </label>
                                                <p className="text-[11.5px] text-gray-400 mt-1 leading-snug">
                                                    JPG, PNG, or WebP. Optimal aspect ratio: 4:5 vertical portrait.
                                                </p>
                                            </div>

                                            <div className="pt-2 border-t border-gray-100">
                                                <label className="block text-[12.5px] font-bold text-gray-500 mb-1">
                                                    Option B: Image URL or Path
                                                </label>
                                                <input
                                                    type="text"
                                                    value={currentLandingCat.img}
                                                    onChange={e => setCurrentLandingCat({ ...currentLandingCat, img: e.target.value })}
                                                    placeholder="e.g. /landing/category_womens_wear.png or https://..."
                                                    className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium text-gray-900 outline-none focus:border-primary transition-colors"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Title */}
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                                        Category Title <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={currentLandingCat.title}
                                        onChange={e => setCurrentLandingCat({ ...currentLandingCat, title: e.target.value })}
                                        placeholder="e.g. Women's Wear, Men's Wear, Kids Wear..."
                                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-900 outline-none focus:border-primary transition-colors"
                                    />
                                </div>

                                {/* Description */}
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                                        Short Description
                                    </label>
                                    <textarea
                                        rows={2}
                                        value={currentLandingCat.desc}
                                        onChange={e => setCurrentLandingCat({ ...currentLandingCat, desc: e.target.value })}
                                        placeholder="e.g. Designer blouses, suits, kurtis, lehengas & more"
                                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium text-gray-900 outline-none focus:border-primary transition-colors resize-none"
                                    />
                                </div>

                                {/* Target Link */}
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                                        Target Route / Link
                                    </label>
                                    <input
                                        type="text"
                                        value={currentLandingCat.link}
                                        onChange={e => setCurrentLandingCat({ ...currentLandingCat, link: e.target.value })}
                                        placeholder="e.g. /user/services, /user/alterations, /user/bulk-orders"
                                        className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono font-medium text-gray-900 outline-none focus:border-primary transition-colors"
                                    />
                                </div>

                                {/* Active Toggle */}
                                <div className="flex items-center gap-3 pt-2">
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={currentLandingCat.isActive !== false}
                                            onChange={e => setCurrentLandingCat({ ...currentLandingCat, isActive: e.target.checked })}
                                            className="sr-only peer"
                                        />
                                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                                    </label>
                                    <span className="text-xs font-bold text-gray-700">
                                        Show this category on landing page (Active)
                                    </span>
                                </div>

                                {/* Modal Actions */}
                                <div className="pt-4 border-t border-gray-100 flex justify-end gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setIsLandingModalOpen(false)}
                                        className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSavingLanding || isUploadingLandingImg}
                                        className="px-6 py-2.5 bg-primary hover:bg-primary-dark text-white text-xs font-black rounded-xl shadow-lg shadow-purple-900/20 transition-all uppercase tracking-wider disabled:opacity-50 cursor-pointer flex items-center gap-2"
                                    >
                                        {isSavingLanding ? 'Saving...' : (editingLandingIndex !== null ? 'Update Category' : 'Save Category')}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

        </div>
    );
};

export default AdminCMS;
