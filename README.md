# Smart Bengaluru Traffic Management System

An interactive smart-city traffic management prototype built with **Python, Flask, JavaScript, Leaflet and Three.js**. The project demonstrates how a centralized dashboard can visualize junction-level traffic conditions, organize traffic-assistance requests, record road incidents, configure signal settings and compare alternative driving routes across Bengaluru.

## Live Demo

**[Open Smart Bengaluru Traffic Management](https://smart-city-traffic-management-kq46.onrender.com)** — explore the deployed application.


> **Project status:** Academic / hackathon demonstration. Traffic counts and congestion trends are generated as simulated demo data. The application does not currently receive live CCTV feeds, operate physical traffic lights or dispatch real-world response teams.

## Overview

Smart Bengaluru brings several traffic-management workflows into one web interface, using an interactive Bengaluru map and a dashboard for monitoring selected junctions. The application includes a public-facing landing page with a Three.js city visualization and a management dashboard for traffic monitoring and coordination.

## Features

### Traffic monitoring
- Interactive Bengaluru map centered on the city.
- Eight configured junctions: Majestic, MG Road, Silk Board, Hebbal, KR Market, Tin Factory, Marathahalli and Banashankari.
- Junction-level vehicle counts, capacity, traffic-density category and trend.
- Overview cards for total vehicles and High, Moderate and Low traffic counts.
- Dashboard data refreshes automatically at five-second intervals.

### Traffic assistance centre
- Create assistance requests manually for a selected junction.
- Automatically create a demonstration assistance request when a junction enters the High-density category.
- Track request status through **Pending**, **Dispatched** and **Resolved**.
- Assign a demonstration response-team label when a request is marked as dispatched.

### Incident reporting
- Submit a road-incident description and associate it with a configured junction.
- View recently submitted incident reports and their status.

### Signal management interface
- Select Adaptive or Manual mode for a junction.
- Configure a green-time value within the application's supported range of 10–120 seconds.
- Save the selected settings through the Flask API.

### Alternate route planner
- Search for source and destination locations in Bengaluru.
- Retrieve driving-route alternatives.
- Compare route distance, estimated duration and nearby high-density junctions.
- Highlight the route ranked first by the application's congestion-aware sorting rule.

### 3D landing-page visualization
- Three.js city scene with roads, buildings and animated vehicle models.
- Responsive landing page linking to the traffic dashboard.

## Technology Stack

| Layer | Technologies |
|---|---|
| Backend | Python, Flask |
| Frontend | HTML5, CSS3, JavaScript |
| Interactive map | Leaflet.js, OpenStreetMap tiles |
| 3D visualization | Three.js |
| Geocoding | OpenStreetMap Nominatim |
| Driving routes | OSRM public routing service |
| Production WSGI server | Gunicorn |

## Application Architecture

1. **Flask backend (app.py)** serves the landing page and dashboard, maintains in-memory traffic, dispatch, incident and signal data, and exposes JSON API endpoints.
2. **Traffic frontend (traffic.js)** requests traffic data and renders junction cards, dropdowns and signal controls.
3. **Map frontend (map.js)** displays junction markers, searches locations and requests alternative driving routes.
4. **Workflow frontend (simulation.js)** manages assistance requests and incident reporting.
5. **Dashboard controller (script.js)** initializes the dashboard and refreshes its data every five seconds.
6. **Landing page (landing.html)** renders the Three.js city visualization.

## Project Structure

```text
Smart-City-Traffic-Management/
├── app.py
├── requirements.txt
├── templates/
│   ├── landing.html
│   └── index.html
└── static/
    ├── css/
    │   ├── landing.css
    │   ├── map.css
    │   └── style.css
    └── js/
        ├── map.js
        ├── traffic.js
        ├── simulation.js
        └── script.js
```

## Getting Started

### Prerequisites
- Python 3.9 or later
- pip
- A modern web browser
- Internet connectivity for externally hosted map tiles, JavaScript libraries, geocoding and route services

### 1. Clone the repository

```bash
git clone https://github.com/Hirinzusarutob/Smart-City-Traffic-Management.git
cd Smart-City-Traffic-Management
```

### 2. Create and activate a virtual environment

**Windows PowerShell**

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

If PowerShell blocks script activation, use Command Prompt:

```bat
.venv\Scripts\activate.bat
```

**macOS / Linux**

```bash
python3 -m venv .venv
source .venv/bin/activate
```

### 3. Install dependencies

```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 4. Run the application

```bash
python app.py
```

Open these addresses in your browser:
- Landing page: http://127.0.0.1:5000/
- Traffic dashboard: http://127.0.0.1:5000/dashboard

To stop the local server, press **Ctrl + C** in the terminal.

## API Reference

The Flask application currently exposes these endpoints:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | / | Render the landing page |
| GET | /dashboard | Render the traffic dashboard |
| GET | /api/traffic | Return junction traffic data and summary |
| GET | /api/dispatch | Return recent assistance requests |
| POST | /api/dispatch | Create an assistance request |
| POST | /api/dispatch/<dispatch_id>/status | Update an assistance request status |
| POST | /api/signals/<junction_id> | Save a junction's signal settings |
| GET | /api/incidents | Return recent incident reports |
| POST | /api/incidents | Submit a road incident |

### Example: retrieve traffic data

```bash
curl http://127.0.0.1:5000/api/traffic
```

The response includes configured junctions, a traffic summary, an update timestamp and a data-mode field identifying the values as simulated demo data.

## Understanding the Current Prototype

| Component | Current implementation |
|---|---|
| Vehicle counts and traffic trends | Randomly generated demonstration values in the Flask backend |
| Congestion classification | Rule-based thresholds calculated from vehicle count and junction capacity |
| Automatic assistance alert | Application workflow triggered by the simulated High-density classification |
| Dispatch workflow | In-application status management; no connection to real response teams |
| Signal management | Stores selected mode and green-time values in application memory; does not control physical traffic signals |
| Route recommendations | Uses public geocoding and OSRM driving-route services, then ranks returned routes using proximity to simulated High-density junctions |
| 3D city scene | Browser-based Three.js visualization, not a live digital twin |

The application currently stores traffic, dispatch, incident and signal information in memory. These values are reset when the Flask process restarts. The current code does not include a database-backed persistence layer or authentication system.

## External Services and Usage Notes

The route planner depends on public OpenStreetMap Nominatim and OSRM endpoints, while the map uses OpenStreetMap tiles. Their availability, usage policies, rate limits and service terms apply. For production deployment or high-volume usage, evaluate provider policies and consider hosting or subscribing to suitable services.

The frontend also loads Leaflet, Chart.js and Three.js from public CDNs.

## Roadmap

Potential future development areas include:
- Integrating authorized live traffic feeds or camera-based vehicle detection.
- Replacing simulated counts with validated real-world traffic data.
- Adding historical storage, analytics and configurable reporting.
- Connecting signal-control workflows to approved traffic-controller hardware and safety systems.
- Integrating authenticated coordination workflows with authorized traffic agencies.
- Improving route scoring with reliable live congestion information.
- Adding role-based access, audit logs, monitoring and production security controls.

These are proposed enhancements, not claims about existing functionality.

## Contributing

Contributions, issue reports and suggestions are welcome. For substantial changes:
1. Fork the repository.
2. Create a feature branch.
3. Make and test your changes.
4. Submit a pull request with a clear description of the implementation.

## Disclaimer

This repository is an educational and demonstration project. It is not an operational traffic-control system and must not be used to make real-world traffic-signal, emergency-response or public-safety decisions. Any deployment involving live roads, traffic infrastructure or personal data requires appropriate authorization, engineering validation, security review and compliance with applicable regulations.

## License

No license file was present in the repository when this README was prepared. Unless a license is added, the repository should not be assumed to grant permissions for reuse, modification or redistribution.

---

**Developed as a smart-city traffic management project focused on Bengaluru, Karnataka, India.**
