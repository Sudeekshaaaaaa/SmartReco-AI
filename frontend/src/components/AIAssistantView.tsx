import { useState } from "react";
import {
  Bot,
  Heart,
  Send,
  ShoppingCart,
  Sparkles,
  Tag,
  TrendingUp,
} from "lucide-react";
import { getPaginatedCatalog } from "../services/productService";
import { getRecommendations } from "../services/recommendationService";
import type { Product } from "../types";
import {
  formatPriceINR,
  formatProductInfoSummary,
  matchProductsFromCatalog,
  parseAssistantQuery,
  type ParsedAssistantQuery,
} from "../utils/assistantQueryParser";
import { getOriginalPrice } from "../utils/pricing";
import { ProductImage } from "./ProductImage";

interface AssistantMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
  products?: Product[];
}

interface AIAssistantViewProps {
  firstName: string;
  wishlistIds: Set<number>;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
}

const QUICK_PROMPTS = [
  { label: "Personalized picks", query: "Show my personalized recommendations" },
  { label: "Best discounts", query: "Show top discounted offers" },
  { label: "Top rated", query: "Find highest rated products" },
  { label: "Popular items", query: "Show popular products right now" },
];

const MAX_CATALOG_PAGES = 5;

function describeActiveFilters(parsed: ParsedAssistantQuery): string {
  const parts: string[] = [];
  if (parsed.minPrice !== null && parsed.maxPrice !== null) {
    parts.push(
      `between ${formatPriceINR(parsed.minPrice)} and ${formatPriceINR(parsed.maxPrice)}`
    );
  } else if (parsed.maxPrice !== null) {
    parts.push(`under ${formatPriceINR(parsed.maxPrice)}`);
  } else if (parsed.minPrice !== null) {
    parts.push(`above ${formatPriceINR(parsed.minPrice)}`);
  }
  if (parsed.discountOnly) {
    parts.push("with active discounts");
  }
  if (parsed.inStockOnly) {
    parts.push("in stock");
  }
  return parts.join(" ");
}

async function fetchActiveCatalogPool(parsed: ParsedAssistantQuery): Promise<{
  items: Product[];
  categories: string[];
}> {
  const firstPage = await getPaginatedCatalog({
    sort_by: parsed.sortBy,
    in_stock_only: parsed.inStockOnly || undefined,
    page: 1,
    page_size: 100,
  });
  const items = [...firstPage.items];
  const pagesToFetch = Math.min(firstPage.total_pages, MAX_CATALOG_PAGES);
  if (pagesToFetch > 1) {
    const rest = await Promise.all(
      Array.from({ length: pagesToFetch - 1 }, (_, idx) =>
        getPaginatedCatalog({
          sort_by: parsed.sortBy,
          in_stock_only: parsed.inStockOnly || undefined,
          page: idx + 2,
          page_size: 100,
        })
      )
    );
    for (const page of rest) {
      items.push(...page.items);
    }
  }
  return { items, categories: firstPage.categories };
}

