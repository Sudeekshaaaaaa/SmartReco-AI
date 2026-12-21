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
import { BrainCircuit, Sparkles } from "lucide-react";
import { getAnalyticsOverview } from "../services/analyticsService";
import { getEvaluationReport } from "../services/recommendationService";
import type { AnalyticsOverview, EvaluationReport } from "../types";
import { StatsGridSkeleton } from "./ui/LoadingSkeleton";
import { StatCard } from "./ui/StatCard";

export function RecommendationAnalyticsView() {
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [kValue, setKValue] = useState(5);
  const [evalReport, setEvalReport] = useState<EvaluationReport | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);
  const [evalError, setEvalError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await getAnalyticsOverview("daily");
        if (active) setAnalytics(data);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load recommendation analytics."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const handleEvaluate = async () => {
    setEvalLoading(true);
    setEvalError("");
    try {
      const report = await getEvaluationReport(kValue);
      setEvalReport(report);
    } catch (err) {
      setEvalError(
        err instanceof Error ? err.message : "Unable to run ML evaluation."
      );
    } finally {
      setEvalLoading(false);
    }
  };

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">HYBRID COLLABORATIVE FILTERING</span>
          <h2>Recommendation Analytics</h2>
          <p>
            Live serving telemetry, interaction signals, and leak-free offline
            ML ranking evaluation.
          </p>
        </div>
        <span className="account-badge">
          <BrainCircuit size={16} />
          Hybrid CF + Fallback
        </span>
      </div>

      {loading && <StatsGridSkeleton count={3} />}
      {error && <div className="form-message">{error}</div>}

      {!loading && !error && analytics && (
        <>
          <div className="info-grid" style={{ marginBottom: 22 }}>
            <StatCard
              icon={<Sparkles size={18} />}
              label="RECOMMENDATION REQUESTS"
              value={analytics.recommendation_usage.total_requests}
              subtitle="Logged API serving calls"
              tone="navy"
            />
            <StatCard
              label="ITEMS RECOMMENDED"
              value={analytics.recommendation_usage.total_items_recommended}
              subtitle="Across personalized & fallback"
              tone="green"
            />
            <StatCard
              label="INTERACTION SIGNALS"
              value={analytics.total_interactions}
              subtitle="Feeds user-item matrix"
              tone="navy"
            />
          </div>

          <div className="analytics-charts-grid">
            <div className="analytics-chart">
              <h3>Serving Breakdown by Strategy</h3>
              <p>Hybrid, User-CF, Item-CF, and cold-start fallback counts</p>
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.recommendation_usage.by_strategy}>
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
              <h3>Interaction Funnel Signals</h3>
              <p>Views, clicks, wishlist, cart, purchase, and rating events</p>
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.interaction_distribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#071B36" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="analytics-chart">
            <div className="section-heading" style={{ marginBottom: 14 }}>
              <div>
                <h3>Offline ML Evaluation Benchmark</h3>
                <p>
                  Temporal per-user holdout split comparing User-CF, Item-CF,
                  Hybrid, and Popularity baseline.
                </p>
              </div>
              <div className="heading-actions">
                <select
                  className="inline-select"
                  value={kValue}
                  onChange={(e) => setKValue(Number(e.target.value))}
                  aria-label="Evaluation cutoff K"
                >
                  <option value={3}>K = 3</option>
                  <option value={5}>K = 5</option>
                  <option value={10}>K = 10</option>
                </select>
                <button
                  type="button"
                  className="submit-button"
                  onClick={handleEvaluate}
                  disabled={evalLoading}
                >
                  {evalLoading
                    ? "Evaluating..."
                    : `Run Evaluation (K=${kValue})`}
                </button>
              </div>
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
