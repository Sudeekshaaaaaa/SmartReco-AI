import { useEffect, useRef, useState } from "react";
import {
  Bell,
  ChevronDown,
  ClipboardList,
  HelpCircle,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  UserCircle2,
} from "lucide-react";
import type { UserData } from "../types";
import type { AppPage } from "./Sidebar";

interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  target: AppPage;
}

interface TopBarProps {
  user: UserData;
  isAdmin: boolean;
  pageTitle: string;
  searchTerm: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: () => void;
  cartCount: number;
  wishlistCount: number;
  cartWarnings: string[];
  onNavigate: (page: AppPage) => void;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
}

export function TopBar({
  user,
  isAdmin,
  pageTitle,
  searchTerm,
  onSearchChange,
  onSearchSubmit,
  cartCount,
  wishlistCount,
  cartWarnings,
  onNavigate,
  onOpenMobileMenu,
  onLogout,
}: TopBarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const notifications: NotificationItem[] = [];
  if (!isAdmin) {
    cartWarnings.forEach((warning, idx) => {
      notifications.push({
        id: `warn-${idx}`,
        title: "Cart inventory update",
        detail: warning,
        target: "Cart",
      });
    });
    if (cartCount > 0) {
      notifications.push({
        id: "cart-ready",
        title: `${cartCount} item${cartCount === 1 ? "" : "s"} in your cart`,
        detail: "Ready whenever you want to proceed to checkout.",
        target: "Cart",
      });
    }
    if (wishlistCount > 0) {
      notifications.push({
        id: "wishlist-saved",
        title: `${wishlistCount} saved wishlist item${wishlistCount === 1 ? "" : "s"}`,
        detail: "Check latest discounts and availability.",
        target: "Wishlist",
      });
    }
    notifications.push({
      id: "ai-ready",
      title: "Personalized picks ready",
      detail: "Explore hybrid collaborative filtering recommendations.",
      target: "Recommendations",
    });
  } else {
    notifications.push({
      id: "admin-analytics",
      title: "Store analytics live",
      detail: "View revenue, orders, and ML evaluation metrics.",
      target: "Analytics",
    });
  }

  const badgeCount = isAdmin
    ? 0
    : cartWarnings.length + (cartCount > 0 ? 1 : 0);

  return (
    <header className="dashboard-header sr-topbar">
      <div className="sr-header-left">
        <button
          type="button"
          className="sr-mobile-menu-btn"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={20} />
        </button>
        <div className="sr-topbar-title">
          <span className="eyebrow">
            {isAdmin ? "SMARTRECO AI / ADMIN" : "SMARTRECO AI / SHOPPING"}
          </span>
          <h1>{pageTitle}</h1>
        </div>
      </div>

      <form
        className="sr-topbar-search"
        onSubmit={(e) => {
          e.preventDefault();
          onSearchSubmit();
        }}
        role="search"
      >
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search products, brands, or categories..."
          aria-label="Global product search"
        />
      </form>

      <div className="sr-header-right">
        {!isAdmin && (
          <button
            type="button"
            className="sr-header-cart-btn"
            onClick={() => onNavigate("Cart")}
            aria-label="Open shopping cart"
          >
            <ShoppingCart size={16} />
            <span>Cart ({cartCount})</span>
          </button>
        )}

        <div className="sr-popover-wrap" ref={notifRef}>
          <button
            type="button"
            className="sr-icon-btn"
            aria-label="Notifications"
            aria-expanded={notifOpen}
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setAccountOpen(false);
            }}
          >
            <Bell size={18} />
            {badgeCount > 0 && (
              <span className="sr-notif-dot" aria-hidden="true" />
            )}
          </button>

          {notifOpen && (
            <div className="sr-dropdown-panel" role="menu">
              <div className="sr-dropdown-header">
                <strong>Notifications</strong>
                <span>{notifications.length}</span>
              </div>
              <div className="sr-notif-list">
                {notifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="sr-notif-item"
                    onClick={() => {
                      setNotifOpen(false);
                      onNavigate(item.target);
                    }}
                  >
                    <Sparkles size={15} />
                    <div>
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="sr-popover-wrap" ref={accountRef}>
          <button
            type="button"
            className="sr-account-trigger"
            aria-expanded={accountOpen}
            aria-label="Account menu"
            onClick={() => {
              setAccountOpen((prev) => !prev);
              setNotifOpen(false);
            }}
          >
            <span className="sr-topbar-avatar">
              {user.full_name.charAt(0).toUpperCase()}
            </span>
            <span className="sr-topbar-user-meta">
              <strong>{user.full_name}</strong>
              <small>{user.role}</small>
            </span>
            <ChevronDown size={15} />
          </button>

          {accountOpen && (
            <div className="sr-dropdown-panel account" role="menu">
              <div className="sr-dropdown-user-card">
                <strong>{user.full_name}</strong>
                <span>{user.email}</span>
                <span className="sr-inline-role-pill">
                  <ShieldCheck size={12} />
                  {user.role}
                </span>
              </div>

              {!isAdmin && (
                <>
                  <button
                    type="button"
                    className="sr-dropdown-link"
                    onClick={() => {
                      setAccountOpen(false);
                      onNavigate("Profile");
                    }}
                  >
                    <UserCircle2 size={16} />
                    My Profile
                  </button>
                  <button
                    type="button"
                    className="sr-dropdown-link"
                    onClick={() => {
                      setAccountOpen(false);
                      onNavigate("Orders");
                    }}
                  >
                    <ClipboardList size={16} />
                    My Orders
                  </button>
                  <button
                    type="button"
                    className="sr-dropdown-link"
                    onClick={() => {
                      setAccountOpen(false);
                      onNavigate("Settings");
                    }}
                  >
                    <Settings size={16} />
                    Settings
                  </button>
                  <button
                    type="button"
                    className="sr-dropdown-link"
                    onClick={() => {
                      setAccountOpen(false);
                      onNavigate("Help");
                    }}
                  >
                    <HelpCircle size={16} />
                    Help &amp; Support
                  </button>
                </>
              )}

              {isAdmin && (
                <button
                  type="button"
                  className="sr-dropdown-link"
                  onClick={() => {
                    setAccountOpen(false);
                    onNavigate("Analytics");
                  }}
                >
                  <ShieldCheck size={16} />
                  Admin Analytics
                </button>
              )}

              <div className="sr-dropdown-divider" />
              <button
                type="button"
                className="sr-dropdown-link danger"
                onClick={() => {
                  setAccountOpen(false);
                  onLogout();
                }}
              >
                <LogOut size={16} />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