export function AIAssistantView({
  firstName,
  wishlistIds,
  onSelectProduct,
  onAddToCart,
  onToggleWishlist,
}: AIAssistantViewProps) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: `Hi ${firstName}! I'm your SmartReco AI Shopping Assistant. Ask me for personalized recommendations, top discounts, or search any product or category from the live store catalogue.`,
    },
  ]);

  const runQuery = async (rawQuery: string) => {
    const query = rawQuery.trim();
    if (!query || loading) return;

    const userMsg: AssistantMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      text: query,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    const parsed = parseAssistantQuery(query);
    try {
      let text = "";
      let products: Product[] = [];

      if (parsed.intent === "recommendations") {
        const recs = await getRecommendations(4, "hybrid", "cosine");
        products = recs.map((r) => r.product).filter((p) => p.is_active);
        text =
          products.length > 0
            ? `Here are ${products.length} products selected by the Hybrid Collaborative Filtering engine:`
            : "No personalized recommendations are available yet. Try browsing a few products first.";
      } else if (parsed.intent === "discounts") {
        const { items } = await fetchActiveCatalogPool(parsed);
        products = items
          .filter((p) => (p.discount_percentage ?? 0) > 0 && p.is_active)
          .sort(
            (a, b) => (b.discount_percentage ?? 0) - (a.discount_percentage ?? 0)
          )
          .slice(0, 4);
        text =
          products.length > 0
            ? "Here are the highest live catalogue discounts available right now:"
            : "There are currently no discounted products in the catalogue.";
      } else if (parsed.intent === "best_rated") {
        const res = await getPaginatedCatalog({
          sort_by: "rating",
          page: 1,
          page_size: 4,
        });
        products = res.items.filter((p) => p.is_active);
        text =
          products.length > 0
            ? "Here are the top catalogue items ordered by customer rating:"
            : "No active rated products are available right now.";
      } else if (parsed.intent === "popular") {
        const res = await getPaginatedCatalog({
          sort_by: "popularity",
          page: 1,
          page_size: 4,
        });
        products = res.items.filter((p) => p.is_active);
        text =
          products.length > 0
            ? "Here are the most popular items currently in SmartReco AI:"
            : "No active products are available right now.";
      } else {
        const { items, categories } = await fetchActiveCatalogPool(parsed);
        const match = matchProductsFromCatalog(items, categories, parsed, 4);
        products = match.products;

        const filterText = describeActiveFilters(parsed);
        const subject =
          match.matchedCategory ??
          (parsed.searchTerm || "products");

        if (products.length > 0) {
          if (parsed.intent === "product_info") {
            const top = products[0];
            text = `Here's what we have in the live catalogue for "${parsed.searchTerm || query}" — ${formatProductInfoSummary(top)}.${
              match.totalMatches > 1
                ? ` I found ${match.totalMatches} matching active products in total.`
                : ""
            }`;
          } else {
            const prefix = match.usedFuzzyMatch
              ? `I matched closest results for "${subject}"`
              : `I found ${match.totalMatches} active item${match.totalMatches === 1 ? "" : "s"} for "${subject}"`;
            const withFilters = filterText ? ` ${filterText}` : "";
            text = `${prefix}${withFilters}. Here are the top results:`;
          }
        } else {
          const suggestions: string[] = [];
          if (match.suggestedCategories.length > 0) {
            suggestions.push(
              `categories like ${match.suggestedCategories.join(", ")}`
            );
          }
          if (match.suggestedKeywords.length > 0) {
            suggestions.push(
              `keywords like ${match.suggestedKeywords.join(", ")}`
            );
          }
          const withFilters = filterText ? ` ${filterText}` : "";
          const suggestionText =
            suggestions.length > 0
              ? ` You can try ${suggestions.join(" or ")}.`
              : " Try another keyword or tap a quick suggestion below.";
          text = `I couldn't find active products matching "${parsed.searchTerm || query}"${withFilters}.${suggestionText}`;
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `asst-${Date.now()}`,
          role: "assistant",
          text,
          products,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text:
            err instanceof Error
              ? `Unable to reach the catalog service: ${err.message}`
              : "Something went wrong while fetching live store results.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="catalogue-section sr-assistant-shell">
      <div className="section-heading">
        <div>
          <span className="eyebrow">LIVE CATALOG &amp; RECOMMENDATION GUIDE</span>
          <h2>
            <Bot
              size={19}
              style={{ verticalAlign: "text-bottom", marginRight: 6 }}
            />
            AI Shopping Assistant
          </h2>
          <p>
            Powered directly by SmartReco AI&apos;s recommendation engine and
            live SQLite product catalogue.
          </p>
        </div>
        <span className="account-badge">
          <Sparkles size={15} />
          Live Backend Search
        </span>
      </div>

      <div className="sr-assistant-prompts">
        {QUICK_PROMPTS.map((item) => (
          <button
            key={item.label}
            type="button"
            className="sr-prompt-chip"
            disabled={loading}
            onClick={() => runQuery(item.query)}
          >
            {item.label === "Best discounts" ? (
              <Tag size={13} />
            ) : item.label === "Popular items" ? (
              <TrendingUp size={13} />
            ) : (
              <Sparkles size={13} />
            )}
            {item.label}
          </button>
        ))}
      </div>

      <div className="sr-chat-stream" role="log" aria-live="polite">
        {messages.map((msg) => (
          <div key={msg.id} className={`sr-chat-msg ${msg.role}`}>
            {msg.role === "assistant" && (
              <span className="sr-chat-avatar" aria-hidden="true">
                <Bot size={16} />
              </span>
            )}
            <div className="sr-chat-bubble-wrap">
              <div className="sr-chat-bubble">{msg.text}</div>

              {msg.products && msg.products.length > 0 && (
                <div className="sr-chat-products">
                  {msg.products.map((product) => {
                    const inWishlist = wishlistIds.has(product.id);
                    const discount = product.discount_percentage ?? 0;
                    const originalPrice = getOriginalPrice(
                      product.price,
                      discount
                    );

                    return (
                      <article
                        className="sr-chat-product-card"
                        key={product.id}
                      >
                        <div
                          className="sr-chat-prod-thumb product-clickable"
                          onClick={() => onSelectProduct(product)}
                        >
                          <ProductImage
                            src={product.image_url}
                            alt={product.name}
                            fallbackSize={28}
                          />
                        </div>
                        <div className="sr-chat-prod-body">
                          <span className="product-category">
                            {product.category}
                          </span>
                          <strong
                            className="product-clickable"
                            onClick={() => onSelectProduct(product)}
                          >
                            {product.name}
                          </strong>
                          <div className="price-stack">
                            <strong>
                              ₹{Number(product.price).toLocaleString("en-IN")}
                            </strong>
                            {originalPrice !== null && (
                              <span className="original-price">
                                ₹{originalPrice.toLocaleString("en-IN")}
                              </span>
                            )}
                          </div>
                          <div className="product-actions">
                            <button
                              type="button"
                              className="product-edit-button sr-btn-flex"
                              disabled={product.stock <= 0}
                              onClick={() => onAddToCart(product)}
                            >
                              <ShoppingCart size={13} />
                              {product.stock > 0 ? "Add" : "Out"}
                            </button>
                            <button
                              type="button"
                              className={`product-cancel-button ${
                                inWishlist ? "wishlist-active" : ""
                              }`}
                              onClick={() => onToggleWishlist(product)}
                              aria-label={`Toggle wishlist for ${product.name}`}
                            >
                              <Heart
                                size={13}
                                fill={inWishlist ? "currentColor" : "none"}
                              />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="sr-chat-msg assistant">
            <span className="sr-chat-avatar" aria-hidden="true">
              <Bot size={16} />
            </span>
            <div className="sr-chat-bubble muted">
              Searching live recommendations &amp; catalogue...
            </div>
          </div>
        )}
      </div>

      <form
        className="sr-chat-composer"
        onSubmit={(e) => {
          e.preventDefault();
          runQuery(input);
        }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about headphones, laptops, top discounts, or recommendations..."
          aria-label="Ask AI Shopping Assistant"
        />
        <button
          type="submit"
          className="submit-button"
          disabled={loading || !input.trim()}
        >
          <Send size={15} />
          Send
        </button>
      </form>
    </section>
  );
}
