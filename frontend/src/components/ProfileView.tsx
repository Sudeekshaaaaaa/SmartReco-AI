import { useState } from "react";
import { MapPin, Save, ShieldCheck, UserCircle2 } from "lucide-react";
import { updateProfile } from "../services/authService";
import type { UserData } from "../types";

interface ProfileViewProps {
  user: UserData;
  onUserUpdated: (updated: UserData) => void;
}

export function ProfileView({ user, onUserUpdated }: ProfileViewProps) {
  const [fullName, setFullName] = useState(user.full_name || "");
  const [phone, setPhone] = useState(user.phone || "");
  const [addressLine1, setAddressLine1] = useState(
    user.default_address_line1 || ""
  );
  const [addressLine2, setAddressLine2] = useState(
    user.default_address_line2 || ""
  );
  const [city, setCity] = useState(user.default_city || "");
  const [state, setState] = useState(user.default_state || "");
  const [postalCode, setPostalCode] = useState(user.default_postal_code || "");
  const [country, setCountry] = useState(user.default_country || "India");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const updated = await updateProfile({
        full_name: fullName.trim(),
        phone: phone.trim() || null,
        default_address_line1: addressLine1.trim() || null,
        default_address_line2: addressLine2.trim() || null,
        default_city: city.trim() || null,
        default_state: state.trim() || null,
        default_postal_code: postalCode.trim() || null,
        default_country: country.trim() || "India",
      });
      onUserUpdated(updated);
      setSuccess("Profile and default shipping address saved.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update profile."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">CUSTOMER ACCOUNT</span>
          <h2>My Profile & Delivery Address</h2>
          <p>
            Save your contact phone and default shipping address for one-click
            checkout.
          </p>
        </div>
        <span className="account-badge">
          <ShieldCheck size={16} />
          {user.role.toUpperCase()} ACCOUNT
        </span>
      </div>

      {error && <div className="form-message">{error}</div>}
      {success && <div className="success-banner">{success}</div>}

      <form className="sr-profile-grid" onSubmit={handleSubmit}>
        <div className="sr-checkout-card">
          <div className="sr-card-title-row">
            <UserCircle2 size={18} />
            <h3>Personal Information</h3>
          </div>

          <label className="field">
            <span>Full name</span>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              minLength={2}
            />
          </label>

          <label className="field">
            <span>Email address</span>
            <input value={user.email} disabled />
          </label>

          <label className="field">
            <span>Phone number</span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit mobile number"
            />
          </label>
        </div>

        <div className="sr-checkout-card">
          <div className="sr-card-title-row">
            <MapPin size={18} />
            <h3>Default Shipping Address</h3>
          </div>

          <label className="field">
            <span>Address line 1</span>
            <input
              value={addressLine1}
              onChange={(e) => setAddressLine1(e.target.value)}
              placeholder="House / Flat / Street"
            />
          </label>

          <label className="field">
            <span>Address line 2 (optional)</span>
            <input
              value={addressLine2}
              onChange={(e) => setAddressLine2(e.target.value)}
              placeholder="Landmark / Locality"
            />
          </label>

          <div className="sr-form-grid-2">
            <label className="field">
              <span>City</span>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Bengaluru"
              />
            </label>

            <label className="field">
              <span>State</span>
              <input
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder="Karnataka"
              />
            </label>
          </div>

          <div className="sr-form-grid-2">
            <label className="field">
              <span>PIN / Postal code</span>
              <input
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder="560001"
              />
            </label>

            <label className="field">
              <span>Country</span>
              <input
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="India"
              />
            </label>
          </div>

          <button
            type="submit"
            className="submit-button"
            disabled={saving}
            style={{ marginTop: 8 }}
          >
            <Save size={16} />
            {saving ? "Saving..." : "Save profile changes"}
          </button>
        </div>
      </form>
    </section>
  );
}
