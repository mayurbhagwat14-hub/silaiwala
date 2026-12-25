import React from 'react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';

import { AuthProvider as TailorAuthProvider } from './modules/tailor/context/AuthContext';
import { NotificationProvider as TailorNotificationProvider } from './modules/tailor/context/NotificationContext';

const TailorContextWrapper = () => (
    <TailorAuthProvider>
        <TailorNotificationProvider>
            <Outlet />
        </TailorNotificationProvider>
    </TailorAuthProvider>
);

import { MeasurementAuthProvider } from './modules/measurement-executive/context/MeasurementAuthContext';
const MeasurementContextWrapper = () => (
    <MeasurementAuthProvider>
        <Outlet />
    </MeasurementAuthProvider>
);

// Layouts
import AuthLayout from './layouts/AuthLayout';
import TailorLayout from './layouts/TailorLayout';
import AdminLayout from './layouts/AdminLayout';

// Auth Pages (now under customer module)
const Login = React.lazy(() => import('./modules/customer/pages/Login'));
const Signup = React.lazy(() => import('./modules/customer/pages/Signup'));
const ForgotPassword = React.lazy(() => import('./modules/customer/pages/ForgotPassword'));

// Tailor Module Pages
const TailorLogin = React.lazy(() => import('./modules/tailor/pages/Login'));
const TailorRegistration = React.lazy(() => import('./modules/tailor/pages/Registration'));
const TailorForgotPassword = React.lazy(() => import('./modules/tailor/pages/ForgotPassword'));
const CustomerLiveJourney = React.lazy(() => import('./modules/customer/pages/CustomerLiveJourney'));
const UnderReview = React.lazy(() => import('./modules/tailor/pages/StatusPages').then(m => ({ default: m.UnderReview })));
const RejectedPage = React.lazy(() => import('./modules/tailor/pages/StatusPages').then(m => ({ default: m.RejectedPage })));
import TailorProtectedRoute from './modules/tailor/components/ProtectedRoute';
import TailorAuthLayout from './modules/tailor/layouts/TailorAuthLayout';
import { TAILOR_STATUS } from './modules/tailor/context/AuthContext';
const TailorOverview = React.lazy(() => import('./modules/tailor/pages/Overview'));
const TailorOrders = React.lazy(() => import('./modules/tailor/pages/Orders'));
const TailorShopOrders = React.lazy(() => import('./modules/tailor/pages/TailorShopOrders'));
const TailorOrderChat = React.lazy(() => import('./modules/tailor/pages/TailorOrderChat'));
const TailorProducts = React.lazy(() => import('./modules/tailor/pages/Products'));
const DeliveryDetails = React.lazy(() => import('./modules/tailor/pages/DeliveryDetails'));
const VerificationStatus = React.lazy(() => import('./modules/tailor/pages/VerificationStatus'));
const SubscriptionSettings = React.lazy(() => import('./modules/tailor/pages/Subscription'));
const ProfileSettings = React.lazy(() => import('./modules/tailor/pages/ProfileSettings'));
const TailorNotifications = React.lazy(() => import('./modules/tailor/pages/Notifications'));
const WalletPage = React.lazy(() => import('./modules/common/pages/WalletPage'));
const TailorEarnings = React.lazy(() => import('./modules/tailor/pages/TailorEarnings'));
const MeasurementList = React.lazy(() => import('./modules/tailor/pages/MeasurementList'));
const MeasurementDetail = React.lazy(() => import('./modules/tailor/pages/MeasurementDetail'));
const PartnerLanding = React.lazy(() => import('./modules/tailor/pages/PartnerLanding'));
const TailorAlterations = React.lazy(() => import('./modules/tailor/pages/TailorAlterations'));
const TailorCustomDesigns = React.lazy(() => import('./modules/tailor/pages/TailorCustomDesigns')); // NEW
const TailorBridalOrders = React.lazy(() => import('./modules/tailor/pages/TailorBridalOrders'));
const TailorReportedIssues = React.lazy(() => import('./modules/tailor/pages/ReportedIssues')); // NEW
const TailorIssueDetails = React.lazy(() => import('./modules/tailor/pages/TailorIssueDetails')); // NEW

