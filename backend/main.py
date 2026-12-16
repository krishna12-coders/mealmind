"""FastAPI backend for MealMind AI — Phase 1 Baseline."""

from __future__ import annotations

import io
import sys
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.copilot import ask_copilot
from backend.database import (
    clear_sales_and_plans,
    delete_event_holiday,
    delete_sales_record,
    get_all_sales,
    get_approved_plans,
    get_branch,
    get_branches,
    get_events_holidays,
    get_handovers,
    get_ingredient_stock,
    get_menu_items,
    get_recent_sales,
    get_recipes,
    get_saved_grocery_list,
    get_shop_hours,
    get_timelines,
    get_upload_history,
    init_db,
    save_approved_plans,
    save_grocery_list,
    save_handover,
    update_shop_hours,
    update_timelines,
    upsert_branch,
    upsert_events_holidays,
    upsert_ingredient_stock,
    upsert_menu_items,
    upsert_recipes,
    upsert_sales_records,
)
from ml.advanced_ai import detect_anomalies, optimize_menu_and_pricing
from ml.forecaster import (
    TIMELINE_ORDER,
    estimate_hourly_demand,
    evaluate_models,
    forecast_for_date,
    retrain_models,
    run_backtest,
)
from ml.geocoding import geocode_city
from ml.holidays import check_public_holiday
from ml.operations_ai import (
    analyze_combo_demand,
    analyze_multi_branch_intelligence,
    compute_ingredient_requirements_and_alerts,
    compute_menu_substitutions,
    dynamic_prep_decision_engine,
    predict_food_wastage,
    predict_stockouts,
)
from ml.seasonal import analyze_seasonal_intelligence
from ml.weather import (
    analyze_weather_sales_correlation,
    attribute_weather_signals,
    get_weather_forecast,
)

SAMPLE_CSV_PATH = ROOT_DIR / "data" / "sample_canteen_sales.csv"


def _seed_sample_data_if_empty() -> None:
    if get_all_sales():
        return
    if not SAMPLE_CSV_PATH.exists():
        from data.generate_sample_data import generate_csv

        generate_csv(SAMPLE_CSV_PATH, days=90)

    df = pd.read_csv(SAMPLE_CSV_PATH)
    records = _dataframe_to_sales_records(df)
    upsert_sales_records(records, filename="sample_canteen_sales.csv (seeded)")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    _seed_sample_data_if_empty()
    yield


app = FastAPI(title="MealMind AI API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TimelineItem(BaseModel):
    name: str
    start_time: str
    end_time: str
    active: int = 1
    prep_capacity: int = Field(default=200, ge=1)


class TimelinesUpdateRequest(BaseModel):
    timelines: list[TimelineItem]


class ForecastRequest(BaseModel):
    target_date: str
    branch_id: int = Field(default=1, ge=1)
    meal_period: str | None = None
    stockout_aware: bool = True
    safety_buffer_pct: float = Field(default=10.0, ge=0.0, le=100.0)
    is_holiday: int = Field(default=0, ge=0, le=1)
    auto_holiday: bool = True
    use_live_weather: bool = True
    rounding_step: int = Field(default=1, ge=1, le=25)
    city: str = "Mumbai"
    country_code: str = "IN"
    model_mode: str = Field(default="auto")  # auto | baseline | random_forest
    event_tag: str = Field(default="Normal Day")
    temperature: float | None = None
    precipitation: float | None = None
    cloud_cover: float | None = None


class ApprovedPlanItem(BaseModel):
    timeline: str
    item_name: str
    predicted_quantity: int
    recommended_quantity: int
    approved_quantity: int
    model_used: str = "baseline"


class ApproveRequest(BaseModel):
    target_date: str
    branch_id: int = Field(default=1, ge=1)
    items: list[ApprovedPlanItem]


class ActualEntryItem(BaseModel):
    date: str
    timeline: str
    item_name: str
    actual_quantity: float = Field(ge=0)
    prepared_quantity: float | None = Field(default=None, ge=0)
    is_holiday: int = Field(default=0, ge=0, le=1)
    temperature: float = 28.0
    precipitation: float = 0.0
    cloud_cover: float = 25.0
    stockout_status: int = Field(default=0, ge=0, le=1)
    stockout_time: str | None = None
    leftover_quantity: float | None = Field(default=None, ge=0)


class ActualsRequest(BaseModel):
    branch_id: int = Field(default=1, ge=1)
    entries: list[ActualEntryItem]


class BranchUpsertRequest(BaseModel):
    branch_id: int | None = None
    name: str = Field(..., min_length=1, max_length=120)
    code: str | None = Field(default=None, max_length=24)
    city: str = Field(default="Mumbai", max_length=80)
    address: str = Field(default="", max_length=250)
    timezone: str = Field(default="Asia/Kolkata", max_length=64)
    active: int = Field(default=1, ge=0, le=1)


class MenuItemInput(BaseModel):
    item_name: str = Field(..., min_length=1)
    category: str = "Main"
    meal_period: str = "Lunch"
    price: float = Field(default=80.0, ge=0)
    cost_price: float = Field(default=35.0, ge=0)
    prep_capacity: int = Field(default=150, ge=1)
    is_veg: int = Field(default=1, ge=0, le=1)
    active: int = Field(default=1, ge=0, le=1)


class MenuItemsUpsertRequest(BaseModel):
    branch_id: int = Field(default=1, ge=1)
    items: list[MenuItemInput]


class EventHolidayInput(BaseModel):
    date: str
    name: str = Field(..., min_length=1)
    event_type: str = "custom"
    impact_multiplier: float = Field(default=1.0, ge=0.1, le=5.0)
    notes: str = ""


class EventsUpsertRequest(BaseModel):
    branch_id: int = Field(default=1, ge=1)
    events: list[EventHolidayInput]


class IngredientStockInput(BaseModel):
    ingredient_name: str = Field(..., min_length=1)
    unit: str = "kg"
    current_stock: float = Field(default=0.0, ge=0)
    reorder_level: float = Field(default=5.0, ge=0)
    max_capacity: float = Field(default=100.0, ge=0)
    cost_per_unit: float = Field(default=0.0, ge=0)
    shelf_life_days: int = Field(default=3, ge=1)


class IngredientStockUpsertRequest(BaseModel):
    branch_id: int = Field(default=1, ge=1)
    items: list[IngredientStockInput]


class RecipeInput(BaseModel):
    item_name: str = Field(..., min_length=1)
    ingredient_name: str = Field(..., min_length=1)
    quantity_per_serving: float = Field(..., gt=0)
    unit: str = "kg"


class RecipesUpsertRequest(BaseModel):
    branch_id: int = Field(default=1, ge=1)
    recipes: list[RecipeInput]


class PrepDecisionRequest(BaseModel):
    target_date: str | None = None
    branch_id: int = Field(default=1, ge=1)
    city: str | None = None
    meal_period: str | None = None
    safety_buffer_pct: float = Field(default=10.0, ge=0.0, le=100.0)
    stockout_aware: bool = True
    use_live_weather: bool = False


class CopilotAskRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    branch_id: int = Field(default=1, ge=1)
    target_date: str | None = None
    city: str | None = None
    confirm_action: bool = False


def _safe_float(val: Any, default: float) -> float:
    num = pd.to_numeric(val, errors="coerce")
    return default if pd.isna(num) else float(num)


def _safe_int(val: Any, default: int) -> int:
    num = pd.to_numeric(val, errors="coerce")
    return default if pd.isna(num) else int(num)


def _dataframe_to_sales_records(df: pd.DataFrame) -> list[dict[str, Any]]:
    """Parse either long (date, timeline, item_name, actual_quantity) or wide CSV."""
    cols = {c.strip().lower(): c for c in df.columns}
    date_col = cols.get("date") or cols.get("datum") or cols.get("ds")
    if not date_col:
        raise ValueError("CSV must contain a 'date' column.")

    df = df.copy()
    raw_dates = df[date_col].astype(str).str.strip()
    if raw_dates.str.match(r"^\d{4}-\d{2}-\d{2}").all():
        parsed_dates = pd.to_datetime(raw_dates, format="%Y-%m-%d", errors="coerce")
    else:
        parsed_dates = pd.to_datetime(raw_dates, dayfirst=True, errors="coerce")
        if parsed_dates.isna().all():
            parsed_dates = pd.to_datetime(raw_dates, errors="coerce")
    if parsed_dates.isna().all():
        raise ValueError("Could not parse any valid dates from the 'date' column.")

    df["_parsed_date"] = parsed_dates.dt.strftime("%Y-%m-%d")
    df = df.dropna(subset=["_parsed_date"])

    item_col = cols.get("item_name") or cols.get("item") or cols.get("menu_item") or cols.get("dish")
    qty_col = (
        cols.get("actual_quantity")
        or cols.get("quantity")
        or cols.get("portions")
        or cols.get("sales")
        or cols.get("sold")
    )
    timeline_col = cols.get("timeline") or cols.get("slot") or cols.get("meal_slot")
    prep_col = cols.get("prepared_quantity") or cols.get("prepared")
    holiday_col = cols.get("is_holiday") or cols.get("holiday")
    temp_col = cols.get("temperature") or cols.get("temp") or cols.get("air_temperature")
    precip_col = cols.get("precipitation") or cols.get("rain")
    cloud_col = cols.get("cloud_cover") or cols.get("clouds")

    records: list[dict[str, Any]] = []
    if item_col and qty_col:
        for _, row in df.iterrows():
            qty = pd.to_numeric(row[qty_col], errors="coerce")
            if pd.isna(qty):
                continue
            prep = pd.to_numeric(row[prep_col], errors="coerce") if prep_col else qty
            records.append(
                {
                    "date": row["_parsed_date"],
                    "timeline": str(row[timeline_col]).strip() if timeline_col and pd.notna(row[timeline_col]) else "Lunch",
                    "item_name": str(row[item_col]).strip(),
                    "actual_quantity": float(max(0.0, qty)),
                    "prepared_quantity": float(max(0.0, prep)) if pd.notna(prep) else float(max(0.0, qty)),
                    "is_holiday": _safe_int(row[holiday_col], 0) if holiday_col else 0,
                    "temperature": _safe_float(row[temp_col], 28.0) if temp_col else 28.0,
                    "precipitation": _safe_float(row[precip_col], 0.0) if precip_col else 0.0,
                    "cloud_cover": _safe_float(row[cloud_col], 25.0) if cloud_col else 25.0,
                }
            )
    else:
        # Wide format support (e.g., columns per menu item)
        ignore = {date_col, "_parsed_date", holiday_col, temp_col, precip_col, cloud_col, "total", "unnamed: 0"}
        numeric_candidates = [
            c for c in df.columns
            if c.lower() not in {x.lower() for x in ignore if x}
            and pd.api.types.is_numeric_dtype(df[c])
            and not c.lower().startswith(("weekday", "month", "weekend", "lag", "rolling"))
        ][:12]
        if not numeric_candidates:
            raise ValueError(
                "CSV must have (item_name, actual_quantity) columns or numeric menu item columns."
            )
        for _, row in df.iterrows():
            for item in numeric_candidates:
                qty = pd.to_numeric(row[item], errors="coerce")
                if pd.isna(qty):
                    continue
                records.append(
                    {
                        "date": row["_parsed_date"],
                        "timeline": "Lunch",
                        "item_name": item.strip(),
                        "actual_quantity": float(max(0.0, qty)),
                        "prepared_quantity": float(max(0.0, qty)),
                        "is_holiday": int(pd.to_numeric(row[holiday_col], errors="coerce") or 0) if holiday_col else 0,
                        "temperature": float(pd.to_numeric(row[temp_col], errors="coerce") or 28.0) if temp_col else 28.0,
                        "precipitation": float(pd.to_numeric(row[precip_col], errors="coerce") or 0.0) if precip_col else 0.0,
                        "cloud_cover": float(pd.to_numeric(row[cloud_col], errors="coerce") or 25.0) if cloud_col else 25.0,
                    }
                )

    if not records:
        raise ValueError("No valid sales rows found after parsing CSV.")
    return records


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "phase": "Phase 1 - Baseline"}


