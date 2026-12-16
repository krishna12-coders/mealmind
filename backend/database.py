"""SQLite persistence for MealMind AI."""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).resolve().parent / "mealmind.db"

DEFAULT_TIMELINES = [
    {"name": "Breakfast", "start_time": "06:30", "end_time": "09:00", "sort_order": 1, "active": 1, "prep_capacity": 200},
    {"name": "Lunch", "start_time": "12:00", "end_time": "14:00", "sort_order": 2, "active": 1, "prep_capacity": 350},
    {"name": "Snack", "start_time": "16:00", "end_time": "19:00", "sort_order": 3, "active": 1, "prep_capacity": 200},
    {"name": "Dinner", "start_time": "20:00", "end_time": "23:00", "sort_order": 4, "active": 1, "prep_capacity": 300},
]

DEFAULT_BRANCH = {
    "name": "Main Kitchen",
    "code": "MAIN",
    "city": "Mumbai",
    "address": "",
    "timezone": "Asia/Kolkata",
    "active": 1,
}


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _table_columns(conn: sqlite3.Connection, table_name: str) -> set[str]:
    rows = conn.execute(f"PRAGMA table_info({table_name})").fetchall()
    return {row["name"] for row in rows}


def _ensure_columns(conn: sqlite3.Connection, table_name: str, columns: dict[str, str]) -> None:
    existing = _table_columns(conn, table_name)
    for col_name, col_def in columns.items():
        if col_name not in existing:
            conn.execute(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")


def _migrate_daily_sales_if_needed(conn: sqlite3.Connection) -> None:
    cols = _table_columns(conn, "daily_sales")
    if "branch_id" not in cols:
        conn.executescript(
            """
            CREATE TABLE daily_sales_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                branch_id INTEGER NOT NULL DEFAULT 1,
                date TEXT NOT NULL,
                timeline TEXT NOT NULL,
                item_name TEXT NOT NULL,
                actual_quantity REAL NOT NULL,
                prepared_quantity REAL,
                is_holiday INTEGER NOT NULL DEFAULT 0,
                temperature REAL DEFAULT 28.0,
                precipitation REAL DEFAULT 0.0,
                cloud_cover REAL DEFAULT 25.0,
                stockout_status INTEGER NOT NULL DEFAULT 0,
                stockout_time TEXT,
                leftover_quantity REAL,
                UNIQUE(branch_id, date, timeline, item_name)
            );

            INSERT INTO daily_sales_new (
                id, branch_id, date, timeline, item_name, actual_quantity, prepared_quantity,
                is_holiday, temperature, precipitation, cloud_cover,
                stockout_status, stockout_time, leftover_quantity
            )
            SELECT
                id, 1, date, timeline, item_name, actual_quantity, prepared_quantity,
                is_holiday, temperature, precipitation, cloud_cover,
                0, NULL,
                CASE
                    WHEN prepared_quantity IS NOT NULL THEN MAX(0.0, prepared_quantity - actual_quantity)
                    ELSE NULL
                END
            FROM daily_sales;

            DROP TABLE daily_sales;
            ALTER TABLE daily_sales_new RENAME TO daily_sales;
            """
        )
    else:
        _ensure_columns(
            conn,
            "daily_sales",
            {
                "stockout_status": "INTEGER NOT NULL DEFAULT 0",
                "stockout_time": "TEXT",
                "leftover_quantity": "REAL",
            },
        )


def _migrate_preparation_plans_if_needed(conn: sqlite3.Connection) -> None:
    cols = _table_columns(conn, "preparation_plans")
    if "branch_id" not in cols:
        conn.executescript(
            """
            CREATE TABLE preparation_plans_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                branch_id INTEGER NOT NULL DEFAULT 1,
                target_date TEXT NOT NULL,
                timeline TEXT NOT NULL,
                item_name TEXT NOT NULL,
                predicted_quantity INTEGER NOT NULL,
                recommended_quantity INTEGER NOT NULL,
                approved_quantity INTEGER NOT NULL,
                model_used TEXT NOT NULL,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(branch_id, target_date, timeline, item_name)
            );

            INSERT INTO preparation_plans_new (
                id, branch_id, target_date, timeline, item_name, predicted_quantity,
                recommended_quantity, approved_quantity, model_used, updated_at
            )
            SELECT
                id, 1, target_date, timeline, item_name, predicted_quantity,
                recommended_quantity, approved_quantity, model_used, updated_at
            FROM preparation_plans;

            DROP TABLE preparation_plans;
            ALTER TABLE preparation_plans_new RENAME TO preparation_plans;
            """
        )


def _seed_menu_items_from_sales(conn: sqlite3.Connection) -> None:
    existing_menu = conn.execute("SELECT COUNT(*) FROM menu_items").fetchone()[0]
    if existing_menu > 0:
        return
    rows = conn.execute(
        """
        SELECT branch_id, item_name, MIN(timeline) AS meal_period
        FROM daily_sales
        GROUP BY branch_id, item_name
        """
    ).fetchall()
    if rows:
        conn.executemany(
            """
            INSERT OR IGNORE INTO menu_items (branch_id, item_name, meal_period)
            VALUES (?, ?, ?)
            """,
            [(r["branch_id"], r["item_name"], r["meal_period"]) for r in rows],
        )


def init_db() -> None:
    """Initialize all SQLite tables, run idempotent migrations, and seed defaults."""
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS branches (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                code TEXT UNIQUE,
                city TEXT NOT NULL DEFAULT 'Mumbai',
                address TEXT NOT NULL DEFAULT '',
                timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
                opening_time TEXT NOT NULL DEFAULT '06:30',
                closing_time TEXT NOT NULL DEFAULT '23:00',
                auto_buffer_start TEXT NOT NULL DEFAULT '00:00',
                auto_buffer_end TEXT NOT NULL DEFAULT '04:00',
                active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS timelines (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                start_time TEXT NOT NULL,
                end_time TEXT NOT NULL,
                sort_order INTEGER NOT NULL,
                active INTEGER NOT NULL DEFAULT 1,
                prep_capacity INTEGER NOT NULL DEFAULT 200
            );

            CREATE TABLE IF NOT EXISTS menu_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                branch_id INTEGER NOT NULL DEFAULT 1,
                item_name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'Main Course',
                meal_period TEXT NOT NULL DEFAULT 'All',
                price REAL NOT NULL DEFAULT 120.0,
                cost_price REAL NOT NULL DEFAULT 45.0,
                prep_capacity INTEGER NOT NULL DEFAULT 100,
                is_veg INTEGER NOT NULL DEFAULT 1,
                active INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(branch_id, item_name)
            );

            CREATE TABLE IF NOT EXISTS daily_sales (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                branch_id INTEGER NOT NULL DEFAULT 1,
                date TEXT NOT NULL,
                timeline TEXT NOT NULL,
                item_name TEXT NOT NULL,
                actual_quantity REAL NOT NULL,
                prepared_quantity REAL,
                is_holiday INTEGER NOT NULL DEFAULT 0,
                temperature REAL DEFAULT 28.0,
                precipitation REAL DEFAULT 0.0,
                cloud_cover REAL DEFAULT 25.0,
                stockout_status INTEGER NOT NULL DEFAULT 0,
                stockout_time TEXT,
                leftover_quantity REAL,
                UNIQUE(branch_id, date, timeline, item_name)
            );

            CREATE TABLE IF NOT EXISTS preparation_plans (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                branch_id INTEGER NOT NULL DEFAULT 1,
                target_date TEXT NOT NULL,
                timeline TEXT NOT NULL,
                item_name TEXT NOT NULL,
                predicted_quantity INTEGER NOT NULL,
                recommended_quantity INTEGER NOT NULL,
                approved_quantity INTEGER NOT NULL,
                model_used TEXT NOT NULL,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(branch_id, target_date, timeline, item_name)
            );

            CREATE TABLE IF NOT EXISTS ingredient_stock (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                branch_id INTEGER NOT NULL DEFAULT 1,
                ingredient_name TEXT NOT NULL,
                unit TEXT NOT NULL DEFAULT 'kg',
                current_stock REAL NOT NULL DEFAULT 0.0,
                reorder_level REAL NOT NULL DEFAULT 10.0,
                max_capacity REAL NOT NULL DEFAULT 100.0,
                cost_per_unit REAL NOT NULL DEFAULT 50.0,
                shelf_life_days INTEGER NOT NULL DEFAULT 7,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(branch_id, ingredient_name)
            );

            CREATE TABLE IF NOT EXISTS recipes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                branch_id INTEGER NOT NULL DEFAULT 1,
                item_name TEXT NOT NULL,
                ingredient_name TEXT NOT NULL,
                quantity_per_serving REAL NOT NULL,
                unit TEXT NOT NULL DEFAULT 'kg',
                UNIQUE(branch_id, item_name, ingredient_name)
            );

            CREATE TABLE IF NOT EXISTS weather_observations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                branch_id INTEGER NOT NULL DEFAULT 1,
                date TEXT NOT NULL,
                temperature REAL,
                temp_min REAL,
                temp_max REAL,
                precipitation REAL DEFAULT 0.0,
                humidity REAL,
                cloud_cover REAL DEFAULT 25.0,
                weather_condition TEXT DEFAULT 'Clear',
                source TEXT DEFAULT 'historical',
                recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(branch_id, date)
            );

            CREATE TABLE IF NOT EXISTS events_holidays (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                branch_id INTEGER NOT NULL DEFAULT 1,
                date TEXT NOT NULL,
                name TEXT NOT NULL,
                event_type TEXT NOT NULL DEFAULT 'holiday',
                impact_multiplier REAL NOT NULL DEFAULT 1.15,
                notes TEXT NOT NULL DEFAULT '',
                UNIQUE(branch_id, date, name)
            );

            CREATE TABLE IF NOT EXISTS upload_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL,
                rows_processed INTEGER NOT NULL,
                uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS handover_notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                target_date TEXT NOT NULL,
                from_role TEXT NOT NULL,
                to_role TEXT NOT NULL,
                note TEXT NOT NULL,
                summary_text TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS saved_grocery_lists (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                branch_id INTEGER NOT NULL DEFAULT 1,
                target_date TEXT NOT NULL,
                total_portions INTEGER NOT NULL DEFAULT 0,
                ingredients_json TEXT NOT NULL,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(branch_id, target_date)
            );
            """
        )

        _ensure_columns(
            conn,
            "branches",
            {
                "opening_time": "TEXT NOT NULL DEFAULT '06:30'",
                "closing_time": "TEXT NOT NULL DEFAULT '23:00'",
                "auto_buffer_start": "TEXT NOT NULL DEFAULT '00:00'",
                "auto_buffer_end": "TEXT NOT NULL DEFAULT '04:00'",
            },
        )
        _ensure_columns(conn, "timelines", {"prep_capacity": "INTEGER NOT NULL DEFAULT 200"})
        _migrate_daily_sales_if_needed(conn)
        _migrate_preparation_plans_if_needed(conn)

        if conn.execute("SELECT COUNT(*) FROM branches").fetchone()[0] == 0:
            conn.execute(
                """
                INSERT INTO branches (name, code, city, address, timezone, active)
                VALUES (:name, :code, :city, :address, :timezone, :active)
                """,
                DEFAULT_BRANCH,
            )

        if conn.execute("SELECT COUNT(*) FROM timelines").fetchone()[0] == 0:
            conn.executemany(
                """
                INSERT INTO timelines (name, start_time, end_time, sort_order, active, prep_capacity)
                VALUES (:name, :start_time, :end_time, :sort_order, :active, :prep_capacity)
                """,
                DEFAULT_TIMELINES,
            )

        _seed_menu_items_from_sales(conn)


# ---------------------------------------------------------------------------
# Branches
# ---------------------------------------------------------------------------

def get_branches(active_only: bool = False) -> list[dict[str, Any]]:
    """Return all configured branches/restaurants."""
    with get_connection() as conn:
        query = (
            "SELECT id, name, code, city, address, timezone, active, created_at "
            "FROM branches "
            + ("WHERE active = 1 " if active_only else "")
            + "ORDER BY id ASC"
        )
        return [dict(r) for r in conn.execute(query).fetchall()]


def get_branch(branch_id: int) -> dict[str, Any] | None:
    """Return a single branch by ID, or None if not found."""
    with get_connection() as conn:
        row = conn.execute(
            "SELECT id, name, code, city, address, timezone, active, created_at FROM branches WHERE id = ?",
            (branch_id,),
        ).fetchone()
        return dict(row) if row else None


def upsert_branch(
    name: str,
    code: str | None = None,
    city: str = "Mumbai",
    address: str = "",
    timezone: str = "Asia/Kolkata",
    active: int = 1,
    branch_id: int | None = None,
) -> dict[str, Any]:
    """Create or update a branch/restaurant and return the saved record."""
    with get_connection() as conn:
        if branch_id is not None:
            conn.execute(
                """
                UPDATE branches
                SET name = ?, code = ?, city = ?, address = ?, timezone = ?, active = ?
                WHERE id = ?
                """,
                (name, code, city, address, timezone, int(active), branch_id),
            )
            target_id = branch_id
        else:
            cur = conn.execute(
                """
                INSERT INTO branches (name, code, city, address, timezone, active)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(name) DO UPDATE SET
                    code = COALESCE(excluded.code, branches.code),
                    city = excluded.city,
                    address = excluded.address,
                    timezone = excluded.timezone,
                    active = excluded.active
                """,
                (name, code, city, address, timezone, int(active)),
            )
            target_id = cur.lastrowid or conn.execute(
                "SELECT id FROM branches WHERE name = ?", (name,)
            ).fetchone()["id"]
        row = conn.execute(
            "SELECT id, name, code, city, address, timezone, opening_time, closing_time, active, created_at FROM branches WHERE id = ?",
            (target_id,),
        ).fetchone()
        return dict(row)


def get_shop_hours(branch_id: int = 1) -> dict[str, Any]:
    """Return opening_time, closing_time, and auto_buffer window for a branch."""
    with get_connection() as conn:
        row = conn.execute(
            "SELECT id, name, opening_time, closing_time, auto_buffer_start, auto_buffer_end FROM branches WHERE id = ?",
            (branch_id,),
        ).fetchone()
    if not row:
        return {
            "branch_id": branch_id,
            "branch_name": "Main Kitchen",
            "opening_time": "06:30",
            "closing_time": "23:00",
            "auto_buffer_start": "00:00",
            "auto_buffer_end": "04:00",
        }
    return {
        "branch_id": row["id"],
        "branch_name": row["name"],
        "opening_time": row["opening_time"] or "06:30",
        "closing_time": row["closing_time"] or "23:00",
        "auto_buffer_start": row["auto_buffer_start"] or "00:00",
        "auto_buffer_end": row["auto_buffer_end"] or "04:00",
    }


def update_shop_hours(
    branch_id: int,
    opening_time: str,
    closing_time: str,
    auto_buffer_start: str = "00:00",
    auto_buffer_end: str = "04:00",
) -> dict[str, Any]:
    """Update morning opening_time, night closing_time, and auto_buffer window for a branch."""
    with get_connection() as conn:
        conn.execute(
            """
            UPDATE branches
            SET opening_time = ?, closing_time = ?, auto_buffer_start = ?, auto_buffer_end = ?
            WHERE id = ?
            """,
            (opening_time, closing_time, auto_buffer_start, auto_buffer_end, branch_id),
        )
    return get_shop_hours(branch_id)


def get_saved_grocery_list(target_date: str, branch_id: int = 1) -> dict[str, Any] | None:
    import json as _json

    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT target_date, branch_id, total_portions, ingredients_json, updated_at
            FROM saved_grocery_lists
            WHERE branch_id = ? AND target_date = ?
            """,
            (branch_id, target_date),
        ).fetchone()
    if not row:
        return None
    return {
        "target_date": row["target_date"],
        "branch_id": row["branch_id"],
        "total_portions": row["total_portions"],
        "ingredients": _json.loads(row["ingredients_json"]),
        "updated_at": row["updated_at"],
        "is_saved": True,
    }


