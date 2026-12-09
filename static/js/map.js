
"use strict";

// ============================================================
// SMART BENGALURU
// ADVANCED TRAFFIC MANAGEMENT AND MAP INTELLIGENCE SYSTEM
// Leaflet + OpenStreetMap + GPS + Emergency Tracking + Routes
// ============================================================


// ============================================================
// 1. GLOBAL VARIABLES
// ============================================================

let trafficMap = null;

let trafficMarkers = Object.create(null);
let emergencyMarkers = Object.create(null);

let routeLayers = [];
let routeEndpointMarkers = [];

let currentTrafficJunctions = [];

let trafficJunctionLayer = null;
let emergencyVehicleLayer = null;
let trafficHeatLayer = null;

let userLocationMarker = null;
let userLocationCircle = null;

let advancedMapControls = false;
let trafficHeatVisible = true;
let trafficLayerVisible = true;
let emergencyLayerVisible = true;

let lastMapUpdateTime = null;

const BENGALURU_CENTER = [12.9716, 77.5946];

const HIGH_TRAFFIC_DISTANCE = 300;
const EMERGENCY_PROXIMITY_DISTANCE = 500;

const MAP_CONFIG = {
    defaultZoom: 11,
    junctionZoom: 15,
    emergencyZoom: 16,
    maximumZoom: 19,
    routeAlternatives: 3
};

let mapStatistics = {
    totalJunctions: 0,
    highTraffic: 0,
    moderateTraffic: 0,
    lowTraffic: 0,
    emergencyVehicles: 0
};


// ============================================================
// 2. SAFE HTML AND GENERAL UTILITIES
// ============================================================

function escapeMapHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}


function setMapText(id, value) {

    const element = document.getElementById(id);

    if (element) {
        element.textContent = String(value);
    }
}


function validCoordinates(lat, lng) {

    return Number.isFinite(Number(lat)) &&
        Number.isFinite(Number(lng)) &&
        Number(lat) >= -90 &&
        Number(lat) <= 90 &&
        Number(lng) >= -180 &&
        Number(lng) <= 180;
}


function getVehicleId(vehicle) {

    return String(
        vehicle?.vehicle_id ??
        vehicle?.id ??
        vehicle?.vehicleId ??
        ""
    );
}


function getVehiclePosition(vehicle) {

    return {
        lat: Number(vehicle?.lat ?? vehicle?.latitude),
        lng: Number(
            vehicle?.lng ??
            vehicle?.lon ??
            vehicle?.longitude
        )
    };
}


// ============================================================
// 3. INITIALIZE MAP
// ============================================================

function initializeTrafficMap() {

    const mapElement = document.getElementById("trafficMap");

    if (!mapElement) {
        console.error("Map container #trafficMap was not found.");
        return;
    }

    if (typeof L === "undefined") {
        console.error("Leaflet library is missing.");
        return;
    }

    if (trafficMap) {

        setTimeout(() => {
            trafficMap?.invalidateSize();
        }, 150);

        return;
    }

    trafficMap = L.map("trafficMap", {
        zoomControl: true,
        scrollWheelZoom: true,
        preferCanvas: true,
        zoomAnimation: true,
        fadeAnimation: true
    }).setView(
        BENGALURU_CENTER,
        MAP_CONFIG.defaultZoom
    );

    L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
            attribution: "&copy; OpenStreetMap contributors",
            maxZoom: MAP_CONFIG.maximumZoom
        }
    ).addTo(trafficMap);

    trafficJunctionLayer = L.layerGroup().addTo(trafficMap);

    emergencyVehicleLayer = L.layerGroup().addTo(trafficMap);

    trafficHeatLayer = L.layerGroup().addTo(trafficMap);

    createAdvancedMapControls();

    createMapStatusPanel();

    createMapLegend();

    setTimeout(() => {
        trafficMap?.invalidateSize();
    }, 300);

    console.log("Smart Bengaluru Advanced Map initialized.");
}


// ============================================================
// 4. TRAFFIC JUNCTION ICONS
// ============================================================

function getTrafficIcon(density) {

    const level = String(
        density || "low"
    ).toLowerCase();

    const safeLevel = [
        "high",
        "moderate",
        "low"
    ].includes(level) ? level : "low";

    return L.divIcon({

        className: "traffic-icon-container",

        html: `
            <div class="traffic-marker ${safeLevel}">
                <span></span>
            </div>
        `,

        iconSize: [26, 26],

        iconAnchor: [13, 13],

        popupAnchor: [0, -13]
    });
}


// ============================================================
// 5. CREATE TRAFFIC POPUP
// ============================================================

function createTrafficPopup(junction) {

    const name = escapeMapHTML(
        junction.name || "Unknown Junction"
    );

    const vehicles = escapeMapHTML(
        junction.vehicles ?? 0
    );

    const density = escapeMapHTML(
        junction.density || "Low"
    );

    const trend = escapeMapHTML(
        junction.trend || "Stable"
    );

    const status = String(
        junction.density || "low"
    ).toLowerCase();

    let statusColor = "#22d6a0";

    if (status === "high") {
        statusColor = "#ff5d69";
    } else if (status === "moderate") {
        statusColor = "#f4bd48";
    }

    return `
        <div class="map-popup">

            <h3 class="map-popup-title">
                ${name}
            </h3>

            <p>
                Vehicles:
                <strong>${vehicles}</strong>
            </p>

            <p>
                Traffic density:
                <strong style="color:${statusColor}">
                    ${density}
                </strong>
            </p>

            <p>
                Traffic trend:
                <strong>${trend}</strong>
            </p>

            <small>
                Traffic demonstration data
            </small>

        </div>
    `;
}


// ============================================================
// 6. UPDATE TRAFFIC JUNCTIONS
// ============================================================