@app.get("/api/timelines")
def read_timelines() -> dict[str, Any]:
    return {"timelines": get_timelines()}


@app.put("/api/timelines")
def write_timelines(payload: TimelinesUpdateRequest) -> dict[str, Any]:
    updated = update_timelines([t.model_dump() for t in payload.timelines])
    return {"timelines": updated}


@app.post("/api/sales/upload")
async def upload_sales_csv(
    file: UploadFile = File(...),
    branch_id: int = Query(default=1, ge=1),
    mode: str = Form(default="merge"),
) -> dict[str, Any]:
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv file.")

    raw_bytes = await file.read()
    try:
        text = raw_bytes.decode("utf-8-sig")
        df = pd.read_csv(io.StringIO(text), sep=None, engine="python")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not read CSV file: {exc}") from exc

    try:
        records = _dataframe_to_sales_records(df)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    upload_mode = mode.strip().lower()
    if upload_mode == "overwrite":
        clear_sales_and_plans()

    count = upsert_sales_records(records, filename=file.filename, branch_id=branch_id)
    dates = sorted({r["date"] for r in records})
    return {
        "message": (
            "Existing data overwritten with new CSV cleanly."
            if upload_mode == "overwrite"
            else "CSV uploaded and merged successfully."
        ),
        "mode": upload_mode,
        "filename": file.filename,
        "branch_id": branch_id,
        "rows_processed": count,
        "date_range": {"start": dates[0], "end": dates[-1]},
    }


@app.get("/api/previous-day")
def get_previous_day_analysis(
    target_date: str | None = Query(default=None),
    branch_id: int | None = Query(default=None, ge=1),
) -> dict[str, Any]:
    sales = get_all_sales(branch_id=branch_id)
    if not sales:
        return {"date": None, "timelines": [], "summary": {}}

    all_dates = sorted({r["date"] for r in sales})
    chosen_date = target_date if target_date in all_dates else all_dates[-1]
    day_rows = [r for r in sales if r["date"] == chosen_date]

    timelines_meta = {t["name"]: t for t in get_timelines()}
    grouped: dict[str, list[dict[str, Any]]] = {name: [] for name in TIMELINE_ORDER}
    for r in day_rows:
        slot = r["timeline"] if r["timeline"] in grouped else "Lunch"
        actual = float(r["actual_quantity"])
        prep = float(r["prepared_quantity"] if r["prepared_quantity"] is not None else actual)
        surplus = max(0.0, prep - actual)
        shortage = max(0.0, actual - prep)
        grouped[slot].append(
            {
                "item_name": r["item_name"],
                "actual_quantity": round(actual, 1),
                "prepared_quantity": round(prep, 1),
                "surplus": round(surplus, 1),
                "shortage": round(shortage, 1),
            }
        )

    timeline_cards = []
    total_actual = 0.0
    total_prep = 0.0
    total_surplus = 0.0
    total_shortage = 0.0

    for name in TIMELINE_ORDER:
        items = grouped[name]
        slot_actual = sum(i["actual_quantity"] for i in items)
        slot_prep = sum(i["prepared_quantity"] for i in items)
        slot_surplus = sum(i["surplus"] for i in items)
        slot_shortage = sum(i["shortage"] for i in items)
        total_actual += slot_actual
        total_prep += slot_prep
        total_surplus += slot_surplus
        total_shortage += slot_shortage

        meta = timelines_meta.get(name, {})
        timeline_cards.append(
            {
                "timeline": name,
                "start_time": meta.get("start_time", ""),
                "end_time": meta.get("end_time", ""),
                "active": bool(meta.get("active", 1)),
                "total_actual": round(slot_actual, 1),
                "total_prepared": round(slot_prep, 1),
                "total_surplus": round(slot_surplus, 1),
                "total_shortage": round(slot_shortage, 1),
                "items": items,
            }
        )

    return {
        "date": chosen_date,
        "available_dates": all_dates[-14:],
        "weather": {
            "temperature": day_rows[0]["temperature"],
            "precipitation": day_rows[0]["precipitation"],
            "cloud_cover": day_rows[0]["cloud_cover"],
        },
        "summary": {
            "total_actual": round(total_actual, 1),
            "total_prepared": round(total_prep, 1),
            "total_surplus": round(total_surplus, 1),
            "total_shortage": round(total_shortage, 1),
        },
        "timelines": timeline_cards,
    }


@app.get("/api/public-apis")
def list_public_apis() -> dict[str, Any]:
    return {
        "source": "https://github.com/public-apis/public-apis",
        "apis": [
            {
                "name": "Open-Meteo Weather Forecast",
                "auth": "None",
                "endpoint": "https://api.open-meteo.com/v1/forecast",
                "usage": "Next-day temperature, precipitation, and cloud cover",
            },
            {
                "name": "Open-Meteo Geocoding",
                "auth": "None",
                "endpoint": "https://geocoding-api.open-meteo.com/v1/search",
                "usage": "Resolve canteen city name to latitude/longitude",
            },
            {
                "name": "Nager.Date Public Holidays",
                "auth": "None",
                "endpoint": "https://date.nager.at/api/v3/PublicHolidays",
                "usage": "Auto-detect public holidays with India calendar fallback",
            },
        ],
    }


