import type { Product } from "../types";

export type AssistantIntent =
  | "recommendations"
  | "best_rated"
  | "popular"
  | "discounts"
  | "product_info"
  | "category_search"
  | "budget_search"
  | "product_search";

export interface ParsedAssistantQuery {
  rawQuery: string;
  intent: AssistantIntent;
  keywords: string[];
  searchTerm: string;
  minPrice: number | null;
  maxPrice: number | null;
  discountOnly: boolean;
  inStockOnly: boolean;
  sortBy: "popularity" | "rating" | "price_asc" | "price_desc" | "newest";
}

export interface CatalogMatchResult {
  products: Product[];
  totalMatches: number;
  matchedCategory: string | null;
  usedFuzzyMatch: boolean;
  suggestedCategories: string[];
  suggestedKeywords: string[];
}

const STOPWORDS = new Set([
  "a",
  "about",
  "all",
  "also",
  "am",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "available",
  "availability",
  "be",
  "been",
  "below",
  "best",
  "better",
  "between",
  "bought",
  "budget",
  "but",
  "buy",
  "by",
  "can",
  "categories",
  "category",
  "cheap",
  "cheaper",
  "cheapest",
  "check",
  "clearance",
  "cost",
  "could",
  "currently",
  "deal",
  "deals",
  "describe",
  "detail",
  "details",
  "did",
  "discount",
  "discounted",
  "discounts",
  "do",
  "does",
  "expensive",
  "find",
  "for",
  "from",
  "get",
  "give",
  "good",
  "great",
  "greater",
  "has",
  "have",
  "help",
  "high",
  "highest",
  "hot",
  "how",
  "i",
  "in",
  "info",
  "information",
  "inr",
  "is",
  "item",
  "items",
  "just",
  "less",
  "like",
  "list",
  "look",
  "looking",
  "low",
  "lowest",
  "max",
  "maximum",
  "me",
  "min",
  "minimum",
  "more",
  "most",
  "much",
  "my",
  "need",
  "nice",
  "now",
  "of",
  "off",
  "offer",
  "offers",
  "on",
  "one",
  "or",
  "our",
  "out",
  "over",
  "personal",
  "personalised",
  "personalized",
  "pick",
  "picks",
  "please",
  "pls",
  "popular",
  "price",
  "priced",
  "prices",
  "product",
  "products",
  "promo",
  "quality",
  "range",
  "rated",
  "rating",
  "ratings",
  "recommend",
  "recommendation",
  "recommendations",
  "recommended",
  "review",
  "reviews",
  "right",
  "rs",
  "rupee",
  "rupees",
  "sale",
  "search",
  "selling",
  "should",
  "show",
  "some",
  "something",
  "spec",
  "specs",
  "specification",
  "specifications",
  "stock",
  "suggest",
  "suggestion",
  "suggestions",
  "tailored",
  "tell",
  "than",
  "that",
  "the",
  "there",
  "these",
  "thing",
  "things",
  "this",
  "those",
  "to",
  "top",
  "trending",
  "under",
  "up",
  "upto",
  "us",
  "very",
  "want",
  "was",
  "were",
  "what",
  "whats",
  "which",
  "who",
  "with",
  "within",
  "without",
  "worth",
  "would",
  "you",
  "your",
  "affordable",
  "above",
  "actually",
  "after",
  "around",
  "below",
  "costliest",
  "inexpensive",
  "starting",
]);

const KEYWORD_SYNONYMS: Record<string, string[]> = {
  headphone: ["headphone", "earphone", "earbud", "headset"],
  headset: ["headset", "headphone"],
  earphone: ["earphone", "earbud", "neckband", "headphone"],
  earbud: ["earbud", "airpods", "earphone", "wireless"],
  mobile: ["mobile", "phone", "smartphone", "iphone", "samsung", "oppo"],
  phone: ["phone", "mobile", "smartphone", "iphone"],
  smartphone: ["smartphone", "phone", "mobile"],
  laptop: ["laptop", "notebook", "macbook"],
  watch: ["watch", "smartwatch", "band"],
  smartwatch: ["smartwatch", "smart watch", "watch"],
  tv: ["tv", "television", "smart tv"],
  speaker: ["speaker", "soundbar"],
  shoe: ["shoe", "sneaker", "footwear"],
  tshirt: ["t-shirt", "tshirt", "shirt"],
  bag: ["bag", "backpack", "tote"],
  perfume: ["perfume", "fragrance", "scent"],
  makeup: ["makeup", "lipstick", "cosmetic", "beauty"],
  camera: ["camera", "mirrorless", "dslr"],
  tablet: ["tablet", "ipad", "tab"],
  shirt: ["shirt", "t-shirt"],
  jeans: ["jeans", "denim", "trousers"],
  jacket: ["jacket", "coat", "hoodie"],
  fitness: ["fitness", "gym", "workout", "band"],
};

