export function ProductGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="product-grid" aria-busy="true" aria-label="Loading products">
      {Array.from({ length: count }).map((_, idx) => (
        <div className="skeleton-card" key={idx}>
          <div className="skeleton-block skeleton-image" />
          <div className="skeleton-body">
            <div className="skeleton-block skeleton-line short" />
            <div className="skeleton-block skeleton-line" />
            <div className="skeleton-block skeleton-line medium" />
            <div className="skeleton-block skeleton-button" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function StatsGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="sr-kpi-grid" aria-busy="true">
      {Array.from({ length: count }).map((_, idx) => (
        <div className="skeleton-stat-card" key={idx}>
          <div className="skeleton-block skeleton-line short" />
          <div className="skeleton-block skeleton-line medium" />
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="orders-list" aria-busy="true">
      {Array.from({ length: rows }).map((_, idx) => (
        <div className="skeleton-row-card" key={idx}>
          <div className="skeleton-block skeleton-line short" />
          <div className="skeleton-block skeleton-line" />
          <div className="skeleton-block skeleton-line medium" />
        </div>
      ))}
    </div>
  );
}
