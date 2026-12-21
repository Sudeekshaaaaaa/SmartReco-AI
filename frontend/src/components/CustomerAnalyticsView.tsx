import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, BarChart3, ClipboardList, Heart, ShoppingCart } from "lucide-react";
import {
  getInteractionSummary,
  getMyInteractions,
} from "../services/interactionService";
import { getMyOrders } from "../services/orderService";
import type {
  InteractionRecord,
  InteractionSummary,
  OrderRecord,
} from "../types";
import { InteractionHistoryView } from "./InteractionHistoryView";
import { StatCard } from "./ui/StatCard";

interface CustomerAnalyticsViewProps {
  cartCount: number;
  wishlistCount: number;
  recentlyViewedCount: number;
}

export function CustomerAnalyticsView({
  cartCount,
  wishlistCount,
  recentlyViewedCount,
}: CustomerAnalyticsViewProps) {
  const [summary, setSummary] = useState<InteractionSummary | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [recentInteractions, setRecentInteractions] = useState<
    InteractionRecord[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"overview" | "history">("overview");

  useEffect(() => {
    let active = true;
    Promise.all([
      getInteractionSummary().catch(() => null),
      getMyOrders().catch(() => []),
      getMyInteractions().catch(() => []),
    ])
      .then(([sumRes, ordersRes, histRes]) => {
        if (!active) return;
        setSummary(sumRes);
        setOrders(Array.isArray(ordersRes) ? ordersRes : []);
        setRecentInteractions(Array.isArray(histRes) ? histRes : []);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load shopping analytics."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const totalSpend = orders
    .filter((o) => o.status !== "cancelled")
    .reduce((acc, o) => acc + Number(o.total_amount || 0), 0);

  const interactionChartData = summary
    ? Object.entries(summary.by_type || {}).map(([name, count]) => ({
        name: name.charAt(0).toUpperCase() + name.slice(1),
        count,
      }))
    : [];

  const categoryCounts: Record<string, number> = {};
  recentInteractions.forEach((rec) => {
    const cat = rec.product_category || "Other";
    categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
  });
  const categoryChartData = Object.entries(categoryCounts)
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return (
    <div className="sr-stack-gap">
      <section className="catalogue-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">PERSONAL SHOPPING INSIGHTS</span>
            <h2>
              <BarChart3
                size={18}
                style={{ verticalAlign: "text-bottom", marginRight: 6 }}
              />
              Shopping Analytics
            </h2>
            <p>
              Real-time overview of your browsing activity, orders, wishlist,
              and category interests.
            </p>
          </div>

          <div className="auth-tabs sr-inline-tabs">
            <button
              type="button"
              className={tab === "overview" ? "tab active-tab" : "tab"}
              onClick={() => setTab("overview")}
            >
              Overview
            </button>
            <button
              type="button"
              className={tab === "history" ? "tab active-tab" : "tab"}
              onClick={() => setTab("history")}
            >
              Activity History
            </button>
          </div>
        </div>

        {tab === "overview" && (
          <>
            {error && <div className="form-message">{error}</div>}
            <div className="sr-kpi-grid" style={{ marginBottom: 22 }}>
              <StatCard
                icon={<ClipboardList size={18} />}
                label="ORDERS PLACED"
                value={orders.length}
                subtitle={`Spend: ₹${totalSpend.toLocaleString("en-IN")}`}
                tone="navy"
              />
              <StatCard
                icon={<Activity size={18} />}
                label="TOTAL INTERACTIONS"
                value={summary?.total_interactions ?? 0}
                subtitle={`${recentlyViewedCount} recently viewed`}
                tone="green"
              />
              <StatCard
                icon={<Heart size={18} />}
                label="WISHLIST ITEMS"
                value={wishlistCount}
                subtitle="Saved for later"
                tone="navy"
              />
              <StatCard
                icon={<ShoppingCart size={18} />}
                label="ITEMS IN CART"
                value={cartCount}
                subtitle="Ready for checkout"
                tone="green"
              />
            </div>

            {loading ? (
              <p className="muted-info">Loading your shopping charts...</p>
            ) : (
              <div className="analytics-charts-grid">
                <div className="analytics-chart">
                  <h3>Activity by Event Type</h3>
                  <p>Signals powering your personalized recommendations</p>
                  {interactionChartData.length === 0 ? (
                    <p className="muted-info">
                      No interaction signals recorded yet.
                    </p>
                  ) : (
                    <div style={{ width: "100%", height: 240 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={interactionChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="name" />
                          <YAxis allowDecimals={false} />
                          <Tooltip />
                          <Bar
                            dataKey="count"
                            name="Events"
                            fill="#00B981"
                            radius={[6, 6, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="analytics-chart">
                  <h3>Most Explored Categories</h3>
                  <p>Based on your recorded views, saves, and purchases</p>
                  {categoryChartData.length === 0 ? (
                    <p className="muted-info">
                      Explore products to see your favorite categories.
                    </p>
                  ) : (
                    <div style={{ width: "100%", height: 240 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={categoryChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="category" />
                          <YAxis allowDecimals={false} />
                          <Tooltip />
                          <Bar
                            dataKey="count"
                            name="Interactions"
                            fill="#071B36"
                            radius={[6, 6, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {tab === "history" && <InteractionHistoryView />}
    </div>
  );
}