// Customer Pages
const CustomerHome = React.lazy(() => import('./modules/customer/pages/Home'));
const WhatWeOffer = React.lazy(() => import('./modules/customer/pages/WhatWeOffer'));
const ServicesPage = React.lazy(() => import('./modules/customer/pages/Services'));
const ServiceDetailPage = React.lazy(() => import('./modules/customer/pages/ServiceDetail'));
const CategoryServicesPage = React.lazy(() => import('./modules/customer/pages/CategoryServices'));
const StorePage = React.lazy(() => import('./modules/customer/pages/Store')); // NEW
const StoreProductDetail = React.lazy(() => import('./modules/customer/pages/StoreProductDetail')); // NEW
const OrdersPage = React.lazy(() => import('./modules/customer/pages/Orders')); // NEW
const ProfilePage = React.lazy(() => import('./modules/customer/pages/Profile')); // NEW
const EditProfile = React.lazy(() => import('./modules/customer/pages/EditProfile')); // NEW
const CheckoutAddress = React.lazy(() => import('./modules/customer/pages/CheckoutAddress')); // NEW
const CheckoutSummary = React.lazy(() => import('./modules/customer/pages/CheckoutSummary')); // NEW
const OrderSuccess = React.lazy(() => import('./modules/customer/pages/OrderSuccess')); // NEW
const OrderTracking = React.lazy(() => import('./modules/customer/pages/OrderTracking')); // NEW
const CartPage = React.lazy(() => import('./modules/customer/pages/Cart')); // NEW
const WishlistPage = React.lazy(() => import('./modules/customer/pages/Wishlist')); // NEW
const TailorProfile = React.lazy(() => import('./modules/customer/pages/TailorProfile')); // NEW
const TailorListing = React.lazy(() => import('./modules/customer/pages/TailorListing')); // NEW
const TailorSelection = React.lazy(() => import('./modules/customer/pages/TailorSelection')); // NEW
const CouponsPage = React.lazy(() => import('./modules/customer/pages/Coupons'));
const LanguageSettingsPage = React.lazy(() => import('./modules/customer/pages/LanguageSettings'));
const NotificationSettingsPage = React.lazy(() => import('./modules/customer/pages/NotificationSettings'));
const CustomerNotificationsPage = React.lazy(() => import('./modules/customer/pages/Notifications'));
const PaymentMethodsPage = React.lazy(() => import('./modules/customer/pages/PaymentMethods'));
const FAQPage = React.lazy(() => import('./modules/customer/pages/FAQ'));
import CustomerProtectedRoute from './modules/customer/components/CustomerProtectedRoute';
import CustomerMainLayout from './modules/customer/layouts/CustomerMainLayout';
const CustomerOnboarding = React.lazy(() => import('./modules/customer/pages/Onboarding'));
import { NotificationProvider as CustomerNotificationProvider } from './modules/customer/context/NotificationContext';

