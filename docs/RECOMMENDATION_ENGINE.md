# Recommendation Engine & Evaluation — SmartReco AI

## 1. Data Preprocessing & User-Item Matrix (`backend/ml/matrix_builder.py`)

- **Eligible training records**: Only active customers (`role == "customer"`, `is_active == True`) interacting with active products (`is_active == True`). Administrator accounts and deactivated products are excluded.
- **Implicit event weights**:
  - `view`: $1.0$
  - `click`: $2.0$
  - `wishlist`: $3.0$
  - `cart`: $4.0$
  - `purchase`: $5.0$
- **Exponential time decay** (with half-life $H = 30.0$ days relative to reference timestamp $t_{\text{ref}}$):
  $$w_{\text{decay}}(t) = 0.5^{\max(0,\, t_{\text{ref}} - t) / H}$$
- **Spam-damped implicit aggregation** per $(u, i, \text{type})$:
  $$s_{u,i,\text{type}} = \min\!\left(2\,w_{\text{type}},\; \sum_{e \in E_{u,i,\text{type}}} w_{\text{type}} \cdot w_{\text{decay}}(t_e)\right)$$
- **Explicit ratings** (`reviews` and `rating` interactions in $[1, 5]$): Uses the latest rating $r_{u,i}^{\text{latest}}$ without summing duplicates:
  $$R_{u,i} = \sum_{\text{type}} s_{u,i,\text{type}} + r_{u,i}^{\text{latest}}$$

---

## 2. Collaborative Filtering Algorithms

### A. User-Based Collaborative Filtering (`backend/ml/user_cf.py`)
- **Cosine Similarity**:
  $$\text{sim}_{\cos}(u, v) = \frac{\mathbf{R}_u \cdot \mathbf{R}_v}{\|\mathbf{R}_u\|_2 \, \|\mathbf{R}_v\|_2}$$
- **Pearson Correlation (over non-zero / interacted items only)**:
  Let $I_u = \{i \mid R_{u,i} > 0\}$ and $\bar{r}_u = \frac{1}{|I_u|} \sum_{i \in I_u} R_{u,i}$. Each interacted entry is mean-centered without letting un-interacted zeros bias $\bar{r}_u$:
  $$\tilde{R}_{u,i} = \begin{cases} R_{u,i} - \bar{r}_u & \text{if } R_{u,i} > 0 \\ 0 & \text{otherwise} \end{cases}$$
  $$\text{sim}_{\text{Pearson}}(u, v) = \frac{\tilde{\mathbf{R}}_u \cdot \tilde{\mathbf{R}}_v}{\|\tilde{\mathbf{R}}_u\|_2 \, \|\tilde{\mathbf{R}}_v\|_2}$$
  Zero-variance users ($\|\tilde{\mathbf{R}}_u\|_2 = 0$) receive similarity $0.0$ with `NaN` protection.
- **Score Prediction** for unseen active products ($i \notin I_u$):
  $$\hat{r}^{\text{user}}(u, i) = \frac{\sum_{v \in N^+(u)} \text{sim}(u, v) \cdot R_{v,i}}{\sum_{v \in N^+(u)} |\text{sim}(u, v)|}, \quad N^+(u) = \{v \neq u \mid \text{sim}(u, v) > 0,\; R_{v,i} > 0\}$$

### B. Item-Based Collaborative Filtering (`backend/ml/item_cf.py`)
- **Item-Item Cosine Similarity** over the transposed matrix $\mathbf{R}^\top$:
  $$\text{sim}_{\text{item}}(i, j) = \frac{\mathbf{R}_{:,i} \cdot \mathbf{R}_{:,j}}{\|\mathbf{R}_{:,i}\|_2 \, \|\mathbf{R}_{:,j}\|_2}$$
- **Score Prediction** for unseen active products ($i \notin I_u$):
  $$\hat{r}^{\text{item}}(u, i) = \frac{\sum_{j \in I_u,\, \text{sim}_{\text{item}}(i,j) > 0} \text{sim}_{\text{item}}(i, j) \cdot R_{u,j}}{\sum_{j \in I_u,\, \text{sim}_{\text{item}}(i,j) > 0} |\text{sim}_{\text{item}}(i, j)|}$$
  Tracks the highest-contributing anchor item $j^* = \arg\max_{j \in I_u} \text{sim}_{\text{item}}(i, j)\,R_{u,j}$ for explainability and powers `/api/v1/recommendations/similar/{product_id}`.

---

## 3. Hybrid Engine, Cold-Start Fallback & Explanations (`backend/ml/hybrid_recommender.py`)

Both online serving (`recommend_hybrid`) and offline evaluation (`evaluate_models_from_records`) share `score_hybrid_from_matrix`:

1. **Min-Max Normalization** to $[0, 1]$ across candidate products:
   $$\text{norm}(x) = \frac{x - \min(x)}{\max(x) - \min(x)}$$
   (returns $1.0$ when all positive candidates tie, and $0.0$ when $\max(x) \le 0$).
2. **Hybrid Ranking Formula** (excludes all already-interacted products $I_u$ and inactive products):
   $$S_{\text{hybrid}}(u, i) = 0.55 \cdot \hat{r}_{\text{norm}}^{\text{user}}(u, i) + 0.35 \cdot \hat{r}_{\text{norm}}^{\text{item}}(u, i) + 0.10 \cdot \text{pop}_{\text{norm}}(i)$$
