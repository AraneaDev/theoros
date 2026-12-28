---
title: Architectuur & Technologie
description: Systeemarchitectuur, dataflow en technologiestack van het Usage Tracker platform
---

# Architectuur & Technologie

### Systeemarchitectuur

De drie componenten communiceren via een gestandaardiseerde REST API en WebSocket-verbindingen:

<ArchitectureFlow />

### Dataflow

1. De **SDK** (`tracker.js`) wordt geladen op de website van de klant en begint automatisch gebruikersinteracties vast te leggen
2. Events worden gebufferd en in batches verstuurd naar het `/ingest` endpoint, geidentificeerd door een **API-key**
3. De **Server** valideert de API-key, controleert de event-structuur en slaat de events op in **PostgreSQL**
4. De **WebSocket Manager** stuurt real-time updates naar alle verbonden dashboard-clients
5. Het **Dashboard** toont live statistieken, grafieken en interactieve visualisaties

### Technologiestack

| Laag | Technologie | Versie |
| --- | --- | --- |
| **SDK** | Vanilla JavaScript (geen dependencies), Vite build | - |
| **Server** | Fastify, Node.js, TypeScript | Fastify 5, Node 22+ |
| **Database** | PostgreSQL | 15 |
| **Dashboard** | Vue 3, Chart.js, Tailwind CSS, 3d-force-graph | Vue 3.5+ |
| **Deployment** | Eén Docker-container | - |
