
/* =========================================================
   SMART BENGALURU TRAFFIC MANAGEMENT
   ADVANCED TRAFFIC INTELLIGENCE MODULE
   Compatible with existing Flask API endpoints
========================================================= */

"use strict";

// =========================================================
// 1. CONFIGURATION
// =========================================================

const TRAFFIC_CONFIG = {
    refreshInterval: 15000,
    requestTimeout: 12000,
    maxVehiclesPerJunction: 100000,
    maxAQI: 1000,
    enableNotifications: true
};

let trafficRefreshTimer = null;
let trafficRequestInProgress = false;
let lastTrafficSnapshot = [];
let lastTrafficUpdate = null;

// =========================================================
// 2. COMMON API HELPER
// =========================================================

async function trafficApi(url, options = {}) {
    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        TRAFFIC_CONFIG.requestTimeout
    );

    try {
        const response = await fetch(url, {
            ...options,
            signal: controller.signal,
            headers: {
                ...(options.headers || {}),
                "Content-Type": "application/json"
            }
        });

        let data = {};

        try {
            data = await response.json();
        } catch {
            if (response.ok) return {};

            throw new Error(
                `Server returned an invalid response (${response.status}).`
            );
        }

        if (!response.ok) {
            throw new Error(
                data.error ||
                data.message ||
                `Request failed: ${response.status}`
            );
        }

        return data;

    } catch (error) {
        if (error.name === "AbortError") {
            throw new Error("Server request timed out. Please try again.");
        }

        throw error;

    } finally {
        clearTimeout(timeout);
    }
}

// =========================================================
// 3. SAFE HELPERS
// =========================================================