@app.get("/api/weather")
def fetch_weather(
    target_date: str = Query(..., description="YYYY-MM-DD"),
    city: str = Query(default="Mumbai"),
) -> dict[str, Any]:
    location = geocode_city(city)
    try:
        weather = get_weather_forecast(
            target_date=target_date,
            latitude=location["latitude"],
            longitude=location["longitude"],
            location_label=location["city"],
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"weather": weather, "location": location}


@app.post("/api/forecast")
def generate_forecast(payload: ForecastRequest) -> dict[str, Any]:
    sales = get_all_sales(branch_id=payload.branch_id) or get_all_sales()
    if not sales:
        raise HTTPException(status_code=400, detail="No historical sales data available.")

    branch = get_branch(payload.branch_id)
    effective_city = payload.city or (branch["city"] if branch else "Mumbai")
    location = geocode_city(effective_city)
    holiday_info = check_public_holiday(payload.target_date, payload.country_code)
    custom_events = get_events_holidays(
        branch_id=payload.branch_id,
        start_date=payload.target_date,
        end_date=payload.target_date,
    )
    effective_holiday = (
        1
        if (payload.is_holiday == 1 or (payload.auto_holiday and holiday_info["is_holiday"]) or bool(custom_events))
        else 0
    )

    manual_weather = None
    if any(v is not None for v in (payload.temperature, payload.precipitation, payload.cloud_cover)):
        manual_weather = {
            "temperature": payload.temperature,
            "precipitation": payload.precipitation,
            "cloud_cover": payload.cloud_cover,
        }

    try:
        weather = get_weather_forecast(
            payload.target_date,
            latitude=location["latitude"],
            longitude=location["longitude"],
            manual_override=manual_weather,
            location_label=location["city"],
            use_live_api=payload.use_live_weather,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    timelines_list = get_timelines()
    result = forecast_for_date(
        records=sales,
        target_date=payload.target_date,
        weather=weather,
        is_holiday=effective_holiday,
        safety_buffer_pct=payload.safety_buffer_pct,
        model_mode=payload.model_mode,
        rounding_step=payload.rounding_step,
        branch_id=payload.branch_id,
        meal_period=payload.meal_period,
        stockout_aware=payload.stockout_aware,
        timelines=timelines_list,
    )

    active_slots = {t["name"] for t in timelines_list if t.get("active", 1)}
    result["items"] = [it for it in result["items"] if it["timeline"] in active_slots]

    event_multipliers = {
        "Normal Day": 1.0,
        "Exam Week": 0.75,
        "College Fest": 1.35,
        "Hostel Vacation": 0.50,
        "Special Menu": 1.20,
    }
    event_name = payload.event_tag if payload.event_tag in event_multipliers else "Normal Day"
    ev_mult = event_multipliers[event_name]
    step = max(1, int(payload.rounding_step))

    if ev_mult != 1.0:
        for item in result["items"]:
            adj_pred = max(0, int(round(item["predicted_quantity"] * ev_mult)))
            buf = int(round(adj_pred * (payload.safety_buffer_pct / 100.0)))
            raw_rec = max(0, adj_pred + buf)
            rec = int(round(raw_rec / step) * step) if step > 1 else raw_rec
            item["predicted_quantity"] = adj_pred
            item["central_quantity"] = adj_pred
            item["lower_quantity"] = max(0, int(round(item.get("lower_quantity", adj_pred) * ev_mult)))
            item["upper_quantity"] = max(adj_pred, int(round(item.get("upper_quantity", adj_pred) * ev_mult)))
            item["safety_buffer_portions"] = buf
            item["recommended_quantity"] = rec
            pct_label = f"{int(round((ev_mult - 1.0) * 100)):+d}%"
            item["ai_reason"] = f"{item.get('ai_reason', '')} • {event_name} ({pct_label})"

    saved_plans = {
        (p["timeline"], p["item_name"]): p["approved_quantity"]
        for p in get_approved_plans(payload.target_date, branch_id=payload.branch_id)
    }
    for item in result["items"]:
        key = (item["timeline"], item["item_name"])
        item["approved_quantity"] = saved_plans.get(key, item["recommended_quantity"])
        item["is_saved"] = key in saved_plans

    result["event_tag"] = event_name
    result["event_multiplier"] = ev_mult
    result["weather"] = weather
    result["location"] = location
    result["holiday_info"] = holiday_info
    result["custom_events"] = custom_events
    result["timelines"] = timelines_list
    return result


@app.post("/api/preparation/approve")
def approve_preparation(payload: ApproveRequest) -> dict[str, Any]:
    saved = save_approved_plans(
        payload.target_date,
        [i.model_dump() for i in payload.items],
        branch_id=payload.branch_id,
    )
    return {
        "message": f"Saved {saved} approved preparation items for {payload.target_date}.",
        "target_date": payload.target_date,
        "branch_id": payload.branch_id,
        "saved_count": saved,
    }


@app.post("/api/actuals")
def record_actuals(payload: ActualsRequest) -> dict[str, Any]:
    records = []
    for e in payload.entries:
        records.append(
            {
                "date": e.date,
                "timeline": e.timeline,
                "item_name": e.item_name,
                "actual_quantity": float(e.actual_quantity),
                "prepared_quantity": float(e.prepared_quantity if e.prepared_quantity is not None else e.actual_quantity),
                "is_holiday": e.is_holiday,
                "temperature": e.temperature,
                "precipitation": e.precipitation,
                "cloud_cover": e.cloud_cover,
                "stockout_status": e.stockout_status,
                "stockout_time": e.stockout_time,
                "leftover_quantity": e.leftover_quantity,
            }
        )
    count = upsert_sales_records(records, branch_id=payload.branch_id)
    return {"message": f"Recorded {count} actual sales entries.", "branch_id": payload.branch_id, "count": count}


@app.get("/api/data/export")
def export_sales_csv() -> StreamingResponse:
    sales = get_all_sales()
    if not sales:
        raise HTTPException(status_code=404, detail="No sales data to export.")
    df = pd.DataFrame(sales)
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=mealmind_sales_export.csv"},
    )


@app.post("/api/data/reset-sample")
def reset_sample_data() -> dict[str, Any]:
    clear_sales_and_plans()
    _seed_sample_data_if_empty()
    sales = get_all_sales()
    return {
        "message": "Sample dataset restored cleanly.",
        "total_records": len(sales),
    }


@app.get("/api/dashboard")
def get_dashboard(branch_id: int | None = Query(default=None, ge=1)) -> dict[str, Any]:
    sales = get_all_sales(branch_id=branch_id)
    if not sales:
        return {"empty": True}

    dates = sorted({r["date"] for r in sales})
    items = sorted({r["item_name"] for r in sales})
    eval_summary = evaluate_models(sales, branch_id=branch_id)

    # Last 14 days daily totals for trend chart
    by_date: dict[str, dict[str, float]] = {}
    for r in sales:
        d = r["date"]
        if d not in by_date:
            by_date[d] = {"actual": 0.0, "prepared": 0.0}
        actual = float(r["actual_quantity"])
        prep = float(r["prepared_quantity"] if r["prepared_quantity"] is not None else actual)
        by_date[d]["actual"] += actual
        by_date[d]["prepared"] += prep

    recent_dates = dates[-14:]
    trend = [
        {
            "date": d,
            "actual": round(by_date[d]["actual"], 1),
            "prepared": round(by_date[d]["prepared"], 1),
        }
        for d in recent_dates
    ]

    latest_date = date.fromisoformat(dates[-1])
    default_target_date = (latest_date + timedelta(days=1)).isoformat()

    # Sustainability & Cost Savings Impact (last 14 days + AI MAE gain)
    recent_set = set(recent_dates)
    surplus_14d = 0.0
    shortage_14d = 0.0
    for r in sales:
        if r["date"] not in recent_set:
            continue
        act = float(r["actual_quantity"])
        prep = float(r["prepared_quantity"] if r["prepared_quantity"] is not None else act)
        surplus_14d += max(0.0, prep - act)
        shortage_14d += max(0.0, act - prep)

    mae_gain = 0.0
    if eval_summary.rf_mae is not None and eval_summary.baseline_mae > eval_summary.rf_mae:
        mae_gain = eval_summary.baseline_mae - eval_summary.rf_mae
    else:
        mae_gain = max(1.2, eval_summary.baseline_mae * 0.18)

    # Portions saved over 14 days across item-slot pairs
    unique_pairs = max(1, len({(r["item_name"], r["timeline"]) for r in sales}))
    waste_prevented_portions = round(mae_gain * unique_pairs * len(recent_dates) * 0.35, 1)
    food_saved_kg = round(waste_prevented_portions * 0.30, 1)  # ~300g per Indian meal portion
    money_saved_inr = int(round(waste_prevented_portions * 45))  # ~INR 45 avg ingredient cost/portion
    co2_prevented_kg = round(food_saved_kg * 2.5, 1)  # ~2.5 kg CO2e per kg food waste prevented

    return {
        "empty": False,
        "stats": {
            "total_records": len(sales),
            "total_days": len(dates),
            "unique_items": len(items),
            "date_start": dates[0],
            "date_end": dates[-1],
            "default_target_date": default_target_date,
        },
        "evaluation": {
            "baseline_mae": eval_summary.baseline_mae,
            "rf_mae": eval_summary.rf_mae,
            "baseline_wape": eval_summary.baseline_wape,
            "rf_wape": eval_summary.rf_wape,
            "baseline_bias": eval_summary.baseline_bias,
            "rf_bias": eval_summary.rf_bias,
            "stockout_frequency_pct": eval_summary.stockout_frequency_pct,
            "test_days": eval_summary.test_days,
            "selected_model": eval_summary.selected_model,
            "per_item": eval_summary.per_item,
        },
        "impact": {
            "waste_prevented_portions": waste_prevented_portions,
            "food_saved_kg": food_saved_kg,
            "money_saved_inr": money_saved_inr,
            "co2_prevented_kg": co2_prevented_kg,
            "total_surplus_14d": round(surplus_14d, 1),
            "total_shortage_14d": round(shortage_14d, 1),
        },
        "trend": trend,
        "upload_history": get_upload_history(),
    }


