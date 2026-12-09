
/* =========================================================
   SMART BENGALURU TRAFFIC MANAGEMENT
   ADVANCED MAIN DASHBOARD CONTROLLER
   File: static/js/script.js

   Responsibilities:
   - Dashboard initialization
   - Navigation
   - API coordination
   - Predictions
   - Emergency vehicle form
   - Module refresh coordination
   - System health monitoring

   Traffic, signals, dispatch, incidents, alerts and pollution
   are delegated to their respective modules wherever available.
========================================================= */

"use strict";

// =========================================================
// 1. CONFIGURATION
// =========================================================

const API = {
    traffic: "/api/traffic",
    signals: "/api/signals",
    predictions: "/api/ai/congestion-prediction",
    dispatch: "/api/dispatch",
    incidents: "/api/incidents",
    emergency: "/api/emergency/vehicles",
    corridors: "/api/emergency/corridors",
    alerts: "/api/ai/alerts",
    pollution: "/api/environment/pollution",
    controlCentre: "/api/control-centre",
    health: "/api/system/health"
};

const DASHBOARD_CONFIG = {
    refreshInterval: 15000,
    requestTimeout: 12000,
    enableHealthMonitoring: true
};

let dashboardRefreshTimer = null;
let dashboardClockTimer = null;
let dashboardInitialized = false;
let dashboardRefreshInProgress = false;

let latestTrafficData = [];
let latestSignals = {};
let latestPredictions = [];

// =========================================================
// 2. COMMON API HELPER
// =========================================================

async function apiRequest(url, options = {}) {
    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        DASHBOARD_CONFIG.requestTimeout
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

        let result = {};

        try {
            result = await response.json();
        } catch {
            if (response.ok) return {};

            throw new Error(
                `Invalid server response (${response.status}).`
            );
        }

        if (!response.ok) {
            throw new Error(
                result.error ||
                result.message ||
                `Request failed (${response.status}).`
            );
        }

        return result;

    } catch (error) {
        if (error.name === "AbortError") {
            throw new Error("Request timed out. Please try again.");
        }

        throw error;

    } finally {
        clearTimeout(timeout);
    }
}

// =========================================================
// 3. COMMON UI HELPERS
// =========================================================

function setText(id, value) {
    const element = document.getElementById(id);

    if (element) {
        element.textContent = value ?? "--";
    }
}

function setMessage(id, message, success = false) {
    const element = document.getElementById(id);

    if (!element) return;

    element.textContent = message;

    element.style.color = success
        ? "#22d6a0"
        : "#ff7373";
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}

function getValue(id) {
    return document.getElementById(id)?.value?.trim() || "";
}

function setButtonLoading(id, loading, normalText) {
    const button = document.getElementById(id);

    if (!button) return;

    if (!button.dataset.originalText) {
        button.dataset.originalText =
            normalText || button.textContent;
    }

    button.disabled = loading;

    button.textContent = loading
        ? "Processing..."
        : button.dataset.originalText;
}

function formatNumber(value) {
    const number = Number(value);

    return Number.isFinite(number)
        ? number.toLocaleString("en-IN")
        : "0";
}

// =========================================================
// 4. DATE AND TIME
// =========================================================

function updateDashboardClock() {
    const now = new Date();

    const dateElement =
        document.getElementById("currentDate");

    if (dateElement) {
        dateElement.textContent = now.toLocaleString("en-IN", {
            weekday: "short",
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit"
        });
    }
}

// =========================================================
// 5. DASHBOARD NAVIGATION
// =========================================================