function escapeTrafficText(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function trafficNumber(value, fallback = 0) {
    const number = Number(value);

    return Number.isFinite(number) ? number : fallback;
}

function trafficElement(id) {
    return document.getElementById(id);
}

function trafficMessage(id, message) {
    const element = trafficElement(id);

    if (element) {
        element.textContent = message;
    }
}

function trafficTime() {
    return new Date().toLocaleTimeString("en-IN");
}

function normalizeDensity(value) {
    const density = String(value || "").toLowerCase();

    if (density === "high") return "high";
    if (density === "moderate" || density === "medium") {
        return "moderate";
    }
    if (density === "low") return "low";

    return "unknown";
}

function getTrafficRisk(junction) {
    const density = normalizeDensity(junction.density);
    const occupancy = trafficNumber(junction.occupancy_percent);

    if (density === "high" || occupancy >= 85) return "high";
    if (density === "moderate" || occupancy >= 55) return "moderate";
    if (density === "low") return "low";

    return "unknown";
}

// =========================================================
// 4. TRAFFIC ANALYTICS
// =========================================================

function calculateTrafficAnalytics(junctions) {
    const analytics = {
        totalVehicles: 0,
        totalCapacity: 0,
        high: 0,
        moderate: 0,
        low: 0,
        unknown: 0,
        averageOccupancy: 0,
        criticalJunctions: [],
        busiestJunction: null
    };

    if (!Array.isArray(junctions) || !junctions.length) {
        return analytics;
    }

    let occupancyTotal = 0;
    let occupancyCount = 0;

    junctions.forEach(junction => {
        const vehicles = Math.max(
            0,
            trafficNumber(junction.vehicles)
        );

        const capacity = Math.max(
            0,
            trafficNumber(junction.capacity)
        );

        analytics.totalVehicles += vehicles;
        analytics.totalCapacity += capacity;

        const risk = getTrafficRisk(junction);

        analytics[risk]++;

        const occupancy = trafficNumber(
            junction.occupancy_percent,
            capacity > 0 ? (vehicles / capacity) * 100 : 0
        );

        occupancyTotal += occupancy;
        occupancyCount++;

        if (risk === "high") {
            analytics.criticalJunctions.push(junction);
        }

        if (
            !analytics.busiestJunction ||
            vehicles > trafficNumber(
                analytics.busiestJunction.vehicles
            )
        ) {
            analytics.busiestJunction = junction;
        }
    });

    analytics.averageOccupancy = occupancyCount
        ? Math.round(occupancyTotal / occupancyCount)
        : 0;

    return analytics;
}

// =========================================================
// 5. LOAD TRAFFIC DATA
// =========================================================

async function loadTrafficData() {
    if (trafficRequestInProgress) {
        return lastTrafficSnapshot;
    }

    trafficRequestInProgress = true;

    try {
        const data = await trafficApi("/api/traffic");

        const junctions = Array.isArray(data.junctions)
            ? data.junctions
            : [];

        lastTrafficSnapshot = junctions;
        lastTrafficUpdate = new Date();

        renderJunctionCards(junctions);
        updateJunctionDropdowns(junctions);
        updateTrafficStatistics(junctions);
        updateTrafficMapSafely(junctions);

        return junctions;

    } catch (error) {
        console.error("Traffic loading error:", error);

        trafficMessage(
            "lastUpdated",
            "Traffic data unavailable"
        );

        return lastTrafficSnapshot;

    } finally {
        trafficRequestInProgress = false;
    }
}

// =========================================================
// 6. UPDATE TRAFFIC STATISTICS
// =========================================================

function updateTrafficStatistics(junctions) {
    const analytics = calculateTrafficAnalytics(junctions);

    const values = {
        totalVehicles: analytics.totalVehicles,
        highCount: analytics.high,
        moderateCount: analytics.moderate,
        lowCount: analytics.low,
        controlJunctions: junctions.length
    };

    Object.entries(values).forEach(([id, value]) => {
        const element = trafficElement(id);

        if (element) {
            element.textContent = Number(value).toLocaleString("en-IN");
        }
    });

    trafficMessage(
        "lastUpdated",
        "Updated: " + trafficTime()
    );

    trafficMessage(
        "controlCentreUpdated",
        "Updated: " + trafficTime()
    );

    renderTrafficIntelligence(analytics);
}

// =========================================================
// 7. MAP INTEGRATION
// =========================================================

function updateTrafficMapSafely(junctions) {
    if (typeof updateTrafficMap !== "function") {
        return;
    }

    try {
        updateTrafficMap(junctions);
    } catch (error) {
        console.error("Traffic map update failed:", error);
    }
}

// =========================================================
// 8. JUNCTION CARDS
// =========================================================

function renderJunctionCards(junctions) {
    const container = trafficElement("junctionGrid");

    if (!container) return;

    if (!junctions.length) {
        container.innerHTML = "<p>No junction data available.</p>";
        return;
    }

    container.innerHTML = junctions.map(junction => {
        const density = normalizeDensity(junction.density);
        const risk = getTrafficRisk(junction);

        const vehicles = Math.max(
            0,
            trafficNumber(junction.vehicles)
        );

        const capacity = Math.max(
            0,
            trafficNumber(junction.capacity)
        );

        const occupancy = trafficNumber(
            junction.occupancy_percent,
            capacity > 0 ? (vehicles / capacity) * 100 : 0
        );

        const safeOccupancy = Math.max(
            0,
            Math.min(100, occupancy)
        );

        const name = junction.name ||
            junction.junction ||
            junction.id ||
            "Unknown junction";

        return `
            <div class="junction-card traffic-risk-${risk}">
                <h3>${escapeTrafficText(name)}</h3>

                <span class="density-badge ${density}">
                    ${escapeTrafficText(risk.toUpperCase())}
                </span>

                <p>
                    Vehicles:
                    <strong>${vehicles.toLocaleString("en-IN")}</strong>
                </p>

                <p>
                    Capacity:
                    ${capacity.toLocaleString("en-IN")}
                </p>

                <p>Traffic: ${Math.round(occupancy)}%</p>

                <div class="traffic-progress">
                    <div
                        class="traffic-progress-fill ${density}"
                        style="width:${safeOccupancy}%">
                    </div>
                </div>

                <p>
                    Trend:
                    ${escapeTrafficText(junction.trend || "Monitoring")}
                </p>
            </div>
        `;
    }).join("");
}

// =========================================================
// 9. JUNCTION DROPDOWNS
// =========================================================

function updateJunctionDropdowns(junctions) {
    const ids = [
        "dispatchJunction",
        "incidentJunction",
        "aiAlertJunction",
        "pollutionJunction"
    ];

    ids.forEach(id => {
        const select = trafficElement(id);

        if (!select) return;

        const previousValue = select.value;

        select.innerHTML =
            '<option value="">Select Junction</option>';

        junctions.forEach(junction => {
            const option = document.createElement("option");

            option.value = junction.id;

            option.textContent =
                junction.name ||
                junction.junction ||
                junction.id;

            select.appendChild(option);
        });

        if (
            junctions.some(
                junction =>
                    String(junction.id) === String(previousValue)
            )
        ) {
            select.value = previousValue;
        }
    });
}

// =========================================================
// 10. TRAFFIC INTELLIGENCE PANEL
// =========================================================

function renderTrafficIntelligence(analytics) {
    let panel = trafficElement("trafficIntelligenceSummary");

    if (!panel) {
        const junctionGrid = trafficElement("junctionGrid");

        if (!junctionGrid) return;

        panel = document.createElement("section");
        panel.id = "trafficIntelligenceSummary";
        panel.className = "traffic-intelligence-panel";

        junctionGrid.insertAdjacentElement("afterend", panel);
    }

    const busiest = analytics.busiestJunction;

    const busiestName = busiest
        ? busiest.name || busiest.junction || busiest.id
        : "Not available";

    panel.innerHTML = `
        <div class="intelligence-header">
            <h3>Traffic Intelligence Overview</h3>
            <span>Live dashboard analysis</span>
        </div>

        <div class="intelligence-grid">

            <div class="intelligence-card">
                <span>Total junctions</span>
                <strong>${analytics.high + analytics.moderate +
                    analytics.low + analytics.unknown}</strong>
            </div>

            <div class="intelligence-card">
                <span>Average occupancy</span>
                <strong>${analytics.averageOccupancy}%</strong>
            </div>

            <div class="intelligence-card">
                <span>Critical junctions</span>
                <strong>${analytics.high}</strong>
            </div>

            <div class="intelligence-card">
                <span>Busiest junction</span>
                <strong>${escapeTrafficText(busiestName)}</strong>
            </div>

        </div>

        <div class="intelligence-recommendation">
            <strong>Traffic recommendation</strong>
            <p>${escapeTrafficText(
                getTrafficRecommendation(analytics)
            )}</p>
        </div>
    `;
}

function getTrafficRecommendation(analytics) {
    if (analytics.high > 0) {
        return `${analytics.high} junction(s) have high traffic density. `
            + "Prioritise monitoring, review signal timing, and consider "
            + "dispatching traffic personnel where necessary.";
    }

    if (analytics.moderate > 0) {
        return "Moderate congestion detected. Monitor vehicle flow and "
            + "review signal timing at affected junctions.";
    }

    if (analytics.low > 0) {
        return "Traffic is currently relatively smooth at the monitored "
            + "junctions. Continue routine monitoring.";
    }

    return "Waiting for valid traffic data.";
}

// =========================================================
// 11. SIGNAL CONTROLS
// =========================================================

async function renderSignalControls() {
    const container = trafficElement("signalGrid");

    if (!container) return;

    try {
        const data = await trafficApi("/api/signals");

        const signals = Array.isArray(data.signals)
            ? data.signals
            : [];

        if (!signals.length) {
            container.innerHTML =
                "<p>No signal data available.</p>";
            return;
        }

        container.innerHTML = signals.map(signal => {
            const junctionId = String(
                signal.junction_id ?? ""
            );

            const safeId = escapeTrafficText(junctionId);

            const greenTime = trafficNumber(signal.green_time);

            const recommendation = getSignalRecommendation(
                junctionId
            );

            return `
                <div class="signal-card">
                    <h3>${escapeTrafficText(
                        signal.junction || junctionId
                    )}</h3>

                    <p>
                        Current signal:
                        <strong>${escapeTrafficText(
                            signal.state || "Unknown"
                        )}</strong>
                    </p>

                    <p>
                        Mode:
                        ${escapeTrafficText(signal.mode || "Normal")}
                    </p>

                    <p>Green time: ${greenTime} seconds</p>

                    <p class="signal-recommendation">
                        Recommendation:
                        ${escapeTrafficText(recommendation)}
                    </p>

                    <label for="signal-${safeId}">
                        Set signal
                    </label>

                    <select id="signal-${safeId}">
                        <option value="Green">Green</option>
                        <option value="Yellow">Yellow</option>
                        <option value="Red">Red</option>
                    </select>

                    <button
                        type="button"
                        onclick="saveSignal('${encodeURIComponent(junctionId)}')">
                        Update Signal
                    </button>
                </div>
            `;
        }).join("");

        signals.forEach(signal => {
            const select = trafficElement(
                "signal-" + String(signal.junction_id ?? "")
            );

            if (select) {
                select.value = signal.state || "Red";
            }
        });

    } catch (error) {
        console.error("Signal loading error:", error);

        container.innerHTML =
            "<p>Unable to load signal information.</p>";
    }
}

function getSignalRecommendation(junctionId) {
    const junction = lastTrafficSnapshot.find(
        item => String(item.id) === String(junctionId)
    );

    if (!junction) {
        return "Insufficient traffic data";
    }

    const risk = getTrafficRisk(junction);

    if (risk === "high") {
        return "Review longer green phase after safety checks";
    }

    if (risk === "moderate") {
        return "Monitor and balance signal phases";
    }

    if (risk === "low") {
        return "Normal signal timing";
    }

    return "Continue monitoring";
}

// =========================================================
// 12. SAVE SIGNAL
// =========================================================

async function saveSignal(encodedJunctionId) {
    const junctionId = decodeURIComponent(encodedJunctionId);

    const select = trafficElement("signal-" + junctionId);

    if (!select) return;

    try {
        const data = await trafficApi(
            `/api/signals/${encodeURIComponent(junctionId)}`,
            {
                method: "POST",
                body: JSON.stringify({
                    state: select.value
                })
            }
        );

        alert(data.message || "Signal setting updated.");

        await renderSignalControls();

    } catch (error) {
        alert("Signal update failed: " + error.message);
    }
}

// =========================================================
// 13. SUBMIT AI ALERT
// =========================================================

async function submitAIAlert() {
    const type = trafficElement("aiAlertType")?.value;

    const junctionId =
        trafficElement("aiAlertJunction")?.value;

    const description =
        trafficElement("aiAlertDescription")?.value.trim();

    const message = trafficElement("aiAlertMessage");

    if (!type || !junctionId || !description) {
        if (message) {
            message.textContent =
                "Please complete all alert fields.";
        }

        return;
    }

    try {
        const data = await trafficApi("/api/ai/alerts", {
            method: "POST",
            body: JSON.stringify({
                type,
                junction_id: junctionId,
                description
            })
        });

        if (message) {
            message.textContent =
                data.message || "Alert submitted successfully.";
        }

        trafficElement("aiAlertDescription").value = "";

        await Promise.all([
            loadAIAlerts(),
            loadControlCentre()
        ]);

    } catch (error) {
        if (message) {
            message.textContent = error.message;
        }

        console.error("AI alert submission error:", error);
    }
}

// =========================================================
// 14. LOAD AI ALERTS
// =========================================================

async function loadAIAlerts() {
    const container = trafficElement("aiAlertList");

    if (!container) return;

    try {
        const data = await trafficApi("/api/ai/alerts");

        const alerts = Array.isArray(data.alerts)
            ? data.alerts
            : [];

        if (!alerts.length) {
            container.innerHTML =
                "<p>No AI alerts reported.</p>";
            return;
        }

        container.innerHTML = alerts.map(alert => {
            const id = String(alert.id ?? "");

            const isResolved =
                String(alert.status).toLowerCase() === "resolved";

            return `
                <div class="alert-card">
                    <h3>${escapeTrafficText(alert.type)}</h3>

                    <p>${escapeTrafficText(alert.description)}</p>

                    <p>
                        Junction:
                        ${escapeTrafficText(alert.junction)}
                    </p>

                    <p>
                        Status:
                        ${escapeTrafficText(alert.status)}
                    </p>

                    ${!isResolved ? `
                        <button
                            type="button"
                            onclick="updateAIAlertStatus(
                                '${encodeURIComponent(id)}',
                                'Resolved'
                            )">
                            Mark Resolved
                        </button>
                    ` : ""}
                </div>
            `;
        }).join("");

    } catch (error) {
        console.error("AI alerts loading error:", error);
    }
}

