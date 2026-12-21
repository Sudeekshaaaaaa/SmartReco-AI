import type { ReactNode } from "react";

interface StatCardProps {
  icon?: ReactNode;
  label: string;
  value: string | number;
  subtitle?: string;
  tone?: "navy" | "green" | "warning" | "error";
}

export function StatCard({
  icon,
  label,
  value,
  subtitle,
  tone = "green",
}: StatCardProps) {
  return (
    <article className={`info-card sr-stat-card sr-stat-${tone}`}>
      {icon && <span className="info-icon">{icon}</span>}
      <span className="info-label">{label}</span>
      <strong>{value}</strong>
      {subtitle && <small className="sr-stat-subtitle">{subtitle}</small>}
    </article>
  );
}
