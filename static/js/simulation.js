
"use strict";

/* =========================================================
   SMART BENGALURU
   ADVANCED TRAFFIC SIMULATION + INTELLIGENCE + LIVE GPS
========================================================= */

/* =========================================================
   1. COMMON HELPERS
========================================================= */

function simulationEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

async function simulationApi(url, options = {}) {
    if (typeof trafficApi === "function") {
        return trafficApi(url, options);
    }

    const response = await fetch(url, {
        ...options,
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
        throw new Error(`Server error: ${response.status}`);
    }

    if (!response.ok) {
        throw new Error(data.error || data.message || "Request failed.");
    }

    return data;
}

function simulationElement(id) {
    return document.getElementById(id);
}

/* =========================================================
   2. DISPATCH MANAGEMENT
========================================================= */

async function loadDispatches() {
    try {
        const data = await simulationApi("/api/dispatch");

        const container = simulationElement("dispatchList");
        const total = simulationElement("dispatchTotal");

        if (!container) return;

        const dispatches = Array.isArray(data.dispatches)
            ? data.dispatches
            : [];

        if (total) total.textContent = dispatches.length;

        if (!dispatches.length) {
            container.innerHTML =
                '<p class="empty-state">No assistance requests.</p>';
            return;
        }

        container.innerHTML = dispatches.map(dispatch => {
            const id = String(dispatch.id ?? "");
            const status = String(dispatch.status || "Pending");

            const density = String(
                dispatch.density || "unknown"
            ).toLowerCase();

            const safeDensity = ["high", "moderate", "low"].includes(density)
                ? density
                : "unknown";

            const encodedId = encodeURIComponent(id);

            return `
                <div class="dispatch-card advanced-item">
                    <div class="dispatch-card-top">
                        <h3>${simulationEscape(dispatch.junction)}</h3>
                        <span class="density-badge ${safeDensity}">
                            ${simulationEscape(dispatch.density || "Unknown")}
                        </span>
                    </div>

                    <p>${simulationEscape(dispatch.reason)}</p>
                    <p>Vehicles: ${Number(dispatch.vehicles) || 0}</p>
                    <p>Team: ${simulationEscape(dispatch.team || "Not assigned")}</p>

                    <strong>Status: ${simulationEscape(status)}</strong>

                    <div class="dispatch-actions">
                        ${status === "Pending" ? `
                            <button type="button"
                                onclick="updateDispatchStatus('${encodedId}','Dispatched')">
                                Dispatch Team
                            </button>
                        ` : ""}

                        ${status === "Dispatched" ? `
                            <button type="button"
                                onclick="updateDispatchStatus('${encodedId}','Resolved')">
                                Mark Resolved
                            </button>
                        ` : ""}
                    </div>
                </div>
            `;
        }).join("");

    } catch (error) {
        console.error("Dispatch loading error:", error);
    }
}

async function requestTrafficAssistance() {
    const junctionInput = simulationElement("dispatchJunction");
    const reasonInput = simulationElement("dispatchReason");

    if (!junctionInput?.value) {
        alert("Please select a junction.");
        return;
    }

    const reason = reasonInput?.value.trim() ||
        "Manual traffic assistance request";

    try {
        const data = await simulationApi("/api/dispatch", {
            method: "POST",
            body: JSON.stringify({
                junction_id: junctionInput.value,
                reason
            })
        });

        if (reasonInput) reasonInput.value = "";

        alert(data.message || "Assistance request created.");

        await loadDispatches();

    } catch (error) {
        alert(error.message);
    }
}

async function updateDispatchStatus(encodedDispatchId, status) {
    const dispatchId = decodeURIComponent(encodedDispatchId);

    try {
        const data = await simulationApi(
            `/api/dispatch/${encodeURIComponent(dispatchId)}/status`,
            {
                method: "POST",
                body: JSON.stringify({
                    status,
                    team: "Traffic Response Team 01"
                })
            }
        );

        console.info(data.message || "Dispatch updated.");

        await Promise.all([
            loadDispatches(),
            typeof loadControlCentre === "function"
                ? loadControlCentre()
                : Promise.resolve()
        ]);

    } catch (error) {
        alert(error.message);
    }
}

/* =========================================================
   3. INCIDENT MANAGEMENT
========================================================= */

async function loadIncidents() {
    try {
        const data = await simulationApi("/api/incidents");

        const container = simulationElement("incidentList");

        if (!container) return;

        const incidents = Array.isArray(data.incidents)
            ? data.incidents
            : [];

        if (!incidents.length) {
            container.innerHTML =
                '<p class="empty-state">No incidents reported yet.</p>';
            return;
        }

        container.innerHTML = incidents.map(item => {
            const date = item.created_at
                ? new Date(item.created_at).toLocaleString()
                : "Time unavailable";

            return `
                <div class="incident-card advanced-item">
                    <h3>${simulationEscape(item.title)}</h3>
                    <p>Location: ${simulationEscape(item.junction)}</p>
                    <p>Status: ${simulationEscape(item.status)}</p>
                    <small>${simulationEscape(date)}</small>
                </div>
            `;
        }).join("");

    } catch (error) {
        console.error("Incident loading error:", error);
    }
}

async function submitIncident(event) {
    event.preventDefault();

    const titleInput = simulationElement("incidentTitle");
    const junctionInput = simulationElement("incidentJunction");
    const message = simulationElement("incidentMessage");
    const form = simulationElement("incidentForm");

    const title = titleInput?.value.trim();
    const junctionId = junctionInput?.value;

    if (!title || !junctionId) {
        if (message) {
            message.textContent = !title
                ? "Please enter an incident description."
                : "Please select a junction.";
        }
        return;
    }

    try {
        const data = await simulationApi("/api/incidents", {
            method: "POST",
            body: JSON.stringify({
                title,
                junction_id: junctionId
            })
        });

        if (message) {
            message.textContent =
                data.message || "Incident reported successfully.";
        }

        form?.reset();

        await loadIncidents();

    } catch (error) {
        if (message) message.textContent = error.message;
    }
}

/* =========================================================
   4. EVENT INITIALIZATION
========================================================= */

document.addEventListener("DOMContentLoaded", () => {
    const dispatchButton = simulationElement("requestDispatchBtn");

    if (dispatchButton && !dispatchButton.dataset.listenerAttached) {
        dispatchButton.addEventListener(
            "click",
            requestTrafficAssistance
        );

        dispatchButton.dataset.listenerAttached = "true";
    }

    const incidentForm = simulationElement("incidentForm");

    if (incidentForm && !incidentForm.dataset.listenerAttached) {
        incidentForm.addEventListener("submit", submitIncident);
        incidentForm.dataset.listenerAttached = "true";
    }

    loadDispatches();
    loadIncidents();
});

/* =========================================================
   5. ADVANCED TRAFFIC INTELLIGENCE CENTRE
========================================================= */

(function () {
    "use strict";

    let intelligenceTimer = null;

    function createIntelligencePanel() {
        if (simulationElement("trafficIntelligencePanel")) return;

        const panel = document.createElement("section");

        panel.id = "trafficIntelligencePanel";
        panel.className = "dashboard-section";

        panel.innerHTML = `
            <div class="advanced-panel">
                <div class="section-heading">
                    <div>
                        <h2>Traffic Intelligence Centre</h2>
                        <p>Live network analysis and adaptive recommendations</p>
                    </div>
                    <span class="section-tag">TRAFFIC AI</span>
                </div>

                <div class="intelligence-summary">
                    <div class="intelligence-card">
                        <h3>Junctions Analysed</h3>
                        <strong id="intelJunctionCount">0</strong>
                    </div>

                    <div class="intelligence-card">
                        <h3>High Congestion</h3>
                        <strong id="intelHighCount">0</strong>
                    </div>

                    <div class="intelligence-card">
                        <h3>Average Green Time</h3>
                        <strong id="intelGreenAverage">0 sec</strong>
                    </div>

                    <div class="intelligence-card">
                        <h3>Emergency Vehicles</h3>
                        <strong id="intelEmergencyCount">0</strong>
                    </div>
                </div>

                <h3>Adaptive Signal Recommendations</h3>
                <div id="adaptiveRecommendationGrid"></div>

                <h3>Congestion Forecast</h3>
                <div id="trafficForecastGrid"></div>

                <p id="intelligenceLastUpdated"></p>

                <small>
                    Simulation-based analysis. Recommendations do not
                    directly control real traffic signals.
                </small>
            </div>
        `;

        const style = document.createElement("style");
        style.id = "trafficIntelligenceStyles";

        style.textContent = `
            #trafficIntelligencePanel { margin-top:25px; }

            .intelligence-summary {
                display:grid;
                grid-template-columns:repeat(auto-fit,minmax(150px,1fr));
                gap:14px;
                margin:20px 0;
            }

            .intelligence-card,
            .adaptive-card,
            .forecast-card {
                padding:16px;
                border-radius:12px;
                background:rgba(120,140,170,.10);
                border:1px solid rgba(151,179,211,.12);
                margin-bottom:12px;
            }

            .intelligence-card strong {
                display:block;
                font-size:27px;
                margin-top:10px;
            }

            #adaptiveRecommendationGrid,
            #trafficForecastGrid {
                display:grid;
                grid-template-columns:repeat(auto-fit,minmax(220px,1fr));
                gap:12px;
                margin:15px 0 25px;
            }

            .adaptive-card h4,
            .forecast-card h4 { margin-bottom:10px; }

            .adaptive-card p,
            .forecast-card p {
                font-size:11px;
                margin-top:8px;
            }

            .intel-high { color:#ff5d69; }
            .intel-moderate { color:#f4bd48; }
            .intel-low { color:#22d6a0; }
        `;

        document.head.appendChild(style);

        const junctionGrid = simulationElement("junctionGrid");

        if (junctionGrid?.parentElement) {
            junctionGrid.parentElement.appendChild(panel);
        } else {
            document.querySelector("main")?.appendChild(panel);
        }
    }

    function calculateAdaptiveGreenTime(junction) {
        const vehicles = Math.max(
            0,
            Number(junction.vehicles) || 0
        );

        const capacity = Math.max(
            1,
            Number(junction.capacity) || 1
        );

        const density = vehicles / capacity;

        if (density >= 0.8) return 90;
        if (density >= 0.6) return 70;
        if (density >= 0.35) return 50;

        return 30;
    }

    function forecastTraffic(junction) {
        const density = String(junction.density || "").toLowerCase();
        const trend = String(junction.trend || "").toLowerCase();

        if (density === "high" && trend.includes("increas")) {
            return {
                prediction: "Very high congestion risk",
                level: "high"
            };
        }

        if (density === "high") {
            return {
                prediction: "High congestion may continue",
                level: "high"
            };
        }

        if (trend.includes("increas")) {
            return {
                prediction: "Traffic may increase",
                level: "moderate"
            };
        }

        if (trend.includes("decreas")) {
            return {
                prediction: "Traffic may improve",
                level: "low"
            };
        }

        return {
            prediction: "Traffic expected to remain stable",
            level: "low"
        };
    }

    function renderAdaptiveRecommendations(junctions) {
        const container = simulationElement(
            "adaptiveRecommendationGrid"
        );

        if (!container) return;

        container.innerHTML = junctions.length
            ? junctions.map(junction => {
                const greenTime =
                    calculateAdaptiveGreenTime(junction);

                return `
                    <div class="adaptive-card">
                        <h4>${simulationEscape(
                            junction.name || junction.id
                        )}</h4>

                        <p>Vehicles: ${Number(junction.vehicles) || 0}</p>

                        <p>Density:
                            ${simulationEscape(
                                junction.density || "Unknown"
                            )}
                        </p>

                        <p>
                            Recommended green time:
                            <strong>${greenTime} seconds</strong>
                        </p>

                        <p>Simulation recommendation</p>
                    </div>
                `;
            }).join("")
            : '<p class="empty-state">No junction data available.</p>';
    }

    function renderTrafficForecast(junctions) {
        const container = simulationElement("trafficForecastGrid");

        if (!container) return;

        container.innerHTML = junctions.length
            ? junctions.map(junction => {
                const forecast = forecastTraffic(junction);

                return `
                    <div class="forecast-card">
                        <h4>${simulationEscape(
                            junction.name || junction.id
                        )}</h4>

                        <p class="intel-${forecast.level}">
                            ${simulationEscape(forecast.prediction)}
                        </p>

                        <p>Current trend:
                            ${simulationEscape(
                                junction.trend || "Unknown"
                            )}
                        </p>
                    </div>
                `;
            }).join("")
            : '<p class="empty-state">No forecast data available.</p>';
    }

    async function updateIntelligenceEmergencyCount() {
        try {
            const data = await simulationApi(
                "/api/emergency/vehicles"
            );

            const vehicles = Array.isArray(data.vehicles)
                ? data.vehicles
                : [];

            const element = simulationElement("intelEmergencyCount");

            if (element) element.textContent = vehicles.length;

        } catch (error) {
            console.error("Emergency intelligence error:", error);
        }
    }

    async function refreshTrafficIntelligence() {
        try {
            createIntelligencePanel();

            const data = await simulationApi("/api/traffic");

            const junctions = Array.isArray(data.junctions)
                ? data.junctions
                : [];

            const highCount = junctions.filter(
                junction =>
                    String(junction.density).toLowerCase() === "high"
            ).length;

            const greenTimes = junctions.map(
                calculateAdaptiveGreenTime
            );

            const averageGreen = greenTimes.length
                ? Math.round(
                    greenTimes.reduce((sum, value) => sum + value, 0) /
                    greenTimes.length
                )
                : 0;

            const junctionCount = simulationElement("intelJunctionCount");
            const highElement = simulationElement("intelHighCount");
            const greenElement = simulationElement("intelGreenAverage");

            if (junctionCount) junctionCount.textContent = junctions.length;
            if (highElement) highElement.textContent = highCount;

            if (greenElement) {
                greenElement.textContent = averageGreen + " sec";
            }

            renderAdaptiveRecommendations(junctions);
            renderTrafficForecast(junctions);

            const updated = simulationElement("intelligenceLastUpdated");

            if (updated) {
                updated.textContent =
                    "Last updated: " + new Date().toLocaleTimeString();
            }

            await updateIntelligenceEmergencyCount();

        } catch (error) {
            console.error("Traffic intelligence error:", error);
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        refreshTrafficIntelligence();

        intelligenceTimer = setInterval(
            refreshTrafficIntelligence,
            15000
        );
    });

})();

/* =========================================================
   6. ADVANCED LIVE EMERGENCY GPS TRACKING
========================================================= */

(function () {
    "use strict";

    let emergencyGpsWatch = null;
    let lastEmergencyUpdate = 0;
    let emergencyUpdateInProgress = false;
    let trackingActive = false;
    let gpsPermissionStatus = null;

    const UPDATE_INTERVAL = 5000;

    /* -----------------------------------------------------
       GPS ENVIRONMENT
    ----------------------------------------------------- */

    function checkGpsEnvironment() {
        if (!window.isSecureContext) {
            return {
                allowed: false,
                message:
                    "GPS requires HTTPS or localhost. Open http://127.0.0.1:5000 on this laptop."
            };
        }

        if (!navigator.geolocation) {
            return {
                allowed: false,
                message: "This browser does not support GPS."
            };
        }

        return {
            allowed: true,
            message: "GPS environment ready."
        };
    }

    /* -----------------------------------------------------
       CREATE GPS INTERFACE
    ----------------------------------------------------- */

    function addLiveEmergencyControls() {
        const section = simulationElement("emergency-section");

        if (!section) return;

        if (simulationElement("liveEmergencyControls")) return;

        const form = section.querySelector(".advanced-form");

        if (!form) return;

        const controls = document.createElement("div");

        controls.id = "liveEmergencyControls";

        controls.style.cssText = `
            margin-top:20px;
            padding:22px;
            border:1px solid rgba(87,152,255,.35);
            border-radius:14px;
            background:linear-gradient(145deg,#14243b,#0c192b);
            color:#edf4ff;
        `;

        controls.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
                <div>
                    <h3 style="font-size:17px;margin-bottom:7px;">
                        📍 Advanced Live GPS Tracking
                    </h3>
                    <p style="font-size:11px;color:#9db1c9;">
                        Device-based location tracking for an authorised emergency vehicle.
                    </p>
                </div>

                <span id="liveGpsBadge"
                    style="padding:7px 11px;border-radius:20px;background:#263951;color:#f4bd55;font-size:10px;">
                    GPS STANDBY
                </span>
            </div>

            <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:20px;">
                <button type="button" id="startLiveEmergencyTracking">
                    ▶ Start Live Tracking
                </button>

                <button type="button"
                    id="stopLiveEmergencyTracking"
                    class="secondary-btn"
                    disabled>
                    ■ Stop Tracking
                </button>

                <button type="button"
                    id="checkLiveGpsPermission"
                    class="secondary-btn">
                    Check Permission
                </button>
            </div>

            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-top:20px;">

                <div class="advanced-card">
                    <small>LATITUDE</small>
                    <h3 id="liveGpsLatitude">--</h3>
                </div>

                <div class="advanced-card">
                    <small>LONGITUDE</small>
                    <h3 id="liveGpsLongitude">--</h3>
                </div>

                <div class="advanced-card">
                    <small>GPS ACCURACY</small>
                    <h3 id="liveGpsAccuracy">--</h3>
                </div>

                <div class="advanced-card">
                    <small>SPEED</small>
                    <h3 id="liveGpsSpeed">--</h3>
                </div>

                <div class="advanced-card">
                    <small>HEADING</small>
                    <h3 id="liveGpsHeading">--</h3>
                </div>

            </div>

            <p id="liveEmergencyStatus"
                aria-live="polite"
                style="margin-top:17px;font-size:12px;color:#f4bd55;">
                GPS tracking has not started.
            </p>

            <p id="liveEmergencyLastUpdate"
                style="margin-top:7px;font-size:10px;color:#8fa3bd;">
                Last server update: --
            </p>

            <p style="margin-top:15px;font-size:10px;color:#8fa3bd;line-height:1.7;">
                GPS requires browser permission and HTTPS or localhost.
                Server updates are sent approximately every five seconds.
                This demonstration does not operate real traffic signals.
            </p>
        `;

        form.insertAdjacentElement("afterend", controls);

        simulationElement("startLiveEmergencyTracking")
            .addEventListener("click", startLiveEmergencyTracking);

        simulationElement("stopLiveEmergencyTracking")
            .addEventListener("click", stopLiveEmergencyTracking);

        simulationElement("checkLiveGpsPermission")
            .addEventListener("click", checkGpsPermission);

        updateGpsEnvironmentStatus();
    }

    /* -----------------------------------------------------
       GPS STATUS
    ----------------------------------------------------- */

    function showGpsStatus(message, color = "#35d6a0") {
        const element = simulationElement("liveEmergencyStatus");

        if (element) {
            element.textContent = message;
            element.style.color = color;
        }
    }

    function setGpsBadge(text, background, color) {
        const badge = simulationElement("liveGpsBadge");

        if (!badge) return;

        badge.textContent = text;
        badge.style.background = background;
        badge.style.color = color;
    }

    function updateGpsEnvironmentStatus() {
        const environment = checkGpsEnvironment();

        if (!environment.allowed) {
            showGpsStatus(environment.message, "#ff6879");

            setGpsBadge(
                "GPS UNAVAILABLE",
                "#45232b",
                "#ff6879"
            );
        }
    }

    /* -----------------------------------------------------
       PERMISSION CHECK
    ----------------------------------------------------- */

    async function checkGpsPermission() {
        const environment = checkGpsEnvironment();

        if (!environment.allowed) {
            showGpsStatus(environment.message, "#ff6879");
            return;
        }

        if (!navigator.permissions?.query) {
            showGpsStatus(
                "Permission status cannot be checked here. Start tracking to request access.",
                "#f4bd55"
            );
            return;
        }

        try {
            gpsPermissionStatus = await navigator.permissions.query({
                name: "geolocation"
            });

            updatePermissionDisplay();

            gpsPermissionStatus.onchange = updatePermissionDisplay;

        } catch (error) {
            console.error("GPS permission check:", error);

            showGpsStatus(
                "Unable to read permission status. Try starting tracking.",
                "#f4bd55"
            );
        }
    }

    function updatePermissionDisplay() {
        if (!gpsPermissionStatus) return;

        if (gpsPermissionStatus.state === "granted") {
            showGpsStatus(
                "GPS permission granted. Ready to track.",
                "#35d6a0"
            );

            setGpsBadge(
                "PERMISSION GRANTED",
                "#123d32",
                "#35d6a0"
            );

        } else if (gpsPermissionStatus.state === "prompt") {
            showGpsStatus(
                "Permission not decided. Start tracking and select Allow.",
                "#f4bd55"
            );

            setGpsBadge(
                "AWAITING PERMISSION",
                "#44351c",
                "#f4bd55"
            );

        } else {
            showGpsStatus(
                "Location is blocked. Change Edge site permissions to Allow.",
                "#ff6879"
            );

            setGpsBadge(
                "PERMISSION BLOCKED",
                "#45232b",
                "#ff6879"
            );
        }
    }

    /* -----------------------------------------------------
       VEHICLE DETAILS
    ----------------------------------------------------- */

    function getEmergencyVehicleDetails() {
        const idInput = simulationElement("emergencyVehicleId");
        const typeInput = simulationElement("emergencyVehicleType");

        const vehicleId = idInput?.value.trim();

        if (!vehicleId) {
            showGpsStatus(
                "Enter an emergency vehicle ID first.",
                "#ff6879"
            );

            idInput?.focus();

            return null;
        }

        return {
            vehicleId,
            vehicleType: typeInput?.value || "Ambulance"
        };
    }

    /* -----------------------------------------------------
       DISPLAY COORDINATES
    ----------------------------------------------------- */

    function updateGpsCoordinates(position) {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        const accuracy = position.coords.accuracy;

        const speed = position.coords.speed;
        const heading = position.coords.heading;

        const values = {
            liveGpsLatitude: latitude.toFixed(6),
            liveGpsLongitude: longitude.toFixed(6),
            liveGpsAccuracy: Math.round(accuracy) + " metres",
            liveGpsSpeed: speed === null
                ? "Unavailable"
                : Math.round(speed * 3.6) + " km/h",
            liveGpsHeading: heading === null
                ? "Unavailable"
                : Math.round(heading) + "°"
        };

        Object.entries(values).forEach(([id, value]) => {
            const element = simulationElement(id);

            if (element) element.textContent = value;
        });

        return { latitude, longitude };
    }

    /* -----------------------------------------------------
       SEND LOCATION TO FLASK
    ----------------------------------------------------- */

    async function sendEmergencyGps(position) {
        if (!trackingActive) return;

        if (emergencyUpdateInProgress) return;

        if (Date.now() - lastEmergencyUpdate < UPDATE_INTERVAL) {
            return;
        }

        const vehicle = getEmergencyVehicleDetails();

        if (!vehicle) {
            stopLiveEmergencyTracking();
            return;
        }

        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;

        const speed = position.coords.speed === null
            ? 0
            : Math.round(position.coords.speed * 3.6);

        const heading = position.coords.heading === null
            ? 0
            : Math.round(position.coords.heading);

        const latitudeInput = simulationElement("emergencyLatitude");
        const longitudeInput = simulationElement("emergencyLongitude");
        const speedInput = simulationElement("emergencySpeed");
        const headingInput = simulationElement("emergencyHeading");

        if (latitudeInput) latitudeInput.value = latitude;
        if (longitudeInput) longitudeInput.value = longitude;
        if (speedInput) speedInput.value = speed;
        if (headingInput) headingInput.value = heading;

        emergencyUpdateInProgress = true;

        try {
            const data = await simulationApi(
                "/api/emergency/vehicles",
                {
                    method: "POST",
                    body: JSON.stringify({
                        vehicle_id: vehicle.vehicleId,
                        vehicle_type: vehicle.vehicleType,
                        lat: latitude,
                        lng: longitude,
                        speed,
                        heading
                    })
                }
            );

            lastEmergencyUpdate = Date.now();

            showGpsStatus(
                data.message ||
                "GPS position successfully sent to the control centre.",
                "#35d6a0"
            );

            setGpsBadge(
                "LIVE TRACKING",
                "#123d32",
                "#35d6a0"
            );

            const lastUpdate = simulationElement(
                "liveEmergencyLastUpdate"
            );

            if (lastUpdate) {
                lastUpdate.textContent =
                    "Last server update: " +
                    new Date().toLocaleTimeString() +
                    " | Accuracy: " +
                    Math.round(position.coords.accuracy) +
                    " metres";
            }

            const refreshTasks = [];

            if (typeof loadEmergencyVehicles === "function") {
                refreshTasks.push(loadEmergencyVehicles());
            }

            if (typeof loadGreenCorridors === "function") {
                refreshTasks.push(loadGreenCorridors());
            }

            if (typeof loadControlCentre === "function") {
                refreshTasks.push(loadControlCentre());
            }

            await Promise.allSettled(refreshTasks);

        } catch (error) {
            showGpsStatus(
                "Server update failed: " + error.message,
                "#ff6879"
            );

            console.error("Emergency GPS server error:", error);

        } finally {
            emergencyUpdateInProgress = false;
        }
    }

    /* -----------------------------------------------------
       GPS SUCCESS
    ----------------------------------------------------- */

    function onGpsPosition(position) {
        if (!trackingActive) return;

        updateGpsCoordinates(position);

        showGpsStatus(
            "GPS signal received. Sending live location updates.",
            "#35d6a0"
        );

        setGpsBadge(
            "GPS CONNECTED",
            "#123d32",
            "#35d6a0"
        );

        sendEmergencyGps(position);
    }

    /* -----------------------------------------------------
       GPS ERRORS
    ----------------------------------------------------- */

    function onGpsError(error) {
        let message = "Unable to obtain GPS location.";

        if (error.code === 1) {
            message =
                "Location permission denied. Allow location in Edge site settings.";
        } else if (error.code === 2) {
            message =
                "GPS position unavailable. Check Windows location services.";
        } else if (error.code === 3) {
            message =
                "GPS timed out. Try again where the device has a better GPS signal.";
        }

        showGpsStatus(message, "#ff6879");

        setGpsBadge(
            "GPS ERROR",
            "#45232b",
            "#ff6879"
        );

        console.error("GPS error:", error.code, error.message);

        stopLiveEmergencyTracking(false);
    }

    /* -----------------------------------------------------
       START GPS
    ----------------------------------------------------- */

    function startLiveEmergencyTracking() {
        if (trackingActive) return;

        const environment = checkGpsEnvironment();

        if (!environment.allowed) {
            showGpsStatus(environment.message, "#ff6879");

            setGpsBadge(
                "GPS UNAVAILABLE",
                "#45232b",
                "#ff6879"
            );

            return;
        }

        const vehicle = getEmergencyVehicleDetails();

        if (!vehicle) return;

        trackingActive = true;
        lastEmergencyUpdate = 0;

        const startButton = simulationElement(
            "startLiveEmergencyTracking"
        );

        const stopButton = simulationElement(
            "stopLiveEmergencyTracking"
        );

        if (startButton) startButton.disabled = true;
        if (stopButton) stopButton.disabled = false;

        showGpsStatus(
            "Requesting GPS location. Please respond to the Edge permission prompt.",
            "#f4bd55"
        );

        setGpsBadge(
            "CONNECTING",
            "#44351c",
            "#f4bd55"
        );

        emergencyGpsWatch = navigator.geolocation.watchPosition(
            onGpsPosition,
            onGpsError,
            {
                enableHighAccuracy: true,
                maximumAge: 0,
                timeout: 20000
            }
        );
    }

    /* -----------------------------------------------------
       STOP GPS
    ----------------------------------------------------- */

    function stopLiveEmergencyTracking(showMessage = true) {
        trackingActive = false;

        if (emergencyGpsWatch !== null) {
            navigator.geolocation.clearWatch(emergencyGpsWatch);
            emergencyGpsWatch = null;
        }

        const startButton = simulationElement(
            "startLiveEmergencyTracking"
        );

        const stopButton = simulationElement(
            "stopLiveEmergencyTracking"
        );

        if (startButton) startButton.disabled = false;
        if (stopButton) stopButton.disabled = true;

        setGpsBadge(
            "GPS STOPPED",
            "#263951",
            "#f4bd55"
        );

        if (showMessage) {
            showGpsStatus(
                "GPS tracking stopped. Existing server records remain unchanged.",
                "#f4bd55"
            );
        }
    }

    /* -----------------------------------------------------
       INITIALIZE GPS
    ----------------------------------------------------- */

    document.addEventListener("DOMContentLoaded", () => {
        addLiveEmergencyControls();

        const environment = checkGpsEnvironment();

        if (!environment.allowed) {
            updateGpsEnvironmentStatus();
        } else {
            checkGpsPermission();
        }

        window.addEventListener("beforeunload", () => {
            if (emergencyGpsWatch !== null) {
                navigator.geolocation.clearWatch(emergencyGpsWatch);
            }
        });
    });

})();