// =========================================================
// 15. UPDATE AI ALERT STATUS
// =========================================================

async function updateAIAlertStatus(encodedId, status) {
    const id = decodeURIComponent(encodedId);

    try {
        await trafficApi(
            `/api/ai/alerts/${encodeURIComponent(id)}/status`,
            {
                method: "POST",
                body: JSON.stringify({ status })
            }
        );

        await Promise.all([
            loadAIAlerts(),
            loadControlCentre()
        ]);

    } catch (error) {
        alert("Unable to update alert: " + error.message);
    }
}

// =========================================================
// 16. POLLUTION REPORTING
// =========================================================

async function submitPollutionReading() {
    const junctionId =
        trafficElement("pollutionJunction")?.value;

    const aqiInput = trafficElement("pollutionAqi");

    const aqi = Number(aqiInput?.value);

    const message = trafficElement("pollutionMessage");

    if (
        !junctionId ||
        !aqiInput?.value.trim() ||
        !Number.isFinite(aqi) ||
        aqi < 0 ||
        aqi > TRAFFIC_CONFIG.maxAQI
    ) {
        if (message) {
            message.textContent =
                "Enter a valid junction and AQI between 0 and 1000.";
        }

        return;
    }

    try {
        const data = await trafficApi(
            "/api/environment/pollution",
            {
                method: "POST",
                body: JSON.stringify({
                    junction_id: junctionId,
                    aqi
                })
            }
        );

        if (message) {
            message.textContent =
                data.message || "Pollution reading saved.";
        }

        aqiInput.value = "";

        await loadPollutionReadings();

    } catch (error) {
        if (message) {
            message.textContent = error.message;
        }
    }
}