function initializeNavigation() {
    const navigationItems = document.querySelectorAll(
        "[data-section], .nav-link, .sidebar-link"
    );

    navigationItems.forEach(item => {
        if (item.dataset.dashboardNavigationAttached) {
            return;
        }

        item.addEventListener("click", event => {
            const target =
                item.dataset.section ||
                item.getAttribute("href")?.replace(/^#/, "");

            if (!target) return;

            const section = document.getElementById(target);

            if (!section) return;

            event.preventDefault();

            document.querySelectorAll(".dashboard-section").forEach(
                element => element.classList.remove("active")
            );

            section.classList.add("active");

            navigationItems.forEach(nav =>
                nav.classList.remove("active")
            );

            item.classList.add("active");

            section.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        });

        item.dataset.dashboardNavigationAttached = "true";
    });
}

// =========================================================
// 6. TRAFFIC DASHBOARD
// =========================================================

async function refreshDashboard() {
    try {
        // Prefer traffic.js because it calculates statistics
        // directly from the junction data.

        if (typeof window.loadTrafficData === "function") {
            latestTrafficData =
                await window.loadTrafficData() || [];

            return latestTrafficData;
        }

        // Fallback if traffic.js is unavailable.

        const data = await apiRequest(API.traffic);

        latestTrafficData = Array.isArray(data.junctions)
            ? data.junctions
            : [];

        if (typeof window.updateTrafficMap === "function") {
            window.updateTrafficMap(latestTrafficData);
        }

        if (typeof window.renderJunctionCards === "function") {
            window.renderJunctionCards(latestTrafficData);
        }

        if (typeof window.updateJunctionDropdowns === "function") {
            window.updateJunctionDropdowns(latestTrafficData);
        }

        return latestTrafficData;

    } catch (error) {
        console.error("Traffic refresh failed:", error);

        setText("lastUpdated", "Connection error");

        return latestTrafficData;
    }
}

// =========================================================
// 7. SIGNAL INFORMATION
// =========================================================

async function refreshSignals() {
    try {
        // traffic.js owns signal rendering and its API call.
        if (typeof window.renderSignalControls === "function") {
            await window.renderSignalControls();
            return;
        }

        const data = await apiRequest(API.signals);

        latestSignals = Array.isArray(data.signals)
            ? data.signals
            : [];

        return latestSignals;

    } catch (error) {
        console.error("Signal refresh failed:", error);
    }
}

// =========================================================
// 8. CONGESTION PREDICTIONS
// =========================================================

async function refreshPredictions() {
    try {
        const data = await apiRequest(API.predictions);

        latestPredictions = Array.isArray(data.predictions)
            ? data.predictions
            : [];

        const container =
            document.getElementById("predictionGrid");

        if (!container) return;

        if (!latestPredictions.length) {
            container.innerHTML =
                "<p>No congestion predictions available.</p>";
            return;
        }

        container.innerHTML = latestPredictions.map(item => `
            <article class="prediction-card">
                <h4>${escapeHTML(item.junction)}</h4>

                <p>
                    Current:
                    ${escapeHTML(item.current_vehicles)} vehicles
                </p>

                <p>
                    Predicted:
                    ${escapeHTML(item.predicted_vehicles)} vehicles
                </p>

                <p>
                    Current density:
                    ${escapeHTML(item.current_density)}
                </p>

                <p>
                    Expected density:
                    ${escapeHTML(item.predicted_density)}
                </p>

                <span>${escapeHTML(item.trend)}</span>
            </article>
        `).join("");

    } catch (error) {
        console.error("Prediction refresh failed:", error);
    }
}

// =========================================================
// 9. EMERGENCY VEHICLE FORM
// =========================================================

async function submitEmergencyVehicle() {
    const vehicleId = getValue("emergencyVehicleId");
    const vehicleType = getValue("emergencyVehicleType");

    const latitude = getValue("emergencyLatitude");
    const longitude = getValue("emergencyLongitude");

    const speed = getValue("emergencySpeed");
    const heading = getValue("emergencyHeading");

    const message = document.getElementById("emergencyMessage");

    if (!vehicleId || latitude === "" || longitude === "") {
        setMessage(
            "emergencyMessage",
            "Enter vehicle ID and GPS coordinates."
        );
        return;
    }

    const lat = Number(latitude);
    const lng = Number(longitude);
    const speedValue = speed === "" ? 30 : Number(speed);
    const headingValue = heading === "" ? null : Number(heading);

    if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
    ) {
        setMessage(
            "emergencyMessage",
            "Enter valid latitude and longitude."
        );
        return;
    }

    if (
        !Number.isFinite(speedValue) ||
        speedValue < 0 ||
        speedValue > 300
    ) {
        setMessage(
            "emergencyMessage",
            "Enter a valid vehicle speed."
        );
        return;
    }

    if (
        headingValue !== null &&
        (
            !Number.isFinite(headingValue) ||
            headingValue < 0 ||
            headingValue > 360
        )
    ) {
        setMessage(
            "emergencyMessage",
            "Heading must be between 0 and 360 degrees."
        );
        return;
    }

    const payload = {
        vehicle_id: vehicleId,
        vehicle_type: vehicleType || "Ambulance",
        lat,
        lng,
        speed: speedValue,
        heading: headingValue,
        gps_source: "Manual dashboard input"
    };

    const button = document.getElementById(
        "updateEmergencyBtn"
    );

    if (button) {
        button.disabled = true;
    }

    try {
        const data = await apiRequest(API.emergency, {
            method: "POST",
            body: JSON.stringify(payload)
        });

        setMessage(
            "emergencyMessage",
            data.message || "Emergency location updated.",
            true
        );

        await refreshEmergencyModules();

    } catch (error) {
        setMessage("emergencyMessage", error.message);

    } finally {
        if (button) {
            button.disabled = false;
        }
    }
}

