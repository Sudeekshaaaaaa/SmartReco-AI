"""Authentication request and response schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class UserCreate(BaseModel):
    """Payload for registering a new customer account."""

    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must contain at least 2 characters.")
        return cleaned


class UserLogin(BaseModel):
    """Payload for authenticating an existing user."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserResponse(BaseModel):
    """Safe public representation of a user account (no sensitive fields)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    role: str
    is_active: bool
    phone: str | None = None
    default_address_line1: str | None = None
    default_address_line2: str | None = None
    default_city: str | None = None
    default_state: str | None = None
    default_postal_code: str | None = None
    default_country: str | None = None
    created_at: datetime | None = None


class UserProfileUpdate(BaseModel):
    """Payload for updating authenticated customer profile and default address."""

    full_name: str | None = Field(default=None, min_length=2, max_length=100)
    phone: str | None = Field(default=None, max_length=20)
    default_address_line1: str | None = Field(default=None, max_length=255)
    default_address_line2: str | None = Field(default=None, max_length=255)
    default_city: str | None = Field(default=None, max_length=100)
    default_state: str | None = Field(default=None, max_length=100)
    default_postal_code: str | None = Field(default=None, max_length=20)
    default_country: str | None = Field(default=None, max_length=80)

    @field_validator("full_name")
    @classmethod
    def validate_optional_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must contain at least 2 characters.")
        return cleaned

    @field_validator(
        "phone",
        "default_address_line1",
        "default_address_line2",
        "default_city",
        "default_state",
        "default_postal_code",
        "default_country",
    )
    @classmethod
    def strip_optional_profile_field(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class TokenResponse(BaseModel):
    """JWT access token response returned on successful login."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class LogoutResponse(BaseModel):
    """Confirmation payload for client logout."""

    message: str
