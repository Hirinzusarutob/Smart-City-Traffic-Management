
from flask import Flask, render_template, jsonify, request
from datetime import datetime, timezone, timedelta
from threading import RLock
from collections import deque
from pathlib import Path
import sqlite3
import uuid
import math
import random
import os
import json
import time

try:
    from sklearn.ensemble import RandomForestRegressor
    ML_AVAILABLE = True
except ImportError:
    RandomForestRegressor = None
    ML_AVAILABLE = False


# ============================================================
# APPLICATION CONFIGURATION
# ============================================================

app = Flask(__name__)

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "smartcity.db"

lock = RLock()

APP_NAME = "Smart Bengaluru Traffic Intelligence"
CITY_NAME = "Bengaluru"

DATA_MODE = "SIMULATED DEMO DATA"

MAX_DISPATCHES = 100
MAX_INCIDENTS = 100
MAX_ALERTS = 100
MAX_POLLUTION_READINGS = 100

SIMULATION_INTERVAL = 4

# Cache ML models to avoid training on every API request.
model_cache = {}

# Cache prediction responses briefly.
prediction_cache = {
    "created": 0,
    "data": None
}


# ============================================================
# BENGALURU JUNCTION DATABASE
# ============================================================

JUNCTIONS = [
    {
        "id": "majestic",
        "name": "Majestic",
        "lat": 12.9767,
        "lng": 77.5713,
        "capacity": 180
    },
    {
        "id": "mg-road",
        "name": "MG Road",
        "lat": 12.9756,
        "lng": 77.6066,
        "capacity": 140
    },
    {
        "id": "silk-board",
        "name": "Silk Board",
        "lat": 12.9177,
        "lng": 77.6233,
        "capacity": 220
    },
    {
        "id": "hebbal",
        "name": "Hebbal",
        "lat": 13.0358,
        "lng": 77.5970,
        "capacity": 190
    },
    {
        "id": "kr-market",
        "name": "KR Market",
        "lat": 12.9634,
        "lng": 77.5765,
        "capacity": 130
    },
    {
        "id": "tin-factory",
        "name": "Tin Factory",
        "lat": 12.9965,
        "lng": 77.6600,
        "capacity": 170
    },
    {
        "id": "marathahalli",
        "name": "Marathahalli",
        "lat": 12.9591,
        "lng": 77.6974,
        "capacity": 160
    },
    {
        "id": "banashankari",
        "name": "Banashankari",
        "lat": 12.9255,
        "lng": 77.5640,
        "capacity": 125
    }
]


# ============================================================
# APPLICATION STATE
# ============================================================

traffic = {}
signals = {}

dispatches = []
incidents = []
ai_alerts = []
pollution_readings = []

emergency_vehicles = {}
green_corridors = {}

history = {
    junction["id"]: deque(maxlen=1000)
    for junction in JUNCTIONS
}

last_tick = None

junction_lookup = {
    junction["id"]: junction
    for junction in JUNCTIONS
}


# ============================================================
# TIME HELPERS
# ============================================================

def now_iso():
    return datetime.now(timezone.utc).astimezone().isoformat()


def parse_datetime(value):
    try:
        return datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None


# ============================================================
# DATABASE
# ============================================================

def db():
    con = sqlite3.connect(
        DB_PATH,
        timeout=15
    )

    con.row_factory = sqlite3.Row

    con.execute("PRAGMA busy_timeout = 15000")

    return con


def init_db():

    with db() as con:

        con.execute("PRAGMA journal_mode = WAL")

        con.executescript("""
            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                kind TEXT NOT NULL,
                payload TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS observations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                junction_id TEXT NOT NULL,
                vehicles INTEGER NOT NULL,
                capacity INTEGER NOT NULL,
                density TEXT NOT NULL,
                observed_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_obs_junction_time
            ON observations(junction_id, id);

            CREATE INDEX IF NOT EXISTS idx_events_kind
            ON events(kind, id);
        """)


def save_event(kind, payload):

    try:
        with db() as con:

            con.execute(
                """
                INSERT INTO events(kind, payload, created_at)
                VALUES (?, ?, ?)
                """,
                (
                    kind,
                    json.dumps(payload),
                    now_iso()
                )
            )

    except sqlite3.Error as error:
        app.logger.exception(
            "Database event save failed: %s",
            error
        )