function updateTrafficMap(junctions) {

    if (!Array.isArray(junctions)) {
        console.warn("Invalid junction data received.");
        return;
    }

    currentTrafficJunctions = junctions;

    if (!trafficMap) {
        initializeTrafficMap();
    }

    if (!trafficMap) return;

    const activeJunctionIds = new Set();

    junctions.forEach(junction => {

        if (!junction || junction.id === undefined) {
            return;
        }

        const lat = Number(junction.lat);
        const lng = Number(junction.lng);

        if (!validCoordinates(lat, lng)) {
            return;
        }

        const id = String(junction.id);

        activeJunctionIds.add(id);

        const position = [lat, lng];

        const icon = getTrafficIcon(junction.density);

        const popup = createTrafficPopup(junction);

        if (trafficMarkers[id]) {

            trafficMarkers[id]
                .setLatLng(position)
                .setIcon(icon)
                .setPopupContent(popup);

        } else {

            trafficMarkers[id] = L.marker(position, {
                icon,
                title: junction.name || "Traffic Junction"
            })
            .addTo(trafficJunctionLayer)
            .bindPopup(popup);
        }

    });

    Object.keys(trafficMarkers).forEach(id => {

        if (!activeJunctionIds.has(id)) {

            trafficJunctionLayer.removeLayer(
                trafficMarkers[id]
            );

            delete trafficMarkers[id];
        }

    });

    updateTrafficHeatVisualization();

    updateAdvancedMapStatistics();

    trafficMap.invalidateSize();
}


// ============================================================
// 7. EMERGENCY VEHICLE ICONS
// ============================================================

function getEmergencyVehicleIcon(vehicleType, heading = 0) {

    const type = String(
        vehicleType || ""
    ).toLowerCase();

    let symbol = "🚑";

    if (type.includes("police")) {
        symbol = "🚓";
    }

    else if (type.includes("fire")) {
        symbol = "🚒";
    }

    else if (type.includes("ambulance")) {
        symbol = "🚑";
    }

    const safeHeading = Number.isFinite(Number(heading))
        ? Number(heading)
        : 0;

    return L.divIcon({

        className: "emergency-icon-container",

        html: `
            <div class="emergency-vehicle-marker">

                <div
                    class="emergency-direction"
                    style="transform:rotate(${safeHeading}deg)"
                >
                    ${symbol}
                </div>

            </div>
        `,

        iconSize: [42, 42],

        iconAnchor: [21, 21],

        popupAnchor: [0, -20]
    });
}


// ============================================================
// 8. EMERGENCY VEHICLE POPUP
// ============================================================

function createEmergencyPopup(vehicle) {

    const vehicleId = escapeMapHTML(
        getVehicleId(vehicle) || "Unknown"
    );

    const vehicleType = escapeMapHTML(
        vehicle.vehicle_type ??
        vehicle.type ??
        "Emergency Vehicle"
    );

    const speed = Number(
        vehicle.speed ?? vehicle.speed_kmh ?? 0
    );

    const heading = Number(
        vehicle.heading ?? vehicle.bearing ?? 0
    );

    const accuracy = Number(
        vehicle.accuracy ?? vehicle.gps_accuracy
    );

    const position = getVehiclePosition(vehicle);

    const updated = vehicle.updated_at ??
        vehicle.last_updated ??
        vehicle.timestamp;

    const updatedText = updated
        ? escapeMapHTML(updated)
        : "Latest available position";

    return `
        <div class="emergency-popup">

            <h3>🚨 ${vehicleType}</h3>

            <p>
                <strong>Vehicle ID:</strong>
                ${vehicleId}
            </p>

            <p>
                <strong>Speed:</strong>
                ${Number.isFinite(speed) ? speed : 0} km/h
            </p>

            <p>
                <strong>Heading:</strong>
                ${Number.isFinite(heading) ? heading : 0}°
            </p>

            <p>
                <strong>Latitude:</strong>
                ${Number.isFinite(position.lat)
                    ? position.lat.toFixed(6)
                    : "--"}
            </p>

            <p>
                <strong>Longitude:</strong>
                ${Number.isFinite(position.lng)
                    ? position.lng.toFixed(6)
                    : "--"}
            </p>

            <p>
                <strong>GPS accuracy:</strong>
                ${Number.isFinite(accuracy)
                    ? accuracy + " m"
                    : "Unavailable"}
            </p>

            <small>
                Last update: ${updatedText}
            </small>

        </div>
    `;
}


// ============================================================
// 9. UPDATE EMERGENCY VEHICLE MARKERS
// ============================================================

function updateEmergencyVehicleMap(vehicles) {

    if (!Array.isArray(vehicles)) {
        console.warn("Invalid emergency vehicle data.");
        return;
    }

    if (!trafficMap) {
        initializeTrafficMap();
    }

    if (!trafficMap) return;

    const activeVehicleIds = new Set();

    vehicles.forEach(vehicle => {

        if (!vehicle) return;

        const vehicleId = getVehicleId(vehicle);

        const position = getVehiclePosition(vehicle);

        if (
            !vehicleId ||
            !validCoordinates(position.lat, position.lng)
        ) {
            return;
        }

        activeVehicleIds.add(vehicleId);

        const vehicleType =
            vehicle.vehicle_type ??
            vehicle.type ??
            "Ambulance";

        const heading = Number(
            vehicle.heading ?? vehicle.bearing ?? 0
        );

        const icon = getEmergencyVehicleIcon(
            vehicleType,
            heading
        );

        const popup = createEmergencyPopup(vehicle);

        const coordinates = [
            position.lat,
            position.lng
        ];

        if (emergencyMarkers[vehicleId]) {

            emergencyMarkers[vehicleId]
                .setLatLng(coordinates)
                .setIcon(icon)
                .setPopupContent(popup);

        } else {

            emergencyMarkers[vehicleId] = L.marker(
                coordinates,
                {
                    icon,
                    title: vehicleId,
                    zIndexOffset: 1000
                }
            )
            .addTo(emergencyVehicleLayer)
            .bindPopup(popup);
        }

    });

    Object.keys(emergencyMarkers).forEach(id => {

        if (!activeVehicleIds.has(id)) {

            emergencyVehicleLayer.removeLayer(
                emergencyMarkers[id]
            );

            delete emergencyMarkers[id];
        }

    });

    updateAdvancedMapStatistics();

    trafficMap.invalidateSize();
}


// ============================================================
// 10. FOCUS ON EMERGENCY VEHICLE
// ============================================================

function focusEmergencyVehicle(vehicleId) {

    if (!trafficMap) return;

    const marker = emergencyMarkers[String(vehicleId)];

    if (!marker) {
        console.warn(
            "Emergency vehicle marker not found:",
            vehicleId
        );
        return;
    }

    trafficMap.flyTo(
        marker.getLatLng(),
        MAP_CONFIG.emergencyZoom,
        {
            animate: true,
            duration: 1.2
        }
    );

    marker.openPopup();
}