const SPELLING_FIXES: Record<string, string> = {
  hedphone: "headphone",
  hedphones: "headphones",
  headfone: "headphone",
  headfones: "headphones",
  headphn: "headphone",
  earfone: "earphone",
  earfones: "earphones",
  earbd: "earbud",
  earbds: "earbuds",
  airpod: "airpods",
  moble: "mobile",
  moblie: "mobile",
  mobils: "mobiles",
  phn: "phone",
  phne: "phone",
  smrtphone: "smartphone",
  smarthone: "smartphone",
  laptob: "laptop",
  laptp: "laptop",
  laptpos: "laptops",
  whatch: "watch",
  watche: "watch",
  wacth: "watch",
  smartwach: "smartwatch",
  speeker: "speaker",
  speker: "speaker",
  camra: "camera",
  camara: "camera",
  blutooth: "bluetooth",
  bluethooth: "bluetooth",
  wireles: "wireless",
  perfum: "perfume",
  shose: "shoe",
  shooes: "shoes",
  sneekers: "sneakers",
  tshrt: "tshirt",
  electornics: "electronics",
  electroncs: "electronics",
  accesories: "accessories",
  accessries: "accessories",
  fashon: "fashion",
  beuty: "beauty",
  lipstik: "lipstick",
  tablt: "tablet",
  kichen: "kitchen",
  fitnes: "fitness",
  clothe: "clothing",
  cloths: "clothing",
};

function parsePriceNumber(rawValue: string): number | null {
  const cleaned = rawValue.replace(/,/g, "").trim().toLowerCase();
  if (!cleaned) return null;
  const hasK = cleaned.endsWith("k");
  const numPart = hasK ? cleaned.slice(0, -1) : cleaned;
  const parsed = Number.parseFloat(numPart);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(hasK ? parsed * 1000 : parsed);
}

export function singularizeToken(token: string): string {
  const word = token.toLowerCase();
  if (word.length <= 3) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (
    word.endsWith("ches") ||
    word.endsWith("shes") ||
    word.endsWith("xes") ||
    word.endsWith("zes") ||
    word.endsWith("sses")
  ) {
    return word.slice(0, -2);
  }
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) {
    return word.slice(0, -1);
  }
  return word;
}

function normalizeToken(raw: string): string {
  const lower = raw.toLowerCase().trim();
  const fixed = SPELLING_FIXES[lower] ?? lower;
  return singularizeToken(fixed);
}

function extractPriceConstraints(text: string): {
  minPrice: number | null;
  maxPrice: number | null;
  residual: string;
} {
  let residual = text;
  let minPrice: number | null = null;
  let maxPrice: number | null = null;

  const amount = String.raw`(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?k?)`;

  const rangeRegex = new RegExp(
    String.raw`\b(?:between|from)\s+${amount}\s+(?:and|to|-)\s+${amount}`,
    "gi"
  );
  residual = residual.replace(rangeRegex, (_, a: string, b: string) => {
    const low = parsePriceNumber(a);
    const high = parsePriceNumber(b);
    if (low !== null && high !== null) {
      minPrice = Math.min(low, high);
      maxPrice = Math.max(low, high);
    }
    return " ";
  });

  const maxRegex = new RegExp(
    String.raw`\b(?:under|below|less\s+than|within|up\s*to|upto|max|maximum|budget(?:\s+of)?|cheaper\s+than|not\s+more\s+than)\s+${amount}`,
    "gi"
  );
  residual = residual.replace(maxRegex, (_, a: string) => {
    const val = parsePriceNumber(a);
    if (val !== null) maxPrice = val;
    return " ";
  });

  const minRegex = new RegExp(
    String.raw`\b(?:above|over|more\s+than|greater\s+than|at\s+least|starting(?:\s+from)?|min|minimum)\s+${amount}`,
    "gi"
  );
  residual = residual.replace(minRegex, (_, a: string) => {
    const val = parsePriceNumber(a);
    if (val !== null) minPrice = val;
    return " ";
  });

  return { minPrice, maxPrice, residual };
}