def load_events(kind, limit=100):

    with db() as con:

        rows = con.execute(
            """
            SELECT payload
            FROM events
            WHERE kind = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (kind, limit)
        ).fetchall()

    result = []

    for row in rows:

        try:
            result.append(json.loads(row["payload"]))
        except (TypeError, json.JSONDecodeError):
            continue

    # Keep only the latest version of each event.
    unique = {}
    for item in result:

        item_id = item.get("id")

        if item_id and item_id not in unique:
            unique[item_id] = item

    return list(unique.values())


def save_observation(junction_id):

    item = traffic[junction_id]
    stamp = now_iso()

    with db() as con:

        con.execute(
            """
            INSERT INTO observations
            (junction_id, vehicles, capacity, density, observed_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                junction_id,
                item["vehicles"],
                item["capacity"],
                item["density"],
                stamp
            )
        )

    history[junction_id].append({
        "vehicles": item["vehicles"],
        "at": stamp
    })


# ============================================================
# TRAFFIC DENSITY
# ============================================================

def density_for(count, capacity):

    ratio = count / max(capacity, 1)

    if ratio >= 0.82:
        return "High"

    if ratio >= 0.48:
        return "Moderate"

    return "Low"


def init_state():

    for junction in JUNCTIONS:

        count = random.randint(
            25,
            junction["capacity"]
        )

        traffic[junction["id"]] = {
            **junction,
            "vehicles": count,
            "density": density_for(
                count,
                junction["capacity"]
            ),
            "trend": "Stable",
            "updated_at": now_iso(),
            "data_mode": DATA_MODE
        }

        signals[junction["id"]] = {
            "mode": "Adaptive",
            "green_seconds": 40,
            "state": "Green",
            "emergency_override": False,
            "calculation": "Initial simulated adaptive setting"
        }

    dispatches.extend(load_events("dispatch"))
    incidents.extend(load_events("incident"))
    ai_alerts.extend(load_events("ai_alert"))
    pollution_readings.extend(load_events("pollution"))

    dispatches[:] = dispatches[:MAX_DISPATCHES]
    incidents[:] = incidents[:MAX_INCIDENTS]
    ai_alerts[:] = ai_alerts[:MAX_ALERTS]
    pollution_readings[:] = pollution_readings[
        :MAX_POLLUTION_READINGS
    ]


# ============================================================
# TRAFFIC SIGNAL INTELLIGENCE
# ============================================================

def adaptive_green(item):

    ratio = item["vehicles"] / max(
        item["capacity"],
        1
    )

    return max(
        10,
        min(120, int(22 + ratio * 72))
    )


def update_adaptive():

    for junction_id, item in traffic.items():

        signal = signals[junction_id]

        if signal["emergency_override"]:
            continue

        if signal["mode"] == "Adaptive":

            signal["green_seconds"] = adaptive_green(item)

            signal["calculation"] = (
                "Density-responsive simulated recommendation"
            )


# ============================================================
# DISPATCH SYSTEM
# ============================================================

def create_dispatch(junction_id, reason):

    item = traffic[junction_id]

    dispatch = {
        "id": uuid.uuid4().hex[:8].upper(),
        "junction_id": junction_id,
        "junction": item["name"],
        "vehicles": item["vehicles"],
        "density": item["density"],
        "reason": str(reason)[:300],
        "status": "Pending",
        "team": "Unassigned",
        "created_at": now_iso()
    }

    dispatches.insert(0, dispatch)

    dispatches[:] = dispatches[:MAX_DISPATCHES]

    save_event("dispatch", dispatch)

    return dispatch


# ============================================================
# TRAFFIC SIMULATION
# ============================================================

