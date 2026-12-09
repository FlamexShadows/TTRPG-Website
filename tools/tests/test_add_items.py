"""Unit and integration tests for tools/add_items.py."""
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

TOOLS_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = TOOLS_DIR.parent
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

import add_items  # noqa: E402


# ---------------------------------------------------------------------------
# 1. slug() parity with Webpages/shops.js
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("Alchemist's Fire Flask", "alchemists-fire-flask"),
        ("Marionette\u2019s Market", "marionettes-market"),
        ("Cloud's Pet Shop", "clouds-pet-shop"),
        ("Dragon\u2019s Breath, Mk. II!", "dragons-breath-mk-ii"),
        ("---Leading & Trailing---", "leading-trailing"),
        ("  Potion of Flight (Greater)  ", "potion-of-flight-greater"),
        ("10-Foot Pole / 50' Rope", "10-foot-pole-50-rope"),
        ("A's & B\u2019s: Special!", "as-bs-special"),
    ],
)
def test_slug_matches_js_behavior(name, expected):
    """slug() must match Webpages/shops.js: strip ' and ’, replace non-alnum with -, trim -."""
    assert add_items.slug(name) == expected


# ---------------------------------------------------------------------------
# 2. parse() error reporting with line numbers
# ---------------------------------------------------------------------------

def test_parse_reports_unknown_field_with_line_number(tmp_path):
    md = tmp_path / "items.md"
    md.write_text(
        "# Shop: General Store\n"
        "\n"
        "## Compass of Truth\n"
        "Price: 50 GP\n"
        "BogusField: 123\n"
        "Description: Points north.\n",
        encoding="utf-8",
    )

    items, errors = add_items.parse(md)

    assert len(items) == 1
    assert len(errors) == 1
    assert "line 5:" in errors[0]
    assert "BogusField" in errors[0]


def test_parse_reports_bad_effect_line_with_line_number(tmp_path):
    md = tmp_path / "items.md"
    md.write_text(
        "# Shop: General Store\n"
        "\n"
        "## Lucky Coin\n"
        "Price: 100 GP\n"
        "Description: A shiny coin.\n"
        "Effects:\n"
        "- Note: Works once.\n"
        "Not bulleted effect\n",
        encoding="utf-8",
    )

    items, errors = add_items.parse(md)

    assert len(items) == 1
    assert items[0]["effects"] == ["Note: Works once."]
    assert len(errors) == 1
    assert "line 8:" in errors[0]
    assert '"- "' in errors[0]


def test_parse_valid_item_and_comments_ignored(tmp_path):
    md = tmp_path / "items.md"
    md.write_text(
        "# Note heading\n"
        "# Shop: Grand Elixirs\n"
        "\n"
        "## Potion of Testing\n"
        "> reviewer note\n"
        "<!-- html comment -->\n"
        "Price: 250 GP\n"
        "Weight: 0.5 kg\n"
        "Section: Potions\n"
        "Rarity: Basic\n"
        "Description: First line\n"
        "continues here.\n"
        "\n"
        "Second paragraph.\n"
        "Effects:\n"
        "- Stamina +5\n",
        encoding="utf-8",
    )

    items, errors = add_items.parse(md)

    assert errors == []
    assert len(items) == 1
    it = items[0]
    assert it["name"] == "Potion of Testing"
    assert it["line"] == 4
    assert it["shop"] == "Grand Elixirs"
    assert it["price"] == "250 GP"
    assert it["weight"] == "0.5 kg"
    assert it["section"] == "Potions"
    assert it["rarity"] == "Basic"
    assert it["effects"] == ["Stamina +5"]
    assert add_items.desc_text(it["description"]) == "First line continues here.\n\nSecond paragraph."


# ---------------------------------------------------------------------------
# Helpers for temporary repo integration tests
# ---------------------------------------------------------------------------

def _make_temp_repo(tmp_path: Path) -> Path:
    """Create a minimal temporary copy of the repo for add_items.py."""
    repo = tmp_path / "repo"
    (repo / "tools").mkdir(parents=True)
    (repo / "Webpages").mkdir(parents=True)
    (repo / "docs").mkdir(parents=True)

    shutil.copy2(TOOLS_DIR / "add_items.py", repo / "tools" / "add_items.py")
    shutil.copy2(REPO_ROOT / "Webpages" / "shops-data.js", repo / "Webpages" / "shops-data.js")
    shutil.copy2(REPO_ROOT / "Webpages" / "general-store.html", repo / "Webpages" / "general-store.html")
    return repo


def _run_add_items(repo: Path, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, str(repo / "tools" / "add_items.py"), *args],
        cwd=str(repo),
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


# ---------------------------------------------------------------------------
# 3. --check changes no files
# ---------------------------------------------------------------------------