export function parseAssistantQuery(rawQuery: string): ParsedAssistantQuery {
  const trimmed = rawQuery.trim();
  const lower = trimmed.toLowerCase();

  const { minPrice, maxPrice, residual } = extractPriceConstraints(lower);
  const hasPriceFilter = minPrice !== null || maxPrice !== null;

  const discountOnly =
    /\b(discount|discounted|discounts|offer|offers|deal|deals|sale|on sale|promo|clearance)\b/.test(
      lower
    ) || /\b\d+\s*%\s*off\b/.test(lower);

  const inStockOnly = /\b(in stock|available|availability)\b/.test(lower);

  const wantsRecommendations =
    /\b(recommend|recommendation|recommendations|for me|personal|personalized|personalised|suggest something|what should i buy|my picks|pick for me|picks for me|tailored)\b/.test(
      lower
    );

  const wantsBestRated =
    /\b(top rated|highest rated|best rated|best review|best reviews|highest rating)\b/.test(
      lower
    ) ||
    /\brated\b/.test(lower);

  const wantsPopular =
    /\b(popular|trending|bestseller|best seller|best selling|most bought)\b/.test(
      lower
    );

  const wantsProductInfo =
    /\b(how (?:is|was|are|were)|tell me about|info(?:rmation)? (?:on|about)|details? (?:of|about)|reviews? (?:of|for|on)|ratings? (?:of|for|on)|price of|how much (?:is|does|are)|what about|specs? (?:of|for)|specifications? (?:of|for)|describe|is .+ good)\b/.test(
      lower
    );

  let sortBy: ParsedAssistantQuery["sortBy"] = "popularity";
  if (/\b(cheap|cheapest|lowest price|low price|affordable|inexpensive)\b/.test(lower)) {
    sortBy = "price_asc";
  } else if (/\b(expensive|highest price|costliest|premium|luxury)\b/.test(lower)) {
    sortBy = "price_desc";
  } else if (wantsBestRated || /\b(best|top|good|great)\b/.test(lower)) {
    sortBy = "rating";
  } else if (wantsPopular) {
    sortBy = "popularity";
  }

  const normalizedResidual = residual
    .replace(/t-shirt/gi, "tshirt")
    .replace(/[^a-z0-9\s]/g, " ");

  const rawTokens = normalizedResidual.split(/\s+/).filter(Boolean);
  const keywords: string[] = [];
  const seen = new Set<string>();

  for (const raw of rawTokens) {
    if (STOPWORDS.has(raw)) continue;
    if (/^\d+$/.test(raw) && raw.length >= 3) {
      // Avoid stray bare price fragments unless part of a known model name
      continue;
    }
    const fixedRaw = SPELLING_FIXES[raw] ?? raw;
    if (STOPWORDS.has(fixedRaw)) continue;
    const normalized = singularizeToken(fixedRaw);
    if (!normalized || normalized.length < 2 || STOPWORDS.has(normalized)) {
      continue;
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      keywords.push(normalized);
    }
  }

  const hasKeywords = keywords.length > 0;
  let intent: AssistantIntent = "product_search";

  if (wantsRecommendations && !hasKeywords && !hasPriceFilter && !discountOnly) {
    intent = "recommendations";
  } else if (wantsProductInfo && hasKeywords) {
    intent = "product_info";
  } else if (discountOnly && !hasKeywords && !hasPriceFilter) {
    intent = "discounts";
  } else if (wantsBestRated && !hasKeywords && !hasPriceFilter) {
    intent = "best_rated";
  } else if (wantsPopular && !hasKeywords && !hasPriceFilter) {
    intent = "popular";
  } else if (hasPriceFilter) {
    intent = "budget_search";
  } else if (wantsRecommendations && !hasKeywords) {
    intent = "recommendations";
  } else {
    intent = "product_search";
  }

  return {
    rawQuery: trimmed,
    intent,
    keywords,
    searchTerm: keywords.join(" "),
    minPrice,
    maxPrice,
    discountOnly,
    inStockOnly,
    sortBy,
  };
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) {
      prev[j] = curr[j];
    }
  }
  return prev[b.length];
}