def simulation_tick():

    global last_tick

    current_time = time.monotonic()

    if last_tick is not None:

        if current_time - last_tick < SIMULATION_INTERVAL:
            return

    last_tick = current_time

    hour = datetime.now().hour

    rush_hour = hour in (
        8, 9, 10,
        17, 18, 19, 20
    )

    rush_multiplier = 1.45 if rush_hour else 1.0

    for junction in JUNCTIONS:

        junction_id = junction["id"]

        item = traffic[junction_id]

        previous = item["vehicles"]

        change = int(
            random.randint(-13, 18) * rush_multiplier
        )

        new_count = previous + change

        maximum = int(
            junction["capacity"] * 1.55
        )

        item["vehicles"] = max(
            0,
            min(maximum, new_count)
        )

        item["density"] = density_for(
            item["vehicles"],
            item["capacity"]
        )

        item["trend"] = (
            "Rising" if change > 3
            else "Falling" if change < -3
            else "Stable"
        )

        item["updated_at"] = now_iso()

        save_observation(junction_id)

        # Automatically create a dispatch when a junction
        # becomes congested and has no active dispatch.

        if item["density"] == "High":

            active_dispatch = any(
                dispatch["junction_id"] == junction_id
                and dispatch["status"] != "Resolved"
                for dispatch in dispatches
            )

            if not active_dispatch:

                create_dispatch(
                    junction_id,
                    "Automatic congestion threshold alert"
                )

    update_adaptive()

    # New observations invalidate the prediction cache.
    prediction_cache["created"] = 0


# ============================================================
# DISTANCE CALCULATIONS
# ============================================================

def haversine(lat1, lon1, lat2, lon2):

    radius = 6371

    p1 = math.radians(lat1)
    p2 = math.radians(lat2)

    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)

    a = (
        math.sin(dp / 2) ** 2
        + math.cos(p1)
        * math.cos(p2)
        * math.sin(dl / 2) ** 2
    )

    return 2 * radius * math.atan2(
        math.sqrt(a),
        math.sqrt(1 - a)
    )


# ============================================================
# MACHINE LEARNING
# ============================================================

def get_observations(junction_id):

    with db() as con:

        rows = con.execute(
            """
            SELECT id, vehicles, capacity, observed_at
            FROM observations
            WHERE junction_id = ?
            ORDER BY id DESC
            LIMIT 1000
            """,
            (junction_id,)
        ).fetchall()

    return list(reversed(rows))


def train_model(junction_id):

    if not ML_AVAILABLE:
        return None, 0

    rows = get_observations(junction_id)

    observation_count = len(rows)

    if observation_count < 100:
        return None, observation_count

    latest_id = rows[-1]["id"]

    cached = model_cache.get(junction_id)

    if cached and cached["latest_id"] == latest_id:

        return cached["model"], observation_count

    X = []
    y = []

    # The training target is approximately 15 minutes ahead.
    # Observations without a sufficiently distant future
    # sample are not used as training labels.

    timestamps = [
        parse_datetime(row["observed_at"])
        for row in rows
    ]

    for i in range(2, len(rows)):

        current_time = timestamps[i]

        if current_time is None:
            continue

        target_time = current_time + timedelta(minutes=15)

        target_index = None

        for future_index in range(i + 1, len(rows)):

            future_time = timestamps[future_index]

            if future_time is None:
                continue

            if future_time >= target_time:

                difference = (
                    future_time - target_time
                ).total_seconds()

                # Do not use a target that is too far from
                # the intended prediction horizon.
                if difference <= 120:
                    target_index = future_index

                break

        if target_index is None:
            continue

        previous = rows[i - 1]
        previous2 = rows[i - 2]

        X.append([
            rows[i]["vehicles"],
            previous["vehicles"],
            previous2["vehicles"],
            rows[i]["capacity"],
            current_time.hour,
            current_time.weekday()
        ])

        y.append(
            rows[target_index]["vehicles"]
        )

    if len(X) < 30:
        return None, observation_count

    model = RandomForestRegressor(
        n_estimators=100,
        max_depth=8,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=-1
    )

    model.fit(X, y)

    model_cache[junction_id] = {
        "model": model,
        "latest_id": latest_id
    }

    return model, observation_count