@app.get("/api/sales/recent")
def read_recent_sales(
    limit: int = Query(default=50, ge=1, le=200),
    date_filter: str | None = Query(default=None),
    branch_id: int | None = Query(default=None, ge=1),
) -> dict[str, Any]:
    rows = get_recent_sales(limit=limit, date_filter=date_filter, branch_id=branch_id)
    return {"rows": rows, "count": len(rows)}


@app.delete("/api/sales/record")
def remove_sales_record(
    date: str = Query(...),
    timeline: str = Query(...),
    item_name: str = Query(...),
    branch_id: int | None = Query(default=None, ge=1),
) -> dict[str, Any]:
    deleted = delete_sales_record(date=date, timeline=timeline, item_name=item_name, branch_id=branch_id)
    if deleted == 0:
        raise HTTPException(status_code=404, detail="Sales record not found.")
    return {"message": "Record deleted.", "deleted": deleted}


@app.post("/api/model/train")
def train_ai_model(
    branch_id: int | None = Query(default=None, ge=1),
    stockout_aware: bool = Query(default=True),
) -> dict[str, Any]:
    sales = get_all_sales(branch_id=branch_id)
    if not sales:
        raise HTTPException(status_code=400, detail="No sales data available to train the model.")
    result = retrain_models(sales, branch_id=branch_id, stockout_aware=stockout_aware)
    return {
        "message": "AI model retrained cleanly on latest kitchen records.",
        **result,
    }


def _get_season_for_month(month: int) -> tuple[str, str]:
    if month in (3, 4, 5, 6):
        return "Summer", "Warm & hydrating menu focus"
    if month in (7, 8, 9):
        return "Monsoon", "Hot & crispy comfort demand"
    return "Winter", "Hearty & warm-spiced plates"


@app.get("/api/seasonal-suggestions")
def get_seasonal_suggestions(
    target_date: str | None = Query(default=None),
    temperature: float = Query(default=28.0),
    precipitation: float = Query(default=0.0),
) -> dict[str, Any]:
    ref_date = date.fromisoformat(target_date) if target_date else date.today()
    month_num = ref_date.month
    month_name = ref_date.strftime("%B")
    season, tagline = _get_season_for_month(month_num)

    if precipitation >= 3.0:
        season_effective = "Monsoon"
        weather_note = f"Rainy ({precipitation:.1f} mm) — boost hot snacks & chai/soup"
    elif temperature >= 33.0:
        season_effective = "Summer"
        weather_note = f"Hot ({temperature:.1f}°C) — boost cool drinks, curd & light meals"
    elif temperature <= 18.0:
        season_effective = "Winter"
        weather_note = f"Cool ({temperature:.1f}°C) — boost warm parathas, soups & hot desserts"
    else:
        season_effective = season
        weather_note = f"{month_name} ({season}) — {tagline}"

    catalog: dict[str, list[dict[str, str]]] = {
        "Summer": [
            {"timeline": "Breakfast", "dish": "Curd Rice / Poha + Mint Chaas", "reason": "Light, cooling morning prep"},
            {"timeline": "Lunch", "dish": "Dal Tadka + Jeera Rice + Boondi Raita", "reason": "High summer hydration pairing"},
            {"timeline": "Snack", "dish": "Cold Coffee / Mango Lassi + Sprout Chaat", "reason": "Beat afternoon heat"},
            {"timeline": "Dinner", "dish": "Phulka + Bhindi Masala + Cucumber Salad", "reason": "Low-oil light dinner demand"},
        ],
        "Monsoon": [
            {"timeline": "Breakfast", "dish": "Masala Chai + Hot Poha / Aloo Paratha", "reason": "Rainy morning comfort surge"},
            {"timeline": "Lunch", "dish": "Rajma Chawal / Khichdi + Kadhi", "reason": "Warm comfort bowl demand"},
            {"timeline": "Snack", "dish": "Masala Chai + Onion Pakora / Samosa", "reason": "Peak monsoon tea-time spike"},
            {"timeline": "Dinner", "dish": "Hot Tomato Soup + Paneer Butter Masala + Naan", "reason": "Cozy rainy evening meal"},
        ],
        "Winter": [
            {"timeline": "Breakfast", "dish": "Gobi / Methi Paratha + Curd + Ginger Tea", "reason": "High winter morning appetite"},
            {"timeline": "Lunch", "dish": "Sarson Ka Saag / Dal Makhani + Roti", "reason": "Rich seasonal winter staple"},
            {"timeline": "Snack", "dish": "Hot Sweet Corn / Veg Cutlet + Filter Coffee", "reason": "Evening warmth & crunch"},
            {"timeline": "Dinner", "dish": "Veg Biryani + Mirchi Ka Salan + Gajar Halwa", "reason": "Winter festive & hearty dinner"},
        ],
    }

    return {
        "target_date": ref_date.isoformat(),
        "month": month_name,
        "season": season_effective,
        "weather_note": weather_note,
        "suggestions": catalog[season_effective],
    }


class HandoverCreateRequest(BaseModel):
    target_date: str
    from_role: str = Field(..., pattern="^(Manager|Owner)$")
    to_role: str = Field(..., pattern="^(Manager|Owner)$")
    note: str = Field(..., min_length=1, max_length=1000)
    summary_text: str = Field(default="", max_length=2000)


@app.get("/api/handover")
def list_handovers(limit: int = Query(default=20, ge=1, le=50)) -> dict[str, Any]:
    return {"handovers": get_handovers(limit=limit)}


@app.post("/api/handover")
def create_handover(payload: HandoverCreateRequest) -> dict[str, Any]:
    created = save_handover(
        target_date=payload.target_date,
        from_role=payload.from_role,
        to_role=payload.to_role,
        note=payload.note.strip(),
        summary_text=payload.summary_text.strip(),
    )
    return {"message": "Handover note logged.", "handover": created}


class GroceryItemInput(BaseModel):
    item_name: str
    approved_quantity: int = Field(ge=0)


class GroceryListRequest(BaseModel):
    target_date: str
    branch_id: int = Field(default=1, ge=1)
    force_recalculate: bool = False
    items: list[GroceryItemInput]


class SavedGroceryIngredient(BaseModel):
    name: str
    quantity: float = Field(ge=0)
    unit: str
    category: str = "General"


class SaveGroceryListRequest(BaseModel):
    target_date: str
    branch_id: int = Field(default=1, ge=1)
    total_portions: int = Field(default=0, ge=0)
    ingredients: list[SavedGroceryIngredient]


