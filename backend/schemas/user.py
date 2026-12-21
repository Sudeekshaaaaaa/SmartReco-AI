"""User management schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class UserStatusUpdate(BaseModel):
    """Payload to activate or deactivate a user account."""

    is_active: bool


class UserRoleUpdate(BaseModel):
    """Payload to update a user's access role."""

    role: str = Field(pattern="^(admin|customer)$")


class UserAdminResponse(BaseModel):
    """Administrator view of a user account."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    role: str
    is_active: bool
    created_at: datetime
    updated_at: datetime | None = None


class UserStatusResponse(BaseModel):
    """Response after toggling user active status."""

    message: str
    id: int
    is_active: bool


class UserRoleResponse(BaseModel):
    """Response after changing user role."""

    message: str
    id: int
    role: str


class UserListResponse(BaseModel):
    """Paginated administrator user list response."""

    items: list[UserAdminResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