def prediction_for(junction_id):

    item = traffic[junction_id]

    rows = get_observations(junction_id)

    observation_count = len(rows)

    current = item["vehicles"]

    previous = (
        rows[-2]["vehicles"]
        if len(rows) >= 2
        else current
    )

    previous2 = (
        rows[-3]["vehicles"]
        if len(rows) >= 3
        else previous
    )

    dt = datetime.now()

    model, observation_count = train_model(junction_id)

    features = [[
        current,
        previous,
        previous2,
        item["capacity"],
        dt.hour,
        dt.weekday()
    ]]

    if model is not None:

        prediction15 = float(
            model.predict(features)[0]
        )

        method = "RandomForest trained on recorded observations"

        model_status = "Trained"

    else:

        slope = current - previous

        prediction15 = current + slope

        method = (
            "Cold-start trend estimate; "
            "collecting training observations"
        )

        model_status = "Collecting data"

    slope = max(
        -item["capacity"] * 0.12,
        min(
            item["capacity"] * 0.12,
            prediction15 - current
        )
    )

    p15 = max(
        0,
        min(item["capacity"] * 1.6, prediction15)
    )

    p30 = max(
        0,
        min(
            item["capacity"] * 1.6,
            current + slope * 1.7
        )
    )

    p60 = max(
        0,
        min(
            item["capacity"] * 1.6,
            current + slope * 2.6
        )
    )

    risk = min(
        100,
        round(
            (p30 / max(item["capacity"], 1)) * 100
        )
    )

    risk_level = (
        "Critical" if risk >= 100
        else "High" if risk >= 82
        else "Moderate" if risk >= 48
        else "Low"
    )

    return {
        "junction_id": junction_id,
        "junction": item["name"],
        "current_vehicles": current,
        "forecast_15m": round(p15),
        "forecast_30m": round(p30),
        "forecast_60m": round(p60),
        "current_density": item["density"],
        "predicted_density": density_for(
            p30,
            item["capacity"]
        ),
        "risk_score": risk,
        "risk_level": risk_level,
        "trend": item["trend"],
        "training_observations": observation_count,
        "model": method,
        "model_status": model_status,
        "data_mode": "SIMULATED OBSERVATIONS"
    }


# ============================================================
# API ERROR HELPERS
# ============================================================

def json_error(message, status_code=400):

    return jsonify({
        "success": False,
        "error": message
    }), status_code


def get_json():

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return {}

    return data


# ============================================================
# MAIN DASHBOARD
# ============================================================

@app.get("/")
def home():

    return render_template("index.html")


@app.get("/dashboard")
def dashboard():

    return render_template("index.html")


# ============================================================
# TRAFFIC API
# ============================================================

@app.get("/api/traffic")
def get_traffic():

    with lock:

        junctions = list(traffic.values())

        return jsonify({
            "junctions": junctions,

            "summary": {
                "total_vehicles": sum(
                    item["vehicles"]
                    for item in junctions
                ),

                "high": sum(
                    item["density"] == "High"
                    for item in junctions
                ),

                "moderate": sum(
                    item["density"] == "Moderate"
                    for item in junctions
                ),

                "low": sum(
                    item["density"] == "Low"
                    for item in junctions
                )
            },

            "updated_at": now_iso(),

            "data_mode": DATA_MODE
        })


@app.post("/api/traffic/tick")
def tick():

    with lock:
        simulation_tick()

    return get_traffic()


# ============================================================
# DISPATCH API
# ============================================================

@app.get("/api/dispatch")
def get_dispatches():

    with lock:

        return jsonify({
            "dispatches": dispatches[:50]
        })


@app.post("/api/dispatch")
def manual_dispatch():

    data = get_json()

    junction_id = data.get("junction_id")

    reason = str(
        data.get("reason")
        or "Manual assistance request"
    ).strip()

    if len(reason) > 300:
        return json_error("Reason must be 300 characters or fewer")

    with lock:

        if junction_id not in traffic:
            return json_error("Invalid junction")

        dispatch = create_dispatch(
            junction_id,
            reason
        )

        return jsonify({
            "dispatch": dispatch
        }), 201


@app.post("/api/dispatch/<dispatch_id>/status")
def dispatch_status(dispatch_id):

    data = get_json()

    status = data.get("status")

    if status not in ("Dispatched", "Resolved"):
        return json_error("Invalid dispatch status")

    with lock:

        dispatch = next(
            (
                item for item in dispatches
                if item["id"] == dispatch_id
            ),
            None
        )

        if not dispatch:
            return json_error("Dispatch not found", 404)

        dispatch["status"] = status

        if status == "Dispatched":

            team = str(
                data.get("team")
                or "Traffic Response Team 01"
            ).strip()

            dispatch["team"] = team[:100]

        dispatch["updated_at"] = now_iso()

        save_event("dispatch", dispatch)

        return jsonify({
            "dispatch": dispatch
        })