// Delivery Pages
const DeliveryDashboard = React.lazy(() => import('./modules/delivery/pages/Dashboard/DeliveryDashboard'));
const DeliveryBridalJobs = React.lazy(() => import('./modules/delivery/pages/BridalJobs'));
const MEBridalVisits = React.lazy(() => import('./modules/measurement-executive/pages/BridalVisits'));
const MEHomeVisitDetail = React.lazy(() => import('./modules/measurement-executive/pages/HomeVisitDetail'));
const ExecutiveVisitRequest = React.lazy(() => import('./modules/customer/pages/ExecutiveVisitRequest'));
const ExecutiveVisitDetail = React.lazy(() => import('./modules/customer/pages/ExecutiveVisitDetail'));
const AdminExecutiveVisits = React.lazy(() => import('./modules/admin/pages/ExecutiveVisits'));
const DeliveryTasks = React.lazy(() => import('./modules/delivery/pages/Tasks/Tasks'));
const DeliveryRoutes = React.lazy(() => import('./modules/delivery/pages/MyRoutes'));
const DeliveryEarnings = React.lazy(() => import('./modules/delivery/pages/EarningsHistory'));
const DeliveryPerformance = React.lazy(() => import('./modules/delivery/pages/Performance'));
const DeliveryShift = React.lazy(() => import('./modules/delivery/pages/ShiftAvailability'));
const DeliveryVehicle = React.lazy(() => import('./modules/delivery/pages/VehicleDetails'));
const DeliveryKyc = React.lazy(() => import('./modules/delivery/pages/KycDocuments'));
const DeliveryNotificationsPage = React.lazy(() => import('./modules/delivery/pages/Notifications'));
const DeliverySupport = React.lazy(() => import('./modules/delivery/pages/HelpSupport'));
const DeliverySettings = React.lazy(() => import('./modules/delivery/pages/Settings'));
const DeliveryProfile = React.lazy(() => import('./modules/delivery/pages/Profile/DeliveryProfile'));
const DeliveryLogin = React.lazy(() => import('./modules/delivery/pages/Login'));
const DeliverySignup = React.lazy(() => import('./modules/delivery/pages/Register'));
const DeliveryForgotPassword = React.lazy(() => import('./modules/delivery/pages/ForgotPassword'));
const DeliveryResetPassword = React.lazy(() => import('./modules/delivery/pages/ResetPassword'));
import DeliveryLayout from './modules/delivery/layouts/DeliveryLayout';
import DeliveryAuthLayout from './modules/delivery/layouts/DeliveryAuthLayout';
import DeliveryProtectedRoute from './modules/delivery/components/DeliveryProtectedRoute';
const DeliveryWallet = React.lazy(() => import('./modules/delivery/pages/Wallet/DeliveryWallet'));
const DeliveryOrderDetail = React.lazy(() => import('./modules/delivery/pages/OrderDetail')); // NEW
const LiveTracking = React.lazy(() => import('./modules/delivery/pages/LiveTracking')); // NEW

// Measurement Executive Module
const MELogin = React.lazy(() => import('./modules/measurement-executive/pages/Login'));
const MESignup = React.lazy(() => import('./modules/measurement-executive/pages/Signup'));
const MEForgotPassword = React.lazy(() => import('./modules/measurement-executive/pages/ForgotPassword'));
const MEPendingApproval = React.lazy(() => import('./modules/measurement-executive/pages/PendingApproval'));
const MEDashboard = React.lazy(() => import('./modules/measurement-executive/pages/Dashboard'));
const MERequests = React.lazy(() => import('./modules/measurement-executive/pages/Requests'));
const MERequestDetail = React.lazy(() => import('./modules/measurement-executive/pages/RequestDetail'));
const MEProfile = React.lazy(() => import('./modules/measurement-executive/pages/Profile'));
const MEWallet = React.lazy(() => import('./modules/measurement-executive/pages/Wallet'));
const MEHistory = React.lazy(() => import('./modules/measurement-executive/pages/History'));
const MEHistoryDetail = React.lazy(() => import('./modules/measurement-executive/pages/HistoryDetail'));
const MEAvailability = React.lazy(() => import('./modules/measurement-executive/pages/Availability'));
const METraining = React.lazy(() => import('./modules/measurement-executive/pages/Training'));
const MENotifications = React.lazy(() => import('./modules/measurement-executive/pages/Notifications'));
const MEHelpSupport = React.lazy(() => import('./modules/measurement-executive/pages/HelpSupport'));
import MELayout from './modules/measurement-executive/layouts/MeasurementExecutiveLayout';
import MEAuthLayout from './modules/measurement-executive/layouts/MeasurementExecutiveAuthLayout';
import MEProtectedRoute from './modules/measurement-executive/components/ProtectedRoute';