// =========================================================
// 17. POLLUTION CATEGORY
// =========================================================

function getPollutionCategory(aqi) {
    if (aqi <= 50) return "Good";
    if (aqi <= 100) return "Satisfactory";
    if (aqi <= 200) return "Moderate";
    if (aqi <= 300) return "Poor";
    if (aqi <= 400) return "Very Poor";

    return "Severe";
}

// =========================================================
// 18. LOAD POLLUTION READINGS
// =========================================================

async function loadPollutionReadings() {
    const container = trafficElement("pollutionList");

    if (!container) return;

    try {
        const data = await trafficApi(
            "/api/environment/pollution"
        );

        const readings = Array.isArray(data.readings)
            ? data.readings
            : [];

        container.innerHTML = readings.length
            ? readings.map(reading => {
                const aqi = Math.max(
                    0,
                    trafficNumber(reading.aqi)
                );

                return `
                    <div class="pollution-card">
                        <h3>${escapeTrafficText(
                            reading.junction
                        )}</h3>

                        <p>AQI: ${aqi}</p>

                        <p>${escapeTrafficText(
                            reading.category ||
                            getPollutionCategory(aqi)
                        )}</p>
                    </div>
                `;
            }).join("")
            : "<p>No pollution readings recorded.</p>";

    } catch (error) {
        console.error("Pollution loading error:", error);
    }
}