// =========================================================
// 10. REFRESH EMERGENCY MODULES
// =========================================================

async function refreshEmergencyModules() {
    const tasks = [];

    if (typeof window.loadEmergencyVehicles === "function") {
        tasks.push(window.loadEmergencyVehicles());
    }

    if (typeof window.loadGreenCorridors === "function") {
        tasks.push(window.loadGreenCorridors());
    }

    if (typeof window.loadControlCentre === "function") {
        tasks.push(window.loadControlCentre());
    }

    if (typeof window.renderSignalControls === "function") {
        tasks.push(window.renderSignalControls());
    }

    await Promise.allSettled(tasks);
}

// =========================================================
// 11. EMERGENCY VEHICLE FALLBACK
// =========================================================

async function refreshEmergencyVehicles() {
    if (typeof window.loadEmergencyVehicles === "function") {
        return window.loadEmergencyVehicles();
    }

    try {
        const data = await apiRequest(API.emergency);

        const vehicles = Array.isArray(data.vehicles)
            ? data.vehicles
            : [];

        if (typeof window.updateEmergencyVehicleMap === "function") {
            window.updateEmergencyVehicleMap(vehicles);
        }

        const container = document.getElementById(
            "emergencyVehicleList"
        );

        if (!container) return;

        container.innerHTML = vehicles.length
            ? vehicles.map(vehicle => `
                <article class="emergency-card">
                    <h4>${escapeHTML(
                        vehicle.vehicle_id || vehicle.id
                    )}</h4>

                    <p>Type: ${escapeHTML(vehicle.vehicle_type)}</p>
                    <p>Status: ${escapeHTML(vehicle.status)}</p>
                    <p>Speed: ${escapeHTML(vehicle.speed_kmh || vehicle.speed)} km/h</p>
                </article>
            `).join("")
            : "<p>No emergency vehicles registered.</p>";

    } catch (error) {
        console.error("Emergency vehicle refresh failed:", error);
    }
}

// =========================================================
// 12. COMPLETE EMERGENCY
// =========================================================

async function completeEmergency(vehicleId) {
    if (!vehicleId) return;

    if (!confirm("Mark this emergency vehicle as completed?")) {
        return;
    }

    try {
        const data = await apiRequest(
            `${API.emergency}/${encodeURIComponent(vehicleId)}/complete`,
            {
                method: "POST",
                body: JSON.stringify({})
            }
        );

        alert(
            data.message ||
            "Emergency vehicle marked completed."
        );

        await refreshEmergencyModules();

    } catch (error) {
        alert(error.message);
    }
}

