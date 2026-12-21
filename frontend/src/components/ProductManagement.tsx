import { useEffect, useState } from "react";
import {
  addProduct,
  deleteProduct,
  getAdminProducts,
  reactivateProduct,
  updateProduct,
} from "../services/productService";
import type { Product, UserData } from "../types";
import { ProductCatalogue, type ProductSortBy } from "./ProductCatalogue";

type ProductFormData = {
  name: string;
  brand: string;
  description: string;
  category: string;
  price: string;
  discount_percentage: string;
  image_url: string;
  stock: string;
};

const EMPTY_PRODUCT: ProductFormData = {
  name: "",
  brand: "",
  description: "",
  category: "",
  price: "",
  discount_percentage: "0",
  image_url: "",
  stock: "0",
};

interface ProductManagementProps {
  user: UserData;
  onSelectProduct: (product: Product) => void;
  onCatalogUpdated: () => void;
}

export function ProductManagement({
  user,
  onSelectProduct,
  onCatalogUpdated,
}: ProductManagementProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [sortBy, setSortBy] = useState<ProductSortBy>("newest");
  const [includeInactive, setIncludeInactive] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [formState, setFormState] = useState<ProductFormData>(EMPTY_PRODUCT);
  const [saving, setSaving] = useState(false);
  const [actionMessage, setActionMessage] = useState("");

  const loadAdminCatalog = async (targetPage: number = page) => {
    setLoading(true);
    setError("");
    try {
      const res = await getAdminProducts({
        search: searchTerm,
        category: selectedCategory,
        sort_by: sortBy,
        include_inactive: includeInactive,
        page: targetPage,
        page_size: 9,
      });
      setProducts(res.items);
      setCategories(res.categories);
      setTotal(res.total);
      setPage(res.page);
      setTotalPages(res.total_pages);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load products."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await getAdminProducts({
          search: searchTerm,
          category: selectedCategory,
          sort_by: sortBy,
          include_inactive: includeInactive,
          page,
          page_size: 9,
        });
        if (cancelled) return;
        setProducts(res.items);
        setCategories(res.categories);
        setTotal(res.total);
        setTotalPages(res.total_pages);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load products."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [searchTerm, selectedCategory, sortBy, includeInactive, page]);

  const openCreateForm = () => {
    setEditingProductId(null);
    setFormState(EMPTY_PRODUCT);
    setShowForm(!showForm || editingProductId !== null);
    setActionMessage("");
  };

  const openEditForm = (product: Product) => {
    setEditingProductId(product.id);
    setFormState({
      name: product.name,
      brand: product.brand || "",
      description: product.description,
      category: product.category,
      price: String(product.price),
      discount_percentage: String(product.discount_percentage ?? 0),
      image_url: product.image_url || "",
      stock: String(product.stock),
    });
    setShowForm(true);
    setActionMessage("");
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setActionMessage("");

    const price = Number(formState.price);
    const stock = Number(formState.stock);
    const discount = Number(formState.discount_percentage || "0");

    if (
      formState.name.trim().length < 2 ||
      formState.description.trim().length < 5 ||
      formState.category.trim().length < 2 ||
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isInteger(stock) ||
      stock < 0 ||
      !Number.isInteger(discount) ||
      discount < 0 ||
      discount > 90
    ) {
      setActionMessage("Enter valid product details, price, discount (0-90%), and stock.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: formState.name.trim(),
        brand: formState.brand.trim() || null,
        description: formState.description.trim(),
        category: formState.category.trim(),
        price,
        discount_percentage: discount,
        stock,
        image_url: formState.image_url.trim() || null,
      };

      if (editingProductId !== null) {
        await updateProduct(editingProductId, payload);
        setActionMessage("Product updated successfully.");
      } else {
        await addProduct(payload);
        setActionMessage("Product added successfully.");
      }

      setShowForm(false);
      setEditingProductId(null);
      setFormState(EMPTY_PRODUCT);
      await loadAdminCatalog(page);
      onCatalogUpdated();
    } catch (err) {
      setActionMessage(
        err instanceof Error ? err.message : "Unable to save product."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async (product: Product) => {
    setActionMessage("");
    try {
      await deleteProduct(product.id);
      setActionMessage(`"${product.name}" deactivated.`);
      await loadAdminCatalog(page);
      onCatalogUpdated();
    } catch (err) {
      setActionMessage(
        err instanceof Error ? err.message : "Unable to deactivate product."
      );
    }
  };

  const handleReactivate = async (product: Product) => {
    setActionMessage("");
    try {
      await reactivateProduct(product.id);
      setActionMessage(`"${product.name}" reactivated.`);
      await loadAdminCatalog(page);
      onCatalogUpdated();
    } catch (err) {
      setActionMessage(
        err instanceof Error ? err.message : "Unable to reactivate product."
      );
    }
  };

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">PRODUCT MANAGEMENT</span>
          <h2>Manage products</h2>
          <p>
            Add, edit, deactivate, and restore products in the SmartReco AI
            catalogue.
          </p>
        </div>

        <div className="heading-actions">
          <label className="checkbox-pill">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => {
                setIncludeInactive(e.target.checked);
                setPage(1);
              }}
            />
            Show inactive
          </label>

          <button
            className="submit-button"
            type="button"
            onClick={openCreateForm}
          >
            {showForm && editingProductId === null
              ? "Close form"
              : "+ Add product"}
          </button>
        </div>
      </div>

      {actionMessage && <div className="form-message">{actionMessage}</div>}

      {showForm && (
        <form className="product-form" onSubmit={handleSave}>
          <h3>
            {editingProductId !== null
              ? `Edit product #${editingProductId}`
              : "Add a new product"}
          </h3>

          <label className="field">
            <span>Product name</span>
            <input
              value={formState.name}
              onChange={(event) =>
                setFormState({ ...formState, name: event.target.value })
              }
              placeholder="Enter product name"
              required
            />
          </label>

          <label className="field">
            <span>Category</span>
            <input
              value={formState.category}
              onChange={(event) =>
                setFormState({ ...formState, category: event.target.value })
              }
              placeholder="Example: Electronics"
              required
            />
          </label>

          <label className="field">
            <span>Brand (optional)</span>
            <input
              value={formState.brand}
              onChange={(event) =>
                setFormState({ ...formState, brand: event.target.value })
              }
              placeholder="Example: Apple, Samsung, UrbanCraft"
            />
          </label>

          <label className="field">
            <span>Description</span>
            <textarea
              value={formState.description}
              onChange={(event) =>
                setFormState({
                  ...formState,
                  description: event.target.value,
                })
              }
              placeholder="Describe the product"
              required
              rows={3}
            />
          </label>

          <div className="product-form-pair">
            <label className="field">
              <span>Price (₹)</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={formState.price}
                onChange={(event) =>
                  setFormState({ ...formState, price: event.target.value })
                }
                placeholder="Enter price"
                required
              />
            </label>

            <label className="field">
              <span>Stock quantity</span>
              <input
                type="number"
                min="0"
                step="1"
                value={formState.stock}
                onChange={(event) =>
                  setFormState({ ...formState, stock: event.target.value })
                }
                required
              />
            </label>
          </div>

          <label className="field">
            <span>Discount percentage (0–90%)</span>
            <input
              type="number"
              min="0"
              max="90"
              step="1"
              value={formState.discount_percentage}
              onChange={(event) =>
                setFormState({
                  ...formState,
                  discount_percentage: event.target.value,
                })
              }
            />
          </label>

          <label className="field">
            <span>Product image URL (optional)</span>
            <input
              type="url"
              value={formState.image_url}
              onChange={(event) =>
                setFormState({ ...formState, image_url: event.target.value })
              }
              placeholder="https://example.com/image.jpg"
            />
          </label>

          <div className="product-actions">
            <button
              className="submit-button"
              type="submit"
              disabled={saving}
            >
              {saving
                ? "Saving product..."
                : editingProductId !== null
                  ? "Update product"
                  : "Save product"}
            </button>
            <button
              type="button"
              className="product-cancel-button"
              onClick={() => {
                setShowForm(false);
                setEditingProductId(null);
                setFormState(EMPTY_PRODUCT);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="product-count" style={{ marginBottom: 16 }}>
        {total} products in catalogue
      </div>

      <ProductCatalogue
        user={user}
        products={products}
        categories={categories}
        loading={loading}
        error={error}
        searchTerm={searchTerm}
        setSearchTerm={(v) => {
          setSearchTerm(v);
          setPage(1);
        }}
        selectedCategory={selectedCategory}
        setSelectedCategory={(v) => {
          setSelectedCategory(v);
          setPage(1);
        }}
        sortBy={sortBy}
        setSortBy={(v) => {
          setSortBy(v);
          setPage(1);
        }}
        page={page}
        totalPages={totalPages}
        onPageChange={(nextPage) => setPage(nextPage)}
        wishlistIds={new Set()}
        onSelectProduct={onSelectProduct}
        onEditProduct={openEditForm}
        onDeactivateProduct={handleDeactivate}
        onReactivateProduct={handleReactivate}
      />
    </section>
  );
}