// Admin Pages
const AdminLogin = React.lazy(() => import('./modules/admin/pages/Login'));
const AdminDashboard = React.lazy(() => import('./modules/admin/pages/Dashboard'));
const AdminOrders = React.lazy(() => import('./modules/admin/pages/Orders'));
const AdminCreateOrderForUser = React.lazy(() => import('./modules/admin/pages/CreateOrderForUser'));
const AdminCreatedOrders = React.lazy(() => import('./modules/admin/pages/AdminCreatedOrders'));
const AdminTailors = React.lazy(() => import('./modules/admin/pages/Tailors'));
const AdminDelivery = React.lazy(() => import('./modules/admin/pages/Delivery'));
const AdminCustomers = React.lazy(() => import('./modules/admin/pages/Customers'));
const AdminOfflineCustomers = React.lazy(() => import('./modules/admin/pages/OfflineCustomers'));
const AdminOfflineOrders = React.lazy(() => import('./modules/admin/pages/OfflineOrders'));
const AdminOfflineReports = React.lazy(() => import('./modules/admin/pages/OfflineReports'));
const OfflineOrderTrack = React.lazy(() => import('./modules/admin/pages/OfflineOrderTrack'));
const AdminServices = React.lazy(() => import('./modules/admin/pages/Services'));
const AdminStore = React.lazy(() => import('./modules/admin/pages/Store'));
const AdminFinance = React.lazy(() => import('./modules/admin/pages/Finance'));
const AdminCMS = React.lazy(() => import('./modules/admin/pages/CMS'));
const AdminSubscriptions = React.lazy(() => import('./modules/admin/pages/Subscriptions'));
const AdminReports = React.lazy(() => import('./modules/admin/pages/Reports'));
const AdminSettings = React.lazy(() => import('./modules/admin/pages/Settings'));
const AdminCRM = React.lazy(() => import('./modules/admin/pages/CRM'));
const AdminStyleAddons = React.lazy(() => import('./modules/admin/pages/StyleAddons'));
const AdminBridalOutfits = React.lazy(() => import('./modules/admin/pages/BridalOutfits'));
const AdminBridalBookings = React.lazy(() => import('./modules/admin/pages/BridalBookings'));
const AdminCustomizations = React.lazy(() => import('./modules/admin/pages/Customizations'));
const AdminEmbroideryAddons = React.lazy(() => import('./modules/admin/pages/EmbroideryAddons'));
const AdminBulkOrders = React.lazy(() => import('./modules/admin/pages/BulkOrders'));
const AdminSupport = React.lazy(() => import('./modules/admin/pages/Support'));
const AdminMeasurementExecutives = React.lazy(() => import('./modules/admin/pages/MeasurementExecutives'));
const AdminIssues = React.lazy(() => import('./modules/admin/pages/IssuesManagement')); // NEW
const AdminIssueDetails = React.lazy(() => import('./modules/admin/pages/AdminIssueDetails')); // NEW
const AdminShiprocket = React.lazy(() => import('./modules/admin/pages/ShiprocketShipments'));
import AdminProtectedRoute from './modules/admin/components/AdminProtectedRoute';

const ReferEarn = React.lazy(() => import('./modules/customer/pages/ReferEarn')); // NEW
const ActivityHistory = React.lazy(() => import('./modules/customer/pages/ActivityHistory')); // NEW
const FabricDetail = React.lazy(() => import('./modules/customer/pages/FabricDetail')); // NEW
const Measurements = React.lazy(() => import('./modules/customer/pages/Measurements')); // NEW
const SavedAddresses = React.lazy(() => import('./modules/customer/pages/SavedAddresses')); // NEW
const Support = React.lazy(() => import('./modules/customer/pages/Support')); // NEW
const CMSContent = React.lazy(() => import('./modules/customer/pages/CMSContent')); // NEW
const Embellishments = React.lazy(() => import('./modules/customer/pages/Embellishments')); // NEW
const MyReviews = React.lazy(() => import('./modules/customer/pages/MyReviews')); // NEW
const BulkOrderRequest = React.lazy(() => import('./modules/customer/pages/BulkOrderRequest')); // NEW
const MyBulkOrders = React.lazy(() => import('./modules/customer/pages/MyBulkOrders')); // NEW
const BridalBooking = React.lazy(() => import('./modules/customer/pages/BridalBooking'));
const MyBridalBookings = React.lazy(() => import('./modules/customer/pages/MyBridalBookings'));
const BridalBookingDetail = React.lazy(() => import('./modules/customer/pages/BridalBookingDetail'));
const EmbroideryPage = React.lazy(() => import('./modules/customer/pages/Embroidery')); // NEW
const AlterationForm = React.lazy(() => import('./modules/customer/pages/AlterationForm')); // NEW
const CustomDesignForm = React.lazy(() => import('./modules/customer/pages/CustomDesignForm')); // NEW
const SewZellaLanding = React.lazy(() => import('./modules/landing/SewZellaLanding')); // NEW
const LandingCMSPage = React.lazy(() => import('./modules/landing/LandingCMSPage')); // NEW
const LandingSupportPage = React.lazy(() => import('./modules/landing/LandingSupportPage')); // NEW
const ReportIssue = React.lazy(() => import('./modules/customer/pages/ReportIssue')); // NEW
const IssueDetails = React.lazy(() => import('./modules/customer/pages/IssueDetails')); // NEW
const SharedLegalPage = React.lazy(() => import('./shared/components/LegalPage')); // NEW
const LoyaltyPoints = React.lazy(() => import('./modules/customer/pages/LoyaltyPoints')); // NEW
const CustomerMembership = React.lazy(() => import('./modules/customer/pages/CustomerMembership'));
const OrderChat = React.lazy(() => import('./modules/customer/pages/OrderChat')); // NEW
import NotFoundRedirect from './components/Common/NotFoundRedirect';