def save_grocery_list(
    target_date: str,
    total_portions: int,
    ingredients: list[dict[str, Any]],
    branch_id: int = 1,
) -> dict[str, Any]:
    import json as _json

    payload_json = _json.dumps(ingredients)
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO saved_grocery_lists (branch_id, target_date, total_portions, ingredients_json, updated_at)
            VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(branch_id, target_date) DO UPDATE SET
                total_portions = excluded.total_portions,
                ingredients_json = excluded.ingredients_json,
                updated_at = CURRENT_TIMESTAMP
            """,
            (branch_id, target_date, int(total_portions), payload_json),
        )
    return get_saved_grocery_list(target_date, branch_id) or {}


# ---------------------------------------------------------------------------
# Timelines / Meal Periods
# ---------------------------------------------------------------------------

def get_timelines() -> list[dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT id, name, start_time, end_time, sort_order, active, prep_capacity FROM timelines ORDER BY sort_order"
        ).fetchall()
        return [dict(r) for r in rows]


def update_timelines(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    with get_connection() as conn:
        for item in items:
            if "prep_capacity" in item and item["prep_capacity"] is not None:
                conn.execute(
                    """
                    UPDATE timelines
                    SET start_time = ?, end_time = ?, active = ?, prep_capacity = ?
                    WHERE name = ?
                    """,
                    (
                        item["start_time"],
                        item["end_time"],
                        int(item.get("active", 1)),
                        int(item["prep_capacity"]),
                        item["name"],
                    ),
                )
            else:
                conn.execute(
                    """
                    UPDATE timelines
                    SET start_time = ?, end_time = ?, active = ?
                    WHERE name = ?
                    """,
                    (item["start_time"], item["end_time"], int(item.get("active", 1)), item["name"]),
                )
    return get_timelines()


# ---------------------------------------------------------------------------
# Menu Items
# ---------------------------------------------------------------------------

def get_menu_items(branch_id: int | None = None, active_only: bool = False) -> list[dict[str, Any]]:
    """Return menu items, optionally filtered by branch_id and active status."""
    clauses: list[str] = []
    params: list[Any] = []
    if branch_id is not None:
        clauses.append("branch_id = ?")
        params.append(branch_id)
    if active_only:
        clauses.append("active = 1")
    where = f"WHERE {' AND '.join(clauses)} " if clauses else ""
    with get_connection() as conn:
        rows = conn.execute(
            f"""
            SELECT id, branch_id, item_name, category, meal_period, price, cost_price,
                   prep_capacity, is_veg, active, updated_at
            FROM menu_items
            {where}
            ORDER BY branch_id ASC, item_name ASC
            """,
            params,
        ).fetchall()
        return [dict(r) for r in rows]


def upsert_menu_items(items: list[dict[str, Any]], branch_id: int = 1) -> int:
    """Insert or update menu items for a branch."""
    if not items:
        return 0
    normalized = [
        {
            "branch_id": int(item.get("branch_id") or branch_id),
            "item_name": item["item_name"],
            "category": item.get("category", "Main Course"),
            "meal_period": item.get("meal_period", "All"),
            "price": float(item.get("price", 120.0)),
            "cost_price": float(item.get("cost_price", 45.0)),
            "prep_capacity": int(item.get("prep_capacity", 100)),
            "is_veg": int(item.get("is_veg", 1)),
            "active": int(item.get("active", 1)),
        }
        for item in items
    ]
    with get_connection() as conn:
        conn.executemany(
            """
            INSERT INTO menu_items (
                branch_id, item_name, category, meal_period, price, cost_price,
                prep_capacity, is_veg, active, updated_at
            ) VALUES (
                :branch_id, :item_name, :category, :meal_period, :price, :cost_price,
                :prep_capacity, :is_veg, :active, CURRENT_TIMESTAMP
            )
            ON CONFLICT(branch_id, item_name) DO UPDATE SET
                category = excluded.category,
                meal_period = excluded.meal_period,
                price = excluded.price,
                cost_price = excluded.cost_price,
                prep_capacity = excluded.prep_capacity,
                is_veg = excluded.is_veg,
                active = excluded.active,
                updated_at = CURRENT_TIMESTAMP
            """,
            normalized,
        )
    return len(normalized)


# ---------------------------------------------------------------------------
# Sales Records
# ---------------------------------------------------------------------------

def upsert_sales_records(
    records: list[dict[str, Any]],
    filename: str | None = None,
    branch_id: int = 1,
) -> int:
    if not records:
        return 0
    normalized = []
    menu_seed = []
    for r in records:
        b_id = int(r.get("branch_id") or branch_id)
        actual = float(r["actual_quantity"])
        prepared = r.get("prepared_quantity")
        prepared_val = float(prepared) if prepared is not None else None
        leftover = r.get("leftover_quantity")
        if leftover is None and prepared_val is not None:
            leftover = max(0.0, prepared_val - actual)
        normalized.append(
            {
                "branch_id": b_id,
                "date": r["date"],
                "timeline": r["timeline"],
                "item_name": r["item_name"],
                "actual_quantity": actual,
                "prepared_quantity": prepared_val,
                "is_holiday": int(r.get("is_holiday", 0)),
                "temperature": float(r["temperature"]) if r.get("temperature") is not None else 28.0,
                "precipitation": float(r["precipitation"]) if r.get("precipitation") is not None else 0.0,
                "cloud_cover": float(r["cloud_cover"]) if r.get("cloud_cover") is not None else 25.0,
                "stockout_status": int(r.get("stockout_status", 0)),
                "stockout_time": r.get("stockout_time"),
                "leftover_quantity": float(leftover) if leftover is not None else None,
            }
        )
        menu_seed.append((b_id, r["item_name"], r["timeline"]))

    with get_connection() as conn:
        conn.executemany(
            """
            INSERT INTO daily_sales (
                branch_id, date, timeline, item_name, actual_quantity, prepared_quantity,
                is_holiday, temperature, precipitation, cloud_cover,
                stockout_status, stockout_time, leftover_quantity
            ) VALUES (
                :branch_id, :date, :timeline, :item_name, :actual_quantity, :prepared_quantity,
                :is_holiday, :temperature, :precipitation, :cloud_cover,
                :stockout_status, :stockout_time, :leftover_quantity
            )
            ON CONFLICT(branch_id, date, timeline, item_name) DO UPDATE SET
                actual_quantity = excluded.actual_quantity,
                prepared_quantity = COALESCE(excluded.prepared_quantity, daily_sales.prepared_quantity),
                is_holiday = excluded.is_holiday,
                temperature = excluded.temperature,
                precipitation = excluded.precipitation,
                cloud_cover = excluded.cloud_cover,
                stockout_status = excluded.stockout_status,
                stockout_time = COALESCE(excluded.stockout_time, daily_sales.stockout_time),
                leftover_quantity = COALESCE(excluded.leftover_quantity, daily_sales.leftover_quantity)
            """,
            normalized,
        )
        conn.executemany(
            "INSERT OR IGNORE INTO menu_items (branch_id, item_name, meal_period) VALUES (?, ?, ?)",
            menu_seed,
        )
        if filename:
            conn.execute(
                "INSERT INTO upload_history (filename, rows_processed) VALUES (?, ?)",
                (filename, len(normalized)),
            )
    return len(normalized)


def get_all_sales(branch_id: int | None = None) -> list[dict[str, Any]]:
    with get_connection() as conn:
        if branch_id is not None:
            rows = conn.execute(
                """
                SELECT branch_id, date, timeline, item_name, actual_quantity, prepared_quantity,
                       is_holiday, temperature, precipitation, cloud_cover,
                       stockout_status, stockout_time, leftover_quantity
                FROM daily_sales
                WHERE branch_id = ?
                ORDER BY date ASC, timeline ASC, item_name ASC
                """,
                (branch_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT branch_id, date, timeline, item_name, actual_quantity, prepared_quantity,
                       is_holiday, temperature, precipitation, cloud_cover,
                       stockout_status, stockout_time, leftover_quantity
                FROM daily_sales
                ORDER BY date ASC, branch_id ASC, timeline ASC, item_name ASC
                """
            ).fetchall()
        return [dict(r) for r in rows]


