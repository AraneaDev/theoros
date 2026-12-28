---
title: Architecture & Technology
description: System architecture, data flow, and technology stack of the Usage Tracker platform
---

# Architecture & Technology

### System Architecture

The three components talk to each other through a standardized REST API and WebSocket connections:

<ArchitectureFlow />

### Data Flow

1. The **SDK** (`tracker.js`) is loaded on the client's website and automatically starts capturing user interactions
2. Events are buffered and sent in batches to the `/ingest` endpoint, identified by an **API key**
3. The **Server** validates the API key, checks the event structure, and stores events in **PostgreSQL**
4. The **WebSocket Manager** pushes real-time updates to all connected dashboard clients
5. The **Dashboard** displays live statistics, charts, and interactive visualizations

### Technology Stack

| Layer | Technology | Version |
| --- | --- | --- |
| **SDK** | Vanilla JavaScript (no dependencies), Vite build | - |
| **Server** | Fastify, Node.js, TypeScript | Fastify 5, Node 22+ |
| **Database** | PostgreSQL | 15 |
| **Dashboard** | Vue 3, Chart.js, Tailwind CSS, 3d-force-graph | Vue 3.5+ |
| **Deployment** | One Docker container | - |