// =========================================================
// 19. CONTROL CENTRE
// =========================================================

async function loadControlCentre() {
    try {
        const data = await trafficApi("/api/control-centre");

        const summary = data.summary || {};

        const values = {
            controlJunctions: summary.total_junctions ?? 0,
            controlEmergencies: summary.active_emergencies ?? 0,
            controlCorridors: summary.active_corridors ?? 0,
            controlAlerts: summary.pending_ai_alerts ?? 0
        };

        Object.entries(values).forEach(([id, value]) => {
            const element = trafficElement(id);

            if (element) {
                element.textContent = value;
            }
        });

        trafficMessage(
            "controlCentreUpdated",
            "Updated: " + trafficTime()
        );

    } catch (error) {
        console.error("Control centre error:", error);
    }
}

// =========================================================
// 20. EMERGENCY VEHICLES
// =========================================================

async function loadEmergencyVehicles() {
    try {
        const data = await trafficApi(
            "/api/emergency/vehicles"
        );

        const vehicles = Array.isArray(data.vehicles)
            ? data.vehicles
            : [];

        if (typeof updateEmergencyVehicleMap === "function") {
            updateEmergencyVehicleMap(vehicles);
        }

        const container = trafficElement(
            "emergencyVehicleList"
        );

        if (!container) return;

        container.innerHTML = vehicles.length
            ? vehicles.map(vehicle => {
                const vehicleId = String(
                    vehicle.vehicle_id ??
                    vehicle.id ??
                    "Unknown"
                );

                const lat = Number(
                    vehicle.lat ?? vehicle.latitude
                );

                const lng = Number(
                    vehicle.lng ??
                    vehicle.lon ??
                    vehicle.longitude
                );

                const locationValid =
                    Number.isFinite(lat) &&
                    Number.isFinite(lng) &&
                    lat >= -90 &&
                    lat <= 90 &&
                    lng >= -180 &&
                    lng <= 180;

                const speed = Math.max(
                    0,
                    trafficNumber(
                        vehicle.speed_kmh ?? vehicle.speed
                    )
                );

                return `
                    <div class="emergency-card">
                        <h3>${escapeTrafficText(vehicleId)}</h3>

                        <p>Type:
                            ${escapeTrafficText(
                                vehicle.vehicle_type ||
                                "Emergency Vehicle"
                            )}
                        </p>

                        <p>Location:
                            ${
                                locationValid
                                    ? `${lat.toFixed(5)}, ${lng.toFixed(5)}`
                                    : "GPS unavailable"
                            }
                        </p>

                        <p>Speed: ${speed} km/h</p>

                        <p>Status:
                            ${escapeTrafficText(
                                vehicle.status || "Active"
                            )}
                        </p>

                        <button
                            type="button"
                            onclick="completeEmergencyVehicle(
                                '${encodeURIComponent(vehicleId)}'
                            )">
                            Complete Emergency
                        </button>
                    </div>
                `;
            }).join("")
            : "<p>No emergency vehicles registered.</p>";

    } catch (error) {
        console.error("Emergency vehicle loading error:", error);
    }
}