// ============================================================
// 11. SHOW ALL EMERGENCY VEHICLES
// ============================================================

function showAllEmergencyVehicles() {

    if (!trafficMap) return;

    const markers = Object.values(emergencyMarkers);

    if (!markers.length) {
        console.info("No emergency vehicles available.");
        return;
    }

    const group = L.featureGroup(markers);

    trafficMap.fitBounds(group.getBounds(), {
        padding: [50, 50],
        maxZoom: 15
    });
}


// ============================================================
// 12. DISTANCE CALCULATION
// ============================================================

function distanceInMeters(a, b) {

    const radians = value => value * Math.PI / 180;

    const earthRadius = 6371000;

    const dLat = radians(b.lat - a.lat);

    const dLng = radians(b.lng - a.lng);

    const lat1 = radians(a.lat);

    const lat2 = radians(b.lat);

    const value =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1) *
        Math.cos(lat2) *
        Math.sin(dLng / 2) ** 2;

    return earthRadius * 2 * Math.atan2(
        Math.sqrt(value),
        Math.sqrt(1 - value)
    );
}


// ============================================================
// 13. COUNT HIGH-TRAFFIC JUNCTIONS NEAR ROUTE
// ============================================================

function countHighTrafficJunctions(routeCoordinates) {

    if (!Array.isArray(routeCoordinates)) return 0;

    const highJunctions = currentTrafficJunctions.filter(
        junction =>
            String(junction.density).toLowerCase() === "high" &&
            validCoordinates(junction.lat, junction.lng)
    );

    let count = 0;

    highJunctions.forEach(junction => {

        const nearRoute = routeCoordinates.some(point => {

            if (!Array.isArray(point) || point.length < 2) {
                return false;
            }

            const distance = distanceInMeters(
                {
                    lat: Number(junction.lat),
                    lng: Number(junction.lng)
                },
                {
                    lat: Number(point[1]),
                    lng: Number(point[0])
                }
            );

            return distance < HIGH_TRAFFIC_DISTANCE;
        });

        if (nearRoute) count++;

    });

    return count;
}


// ============================================================
// 14. LOCATION SEARCH
// ============================================================

async function geocodeLocation(place) {

    const url =
        "https://nominatim.openstreetmap.org/search" +
        "?format=jsonv2&limit=1&q=" +
        encodeURIComponent(place + ", Bengaluru, India");

    const response = await fetch(url);

    if (!response.ok) {
        throw new Error("Location search service unavailable.");
    }

    const results = await response.json();

    if (!Array.isArray(results) || !results.length) {
        throw new Error("Location not found: " + place);
    }

    const lat = Number(results[0].lat);

    const lng = Number(results[0].lon);

    if (!validCoordinates(lat, lng)) {
        throw new Error("Invalid location coordinates received.");
    }

    return {
        lat,
        lng,
        name: results[0].display_name
    };
}


// ============================================================
// 15. CLEAR PREVIOUS ROUTES
// ============================================================

function clearPreviousRoutes() {

    if (!trafficMap) return;

    routeLayers.forEach(layer => {
        trafficMap.removeLayer(layer);
    });

    routeEndpointMarkers.forEach(marker => {
        trafficMap.removeLayer(marker);
    });

    routeLayers = [];

    routeEndpointMarkers = [];
}


// ============================================================
// 16. DISPLAY ROUTE RESULTS
// ============================================================

function displayRouteResults(routes) {

    const resultsBox = document.getElementById("routeResults");

    if (!resultsBox) return;

    if (!Array.isArray(routes) || !routes.length) {
        resultsBox.textContent = "No routes available.";
        return;
    }

    resultsBox.innerHTML = routes.map((item, index) => {

        const distanceKm = (
            item.route.distance / 1000
        ).toFixed(1);

        const duration = Math.round(
            item.route.duration / 60
        );

        const recommended = index === 0;

        const title = recommended
            ? "Recommended Route"
            : `Alternative Route ${index}`;

        return `
            <div class="route-result ${
                recommended ? "recommended" : ""
            }">

                <strong>${title}</strong>

                <p>Distance: ${distanceKm} km</p>

                <p>Estimated time: ${duration} minutes</p>

                <p>
                    Nearby high-traffic junctions:
                    ${item.highCount}
                </p>

            </div>
        `;

    }).join("");
}


// ============================================================
// 17. FIND ALTERNATE ROUTES
// ============================================================

async function findAlternateRoutes() {

    const sourceInput = document.getElementById("routeSource");

    const destinationInput = document.getElementById(
        "routeDestination"
    );

    const message = document.getElementById("routeMessage");

    const resultsBox = document.getElementById("routeResults");

    const button = document.getElementById("findRouteBtn");

    if (
        !sourceInput ||
        !destinationInput ||
        !message ||
        !resultsBox
    ) {
        console.error("Route planner HTML elements are missing.");
        return;
    }

    const sourceText = sourceInput.value.trim();

    const destinationText = destinationInput.value.trim();

    if (!sourceText || !destinationText) {
        message.textContent =
            "Enter both source and destination.";
        return;
    }

    if (
        sourceText.toLowerCase() ===
        destinationText.toLowerCase()
    ) {
        message.textContent =
            "Source and destination must be different.";
        return;
    }

    if (button) button.disabled = true;

    message.textContent = "Searching for available routes...";

    resultsBox.innerHTML = "";

    try {

        if (!trafficMap) initializeTrafficMap();

        if (!trafficMap) {
            throw new Error("Map is unavailable. Please refresh.");
        }

        const source = await geocodeLocation(sourceText);

        const destination = await geocodeLocation(
            destinationText
        );

        const routeURL =
            "https://router.project-osrm.org/route/v1/driving/" +
            `${source.lng},${source.lat};${destination.lng},${destination.lat}` +
            "?alternatives=3&overview=full&geometries=geojson";

        const response = await fetch(routeURL);

        if (!response.ok) {
            throw new Error("Route service is unavailable.");
        }

        const data = await response.json();

        if (
            data.code !== "Ok" ||
            !Array.isArray(data.routes) ||
            !data.routes.length
        ) {
            throw new Error("No driving routes found.");
        }

        const routes = data.routes.map(route => ({

            route,

            highCount: countHighTrafficJunctions(
                route.geometry.coordinates
            )

        }));

        routes.sort((a, b) =>
            a.highCount - b.highCount ||
            a.route.distance - b.route.distance
        );

        clearPreviousRoutes();

        routes.forEach((item, index) => {

            const coordinates =
                item.route.geometry.coordinates.map(point => [
                    point[1],
                    point[0]
                ]);

            const recommended = index === 0;

            const line = L.polyline(coordinates, {

                color: recommended
                    ? "#20c997"
                    : "#438bea",

                weight: recommended ? 7 : 4,

                opacity: recommended ? 1 : 0.7

            }).addTo(trafficMap);

            line.bindPopup(
                recommended
                    ? "Recommended route based on available junction data"
                    : "Alternative route"
            );

            routeLayers.push(line);

        });

        const sourceMarker = L.marker([
            source.lat,
            source.lng
        ]).addTo(trafficMap);

        sourceMarker.bindPopup(
            "SOURCE: " + escapeMapHTML(sourceText)
        );

        const destinationMarker = L.marker([
            destination.lat,
            destination.lng
        ]).addTo(trafficMap);

        destinationMarker.bindPopup(
            "DESTINATION: " + escapeMapHTML(destinationText)
        );

        routeEndpointMarkers.push(
            sourceMarker,
            destinationMarker
        );

        const bounds = L.featureGroup([
            ...routeLayers,
            ...routeEndpointMarkers
        ]).getBounds();

        trafficMap.fitBounds(bounds, {
            padding: [40, 40]
        });

        displayRouteResults(routes);

        message.textContent =
            "Routes found! Green is recommended; blue shows alternatives.";

    } catch (error) {

        console.error("Route planner error:", error);

        message.textContent =
            error.message ||
            "Unable to find routes. Please try again.";

    } finally {

        if (button) button.disabled = false;
    }
}


