"""Product rating and review schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ReviewCreateRequest(BaseModel):
    """Payload to create a customer product review and 1-5 rating."""

    product_id: int = Field(gt=0)
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)

    @field_validator("comment")
    @classmethod
    def clean_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ReviewUpdateRequest(BaseModel):
    """Payload to update an existing review owned by the user."""

    rating: int | None = Field(default=None, ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)

    @field_validator("comment")
    @classmethod
    def clean_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ReviewResponse(BaseModel):
    """Serialized review record."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    user_name: str | None = None
    product_id: int
    rating: int
    comment: str | None
    created_at: datetime
    updated_at: datetime


class ProductReviewsSummaryResponse(BaseModel):
    """Aggregated rating stats and reviews for a product."""

    product_id: int
    average_rating: float | None
    review_count: int
    reviews: list[ReviewResponse]
