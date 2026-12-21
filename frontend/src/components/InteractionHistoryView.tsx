import { useEffect, useState } from "react";
import { Activity } from "lucide-react";
import {
  getInteractionSummary,
  getMyInteractions,
} from "../services/interactionService";
import type {
  InteractionRecord,
  InteractionSummary,
  InteractionType,
} from "../types";

export function InteractionHistoryView() {
  const [records, setRecords] = useState<InteractionRecord[]>([]);
  const [summary, setSummary] = useState<InteractionSummary | null>(null);
  const [filterType, setFilterType] = useState<string>("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const typeParam =
          filterType === "all"
            ? undefined
            : (filterType as InteractionType);
        const [hist, sum] = await Promise.all([
          getMyInteractions(typeParam),
          getInteractionSummary(),
        ]);
        setRecords(hist);
        setSummary(sum);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load interaction history."
        );
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [filterType]);

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">INTERACTION HISTORY</span>
          <h2>Your Shopping Activity</h2>
          <p>
            Tracked views, clicks, wishlist saves, cart additions, purchases,
            and ratings that power your personalized recommendations.
          </p>
        </div>

        <select
          className="inline-select"
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          aria-label="Filter interaction type"
        >
          <option value="all">All events</option>
          <option value="view">Views</option>
          <option value="click">Clicks</option>
          <option value="wishlist">Wishlist</option>
          <option value="cart">Cart</option>
          <option value="purchase">Purchases</option>
          <option value="rating">Ratings</option>
        </select>
      </div>

      {summary && (
        <div className="info-grid" style={{ marginBottom: 24 }}>
          <article className="info-card">
            <span className="info-label">TOTAL RECORDED EVENTS</span>
            <strong>{summary.total_interactions}</strong>
          </article>
          <article className="info-card">
            <span className="info-label">PURCHASES</span>
            <strong>{summary.by_type.purchase || 0}</strong>
          </article>
          <article className="info-card">
            <span className="info-label">RATINGS GIVEN</span>
            <strong>{summary.by_type.rating || 0}</strong>
          </article>
        </div>
      )}

      {loading && <p className="muted-info">Loading activity...</p>}
      {error && <div className="form-message">{error}</div>}

      {!loading && !error && records.length === 0 && (
        <div className="empty-state">
          <Activity size={36} />
          <h3>No recorded activity yet</h3>
          <p>
            Explore products, save items to wishlist, or place an order to see
            your activity timeline.
          </p>
        </div>
      )}

      {!loading && !error && records.length > 0 && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Product</th>
                <th>Category</th>
                <th>Rating</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id}>
                  <td>
                    <span className="product-category">
                      {rec.interaction_type}
                    </span>
                  </td>
                  <td>
                    {rec.product_name || `Product #${rec.product_id}`}
                  </td>
                  <td>{rec.product_category || "—"}</td>
                  <td>{rec.rating !== null ? `${rec.rating} ★` : "—"}</td>
                  <td>{new Date(rec.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
