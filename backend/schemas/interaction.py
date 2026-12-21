"""Interaction request and response schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


class InteractionCreate(BaseModel):
    """Payload to record a customer interaction with an active product."""

    product_id: int = Field(gt=0)
    interaction_type: str = Field(
        pattern="^(view|click|wishlist|cart|purchase|rating|review)$"
    )
    rating: float | None = Field(default=None, ge=1, le=5)

    @model_validator(mode="after")
    def validate_rating_pairing(self):
        if self.interaction_type == "rating" and self.rating is None:
            raise ValueError("A rating between 1 and 5 is required for rating interactions.")
        if self.interaction_type not in {"rating", "review"} and self.rating is not None:
            raise ValueError("Rating is only allowed for rating or review interactions.")
        return self


class InteractionResponse(BaseModel):
    """Serialized interaction record."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    product_id: int
    interaction_type: str
    rating: float | None
    created_at: datetime
    product_name: str | None = None
    product_category: str | None = None


class InteractionSummaryResponse(BaseModel):
    """Per-type interaction counts for the current user."""

    total_interactions: int
    by_type: dict[str, int]
