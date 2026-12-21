import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ClipboardList,
  Clock,
  GitCompareArrows,
  Heart,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  Tag,
} from "lucide-react";
import heroShoppingImg from "./assets/hero-ai-shopping.jpg";
import { AIAssistantView } from "./components/AIAssistantView";
import { AuthScreen } from "./components/AuthScreen";
import { CartView } from "./components/CartView";
import { CheckoutView } from "./components/CheckoutView";
import { CustomerAnalyticsView } from "./components/CustomerAnalyticsView";
import {
  CustomerDashboardPanels,
  PersonalizedRecommendationsStrip,
} from "./components/CustomerDashboardExtras";
import { HelpView } from "./components/HelpView";
import { InteractionHistoryView } from "./components/InteractionHistoryView";
import { OrderConfirmationView } from "./components/OrderConfirmationView";
import { OrderDetailsView } from "./components/OrderDetailsView";
import { OrdersView } from "./components/OrdersView";
import { ProductCatalogue } from "./components/ProductCatalogue";
import { ProductComparisonView } from "./components/ProductComparisonView";
import { ProductDetailModal } from "./components/ProductDetailModal";
import { ProductDetailsPage } from "./components/ProductDetailsPage";
import { ProductManagement } from "./components/ProductManagement";
import { ProfileView } from "./components/ProfileView";
import { RecentlyViewedSection } from "./components/RecentlyViewedSection";
import { RecentlyViewedView } from "./components/RecentlyViewedView";
import { RecommendationsView } from "./components/RecommendationsView";
import { SettingsView } from "./components/SettingsView";
import { Sidebar, type AppPage } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { UserManagement } from "./components/UserManagement";
import { WishlistView } from "./components/WishlistView";
import { useAuth } from "./hooks/useAuth";
import { useCatalog } from "./hooks/useCatalog";
import { useCommerce } from "./hooks/useCommerce";
import { useCompare } from "./hooks/useCompare";
import { useRecentlyViewed } from "./hooks/useRecentlyViewed";
import { getOrderById } from "./services/orderService";
import type { OrderRecord, Product } from "./types";
import "./App.css";

const AnalyticsDashboard = lazy(() =>
  import("./components/AnalyticsDashboard").then((module) => ({
    default: module.AnalyticsDashboard,
  }))
);

const RecommendationAnalyticsView = lazy(() =>
  import("./components/RecommendationAnalyticsView").then((module) => ({
    default: module.RecommendationAnalyticsView,
  }))
);

const PAGE_TITLES: Record<AppPage, string> = {
  Dashboard: "Dashboard",
  Products: "Explore Products",
  ProductDetails: "Product Details",
  Users: "User Management",
  Analytics: "Analytics",
  RecommendationAnalytics: "Recommendation Analytics",
  Recommendations: "Personalized Picks",
  RecentlyViewed: "Recently Viewed",
  Compare: "Product Comparison",
  Wishlist: "Wishlist",
  Cart: "Shopping Cart",
  Checkout: "Checkout",
  OrderConfirmation: "Order Confirmation",
  Orders: "Orders",
  OrderDetails: "Order Details",
  Profile: "Customer Profile",
  Activity: "Activity History",
  Settings: "Settings",
  Help: "Help Center",
  AIAssistant: "AI Assistant",
};

