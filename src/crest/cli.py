"""`crest` command line: schema generation, flow validation, migrations, sync."""

import json
from pathlib import Path
from typing import Annotated

import typer

from crest.flow.model import json_schema
from crest.flow.validator import FlowValidationError, validate_file

app = typer.Typer(no_args_is_help=True, add_completion=False)


def _schema_text() -> str:
    return json.dumps(json_schema(), indent=2, ensure_ascii=False) + "\n"


@app.command()
def schema(
    check: Annotated[
        Path | None,
        typer.Option(help="Fail if this committed schema file differs from the generated one."),
    ] = None,
    write: Annotated[Path | None, typer.Option(help="Write the generated schema here.")] = None,
) -> None:
    """Print (or --write / --check) the JSON Schema generated from the flow model."""
    text = _schema_text()
    if check is not None:
        if not check.is_file() or check.read_text() != text:
            typer.echo(f"{check} is stale: run `crest schema --write {check}`", err=True)
            raise typer.Exit(1)
        typer.echo(f"{check} is up to date")
        return
    if write is not None:
        write.write_text(text)
        typer.echo(f"wrote {write}")
        return
    typer.echo(text, nl=False)


@app.command()
def validate(files: Annotated[list[Path], typer.Argument(help="flow.json file(s)")]) -> None:
    """Validate flow file(s). Exit code 1 if any has errors."""
    failed = False
    for path in files:
        try:
            loaded = validate_file(path)
        except FlowValidationError as e:
            failed = True
            typer.echo(f"✗ {path}: {len(e.issues)} error(s)", err=True)
            for issue in e.issues:
                typer.echo(f"  {issue}", err=True)
            continue
        typer.echo(f"✓ {path}")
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
    """Migrate, validate the configured flow and sync it into the database (what startup does)."""
    from crest.bootstrap import boot
    from crest.db import make_engine, make_session_factory
    from crest.settings import get_settings

    settings = get_settings()
    engine = make_engine(settings)
    try:
        result = boot(settings, engine, make_session_factory(engine))
    except FlowValidationError as e:
        for issue in e.issues:
            typer.echo(f"  {issue}", err=True)
        raise typer.Exit(1) from e
    typer.echo(
        f"synced {result.flow_path}: version {result.sync.flow_version_id} "
        f"({'new' if result.sync.created else 'unchanged'}), archived {result.sync.archived}"
    )


if __name__ == "__main__":
    app()