# ============================================================
# INCIDENT API
# ============================================================

@app.get("/api/incidents")
def get_incidents():

    with lock:

        return jsonify({
            "incidents": incidents[:50]
        })


@app.post("/api/incidents")
def post_incident():

    data = get_json()

    title = str(
        data.get("title") or ""
    ).strip()

    junction_id = data.get("junction_id")

    if not title or len(title) > 200:
        return json_error(
            "Incident title is required and must be under 200 characters"
        )

    with lock:

        if junction_id not in traffic:
            return json_error("Invalid junction")

        incident = {
            "id": uuid.uuid4().hex[:8].upper(),
            "title": title,
            "junction_id": junction_id,
            "junction": traffic[junction_id]["name"],
            "status": "Reported",
            "created_at": now_iso()
        }

        incidents.insert(0, incident)

        incidents[:] = incidents[:MAX_INCIDENTS]

        save_event("incident", incident)

        return jsonify({
            "incident": incident
        }), 201


# ============================================================
# TRAFFIC SIGNAL API
# ============================================================

@app.get("/api/signals")
def all_signals():

    with lock:

        return jsonify({
            "signals": signals,
            "junctions": list(traffic.values()),
            "control_mode": "SIMULATED ADAPTIVE CONTROL"
        })


@app.post("/api/signals/<junction_id>")
def set_signal(junction_id):

    data = get_json()

    with lock:

        if junction_id not in signals:
            return json_error("Unknown junction", 404)

        signal = signals[junction_id]

        if signal["emergency_override"]:
            return json_error(
                "Emergency override is active",
                409
            )

        # Support the original Adaptive/Manual interface.
        mode = data.get("mode")

        # Also support the frontend's Green/Yellow/Red selector.
        requested_state = data.get("state")

        if mode is None:

            if requested_state is not None:
                mode = "Manual"
            else:
                mode = signal["mode"]

        if mode not in ("Adaptive", "Manual"):
            return json_error(
                "Mode must be Adaptive or Manual"
            )

        try:
            green = int(
                data.get(
                    "green_seconds",
                    signal["green_seconds"]
                )
            )
        except (TypeError, ValueError):
            return json_error("Invalid green duration")

        if not 10 <= green <= 120:
            return json_error(
                "Green time must be between 10 and 120 seconds"
            )

        if requested_state is not None:

            if requested_state not in (
                "Green",
                "Yellow",
                "Red"
            ):
                return json_error("Invalid signal state")

            signal["state"] = requested_state

        signal["mode"] = mode
        signal["green_seconds"] = green

        signal["calculation"] = (
            "Operator-selected simulated signal state"
            if mode == "Manual"
            else "Density-responsive simulated recommendation"
        )

        return jsonify({
            "signal": signal
        })


# ============================================================
# AI CONGESTION PREDICTION
# ============================================================

@app.get("/api/ai/congestion-prediction")
def predictions():

    with lock:

        # Avoid repeating prediction work on every refresh.
        if (
            prediction_cache["data"] is not None
            and time.monotonic() - prediction_cache["created"] < 20
        ):

            return jsonify(
                prediction_cache["data"]
            )

        result = {
            "predictions": [
                prediction_for(junction_id)
                for junction_id in traffic
            ],

            "horizons_minutes": [15, 30, 60],

            "data_mode": "SIMULATED OBSERVATIONS"
        }

        prediction_cache["data"] = result
        prediction_cache["created"] = time.monotonic()

        return jsonify(result)


