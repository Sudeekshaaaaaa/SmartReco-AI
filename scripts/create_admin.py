import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from getpass import getpass

from sqlalchemy import select

from backend.core.security import hash_password
from backend.database.connection import SessionLocal
from backend.models.user import User


def create_admin():
    print("\n=== SmartReco AI Administrator Setup ===")

    full_name = input("Administrator name: ").strip()
    email = input("Administrator email: ").strip().lower()

    if len(full_name) < 2 or "@" not in email:
        print("Invalid name or email.")
        return

    password = getpass("Create administrator password: ")
    confirm_password = getpass("Confirm password: ")

    if len(password) < 12:
        print("Password must contain at least 12 characters.")
        return

    if password != confirm_password:
        print("Passwords do not match.")
        return

    db = SessionLocal()

    try:
        existing_user = db.scalar(
            select(User).where(User.email == email)
        )

        if existing_user:
            print("This email already has an account.")
            print("No account or role was changed.")
            return

        admin = User(
            full_name=full_name,
            email=email,
            hashed_password=hash_password(password),
            role="admin",
            is_active=True,
        )

        db.add(admin)
        db.commit()
        db.refresh(admin)

        print("\nAdministrator created successfully!")
        print("Administrator ID:", admin.id)
        print("Administrator email:", admin.email)
        print("Administrator role:", admin.role)

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    create_admin()
