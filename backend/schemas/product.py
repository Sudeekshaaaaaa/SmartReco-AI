"""Product request and response schemas."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.utils.validators import validate_http_url


class ProductCreate(BaseModel):
    """Payload to create a new product."""

    name: str = Field(min_length=2, max_length=200)
    brand: str | None = Field(default=None, max_length=100)
    description: str = Field(min_length=5)
    category: str = Field(min_length=2, max_length=100)
    price: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    discount_percentage: int = Field(default=0, ge=0, le=90)
    image_url: str | None = Field(default=None, max_length=500)
    stock: int = Field(default=0, ge=0)

    @field_validator("name", "description", "category")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("brand")
    @classmethod
    def strip_brand(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("image_url")
    @classmethod
    def check_image_url(cls, value: str | None) -> str | None:
        return validate_http_url(value)


class ProductUpdate(BaseModel):
    """Payload for partial or full product updates."""

    name: str | None = Field(default=None, min_length=2, max_length=200)
    brand: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None, min_length=5)
    category: str | None = Field(default=None, min_length=2, max_length=100)
    price: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    discount_percentage: int | None = Field(default=None, ge=0, le=90)
    image_url: str | None = Field(default=None, max_length=500)
    stock: int | None = Field(default=None, ge=0)
    is_active: bool | None = None

    @field_validator("name", "description", "category")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("brand")
    @classmethod
    def strip_optional_brand(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("image_url")
    @classmethod
    def check_image_url(cls, value: str | None) -> str | None:
        return validate_http_url(value)


class ProductResponse(BaseModel):
    """Serialized product item with optional rating/popularity metadata."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    brand: str | None = None
    description: str
    category: str
    price: Decimal
    discount_percentage: int = 0
    image_url: str | None
    stock: int
    is_active: bool
    created_at: datetime | None = None
    updated_at: datetime | None = None
    average_rating: float | None = None
    review_count: int = 0
    interaction_count: int = 0


class ProductCatalogResponse(BaseModel):
    """Paginated product catalog with available category list."""

    items: list[ProductResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    categories: list[str]


class ProductCompareItem(BaseModel):
    """Single product comparison column with factual DB fields only."""

    product: ProductResponse
    mrp_price: Decimal | None = None
    availability_status: str
    specification_highlights: list[str]


class ProductCompareFieldDiff(BaseModel):
    """Comparison row showing whether a field differs across selected products."""

    field: str
    label: str
    has_difference: bool
    values: dict[int, str | None]


class ProductCompareResponse(BaseModel):
    """Side-by-side product comparison response for 1-4 active products."""

    items: list[ProductCompareItem]
    differences: list[ProductCompareFieldDiff]
    lowest_price_product_id: int | None = None
    highest_rated_product_id: int | None = None
    highest_discount_product_id: int | None = None
