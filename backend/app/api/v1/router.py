from fastapi import APIRouter

from app.api.v1.endpoints import admin, auth, contests, integration, leaderboards, profiles

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(profiles.router)
api_router.include_router(admin.router)
api_router.include_router(contests.router)
api_router.include_router(contests.admin_router)
api_router.include_router(leaderboards.router)
api_router.include_router(integration.router)