function App() {
  const [activePage, setActivePage] = useState<AppPage>("Dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [detailPageProduct, setDetailPageProduct] = useState<Product | null>(
    null
  );
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(
    null
  );
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [toastMessage, setToastMessage] = useState("");
  const [recommendedIds, setRecommendedIds] = useState<number[]>([]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  const handleRecommendedIdsLoaded = useCallback((ids: number[]) => {
    setRecommendedIds(ids);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(""), 3800);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const auth = useAuth();
  const catalog = useCatalog(Boolean(auth.user));
  const isCustomer = Boolean(auth.user && auth.user.role !== "admin");
  const commerce = useCommerce(
    isCustomer,
    showToast,
    () => catalog.fetchCatalogPage(catalog.catalogPage)
  );
  const recentlyViewed = useRecentlyViewed(isCustomer, showToast);
  const compare = useCompare(showToast);

  const recommendedIdSet = useMemo(
    () => new Set(recommendedIds),
    [recommendedIds]
  );

  // Avoid rendering duplicate product cards on Dashboard when shown in Personalized Recommendations
  const dashboardCatalogProducts = useMemo(() => {
    if (!isCustomer || recommendedIdSet.size === 0) return catalog.products;
    return catalog.products.filter((p) => !recommendedIdSet.has(p.id));
  }, [isCustomer, catalog.products, recommendedIdSet]);

  // Compute real average rating from actual database-backed catalog products only
  const ratingStats = useMemo(() => {
    const rated = catalog.products.filter(
      (p) =>
        p.average_rating !== null &&
        p.average_rating !== undefined &&
        (p.review_count ?? 0) > 0
    );
    if (rated.length === 0) return null;
    const avg =
      rated.reduce((sum, p) => sum + Number(p.average_rating || 0), 0) /
      rated.length;
    return { avg: avg.toFixed(1), count: rated.length };
  }, [catalog.products]);

  const handleAuthenticate = (event: React.FormEvent) => {
    return auth.authenticate(event, () => {
      setActivePage("Dashboard");
    });
  };

  const handleLogout = () => {
    return auth.logout(() => {
      setActivePage("Dashboard");
      setMobileMenuOpen(false);
      catalog.resetCatalog();
      commerce.resetCommerce();
      recentlyViewed.resetRecentlyViewed();
      compare.resetCompare();
      setRecommendedIds([]);
      setSelectedProduct(null);
      setDetailPageProduct(null);
      setConfirmedOrder(null);
      setSelectedOrder(null);
      setToastMessage("");
    });
  };

  const handleSelectProduct = (product: Product) => {
    setSelectedProduct(product);
  };

  const handleOpenFullProductPage = (product: Product) => {
    setSelectedProduct(null);
    setDetailPageProduct(product);
    setActivePage("ProductDetails");
  };

  const handleBuyNow = async (product: Product, quantity: number) => {
    await commerce.handleAddToCart(product, quantity);
    setSelectedProduct(null);
    setActivePage("Checkout");
  };

  const handleOpenOrderDetails = async (order: OrderRecord) => {
    setSelectedOrder(order);
    setActivePage("OrderDetails");
    try {
      const fresh = await getOrderById(order.id);
      setSelectedOrder(fresh);
    } catch {
      // Keep already-loaded order snapshot if detail refresh fails
    }
  };

  const handleReorder = async (orderId: number) => {
    const res = await commerce.handleReorder(orderId);
    if (res.added_count > 0) {
      setActivePage("Cart");
    }
  };

  if (auth.sessionChecking) {
    return (
      <div className="auth-page sr-session-loader">
        <div className="sr-loader-card">
          <div className="sr-loader-spinner" aria-hidden="true" />
          <p>Restoring your SmartReco AI session...</p>
        </div>
      </div>
    );
  }

  if (!auth.user) {
    return (
      <AuthScreen
        mode={auth.mode}
        setMode={auth.setMode}
        fullName={auth.fullName}
        setFullName={auth.setFullName}
        email={auth.email}
        setEmail={auth.setEmail}
        password={auth.password}
        setPassword={auth.setPassword}
        rememberMe={auth.rememberMe}
        setRememberMe={auth.setRememberMe}
        loading={auth.loading}
        message={auth.message}
        setMessage={auth.setMessage}
        onSubmit={handleAuthenticate}
      />
    );
  }

  const isAdmin = auth.user.role === "admin";
  const firstName = auth.user.full_name.split(" ")[0] || auth.user.full_name;
  const pageTitle =
    activePage === "Orders" && isAdmin
      ? "Order Management"
      : activePage === "Orders"
        ? "My Orders"
        : activePage === "Products" && isAdmin
          ? "Product Management"
          : PAGE_TITLES[activePage];

  return (
    <div className="dashboard">
      <Sidebar
        user={auth.user}
        activePage={activePage}
        onSelectPage={setActivePage}
        onLogout={handleLogout}
        cartCount={commerce.cart?.total_items || 0}
        wishlistCount={commerce.wishlistItems.length}
        compareCount={compare.compareIdsList.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="dashboard-main">
        <TopBar
          user={auth.user}
          isAdmin={isAdmin}
          pageTitle={pageTitle}
          searchTerm={catalog.searchTerm}
          onSearchChange={(val) => {
            catalog.setSearchTerm(val);
          }}
          onSearchSubmit={() => setActivePage("Products")}
          cartCount={commerce.cart?.total_items || 0}
          wishlistCount={commerce.wishlistItems.length}
          cartWarnings={commerce.cart?.warnings || []}
          onNavigate={setActivePage}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onLogout={handleLogout}
        />

        {toastMessage && (
          <div className="toast-banner" role="status">
            {toastMessage}
          </div>
        )}

        {activePage === "Dashboard" && (
          <>
            <section className="welcome-card sr-hero-banner">
              <div className="sr-hero-content">
                <span className="welcome-tag">
                  <Sparkles size={14} />
                  {isAdmin
                    ? "SMARTRECO AI · STORE OPERATIONS"
                    : "SMARTRECO AI · YOUR PERSONAL SHOPPING ASSISTANT"}
                </span>

                <h2>Welcome back, {firstName}!</h2>

                <p>
                  {isAdmin
                    ? "Monitor live revenue, manage products and orders, and evaluate collaborative filtering performance in real time."
                    : "Discover curated picks tailored to your shopping activity, compare deals side-by-side, and enjoy fast checkout."}
                </p>

                {!isAdmin && (
                  <div className="sr-hero-pillars">
                    <span>
                      <Sparkles size={13} />
                      AI-Powered Recommendations
                    </span>
                    <span>
                      <Tag size={13} />
                      Smart Offers &amp; Coupons
                    </span>
                    <span>
                      <ShieldCheck size={13} />
                      Personalized Experience
                    </span>
                  </div>
                )}

                <div className="sr-welcome-actions">
                  {isAdmin ? (
                    <>
                      <button
                        type="button"
                        className="sr-hero-cta"
                        onClick={() => setActivePage("Orders")}
                      >
                        <ClipboardList size={16} />
                        Manage Orders
                      </button>
                      <button
                        type="button"
                        className="sr-hero-ghost"
                        onClick={() => setActivePage("Analytics")}
                      >
                        View Analytics
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="sr-hero-cta"
                        onClick={() => setActivePage("Products")}
                      >
                        Start Shopping
                        <ArrowRight size={16} />
                      </button>
                      <button
                        type="button"
                        className="sr-hero-ghost"
                        onClick={() => setActivePage("Recommendations")}
                      >
                        <Sparkles size={15} />
                        View Recommendations
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="sr-hero-visual">
                <img
                  src={heroShoppingImg}
                  alt="SmartReco AI intelligent shopping illustration"
                />
              </div>
            </section>

            {/* Real-data Summary KPI Strip */}
            {!isAdmin ? (
              <section
                className="sr-kpi-grid sr-dash-section"
                aria-label="Shopping statistics"
              >
                <article
                  className="info-card sr-stat-card sr-stat-green sr-clickable-card"
                  onClick={() => setActivePage("Cart")}
                >
                  <div className="sr-stat-head">
                    <span className="info-icon">
                      <ShoppingCart size={18} />
                    </span>
                    <span className="info-label">ITEMS IN CART</span>
                  </div>
                  <strong>{commerce.cart?.total_items || 0}</strong>
                  <small className="sr-stat-subtitle">
                    ₹{Number(commerce.cart?.total || 0).toLocaleString("en-IN")}{" "}
                    bag total
                  </small>
                </article>

                <article
                  className="info-card sr-stat-card sr-stat-navy sr-clickable-card"
                  onClick={() => setActivePage("Wishlist")}
                >
                  <div className="sr-stat-head">
                    <span className="info-icon navy">
                      <Heart size={18} />
                    </span>
                    <span className="info-label">WISHLIST ITEMS</span>
                  </div>
                  <strong>{commerce.wishlistItems.length}</strong>
                  <small className="sr-stat-subtitle">
                    Saved for later purchase
                  </small>
                </article>

                <article
                  className="info-card sr-stat-card sr-stat-green sr-clickable-card"
                  onClick={() => setActivePage("RecentlyViewed")}
                >
                  <div className="sr-stat-head">
                    <span className="info-icon">
                      <Clock size={18} />
                    </span>
                    <span className="info-label">RECENTLY VIEWED</span>
                  </div>
                  <strong>{recentlyViewed.total}</strong>
                  <small className="sr-stat-subtitle">
                    Tracked browsing history
                  </small>
                </article>

                <article
                  className="info-card sr-stat-card sr-stat-navy sr-clickable-card"
                  onClick={() => setActivePage("Products")}
                >
                  <div className="sr-stat-head">
                    <span className="info-icon navy">
                      <Star size={18} />
                    </span>
                    <span className="info-label">AVERAGE RATING</span>
                  </div>
                  <strong>
                    {ratingStats ? `${ratingStats.avg} ★` : "—"}
                  </strong>
                  <small className="sr-stat-subtitle">
                    {ratingStats
                      ? `From ${ratingStats.count} rated product${ratingStats.count === 1 ? "" : "s"}`
                      : "No product ratings yet"}
                  </small>
                </article>
              </section>
            ) : (
              <section className="sr-quick-links admin-quick-links">
                <button
                  type="button"
                  className="sr-quick-link-card"
                  onClick={() => setActivePage("Products")}
                >
                  <Tag size={18} />
                  <div>
                    <strong>Products ({catalog.totalProducts})</strong>
                    <span>Manage catalog &amp; stock</span>
                  </div>
                </button>
                <button
                  type="button"
                  className="sr-quick-link-card"
                  onClick={() => setActivePage("Orders")}
                >
                  <ClipboardList size={18} />
                  <div>
                    <strong>Order Management</strong>
                    <span>Statuses &amp; COD tracking</span>
                  </div>
                </button>
                <button
                  type="button"
                  className="sr-quick-link-card"
                  onClick={() => setActivePage("Users")}
                >
                  <ShieldCheck size={18} />
                  <div>
                    <strong>User Management</strong>
                    <span>Roles &amp; active status</span>
                  </div>
                </button>
                <button
                  type="button"
                  className="sr-quick-link-card"
                  onClick={() => setActivePage("RecommendationAnalytics")}
                >
                  <Sparkles size={18} />
                  <div>
                    <strong>ML Evaluation</strong>
                    <span>Hybrid CF metrics</span>
                  </div>
                </button>
              </section>
            )}

            {/* Personalized Recommendations Section (Customer Dashboard) */}
            {!isAdmin && (
              <PersonalizedRecommendationsStrip
                wishlistIds={commerce.wishlistIds}
                onSelectProduct={handleSelectProduct}
                onAddToCart={(prod) => commerce.handleAddToCart(prod, 1)}
                onToggleWishlist={commerce.handleToggleWishlist}
                onViewAll={() => setActivePage("Recommendations")}
                onRecommendedIdsLoaded={handleRecommendedIdsLoaded}
              />
            )}

            {/* Recently Viewed Section (Customer Dashboard) */}
            {!isAdmin && (
              <RecentlyViewedSection
                items={recentlyViewed.items}
                total={recentlyViewed.total}
                loading={recentlyViewed.loading}
                onSelectProduct={handleSelectProduct}
                onRemoveItem={recentlyViewed.handleRemoveItem}
                onViewAll={() => setActivePage("RecentlyViewed")}
              />
            )}

            {/* Activity, Special Offers & AI Assistant Row */}
            {!isAdmin && (
              <CustomerDashboardPanels
                onSelectProduct={handleSelectProduct}
                onNavigate={setActivePage}
              />
            )}

            {/* Product Catalogue Preview */}
            {(isAdmin ||
              catalog.productsLoading ||
              catalog.productsError ||
              dashboardCatalogProducts.length > 0) && (
              <section className="catalogue-section">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">EXPLORE OUR COLLECTION</span>
                    <h2>Product catalogue</h2>
                    <p>Discover products available in SmartReco AI.</p>
                  </div>

                  <span className="product-count">
                    {catalog.totalProducts} Products
                  </span>
                </div>

                <ProductCatalogue
                  user={auth.user}
                  products={dashboardCatalogProducts}
                  categories={catalog.categories}
                  loading={catalog.productsLoading}
                  error={catalog.productsError}
                  searchTerm={catalog.searchTerm}
                  setSearchTerm={catalog.setSearchTerm}
                  selectedCategory={catalog.selectedCategory}
                  setSelectedCategory={catalog.setSelectedCategory}
                  sortBy={catalog.sortBy}
                  setSortBy={catalog.setSortBy}
                  page={catalog.catalogPage}
                  totalPages={catalog.totalPages}
                  onPageChange={catalog.setCatalogPage}
                  wishlistIds={commerce.wishlistIds}
                  compareIds={compare.compareIds}
                  onSelectProduct={handleSelectProduct}
                  onToggleWishlist={commerce.handleToggleWishlist}
                  onToggleCompare={!isAdmin ? compare.toggleCompare : undefined}
                  onAddToCart={(prod) => commerce.handleAddToCart(prod, 1)}
                />
              </section>
            )}
          </>
        )}

        {activePage === "Products" && isAdmin && (
          <ProductManagement
            user={auth.user}
            onSelectProduct={handleSelectProduct}
            onCatalogUpdated={() =>
              catalog.fetchCatalogPage(catalog.catalogPage)
            }
          />
        )}

        {activePage === "Products" && !isAdmin && (
          <section className="catalogue-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">EXPLORE OUR COLLECTION</span>
                <h2>Explore products</h2>
                <p>
                  Browse, filter, sort, save to wishlist, or view product
                  details and reviews.
                </p>
              </div>
              <span className="product-count">
                {catalog.totalProducts} Products
              </span>
            </div>

            <ProductCatalogue
              user={auth.user}
              products={catalog.products}
              categories={catalog.categories}
              loading={catalog.productsLoading}
              error={catalog.productsError}
              searchTerm={catalog.searchTerm}
              setSearchTerm={catalog.setSearchTerm}
              selectedCategory={catalog.selectedCategory}
              setSelectedCategory={catalog.setSelectedCategory}
              sortBy={catalog.sortBy}
              setSortBy={catalog.setSortBy}
              inStockOnly={catalog.inStockOnly}
              onInStockOnlyChange={catalog.setInStockOnly}
              page={catalog.catalogPage}
              totalPages={catalog.totalPages}
              onPageChange={catalog.setCatalogPage}
              wishlistIds={commerce.wishlistIds}
              compareIds={compare.compareIds}
              onSelectProduct={handleSelectProduct}
              onToggleWishlist={commerce.handleToggleWishlist}
              onToggleCompare={compare.toggleCompare}
              onAddToCart={(prod) => commerce.handleAddToCart(prod, 1)}
            />
          </section>
        )}

        {activePage === "ProductDetails" && detailPageProduct && (
          <ProductDetailsPage
            key={detailPageProduct.id}
            product={detailPageProduct}
            user={auth.user}
            inWishlist={commerce.wishlistIds.has(detailPageProduct.id)}
            inCompare={compare.compareIds.has(detailPageProduct.id)}
            onBack={() => setActivePage("Products")}
            onAddToCart={commerce.handleAddToCart}
            onBuyNow={handleBuyNow}
            onToggleWishlist={commerce.handleToggleWishlist}
            onToggleCompare={!isAdmin ? compare.toggleCompare : undefined}
            onSelectProduct={(prod) => setDetailPageProduct(prod)}
            onReviewChanged={() =>
              catalog.fetchCatalogPage(catalog.catalogPage)
            }
            onProductViewed={recentlyViewed.refreshRecentlyViewed}
          />
        )}

        {activePage === "Users" && isAdmin && (
          <UserManagement currentUser={auth.user} />
        )}

        {activePage === "Analytics" && isAdmin && (
          <Suspense
            fallback={
              <p className="muted-info">Loading analytics dashboard...</p>
            }
          >
            <AnalyticsDashboard />
          </Suspense>
        )}

        {activePage === "Analytics" && !isAdmin && (
          <CustomerAnalyticsView
            cartCount={commerce.cart?.total_items || 0}
            wishlistCount={commerce.wishlistItems.length}
            recentlyViewedCount={recentlyViewed.total}
          />
        )}

        {activePage === "RecommendationAnalytics" && isAdmin && (
          <Suspense
            fallback={
              <p className="muted-info">
                Loading recommendation analytics...
              </p>
            }
          >
            <RecommendationAnalyticsView />
          </Suspense>
        )}

        {activePage === "Recommendations" && !isAdmin && (
          <RecommendationsView
            wishlistIds={commerce.wishlistIds}
            onSelectProduct={handleSelectProduct}
            onAddToCart={(prod) => commerce.handleAddToCart(prod, 1)}
            onToggleWishlist={commerce.handleToggleWishlist}
          />
        )}

        {activePage === "RecentlyViewed" && !isAdmin && (
          <RecentlyViewedView
            items={recentlyViewed.items}
            total={recentlyViewed.total}
            page={recentlyViewed.page}
            totalPages={recentlyViewed.totalPages}
            loading={recentlyViewed.loading}
            error={recentlyViewed.error}
            wishlistIds={commerce.wishlistIds}
            compareIds={compare.compareIds}
            onPageChange={recentlyViewed.setPage}
            onSelectProduct={handleSelectProduct}
            onAddToCart={(prod) => commerce.handleAddToCart(prod, 1)}
            onToggleWishlist={commerce.handleToggleWishlist}
            onToggleCompare={compare.toggleCompare}
            onRemoveItem={recentlyViewed.handleRemoveItem}
            onClearAll={recentlyViewed.handleClearAll}
            onExploreProducts={() => setActivePage("Products")}
          />
        )}

        {activePage === "Compare" && !isAdmin && (
          <ProductComparisonView
            compareIdsList={compare.compareIdsList}
            wishlistIds={commerce.wishlistIds}
            onSelectProduct={handleSelectProduct}
            onAddToCart={(prod) => commerce.handleAddToCart(prod, 1)}
            onToggleWishlist={commerce.handleToggleWishlist}
            onRemoveCompare={compare.removeCompare}
            onClearCompare={compare.clearCompare}
            onExploreProducts={() => setActivePage("Products")}
          />
        )}

        {activePage === "Wishlist" && !isAdmin && (
          <WishlistView
            items={commerce.wishlistItems}
            loading={commerce.wishlistLoading}
            error={commerce.wishlistError}
            onSelectProduct={handleSelectProduct}
            onAddToCart={(prod) => commerce.handleAddToCart(prod, 1)}
            onRemove={commerce.handleRemoveWishlist}
          />
        )}

        {activePage === "Cart" && !isAdmin && (
          <CartView
            cart={commerce.cart}
            loading={commerce.cartLoading}
            error={commerce.cartError}
            onUpdateQuantity={commerce.handleUpdateCartQuantity}
            onRemoveItem={commerce.handleRemoveCartItem}
            onProceedToCheckout={() => setActivePage("Checkout")}
            onCheckout={(addr, notes) => commerce.handleCheckout(addr, notes)}
            onExploreProducts={() => setActivePage("Products")}
          />
        )}

        {activePage === "Checkout" && !isAdmin && (
          <CheckoutView
            user={auth.user}
            cart={commerce.cart}
            onBackToCart={() => setActivePage("Cart")}
            onPlaceOrder={(payload) => commerce.handleCheckout(payload)}
            onOrderConfirmed={(order) => {
              setConfirmedOrder(order);
              setActivePage("OrderConfirmation");
            }}
            onRefreshCommerce={async () => {
              await Promise.all([
                commerce.refreshCustomerCommerce(),
                catalog.fetchCatalogPage(catalog.catalogPage),
              ]);
            }}
          />
        )}

        {activePage === "OrderConfirmation" && confirmedOrder && !isAdmin && (
          <OrderConfirmationView
            order={confirmedOrder}
            onViewOrderDetails={handleOpenOrderDetails}
            onViewMyOrders={() => setActivePage("Orders")}
            onContinueShopping={() => setActivePage("Products")}
          />
        )}

        {activePage === "Orders" && (
          <OrdersView
            user={auth.user}
            onOrderUpdated={() =>
              catalog.fetchCatalogPage(catalog.catalogPage)
            }
            onViewOrderDetails={handleOpenOrderDetails}
            onReorder={!isAdmin ? handleReorder : undefined}
            onExploreProducts={() => setActivePage("Products")}
          />
        )}

        {activePage === "OrderDetails" && selectedOrder && (
          <OrderDetailsView
            order={selectedOrder}
            user={auth.user}
            onBack={() => setActivePage("Orders")}
            onOrderChanged={(updated) => {
              setSelectedOrder(updated);
              catalog.fetchCatalogPage(catalog.catalogPage);
            }}
            onReorder={!isAdmin ? handleReorder : undefined}
          />
        )}

        {activePage === "Profile" && !isAdmin && (
          <ProfileView
            user={auth.user}
            onUserUpdated={(updated) => {
              auth.setUser(updated);
              showToast("Profile updated successfully.");
            }}
          />
        )}

        {activePage === "Activity" && !isAdmin && <InteractionHistoryView />}

        {activePage === "Settings" && !isAdmin && (
          <SettingsView
            user={auth.user}
            onOpenProfile={() => setActivePage("Profile")}
            onSaved={showToast}
          />
        )}

        {activePage === "Help" && !isAdmin && (
          <HelpView onNavigate={setActivePage} />
        )}

        {activePage === "AIAssistant" && !isAdmin && (
          <AIAssistantView
            firstName={firstName}
            wishlistIds={commerce.wishlistIds}
            onSelectProduct={handleSelectProduct}
            onAddToCart={(prod) => commerce.handleAddToCart(prod, 1)}
            onToggleWishlist={commerce.handleToggleWishlist}
          />
        )}

        <footer className="dashboard-footer">
          SmartReco AI · Shop Smarter. Live Better. · Intelligent E-Commerce
          Platform
        </footer>
      </main>

      {!isAdmin &&
        compare.compareIdsList.length > 0 &&
        activePage !== "Compare" && (
          <div
            className="sr-compare-tray"
            role="region"
            aria-label="Product comparison bar"
          >
            <div className="sr-compare-tray-info">
              <GitCompareArrows size={18} />
              <span>
                <strong>{compare.compareIdsList.length} / 4</strong> products
                selected for comparison
              </span>
            </div>
            <div className="sr-compare-tray-actions">
              <button
                type="button"
                className="product-cancel-button"
                onClick={compare.clearCompare}
              >
                Clear
              </button>
              <button
                type="button"
                className="submit-button"
                onClick={() => setActivePage("Compare")}
              >
                Compare now
              </button>
            </div>
          </div>
        )}

      {selectedProduct && (
        <ProductDetailModal
          key={selectedProduct.id}
          product={selectedProduct}
          user={auth.user}
          inWishlist={commerce.wishlistIds.has(selectedProduct.id)}
          inCompare={compare.compareIds.has(selectedProduct.id)}
          onClose={() => setSelectedProduct(null)}
          onOpenFullPage={handleOpenFullProductPage}
          onAddToCart={commerce.handleAddToCart}
          onToggleWishlist={commerce.handleToggleWishlist}
          onToggleCompare={!isAdmin ? compare.toggleCompare : undefined}
          onSelectProduct={handleSelectProduct}
          onReviewChanged={() =>
            catalog.fetchCatalogPage(catalog.catalogPage)
          }
          onProductViewed={recentlyViewed.refreshRecentlyViewed}
        />
      )}
    </div>
  );
}

export default App;
