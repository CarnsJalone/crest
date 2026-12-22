"""`crest` command line: schema generation, config validation, migrations, sync, and accounts."""

import json
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import TYPE_CHECKING, Annotated

import typer

from crest.config.builtin import load_builtin
from crest.config.loader import holds_config
from crest.config.model import KINDS, json_schema
from crest.config.validator import ConfigValidationError, validate_dir

if TYPE_CHECKING:
    from sqlalchemy.orm import Session

    from crest.auth.passwords import Hasher

app = typer.Typer(no_args_is_help=True, add_completion=False)
users_app = typer.Typer(no_args_is_help=True, help="Accounts, for when you cannot sign in.")
auth_app = typer.Typer(no_args_is_help=True, help="Sign-in settings, for when you cannot sign in.")
app.add_typer(users_app, name="users")
app.add_typer(auth_app, name="auth")


def _schema_text(kind: str) -> str:
    return json.dumps(json_schema(kind), indent=2, ensure_ascii=False) + "\n"


@app.command()
def schema(
    check: Annotated[
        Path | None,
        typer.Option(help="Fail if the schema files in this directory differ from the generated."),
    ] = None,
    write: Annotated[Path | None, typer.Option(help="Write <kind>.schema.json files here.")] = None,
) -> None:
    """Generate the JSON Schemas (crest, swell, break, principle) from the models."""
    if check is not None:
        stale = [
            k
            for k in KINDS
            if not (check / f"{k}.schema.json").is_file()
            or (check / f"{k}.schema.json").read_text() != _schema_text(k)
        ]
        if stale:
            typer.echo(
                f"stale in {check}: {', '.join(stale)}. Run `crest schema --write {check}`",
                err=True,
            )
            raise typer.Exit(1)
        typer.echo(f"{check} is up to date")
        return
    if write is not None:
        write.mkdir(parents=True, exist_ok=True)
        for k in KINDS:
            (write / f"{k}.schema.json").write_text(_schema_text(k))
        typer.echo(f"wrote {len(KINDS)} schemas to {write}")
        return
    typer.echo(json.dumps({k: json_schema(k) for k in KINDS}, indent=2), nl=False)


def _openapi_text() -> str:
    from crest.main import create_app
    from crest.settings import get_settings

    return json.dumps(create_app(get_settings()).openapi(), indent=2, ensure_ascii=False) + "\n"


@app.command()
def openapi(
    check: Annotated[
        Path | None, typer.Option(help="Fail if this file differs from the generated spec.")
    ] = None,
    write: Annotated[Path | None, typer.Option(help="Write the OpenAPI spec to this file.")] = None,
) -> None:
    """Emit the API's OpenAPI spec (the Angular client's types are generated from it)."""
    text = _openapi_text()
    if check is not None:
        if not check.is_file() or check.read_text() != text:
            typer.echo(f"stale: {check}. Run `crest openapi --write {check}`", err=True)
            raise typer.Exit(1)
        typer.echo(f"{check} is up to date")
    elif write is not None:
        write.parent.mkdir(parents=True, exist_ok=True)
        write.write_text(text)
        typer.echo(f"wrote {write}")
    else:
        typer.echo(text, nl=False)


@app.command()
def validate(dirs: Annotated[list[Path], typer.Argument(help="config directory(ies)")]) -> None:
    """Validate config director(ies). Exit code 1 if any has errors."""
    failed = False
    for path in dirs:
        if not holds_config(path):
            failed = True
            typer.echo(f"✗ {path}: no crest.yaml, swells/, breaks/ or principles/ found", err=True)
            continue
        try:
            loaded = validate_dir(path, load_builtin(), require_crest=False, require_swell=False)
        except ConfigValidationError as e:
            failed = True
            typer.echo(f"✗ {path}: {len(e.issues)} error(s)", err=True)
            for issue in e.issues:
                typer.echo(f"  {issue}", err=True)
            continue
        b = loaded.bundle
        typer.echo(
            f"✓ {path}: {len(b.swells)} swells, {len(b.breaks)} breaks, "
            f"{len(b.principles)} principles"
        )
        for warning in loaded.warnings:
            typer.echo(f"  {warning}")
    if failed:
        raise typer.Exit(1)


@app.command()
def migrate() -> None:
    """Upgrade the database (CREST_DATABASE_PATH) to the latest schema."""
    from crest.db import make_engine
    from crest.migrate import upgrade_to_head
    from crest.settings import get_settings

    upgrade_to_head(make_engine(get_settings()))
    typer.echo("database at head")