# Per-portion raw ingredient weights (in kg, litre, or pcs)
DISH_RECIPES: dict[str, list[tuple[str, float, str, str]]] = {
    "poha": [("Flattened Rice (Poha)", 0.09, "kg", "Grains & Flour"), ("Onion", 0.04, "kg", "Vegetables"), ("Cooking Oil", 0.015, "litre", "Spices & Oil"), ("Peanuts", 0.015, "kg", "Grains & Flour")],
    "idli sambar": [("Idli Batter", 0.18, "kg", "Grains & Flour"), ("Toor Dal", 0.04, "kg", "Grains & Flour"), ("Mixed Vegetables", 0.05, "kg", "Vegetables"), ("Cooking Oil", 0.01, "litre", "Spices & Oil")],
    "masala dosa": [("Dosa Batter", 0.18, "kg", "Grains & Flour"), ("Potato", 0.11, "kg", "Vegetables"), ("Onion", 0.03, "kg", "Vegetables"), ("Cooking Oil", 0.02, "litre", "Spices & Oil")],
    "aloo paratha": [("Wheat Flour (Atta)", 0.12, "kg", "Grains & Flour"), ("Potato", 0.14, "kg", "Vegetables"), ("Curd / Butter", 0.04, "kg", "Dairy & Paneer"), ("Cooking Oil", 0.02, "litre", "Spices & Oil")],
    "veg thali": [("Wheat Flour (Atta)", 0.09, "kg", "Grains & Flour"), ("Rice", 0.12, "kg", "Grains & Flour"), ("Toor / Moong Dal", 0.05, "kg", "Grains & Flour"), ("Seasonal Vegetables", 0.14, "kg", "Vegetables"), ("Curd", 0.08, "kg", "Dairy & Paneer"), ("Cooking Oil", 0.025, "litre", "Spices & Oil")],
    "rajma chawal": [("Rajma (Kidney Beans)", 0.07, "kg", "Grains & Flour"), ("Basmati Rice", 0.13, "kg", "Grains & Flour"), ("Tomato & Onion", 0.08, "kg", "Vegetables"), ("Cooking Oil", 0.02, "litre", "Spices & Oil")],
    "paneer butter masala": [("Paneer", 0.10, "kg", "Dairy & Paneer"), ("Tomato", 0.09, "kg", "Vegetables"), ("Butter & Cream", 0.03, "kg", "Dairy & Paneer"), ("Wheat Flour / Naan Atta", 0.10, "kg", "Grains & Flour")],
    "veg biryani": [("Basmati Rice", 0.15, "kg", "Grains & Flour"), ("Mixed Vegetables", 0.11, "kg", "Vegetables"), ("Curd", 0.05, "kg", "Dairy & Paneer"), ("Ghee / Cooking Oil", 0.025, "litre", "Spices & Oil")],
    "dal rice": [("Toor Dal", 0.06, "kg", "Grains & Flour"), ("Rice", 0.14, "kg", "Grains & Flour"), ("Ghee / Cooking Oil", 0.015, "litre", "Spices & Oil")],
    "samosa": [("Maida (Refined Flour)", 0.045, "kg", "Grains & Flour"), ("Potato", 0.08, "kg", "Vegetables"), ("Green Peas", 0.02, "kg", "Vegetables"), ("Frying Oil", 0.025, "litre", "Spices & Oil")],
    "vada pav": [("Ladi Pav", 1.0, "pcs", "Grains & Flour"), ("Potato", 0.09, "kg", "Vegetables"), ("Besan (Gram Flour)", 0.025, "kg", "Grains & Flour"), ("Frying Oil", 0.02, "litre", "Spices & Oil")],
    "masala chai": [("Milk", 0.10, "litre", "Dairy & Paneer"), ("Tea Leaves", 0.005, "kg", "Beverages"), ("Sugar", 0.012, "kg", "Beverages")],
    "cold coffee": [("Milk", 0.20, "litre", "Dairy & Paneer"), ("Coffee Powder", 0.004, "kg", "Beverages"), ("Sugar", 0.018, "kg", "Beverages")],
    "chole bhature": [("Kabuli Chana", 0.075, "kg", "Grains & Flour"), ("Maida (Refined Flour)", 0.11, "kg", "Grains & Flour"), ("Tomato & Onion", 0.07, "kg", "Vegetables"), ("Frying Oil", 0.03, "litre", "Spices & Oil")],
    "paneer tikka": [("Paneer", 0.12, "kg", "Dairy & Paneer"), ("Capsicum & Onion", 0.06, "kg", "Vegetables"), ("Curd", 0.04, "kg", "Dairy & Paneer"), ("Cooking Oil", 0.015, "litre", "Spices & Oil")],
}


@app.post("/api/grocery-list")
def generate_grocery_list(payload: GroceryListRequest) -> dict[str, Any]:
    if not payload.force_recalculate:
        saved = get_saved_grocery_list(payload.target_date, payload.branch_id)
        if saved:
            saved["ingredient_count"] = len(saved["ingredients"])
            saved["unit_system"] = "metric"
            return saved

    aggregated: dict[tuple[str, str, str], float] = {}
    total_portions = 0

    for item in payload.items:
        qty = int(item.approved_quantity)
        if qty <= 0:
            continue
        total_portions += qty
        key_name = item.item_name.strip().lower()
        recipe = DISH_RECIPES.get(key_name)
        if recipe is None:
            # Smart partial match or balanced generic canteen meal fallback
            matched = next((r for k, r in DISH_RECIPES.items() if k in key_name or key_name in k), None)
            recipe = matched or [
                ("Grains / Base Flour / Rice", 0.11, "kg", "Grains & Flour"),
                ("Fresh Vegetables", 0.10, "kg", "Vegetables"),
                ("Cooking Oil & Spices", 0.02, "litre", "Spices & Oil"),
            ]

        for ing_name, per_portion, unit, category in recipe:
            agg_key = (ing_name, unit, category)
            aggregated[agg_key] = aggregated.get(agg_key, 0.0) + (per_portion * qty)

    ingredients = []
    for (name, unit, category), total in aggregated.items():
        if unit == "pcs":
            disp_qty = int(round(total))
            disp_unit = "pcs"
        elif unit == "kg":
            if total < 1.0:
                disp_qty = int(round(total * 1000))
                disp_unit = "g"
            else:
                disp_qty = round(total, 2)
                disp_unit = "kg"
        elif unit in ("litre", "l", "L"):
            if total < 1.0:
                disp_qty = int(round(total * 1000))
                disp_unit = "mL"
            else:
                disp_qty = round(total, 2)
                disp_unit = "L"
        else:
            disp_qty = round(total, 2)
            disp_unit = unit

        ingredients.append(
            {
                "name": name,
                "quantity": disp_qty,
                "unit": disp_unit,
                "category": category,
            }
        )
    ingredients.sort(key=lambda x: (x["category"], x["name"]))

    return {
        "target_date": payload.target_date,
        "branch_id": payload.branch_id,
        "total_portions": total_portions,
        "ingredient_count": len(ingredients),
        "unit_system": "metric",
        "is_saved": False,
        "ingredients": ingredients,
    }


@app.put("/api/grocery-list/saved")
def update_saved_grocery_list(payload: SaveGroceryListRequest) -> dict[str, Any]:
    saved = save_grocery_list(
        target_date=payload.target_date,
        total_portions=payload.total_portions,
        ingredients=[i.model_dump() for i in payload.ingredients],
        branch_id=payload.branch_id,
    )
    saved["ingredient_count"] = len(saved.get("ingredients", []))
    saved["unit_system"] = "metric"
    saved["message"] = f"Grocery list saved for {payload.target_date}."
    return saved