// ============================================================
// 18. SHOW BENGALURU MAP
// ============================================================

function showBengaluruMap() {

    if (!trafficMap) return;

    trafficMap.flyTo(
        BENGALURU_CENTER,
        MAP_CONFIG.defaultZoom,
        {
            animate: true,
            duration: 1.2
        }
    );
}


// ============================================================
// 19. ADVANCED MAP CONTROLS
// ============================================================

function createAdvancedMapControls() {

    if (!trafficMap || advancedMapControls) return;

    const AdvancedControls = L.Control.extend({

        options: {
            position: "topright"
        },

        onAdd: function () {

            const container = L.DomUtil.create(
                "div",
                "advanced-map-controls"
            );

            container.innerHTML = `

                <div class="map-control-heading">
                    MAP CONTROLS
                </div>

                <button type="button" data-map-action="home">
                    🏙️ Bengaluru
                </button>

                <button type="button" data-map-action="emergency">
                    🚑 Emergency Vehicles
                </button>

                <button type="button" data-map-action="traffic">
                    🚦 Traffic Layer
                </button>

                <button type="button" data-map-action="heat">
                    🔥 Traffic Intensity
                </button>

                <button type="button" data-map-action="locate">
                    📍 My Location
                </button>

                <button type="button" data-map-action="fullscreen">
                    ⛶ Fullscreen
                </button>

                <button type="button" data-map-action="refresh">
                    ↻ Refresh Map
                </button>

                <button type="button" data-map-action="fit">
                    ⤢ Fit Junctions
                </button>
            `;

            L.DomEvent.disableClickPropagation(container);

            container.addEventListener("click", event => {

                const button = event.target.closest(
                    "[data-map-action]"
                );

                if (!button) return;

                switch (button.dataset.mapAction) {

                    case "home":
                        showBengaluruMap();
                        break;

                    case "emergency":
                        toggleEmergencyLayer();
                        break;

                    case "traffic":
                        toggleTrafficLayer();
                        break;

                    case "heat":
                        toggleTrafficHeatLayer();
                        break;

                    case "locate":
                        locateUserOnMap();
                        break;

                    case "fullscreen":
                        toggleMapFullscreen();
                        break;

                    case "refresh":
                        refreshAdvancedMap();
                        break;

                    case "fit":
                        fitAllTrafficJunctions();
                        break;
                }

            });

            return container;
        }
    });

    trafficMap.addControl(new AdvancedControls());

    advancedMapControls = true;
}


// ============================================================
// 20. MAP STATUS PANEL
// ============================================================

function createMapStatusPanel() {

    if (!trafficMap) return;

    const StatusControl = L.Control.extend({

        options: {
            position: "bottomleft"
        },

        onAdd: function () {

            const container = L.DomUtil.create(
                "div",
                "map-status-panel"
            );

            container.innerHTML = `

                <div class="map-status-heading">
                    LIVE MAP INTELLIGENCE
                </div>

                <div class="map-status-row">
                    <span>Total Junctions</span>
                    <strong id="mapStatJunctions">0</strong>
                </div>

                <div class="map-status-row">
                    <span>High Traffic</span>
                    <strong id="mapStatHigh">0</strong>
                </div>

                <div class="map-status-row">
                    <span>Moderate Traffic</span>
                    <strong id="mapStatModerate">0</strong>
                </div>

                <div class="map-status-row">
                    <span>Low Traffic</span>
                    <strong id="mapStatLow">0</strong>
                </div>

                <div class="map-status-row">
                    <span>Emergency Vehicles</span>
                    <strong id="mapStatEmergency">0</strong>
                </div>

                <div class="map-status-footer" id="mapLastUpdate">
                    Waiting for traffic data...
                </div>

            `;

            L.DomEvent.disableClickPropagation(container);

            return container;
        }
    });

    trafficMap.addControl(new StatusControl());
}


// ============================================================
// 21. MAP LEGEND
// ============================================================

function createMapLegend() {

    if (!trafficMap) return;

    const LegendControl = L.Control.extend({

        options: {
            position: "bottomright"
        },

        onAdd: function () {

            const container = L.DomUtil.create(
                "div",
                "advanced-map-legend"
            );

            container.innerHTML = `

                <strong>TRAFFIC LEGEND</strong>

                <div>
                    <span class="legend-dot high"></span>
                    High Congestion
                </div>

                <div>
                    <span class="legend-dot moderate"></span>
                    Moderate Congestion
                </div>

                <div>
                    <span class="legend-dot low"></span>
                    Low Congestion
                </div>

                <div>🚑 Emergency Vehicle</div>

                <div>🟢 Recommended Route</div>

            `;

            L.DomEvent.disableClickPropagation(container);

            return container;
        }
    });

    trafficMap.addControl(new LegendControl());
}