@app.command()
def sync() -> None:
    """Migrate, validate the configured config and sync it into the database (as startup does)."""
    from crest.bootstrap import boot
    from crest.db import make_engine, make_session_factory
    from crest.settings import get_settings

    settings = get_settings()
    engine = make_engine(settings)
    try:
        result = boot(settings, engine, make_session_factory(engine))
    except ConfigValidationError as e:
        for issue in e.issues:
            typer.echo(f"  {issue}", err=True)
        raise typer.Exit(1) from e
    typer.echo(
        f"synced {result.config_dir}: version {result.sync.config_version_id} "
        f"({'new' if result.sync.created else 'unchanged'}), archived {result.sync.archived}"
    )


# ---- accounts: the way back in when nobody can sign in ----------------------------------------


@contextmanager
def _accounts() -> Iterator[tuple["Session", "Hasher"]]:
    """A database session (migrated) and a password hasher, with service errors shown plainly."""
    from crest.auth.passwords import make_hasher
    from crest.db import make_engine, make_session_factory, session_scope
    from crest.migrate import upgrade_to_head
    from crest.services.errors import ServiceError
    from crest.settings import get_settings

    settings = get_settings()
    engine = make_engine(settings)
    try:
        upgrade_to_head(engine)
        with session_scope(make_session_factory(engine)) as db:
            yield db, make_hasher(settings)
    except ServiceError as e:
        typer.echo(f"error: {e}", err=True)
        raise typer.Exit(1) from e
    finally:
        engine.dispose()


def _password(from_stdin: bool) -> str:
    if from_stdin:
        return sys.stdin.readline().rstrip("\r\n")
    return typer.prompt("Password", hide_input=True, confirmation_prompt=True)


@users_app.command("list")
def users_list() -> None:
    """Every account, its role, and whether it is turned off."""
    from crest.services.users import UserService

    with _accounts() as (db, hasher):
        for u in UserService(db, hasher=hasher).all():
            flags = ", ".join(
                [u.role.value, *(["turned off"] if u.disabled else [])]
                + ([] if u.password_hash else ["no password"])
            )
            typer.echo(f"{u.username}\t{u.display_name}\t{flags}")


@users_app.command("create")
def users_create(
    username: str,
    admin: Annotated[bool, typer.Option("--admin", help="Make an admin")] = False,
    display_name: Annotated[str | None, typer.Option(help="Their name")] = None,
    password_stdin: Annotated[bool, typer.Option(help="Read the password from stdin")] = False,
) -> None:
    """Make an account (the first one is made an admin by the setup page instead)."""
    from crest.models.enums.user_role import UserRole
    from crest.services.users import UserService

    password = _password(password_stdin)
    with _accounts() as (db, hasher):
        user = UserService(db, hasher=hasher).create(
            username,
            role=UserRole.ADMIN if admin else UserRole.MEMBER,
            password=password,
            display_name=display_name,
        )
        typer.echo(f"made {user.username} ({user.role.value})")


@users_app.command("reset-password")
def users_reset_password(
    username: str,
    password_stdin: Annotated[bool, typer.Option(help="Read the password from stdin")] = False,
) -> None:
    """Set a new password and sign the person out everywhere."""
    from crest.repositories.users import UserRepo
    from crest.services.errors import NotFound
    from crest.services.users import UserService

    password = _password(password_stdin)
    with _accounts() as (db, hasher):
        user = UserRepo(db).by_username(username)
        if user is None:
            raise NotFound(f"no account named {username!r}")
        UserService(db, hasher=hasher).set_password(user.id, password)
        typer.echo(f"new password set for {user.username}; signed out everywhere")


@auth_app.command("local-login")
def auth_local_login(state: Annotated[str, typer.Argument(help="on or off")]) -> None:
    """Turn password sign-in on (the way back in if a provider breaks) or off."""
    from crest.models.auth_settings import AuthSettings
    from crest.repositories.users import UserRepo
    from crest.services.errors import Invalid

    if state not in ("on", "off"):
        typer.echo("error: say on or off", err=True)
        raise typer.Exit(2)
    with _accounts() as (db, _):
        if state == "off" and not UserRepo(db).enabled_providers():
            raise Invalid("turn on a sign-in provider first, or no one could sign in")
        row = db.get(AuthSettings, 1) or AuthSettings(id=1, local_login=True)
        row.local_login = state == "on"
        db.add(row)
        typer.echo(f"password sign-in is {state}")


if __name__ == "__main__":
    app()