// =========================================================
// 13. GREEN CORRIDORS FALLBACK
// =========================================================

async function refreshGreenCorridors() {
    if (typeof window.loadGreenCorridors === "function") {
        return window.loadGreenCorridors();
    }

    try {
        const data = await apiRequest(API.corridors);

        const corridors = Array.isArray(data.corridors)
            ? data.corridors
            : [];

        const container =
            document.getElementById("greenCorridorList");

        if (!container) return;

        container.innerHTML = corridors.length
            ? corridors.map(corridor => `
                <article class="corridor-card">
                    <h4>
                        Vehicle:
                        ${escapeHTML(corridor.vehicle_id)}
                    </h4>

                    <p>Status: ${escapeHTML(corridor.status)}</p>

                    <p>Junctions:
                        ${escapeHTML(
                            Array.isArray(corridor.junctions)
                                ? corridor.junctions.join(", ")
                                : ""
                        )}
                    </p>
                </article>
            `).join("")
            : "<p>No active green corridors.</p>";

    } catch (error) {
        console.error("Corridor refresh failed:", error);
    }
}

// =========================================================
// 14. DISPATCH FALLBACK
// =========================================================

async function refreshDispatches() {
    if (typeof window.loadDispatches === "function") {
        return window.loadDispatches();
    }

    try {
        const data = await apiRequest(API.dispatch);

        const dispatches = Array.isArray(data.dispatches)
            ? data.dispatches
            : [];

        const container =
            document.getElementById("dispatchList");

        setText("dispatchTotal", dispatches.length);

        if (!container) return;

        container.innerHTML = dispatches.length
            ? dispatches.map(item => `
                <article class="dispatch-card">
                    <h4>${escapeHTML(item.junction)}</h4>
                    <p>Reason: ${escapeHTML(item.reason)}</p>
                    <p>Status: ${escapeHTML(item.status)}</p>
                </article>
            `).join("")
            : "<p>No dispatch requests available.</p>";

    } catch (error) {
        console.error("Dispatch refresh failed:", error);
    }
}

// =========================================================
// 15. INCIDENT FALLBACK
// =========================================================

async function refreshIncidents() {
    if (typeof window.loadIncidents === "function") {
        return window.loadIncidents();
    }

    try {
        const data = await apiRequest(API.incidents);

        const incidents = Array.isArray(data.incidents)
            ? data.incidents
            : [];

        const container =
            document.getElementById("incidentList");

        if (!container) return;

        container.innerHTML = incidents.length
            ? incidents.map(item => `
                <article class="incident-card">
                    <h4>${escapeHTML(item.title)}</h4>
                    <p>Junction: ${escapeHTML(item.junction)}</p>
                    <p>Status: ${escapeHTML(item.status)}</p>
                </article>
            `).join("")
            : "<p>No incidents reported.</p>";

    } catch (error) {
        console.error("Incident refresh failed:", error);
    }
}

// =========================================================
// 16. AI ALERT FALLBACK
// =========================================================

async function refreshAIAlerts() {
    if (typeof window.loadAIAlerts === "function") {
        return window.loadAIAlerts();
    }

    try {
        const data = await apiRequest(API.alerts);

        const alerts = Array.isArray(data.alerts)
            ? data.alerts
            : [];

        const container =
            document.getElementById("aiAlertList");

        if (!container) return;

        container.innerHTML = alerts.length
            ? alerts.map(alert => `
                <article class="alert-card">
                    <h4>${escapeHTML(alert.type)}</h4>
                    <p>${escapeHTML(alert.description)}</p>
                    <p>Status: ${escapeHTML(alert.status)}</p>
                </article>
            `).join("")
            : "<p>No AI alerts available.</p>";

    } catch (error) {
        console.error("AI alert refresh failed:", error);
    }
}