3. **Cold-Start & Sparse Backfill**:
   - When a customer has no interactions, no positive-similarity neighbors, or fewer than `limit` CF candidates, remaining unseen active products are ranked by `(in_user_preferred_category, raw_popularity, product_id)` and clearly tagged `is_fallback: true` (`category_popularity_fallback` or `popularity_fallback`).
4. **Grounded Explanations**:
   - `hybrid_cf`: *"Similar customers interacted with this and it matches {anchor}"*
   - `user_cf`: *"Similar customers interacted with this product"*
   - `item_cf`: *"Similar to {anchor} that you interacted with"*
   - Fallback: *"Popular in {category} (fallback recommendation)"* or *"Popular in the SmartReco AI catalog (cold-start fallback)"*

---

## 4. Offline Evaluation Methodology (`backend/ml/evaluator.py`)

- **Leak-Free Split (`temporal_per_user_holdout`)**:
  For every customer with $N \ge 2$ distinct interacted products, the most recent $h = \max(1, \lfloor N / 5 \rfloor)$ product(s) form `test_truth[u]` with per-user cutoff timestamp $t_{\text{cut}}(u)$. Any record for user $u$ matching a held-out product or having timestamp $t \ge t_{\text{cut}}(u)$ is excluded from `train_records`. Matrix time decay uses `reference_time = max(train_timestamps)` (`split_cutoff_timestamp`) so no future wall-clock or test timestamp leaks into training weights.
- **Metrics**:
  - $\text{Precision@K} = \frac{|\text{Rec}_K \cap \text{Rel}|}{|\text{Rec}_K|}$, $\quad\text{Recall@K} = \frac{|\text{Rec}_K \cap \text{Rel}|}{|\text{Rel}|}$, $\quad\text{F1@K} = \frac{2PR}{P+R}$
  - $\text{MAP@K} = \frac{1}{\min(|\text{Rel}|, K)} \sum_{r=1}^{K} \text{Precision@r} \cdot \mathbb{I}(\text{Rec}_r \in \text{Rel})$
  - $\text{NDCG@K} = \frac{\text{DCG@K}}{\text{IDCG@K}}$, $\quad\text{DCG@K} = \sum_{r=1}^{K} \frac{\mathbb{I}(\text{Rec}_r \in \text{Rel})}{\log_2(r + 1)}$
  - $\text{Coverage} = \frac{|\bigcup_u \text{Rec}_K(u)|}{|\mathcal{P}_{\text{active}}|}$
  - $\text{Diversity} = \frac{2}{K(K-1)} \sum_{a < b} \bigl(1 - \text{sim}_{\text{item}}(\text{Rec}_a, \text{Rec}_b)\bigr)$ (category dissimilarity fallback when an item lacks training co-occurrence).

---

## 5. Evaluation Results (Live Database vs. Offline Benchmark)

> Live database evaluation (`evaluation_scope: "live_database"`) and offline benchmark evaluation (`evaluation_scope: "offline_benchmark"`) are strictly separated. Metrics are never fabricated when live data is insufficient.

### A. Live Database Evaluation (`database/smartreco.db`, `GET /api/v1/recommendations/evaluate?k=5`)
- **Status**: `insufficient_data`
- **Dataset counts observed**: `total_interaction_records = 8` (active customer interactions on active products), `total_active_products = 4`, `users_with_interactions = 3`, `eligible_users_min_2_items = 1`.
- **Reason**: Collaborative filtering evaluation requires at least 2 active customers with $\ge 2$ distinct interacted active products each.

### B. Offline In-Memory Benchmark (`evaluation_scope: "offline_benchmark"`, $K = 5$)
Measured directly using `evaluate_models_from_records` on an in-memory 6-user, 10-product, 22-interaction benchmark dataset (`eligible_users_min_2_items = 6`):

| Strategy | Precision@5 | Recall@5 | F1@5 | MAP@5 | NDCG@5 | Coverage | Diversity |
|---|---:|---:|---:|---:|---:|---:|---:|
| `user_cf` | 0.2000 | 1.0000 | 0.3333 | 0.8333 | 0.8770 | 1.0000 | 0.7774 |
| `item_cf` | 0.2000 | 1.0000 | 0.3333 | 1.0000 | 1.0000 | 1.0000 | 0.7774 |
| `hybrid` | 0.2000 | 1.0000 | 0.3333 | 0.8333 | 0.8770 | 1.0000 | 0.7774 |
| `popularity_baseline` | 0.1000 | 0.5000 | 0.1667 | 0.1083 | 0.2007 | 0.8000 | 0.7217 |

*(With 1 held-out relevant item per user at $K = 5$, maximum achievable `Precision@5` is $1/5 = 0.2000$.)*

---

## 6. Model Limitations
- **Cold-start dependency on catalog popularity**: Brand-new users with zero interactions and brand-new products with zero interactions rely on category/catalog popularity fallback until interaction signals accumulate.
- **On-demand matrix computation**: Similarity matrices are computed in-memory per request; at large scale ($>10^4$ users/items), precomputed/cached similarity tables or approximate nearest neighbors would be needed.
- **Positive-only implicit feedback**: Views, clicks, wishlist saves, cart additions, and purchases act as positive signals; explicit negative preference is expressed only via low star ratings ($1$–$2\star$).
