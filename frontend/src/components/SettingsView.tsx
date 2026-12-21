import { useState } from "react";
import { Bell, CheckCircle2, ShieldCheck, Sliders, UserCircle2 } from "lucide-react";
import type { UserData } from "../types";

const PREFS_KEY = "smartreco_ui_prefs";

interface UiPrefs {
  compactCards: boolean;
  showSavingsBadge: boolean;
  recommendationStrategy: "hybrid" | "user_cf" | "item_cf";
}

function loadPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) {
      return {
        compactCards: false,
        showSavingsBadge: true,
        recommendationStrategy: "hybrid",
      };
    }
    return {
      compactCards: false,
      showSavingsBadge: true,
      recommendationStrategy: "hybrid",
      ...JSON.parse(raw),
    };
  } catch {
    return {
      compactCards: false,
      showSavingsBadge: true,
      recommendationStrategy: "hybrid",
    };
  }
}

interface SettingsViewProps {
  user: UserData;
  onOpenProfile: () => void;
  onSaved: (msg: string) => void;
}

export function SettingsView({
  user,
  onOpenProfile,
  onSaved,
}: SettingsViewProps) {
  const [prefs, setPrefs] = useState<UiPrefs>(() => loadPrefs());

  const savePrefs = () => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
      onSaved("Preferences saved on this device.");
    } catch {
      onSaved("Unable to save local preferences.");
    }
  };

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">WORKSPACE PREFERENCES</span>
          <h2>Settings</h2>
          <p>
            Manage your local SmartReco AI display and recommendation
            preferences. Account address and contact details sync to the
            database on your Profile page.
          </p>
        </div>
        <button
          type="button"
          className="product-cancel-button"
          onClick={onOpenProfile}
        >
          <UserCircle2 size={16} />
          Edit Profile
        </button>
      </div>

      <div className="sr-settings-grid">
        <div className="sr-checkout-card">
          <div className="sr-card-title-row">
            <Sliders size={18} />
            <h3>Shopping &amp; Recommendation Preferences</h3>
          </div>

          <label className="field">
            <span>Default recommendation engine</span>
            <select
              className="inline-select"
              value={prefs.recommendationStrategy}
              onChange={(e) =>
                setPrefs((prev) => ({
                  ...prev,
                  recommendationStrategy: e.target.value as
                    | "hybrid"
                    | "user_cf"
                    | "item_cf",
                }))
              }
            >
              <option value="hybrid">Hybrid CF (User + Item + Fallback)</option>
              <option value="user_cf">User-Based Collaborative Filtering</option>
              <option value="item_cf">Item-Based Collaborative Filtering</option>
            </select>
          </label>

          <label className="sr-setting-toggle">
            <input
              type="checkbox"
              checked={prefs.showSavingsBadge}
              onChange={(e) =>
                setPrefs((prev) => ({
                  ...prev,
                  showSavingsBadge: e.target.checked,
                }))
              }
            />
            <div>
              <strong>Highlight discount badges</strong>
              <span>Display percentage savings badges across product cards.</span>
            </div>
          </label>

          <label className="sr-setting-toggle">
            <input
              type="checkbox"
              checked={prefs.compactCards}
              onChange={(e) =>
                setPrefs((prev) => ({
                  ...prev,
                  compactCards: e.target.checked,
                }))
              }
            />
            <div>
              <strong>Compact catalogue density</strong>
              <span>Prefer tighter spacing when browsing on smaller laptops.</span>
            </div>
          </label>

          <button
            type="button"
            className="submit-button"
            onClick={savePrefs}
            style={{ marginTop: 12 }}
          >
            <CheckCircle2 size={16} />
            Save local preferences
          </button>
        </div>

        <div className="sr-checkout-card">
          <div className="sr-card-title-row">
            <ShieldCheck size={18} />
            <h3>Account &amp; Security Overview</h3>
          </div>

          <ul className="metric-list">
            <li>
              <span>Signed-in email</span>
              <strong>{user.email}</strong>
            </li>
            <li>
              <span>Account role</span>
              <strong style={{ textTransform: "capitalize" }}>{user.role}</strong>
            </li>
            <li>
              <span>Authentication</span>
              <strong>JWT Session</strong>
            </li>
            <li>
              <span>Password reset</span>
              <strong>Managed by admin</strong>
            </li>
          </ul>

          <div className="auth-info-banner" style={{ marginTop: 16 }}>
            <Bell size={16} />
            <span>
              Notifications inside SmartReco AI reflect live cart warnings,
              wishlist items, and recommendation status from the backend API.
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