function tokenMatchesText(token: string, haystack: string): boolean {
  if (haystack.includes(token)) return true;
  const synonyms = KEYWORD_SYNONYMS[token];
  if (synonyms) {
    return synonyms.some((syn) => haystack.includes(syn));
  }
  return false;
}

function fuzzyTokenMatchesWords(token: string, words: string[]): boolean {
  if (token.length < 4) return false;
  const maxDist = token.length >= 7 ? 2 : 1;
  return words.some((word) => {
    if (Math.abs(word.length - token.length) > maxDist) return false;
    return levenshtein(token, word) <= maxDist;
  });
}

function productSearchText(product: Product): string {
  return [product.name, product.brand ?? "", product.category, product.description]
    .join(" ")
    .toLowerCase();
}

function productWords(product: Product): string[] {
  return productSearchText(product)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .map(normalizeToken);
}

function detectMatchingCategory(
  keywords: string[],
  categories: string[]
): string | null {
  if (keywords.length === 0) return null;
  const joined = keywords.join(" ");

  for (const category of categories) {
    const catLower = category.toLowerCase();
    const catSingular = catLower
      .split(/\s+/)
      .map((w) => normalizeToken(w.replace(/[^a-z0-9]/g, "")))
      .filter(Boolean)
      .join(" ");

    if (catLower === joined || catSingular === joined) {
      return category;
    }
  }

  for (const category of categories) {
    const catWords = category
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3)
      .map(normalizeToken);

    if (keywords.every((kw) => catWords.some((cw) => cw === kw || cw.includes(kw)))) {
      return category;
    }
  }

  return null;
}

function sortProducts(
  items: Product[],
  parsed: ParsedAssistantQuery
): Product[] {
  const sorted = [...items];
  sorted.sort((a, b) => {
    if (parsed.discountOnly && parsed.sortBy === "popularity") {
      const discDiff =
        (b.discount_percentage ?? 0) - (a.discount_percentage ?? 0);
      if (discDiff !== 0) return discDiff;
    }
    if (parsed.sortBy === "price_asc") {
      return Number(a.price) - Number(b.price);
    }
    if (parsed.sortBy === "price_desc") {
      return Number(b.price) - Number(a.price);
    }
    if (parsed.sortBy === "rating") {
      const rA = a.average_rating ?? -1;
      const rB = b.average_rating ?? -1;
      if (rB !== rA) return rB - rA;
      return (b.interaction_count ?? 0) - (a.interaction_count ?? 0);
    }
    return (b.interaction_count ?? 0) - (a.interaction_count ?? 0);
  });
  return sorted;
}

function buildSuggestions(
  products: Product[],
  categories: string[],
  keywords: string[]
): { suggestedCategories: string[]; suggestedKeywords: string[] } {
  const suggestedCategories: string[] = [];
  const catSet = new Set<string>();

  for (const category of categories) {
    const catLower = category.toLowerCase();
    const isRelated = keywords.some(
      (kw) =>
        catLower.includes(kw) ||
        catLower
          .split(/\s+/)
          .some((cw) => cw.length >= 4 && levenshtein(kw, cw) <= 2)
    );
    if (isRelated && !catSet.has(category)) {
      catSet.add(category);
      suggestedCategories.push(category);
    }
  }

  if (suggestedCategories.length === 0) {
    for (const category of categories.slice(0, 4)) {
      suggestedCategories.push(category);
    }
  }

  const keywordCounts = new Map<string, number>();
  for (const product of products) {
    const words = product.name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
    for (const word of new Set(words)) {
      keywordCounts.set(word, (keywordCounts.get(word) ?? 0) + 1);
    }
  }

  const ranked = Array.from(keywordCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => word);

  const fuzzyKeywords = ranked
    .filter((word) =>
      keywords.some((kw) => kw.length >= 3 && levenshtein(kw, word) <= 2)
    )
    .slice(0, 4);

  const suggestedKeywords =
    fuzzyKeywords.length > 0 ? fuzzyKeywords : ranked.slice(0, 4);

  return {
    suggestedCategories: suggestedCategories.slice(0, 4),
    suggestedKeywords,
  };
}