def get_recent_sales(
    limit: int = 50,
    date_filter: str | None = None,
    branch_id: int | None = None,
) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if date_filter:
        clauses.append("date = ?")
        params.append(date_filter)
    if branch_id is not None:
        clauses.append("branch_id = ?")
        params.append(branch_id)
    where = f"WHERE {' AND '.join(clauses)} " if clauses else ""
    params.append(limit)
    with get_connection() as conn:
        rows = conn.execute(
            f"""
            SELECT id, branch_id, date, timeline, item_name, actual_quantity, prepared_quantity,
                   is_holiday, temperature, precipitation, cloud_cover,
                   stockout_status, stockout_time, leftover_quantity
            FROM daily_sales
            {where}
            ORDER BY date DESC, timeline ASC, item_name ASC
            LIMIT ?
            """,
            params,
        ).fetchall()
        return [dict(r) for r in rows]


def delete_sales_record(
    date: str,
    timeline: str,
    item_name: str,
    branch_id: int | None = None,
) -> int:
    with get_connection() as conn:
        if branch_id is not None:
            cur = conn.execute(
                "DELETE FROM daily_sales WHERE branch_id = ? AND date = ? AND timeline = ? AND item_name = ?",
                (branch_id, date, timeline, item_name),
            )
        else:
            cur = conn.execute(
                "DELETE FROM daily_sales WHERE date = ? AND timeline = ? AND item_name = ?",
                (date, timeline, item_name),
            )
        return cur.rowcount