// ============================================================
// 22. ADVANCED TRAFFIC STATISTICS
// ============================================================

function updateAdvancedMapStatistics() {

    mapStatistics = {

        totalJunctions: currentTrafficJunctions.length,

        highTraffic: 0,

        moderateTraffic: 0,

        lowTraffic: 0,

        emergencyVehicles: Object.keys(emergencyMarkers).length

    };

    currentTrafficJunctions.forEach(junction => {

        const density = String(
            junction.density || "low"
        ).toLowerCase();

        if (density === "high") {
            mapStatistics.highTraffic++;
        }

        else if (density === "moderate") {
            mapStatistics.moderateTraffic++;
        }

        else {
            mapStatistics.lowTraffic++;
        }

    });

    setMapText(
        "mapStatJunctions",
        mapStatistics.totalJunctions
    );

    setMapText(
        "mapStatHigh",
        mapStatistics.highTraffic
    );

    setMapText(
        "mapStatModerate",
        mapStatistics.moderateTraffic
    );

    setMapText(
        "mapStatLow",
        mapStatistics.lowTraffic
    );

    setMapText(
        "mapStatEmergency",
        mapStatistics.emergencyVehicles
    );

    lastMapUpdateTime = new Date();

    setMapText(
        "mapLastUpdate",
        "Updated: " + lastMapUpdateTime.toLocaleTimeString()
    );
}


// ============================================================
// 23. TRAFFIC INTENSITY VISUALIZATION
// ============================================================

function updateTrafficHeatVisualization() {

    if (!trafficMap || !trafficHeatLayer) return;

    trafficHeatLayer.clearLayers();

    currentTrafficJunctions.forEach(junction => {

        const lat = Number(junction.lat);

        const lng = Number(junction.lng);

        if (!validCoordinates(lat, lng)) return;

        const density = String(
            junction.density || "low"
        ).toLowerCase();

        let color = "#22d6a0";

        let radius = 90;

        let fillOpacity = 0.12;

        if (density === "high") {

            color = "#ff4d5e";

            radius = 350;

            fillOpacity = 0.25;

        }

        else if (density === "moderate") {

            color = "#f4bd48";

            radius = 220;

            fillOpacity = 0.19;

        }

        L.circle([lat, lng], {

            radius,

            color,

            weight: 1,

            fillColor: color,

            fillOpacity,

            interactive: false

        }).addTo(trafficHeatLayer);

    });

}


// ============================================================
// 24. TOGGLE MAP LAYERS
// ============================================================

function toggleTrafficHeatLayer() {

    if (!trafficMap || !trafficHeatLayer) return;

    if (trafficHeatVisible) {

        trafficMap.removeLayer(trafficHeatLayer);

        trafficHeatVisible = false;

    } else {

        trafficHeatLayer.addTo(trafficMap);

        trafficHeatVisible = true;

    }
}


function toggleTrafficLayer() {

    if (!trafficMap || !trafficJunctionLayer) return;

    if (trafficLayerVisible) {

        trafficMap.removeLayer(trafficJunctionLayer);

        trafficLayerVisible = false;

    } else {

        trafficJunctionLayer.addTo(trafficMap);

        trafficLayerVisible = true;

    }
}


function toggleEmergencyLayer() {

    if (!trafficMap || !emergencyVehicleLayer) return;

    if (emergencyLayerVisible) {

        trafficMap.removeLayer(emergencyVehicleLayer);

        emergencyLayerVisible = false;

    } else {

        emergencyVehicleLayer.addTo(trafficMap);

        emergencyLayerVisible = true;

    }
}


// ============================================================
// 25. LOCATE USER ON MAP
// ============================================================

function locateUserOnMap() {

    if (!trafficMap) return;

    if (!navigator.geolocation) {

        alert("Your browser does not support GPS location.");

        return;
    }

    if (!window.isSecureContext) {

        alert(
            "GPS requires HTTPS or localhost. " +
            "Open the application using localhost on this computer."
        );

        return;
    }

    navigator.geolocation.getCurrentPosition(

        position => {

            const lat = position.coords.latitude;

            const lng = position.coords.longitude;

            const accuracy = position.coords.accuracy;

            if (!validCoordinates(lat, lng)) {

                alert("Invalid GPS coordinates.");

                return;
            }

            const location = [lat, lng];

            if (userLocationMarker) {

                userLocationMarker.setLatLng(location);

            } else {

                userLocationMarker = L.marker(location, {
                    title: "Your Current Location"
                }).addTo(trafficMap);

            }

            if (userLocationCircle) {

                userLocationCircle.setLatLng(location);

                userLocationCircle.setRadius(accuracy);

            } else {

                userLocationCircle = L.circle(location, {

                    radius: accuracy,

                    color: "#438bea",

                    fillColor: "#438bea",

                    fillOpacity: 0.12

                }).addTo(trafficMap);

            }

            userLocationMarker.bindPopup(
                "<strong>Your Current Location</strong><br>" +
                "GPS accuracy: " +
                Math.round(accuracy) + " metres"
            ).openPopup();

            trafficMap.flyTo(location, 16, {

                animate: true,

                duration: 1.5

            });

        },

        error => {

            let message = "Unable to access your location.";

            if (error.code === 1) {

                message =
                    "Location permission denied. Allow GPS access in Edge.";

            }

            else if (error.code === 2) {

                message = "Your current location is unavailable.";

            }

            else if (error.code === 3) {

                message = "GPS request timed out. Please try again.";

            }

            alert(message);

        },

        {

            enableHighAccuracy: true,

            timeout: 15000,

            maximumAge: 5000

        }

    );
}


// ============================================================
// 26. FULLSCREEN MAP
// ============================================================

function toggleMapFullscreen() {

    const mapElement = document.getElementById("trafficMap");

    if (!mapElement) return;

    if (!document.fullscreenElement) {

        if (mapElement.requestFullscreen) {
            mapElement.requestFullscreen();
        }

    } else {

        if (document.exitFullscreen) {
            document.exitFullscreen();
        }

    }

    setTimeout(() => {
        trafficMap?.invalidateSize();
    }, 300);
}


document.addEventListener("fullscreenchange", () => {

    setTimeout(() => {
        trafficMap?.invalidateSize();
    }, 300);

});


// ============================================================
// 27. FIT ALL TRAFFIC JUNCTIONS
// ============================================================

