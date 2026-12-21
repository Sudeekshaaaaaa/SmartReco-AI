import {
  BarChart3,
  Bot,
  BrainCircuit,
  ClipboardList,
  Clock,
  GitCompareArrows,
  Heart,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import type { UserData } from "../types";

export type AppPage =
  | "Dashboard"
  | "Products"
  | "ProductDetails"
  | "Users"
  | "Analytics"
  | "RecommendationAnalytics"
  | "Recommendations"
  | "RecentlyViewed"
  | "Compare"
  | "Wishlist"
  | "Cart"
  | "Checkout"
  | "OrderConfirmation"
  | "Orders"
  | "OrderDetails"
  | "Profile"
  | "Activity"
  | "Settings"
  | "Help"
  | "AIAssistant";

interface SidebarProps {
  user: UserData;
  activePage: AppPage;
  onSelectPage: (page: AppPage) => void;
  onLogout: () => void;
  cartCount: number;
  wishlistCount: number;
  compareCount?: number;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({
  user,
  activePage,
  onSelectPage,
  onLogout,
  cartCount,
  wishlistCount,
  compareCount = 0,
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  const handleNav = (page: AppPage) => {
    onSelectPage(page);
    onCloseMobile?.();
  };

  const isProductsActive =
    activePage === "Products" || activePage === "ProductDetails";
  const isOrdersActive =
    activePage === "Orders" || activePage === "OrderDetails";
  const isCartActive =
    activePage === "Cart" ||
    activePage === "Checkout" ||
    activePage === "OrderConfirmation";
  const isAnalyticsActive =
    activePage === "Analytics" || activePage === "Activity";

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand-row">
          <button
            type="button"
            className="brand sidebar-brand-btn"
            onClick={() => handleNav("Dashboard")}
            aria-label="Go to SmartReco AI Dashboard"
          >
            <div className="brand-icon">
              <ShoppingBag size={20} />
            </div>
            <div className="sidebar-brand-text">
              <span>
                SmartReco<span className="green"> AI</span>
              </span>
              <small>Shop Smarter. Live Better.</small>
            </div>
          </button>
          {onCloseMobile && (
            <button
              type="button"
              className="sidebar-mobile-close"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="sidebar-label">WORKSPACE</div>

          <button
            type="button"
            className={`nav-item ${activePage === "Dashboard" ? "active" : ""}`}
            onClick={() => handleNav("Dashboard")}
          >
            <LayoutDashboard size={18} />
            <span>Dashboard</span>
          </button>

          {user.role === "admin" && (
            <>
              <div className="sidebar-label navigation-group-label">
                MANAGEMENT
              </div>

              <button
                type="button"
                className={`nav-item ${isProductsActive ? "active" : ""}`}
                onClick={() => handleNav("Products")}
              >
                <Package size={18} />
                <span>Products</span>
              </button>

              <button
                type="button"
                className={`nav-item ${activePage === "Users" ? "active" : ""}`}
                onClick={() => handleNav("Users")}
              >
                <Users size={18} />
                <span>Users</span>
              </button>

              <button
                type="button"
                className={`nav-item ${isOrdersActive ? "active" : ""}`}
                onClick={() => handleNav("Orders")}
              >
                <ClipboardList size={18} />
                <span>Orders</span>
              </button>

              <button
                type="button"
                className={`nav-item ${
                  activePage === "Analytics" ? "active" : ""
                }`}
                onClick={() => handleNav("Analytics")}
              >
                <BarChart3 size={18} />
                <span>Analytics</span>
              </button>

              <button
                type="button"
                className={`nav-item ${
                  activePage === "RecommendationAnalytics" ? "active" : ""
                }`}
                onClick={() => handleNav("RecommendationAnalytics")}
              >
                <BrainCircuit size={18} />
                <span>Recommendation Analytics</span>
              </button>
            </>
          )}

          {user.role !== "admin" && (
            <>
              <div className="sidebar-label navigation-group-label">
                SHOPPING
              </div>

              <button
                type="button"
                className={`nav-item ${isProductsActive ? "active" : ""}`}
                onClick={() => handleNav("Products")}
              >
                <ShoppingBag size={18} />
                <span>Explore Products</span>
              </button>

              <button
                type="button"
                className={`nav-item ${
                  activePage === "Recommendations" ? "active" : ""
                }`}
                onClick={() => handleNav("Recommendations")}
              >
                <Sparkles size={18} />
                <span>Recommendations</span>
              </button>

              <button
                type="button"
                className={`nav-item ${
                  activePage === "RecentlyViewed" ? "active" : ""
                }`}
                onClick={() => handleNav("RecentlyViewed")}
              >
                <Clock size={18} />
                <span>Recently Viewed</span>
              </button>

              <button
                type="button"
                className={`nav-item ${activePage === "Compare" ? "active" : ""}`}
                onClick={() => handleNav("Compare")}
              >
                <GitCompareArrows size={18} />
                <span>Compare</span>
                {compareCount > 0 && (
                  <span className="nav-badge">{compareCount}</span>
                )}
              </button>

              <button
                type="button"
                className={`nav-item ${activePage === "Wishlist" ? "active" : ""}`}
                onClick={() => handleNav("Wishlist")}
              >
                <Heart size={18} />
                <span>Wishlist</span>
                {wishlistCount > 0 && (
                  <span className="nav-badge">{wishlistCount}</span>
                )}
              </button>

              <button
                type="button"
                className={`nav-item ${isCartActive ? "active" : ""}`}
                onClick={() => handleNav("Cart")}
              >
                <ShoppingCart size={18} />
                <span>Cart</span>
                {cartCount > 0 && (
                  <span className="nav-badge">{cartCount}</span>
                )}
              </button>

              <button
                type="button"
                className={`nav-item ${isOrdersActive ? "active" : ""}`}
                onClick={() => handleNav("Orders")}
              >
                <ClipboardList size={18} />
                <span>Orders</span>
              </button>

              <div className="sidebar-label navigation-group-label">
                INSIGHTS &amp; ACCOUNT
              </div>

              <button
                type="button"
                className={`nav-item ${isAnalyticsActive ? "active" : ""}`}
                onClick={() => handleNav("Analytics")}
              >
                <BarChart3 size={18} />
                <span>Analytics</span>
              </button>

              <button
                type="button"
                className={`nav-item ${activePage === "Profile" ? "active" : ""}`}
                onClick={() => handleNav("Profile")}
              >
                <UserCircle2 size={18} />
                <span>Profile</span>
              </button>

              <button
                type="button"
                className={`nav-item ${
                  activePage === "Settings" ? "active" : ""
                }`}
                onClick={() => handleNav("Settings")}
              >
                <Settings size={18} />
                <span>Settings</span>
              </button>

              <button
                type="button"
                className={`nav-item ${activePage === "Help" ? "active" : ""}`}
                onClick={() => handleNav("Help")}
              >
                <HelpCircle size={18} />
                <span>Help</span>
              </button>

              <button
                type="button"
                className={`nav-item nav-item-ai ${
                  activePage === "AIAssistant" ? "active" : ""
                }`}
                onClick={() => handleNav("AIAssistant")}
              >
                <Bot size={18} />
                <span>AI Assistant</span>
              </button>
            </>
          )}
        </nav>

        <div className="sidebar-bottom">
          <div className="profile">
            <div className="avatar">
              {user.full_name.charAt(0).toUpperCase()}
            </div>

            <div className="profile-info">
              <strong>{user.full_name}</strong>
              <span>{user.role}</span>
            </div>
          </div>

          <button type="button" className="logout-button" onClick={onLogout}>
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>
    </>
  );
}