const AppRoutes = () => {
    return (
        <React.Suspense fallback={<div className="min-h-screen bg-white flex items-center justify-center"><div className="w-10 h-10 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin"></div></div>}>
        <Routes>
            {/* ... Auth Routes ... */}
            <Route element={<AuthLayout />}>
                <Route path="/user/login" element={<Login />} />
                <Route path="/user/register" element={<Signup />} />
                <Route path="/user/forgot-password" element={<ForgotPassword />} />
            </Route>
            
            <Route path="/user/legal/:type" element={<SharedLegalPage category="customer" />} />

            {/* Delivery Auth Routes - Using custom design */}
            <Route element={<DeliveryAuthLayout />}>
                <Route path="/delivery/login" element={<DeliveryLogin />} />
                <Route path="/delivery/signup" element={<DeliverySignup />} />
                <Route path="/delivery/register" element={<DeliverySignup />} />
                <Route path="/delivery/forgot-password" element={<DeliveryForgotPassword />} />
                <Route path="/delivery/reset-password" element={<DeliveryResetPassword />} />
            </Route>

            <Route path="/delivery/legal/:type" element={<SharedLegalPage category="delivery" />} />

            {/* Landing Route */}
            <Route path="/" element={<SewZellaLanding />} />
            <Route path="/page/support" element={<LandingSupportPage />} />
            <Route path="/contact" element={<LandingSupportPage />} />
            <Route path="/contact-us" element={<LandingSupportPage />} />
            <Route path="/terms" element={<LandingCMSPage forcedSlug="terms-of-service" />} />
            <Route path="/terms-and-conditions" element={<LandingCMSPage forcedSlug="terms-of-service" />} />
            <Route path="/privacy" element={<LandingCMSPage forcedSlug="privacy-policy" />} />
            <Route path="/privacy-policy" element={<LandingCMSPage forcedSlug="privacy-policy" />} />
            <Route path="/page/:slug" element={<LandingCMSPage />} />
            <Route path="/track/offline/:token" element={<OfflineOrderTrack />} />

            {/* Customer Public Routes */}
            <Route path="/welcome" element={<CustomerOnboarding />} />

            {/* ═══ Customer Routes ═══ */}
            <Route path="/user" element={<CustomerNotificationProvider />}>
                <Route element={<CustomerMainLayout />}>
                    {/* Public Browsing Routes (No Login Required) */}
                    <Route index element={<CustomerHome />} />
                    <Route path="services" element={<ServicesPage />} />
                    <Route path="services/category/:categoryId" element={<CategoryServicesPage />} />
                    <Route path="what-we-offer" element={<WhatWeOffer />} />
                    <Route path="services/:id" element={<ServiceDetailPage />} />
                    <Route path="embellishments" element={<Embellishments />} />
                    <Route path="embroidery" element={<EmbroideryPage />} />
                    <Route path="store" element={<StorePage />} />
                    <Route path="store/product/:id" element={<StoreProductDetail />} />
                    <Route path="fabric/:id" element={<FabricDetail />} />
                    <Route path="tailors" element={<TailorListing />} />
                    <Route path="tailor/:id" element={<TailorProfile />} />
                    <Route path="support" element={<Support />} />
                    <Route path="legal/:slug" element={<CMSContent />} />

                    {/* Private Authenticated Routes (Login Required) */}
                    <Route element={<CustomerProtectedRoute />}>
                        <Route path="orders" element={<OrdersPage />} />
                        <Route path="orders/:id/track" element={<OrderTracking />} />
                        <Route path="orders/:id/chat" element={<OrderChat />} />
                        <Route path="orders/:id/journey" element={<CustomerLiveJourney />} />
                        <Route path="profile" element={<ProfilePage />} />
                        <Route path="profile/edit" element={<EditProfile />} />
                        <Route path="profile/measurements" element={<Measurements />} />
                        <Route path="profile/addresses" element={<SavedAddresses />} />
                        <Route path="activity" element={<ActivityHistory />} />
                        <Route path="loyalty" element={<LoyaltyPoints />} />
                        <Route path="membership" element={<CustomerMembership />} />
                        <Route path="refer" element={<ReferEarn />} />
                        <Route path="wallet" element={<WalletPage />} />
                        <Route path="coupons" element={<CouponsPage />} />
                        <Route path="language" element={<LanguageSettingsPage />} />
                        <Route path="notifications" element={<NotificationSettingsPage />} />
                        <Route path="inbox" element={<CustomerNotificationsPage />} />
                        <Route path="payments" element={<PaymentMethodsPage />} />
                        <Route path="faq" element={<FAQPage />} />
                        <Route path="cart" element={<CartPage />} />
                        <Route path="wishlist" element={<WishlistPage />} />
                        <Route path="reviews" element={<MyReviews />} />
                        <Route path="checkout/tailor" element={<TailorSelection />} />
                        <Route path="checkout/address" element={<CheckoutAddress />} />
                        <Route path="checkout/summary" element={<CheckoutSummary />} />
                        <Route path="checkout/success" element={<OrderSuccess />} />
                        <Route path="alteration" element={<AlterationForm />} />
                        <Route path="custom-design" element={<CustomDesignForm />} />
                        <Route path="bulk-order" element={<BulkOrderRequest />} />
                        <Route path="bulk-orders" element={<MyBulkOrders />} />
                        <Route path="bridal" element={<BridalBooking />} />
                        <Route path="bridal/bookings" element={<MyBridalBookings />} />
                        <Route path="bridal/bookings/:id" element={<BridalBookingDetail />} />
                        <Route path="executive-visit" element={<ExecutiveVisitRequest />} />
                        <Route path="executive-visit/:id" element={<ExecutiveVisitDetail />} />
                        <Route path="issues/report/:orderId" element={<ReportIssue />} />
                        <Route path="issues/:issueId" element={<IssueDetails />} />
                    </Route>
                </Route>
            </Route>

            {/* === TAILOR / PARTNER MODULE === */}
            <Route element={<TailorContextWrapper />}>
                {/* Partner Landing Page */}
                <Route path="/partner/welcome" element={<PartnerLanding />} />

                {/* Partner Public Auth Routes */}
                <Route element={<TailorAuthLayout />}>
                    <Route path="/partner/login" element={<TailorLogin />} />
                    <Route path="/partner/signup" element={<TailorRegistration />} />
                    <Route path="/partner/forgot-password" element={<TailorForgotPassword />} />
                    <Route path="/partner/register" element={<Navigate to="/partner/signup" replace />} />
                </Route>
                
                <Route path="/partner/legal/:type" element={<SharedLegalPage category="tailor" />} />

                {/* Tailor/Partner Public Routes */}
                <Route path="/partner/under-review" element={<UnderReview />} />
                <Route path="/partner/rejected" element={<RejectedPage />} />

                {/* Tailor/Partner Verification Route (Accessible by Pending, Rejected, and Approved) */}
                <Route element={<TailorProtectedRoute requiredStatus={[TAILOR_STATUS.APPROVED, TAILOR_STATUS.PENDING_APPROVAL, TAILOR_STATUS.REJECTED]} />}>
                    <Route element={<TailorLayout />}>
                        <Route path="/partner/verification" element={<VerificationStatus />} />
                    </Route>
                </Route>

                {/* Tailor/Partner Protected Routes (Approved Only) */}
                <Route element={<TailorProtectedRoute requiredStatus={[TAILOR_STATUS.APPROVED]} />}>
                    <Route path="/partner/orders/:id/chat" element={<TailorOrderChat />} />
                    <Route element={<TailorLayout />}>
                        <Route path="/partner" element={<TailorOverview />} />
                        <Route path="/partner/orders" element={<TailorOrders />} />
                        <Route path="/partner/shop-orders" element={<TailorShopOrders />} />
                        <Route path="/partner/portfolio" element={<TailorProducts />} />
                        <Route path="/partner/earnings" element={<TailorEarnings />} />
                        <Route path="/partner/wallet" element={<TailorEarnings />} />
                        <Route path="/partner/products" element={<TailorProducts />} />
                        <Route path="/partner/delivery" element={<DeliveryDetails />} />
                        <Route path="/partner/subscription" element={<SubscriptionSettings />} />
                        <Route path="/partner/settings" element={<ProfileSettings />} />
                        <Route path="/partner/reviews" element={<ProfileSettings page="reviews" />} />
                        <Route path="/partner/pickup-info" element={<ProfileSettings page="pickup" />} />
                        <Route path="/partner/privacy" element={<ProfileSettings page="privacy" />} />
                        <Route path="/partner/edit-profile" element={<ProfileSettings page="edit" />} />
                        <Route path="/partner/measurements" element={<MeasurementList />} />
                        <Route path="/partner/measurements/:id" element={<MeasurementDetail />} />
                        <Route path="/partner/alterations" element={<TailorAlterations />} />
                        <Route path="/partner/custom-designs" element={<TailorCustomDesigns />} />
                        <Route path="/partner/bridal-orders" element={<TailorBridalOrders />} />
                        <Route path="/partner/issues" element={<TailorReportedIssues />} />
                        <Route path="/partner/issues/:issueId" element={<TailorIssueDetails />} />
                    </Route>
                    {/* Full screen tailor views separated from layout nav */}

                    <Route path="/partner/notifications" element={<TailorNotifications />} />
                </Route>
            </Route>

            {/* Delivery Routes */}
            <Route element={<DeliveryProtectedRoute />}>
                <Route element={<DeliveryLayout />}>
                    <Route path="/delivery" element={<Navigate to="/delivery/dashboard" replace />} />
                    <Route path="/delivery/dashboard" element={<DeliveryDashboard />} />
                    <Route path="/delivery/tasks" element={<DeliveryTasks />} />
                    <Route path="/delivery/bridal" element={<DeliveryBridalJobs />} />
                    <Route path="/delivery/history" element={<Navigate to="/delivery/tasks?tab=completed" replace />} />
                    <Route path="/delivery/wallet" element={<DeliveryWallet />} />
                    <Route path="/delivery/profile" element={<DeliveryProfile />} />
                    <Route path="/delivery/routes" element={<DeliveryRoutes />} />
                    <Route path="/delivery/earnings" element={<DeliveryEarnings />} />
                    <Route path="/delivery/performance" element={<DeliveryPerformance />} />
                    <Route path="/delivery/shift" element={<DeliveryShift />} />
                    <Route path="/delivery/vehicle" element={<DeliveryVehicle />} />
                    <Route path="/delivery/kyc" element={<DeliveryKyc />} />
                    <Route path="/delivery/notifications" element={<DeliveryNotificationsPage />} />
                    <Route path="/delivery/support" element={<DeliverySupport />} />
                    <Route path="/delivery/settings" element={<DeliverySettings />} />
                </Route>
                <Route path="/delivery/orders/:id" element={<DeliveryOrderDetail />} />
                <Route path="/delivery/orders/:id/tracking" element={<LiveTracking />} />
            </Route>

            {/* Measurement Executive Routes */}
            <Route element={<MeasurementContextWrapper />}>
                <Route element={<MEAuthLayout />}>
                    <Route path="/executive/login" element={<MELogin />} />
                    <Route path="/executive/signup" element={<MESignup />} />
                    <Route path="/executive/forgot-password" element={<MEForgotPassword />} />
                    <Route path="/executive/pending-approval" element={<MEPendingApproval />} />
                </Route>
                
                <Route path="/executive/legal/:type" element={<SharedLegalPage category="executive" />} />

                <Route element={<MEProtectedRoute />}>
                    <Route element={<MELayout />}>
                        <Route path="/executive" element={<Navigate to="/executive/dashboard" replace />} />
                        <Route path="/executive/dashboard" element={<MEDashboard />} />
                        <Route path="/executive/requests" element={<MERequests />} />
                        <Route path="/executive/requests/:id" element={<MERequestDetail />} />
                        {/* All job types share one list; old notification links land there */}
                        <Route path="/executive/bridal-visits" element={<Navigate to="/executive/requests" replace />} />
                        <Route path="/executive/bridal-visits/:id" element={<MEBridalVisits />} />
                        <Route path="/executive/visits" element={<Navigate to="/executive/requests" replace />} />
                        <Route path="/executive/visits/:id" element={<MEHomeVisitDetail />} />
                        <Route path="/executive/wallet" element={<MEWallet />} />
                        <Route path="/executive/profile" element={<MEProfile />} />
                        <Route path="/executive/history" element={<MEHistory />} />
                        <Route path="/executive/history/:type/:id" element={<MEHistoryDetail />} />
                        <Route path="/executive/availability" element={<MEAvailability />} />
                        <Route path="/executive/training" element={<METraining />} />
                        <Route path="/executive/notifications" element={<MENotifications />} />
                        <Route path="/executive/support" element={<MEHelpSupport />} />
                    </Route>
                </Route>
            </Route>

            {/* Admin Module */}
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route element={<AdminProtectedRoute />}>
                <Route element={<AdminLayout />}>
                    <Route path="/admin" element={<AdminDashboard />} />
                    <Route path="/admin/orders" element={<AdminOrders />} />
                    <Route path="/admin/orders/assisted" element={<AdminCreatedOrders />} />
                    <Route path="/admin/admin-created-orders" element={<AdminCreatedOrders />} />
                    <Route path="/admin/orders/create" element={<AdminCreateOrderForUser />} />
                    <Route path="/admin/create-order" element={<AdminCreateOrderForUser />} />
                    <Route path="/admin/offline-orders" element={<AdminOfflineOrders />} />
                    <Route path="/admin/offline-reports" element={<AdminOfflineReports />} />
                    <Route path="/admin/tailors" element={<AdminTailors />} />
                    <Route path="/admin/delivery" element={<AdminDelivery />} />
                    <Route path="/admin/customers" element={<AdminCustomers />} />
                    <Route path="/admin/offline-customers" element={<AdminOfflineCustomers />} />
                    <Route path="/admin/services" element={<AdminServices />} />
                    <Route path="/admin/store" element={<AdminStore />} />
                    <Route path="/admin/finance" element={<AdminFinance />} />
                    <Route path="/admin/crm" element={<AdminCRM />} />
                    <Route path="/admin/cms" element={<AdminCMS />} />
                    <Route path="/admin/subscriptions" element={<AdminSubscriptions />} />
                    <Route path="/admin/reports" element={<AdminReports />} />
                    <Route path="/admin/style-addons" element={<AdminStyleAddons />} />
                    <Route path="/admin/bridal-outfits" element={<AdminBridalOutfits />} />
                    <Route path="/admin/bridal-bookings" element={<AdminBridalBookings />} />
                    <Route path="/admin/executive-visits" element={<AdminExecutiveVisits />} />
                    <Route path="/admin/customizations" element={<AdminCustomizations />} />
                    <Route path="/admin/embroidery-addons" element={<AdminEmbroideryAddons />} />
                    <Route path="/admin/bulk-orders" element={<AdminBulkOrders />} />
                    <Route path="/admin/support" element={<AdminSupport />} />
                    <Route path="/admin/settings" element={<AdminSettings />} />
                    <Route path="/admin/measurement-executives" element={<AdminMeasurementExecutives />} />
                    <Route path="/admin/issues" element={<AdminIssues />} />
                    <Route path="/admin/issues/:issueId" element={<AdminIssueDetails />} />
                    <Route path="/admin/shiprocket" element={<AdminShiprocket />} />
                </Route>
            </Route>

            {/* Fallback — keep app users inside their section instead of marketing landing */}
            <Route path="*" element={<NotFoundRedirect />} />
        </Routes>
        </React.Suspense>
    );
};

export default AppRoutes;
