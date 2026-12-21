import {
  Bot,
  ClipboardList,
  GitCompareArrows,
  HelpCircle,
  Heart,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AppPage } from "./Sidebar";

interface HelpViewProps {
  onNavigate: (page: AppPage) => void;
}

const HELP_TOPICS: Array<{
  title: string;
  description: string;
  icon: typeof Sparkles;
  target: AppPage;
  cta: string;
}> = [
  {
    title: "AI-Powered Recommendations",
    description:
      "SmartReco AI blends User-Based CF, Item-Based CF, and popularity fallback for new shoppers. Switch strategies and similarity metrics anytime.",
    icon: Sparkles,
    target: "Recommendations",
    cta: "Explore recommendations",
  },
  {
    title: "Side-by-Side Product Comparison",
    description:
      "Click the compare button on up to 4 products to inspect prices, MRP, discounts, ratings, stock status, and specification differences.",
    icon: GitCompareArrows,
    target: "Compare",
    cta: "Open comparison",
  },
  {
    title: "Wishlist & Cart Management",
    description:
      "Save favorites to your wishlist and move them directly to your cart. Cart automatically checks real-time inventory before checkout.",
    icon: Heart,
    target: "Wishlist",
    cta: "View wishlist",
  },
  {
    title: "Orders & Checkout",
    description:
      "Track order statuses from placement through delivery, inspect payment receipts, cancel eligible pending orders, and reorder in one click.",
    icon: ClipboardList,
    target: "Orders",
    cta: "Go to orders",
  },
  {
    title: "AI Shopping Assistant",
    description:
      "Use natural keywords or quick prompts to search the live product catalogue, uncover discounted items, and review tailored recommendations.",
    icon: Bot,
    target: "AIAssistant",
    cta: "Launch assistant",
  },
  {
    title: "Account & Security",
    description:
      "Your session uses encrypted JWT bearer tokens. For password resets on the local desktop build, contact your SmartReco AI administrator.",
    icon: ShieldCheck,
    target: "Profile",
    cta: "View profile",
  },
];

export function HelpView({ onNavigate }: HelpViewProps) {
  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">SUPPORT &amp; GUIDE</span>
          <h2>
            <HelpCircle
              size={18}
              style={{ verticalAlign: "text-bottom", marginRight: 6 }}
            />
            Help Center
          </h2>
          <p>
            Learn how to get the most from SmartReco AI on desktop and web.
          </p>
        </div>
      </div>

      <div className="sr-help-grid">
        {HELP_TOPICS.map((topic) => {
          const Icon = topic.icon;
          return (
            <article key={topic.title} className="sr-help-card">
              <span className="info-icon">
                <Icon size={18} />
              </span>
              <h3>{topic.title}</h3>
              <p>{topic.description}</p>
              <button
                type="button"
                className="product-cancel-button"
                onClick={() => onNavigate(topic.target)}
              >
                {topic.cta}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
