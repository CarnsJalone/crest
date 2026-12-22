"""Managing accounts. Admins only."""

from fastapi import APIRouter, Response, status

from crest.api.v1.deps import Admin, Auth, Db, Users
from crest.models.enums.user_role import UserRole
from crest.models.user import User
from crest.repositories.users import UserRepo
from crest.schemas.users import PasswordSet, UserCreate, UserOut, UserUpdate

router = APIRouter(tags=["users"])


def user_out(user: User, db: Db) -> UserOut:
    methods = (["password"] if user.password_hash else []) + [
        name for _, name in UserRepo(db).identity_views(user.id)
    ]
    return UserOut(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        email=user.email,
        role=UserRole(user.role),
        timezone=user.timezone,
        disabled=user.disabled,
        has_password=user.password_hash is not None,
        sign_in_methods=methods,
        created_at=user.created_at,
        last_login_at=user.last_login_at,
    )


@router.get("/users", response_model=list[UserOut])
def list_users(users: Users, db: Db) -> list[UserOut]:
    return [user_out(u, db) for u in users.all()]


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(data: UserCreate, users: Users, db: Db) -> UserOut:
    return user_out(
        users.create(
            data.username,
            role=data.role,
            password=data.password,
            display_name=data.display_name,
            email=data.email,
            timezone=data.timezone,
        ),
        db,
    )


@router.get("/users/{user_id}", response_model=UserOut)
def get_user(user_id: str, users: Users, db: Db) -> UserOut:
    return user_out(users.get(user_id), db)


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(user_id: str, data: UserUpdate, users: Users, db: Db) -> UserOut:
    return user_out(users.update(user_id, **data.model_dump(exclude_unset=True)), db)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: str, actor: Admin, users: Users) -> Response:
    users.delete(user_id, actor.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/users/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
def set_password(user_id: str, data: PasswordSet, users: Users) -> Response:
    users.set_password(user_id, data.password)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/users/{user_id}/sign-out", status_code=status.HTTP_204_NO_CONTENT)
def sign_out(user_id: str, users: Users, auth: Auth) -> Response:
    users.get(user_id)
    auth.sign_out_everywhere(user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