def get_sales_summary(branch_id: int | None = None) -> dict[str, Any]:
    """Return aggregate statistics over daily_sales for diagnostics and AI grounding."""
    where = "WHERE branch_id = ?" if branch_id is not None else ""
    params: tuple[Any, ...] = (branch_id,) if branch_id is not None else ()
    with get_connection() as conn:
        row = conn.execute(
            f"""
            SELECT
                COUNT(*) AS total_rows,
                MIN(date) AS min_date,
                MAX(date) AS max_date,
                COUNT(DISTINCT date) AS distinct_days,
                COUNT(DISTINCT item_name) AS distinct_items,
                COUNT(DISTINCT timeline) AS distinct_timelines,
                COALESCE(SUM(actual_quantity), 0.0) AS total_actual_quantity,
                COALESCE(SUM(prepared_quantity), 0.0) AS total_prepared_quantity,
                COALESCE(SUM(leftover_quantity), 0.0) AS total_leftover_quantity,
                COALESCE(SUM(stockout_status), 0) AS total_stockouts
            FROM daily_sales
            {where}
            """,
            params,
        ).fetchone()
        return dict(row)


# ---------------------------------------------------------------------------
# Preparation Plans
# ---------------------------------------------------------------------------

def save_approved_plans(
    target_date: str,
    plans: list[dict[str, Any]],
    branch_id: int = 1,
) -> int:
    with get_connection() as conn:
        for p in plans:
            b_id = int(p.get("branch_id") or branch_id)
            conn.execute(
                """
                INSERT INTO preparation_plans (
                    branch_id, target_date, timeline, item_name, predicted_quantity,
                    recommended_quantity, approved_quantity, model_used, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(branch_id, target_date, timeline, item_name) DO UPDATE SET
                    predicted_quantity = excluded.predicted_quantity,
                    recommended_quantity = excluded.recommended_quantity,
                    approved_quantity = excluded.approved_quantity,
                    model_used = excluded.model_used,
                    updated_at = CURRENT_TIMESTAMP
                """,
                (
                    b_id,
                    target_date,
                    p["timeline"],
                    p["item_name"],
                    int(p["predicted_quantity"]),
                    int(p["recommended_quantity"]),
                    int(p["approved_quantity"]),
                    p.get("model_used", "baseline"),
                ),
            )
    return len(plans)