@app.get("/api/ai/patterns")
def patterns():

    with db() as con:

        rows = con.execute(
            """
            SELECT
                substr(observed_at, 1, 13) AS hour_bucket,
                AVG(vehicles * 1.0 / capacity) AS ratio,
                COUNT(*) AS samples
            FROM observations
            GROUP BY hour_bucket
            ORDER BY hour_bucket
            """
        ).fetchall()

    buckets = {}

    for row in rows:

        try:
            hour = int(row["hour_bucket"][11:13])
        except (TypeError, ValueError):
            continue

        buckets.setdefault(hour, []).append({
            "ratio": row["ratio"],
            "samples": row["samples"]
        })

    result = []

    for hour, values in sorted(buckets.items()):

        ratios = [
            item["ratio"]
            for item in values
        ]

        result.append({
            "hour": hour,
            "average_load": round(
                sum(ratios) / len(ratios),
                3
            ),
            "samples": sum(
                item["samples"]
                for item in values
            )
        })

    return jsonify({
        "patterns": result,
        "status": (
            "Based on recorded observations. "
            "This is not live sensor data."
        )
    })


# ============================================================
# AI ALERT API
# ============================================================

@app.post("/api/ai/alerts")
def create_alert():

    data = get_json()

    alert_type = data.get("type")
    junction_id = data.get("junction_id")

    description = str(
        data.get("description") or ""
    ).strip()

    allowed = [
        "Possible Accident",
        "Red Light Violation",
        "Abnormal Congestion",
        "Stopped Vehicle",
        "Other"
    ]

    if alert_type not in allowed:
        return json_error("Invalid alert type")

    if not description or len(description) > 1000:
        return json_error(
            "Description is required and must be under 1000 characters"
        )

    with lock:

        if junction_id not in traffic:
            return json_error("Invalid junction")

        alert = {
            "id": uuid.uuid4().hex[:8].upper(),
            "type": alert_type,
            "junction_id": junction_id,
            "junction": traffic[junction_id]["name"],
            "description": description,
            "status": "Pending Verification",
            "source": str(
                data.get("source")
                or "Operator submitted"
            )[:100],
            "created_at": now_iso()
        }

        ai_alerts.insert(0, alert)

        ai_alerts[:] = ai_alerts[:MAX_ALERTS]

        save_event("ai_alert", alert)

        return jsonify({
            "alert": alert
        }), 201


@app.get("/api/ai/alerts")
def get_alerts():

    with lock:

        return jsonify({
            "alerts": ai_alerts[:50]
        })


@app.post("/api/ai/alerts/<alert_id>/status")
def alert_status(alert_id):

    data = get_json()

    status = data.get("status")

    if status not in (
        "Confirmed",
        "Rejected",
        "Resolved"
    ):
        return json_error("Invalid alert status")

    with lock:

        alert = next(
            (
                item for item in ai_alerts
                if item["id"] == alert_id
            ),
            None
        )

        if not alert:
            return json_error("Alert not found", 404)

        alert["status"] = status
        alert["reviewed_at"] = now_iso()

        save_event("ai_alert", alert)

        return jsonify({
            "alert": alert
        })


# ============================================================
# EMERGENCY VEHICLE AND GREEN CORRIDOR
# ============================================================

def release_corridor(vehicle_id):

    for signal in signals.values():

        if signal.get("emergency_vehicle_id") != vehicle_id:
            continue

        signal["mode"] = signal.pop(
            "normal_mode",
            "Adaptive"
        )

        signal["green_seconds"] = signal.pop(
            "normal_green_seconds",
            40
        )

        signal["emergency_override"] = False

        signal["state"] = "Green"

        signal.pop(
            "emergency_vehicle_id",
            None
        )

    green_corridors.pop(
        vehicle_id,
        None
    )



