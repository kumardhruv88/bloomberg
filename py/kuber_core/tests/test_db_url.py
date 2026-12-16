from kuber_core.db import async_url


def test_neon_url_becomes_asyncpg_with_tls() -> None:
    url, args = async_url(
        "postgresql://u:p@ep-x.neon.tech/kuber?sslmode=require&channel_binding=require"
    )
    assert url == "postgresql+asyncpg://u:p@ep-x.neon.tech/kuber"
    assert args == {"ssl": True}


def test_short_scheme_and_other_options_kept() -> None:
    url, args = async_url("postgres://u:p@h:5432/db?application_name=kuber")
    assert url == "postgresql+asyncpg://u:p@h:5432/db?application_name=kuber"
    assert args == {}


def test_sqlite_untouched() -> None:
    assert async_url("sqlite+aiosqlite:///x.db") == ("sqlite+aiosqlite:///x.db", {})