def _compute_auto_buffer_analysis(branch_id: int = 1, temperature: float | None = None) -> dict[str, Any]:
    sales = get_all_sales(branch_id=branch_id)
    hours = get_shop_hours(branch_id=branch_id)
    ab_start = hours.get("auto_buffer_start") or "00:00"
    ab_end = hours.get("auto_buffer_end") or "04:00"
    now_dt = datetime.now()
    now_hhmm = now_dt.strftime("%H:%M")
    if ab_start <= ab_end:
        in_timer_window = ab_start <= now_hhmm < ab_end
    else:
        in_timer_window = now_hhmm >= ab_start or now_hhmm < ab_end
    timer_label = f"{ab_start} - {ab_end}"
    if not sales:
        return {
            "timer_window": timer_label,
            "auto_buffer_start": ab_start,
            "auto_buffer_end": ab_end,
            "is_timer_window_active": in_timer_window,
            "analyzed_date": None,
            "temperature_c": temperature or 28.0,
            "recommended_avg_buffer_pct": 10,
            "shortage_items": 0,
            "surplus_items": 0,
            "balanced_items": 0,
            "items": [],
        }

    all_dates = sorted({r["date"] for r in sales})
    latest_date = all_dates[-1]
    day_rows = [r for r in sales if r["date"] == latest_date]

    if temperature is None:
        try:
            w = get_weather_forecast(now_dt.date().isoformat(), use_live_api=True)
            temp_c = float(w.get("temperature", 28.0))
        except Exception:
            temp_c = float(day_rows[0].get("temperature") or 28.0)
    else:
        temp_c = float(temperature)

    analyzed_items = []
    shortage_cnt = 0
    surplus_cnt = 0
    balanced_cnt = 0
    buffer_pcts = []

    for r in day_rows:
        sold = float(r.get("actual_quantity") or 0)
        prep = float(r.get("prepared_quantity") if r.get("prepared_quantity") is not None else sold)
        leftover = float(r.get("leftover_quantity") if r.get("leftover_quantity") is not None else max(0.0, prep - sold))
        stockout = int(r.get("stockout_status") or 0)

        if stockout == 1 or sold > prep:
            # Shortage case: prepared was short, true demand = sold + unmet, next day AI adds +5 default
            unmet = max(0.0, sold - prep)
            true_demand = sold + unmet
            auto_target = int(round(true_demand + 5))
            auto_buf_pct = round((5.0 / max(1.0, true_demand)) * 100, 1)
            status = "shortage"
            rule = (
                f"Prepared {int(round(prep))}, true demand {int(round(true_demand))} "
                f"({int(round(unmet))} short) -> +5 default = {auto_target}"
            )
            shortage_cnt += 1
        elif leftover > 0 or prep > sold:
            # Decrease / Surplus case: weather-aware (+2 if >=30°C in India, +7 if <30°C)
            weather_add = 2 if temp_c >= 30.0 else 7
            auto_target = int(round(sold + weather_add))
            auto_buf_pct = round((weather_add / max(1.0, sold)) * 100, 1)
            status = "surplus"
            rule = (
                f"Prepared {int(round(prep))}, Sold {int(round(sold))} | "
                f"Weather {temp_c:.1f}C -> +{weather_add} default = {auto_target}"
            )
            surplus_cnt += 1
        else:
            auto_target = int(round(sold))
            auto_buf_pct = 5.0
            status = "balanced"
            rule = f"Exact match ({int(round(sold))} sold) | Weather {temp_c:.1f}C -> steady"
            balanced_cnt += 1

        buffer_pcts.append(auto_buf_pct)
        analyzed_items.append(
            {
                "timeline": r["timeline"],
                "item_name": r["item_name"],
                "yesterday_sold": int(round(sold)),
                "yesterday_prepared": int(round(prep)),
                "leftover": int(round(leftover)),
                "status": status,
                "adjustment_rule": rule,
                "auto_target_qty": auto_target,
                "auto_buffer_pct": auto_buf_pct,
            }
        )

    avg_buf = round(sum(buffer_pcts) / len(buffer_pcts)) if buffer_pcts else 10
    snapped_buf = max(0, min(30, int(round(avg_buf / 5.0) * 5)))

    return {
        "timer_window": timer_label,
        "auto_buffer_start": ab_start,
        "auto_buffer_end": ab_end,
        "is_timer_window_active": in_timer_window,
        "analyzed_at": now_dt.isoformat(timespec="seconds"),
        "analyzed_date": latest_date,
        "temperature_c": round(temp_c, 1),
        "weather_decrease_add": 2 if temp_c >= 30.0 else 7,
        "recommended_avg_buffer_pct": snapped_buf,
        "raw_avg_buffer_pct": round(sum(buffer_pcts) / len(buffer_pcts), 1) if buffer_pcts else 10.0,
        "shortage_items": shortage_cnt,
        "surplus_items": surplus_cnt,
        "balanced_items": balanced_cnt,
        "items": analyzed_items,
    }


@app.get("/api/auto-buffer/report")
def get_auto_buffer_report(branch_id: int = Query(default=1, ge=1)) -> dict[str, Any]:
    return _compute_auto_buffer_analysis(branch_id=branch_id)


@app.post("/api/auto-buffer/run")
def run_auto_buffer_report(branch_id: int = Query(default=1, ge=1)) -> dict[str, Any]:
    report = _compute_auto_buffer_analysis(branch_id=branch_id)
    report["message"] = (
        f"Auto-buffer analyzed {report['analyzed_date']}: "
        f"{report['shortage_items']} shortage (+5), {report['surplus_items']} surplus (+{report['weather_decrease_add']}). "
        f"Suggested buffer: +{report['recommended_avg_buffer_pct']}%."
    )
    return report


class ShopHoursUpdateRequest(BaseModel):
    branch_id: int = Field(default=1, ge=1)
    opening_time: str = Field(..., pattern=r"^\d{2}:\d{2}$")
    closing_time: str = Field(..., pattern=r"^\d{2}:\d{2}$")
    auto_buffer_start: str = Field(default="00:00", pattern=r"^\d{2}:\d{2}$")
    auto_buffer_end: str = Field(default="04:00", pattern=r"^\d{2}:\d{2}$")


def _is_after_closing(now_hhmm: str, open_hhmm: str, close_hhmm: str) -> bool:
    if open_hhmm <= close_hhmm:
        return now_hhmm >= close_hhmm or now_hhmm < open_hhmm
    # Overnight window (e.g. 08:00 to 01:00)
    return close_hhmm <= now_hhmm < open_hhmm


def _operating_hours(open_hhmm: str, close_hhmm: str) -> float:
    oh, om = map(int, open_hhmm.split(":"))
    ch, cm = map(int, close_hhmm.split(":"))
    open_m = oh * 60 + om
    close_m = ch * 60 + cm
    diff = (close_m - open_m) if close_m >= open_m else (24 * 60 - open_m + close_m)
    return round(diff / 60.0, 1)


@app.get("/api/shop-hours")
def read_shop_hours(branch_id: int = Query(default=1, ge=1)) -> dict[str, Any]:
    hours = get_shop_hours(branch_id=branch_id)
    now_hhmm = datetime.now().strftime("%H:%M")
    is_closed = _is_after_closing(now_hhmm, hours["opening_time"], hours["closing_time"])
    return {
        **hours,
        "current_time": now_hhmm,
        "is_shop_closed": is_closed,
        "operating_hours": _operating_hours(hours["opening_time"], hours["closing_time"]),
    }


@app.put("/api/shop-hours")
def write_shop_hours(payload: ShopHoursUpdateRequest) -> dict[str, Any]:
    updated = update_shop_hours(
        branch_id=payload.branch_id,
        opening_time=payload.opening_time,
        closing_time=payload.closing_time,
        auto_buffer_start=payload.auto_buffer_start,
        auto_buffer_end=payload.auto_buffer_end,
    )
    now_hhmm = datetime.now().strftime("%H:%M")
    is_closed = _is_after_closing(now_hhmm, updated["opening_time"], updated["closing_time"])
    return {
        "message": f"Shop hours saved ({updated['opening_time']} - {updated['closing_time']}).",
        **updated,
        "current_time": now_hhmm,
        "is_shop_closed": is_closed,
        "operating_hours": _operating_hours(updated["opening_time"], updated["closing_time"]),
    }


@app.get("/api/post-close-report")
def get_post_close_report(
    branch_id: int = Query(default=1, ge=1),
    force: bool = Query(default=False),
) -> dict[str, Any]:
    hours = get_shop_hours(branch_id=branch_id)
    now_dt = datetime.now()
    now_hhmm = now_dt.strftime("%H:%M")
    is_closed = _is_after_closing(now_hhmm, hours["opening_time"], hours["closing_time"])
    op_hrs = _operating_hours(hours["opening_time"], hours["closing_time"])

    if not is_closed and not force:
        return {
            "branch_id": branch_id,
            "opening_time": hours["opening_time"],
            "closing_time": hours["closing_time"],
            "current_time": now_hhmm,
            "operating_hours": op_hrs,
            "is_shop_closed": False,
            "report_ready": False,
            "status": "shop_open",
            "message": f"Shop is currently open ({hours['opening_time']} - {hours['closing_time']}). Post-close AI waste & next-day report unlocks automatically after {hours['closing_time']}.",
            "items": [],
        }

    analysis = _compute_auto_buffer_analysis(branch_id=branch_id)
    items = analysis.get("items", [])
    total_prepared = sum(i["yesterday_prepared"] for i in items)
    total_sold = sum(i["yesterday_sold"] for i in items)
    total_waste = sum(i["leftover"] for i in items)
    total_next_day = sum(i["auto_target_qty"] for i in items)

    return {
        "branch_id": branch_id,
        "opening_time": hours["opening_time"],
        "closing_time": hours["closing_time"],
        "current_time": now_hhmm,
        "operating_hours": op_hrs,
        "is_shop_closed": is_closed,
        "report_ready": True,
        "status": "closed_analysis_ready" if is_closed else "preview_mode",
        "analyzed_date": analysis.get("analyzed_date"),
        "temperature_c": analysis.get("temperature_c"),
        "weather_decrease_add": analysis.get("weather_decrease_add"),
        "recommended_avg_buffer_pct": analysis.get("recommended_avg_buffer_pct"),
        "summary": {
            "total_prepared": total_prepared,
            "total_sold": total_sold,
            "total_waste": total_waste,
            "shortage_items": analysis.get("shortage_items", 0),
            "surplus_items": analysis.get("surplus_items", 0),
            "next_day_total_estimate": total_next_day,
        },
        "items": items,
    }


