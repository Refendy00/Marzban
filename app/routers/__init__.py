from fastapi import APIRouter
from . import (
    admin,
    backup,
    core,
    node,
    server,
    subscription, 
    system, 
    user_template, 
    user,
    home,
)

api_router = APIRouter()

routers = [
    admin.router,
    backup.router,
    core.router,
    node.router,
    server.router,
    subscription.router,
    system.router,
    user_template.router,
    user.router,
    home.router,
]

for router in routers:
    api_router.include_router(router)

__all__ = ["api_router"]