// =========================================================
// 21. GREEN CORRIDORS
// =========================================================

async function loadGreenCorridors() {
    try {
        const data = await trafficApi(
            "/api/emergency/corridors"
        );

        const corridors = Array.isArray(data.corridors)
            ? data.corridors
            : [];

        const container = trafficElement("greenCorridorList");

        if (!container) return;

        container.innerHTML = corridors.length
            ? corridors.map(corridor => `
                <div class="corridor-card">
                    <h3>${escapeTrafficText(
                        corridor.vehicle_id
                    )}</h3>

                    <p>Junctions:
                        ${escapeTrafficText(
                            Array.isArray(corridor.junctions)
                                ? corridor.junctions.join(", ")
                                : ""
                        )}
                    </p>

                    <p>Status:
                        ${escapeTrafficText(
                            corridor.status || "Active"
                        )}
                    </p>
                </div>
            `).join("")
            : "<p>No active green corridors.</p>";

    } catch (error) {
        console.error("Green corridor loading error:", error);
    }
}

// =========================================================
// 22. COMPLETE EMERGENCY VEHICLE
// =========================================================

async function completeEmergencyVehicle(encodedId) {
    const id = decodeURIComponent(encodedId);

    if (!confirm("Mark this emergency vehicle as completed?")) {
        return;
    }

    try {
        const data = await trafficApi(
            `/api/emergency/vehicles/${encodeURIComponent(id)}/complete`,
            {
                method: "POST",
                body: JSON.stringify({})
            }
        );

        alert(
            data.message ||
            "Emergency vehicle marked completed."
        );

        await Promise.all([
            loadEmergencyVehicles(),
            loadGreenCorridors(),
            loadControlCentre()
        ]);

    } catch (error) {
        alert(error.message);
    }
}

// =========================================================
// 23. TRAFFIC CHANGE DETECTION
// =========================================================

function detectTrafficChanges(junctions) {
    if (!Array.isArray(junctions)) return [];

    const changes = [];

    junctions.forEach(junction => {
        const previous = lastTrafficSnapshot.find(
            item => String(item.id) === String(junction.id)
        );

        if (!previous) return;

        const oldRisk = getTrafficRisk(previous);
        const newRisk = getTrafficRisk(junction);

        if (oldRisk !== newRisk) {
            changes.push({
                junction: junction.name || junction.id,
                previous: oldRisk,
                current: newRisk
            });
        }
    });

    return changes;
}