function fitAllTrafficJunctions() {

    if (!trafficMap) return;

    const markers = Object.values(trafficMarkers);

    if (!markers.length) return;

    const group = L.featureGroup(markers);

    trafficMap.fitBounds(group.getBounds(), {

        padding: [50, 50],

        maxZoom: 14

    });
}


// ============================================================
// 28. FIND NEAREST TRAFFIC JUNCTION
// ============================================================

function findNearestTrafficJunction(latitude, longitude) {

    const target = {

        lat: Number(latitude),

        lng: Number(longitude)

    };

    if (!validCoordinates(target.lat, target.lng)) {
        return null;
    }

    let nearest = null;

    let shortestDistance = Infinity;

    currentTrafficJunctions.forEach(junction => {

        const lat = Number(junction.lat);

        const lng = Number(junction.lng);

        if (!validCoordinates(lat, lng)) return;

        const distance = distanceInMeters(

            target,

            {
                lat,
                lng
            }

        );

        if (distance < shortestDistance) {

            shortestDistance = distance;

            nearest = junction;

        }

    });

    if (!nearest) return null;

    return {

        junction: nearest,

        distance: shortestDistance

    };
}


// ============================================================
// 29. EMERGENCY VEHICLE PROXIMITY ANALYSIS
// ============================================================

function analyzeEmergencyVehicleProximity() {

    const reports = [];

    Object.entries(emergencyMarkers).forEach(
        ([vehicleId, marker]) => {

            const position = marker.getLatLng();

            const nearest = findNearestTrafficJunction(

                position.lat,

                position.lng

            );

            if (!nearest) return;

            reports.push({

                vehicleId,

                junctionName: nearest.junction.name,

                distanceMeters: Math.round(
                    nearest.distance
                ),

                density: nearest.junction.density,

                isNearHighTraffic:

                    String(
                        nearest.junction.density
                    ).toLowerCase() === "high" &&

                    nearest.distance <
                    EMERGENCY_PROXIMITY_DISTANCE

            });

        }
    );

    return reports;
}


function getEmergencyProximitySummary() {

    const reports = analyzeEmergencyVehicleProximity();

    return {

        totalVehicles: reports.length,

        nearHighTraffic: reports.filter(
            report => report.isNearHighTraffic
        ).length,

        reports

    };
}


// ============================================================
// 30. GET ADVANCED TRAFFIC SUMMARY
// ============================================================

function getAdvancedTrafficSummary() {

    updateAdvancedMapStatistics();

    return {

        ...mapStatistics,

        lastUpdated: lastMapUpdateTime
            ? lastMapUpdateTime.toISOString()
            : null

    };
}


// ============================================================
// 31. GET JUNCTION INFORMATION
// ============================================================

function getJunctionInformation(junctionId) {

    const junction = currentTrafficJunctions.find(
        item => String(item.id) === String(junctionId)
    );

    if (!junction) return null;

    const nearest = findNearestTrafficJunction(
        junction.lat,
        junction.lng
    );

    return {

        ...junction,

        nearestJunctionDistance:
            nearest?.distance ?? 0

    };
}


// ============================================================
// 32. MAP COORDINATE INSPECTION
// ============================================================

function enableMapCoordinateInspection() {

    if (!trafficMap || trafficMap._coordinateInspectionEnabled) {
        return;
    }

    trafficMap._coordinateInspectionEnabled = true;

    trafficMap.on("click", event => {

        const lat = event.latlng.lat;

        const lng = event.latlng.lng;

        console.log("Map coordinates:", {

            latitude: lat,

            longitude: lng

        });

    });
}


// ============================================================
// 33. REFRESH ADVANCED MAP
// ============================================================

function refreshAdvancedMap() {

    if (!trafficMap) {

        initializeTrafficMap();

    }

    if (!trafficMap) return;

    updateTrafficMap(currentTrafficJunctions);

    updateTrafficHeatVisualization();

    updateAdvancedMapStatistics();

    trafficMap.invalidateSize();

    console.log("Advanced map refreshed.");
}


// ============================================================
// 34. CLEAR ALL ROUTES
// ============================================================

function clearAllMapRoutes() {

    clearPreviousRoutes();

    const resultsBox = document.getElementById("routeResults");

    const message = document.getElementById("routeMessage");

    if (resultsBox) {
        resultsBox.innerHTML = "";
    }

    if (message) {
        message.textContent = "Routes cleared.";
    }

}


// ============================================================
// 35. MAP DIAGNOSTICS
// ============================================================

function getMapDiagnostics() {

    return {

        initialized: Boolean(trafficMap),

        leafletAvailable: typeof L !== "undefined",

        trafficJunctions: Object.keys(trafficMarkers).length,

        emergencyVehicles: Object.keys(emergencyMarkers).length,

        routeLayers: routeLayers.length,

        trafficHeatVisible,

        trafficLayerVisible,

        emergencyLayerVisible,

        statistics: getAdvancedTrafficSummary(),

        emergencyProximity: getEmergencyProximitySummary()

    };
}


// ============================================================
// 36. MAP STARTUP
// ============================================================

document.addEventListener("DOMContentLoaded", () => {

    initializeTrafficMap();

    enableMapCoordinateInspection();

    console.log(
        "Smart Bengaluru Map System Ready",
        getMapDiagnostics()
    );

});


// ============================================================
// END OF ADVANCED SMART BENGALURU MAP SYSTEM
// ============================================================



"use strict";

// ============================================================
// 37. ADVANCED VEHICLE TRACKING AND ANALYTICS
// ============================================================

// ------------------------------------------------------------
// 37.1 TRACKING CONFIGURATION
// ------------------------------------------------------------

const ADVANCED_TRACKING_CONFIG = {
    maximumTrailPoints: 30,
    minimumMovementMeters: 5,
    staleAfterMilliseconds: 30000,
    maximumDisplaySpeed: 180,
    proximityWarningMeters: 500
};

let vehicleTrailLayer = null;

let vehicleTrails = Object.create(null);

let vehicleTrackingHistory = Object.create(null);

let vehicleLastSeen = Object.create(null);

let vehicleAnalytics = Object.create(null);


// ------------------------------------------------------------
// 37.2 INITIALIZE VEHICLE TRAIL LAYER
// ------------------------------------------------------------

