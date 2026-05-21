from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from database import SessionLocal, engine, Base
import models
import auth
from routers import auth as auth_router, clients as clients_router, reports as reports_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    # App Startup
    # Attempt to seed default user "admin" if no users exist in the database
    db = SessionLocal()
    try:
        any_user = db.query(models.User).first()
        if not any_user:
            hashed_pwd = auth.get_password_hash("admin123")
            default_admin = models.User(
                username="admin",
                hashed_password=hashed_pwd
            )
            db.add(default_admin)
            db.commit()
            print("Default admin user ('admin' / 'admin123') has been seeded because no users existed.")
        else:
            print("Users already exist in the database. Seeding skipped.")
    except Exception as e:
        print(f"Warning: Startup seeding failed: {e}. Check if database migrations have been applied.")
    finally:
        db.close()
    
    yield
    # App Shutdown
    pass

app = FastAPI(
    title="AW Client Report Portal API",
    description="Backend services for the AW Client Report Portal handling Client CRM, Financial Accounts, and PDF Report Generation.",
    version="1.0.0",
    lifespan=lifespan
)

# CORS Configuration
# Allows all origins for development; in production, this should be narrowed down.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(auth_router.router)
app.include_router(clients_router.router)
app.include_router(reports_router.router)

@app.get("/", tags=["health"])
def health_check():
    return {
        "status": "healthy",
        "portal": "AW Client Report Portal API",
        "version": "1.0.0"
    }