def get_approved_plans(target_date: str, branch_id: int | None = None) -> list[dict[str, Any]]:
    with get_connection() as conn:
        if branch_id is not None:
            rows = conn.execute(
                """
                SELECT branch_id, target_date, timeline, item_name, predicted_quantity,
                       recommended_quantity, approved_quantity, model_used, updated_at
                FROM preparation_plans
                WHERE target_date = ? AND branch_id = ?
                """,
                (target_date, branch_id),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT branch_id, target_date, timeline, item_name, predicted_quantity,
                       recommended_quantity, approved_quantity, model_used, updated_at
                FROM preparation_plans
                WHERE target_date = ?
                """,
                (target_date,),
            ).fetchall()
        return [dict(r) for r in rows]


# ---------------------------------------------------------------------------
# Ingredient Stock & Recipes
# ---------------------------------------------------------------------------

def get_ingredient_stock(branch_id: int | None = None) -> list[dict[str, Any]]:
    """Return current ingredient stock records."""
    where = "WHERE branch_id = ? " if branch_id is not None else ""
    params: tuple[Any, ...] = (branch_id,) if branch_id is not None else ()
    with get_connection() as conn:
        rows = conn.execute(
            f"""
            SELECT id, branch_id, ingredient_name, unit, current_stock,
                   reorder_level, max_capacity, cost_per_unit, shelf_life_days, updated_at
            FROM ingredient_stock
            {where}
            ORDER BY branch_id ASC, ingredient_name ASC
            """,
            params,
        ).fetchall()
        return [dict(r) for r in rows]


def upsert_ingredient_stock(items: list[dict[str, Any]], branch_id: int = 1) -> int:
    """Insert or update ingredient stock levels."""
    if not items:
        return 0
    normalized = [
        {
            "branch_id": int(item.get("branch_id") or branch_id),
            "ingredient_name": item["ingredient_name"],
            "unit": item.get("unit", "kg"),
            "current_stock": float(item.get("current_stock", 0.0)),
            "reorder_level": float(item.get("reorder_level", 10.0)),
            "max_capacity": float(item.get("max_capacity", 100.0)),
            "cost_per_unit": float(item.get("cost_per_unit", 50.0)),
            "shelf_life_days": int(item.get("shelf_life_days", 7)),
        }
        for item in items
    ]
    with get_connection() as conn:
        conn.executemany(
            """
            INSERT INTO ingredient_stock (
                branch_id, ingredient_name, unit, current_stock, reorder_level,
                max_capacity, cost_per_unit, shelf_life_days, updated_at
            ) VALUES (
                :branch_id, :ingredient_name, :unit, :current_stock, :reorder_level,
                :max_capacity, :cost_per_unit, :shelf_life_days, CURRENT_TIMESTAMP
            )
            ON CONFLICT(branch_id, ingredient_name) DO UPDATE SET
                unit = excluded.unit,
                current_stock = excluded.current_stock,
                reorder_level = excluded.reorder_level,
                max_capacity = excluded.max_capacity,
                cost_per_unit = excluded.cost_per_unit,
                shelf_life_days = excluded.shelf_life_days,
                updated_at = CURRENT_TIMESTAMP
            """,
            normalized,
        )
    return len(normalized)


def get_recipes(branch_id: int | None = None, item_name: str | None = None) -> list[dict[str, Any]]:
    """Return recipe BOM mappings (menu item -> ingredient quantities)."""
    clauses: list[str] = []
    params: list[Any] = []
    if branch_id is not None:
        clauses.append("branch_id = ?")
        params.append(branch_id)
    if item_name is not None:
        clauses.append("item_name = ?")
        params.append(item_name)
    where = f"WHERE {' AND '.join(clauses)} " if clauses else ""
    with get_connection() as conn:
        rows = conn.execute(
            f"""
            SELECT id, branch_id, item_name, ingredient_name, quantity_per_serving, unit
            FROM recipes
            {where}
            ORDER BY branch_id ASC, item_name ASC, ingredient_name ASC
            """,
            params,
        ).fetchall()
        return [dict(r) for r in rows]


def upsert_recipes(recipes: list[dict[str, Any]], branch_id: int = 1) -> int:
    """Insert or update recipe ingredient mappings."""
    if not recipes:
        return 0
    normalized = [
        {
            "branch_id": int(r.get("branch_id") or branch_id),
            "item_name": r["item_name"],
            "ingredient_name": r["ingredient_name"],
            "quantity_per_serving": float(r["quantity_per_serving"]),
            "unit": r.get("unit", "kg"),
        }
        for r in recipes
    ]
    with get_connection() as conn:
        conn.executemany(
            """
            INSERT INTO recipes (branch_id, item_name, ingredient_name, quantity_per_serving, unit)
            VALUES (:branch_id, :item_name, :ingredient_name, :quantity_per_serving, :unit)
            ON CONFLICT(branch_id, item_name, ingredient_name) DO UPDATE SET
                quantity_per_serving = excluded.quantity_per_serving,
                unit = excluded.unit
            """,
            normalized,
        )
    return len(normalized)


# ---------------------------------------------------------------------------
# Weather Observations
# ---------------------------------------------------------------------------

def get_weather_observations(
    branch_id: int | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
) -> list[dict[str, Any]]:
    """Return stored weather observations, optionally filtered by branch and date range."""
    clauses: list[str] = []
    params: list[Any] = []
    if branch_id is not None:
        clauses.append("branch_id = ?")
        params.append(branch_id)
    if start_date:
        clauses.append("date >= ?")
        params.append(start_date)
    if end_date:
        clauses.append("date <= ?")
        params.append(end_date)
    where = f"WHERE {' AND '.join(clauses)} " if clauses else ""
    with get_connection() as conn:
        rows = conn.execute(
            f"""
            SELECT id, branch_id, date, temperature, temp_min, temp_max,
                   precipitation, humidity, cloud_cover, weather_condition, source, recorded_at
            FROM weather_observations
            {where}
            ORDER BY date ASC
            """,
            params,
        ).fetchall()
        return [dict(r) for r in rows]


def upsert_weather_observations(observations: list[dict[str, Any]], branch_id: int = 1) -> int:
    """Insert or update daily weather observations."""
    if not observations:
        return 0
    normalized = [
        {
            "branch_id": int(o.get("branch_id") or branch_id),
            "date": o["date"],
            "temperature": float(o["temperature"]) if o.get("temperature") is not None else None,
            "temp_min": float(o["temp_min"]) if o.get("temp_min") is not None else None,
            "temp_max": float(o["temp_max"]) if o.get("temp_max") is not None else None,
            "precipitation": float(o.get("precipitation", 0.0)),
            "humidity": float(o["humidity"]) if o.get("humidity") is not None else None,
            "cloud_cover": float(o.get("cloud_cover", 25.0)),
            "weather_condition": o.get("weather_condition", "Clear"),
            "source": o.get("source", "historical"),
        }
        for o in observations
    ]
    with get_connection() as conn:
        conn.executemany(
            """
            INSERT INTO weather_observations (
                branch_id, date, temperature, temp_min, temp_max,
                precipitation, humidity, cloud_cover, weather_condition, source, recorded_at
            ) VALUES (
                :branch_id, :date, :temperature, :temp_min, :temp_max,
                :precipitation, :humidity, :cloud_cover, :weather_condition, :source, CURRENT_TIMESTAMP
            )
            ON CONFLICT(branch_id, date) DO UPDATE SET
                temperature = COALESCE(excluded.temperature, weather_observations.temperature),
                temp_min = COALESCE(excluded.temp_min, weather_observations.temp_min),
                temp_max = COALESCE(excluded.temp_max, weather_observations.temp_max),
                precipitation = excluded.precipitation,
                humidity = COALESCE(excluded.humidity, weather_observations.humidity),
                cloud_cover = excluded.cloud_cover,
                weather_condition = excluded.weather_condition,
                source = excluded.source,
                recorded_at = CURRENT_TIMESTAMP
            """,
            normalized,
        )
    return len(normalized)


# ---------------------------------------------------------------------------
# Events & Holidays
# ---------------------------------------------------------------------------

def get_events_holidays(
    branch_id: int | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
) -> list[dict[str, Any]]:
    """Return custom events and holidays, optionally filtered by branch and date range."""
    clauses: list[str] = []
    params: list[Any] = []
    if branch_id is not None:
        clauses.append("branch_id = ?")
        params.append(branch_id)
    if start_date:
        clauses.append("date >= ?")
        params.append(start_date)
    if end_date:
        clauses.append("date <= ?")
        params.append(end_date)
    where = f"WHERE {' AND '.join(clauses)} " if clauses else ""
    with get_connection() as conn:
        rows = conn.execute(
            f"""
            SELECT id, branch_id, date, name, event_type, impact_multiplier, notes
            FROM events_holidays
            {where}
            ORDER BY date ASC, name ASC
            """,
            params,
        ).fetchall()
        return [dict(r) for r in rows]


def upsert_events_holidays(events: list[dict[str, Any]], branch_id: int = 1) -> int:
    """Insert or update events/holidays."""
    if not events:
        return 0
    normalized = [
        {
            "branch_id": int(e.get("branch_id") or branch_id),
            "date": e["date"],
            "name": e["name"],
            "event_type": e.get("event_type", "holiday"),
            "impact_multiplier": float(e.get("impact_multiplier", 1.15)),
            "notes": e.get("notes", ""),
        }
        for e in events
    ]
    with get_connection() as conn:
        conn.executemany(
            """
            INSERT INTO events_holidays (branch_id, date, name, event_type, impact_multiplier, notes)
            VALUES (:branch_id, :date, :name, :event_type, :impact_multiplier, :notes)
            ON CONFLICT(branch_id, date, name) DO UPDATE SET
                event_type = excluded.event_type,
                impact_multiplier = excluded.impact_multiplier,
                notes = excluded.notes
            """,
            normalized,
        )
    return len(normalized)


def delete_event_holiday(event_id: int) -> int:
    """Delete an event/holiday by ID."""
    with get_connection() as conn:
        cur = conn.execute("DELETE FROM events_holidays WHERE id = ?", (event_id,))
        return cur.rowcount


# ---------------------------------------------------------------------------
# Upload History, Reset & Handover Notes
# ---------------------------------------------------------------------------

def get_upload_history() -> list[dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT id, filename, rows_processed, uploaded_at FROM upload_history ORDER BY id DESC LIMIT 10"
        ).fetchall()
        return [dict(r) for r in rows]


def clear_sales_and_plans() -> None:
    with get_connection() as conn:
        conn.execute("DELETE FROM daily_sales")
        conn.execute("DELETE FROM preparation_plans")
        conn.execute("DELETE FROM upload_history")
        conn.execute("DELETE FROM handover_notes")


def save_handover(
    target_date: str,
    from_role: str,
    to_role: str,
    note: str,
    summary_text: str = "",
) -> dict[str, Any]:
    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO handover_notes (target_date, from_role, to_role, note, summary_text)
            VALUES (?, ?, ?, ?, ?)
            """,
            (target_date, from_role, to_role, note, summary_text),
        )
        row = conn.execute(
            "SELECT id, target_date, from_role, to_role, note, summary_text, created_at FROM handover_notes WHERE id = ?",
            (cur.lastrowid,),
        ).fetchone()
        return dict(row)


def get_handovers(limit: int = 20) -> list[dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, target_date, from_role, to_role, note, summary_text, created_at
            FROM handover_notes
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]
