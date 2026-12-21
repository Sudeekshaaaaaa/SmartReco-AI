import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Lock,
  Mail,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  User,
} from "lucide-react";

interface AuthScreenProps {
  mode: "login" | "register";
  setMode: (mode: "login" | "register") => void;
  fullName: string;
  setFullName: (value: string) => void;
  email: string;
  setEmail: (value: string) => void;
  password: string;
  setPassword: (value: string) => void;
  rememberMe?: boolean;
  setRememberMe?: (value: boolean) => void;
  loading: boolean;
  message: string;
  setMessage: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
}

export function AuthScreen({
  mode,
  setMode,
  fullName,
  setFullName,
  email,
  setEmail,
  password,
  setPassword,
  rememberMe = false,
  setRememberMe,
  loading,
  message,
  setMessage,
  onSubmit,
}: AuthScreenProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [localRemember, setLocalRemember] = useState(rememberMe);
  const [showForgotInfo, setShowForgotInfo] = useState(false);

  const isRemembered = setRememberMe ? rememberMe : localRemember;
  const handleRememberChange = (checked: boolean) => {
    if (setRememberMe) {
      setRememberMe(checked);
    } else {
      setLocalRemember(checked);
    }
  };

  const switchMode = (nextMode: "login" | "register") => {
    setMode(nextMode);
    setMessage("");
    setShowForgotInfo(false);
  };

  return (
    <div className="auth-page">
      <div className="auth-bg-grid" aria-hidden="true" />
      <div className="auth-shell">
        <section className="auth-brand-panel" aria-label="SmartReco AI overview">
          <div className="brand auth-brand-logo">
            <div className="brand-icon">
              <ShoppingBag size={22} />
            </div>
            <div className="auth-brand-wordmark">
              <span>
                SmartReco<span className="green"> AI</span>
              </span>
              <small>Shop Smarter. Live Better.</small>
            </div>
          </div>

          <div className="brand-content">
            <span className="auth-tagline-pill">
              <Sparkles size={13} />
              INTELLIGENT E-COMMERCE PLATFORM
            </span>

            <h1>
              Shop Smarter.
              <br />
              <span>Live Better.</span>
            </h1>

            <p>
              Discover curated products matched to your preferences with hybrid
              collaborative filtering, real-time inventory, and seamless
              checkout.
            </p>

            <div className="auth-feature-list">
              <div className="brand-feature">
                <div className="brand-feature-icon">
                  <Sparkles size={18} />
                </div>
                <div>
                  <strong>AI-Powered Recommendations</strong>
                  <span>
                    Hybrid User-CF and Item-CF engine tailored to every shopper.
                  </span>
                </div>
              </div>

              <div className="brand-feature">
                <div className="brand-feature-icon">
                  <TrendingUp size={18} />
                </div>
                <div>
                  <strong>Smart Compare &amp; Price Tracking</strong>
                  <span>
                    Compare products side-by-side with live discounts and ratings.
                  </span>
                </div>
              </div>

              <div className="brand-feature">
                <div className="brand-feature-icon">
                  <ShieldCheck size={18} />
                </div>
                <div>
                  <strong>Secure Account Protection</strong>
                  <span>
                    Encrypted JWT sessions with role-based customer &amp; admin
                    workspaces.
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="brand-footer">
            <CheckCircle2 size={14} />
            <span>SMARTRECO AI · ENTERPRISE DESKTOP &amp; WEB SUITE</span>
          </div>
        </section>

        <section className="auth-form-panel">
          <div className="auth-form-container">
            <div className="mobile-brand brand">
              <div className="brand-icon">
                <ShoppingBag size={20} />
              </div>
              <div className="auth-brand-wordmark mobile">
                <span>
                  SmartReco<span className="green"> AI</span>
                </span>
                <small>Shop Smarter. Live Better.</small>
              </div>
            </div>

            <div className="auth-form-head">
              <span className="eyebrow">
                {mode === "login" ? "ACCOUNT ACCESS" : "GET STARTED"}
              </span>
              <h2>
                {mode === "login" ? "Welcome back" : "Create your account"}
              </h2>
              <p className="form-subtitle">
                {mode === "login"
                  ? "Sign in with your email and password to continue shopping."
                  : "Create a SmartReco AI account for personalized picks and fast checkout."}
              </p>
            </div>

            <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
              <button
                role="tab"
                aria-selected={mode === "login"}
                className={mode === "login" ? "tab active-tab" : "tab"}
                onClick={() => switchMode("login")}
                type="button"
              >
                Sign in
              </button>

              <button
                role="tab"
                aria-selected={mode === "register"}
                className={mode === "register" ? "tab active-tab" : "tab"}
                onClick={() => switchMode("register")}
                type="button"
              >
                Create account
              </button>
            </div>

            <form onSubmit={onSubmit} noValidate={false}>
              {mode === "register" && (
                <label className="field">
                  <span>Full name</span>
                  <div className="input-wrap">
                    <User size={18} />
                    <input
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      placeholder="Enter your full name"
                      autoComplete="name"
                      required
                      minLength={2}
                    />
                  </div>
                </label>
              )}

              <label className="field">
                <span>Email address</span>
                <div className="input-wrap">
                  <Mail size={18} />
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                  />
                </div>
              </label>

              <label className="field">
                <span>Password</span>
                <div className="input-wrap">
                  <Lock size={18} />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    minLength={8}
                    required
                  />

                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>

              {mode === "login" && (
                <div className="auth-form-options">
                  <label className="remember-check">
                    <input
                      type="checkbox"
                      checked={isRemembered}
                      onChange={(e) => handleRememberChange(e.target.checked)}
                    />
                    <span>Remember me</span>
                  </label>

                  <button
                    type="button"
                    className="auth-text-link"
                    onClick={() => setShowForgotInfo((prev) => !prev)}
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              {showForgotInfo && mode === "login" && (
                <div className="auth-info-banner" role="note">
                  <Info size={16} />
                  <span>
                    Self-service email password reset is not enabled on this
                    local backend. Please contact your SmartReco AI
                    administrator to reset account access.
                  </span>
                </div>
              )}

              {message && (
                <div className="form-message" role="alert">
                  {message}
                </div>
              )}

              <button
                className="submit-button auth-submit-btn"
                type="submit"
                disabled={loading}
              >
                {loading ? (
                  "Please wait..."
                ) : mode === "login" ? (
                  <>
                    Sign In
                    <ArrowRight size={17} />
                  </>
                ) : (
                  <>
                    Create Account
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
            </form>

            <div className="auth-switch-footer">
              {mode === "login" ? (
                <span>
                  New to SmartReco AI?{" "}
                  <button
                    type="button"
                    className="auth-text-link strong"
                    onClick={() => switchMode("register")}
                  >
                    Create an account
                  </button>
                </span>
              ) : (
                <span>
                  Already have an account?{" "}
                  <button
                    type="button"
                    className="auth-text-link strong"
                    onClick={() => switchMode("login")}
                  >
                    Sign in
                  </button>
                </span>
              )}
            </div>

            <p className="secure-note">
              <ShieldCheck size={14} />
              Protected with JWT authentication · SmartReco AI
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