export function matchProductsFromCatalog(
  allProducts: Product[],
  categories: string[],
  parsed: ParsedAssistantQuery,
  limit = 4
): CatalogMatchResult {
  const activeProducts = allProducts.filter((p) => p.is_active);
  const matchedCategory = detectMatchingCategory(parsed.keywords, categories);

  const passesFilters = (product: Product): boolean => {
    const price = Number(product.price);
    if (parsed.minPrice !== null && price < parsed.minPrice) return false;
    if (parsed.maxPrice !== null && price > parsed.maxPrice) return false;
    if (parsed.discountOnly && (product.discount_percentage ?? 0) <= 0) {
      return false;
    }
    if (parsed.inStockOnly && product.stock <= 0) return false;
    return true;
  };

  let pool = activeProducts.filter(passesFilters);
  let usedFuzzyMatch = false;

  if (matchedCategory && parsed.keywords.length > 0) {
    const inCategory = pool.filter((p) => p.category === matchedCategory);
    if (inCategory.length > 0) {
      const sorted = sortProducts(inCategory, parsed);
      return {
        products: sorted.slice(0, limit),
        totalMatches: sorted.length,
        matchedCategory,
        usedFuzzyMatch: false,
        suggestedCategories: [],
        suggestedKeywords: [],
      };
    }
  }

  if (parsed.keywords.length > 0) {
    // 1. Strict match: every keyword matches (directly or via synonym)
    const strictMatches = pool.filter((p) => {
      const text = productSearchText(p);
      return parsed.keywords.every((kw) => tokenMatchesText(kw, text));
    });

    if (strictMatches.length > 0) {
      pool = strictMatches;
    } else {
      // 2. Partial match when multiple keywords exist
      const scoredPartial =
        parsed.keywords.length > 1
          ? pool
              .map((p) => {
                const text = productSearchText(p);
                const hits = parsed.keywords.filter((kw) =>
                  tokenMatchesText(kw, text)
                ).length;
                return { product: p, hits };
              })
              .filter((entry) => entry.hits > 0)
              .sort((a, b) => b.hits - a.hits)
          : [];

      if (scoredPartial.length > 0) {
        const bestHits = scoredPartial[0].hits;
        pool = scoredPartial
          .filter((e) => e.hits === bestHits)
          .map((e) => e.product);
      } else {
        // 3. Typo / spelling-variation fallback using edit distance
        const fuzzyMatches = pool.filter((p) => {
          const words = productWords(p);
          return parsed.keywords.every(
            (kw) =>
              tokenMatchesText(kw, productSearchText(p)) ||
              fuzzyTokenMatchesWords(kw, words)
          );
        });
        if (fuzzyMatches.length > 0) {
          pool = fuzzyMatches;
          usedFuzzyMatch = true;
        } else {
          pool = [];
        }
      }
    }
  }

  const sorted = sortProducts(pool, parsed);
  if (sorted.length === 0) {
    const { suggestedCategories, suggestedKeywords } = buildSuggestions(
      activeProducts,
      categories,
      parsed.keywords
    );
    return {
      products: [],
      totalMatches: 0,
      matchedCategory,
      usedFuzzyMatch: false,
      suggestedCategories,
      suggestedKeywords,
    };
  }

  return {
    products: sorted.slice(0, limit),
    totalMatches: sorted.length,
    matchedCategory,
    usedFuzzyMatch,
    suggestedCategories: [],
    suggestedKeywords: [],
  };
}

export function formatPriceINR(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function formatProductInfoSummary(product: Product): string {
  const parts: string[] = [];
  parts.push(`${product.name} (${product.category})`);
  parts.push(`Price: ${formatPriceINR(Number(product.price))}`);
  if ((product.discount_percentage ?? 0) > 0) {
    parts.push(`${product.discount_percentage}% off`);
  }
  if (product.average_rating !== null && product.average_rating !== undefined) {
    const revCount = product.review_count ?? 0;
    parts.push(
      `Rating: ${product.average_rating.toFixed(1)}/5 (${revCount} review${revCount === 1 ? "" : "s"})`
    );
  } else {
    parts.push("No customer ratings yet");
  }
  if (product.stock <= 0) {
    parts.push("Out of stock");
  } else if (product.stock <= 5) {
    parts.push(`Low stock (${product.stock} left)`);
  } else {
    parts.push(`In stock (${product.stock} available)`);
  }
  return parts.join(" • ");
}