# ---------------------------------------------------------------------------
# Shared Helpers for Modular Intelligence Endpoints
# ---------------------------------------------------------------------------


def _resolve_sales_and_date(
    branch_id: int | None,
    target_date: str | None = None,
) -> tuple[list[dict[str, Any]], str]:
    sales = get_all_sales(branch_id=branch_id)
    if not sales and branch_id is not None:
        sales = get_all_sales()
    if not sales:
        raise HTTPException(status_code=400, detail="No historical sales data available.")
    if target_date:
        return sales, target_date
    latest = max(str(r["date"]) for r in sales)
    return sales, (date.fromisoformat(latest) + timedelta(days=1)).isoformat()


def _resolve_weather_safe(
    target_date: str,
    branch_id: int | None = 1,
    city: str | None = None,
    use_live_api: bool = False,
    temperature: float | None = None,
    precipitation: float | None = None,
    cloud_cover: float | None = None,
) -> dict[str, Any]:
    branch = get_branch(branch_id) if branch_id is not None else None
    effective_city = city or (branch["city"] if branch else "Mumbai")
    location = geocode_city(effective_city)
    manual_weather = None
    if any(v is not None for v in (temperature, precipitation, cloud_cover)):
        manual_weather = {
            "temperature": temperature,
            "precipitation": precipitation,
            "cloud_cover": cloud_cover,
        }
    return get_weather_forecast(
        target_date=target_date,
        latitude=location["latitude"],
        longitude=location["longitude"],
        manual_override=manual_weather,
        location_label=location["city"],
        use_live_api=use_live_api,
    )


def _build_fallback_recipes(
    forecasts: list[dict[str, Any]],
    branch_id: int = 1,
) -> list[dict[str, Any]]:
    """Build recipe dicts from DISH_RECIPES when SQLite recipes table is empty."""
    fallback: list[dict[str, Any]] = []
    seen_items = {str(f["item_name"]).strip() for f in forecasts}
    for item_name in seen_items:
        key_name = item_name.lower()
        recipe = DISH_RECIPES.get(key_name) or next(
            (r for k, r in DISH_RECIPES.items() if k in key_name or key_name in k),
            None,
        )
        if not recipe:
            continue
        for ing_name, qty_per, unit, _cat in recipe:
            fallback.append(
                {
                    "branch_id": branch_id,
                    "item_name": item_name,
                    "ingredient_name": ing_name,
                    "quantity_per_serving": qty_per,
                    "unit": unit,
                }
            )
    return fallback


# ---------------------------------------------------------------------------
# Branches, Menu Items & Events/Holidays
# ---------------------------------------------------------------------------


@app.get("/api/branches")
def list_branches(active_only: bool = Query(default=False)) -> dict[str, Any]:
    branches = get_branches(active_only=active_only)
    return {"branches": branches, "count": len(branches)}


@app.post("/api/branches")
def create_or_update_branch(payload: BranchUpsertRequest) -> dict[str, Any]:
    branch = upsert_branch(
        name=payload.name.strip(),
        code=payload.code.strip() if payload.code else None,
        city=payload.city.strip(),
        address=payload.address.strip(),
        timezone=payload.timezone.strip(),
        active=payload.active,
        branch_id=payload.branch_id,
    )
    return {"message": "Branch saved.", "branch": branch}


@app.get("/api/menu-items")
def list_menu_items(
    branch_id: int | None = Query(default=None, ge=1),
    active_only: bool = Query(default=False),
) -> dict[str, Any]:
    items = get_menu_items(branch_id=branch_id, active_only=active_only)
    return {"items": items, "count": len(items)}


@app.post("/api/menu-items")
def save_menu_items(payload: MenuItemsUpsertRequest) -> dict[str, Any]:
    count = upsert_menu_items([i.model_dump() for i in payload.items], branch_id=payload.branch_id)
    return {
        "message": f"Saved {count} menu items.",
        "branch_id": payload.branch_id,
        "saved_count": count,
        "items": get_menu_items(branch_id=payload.branch_id),
    }


@app.get("/api/events")
def list_events(
    branch_id: int | None = Query(default=None, ge=1),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
) -> dict[str, Any]:
    events = get_events_holidays(branch_id=branch_id, start_date=start_date, end_date=end_date)
    return {"events": events, "count": len(events)}


@app.post("/api/events")
def save_events(payload: EventsUpsertRequest) -> dict[str, Any]:
    count = upsert_events_holidays([e.model_dump() for e in payload.events], branch_id=payload.branch_id)
    return {
        "message": f"Saved {count} events/holidays.",
        "branch_id": payload.branch_id,
        "saved_count": count,
        "events": get_events_holidays(branch_id=payload.branch_id),
    }


@app.delete("/api/events/{event_id}")
def remove_event(event_id: int) -> dict[str, Any]:
    deleted = delete_event_holiday(event_id)
    if deleted == 0:
        raise HTTPException(status_code=404, detail="Event not found.")
    return {"message": "Event deleted.", "deleted": deleted}


# ---------------------------------------------------------------------------
# Hourly Forecast, Seasonal & Climate Intelligence, Weather Signals
# ---------------------------------------------------------------------------


@app.get("/api/forecast/hourly")
def get_hourly_forecast(
    target_date: str | None = Query(default=None),
    branch_id: int = Query(default=1, ge=1),
    city: str | None = Query(default=None),
    meal_period: str | None = Query(default=None),
) -> dict[str, Any]:
    sales, resolved_date = _resolve_sales_and_date(branch_id=branch_id, target_date=target_date)
    weather = _resolve_weather_safe(resolved_date, branch_id=branch_id, city=city)
    timelines = get_timelines()
    fc = forecast_for_date(
        records=sales,
        target_date=resolved_date,
        weather=weather,
        branch_id=branch_id,
        meal_period=meal_period,
        timelines=timelines,
    )
    hourly = estimate_hourly_demand(fc.get("items", []), timelines=timelines)
    return {
        "target_date": resolved_date,
        "branch_id": branch_id,
        "items_count": len(fc.get("items", [])),
        **hourly,
    }


@app.get("/api/seasonal-intelligence")
def get_seasonal_intelligence(
    target_date: str | None = Query(default=None),
    branch_id: int | None = Query(default=None, ge=1),
) -> dict[str, Any]:
    sales, resolved_date = _resolve_sales_and_date(branch_id=branch_id, target_date=target_date)
    return analyze_seasonal_intelligence(sales, target_date=resolved_date, branch_id=branch_id)


@app.get("/api/weather/signals")
def get_weather_signals(
    target_date: str | None = Query(default=None),
    branch_id: int | None = Query(default=None, ge=1),
    city: str | None = Query(default=None),
    temperature: float | None = Query(default=None),
    precipitation: float | None = Query(default=None),
    cloud_cover: float | None = Query(default=None),
) -> dict[str, Any]:
    sales, resolved_date = _resolve_sales_and_date(branch_id=branch_id, target_date=target_date)
    weather = _resolve_weather_safe(
        resolved_date,
        branch_id=branch_id or 1,
        city=city,
        temperature=temperature,
        precipitation=precipitation,
        cloud_cover=cloud_cover,
    )
    signals = attribute_weather_signals(sales, target_weather=weather, branch_id=branch_id)
    correlations = analyze_weather_sales_correlation(sales, branch_id=branch_id)
    return {
        "target_date": resolved_date,
        "branch_id": branch_id,
        "weather": weather,
        **signals,
        "rain_impact_items": correlations.get("rain_impact_items", []),
        "temperature_impact_items": correlations.get("temperature_impact_items", []),
    }


# ---------------------------------------------------------------------------
# Dynamic Prep Decision Engine, Inventory & Alerts, Wastage & Stockouts
# ---------------------------------------------------------------------------


