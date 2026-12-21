import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getAnalyticsOverview } from "../services/analyticsService";
import { getEvaluationReport } from "../services/recommendationService";
import type { AnalyticsOverview, EvaluationReport } from "../types";
import { StatsGridSkeleton } from "./ui/LoadingSkeleton";
import { StatCard } from "./ui/StatCard";
import { OrderStatusBadge, PaymentStatusBadge } from "./ui/StatusBadge";

export function AnalyticsDashboard() {
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [granularity, setGranularity] = useState<
    "daily" | "weekly" | "monthly"
  >("daily");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [evalReport, setEvalReport] = useState<EvaluationReport | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);
  const [evalError, setEvalError] = useState("");

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await getAnalyticsOverview(granularity);
        setAnalytics(data);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load analytics."
        );
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [granularity]);

  const handleRunEvaluation = async () => {
    setEvalLoading(true);
    setEvalError("");
    try {
      const report = await getEvaluationReport(5);
      setEvalReport(report);
    } catch (err) {
      setEvalError(
        err instanceof Error ? err.message : "Unable to run ML evaluation."
      );
    } finally {
      setEvalLoading(false);
    }
  };

  const userChartData = analytics
    ? [
        { name: "Active Users", value: analytics.active_users },
        { name: "Inactive Users", value: analytics.inactive_users },
      ]
    : [];

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">SYSTEM & SALES INTELLIGENCE</span>
          <h2>Analytics Dashboard</h2>
          <p>
            Live database metrics distinguishing paid revenue, pending COD
            collections, and cancelled orders.
          </p>
        </div>

        <select
          className="inline-select"
          value={granularity}
          onChange={(e) =>
            setGranularity(e.target.value as "daily" | "weekly" | "monthly")
          }
          aria-label="Trend granularity"
        >
          <option value="daily">Trends: Daily</option>
          <option value="weekly">Trends: Weekly</option>
          <option value="monthly">Trends: Monthly</option>
        </select>
      </div>

      {loading && <StatsGridSkeleton count={4} />}
      {error && <div className="form-message">{error}</div>}

      {!loading && !error && analytics && (
        <>
          <section className="sr-kpi-grid" style={{ marginBottom: 18 }}>
            <StatCard
              label="TOTAL USERS"
              value={analytics.total_users}
              subtitle={`${analytics.active_users} active · ${analytics.inactive_users} inactive`}
              tone="navy"
            />
            <StatCard
              label="ACTIVE PRODUCTS"
              value={analytics.total_products}
              subtitle={`${analytics.out_of_stock_products} out of stock · ${analytics.total_categories} categories`}
              tone="navy"
            />
            <StatCard
              label="TOTAL ORDERS"
              value={analytics.total_orders}
              subtitle={`${analytics.pending_orders ?? 0} pending · ${analytics.delivered_orders ?? 0} delivered · ${analytics.cancelled_orders ?? 0} cancelled`}
              tone="green"
            />
            <StatCard
              label="PAID REVENUE"
              value={`₹${(analytics.paid_revenue ?? 0).toLocaleString("en-IN")}`}
              subtitle={`Pending COD: ₹${(analytics.pending_cod_amount ?? 0).toLocaleString("en-IN")}`}
              tone="green"
            />
          </section>

          <section className="sr-kpi-grid" style={{ marginBottom: 22 }}>
            <article className="info-card">
              <span className="info-label">GROSS ORDER VALUE</span>
              <strong>
                ₹{analytics.total_revenue.toLocaleString("en-IN")}
              </strong>
              <small className="sr-stat-subtitle">
                Non-cancelled orders
              </small>
            </article>
            <article className="info-card">
              <span className="info-label">PENDING COD RECEIVABLES</span>
              <strong>
                ₹{(analytics.pending_cod_amount ?? 0).toLocaleString("en-IN")}
              </strong>
              <small className="sr-stat-subtitle">
                Awaiting delivery collection
              </small>
            </article>
            <article className="info-card">
              <span className="info-label">CANCELLED ORDER VALUE</span>
              <strong>
                ₹{(analytics.cancelled_order_amount ?? 0).toLocaleString("en-IN")}
              </strong>
              <small className="sr-stat-subtitle">
                {analytics.cancelled_orders ?? 0} cancelled order(s)
              </small>
            </article>
            <article className="info-card">
              <span className="info-label">TOTAL INTERACTIONS</span>
              <strong>{analytics.total_interactions}</strong>
              <small className="sr-stat-subtitle">
                Views, carts, wishlists & purchases
              </small>
            </article>
          </section>

          <div className="analytics-charts-grid">
            <div className="analytics-chart">
              <h3>Monthly Sales Trends</h3>
              <p>Order revenue by month (non-cancelled)</p>
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analytics.monthly_sales_trends || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="period" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="revenue"
                      name="Revenue (₹)"
                      stroke="#00B981"
                      strokeWidth={2.5}
                    />
                    <Line
                      type="monotone"
                      dataKey="orders"
                      name="Orders"
                      stroke="#071B36"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="analytics-chart">
              <h3>Category-Wise Sales</h3>
              <p>Revenue and units sold per category</p>
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.category_sales || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="category" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="revenue"
                      name="Revenue (₹)"
                      fill="#00B981"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="units_sold"
                      name="Units Sold"
                      fill="#071B36"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="analytics-chart">
              <h3>User Activity</h3>
              <p>Distribution of active and inactive users</p>
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={userChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      label
                    >
                      <Cell fill="#00B981" />
                      <Cell fill="#64748B" />
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="analytics-chart">
              <h3>Interaction Distribution</h3>
              <p>Recorded events by interaction type</p>
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.interaction_distribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#00B981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="analytics-chart">
              <h3>Interaction Trends ({analytics.trend_granularity})</h3>
              <p>Real activity over time</p>
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analytics.interaction_trends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="period" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="interactions"
                      stroke="#071B36"
                      strokeWidth={2.5}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="analytics-chart">
              <h3>Popular Categories</h3>
              <p>Interactions and products per category</p>
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.popular_categories}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="category" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="interaction_count"
                      name="Interactions"
                      fill="#00B981"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="product_count"
                      name="Products"
                      fill="#071B36"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="analytics-tables-grid">
            <div className="analytics-chart">
              <h3>Best-Selling Products</h3>
              {(analytics.best_selling_products || []).length === 0 ? (
                <p className="muted-info">No completed product sales yet.</p>
              ) : (
                <ul className="metric-list">
                  {(analytics.best_selling_products || []).map((p) => (
                    <li key={p.product_id}>
                      <span>{p.name}</span>
                      <strong>
                        {p.units_sold} sold · ₹
                        {p.revenue.toLocaleString("en-IN")}
                      </strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="analytics-chart">
              <h3>Most Viewed Products</h3>
              {analytics.most_viewed_products.length === 0 ? (
                <p className="muted-info">No product views recorded yet.</p>
              ) : (
                <ul className="metric-list">
                  {analytics.most_viewed_products.map((p) => (
                    <li key={p.product_id}>
                      <span>{p.name}</span>
                      <strong>{p.count} views</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="analytics-chart">
              <h3>Highest Rated Products</h3>
              {analytics.highest_rated_products.length === 0 ? (
                <p className="muted-info">No ratings recorded yet.</p>
              ) : (
                <ul className="metric-list">
                  {analytics.highest_rated_products.map((p) => (
                    <li key={p.product_id}>
                      <span>{p.name}</span>
                      <strong>
                        {p.average_rating?.toFixed(2)} ★ ({p.count})
                      </strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {(analytics.recent_orders || []).length > 0 && (
            <div className="analytics-chart" style={{ marginBottom: 20 }}>
              <h3>Recent Orders</h3>
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Customer</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Payment</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(analytics.recent_orders || []).map((ro) => (
                      <tr key={ro.id}>
                        <td>
                          <strong>{ro.order_number || `#${ro.id}`}</strong>
                        </td>
                        <td>{ro.customer_name}</td>
                        <td>₹{ro.total_amount.toLocaleString("en-IN")}</td>
                        <td>
                          <OrderStatusBadge status={ro.status} />
                        </td>
                        <td>
                          <PaymentStatusBadge
                            status={ro.payment_status}
                            method={ro.payment_method}
                          />
                        </td>
                        <td>{new Date(ro.created_at).toLocaleDateString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="analytics-chart">
            <h3>Recommendation Engine Usage</h3>
            <p>
              {analytics.recommendation_usage.total_requests} recommendation
              responses served (
              {analytics.recommendation_usage.total_items_recommended} total
              items recommended)
            </p>
            {analytics.recommendation_usage.by_strategy.length > 0 && (
              <div className="strategy-chips">
                {analytics.recommendation_usage.by_strategy.map((s) => (
                  <span key={s.name} className="product-count">
                    {s.name}: {s.count}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="analytics-chart">
            <div className="section-heading" style={{ marginBottom: 12 }}>
              <div>
                <h3>Offline ML Recommendation Evaluation</h3>
                <p>
                  Leak-free temporal per-user holdout evaluation comparing
                  User-CF, Item-CF, Hybrid, and Popularity baseline.
                </p>
              </div>
              <button
                type="button"
                className="submit-button"
                onClick={handleRunEvaluation}
                disabled={evalLoading}
              >
                {evalLoading ? "Evaluating..." : "Run Evaluation (K=5)"}
              </button>
            </div>

            {evalError && <div className="form-message">{evalError}</div>}

            {evalReport && evalReport.status === "insufficient_data" && (
              <p className="muted-info">{evalReport.message}</p>
            )}

            {evalReport && evalReport.status === "ok" && (
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Strategy</th>
                      <th>Precision@{evalReport.k}</th>
                      <th>Recall@{evalReport.k}</th>
                      <th>F1@{evalReport.k}</th>
                      <th>MAP@{evalReport.k}</th>
                      <th>NDCG@{evalReport.k}</th>
                      <th>Coverage</th>
                      <th>Diversity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(evalReport.strategies).map(
                      ([name, metrics]) => (
                        <tr key={name}>
                          <td>
                            <strong>{name}</strong>
                          </td>
                          <td>{metrics[`precision@${evalReport.k}`]}</td>
                          <td>{metrics[`recall@${evalReport.k}`]}</td>
                          <td>{metrics[`f1@${evalReport.k}`]}</td>
                          <td>{metrics[`map@${evalReport.k}`]}</td>
                          <td>{metrics[`ndcg@${evalReport.k}`]}</td>
                          <td>{metrics.coverage}</td>
                          <td>{metrics.diversity}</td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