// =========================================================
// 17. POLLUTION FALLBACK
// =========================================================

async function refreshPollution() {
    if (typeof window.loadPollutionReadings === "function") {
        return window.loadPollutionReadings();
    }

    try {
        const data = await apiRequest(API.pollution);

        const readings = Array.isArray(data.readings)
            ? data.readings
            : [];

        const container =
            document.getElementById("pollutionList");

        if (!container) return;

        container.innerHTML = readings.length
            ? readings.map(reading => `
                <article class="pollution-card">
                    <h4>${escapeHTML(reading.junction)}</h4>
                    <p>AQI: ${escapeHTML(reading.aqi)}</p>
                </article>
            `).join("")
            : "<p>No pollution readings recorded.</p>";

    } catch (error) {
        console.error("Pollution refresh failed:", error);
    }
}

// =========================================================
// 18. CONTROL CENTRE
// =========================================================

async function refreshControlCentre() {
    if (typeof window.loadControlCentre === "function") {
        return window.loadControlCentre();
    }

    try {
        const data = await apiRequest(API.controlCentre);

        const summary = data.summary || {};

        setText("controlJunctions", summary.total_junctions ?? 0);
        setText("controlEmergencies", summary.active_emergencies ?? 0);
        setText("controlCorridors", summary.active_corridors ?? 0);
        setText("controlAlerts", summary.pending_ai_alerts ?? 0);

        setText(
            "controlCentreUpdated",
            new Date().toLocaleTimeString("en-IN")
        );

    } catch (error) {
        console.error("Control centre refresh failed:", error);
    }
}

// =========================================================
// 19. SYSTEM HEALTH
// =========================================================

async function refreshSystemHealth() {
    if (!DASHBOARD_CONFIG.enableHealthMonitoring) {
        return;
    }

    try {
        const data = await apiRequest(API.health);

        console.log("System health:", data);

        const status = String(
            data.status || data.health || "unknown"
        ).toLowerCase();

        const indicator =
            document.getElementById("systemHealthStatus");

        if (indicator) {
            indicator.textContent = status.toUpperCase();

            indicator.dataset.status = status;
        }

        return data;

    } catch (error) {
        console.warn("System health check failed:", error);

        const indicator =
            document.getElementById("systemHealthStatus");

        if (indicator) {
            indicator.textContent = "UNAVAILABLE";
            indicator.dataset.status = "offline";
        }
    }
}

// =========================================================
// 20. ROUTE SEARCH
// =========================================================

async function searchDashboardRoute() {
    const source = getValue("routeSource");
    const destination = getValue("routeDestination");

    if (!source || !destination) {
        setMessage(
            "routeMessage",
            "Enter both source and destination."
        );
        return;
    }

    if (typeof window.findAlternateRoutes !== "function") {
        setMessage(
            "routeMessage",
            "Route module is not available."
        );
        return;
    }

    try {
        setMessage("routeMessage", "Finding alternate routes...", true);

        // The existing map.js function reads the route inputs
        // directly from the page. Do not pass new arguments.

        await window.findAlternateRoutes();

    } catch (error) {
        console.error("Route search failed:", error);

        setMessage(
            "routeMessage",
            error.message || "Unable to find routes."
        );
    }
}

// =========================================================
// 21. MANUAL FORM CONNECTIONS
// =========================================================

function connectDashboardEvents() {
    const emergencyButton =
        document.getElementById("updateEmergencyBtn");

    if (
        emergencyButton &&
        !emergencyButton.dataset.dashboardListenerAttached
    ) {
        emergencyButton.addEventListener(
            "click",
            submitEmergencyVehicle
        );

        emergencyButton.dataset.dashboardListenerAttached = "true";
    }

    // These are intentionally not bound here:
    // - Dispatch and incident forms: simulation.js
    // - AI alert and pollution forms: traffic.js
    // - Route search: existing map.js inline handler
}

// =========================================================
// 22. REFRESH MODULE COORDINATOR
// =========================================================