function initializeVehicleTrailLayer() {

    if (!trafficMap || typeof L === "undefined") {
        return;
    }

    if (!vehicleTrailLayer) {

        vehicleTrailLayer = L.layerGroup().addTo(trafficMap);

    }
}


// ------------------------------------------------------------
// 37.3 GET VEHICLE COLOR
// ------------------------------------------------------------

function getVehicleTrailColor(vehicleType) {

    const type = String(
        vehicleType || ""
    ).toLowerCase();

    if (type.includes("police")) {
        return "#438bea";
    }

    if (type.includes("fire")) {
        return "#ff5d69";
    }

    return "#20c997";
}


// ------------------------------------------------------------
// 37.4 RECORD VEHICLE POSITION
// ------------------------------------------------------------

function recordVehiclePosition(vehicle) {

    if (!vehicle) return;

    const vehicleId = getVehicleId(vehicle);

    const position = getVehiclePosition(vehicle);

    if (
        !vehicleId ||
        !validCoordinates(position.lat, position.lng)
    ) {
        return;
    }

    const now = Date.now();

    if (!vehicleTrackingHistory[vehicleId]) {

        vehicleTrackingHistory[vehicleId] = [];

    }

    if (!vehicleTrails[vehicleId]) {

        vehicleTrails[vehicleId] = [];

    }

    const history = vehicleTrackingHistory[vehicleId];

    const previous = history.length
        ? history[history.length - 1]
        : null;

    let movement = 0;

    if (previous) {

        movement = distanceInMeters(
            previous,
            position
        );

    }

    if (
        !previous ||
        movement >= ADVANCED_TRACKING_CONFIG.minimumMovementMeters
    ) {

        const point = {

            lat: position.lat,

            lng: position.lng,

            timestamp: now,

            speed: Number(vehicle.speed ?? 0),

            heading: Number(vehicle.heading ?? 0)

        };

        history.push(point);

        if (
            history.length >
            ADVANCED_TRACKING_CONFIG.maximumTrailPoints
        ) {

            history.shift();

        }

    }

    vehicleLastSeen[vehicleId] = now;

    vehicleAnalytics[vehicleId] = {

        vehicleId,

        vehicleType:
            vehicle.vehicle_type ??
            vehicle.type ??
            "Emergency Vehicle",

        latitude: position.lat,

        longitude: position.lng,

        speed: Number(vehicle.speed ?? 0),

        heading: Number(vehicle.heading ?? 0),

        accuracy: Number(
            vehicle.accuracy ??
            vehicle.gps_accuracy ??
            0
        ),

        distanceSinceLastUpdate: movement,

        lastSeen: now

    };

    updateVehicleTrail(vehicleId);

}


// ------------------------------------------------------------
// 37.5 DRAW VEHICLE MOVEMENT TRAIL
// ------------------------------------------------------------

function updateVehicleTrail(vehicleId) {

    if (!trafficMap) return;

    initializeVehicleTrailLayer();

    const history = vehicleTrackingHistory[vehicleId];

    if (!history || history.length < 2) {
        return;
    }

    const positions = history.map(point => [
        point.lat,
        point.lng
    ]);

    const vehicle = vehicleAnalytics[vehicleId];

    const color = getVehicleTrailColor(
        vehicle?.vehicleType
    );

    if (vehicleTrails[vehicleId]) {

        vehicleTrails[vehicleId].setLatLngs(positions);

    } else {

        vehicleTrails[vehicleId] = L.polyline(
            positions,
            {
                color,
                weight: 4,
                opacity: 0.8,
                lineCap: "round",
                lineJoin: "round",
                dashArray: "8, 7"
            }
        ).addTo(vehicleTrailLayer);

        vehicleTrails[vehicleId].bindPopup(
            "Emergency vehicle movement history"
        );

    }

}


// ------------------------------------------------------------
// 37.6 PROCESS ALL VEHICLE TRACKING DATA
// ------------------------------------------------------------

function processVehicleTrackingData(vehicles) {

    if (!Array.isArray(vehicles)) {
        console.warn("Invalid vehicle tracking data.");
        return;
    }

    vehicles.forEach(vehicle => {

        recordVehiclePosition(vehicle);

    });

    updateVehicleTrackingStatistics();

}


// ------------------------------------------------------------
// 37.7 GET VEHICLE MOVEMENT HISTORY
// ------------------------------------------------------------

function getVehicleMovementHistory(vehicleId) {

    const id = String(vehicleId);

    return (
        vehicleTrackingHistory[id] || []
    ).map(point => ({
        ...point
    }));

}


// ------------------------------------------------------------
// 37.8 CLEAR ONE VEHICLE TRAIL
// ------------------------------------------------------------

function clearVehicleTrail(vehicleId) {

    const id = String(vehicleId);

    if (vehicleTrails[id] && vehicleTrailLayer) {

        vehicleTrailLayer.removeLayer(
            vehicleTrails[id]
        );

    }

    delete vehicleTrails[id];

    delete vehicleTrackingHistory[id];

}


// ------------------------------------------------------------
// 37.9 CLEAR ALL VEHICLE TRAILS
// ------------------------------------------------------------

function clearAllVehicleTrails() {

    if (vehicleTrailLayer) {

        vehicleTrailLayer.clearLayers();

    }

    vehicleTrails = Object.create(null);

    vehicleTrackingHistory = Object.create(null);

    console.log("All vehicle trails cleared.");

}


// ------------------------------------------------------------
// 37.10 CHECK GPS FRESHNESS
// ------------------------------------------------------------

function getVehicleGPSStatus(vehicleId) {

    const id = String(vehicleId);

    const lastSeen = vehicleLastSeen[id];

    if (!lastSeen) {

        return {
            status: "unknown",
            ageMilliseconds: null
        };

    }

    const age = Date.now() - lastSeen;

    if (
        age >
        ADVANCED_TRACKING_CONFIG.staleAfterMilliseconds
    ) {

        return {
            status: "stale",
            ageMilliseconds: age
        };

    }

    return {
        status: "active",
        ageMilliseconds: age
    };

}


// ------------------------------------------------------------
// 37.11 DETECT HIGH SPEED
// ------------------------------------------------------------

function analyzeVehicleSpeed(vehicleId) {

    const id = String(vehicleId);

    const vehicle = vehicleAnalytics[id];

    if (!vehicle) return null;

    const speed = Number(vehicle.speed);

    if (!Number.isFinite(speed)) {

        return {
            vehicleId: id,
            speed: null,
            status: "unknown"
        };

    }

    let status = "normal";

    if (speed > ADVANCED_TRACKING_CONFIG.maximumDisplaySpeed) {

        status = "unusual";

    }

    return {

        vehicleId: id,

        speed,

        status

    };

}