def test_check_flag_changes_no_files(tmp_path):
    repo = _make_temp_repo(tmp_path)
    data_path = repo / "Webpages" / "shops-data.js"
    shop_html = repo / "Webpages" / "general-store.html"
    before_data = data_path.read_bytes()
    before_shop = shop_html.read_bytes()

    md = repo / "docs" / "items-to-add.md"
    md.write_text(
        "# Shop: General Store\n"
        "\n"
        "## Test Spyglass\n"
        "Price: 120 GP\n"
        "Weight: 0.5 kg\n"
        "Description: Sees far away.\n",
        encoding="utf-8",
    )

    res = _run_add_items(repo, str(md), "--check")

    assert res.returncode == 0, res.stdout + res.stderr
    assert "Nothing was changed." in res.stdout
    assert data_path.read_bytes() == before_data
    assert shop_html.read_bytes() == before_shop
    assert not (repo / "Webpages" / "test-spyglass.html").exists()
    assert not (repo / "_archive").exists()


def test_check_flag_invalid_input_exits_nonzero_and_changes_no_files(tmp_path):
    repo = _make_temp_repo(tmp_path)
    data_path = repo / "Webpages" / "shops-data.js"
    before_data = data_path.read_bytes()

    md = repo / "docs" / "items-to-add.md"
    md.write_text(
        "# Shop: General Store\n"
        "\n"
        "## Broken Item\n"
        "Description: Missing price.\n",
        encoding="utf-8",
    )

    res = _run_add_items(repo, str(md), "--check")

    assert res.returncode != 0
    assert "Nothing was changed." in res.stdout
    assert "Price is missing" in res.stdout
    assert data_path.read_bytes() == before_data
    assert not (repo / "_archive").exists()


# ---------------------------------------------------------------------------
# 4. Full integration run against temp repo
# ---------------------------------------------------------------------------

def test_add_items_integration_writes_json_page_and_preserves_crlf(tmp_path):
    repo = _make_temp_repo(tmp_path)
    data_path = repo / "Webpages" / "shops-data.js"
    shop_html = repo / "Webpages" / "general-store.html"

    # Count existing General Store items before adding
    raw_before = data_path.read_text(encoding="utf-8")
    prefix = "window.SPARKS_SHOPS = "
    json_before = raw_before[raw_before.index(prefix) + len(prefix) :].strip().rstrip(";")
    parsed_before = json.loads(json_before)
    gs_before = next(s for s in parsed_before["shops"] if s["id"] == "general-store")
    count_before = len(gs_before["items"])

    md = repo / "docs" / "items-to-add.md"
    md.write_text(
        "# Shop: General Store\n"
        "\n"
        "## Chronometer's Pocket Watch\n"
        "Price: 1,500 GP\n"
        "Weight: 0.25 kg\n"
        "Description: Keeps exact time across planes.\n"
        "\n"
        "Useful for wizards.\n"
        "Effects:\n"
        "- Note: Always knows the hour.\n",
        encoding="utf-8",
    )

    res = _run_add_items(repo, str(md))

    assert res.returncode == 0, res.stdout + res.stderr
    assert "1 item(s) added." in res.stdout

    # 1) Archive backup was created
    archives = list((repo / "_archive").glob("shops-data (before add_items *.js"))
    assert len(archives) == 1

    # 2) shops-data.js preserves CRLF line endings and parses as JSON after window.SPARKS_SHOPS =
    raw_bytes = data_path.read_bytes()
    assert b"\r\n" in raw_bytes
    assert b"\n" not in raw_bytes.replace(b"\r\n", b"")

    raw_after = raw_bytes.decode("utf-8")
    assert prefix in raw_after
    after_assign = raw_after.split(prefix, 1)[1].strip()
    assert after_assign.endswith(";")
    parsed_after = json.loads(after_assign[:-1])

    gs_after = next(s for s in parsed_after["shops"] if s["id"] == "general-store")
    assert len(gs_after["items"]) == count_before + 1
    added = gs_after["items"][-1]
    assert added == {
        "name": "Chronometer's Pocket Watch",
        "price": "1,500 GP",
        "gp": 1500,
        "section": "",
        "kg": 0.25,
        "desc": "Keeps exact time across planes.\n\nUseful for wizards.",
        "effects": ["Note: Always knows the hour."],
        "page": "chronometers-pocket-watch.html",
    }

    # 3) Item page was written with expected content and marker
    item_page = repo / "Webpages" / "chronometers-pocket-watch.html"
    assert item_page.exists()
    page_text = item_page.read_text(encoding="utf-8")
    assert add_items.MARK in page_text
    assert "<title>Sparks | Chronometer's Pocket Watch</title>" in page_text
    assert "1,500 GP" in page_text
    assert "0.25 kg" in page_text
    assert 'href="general-store.html#chronometers-pocket-watch"' in page_text
    assert "<p>Keeps exact time across planes.</p>" in page_text
    assert "<p>Useful for wizards.</p>" in page_text
    assert "Note: Always knows the hour." in page_text

    # 4) Shop page item count was updated
    updated_shop = shop_html.read_text(encoding="utf-8")
    assert f"{count_before + 1} items with prices" in updated_shop