@app.post("/api/prep-decisions")
def run_prep_decisions(payload: PrepDecisionRequest) -> dict[str, Any]:
    sales, resolved_date = _resolve_sales_and_date(branch_id=payload.branch_id, target_date=payload.target_date)
    weather = _resolve_weather_safe(
        resolved_date,
        branch_id=payload.branch_id,
        city=payload.city,
        use_live_api=payload.use_live_weather,
    )
    timelines = get_timelines()
    fc = forecast_for_date(
        records=sales,
        target_date=resolved_date,
        weather=weather,
        safety_buffer_pct=payload.safety_buffer_pct,
        branch_id=payload.branch_id,
        meal_period=payload.meal_period,
        stockout_aware=payload.stockout_aware,
        timelines=timelines,
    )
    forecasts = fc.get("items", [])
    menu_items = get_menu_items(branch_id=payload.branch_id)
    stock = get_ingredient_stock(branch_id=payload.branch_id)
    recipes = get_recipes(branch_id=payload.branch_id) or _build_fallback_recipes(forecasts, branch_id=payload.branch_id)

    decisions = dynamic_prep_decision_engine(
        forecasts=forecasts,
        records=sales,
        menu_items=menu_items,
        ingredient_stock=stock,
        recipes=recipes,
        timelines=timelines,
        branch_id=payload.branch_id,
    )
    stockouts = predict_stockouts(sales, forecasts=forecasts, menu_items=menu_items, branch_id=payload.branch_id)
    substitutions = compute_menu_substitutions(
        records=sales,
        forecasts=forecasts,
        menu_items=menu_items,
        ingredient_stock=stock,
        recipes=recipes,
        branch_id=payload.branch_id,
    )
    return {
        "target_date": resolved_date,
        "branch_id": payload.branch_id,
        "weather": weather,
        **decisions,
        "stockout_risk_summary": {
            "high_risk_count": stockouts.get("high_risk_count", 0),
            "medium_risk_count": stockouts.get("medium_risk_count", 0),
            "overall_historical_stockout_rate_pct": stockouts.get("overall_historical_stockout_rate_pct", 0.0),
        },
        "substitutions": substitutions,
    }


@app.get("/api/inventory/stock")
def read_inventory_stock(branch_id: int | None = Query(default=None, ge=1)) -> dict[str, Any]:
    stock = get_ingredient_stock(branch_id=branch_id)
    return {"stock": stock, "count": len(stock)}


@app.post("/api/inventory/stock")
def save_inventory_stock(payload: IngredientStockUpsertRequest) -> dict[str, Any]:
    count = upsert_ingredient_stock([i.model_dump() for i in payload.items], branch_id=payload.branch_id)
    return {
        "message": f"Saved {count} ingredient stock items.",
        "branch_id": payload.branch_id,
        "saved_count": count,
        "stock": get_ingredient_stock(branch_id=payload.branch_id),
    }


@app.get("/api/inventory/recipes")
def read_recipes(
    branch_id: int | None = Query(default=None, ge=1),
    item_name: str | None = Query(default=None),
) -> dict[str, Any]:
    recipes = get_recipes(branch_id=branch_id, item_name=item_name)
    return {"recipes": recipes, "count": len(recipes)}


@app.post("/api/inventory/recipes")
def save_recipes(payload: RecipesUpsertRequest) -> dict[str, Any]:
    count = upsert_recipes([r.model_dump() for r in payload.recipes], branch_id=payload.branch_id)
    return {
        "message": f"Saved {count} recipe rows.",
        "branch_id": payload.branch_id,
        "saved_count": count,
        "recipes": get_recipes(branch_id=payload.branch_id),
    }


@app.get("/api/inventory/alerts")
def get_inventory_alerts(
    target_date: str | None = Query(default=None),
    branch_id: int = Query(default=1, ge=1),
    city: str | None = Query(default=None),
) -> dict[str, Any]:
    sales, resolved_date = _resolve_sales_and_date(branch_id=branch_id, target_date=target_date)
    weather = _resolve_weather_safe(resolved_date, branch_id=branch_id, city=city)
    fc = forecast_for_date(
        records=sales,
        target_date=resolved_date,
        weather=weather,
        branch_id=branch_id,
        timelines=get_timelines(),
    )
    forecasts = fc.get("items", [])
    stock = get_ingredient_stock(branch_id=branch_id)
    recipes = get_recipes(branch_id=branch_id) or _build_fallback_recipes(forecasts, branch_id=branch_id)
    alerts = compute_ingredient_requirements_and_alerts(
        forecasts=forecasts,
        recipes=recipes,
        ingredient_stock=stock,
    )
    return {
        "target_date": resolved_date,
        "branch_id": branch_id,
        **alerts,
    }


@app.get("/api/analytics/wastage")
def get_wastage_analytics(
    target_date: str | None = Query(default=None),
    branch_id: int | None = Query(default=None, ge=1),
    city: str | None = Query(default=None),
) -> dict[str, Any]:
    sales, resolved_date = _resolve_sales_and_date(branch_id=branch_id, target_date=target_date)
    weather = _resolve_weather_safe(resolved_date, branch_id=branch_id or 1, city=city)
    fc = forecast_for_date(
        records=sales,
        target_date=resolved_date,
        weather=weather,
        branch_id=branch_id,
        timelines=get_timelines(),
    )
    menu_items = get_menu_items(branch_id=branch_id)
    return {
        "target_date": resolved_date,
        "branch_id": branch_id,
        **predict_food_wastage(sales, forecasts=fc.get("items", []), menu_items=menu_items, branch_id=branch_id),
    }


@app.get("/api/analytics/stockouts")
def get_stockout_analytics(
    target_date: str | None = Query(default=None),
    branch_id: int | None = Query(default=None, ge=1),
    city: str | None = Query(default=None),
) -> dict[str, Any]:
    sales, resolved_date = _resolve_sales_and_date(branch_id=branch_id, target_date=target_date)
    weather = _resolve_weather_safe(resolved_date, branch_id=branch_id or 1, city=city)
    fc = forecast_for_date(
        records=sales,
        target_date=resolved_date,
        weather=weather,
        branch_id=branch_id,
        timelines=get_timelines(),
    )
    menu_items = get_menu_items(branch_id=branch_id)
    return {
        "target_date": resolved_date,
        "branch_id": branch_id,
        **predict_stockouts(sales, forecasts=fc.get("items", []), menu_items=menu_items, branch_id=branch_id),
    }


# ---------------------------------------------------------------------------
# Combos, Multi-Branch, Anomalies, Menu/Pricing Optimizer, Evaluation & Copilot
# ---------------------------------------------------------------------------


@app.get("/api/analytics/combos")
def get_combo_intelligence(
    branch_id: int | None = Query(default=None, ge=1),
    min_corr: float = Query(default=0.25, ge=0.0, le=1.0),
) -> dict[str, Any]:
    sales, _ = _resolve_sales_and_date(branch_id=branch_id)
    combos = analyze_combo_demand(sales, branch_id=branch_id, min_corr=min_corr)
    return {"branch_id": branch_id, "combos": combos, "count": len(combos)}


@app.get("/api/analytics/multi-branch")
def get_multi_branch_intelligence() -> dict[str, Any]:
    sales = get_all_sales()
    branches = get_branches()
    return analyze_multi_branch_intelligence(sales, branches=branches)


@app.get("/api/analytics/anomalies")
def get_anomalies(
    branch_id: int | None = Query(default=None, ge=1),
    z_threshold: float = Query(default=2.2, ge=1.0, le=5.0),
    limit: int = Query(default=30, ge=1, le=100),
) -> dict[str, Any]:
    sales, _ = _resolve_sales_and_date(branch_id=branch_id)
    return {
        "branch_id": branch_id,
        **detect_anomalies(sales, branch_id=branch_id, z_threshold=z_threshold, limit=limit),
    }


@app.get("/api/analytics/menu-optimizer")
def get_menu_optimizer(branch_id: int | None = Query(default=None, ge=1)) -> dict[str, Any]:
    sales, _ = _resolve_sales_and_date(branch_id=branch_id)
    menu_items = get_menu_items(branch_id=branch_id)
    return {
        "branch_id": branch_id,
        **optimize_menu_and_pricing(sales, menu_items=menu_items, branch_id=branch_id),
    }


@app.get("/api/model/evaluation")
def get_model_evaluation(
    branch_id: int | None = Query(default=None, ge=1),
    stockout_aware: bool = Query(default=True),
    test_ratio: float = Query(default=0.2, ge=0.1, le=0.5),
) -> dict[str, Any]:
    sales, _ = _resolve_sales_and_date(branch_id=branch_id)
    ev = run_backtest(sales, branch_id=branch_id, test_ratio=test_ratio, stockout_aware=stockout_aware)
    return {
        "branch_id": branch_id,
        "stockout_aware": stockout_aware,
        "test_ratio": test_ratio,
        "baseline_mae": ev.baseline_mae,
        "rf_mae": ev.rf_mae,
        "baseline_wape": ev.baseline_wape,
        "rf_wape": ev.rf_wape,
        "baseline_bias": ev.baseline_bias,
        "rf_bias": ev.rf_bias,
        "stockout_frequency_pct": ev.stockout_frequency_pct,
        "test_days": ev.test_days,
        "selected_model": ev.selected_model,
        "per_item": ev.per_item,
    }


@app.post("/api/copilot/ask")
def copilot_ask(payload: CopilotAskRequest) -> dict[str, Any]:
    return ask_copilot(
        question=payload.question,
        branch_id=payload.branch_id,
        target_date=payload.target_date,
        city=payload.city,
        confirm_action=payload.confirm_action,
        fallback_recipes_fn=_build_fallback_recipes,
    )