// ------------------------------------------------------------
// 37.12 FIND NEAREST JUNCTION FOR VEHICLE
// ------------------------------------------------------------

function getVehicleNearestJunction(vehicleId) {

    const id = String(vehicleId);

    const vehicle = vehicleAnalytics[id];

    if (!vehicle) return null;

    const result = findNearestTrafficJunction(
        vehicle.latitude,
        vehicle.longitude
    );

    if (!result) return null;

    return {

        vehicleId: id,

        junctionName: result.junction.name,

        density: result.junction.density,

        distanceMeters: Math.round(
            result.distance
        ),

        isNearHighTraffic:

            String(
                result.junction.density
            ).toLowerCase() === "high" &&

            result.distance <
            ADVANCED_TRACKING_CONFIG.proximityWarningMeters

    };

}


// ------------------------------------------------------------
// 37.13 GENERATE VEHICLE ALERTS
// ------------------------------------------------------------

function generateVehicleTrackingAlerts() {

    const alerts = [];

    Object.keys(vehicleAnalytics).forEach(vehicleId => {

        const gps = getVehicleGPSStatus(vehicleId);

        const speed = analyzeVehicleSpeed(vehicleId);

        const nearest = getVehicleNearestJunction(vehicleId);

        if (gps.status === "stale") {

            alerts.push({

                type: "GPS_STALE",

                vehicleId,

                message:
                    "GPS updates have not arrived recently."

            });

        }

        if (speed?.status === "unusual") {

            alerts.push({

                type: "SPEED_UNUSUAL",

                vehicleId,

                message:
                    "Reported speed exceeds the configured display threshold."

            });

        }

        if (nearest?.isNearHighTraffic) {

            alerts.push({

                type: "HIGH_TRAFFIC_PROXIMITY",

                vehicleId,

                message:
                    "Vehicle is near a high-density junction.",

                junction: nearest.junctionName,

                distanceMeters: nearest.distanceMeters

            });

        }

    });

    return alerts;

}


// ------------------------------------------------------------
// 37.14 VEHICLE TRACKING STATISTICS
// ------------------------------------------------------------

function updateVehicleTrackingStatistics() {

    const vehicles = Object.keys(vehicleAnalytics);

    let active = 0;

    let stale = 0;

    let highSpeed = 0;

    vehicles.forEach(vehicleId => {

        const gps = getVehicleGPSStatus(vehicleId);

        const speed = analyzeVehicleSpeed(vehicleId);

        if (gps.status === "active") {
            active++;
        }

        if (gps.status === "stale") {
            stale++;
        }

        if (speed?.status === "unusual") {
            highSpeed++;
        }

    });

    return {

        totalTracked: vehicles.length,

        activeGPS: active,

        staleGPS: stale,

        unusualSpeedReports: highSpeed,

        generatedAt: new Date().toISOString()

    };

}


// ------------------------------------------------------------
// 37.15 EXPORT VEHICLE TRACKING ANALYTICS
// ------------------------------------------------------------

function exportVehicleTrackingAnalytics() {

    const report = {

        application: "Smart Bengaluru Traffic Management",

        generatedAt: new Date().toISOString(),

        statistics: updateVehicleTrackingStatistics(),

        vehicles: Object.values(vehicleAnalytics),

        alerts: generateVehicleTrackingAlerts(),

        movementHistory: vehicleTrackingHistory

    };

    const file = new Blob(
        [JSON.stringify(report, null, 2)],
        {
            type: "application/json"
        }
    );

    const url = URL.createObjectURL(file);

    const link = document.createElement("a");

    link.href = url;

    link.download =
        "smart-bengaluru-vehicle-analytics.json";

    document.body.appendChild(link);

    link.click();

    link.remove();

    URL.revokeObjectURL(url);

}


// ------------------------------------------------------------
// 37.16 FOCUS ON VEHICLE AND ITS TRAIL
// ------------------------------------------------------------

function focusVehicleWithTrail(vehicleId) {

    const id = String(vehicleId);

    const marker = emergencyMarkers[id];

    if (!marker || !trafficMap) {

        console.warn("Vehicle not found:", id);

        return;

    }

    const history = vehicleTrackingHistory[id] || [];

    const points = [
        ...history.map(point => [
            point.lat,
            point.lng
        ]),
        [
            marker.getLatLng().lat,
            marker.getLatLng().lng
        ]
    ];

    if (points.length > 1) {

        trafficMap.fitBounds(
            L.latLngBounds(points),
            {
                padding: [50, 50],
                maxZoom: 16
            }
        );

    } else {

        trafficMap.flyTo(
            marker.getLatLng(),
            16
        );

    }

    marker.openPopup();

}


// ------------------------------------------------------------
// 37.17 REMOVE TRACKING FOR A VEHICLE
// ------------------------------------------------------------

function removeVehicleTracking(vehicleId) {

    const id = String(vehicleId);

    clearVehicleTrail(id);

    delete vehicleAnalytics[id];

    delete vehicleLastSeen[id];

}


// ------------------------------------------------------------
// 37.18 COMPLETE VEHICLE TRACKING REPORT
// ------------------------------------------------------------

function getCompleteVehicleTrackingReport() {

    return {

        statistics:
            updateVehicleTrackingStatistics(),

        alerts:
            generateVehicleTrackingAlerts(),

        vehicles:
            Object.values(vehicleAnalytics),

        movementHistory:
            vehicleTrackingHistory

    };

}


// ============================================================
// 38. INTEGRATE TRACKING WITH EXISTING GPS MARKERS
// ============================================================

// Preserve the original marker-update implementation.
const originalEmergencyMapUpdater =
    updateEmergencyVehicleMap;

// Extend it without removing its original functionality.
updateEmergencyVehicleMap = function (vehicles) {

    originalEmergencyMapUpdater(vehicles);

    processVehicleTrackingData(vehicles);

};


// ============================================================
// 39. ADVANCED TRACKING STARTUP
// ============================================================

document.addEventListener("DOMContentLoaded", () => {

    initializeVehicleTrailLayer();

    console.log(
        "Advanced Emergency Vehicle Tracking Ready."
    );

});