async function refreshAllModules() {
    if (dashboardRefreshInProgress) {
        return;
    }

    dashboardRefreshInProgress = true;

    try {
        const tasks = [
            refreshDashboard(),
            refreshSignals(),
            refreshPredictions(),
            refreshEmergencyVehicles(),
            refreshGreenCorridors(),
            refreshDispatches(),
            refreshIncidents(),
            refreshAIAlerts(),
            refreshPollution(),
            refreshControlCentre(),
            refreshSystemHealth()
        ];

        await Promise.allSettled(tasks);

    } finally {
        dashboardRefreshInProgress = false;
    }
}

// =========================================================
// 23. LIGHTWEIGHT PERIODIC REFRESH
// =========================================================

async function refreshSecondaryModules() {
    if (dashboardRefreshInProgress) return;

    await Promise.allSettled([
        refreshSignals(),
        refreshPredictions(),
        refreshEmergencyVehicles(),
        refreshGreenCorridors(),
        refreshDispatches(),
        refreshIncidents(),
        refreshAIAlerts(),
        refreshPollution(),
        refreshControlCentre(),
        refreshSystemHealth()
    ]);
}

// =========================================================
// 24. START DASHBOARD REFRESH
// =========================================================

function startDashboardRefresh() {
    if (dashboardRefreshTimer) {
        clearInterval(dashboardRefreshTimer);
    }

    dashboardRefreshTimer = setInterval(() => {
        updateDashboardClock();
        refreshSecondaryModules();
    }, DASHBOARD_CONFIG.refreshInterval);
}

// =========================================================
// 25. STOP DASHBOARD REFRESH
// =========================================================

function stopDashboardRefresh() {
    if (dashboardRefreshTimer) {
        clearInterval(dashboardRefreshTimer);
        dashboardRefreshTimer = null;
    }

    if (dashboardClockTimer) {
        clearInterval(dashboardClockTimer);
        dashboardClockTimer = null;
    }
}

// =========================================================
// 26. INITIALIZE DASHBOARD
// =========================================================

function initializeDashboard() {
    if (dashboardInitialized) return;

    dashboardInitialized = true;

    console.log(
        "Initializing Smart Bengaluru Traffic Management..."
    );

    updateDashboardClock();
    initializeNavigation();
    connectDashboardEvents();

    if (typeof window.initializeTrafficMap === "function") {
        window.initializeTrafficMap();
    }

    refreshAllModules();

    startDashboardRefresh();

    dashboardClockTimer = setInterval(
        updateDashboardClock,
        1000
    );

    console.log(
        "Smart Bengaluru Traffic Dashboard initialized."
    );
}

// =========================================================
// 27. GLOBAL FUNCTION EXPORTS
// =========================================================

window.API = API;

window.apiRequest = apiRequest;

window.refreshDashboard = refreshDashboard;
window.refreshSignals = refreshSignals;
window.refreshPredictions = refreshPredictions;

window.refreshEmergencyVehicles = refreshEmergencyVehicles;
window.refreshGreenCorridors = refreshGreenCorridors;
window.refreshDispatches = refreshDispatches;
window.refreshIncidents = refreshIncidents;
window.refreshAIAlerts = refreshAIAlerts;
window.refreshPollution = refreshPollution;
window.refreshControlCentre = refreshControlCentre;

window.completeEmergency = completeEmergency;
window.submitEmergencyVehicle = submitEmergencyVehicle;

window.refreshAllModules = refreshAllModules;
window.refreshSecondaryModules = refreshSecondaryModules;

window.startDashboardRefresh = startDashboardRefresh;
window.stopDashboardRefresh = stopDashboardRefresh;

window.searchDashboardRoute = searchDashboardRoute;
window.updateDashboardClock = updateDashboardClock;

// =========================================================
// 28. APPLICATION START
// =========================================================

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initializeDashboard,
        { once: true }
    );
} else {
    initializeDashboard();
}