// =========================================================
// 24. TRAFFIC HEALTH REPORT
// =========================================================

function getTrafficHealthReport() {
    const analytics = calculateTrafficAnalytics(
        lastTrafficSnapshot
    );

    return {
        generated_at: new Date().toISOString(),
        junction_count: lastTrafficSnapshot.length,
        total_vehicles: analytics.totalVehicles,
        high_traffic_junctions: analytics.high,
        moderate_traffic_junctions: analytics.moderate,
        low_traffic_junctions: analytics.low,
        average_occupancy: analytics.averageOccupancy,
        busiest_junction: analytics.busiestJunction
            ? analytics.busiestJunction.name ||
              analytics.busiestJunction.id
            : null
    };
}

// =========================================================
// 25. EXPORT TRAFFIC REPORT
// =========================================================

function exportTrafficReport() {
    const report = getTrafficHealthReport();

    const blob = new Blob(
        [JSON.stringify(report, null, 2)],
        { type: "application/json" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = "bengaluru-traffic-report.json";

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
}

// =========================================================
// 26. REFRESH ALL TRAFFIC MODULES
// =========================================================

async function refreshTrafficModules() {
    await Promise.allSettled([
        loadTrafficData(),
        renderSignalControls(),
        loadAIAlerts(),
        loadPollutionReadings(),
        loadEmergencyVehicles(),
        loadGreenCorridors(),
        loadControlCentre()
    ]);
}

// =========================================================
// 27. EVENT CONNECTION
// =========================================================

function connectTrafficEvents() {
    const alertButton = trafficElement("submitAiAlertBtn");

    if (
        alertButton &&
        !alertButton.dataset.trafficListenerAttached
    ) {
        alertButton.addEventListener(
            "click",
            submitAIAlert
        );

        alertButton.dataset.trafficListenerAttached = "true";
    }

    const pollutionButton = trafficElement(
        "submitPollutionBtn"
    );

    if (
        pollutionButton &&
        !pollutionButton.dataset.trafficListenerAttached
    ) {
        pollutionButton.addEventListener(
            "click",
            submitPollutionReading
        );

        pollutionButton.dataset.trafficListenerAttached = "true";
    }
}

// =========================================================
// 28. START TRAFFIC MONITORING
// =========================================================

function startTrafficMonitoring() {
    if (trafficRefreshTimer) {
        clearInterval(trafficRefreshTimer);
    }

    trafficRefreshTimer = setInterval(() => {
        loadTrafficData();
        loadControlCentre();
    }, TRAFFIC_CONFIG.refreshInterval);
}

// =========================================================
// 29. INITIALIZE MODULE
// =========================================================

document.addEventListener("DOMContentLoaded", () => {
    connectTrafficEvents();

    // Initial traffic dashboard data.
    refreshTrafficModules();

    // Periodic traffic and control-centre refresh.
    startTrafficMonitoring();
});

// =========================================================
// 30. PUBLIC MODULE FUNCTIONS
// =========================================================

window.loadTrafficData = loadTrafficData;
window.renderJunctionCards = renderJunctionCards;
window.updateJunctionDropdowns = updateJunctionDropdowns;
window.renderSignalControls = renderSignalControls;
window.saveSignal = saveSignal;

window.submitAIAlert = submitAIAlert;
window.loadAIAlerts = loadAIAlerts;
window.updateAIAlertStatus = updateAIAlertStatus;

window.submitPollutionReading = submitPollutionReading;
window.loadPollutionReadings = loadPollutionReadings;

window.loadControlCentre = loadControlCentre;
window.loadEmergencyVehicles = loadEmergencyVehicles;
window.loadGreenCorridors = loadGreenCorridors;
window.completeEmergencyVehicle = completeEmergencyVehicle;

window.refreshTrafficModules = refreshTrafficModules;
window.getTrafficHealthReport = getTrafficHealthReport;
window.exportTrafficReport = exportTrafficReport;