@app.post("/api/emergency/vehicles")
def update_emergency():
    data = get_json()

    vehicle_id = str(data.get("vehicle_id") or "").strip()

    try:
        lat = float(data.get("lat", data.get("latitude")))
        lng = float(data.get("lng", data.get("longitude")))
        speed = float(data.get("speed_kmh", data.get("speed", 30)))
    except (TypeError, ValueError):
        return json_error(
            "Vehicle ID, latitude, longitude and valid speed are required"
        )

    if (
        not vehicle_id
        or len(vehicle_id) > 100
        or not math.isfinite(lat)
        or not math.isfinite(lng)
        or not math.isfinite(speed)
        or not -90 <= lat <= 90
        or not -180 <= lng <= 180
        or not 0 <= speed <= 200
    ):
        return json_error("Invalid vehicle ID, coordinates or speed")

    vehicle_type = str(
        data.get("vehicle_type") or "Ambulance"
    ).strip()[:50]

    heading = data.get("heading")

    if heading is not None:
        try:
            heading = float(heading)
            if not math.isfinite(heading):
                return json_error("Invalid vehicle heading")
            heading = heading % 360
        except (TypeError, ValueError):
            return json_error("Invalid vehicle heading")

    with lock:
        vehicle = {
            "id": vehicle_id,
            "vehicle_id": vehicle_id,
            "vehicle_type": vehicle_type,
            "lat": lat,
            "lng": lng,
            "speed": speed,
            "speed_kmh": speed,
            "heading": heading,
            "status": "Active",
            "last_updated": now_iso()
        }

        emergency_vehicles[vehicle_id] = vehicle

        nearby = sorted(
            [
                (
                    haversine(
                        lat,
                        lng,
                        junction["lat"],
                        junction["lng"]
                    ),
                    junction
                )
                for junction in JUNCTIONS
            ],
            key=lambda item: item[0]
        )

        release_corridor(vehicle_id)

        selected = []

        eligible = [
            (distance, junction)
            for distance, junction in nearby
            if distance <= 1.5
        ]

        for distance, junction in eligible[:3]:
            signal = signals[junction["id"]]

            if signal.get("emergency_vehicle_id") not in (
                None,
                vehicle_id
            ):
                continue

            if not signal["emergency_override"]:
                signal["normal_mode"] = signal["mode"]
                signal["normal_green_seconds"] = signal["green_seconds"]

            signal.update({
                "mode": "Emergency",
                "state": "Green",
                "green_seconds": 120,
                "emergency_override": True,
                "emergency_vehicle_id": vehicle_id
            })

            selected.append({
                "junction_id": junction["id"],
                "junction": junction["name"],
                "distance_km": round(distance, 3)
            })

        if selected:
            green_corridors[vehicle_id] = {
                "vehicle_id": vehicle_id,
                "junctions": selected,
                "status": "Active",
                "activated_at": now_iso(),
                "data_mode": "SIMULATED SIGNAL OVERRIDE"
            }

            vehicle["corridor_status"] = "Active"
        else:
            vehicle["corridor_status"] = "Waiting for eligible junction"

        nearest_distance, nearest_junction = nearby[0]

        vehicle["nearest_junction"] = nearest_junction["name"]
        vehicle["distance_to_nearest_km"] = round(nearest_distance, 3)

        vehicle["eta_minutes"] = (
            round(nearest_distance / speed * 60, 2)
            if speed > 0 else None
        )

        vehicle["upcoming_junctions"] = [
            {
                "junction_id": junction["id"],
                "junction": junction["name"],
                "distance_km": round(distance, 3)
            }
            for distance, junction in nearby[:5]
        ]

        return jsonify({
            "message": "GPS updated; signal action is simulated",
            "vehicle": vehicle,
            "corridor": green_corridors.get(vehicle_id),
            "data_mode": "SIMULATED SIGNAL CONTROL"
        })


@app.get("/api/emergency/vehicles")
def emergency_list():

    with lock:

        vehicles = list(
            emergency_vehicles.values()
        )

        return jsonify({
            "vehicles": vehicles,

            "count": sum(
                vehicle["status"] == "Active"
                for vehicle in vehicles
            )
        })


@app.get("/api/emergency/corridors")
def corridor_list():

    with lock:

        return jsonify({
            "corridors": list(
                green_corridors.values()
            )
        })


@app.post("/api/emergency/vehicles/<vehicle_id>/complete")
def emergency_complete(vehicle_id):

    with lock:

        vehicle = emergency_vehicles.get(vehicle_id)

        if not vehicle:
            return json_error(
                "Vehicle not found",
                404
            )

        release_corridor(vehicle_id)

        vehicle["status"] = "Completed"

        vehicle["corridor_status"] = "Released"

        vehicle["completed_at"] = now_iso()

        return jsonify({
            "message": (
                "Emergency completed; "
                "simulated overrides released"
            ),
            "vehicle": vehicle
        })


# ============================================================
# POLLUTION MONITORING
# ============================================================

