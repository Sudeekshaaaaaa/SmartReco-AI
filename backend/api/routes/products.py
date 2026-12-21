"""Product catalog and admin management REST API routes."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.core.dependencies import require_admin
from backend.database.connection import get_db
from backend.models.user import User
from backend.repositories import product_repo
from backend.schemas.product import (
    ProductCatalogResponse,
    ProductCompareResponse,
    ProductCreate,
    ProductResponse,
    ProductUpdate,
)
from backend.services.product_service import (
    DuplicateProductError,
    compare_products,
    create_product,
    deactivate_product,
    get_all_products,
    get_paginated_catalog,
    get_product_by_id,
    reactivate_product,
    update_product,
)

router = APIRouter(prefix="/products", tags=["Products"])


@router.get("/", response_model=list[ProductResponse])
def list_products(
    search: str | None = Query(default=None, max_length=200),
    category: str | None = Query(default=None, max_length=100),
    sort_by: str = Query(
        default="newest",
        pattern="^(newest|price_asc|price_desc|popularity|rating)$",
    ),
    in_stock_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """List active products with optional search, category, sorting, and pagination."""
    return get_all_products(
        db,
        search=search,
        category=category,
        sort_by=sort_by,
        in_stock_only=in_stock_only,
        include_inactive=False,
        page=page,
        page_size=page_size,
    )


@router.get("/catalog", response_model=ProductCatalogResponse)
def list_paginated_catalog(
    search: str | None = Query(default=None, max_length=200),
    category: str | None = Query(default=None, max_length=100),
    sort_by: str = Query(
        default="newest",
        pattern="^(newest|price_asc|price_desc|popularity|rating)$",
    ),
    in_stock_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """Return paginated active catalog with total counts and category facets."""
    return get_paginated_catalog(
        db,
        search=search,
        category=category,
        sort_by=sort_by,
        in_stock_only=in_stock_only,
        include_inactive=False,
        page=page,
        page_size=page_size,
    )


@router.get("/categories", response_model=list[str])
def get_categories(db: Session = Depends(get_db)):
    """Return sorted distinct categories for active products."""
    return product_repo.list_categories(db, include_inactive=False)


@router.get("/admin/all", response_model=ProductCatalogResponse)
def list_admin_products(
    search: str | None = Query(default=None, max_length=200),
    category: str | None = Query(default=None, max_length=100),
    sort_by: str = Query(
        default="newest",
        pattern="^(newest|price_asc|price_desc|popularity|rating)$",
    ),
    include_inactive: bool = Query(default=True),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    """Admin catalog endpoint including inactive/deactivated products."""
    return get_paginated_catalog(
        db,
        search=search,
        category=category,
        sort_by=sort_by,
        include_inactive=include_inactive,
        page=page,
        page_size=page_size,
    )


@router.get("/compare", response_model=ProductCompareResponse)
def compare_product_list(
    ids: str = Query(
        ...,
        min_length=1,
        max_length=100,
        description="Comma-separated list of 1 to 4 active product IDs.",
    ),
    db: Session = Depends(get_db),
):
    """Compare up to 4 active products side-by-side from live database attributes."""
    raw_parts = [part.strip() for part in ids.split(",") if part.strip()]
    if not raw_parts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide at least one product ID to compare.",
        )

    parsed_ids: list[int] = []
    for part in raw_parts:
        if not part.isdigit() or int(part) <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid product ID: {part}",
            )
        parsed_ids.append(int(part))

    try:
        return compare_products(db, product_ids=parsed_ids)
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error
    except LookupError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


@router.get("/{product_id}", response_model=ProductResponse)
def product_details(
    product_id: int,
    db: Session = Depends(get_db),
):
    """Fetch active product details by ID."""
    product = get_product_by_id(product_id, db)
    if not product:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found",
        )
    return product


@router.post(
    "/",
    response_model=ProductResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_product(
    data: ProductCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    """Create a new product (admin only)."""
    try:
        return create_product(data, db)
    except DuplicateProductError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error


@router.put("/{product_id}", response_model=ProductResponse)
def edit_product(
    product_id: int,
    data: ProductUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    """Update product fields (admin only)."""
    try:
        product = update_product(product_id, data, db)
    except DuplicateProductError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error

    if not product:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found",
        )
    return product


@router.delete("/{product_id}", response_model=ProductResponse)
def delete_product(
    product_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    """Soft-delete (deactivate) a product (admin only)."""
    product = deactivate_product(product_id, db)
    if not product:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found",
        )
    return product


@router.patch("/{product_id}/reactivate", response_model=ProductResponse)
def restore_product(
    product_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    """Reactivate a soft-deleted product (admin only)."""
    product = reactivate_product(product_id, db)
    if not product:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found",
        )
    return product
