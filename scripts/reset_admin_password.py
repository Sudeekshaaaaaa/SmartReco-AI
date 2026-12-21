
import sys
from pathlib import Path
from getpass import getpass

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from sqlalchemy import select
from backend.core.security import hash_password
from backend.database.connection import SessionLocal
from backend.models.user import User


email = input("Administrator email: ").strip().lower()
password = getpass("Enter new password (12+ characters): ")
confirm = getpass("Confirm new password: ")

if len(password) < 12:
    print("Password must contain at least 12 characters.")
elif password != confirm:
    print("Passwords do not match.")
else:
    db = SessionLocal()
    try:
        user = db.scalar(
            select(User).where(
                User.email == email,
                User.role == "admin",
            )
        )

        if not user:
            print("Administrator account not found.")
        else:
            user.hashed_password = hash_password(password)
            db.commit()
            print("Administrator password updated successfully.")
    finally:
        db.close()