@app.post("/api/environment/pollution")
def pollution_post():

    data = get_json()

    junction_id = data.get("junction_id")

    try:
        aqi = float(data.get("aqi"))
    except (TypeError, ValueError):
        return json_error("AQI must be numeric")

    if not math.isfinite(aqi):
        return json_error("Invalid AQI value")

    with lock:

        if junction_id not in traffic:
            return json_error("Invalid junction")

        if not 0 <= aqi <= 1000:
            return json_error("AQI must be between 0 and 1000")

        reading = {
            "id": uuid.uuid4().hex[:8].upper(),
            "junction_id": junction_id,
            "junction": traffic[junction_id]["name"],
            "aqi": aqi,
            "source": str(
                data.get("source")
                or "Manual sensor input"
            )[:100],
            "created_at": now_iso()
        }

        pollution_readings.insert(0, reading)

        pollution_readings[:] = (
            pollution_readings[:MAX_POLLUTION_READINGS]
        )

        save_event("pollution", reading)

        return jsonify({
            "reading": reading
        }), 201


@app.get("/api/environment/pollution")
def pollution_get():

    with lock:

        return jsonify({
            "readings": pollution_readings[:50],
            "data_mode": "MANUAL OR EXTERNAL SENSOR INPUT"
        })


# ============================================================
# UNIFIED CONTROL CENTRE
# ============================================================

@app.get("/api/control-centre")
def control_centre():

    with lock:

        active = [
            vehicle
            for vehicle in emergency_vehicles.values()
            if vehicle["status"] == "Active"
        ]

        pending = [
            alert
            for alert in ai_alerts
            if alert["status"] == "Pending Verification"
        ]

        return jsonify({

            "summary": {

                "total_junctions": len(JUNCTIONS),

                "total_vehicles": sum(
                    item["vehicles"]
                    for item in traffic.values()
                ),

                "high_congestion": sum(
                    item["density"] == "High"
                    for item in traffic.values()
                ),

                "active_emergencies": len(active),

                "active_corridors": len(
                    green_corridors
                ),

                "active_dispatches": sum(
                    item["status"] != "Resolved"
                    for item in dispatches
                ),

                "pending_ai_alerts": len(pending)
            },

            "junctions": list(
                traffic.values()
            ),

            "signals": signals,

            "emergency_vehicles": active,

            "corridors": list(
                green_corridors.values()
            ),

            "dispatches": dispatches[:20],

            "alerts": pending[:20],

            "updated_at": now_iso(),

            "data_mode": DATA_MODE
        })


# ============================================================
# SYSTEM HEALTH
# ============================================================

@app.get("/api/system/health")
def health():

    database_status = "Online"

    try:

        with db() as con:
            con.execute("SELECT 1").fetchone()

    except sqlite3.Error:

        database_status = "Unavailable"

    status = (
        "Online"
        if database_status == "Online"
        else "Degraded"
    )

    return jsonify({

        "status": status,

        "application": APP_NAME,

        "city": CITY_NAME,

        "junction_count": len(JUNCTIONS),

        "database": database_status,

        "machine_learning": (
            "scikit-learn available"
            if ML_AVAILABLE
            else "Fallback mode - install scikit-learn"
        ),

        "data_mode": DATA_MODE,

        "signal_control": (
            "Simulation only - no physical signal connection"
        ),

        "timestamp": now_iso()
    })


# ============================================================
# APPLICATION ERROR HANDLERS
# ============================================================

@app.errorhandler(404)
def not_found(error):

    return jsonify({
        "success": False,
        "error": "Requested resource not found"
    }), 404


@app.errorhandler(405)
def method_not_allowed(error):

    return jsonify({
        "success": False,
        "error": "HTTP method not allowed"
    }), 405


@app.errorhandler(500)
def internal_error(error):

    app.logger.exception(
        "Internal server error: %s",
        error
    )

    return jsonify({
        "success": False,
        "error": "Internal server error"
    }), 500


# ============================================================
# INITIALIZE DATABASE AND APPLICATION STATE
# ============================================================

init_db()
init_state()


# ============================================================
# START APPLICATION
# ============================================================

if __name__ == "__main__":

    app.run(
        host="0.0.0.0",
        port=int(
            os.environ.get("PORT", 5000)
        ),
        debug=os.environ.get("FLASK_DEBUG", "0") == "1",
        threaded=True
    )
