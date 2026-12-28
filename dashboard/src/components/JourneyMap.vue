<template>
  <div class="flex h-full bg-surface-card rounded-lg border border-border-default overflow-hidden relative">
    <!-- Main Content Area -->
    <div class="flex-1 flex flex-col min-w-0">
        <!-- Graph Area -->
        <div class="flex-1 relative min-h-0" :class="bottomPanel ? 'h-1/2' : 'h-full'">
            <!-- Header with 3D/2D toggle -->
            <div class="absolute top-4 left-4 z-10 flex items-center gap-3">
                <div class="bg-surface-alt bg-opacity-75 p-2 rounded text-2xs font-mono text-text-muted pointer-events-none">
                    User Flow Map
                </div>
                <div class="flex rounded border border-border-input overflow-hidden">
                    <button
                        @click="graphMode = '2d'"
                        :class="['text-xs px-2 py-1 transition-colors', graphMode === '2d' ? 'bg-primary text-on-primary' : 'bg-surface-raised hover:bg-surface-hover text-text-secondary']"
                        v-tooltip="'Flat 2D network graph'"
                    >
                        2D
                    </button>
                    <button
                        @click="graphMode = '3d'"
                        :class="['text-xs px-2 py-1 transition-colors', graphMode === '3d' ? 'bg-primary text-on-primary' : 'bg-surface-raised hover:bg-surface-hover text-text-secondary']"
                        v-tooltip="'Interactive 3D force-directed graph'"
                    >
                        3D
                    </button>
                </div>
            </div>

            <!-- Bottom panel toggle buttons -->
            <div class="absolute top-4 right-4 z-10 flex items-center gap-1">
                <button
                    @click="bottomPanel = bottomPanel === 'sankey' ? null : 'sankey'"
                    :class="['px-2 py-1 text-xs rounded transition-colors border', bottomPanel === 'sankey' ? 'bg-primary text-on-primary border-primary' : 'bg-surface-alt bg-opacity-90 text-text-muted hover:text-text-primary border-border-default']"
                    v-tooltip="'Show flow diagram'"
                >
                    Sankey
                </button>
                <button
                    @click="bottomPanel = bottomPanel === 'table' ? null : 'table'"
                    :class="['px-2 py-1 text-xs rounded transition-colors border', bottomPanel === 'table' ? 'bg-primary text-on-primary border-primary' : 'bg-surface-alt bg-opacity-90 text-text-muted hover:text-text-primary border-border-default']"
                    v-tooltip="'Show sortable table'"
                >
                    Table
                </button>
            </div>

            <!-- 3D Controls hint -->
            <div v-if="graphMode === '3d' && ready" class="absolute bottom-4 left-4 z-10 bg-surface-alt bg-opacity-75 p-2 rounded text-2xs text-text-faint pointer-events-none">
                Drag to rotate &bull; Scroll to zoom &bull; Right-drag to pan
            </div>

            <!-- 2D Graph (v-network-graph) -->
            <div v-if="graphMode === '2d'" :class="['w-full h-full transition-opacity duration-300', ready ? 'opacity-100' : 'opacity-0']">
                <v-network-graph
                  :key="resolvedTheme"
                  ref="graph2D"
                  :nodes="graphNodes"
                  :edges="graphEdges"
                  :layouts="layouts"
                  :configs="configs2D"
                  :event-handlers="eventHandlers2D"
                >
                  <!-- Custom node label: path name + session count badge -->
                  <template #override-node-label="{ nodeId, scale, text, x, y, config, textAnchor, dominantBaseline }">
                    <text
                      :x="x"
                      :y="y"
                      :font-size="config.fontSize * scale"
                      :text-anchor="textAnchor"
                      :dominant-baseline="dominantBaseline"
                      :fill="config.color"
                      font-family="ui-monospace, monospace"
                    >{{ text }}</text>
                    <!-- Session count badge below the label -->
                    <g v-if="nodeSessionCounts[nodeId] != null">
                      <rect
                        :x="x - 14 * scale"
                        :y="y + config.fontSize * scale * 0.6"
                        :width="28 * scale"
                        :height="12 * scale"
                        :rx="6 * scale"
                        fill="var(--color-chart-1)"
                        opacity="0.9"
                      />
                      <text
                        :x="x"
                        :y="y + config.fontSize * scale * 0.6 + 9 * scale"
                        :font-size="7 * scale"
                        text-anchor="middle"
                        fill="var(--color-on-primary)"
                        font-weight="bold"
                        font-family="ui-sans-serif, system-ui, sans-serif"
                      >{{ formatCount(nodeSessionCounts[nodeId] ?? 0) }}</text>
                    </g>
                  </template>

                  <!-- Custom edge label: count + percentage -->
                  <template #edge-label="{ edgeId, edge, config, area, scale }">
                    <text
                      v-if="edge.label"
                      :x="(area.source.above.x + area.target.above.x) / 2"
                      :y="(area.source.above.y + area.target.above.y) / 2"
                      :font-size="config.fontSize * scale"
                      text-anchor="middle"
                      dominant-baseline="central"
                      :fill="config.color"
                      font-family="ui-sans-serif, system-ui, sans-serif"
                    >{{ edge.label }} ({{ edgePercentages[edgeId] ?? '0' }}%)</text>
                  </template>
                </v-network-graph>
            </div>

            <!-- 3D Graph container -->
            <div v-if="graphMode === '3d'" ref="graphContainer3D" class="w-full h-full"></div>
        </div>

        <!-- Bottom Panel (Sankey or Table) -->
        <Transition
            enter-active-class="transition-all duration-200 ease-out"
            enter-from-class="max-h-0 opacity-0"
            enter-to-class="max-h-[50%] opacity-100"
            leave-active-class="transition-all duration-150 ease-in"
            leave-from-class="max-h-[50%] opacity-100"
            leave-to-class="max-h-0 opacity-0"
        >
            <div v-if="bottomPanel" class="h-1/2 border-t border-border-default bg-surface-card overflow-hidden flex flex-col">
                <!-- Sankey Diagram -->
                <div v-if="bottomPanel === 'sankey'" class="flex-1 p-3 sm:p-4 overflow-auto">
                    <div v-if="ready && sankeyData.length > 0" class="space-y-1">
                        <div v-for="(flow, idx) in sankeyData" :key="idx" class="flex items-center gap-2 group">
                            <div class="flex-1 flex items-center gap-2 min-w-0">
                                <div class="text-xs text-text-muted font-mono truncate w-32 text-right" v-tooltip="flow.source">
                                    {{ formatPath(flow.source) }}
                                </div>
                                <div class="flex-1 h-6 bg-surface-alt rounded overflow-hidden relative">
                                    <div
                                        class="h-full bg-primary/70 transition-all duration-300"
                                        :style="{ width: `${flow.percentage}%` }"
                                    ></div>
                                    <div class="absolute inset-0 flex items-center justify-center">
                                        <span class="text-2xs text-on-primary font-bold">{{ flow.value }}</span>
                                    </div>
                                </div>
                                <div class="text-xs text-text-muted font-mono truncate w-32" v-tooltip="flow.target">
                                    {{ formatPath(flow.target) }}
                                </div>
                            </div>
                            <button
                                @click="selectSankeyFlow(flow)"
                                class="opacity-0 group-hover:opacity-100 text-text-faint hover:text-primary-text text-xs transition-opacity"
                            >
                                Details
                            </button>
                        </div>
                    </div>
                    <div v-else-if="ready" class="flex items-center justify-center h-full text-text-faint text-sm">
                        No flow data available
                    </div>
                </div>

                <!-- Table View -->
                <div v-if="bottomPanel === 'table'" class="flex-1 overflow-auto">
                    <table v-if="ready && tableData.length > 0" class="w-full text-xs">
                        <thead class="bg-surface-alt/50 sticky top-0">
                            <tr>
                                <th class="text-label text-left p-3 cursor-pointer hover:text-text-secondary" @click="sortTable('source')">
                                    From {{ sortField === 'source' ? (sortAsc ? '↑' : '↓') : '' }}
                                </th>
                                <th class="text-label text-left p-3 cursor-pointer hover:text-text-secondary" @click="sortTable('target')">
                                    To {{ sortField === 'target' ? (sortAsc ? '↑' : '↓') : '' }}
                                </th>
                                <th class="text-label text-right p-3 cursor-pointer hover:text-text-secondary" @click="sortTable('value')">
                                    Transitions {{ sortField === 'value' ? (sortAsc ? '↑' : '↓') : '' }}
                                </th>
                                <th class="text-label text-right p-3">
                                    % of Total
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr
                                v-for="(row, idx) in sortedTableData"
                                :key="idx"
                                class="border-t border-border-default hover:bg-surface-hover cursor-pointer transition-colors"
                                @click="selectTableRow(row)"
                            >
                                <td class="p-3 font-mono text-text-secondary">{{ formatPath(row.source) }}</td>
                                <td class="p-3 font-mono text-text-secondary">{{ formatPath(row.target) }}</td>
                                <td class="p-3 text-right text-primary-text font-bold">{{ row.value }}</td>
                                <td class="p-3 text-right text-text-faint">{{ row.percentage.toFixed(1) }}%</td>
                            </tr>
                        </tbody>
                    </table>
                    <div v-else-if="ready" class="flex items-center justify-center h-full text-text-faint text-sm">
                        No flow data available
                    </div>
                </div>
            </div>
        </Transition>
    </div>

    <!-- Loading Placeholder -->
    <div v-if="!ready" class="absolute inset-0 flex items-center justify-center text-text-faint text-sm italic bg-surface-card">
        {{ loading3D ? 'Loading 3D engine...' : 'Building journey map...' }}
    </div>

    <!-- Detail Sidebar -->
    <Transition
        enter-active-class="transition duration-300 ease-out"
        enter-from-class="translate-x-full"
        enter-to-class="translate-x-0"
        leave-active-class="transition duration-200 ease-in"
        leave-from-class="translate-x-0"
        leave-to-class="translate-x-full"
    >
        <div v-if="selectedItem" class="w-80 flex-shrink-0 bg-surface-alt border-l border-border-default p-6 shadow-2xl z-20 overflow-y-auto">
            <div class="flex justify-between items-start mb-6">
                <h3 class="text-lg font-bold text-text-primary">Details</h3>
                <button @click="closeSidebar" class="p-1 rounded text-text-faint hover:text-text-primary hover:bg-surface-hover transition-colors">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                </button>
            </div>

            <div v-if="selectedItem.type === 'node'" class="space-y-4">
                <div>
                    <label class="text-label">Page URL</label>
                    <div class="text-primary-text font-mono text-sm break-all mt-1 bg-surface-card p-3 rounded border border-border-default shadow-inner">
                        {{ selectedItem.data.name }}
                    </div>
                </div>
                <div v-if="selectedItem.data.sessionCount != null" class="bg-accent-bg border border-primary rounded-xl p-6 text-center shadow-lg">
                    <div class="text-4xl font-semibold font-mono text-text-primary">{{ selectedItem.data.sessionCount }}</div>
                    <div class="text-2xs text-primary-text font-medium font-mono mt-2">Sessions</div>
                </div>
                <div v-if="selectedItem.data.incomingCount != null || selectedItem.data.outgoingCount != null" class="grid grid-cols-2 gap-3">
                    <div class="bg-surface-card p-3 rounded border border-border-default text-center">
                        <div class="text-lg font-bold text-text-primary">{{ selectedItem.data.incomingCount ?? 0 }}</div>
                        <div class="text-label">Incoming</div>
                    </div>
                    <div class="bg-surface-card p-3 rounded border border-border-default text-center">
                        <div class="text-lg font-bold text-text-primary">{{ selectedItem.data.outgoingCount ?? 0 }}</div>
                        <div class="text-label">Outgoing</div>
                    </div>
                </div>
                <div class="pt-4 border-t border-border-subtle">
                    <p class="text-xs text-text-muted leading-relaxed italic">User journeys starting from or passing through this page.</p>
                </div>
            </div>

            <div v-if="selectedItem.type === 'edge' || selectedItem.type === 'link'" class="space-y-6">
                <div>
                    <label class="text-label">Navigation Path</label>
                    <div class="mt-2 space-y-2">
                        <div class="bg-surface-card p-3 rounded text-xs border border-border-default shadow-inner">
                            <span class="text-text-muted block mb-1 font-mono text-2xs">From</span>
                            <span class="text-text-secondary font-mono break-all">{{ formatPath(selectedItem.data.source) }}</span>
                        </div>
                        <div class="flex justify-center text-primary">↓</div>
                        <div class="bg-surface-card p-3 rounded text-xs border border-border-default shadow-inner">
                            <span class="text-text-muted block mb-1 font-mono text-2xs">To</span>
                            <span class="text-text-secondary font-mono break-all">{{ formatPath(selectedItem.data.target) }}</span>
                        </div>
                    </div>
                </div>

                <div class="bg-accent-bg border border-primary rounded-xl p-6 text-center shadow-lg">
                    <div class="text-4xl font-semibold font-mono text-text-primary">{{ selectedItem.data.label || selectedItem.data.value }}</div>
                    <div class="text-2xs text-primary-text font-medium font-mono mt-2">Transitions</div>
                    <div v-if="selectedItem.data.percentage" class="text-sm text-primary-text font-bold mt-1">{{ selectedItem.data.percentage }}% of outgoing</div>
                </div>
            </div>
        </div>
    </Transition>
  </div>
</template>

<script lang="ts" setup>
import { ref, shallowRef, computed, watch, onUnmounted, nextTick } from 'vue';
import type { FlowData } from '../api';
import * as vNG from "v-network-graph";
import { VNetworkGraph } from "v-network-graph";
import "v-network-graph/lib/style.css";
import { useTheme } from '../composables/useTheme';

const { resolvedTheme } = useTheme();

const props = defineProps<{
  data: FlowData
}>();

// Graph mode (2D or 3D) - 2D is default
type GraphMode = '2d' | '3d';
const graphMode = ref<GraphMode>('2d');

// Bottom panel (sankey, table, or null for hidden) - sankey is default
type BottomPanel = 'sankey' | 'table' | null;
const bottomPanel = ref<BottomPanel>('sankey');

// Legacy computed for backward compatibility
const is3D = computed(() => graphMode.value === '3d');

// Lazy-loaded 3D constructor
const ForceGraph3DConstructor = shallowRef<any>(null);
const loading3D = ref(false);

// Refs
const graph2D = ref<vNG.VNetworkGraphInstance | null>(null);
const graphContainer3D = ref<HTMLDivElement | null>(null);
const ready = ref(false);
const selectedItem = ref<{ type: 'node' | 'edge' | 'link'; data: any } | null>(null);

// 2D state
const selectedNodeId = ref<string | null>(null);
const selectedEdgeId = ref<string | null>(null);

// 3D state
let graph3DInstance: any = null;
let resizeObserver3D: ResizeObserver | null = null;

// Table state
const sortField = ref<'source' | 'target' | 'value'>('value');
const sortAsc = ref(false);

// ==================== SHARED ====================

function closeSidebar() {
    selectedItem.value = null;
    selectedNodeId.value = null;
    selectedEdgeId.value = null;
}

function extractPath(url: string): string {
    if (!url) return '/';
    try {
        const urlObj = new URL(url);
        return urlObj.pathname || '/';
    } catch {
        // If not a valid URL, try to extract path pattern
        return url.replace(/^https?:\/\/[^/]+/i, '') || '/';
    }
}

function formatPath(url: string) {
    return extractPath(url);
}

// ==================== SANKEY & TABLE DATA ====================

interface FlowRow {
    source: string;
    target: string;
    value: number;
    percentage: number;
}

const tableData = computed<FlowRow[]>(() => {
    if (props.data.links.length === 0) return [];
    const total = props.data.links.reduce((sum, l) => sum + l.value, 0);
    return props.data.links.map(l => ({
        source: l.source,
        target: l.target,
        value: l.value,
        percentage: total > 0 ? (l.value / total) * 100 : 0
    }));
});

const sortedTableData = computed(() => {
    const data = [...tableData.value];
    data.sort((a, b) => {
        let cmp = 0;
        cmp = sortField.value === 'value' ? a.value - b.value : formatPath(a[sortField.value]).localeCompare(formatPath(b[sortField.value]));
        return sortAsc.value ? cmp : -cmp;
    });
    return data;
});

const sankeyData = computed<FlowRow[]>(() => {
    // Sort by value descending for Sankey view
    return [...tableData.value].sort((a, b) => b.value - a.value);
});

function sortTable(field: 'source' | 'target' | 'value') {
    if (sortField.value === field) {
        sortAsc.value = !sortAsc.value;
    } else {
        sortField.value = field;
        sortAsc.value = field !== 'value'; // Default desc for value, asc for text
    }
}

function selectSankeyFlow(flow: FlowRow) {
    const outTotal = nodeOutgoingCounts.value[flow.source] || 0;
    const pct = outTotal > 0 ? Math.round((flow.value / outTotal) * 100) : 0;
    selectedItem.value = {
        type: 'link',
        data: {
            source: flow.source,
            target: flow.target,
            value: flow.value,
            percentage: pct.toString()
        }
    };
}

function selectTableRow(row: FlowRow) {
    const outTotal = nodeOutgoingCounts.value[row.source] || 0;
    const pct = outTotal > 0 ? Math.round((row.value / outTotal) * 100) : 0;
    selectedItem.value = {
        type: 'link',
        data: {
            source: row.source,
            target: row.target,
            value: row.value,
            percentage: pct.toString()
        }
    };
}

// ==================== NODE & EDGE METRICS ====================

/** Per-node session counts: total transitions involving each node (incoming + outgoing). */
const nodeSessionCounts = computed<Record<string, number>>(() => {
    const incoming: Record<string, number> = {};
    const outgoing: Record<string, number> = {};
    props.data.links.forEach(l => {
        incoming[l.target] = (incoming[l.target] || 0) + l.value;
        outgoing[l.source] = (outgoing[l.source] || 0) + l.value;
    });
    const counts: Record<string, number> = {};
    props.data.nodes.forEach(n => {
        // Use max(incoming, outgoing) to approximate sessions through this page
        // without double-counting the same session on both sides of a transition
        counts[n.id] = Math.max(incoming[n.id] || 0, outgoing[n.id] || 0);
    });
    return counts;
});

/** Per-node incoming transition totals. */
const nodeIncomingCounts = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = {};
    props.data.links.forEach(l => {
        counts[l.target] = (counts[l.target] || 0) + l.value;
    });
    return counts;
});

/** Per-node outgoing transition totals. */
const nodeOutgoingCounts = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = {};
    props.data.links.forEach(l => {
        counts[l.source] = (counts[l.source] || 0) + l.value;
    });
    return counts;
});

/** Per-edge percentage: transition value as % of total outgoing from source node. */
const edgePercentages = computed<Record<string, string>>(() => {
    const result: Record<string, string> = {};
    const outgoing = nodeOutgoingCounts.value;
    props.data.links.forEach((l, i) => {
        const total = outgoing[l.source] || 0;
        const pct = total > 0 ? (l.value / total) * 100 : 0;
        result[`e${i}`] = pct < 1 && pct > 0 ? '<1' : Math.round(pct).toString();
    });
    return result;
});

/** Format large counts compactly (e.g. 1200 -> "1.2k"). */
function formatCount(n: number): string {
    if (n >= 10000) return `${(n / 1000).toFixed(0)}k`;
    if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
    return n.toString();
}

// ==================== 2D GRAPH (v-network-graph) ====================

const graphNodes = computed(() => {
    const nodes: Record<string, { name: string; label: string; sessionCount: number }> = {};
    props.data.nodes.forEach((n) => {
        const path = extractPath(n.name);
        nodes[n.id] = {
            name: n.name,
            label: path,
            sessionCount: nodeSessionCounts.value[n.id] || 0
        };
    });
    return nodes;
});

const graphEdges = computed(() => {
    const edges: Record<string, { source: string; target: string; label: string }> = {};
    props.data.links.forEach((l, i) => {
        edges[`e${i}`] = { source: l.source, target: l.target, label: l.value.toString() };
    });
    return edges;
});

const layouts = computed(() => { // eslint-disable-line sonarjs/cognitive-complexity
    const nodes: any = {};
    const depthMap: Record<number, string[]> = {};

    // Build edge list for crossing detection
    const edges: Array<{ source: string; target: string }> = props.data.links.map(l => ({
        source: l.source,
        target: l.target
    }));

    // Build adjacency lists
    const outgoing: Record<string, string[]> = {};
    const incoming: Record<string, string[]> = {};
    props.data.links.forEach(l => {
        if (!outgoing[l.source]) outgoing[l.source] = [];
        if (!incoming[l.target]) incoming[l.target] = [];
        outgoing[l.source]!.push(l.target);
        incoming[l.target]!.push(l.source);
    });

    // BFS layering: assign layers by shortest graph distance from entry nodes
    const nodeDepth: Record<string, number> = {};

    // Find entry nodes: nodes with no incoming edges
    const hasIncoming = new Set<string>();
    props.data.links.forEach(l => hasIncoming.add(l.target));

    let entryNodes = props.data.nodes
        .filter(n => !hasIncoming.has(n.id))
        .map(n => n.id);

    // Always include "/" as an entry point — it's a natural root in web analytics
    // even when it has incoming back-navigation edges (login→/, blog→/, etc.)
    const rootNode = props.data.nodes.find(n => extractPath(n.name) === '/');
    if (rootNode && !entryNodes.includes(rootNode.id)) {
        entryNodes.push(rootNode.id);
    }

    // Fallback: if still no entry nodes, use highest out-degree
    if (entryNodes.length === 0) {
        const outCount: Record<string, number> = {};
        props.data.links.forEach(l => {
            outCount[l.source] = (outCount[l.source] || 0) + l.value;
        });
        const sorted = [...props.data.nodes].sort((a, b) => (outCount[b.id] || 0) - (outCount[a.id] || 0));
        if (sorted.length > 0) entryNodes = [sorted[0]!.id];
    }

    // BFS from entry nodes to assign layers
    const visited = new Set<string>();
    const queue: Array<{ id: string; depth: number }> = [];

    entryNodes.forEach(id => {
        nodeDepth[id] = 0;
        visited.add(id);
        queue.push({ id, depth: 0 });
    });

    while (queue.length > 0) {
        const { id, depth } = queue.shift()!;
        for (const targetId of (outgoing[id] || [])) {
            if (!visited.has(targetId)) {
                visited.add(targetId);
                nodeDepth[targetId] = depth + 1;
                queue.push({ id: targetId, depth: depth + 1 });
            }
        }
    }

    // Handle disconnected components: BFS from best root in each
    let unresolved = props.data.nodes.filter(n => !visited.has(n.id));
    while (unresolved.length > 0) {
        const componentRoot = [...unresolved].sort((a, b) =>
            ((outgoing[b.id] || []).length) - ((outgoing[a.id] || []).length)
        )[0]!;
        nodeDepth[componentRoot.id] = 0;
        visited.add(componentRoot.id);
        const cQueue: Array<{ id: string; depth: number }> = [{ id: componentRoot.id, depth: 0 }];
        while (cQueue.length > 0) {
            const { id, depth } = cQueue.shift()!;
            for (const targetId of (outgoing[id] || [])) {
                if (!visited.has(targetId)) {
                    visited.add(targetId);
                    nodeDepth[targetId] = depth + 1;
                    cQueue.push({ id: targetId, depth: depth + 1 });
                }
            }
        }
        unresolved = props.data.nodes.filter(n => !visited.has(n.id));
    }

    // Build depth map
    props.data.nodes.forEach(n => {
        const depth = nodeDepth[n.id] ?? 0;
        if (!depthMap[depth]) depthMap[depth] = [];
        depthMap[depth]!.push(n.id);
    });

    const xStep = 400;
    const padding = 100;

    // Sort depths to process layers in order
    const depths = Object.keys(depthMap).map(Number).sort((a, b) => a - b);

    // Node positions (y values are indices initially, converted to pixels later)
    const nodeOrder: Record<string, number> = {};

    // Initialize order within each layer
    depths.forEach((depth) => {
        const ids = depthMap[depth]!;
        ids.forEach((id, index) => {
            nodeOrder[id] = index;
        });
    });

    // Count crossings between two adjacent layers
    function countCrossings(layer1Ids: string[], layer2Ids: string[]): number {
        let crossings = 0;
        const relevantEdges = edges.filter(e =>
            layer1Ids.includes(e.source) && layer2Ids.includes(e.target)
        );

        for (let i = 0; i < relevantEdges.length; i++) {
            for (let j = i + 1; j < relevantEdges.length; j++) {
                const e1 = relevantEdges[i]!;
                const e2 = relevantEdges[j]!;
                const s1 = nodeOrder[e1.source] ?? 0;
                const t1 = nodeOrder[e1.target] ?? 0;
                const s2 = nodeOrder[e2.source] ?? 0;
                const t2 = nodeOrder[e2.target] ?? 0;
                // Edges cross if one goes "over" the other
                if ((s1 < s2 && t1 > t2) || (s1 > s2 && t1 < t2)) {
                    crossings++;
                }
            }
        }
        return crossings;
    }

    // Count total crossings
    function totalCrossings(): number {
        let total = 0;
        for (let i = 0; i < depths.length - 1; i++) {
            const d1 = depths[i];
            const d2 = depths[i + 1];
            if (d1 === undefined || d2 === undefined) continue;
            const layer1 = depthMap[d1]!;
            const layer2 = depthMap[d2]!;
            total += countCrossings(layer1, layer2);
        }
        return total;
    }

    // Median heuristic: position based on median of connected nodes
    function medianValue(positions: number[]): number {
        if (positions.length === 0) return 0;
        const sorted = [...positions].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        if (sorted.length % 2 === 0) {
            return (sorted[mid - 1]! + sorted[mid]!) / 2;
        }
        return sorted[mid]!;
    }

    // Optimize layer ordering using median + adjacent swap
    for (let iteration = 0; iteration < 8; iteration++) {
        // Forward sweep
        for (let i = 1; i < depths.length; i++) {
            const depthKey = depths[i];
            const prevDepthKey = depths[i - 1];
            if (depthKey === undefined || prevDepthKey === undefined) continue;
            const layerIds = depthMap[depthKey]!;
            const prevLayerIds = depthMap[prevDepthKey]!;

            // Calculate median position for each node based on incoming edges
            const medians: Record<string, number> = {};
            layerIds.forEach((id: string) => {
                const connectedOrders = (incoming[id] || [])
                    .filter((srcId: string) => prevLayerIds.includes(srcId))
                    .map((srcId: string) => nodeOrder[srcId] ?? 0);
                medians[id] = connectedOrders.length > 0 ? medianValue(connectedOrders) : nodeOrder[id] ?? 0;
            });

            // Sort by median
            layerIds.sort((a: string, b: string) => (medians[a] ?? 0) - (medians[b] ?? 0));
            layerIds.forEach((id: string, idx: number) => { nodeOrder[id] = idx; });
        }

        // Backward sweep
        for (let i = depths.length - 2; i >= 0; i--) {
            const depthKey = depths[i];
            const nextDepthKey = depths[i + 1];
            if (depthKey === undefined || nextDepthKey === undefined) continue;
            const layerIds = depthMap[depthKey]!;
            const nextLayerIds = depthMap[nextDepthKey]!;

            const medians: Record<string, number> = {};
            layerIds.forEach((id: string) => {
                const connectedOrders = (outgoing[id] || [])
                    .filter((tgtId: string) => nextLayerIds.includes(tgtId))
                    .map((tgtId: string) => nodeOrder[tgtId] ?? 0);
                medians[id] = connectedOrders.length > 0 ? medianValue(connectedOrders) : nodeOrder[id] ?? 0;
            });

            layerIds.sort((a: string, b: string) => (medians[a] ?? 0) - (medians[b] ?? 0));
            layerIds.forEach((id: string, idx: number) => { nodeOrder[id] = idx; });
        }

        // Adjacent swap improvement: try swapping adjacent nodes if it reduces crossings
        for (const depthKey of depths) {
            if (depthKey === undefined) continue;
            const layerIds = depthMap[depthKey]!;
            let improved = true;
            while (improved) {
                improved = false;
                for (let j = 0; j < layerIds.length - 1; j++) {
                    const before = totalCrossings();
                    // Swap adjacent nodes
                    [layerIds[j], layerIds[j + 1]] = [layerIds[j + 1]!, layerIds[j]!];
                    layerIds.forEach((id: string, idx: number) => { nodeOrder[id] = idx; });
                    const after = totalCrossings();

                    if (after < before) {
                        improved = true; // Keep the swap
                    } else {
                        // Revert
                        [layerIds[j], layerIds[j + 1]] = [layerIds[j + 1]!, layerIds[j]!];
                        layerIds.forEach((id: string, idx: number) => { nodeOrder[id] = idx; });
                    }
                }
            }
        }
    }

    // Now assign actual y positions with variable spacing
    // Nodes with edges to/from similar positions should be closer
    const nodePositions: Record<string, { x: number; y: number }> = {};

    depths.forEach((depth, layerIndex) => {
        const layerIds = depthMap[depth]!;
        const x = padding + (layerIndex * xStep);

        if (layerIds.length === 1) {
            // Single node in this layer: align with connected parent nodes if possible
            const id = layerIds[0]!;
            const connectedYs: number[] = [];
            (incoming[id] || []).forEach(srcId => {
                if (nodePositions[srcId]) connectedYs.push(nodePositions[srcId].y);
            });
            if (connectedYs.length > 0) {
                const parentY = connectedYs.reduce((a, b) => a + b, 0) / connectedYs.length;
                nodePositions[id] = { x, y: parentY };
            } else {
                nodePositions[id] = { x, y: padding + 300 };
            }
            return;
        }

        // Calculate ideal y positions based on connected nodes
        const idealY: Record<string, number> = {};
        layerIds.forEach(id => {
            const connectedYs: number[] = [];
            (incoming[id] || []).forEach(srcId => {
                if (nodePositions[srcId]) connectedYs.push(nodePositions[srcId].y);
            });
            (outgoing[id] || []).forEach(tgtId => {
                if (nodePositions[tgtId]) connectedYs.push(nodePositions[tgtId].y);
            });
            if (connectedYs.length > 0) {
                idealY[id] = connectedYs.reduce((a, b) => a + b, 0) / connectedYs.length;
            }
        });

        // Sort by order (from crossing minimization) but adjust spacing
        const sortedIds = [...layerIds].sort((a, b) => (nodeOrder[a] ?? 0) - (nodeOrder[b] ?? 0));

        // Adaptive spacing: scale based on densest layer to use vertical space well
        const maxNodesInAnyLayer = Math.max(...depths.map(d => depthMap[d]!.length));
        const minSpacing = Math.max(80, Math.min(200, 1600 / maxNodesInAnyLayer));
        const baseY = padding + 50;

        // First pass: assign based on order with minimum spacing
        sortedIds.forEach((id, index) => {
            nodePositions[id] = { x, y: baseY + (index * minSpacing) };
        });

        // Second pass: adjust positions toward ideal while maintaining order and min spacing
        for (let pass = 0; pass < 3; pass++) {
            for (let i = 0; i < sortedIds.length; i++) {
                const id = sortedIds[i]!;
                if (idealY[id] === undefined) continue;

                const target = idealY[id]!;
                const current = nodePositions[id]!.y;

                // Calculate bounds based on neighbors
                const minY = i > 0 ? nodePositions[sortedIds[i-1]!]!.y + minSpacing : baseY;
                const maxY = i < sortedIds.length - 1 ? nodePositions[sortedIds[i+1]!]!.y - minSpacing : baseY + (sortedIds.length * minSpacing * 2);

                // Move toward target within bounds
                const newY = Math.max(minY, Math.min(maxY, current + (target - current) * 0.5));
                nodePositions[id] = { x, y: newY };
            }
        }
    });

    // Copy final positions to output
    Object.entries(nodePositions).forEach(([id, pos]) => {
        nodes[id] = pos;
    });

    return { nodes };
});

const eventHandlers2D: vNG.EventHandlers = {
  "node:click": ({ node }) => {
    selectedNodeId.value = node || null;
    selectedEdgeId.value = null;
    if (node && graphNodes.value[node]) {
        const n = graphNodes.value[node];
        selectedItem.value = {
            type: 'node',
            data: {
                name: n.name,
                sessionCount: nodeSessionCounts.value[node] || 0,
                incomingCount: nodeIncomingCounts.value[node] || 0,
                outgoingCount: nodeOutgoingCounts.value[node] || 0
            }
        };
    }
  },
  "edge:click": ({ edge }) => {
    selectedEdgeId.value = edge || null;
    selectedNodeId.value = null;
    if (edge && graphEdges.value[edge]) {
        const e = graphEdges.value[edge];
        selectedItem.value = {
            type: 'edge',
            data: {
                ...e,
                percentage: edgePercentages.value[edge] || '0'
            }
        };
    }
  },
};

function cssColor(varName: string, fallback: string): string {
  return globalThis.getComputedStyle(document.documentElement).getPropertyValue(varName).trim() || fallback;
}

const configs2D = vNG.defineConfigs({
  view: {
    autoPanAndZoomOnNodes: false,
    panEnabled: true,
    zoomEnabled: true,
  },
  node: {
    selectable: true,
    normal: {
      color: (node: any) => selectedNodeId.value === node.id ? cssColor('--color-primary', '#3bff9e') : cssColor('--color-chart-1', '#1fae6b'),
      radius: (node: any) => {
        const count = node.sessionCount || 0;
        return Math.max(8, Math.min(18, 8 + Math.sqrt(count) * 0.5));
      },
      strokeWidth: 2,
      strokeColor: () => cssColor('--color-border-default', '#26323b'),
    },
    label: {
      text: 'label',
      visible: true,
      color: () => cssColor('--color-text-primary', '#ffffff'),
      fontSize: 8,
      margin: 6,
    },
  },
  edge: {
    selectable: true,
    normal: {
      color: (edge: any) => selectedEdgeId.value === edge.id ? cssColor('--color-primary', '#3bff9e') : cssColor('--color-text-faint', '#8b96a6'),
      width: (edge: any) => Math.max(0.5, Math.min(3, Number.parseInt(edge.label) / 20)),
    },
    label: {
      visible: true,
      color: () => cssColor('--color-text-muted', '#9ca3af'),
      fontSize: 7,
    },
    gap: 12,
    type: "curve",
    margin: 2,
    marker: {
      target: {
        type: "arrow",
        width: 1.2,
        height: 1.2,
      },
    },
  },
});

function init2DGraph() {
    if (!props.data || props.data.nodes.length === 0) return;

    nextTick(() => {
        setTimeout(() => {
            if (graph2D.value) {
                graph2D.value.fitToContents({ margin: 80 });
                if (!is3D.value) ready.value = true;
            }
        }, 100);
    });
}

// ==================== 3D GRAPH (3d-force-graph) ====================

interface GraphNode3D {
    id: string;
    name: string;
    label: string;
    connections: number;
    sessionCount: number;
    x?: number;
    y?: number;
    z?: number;
}

interface GraphLink3D {
    source: string | GraphNode3D;
    target: string | GraphNode3D;
    value: number;
    percentage: string;
}

function buildGraphData3D() {
    const nodes: GraphNode3D[] = [];
    const links: GraphLink3D[] = [];
    const connectionCount: Record<string, number> = {};

    props.data.links.forEach(l => {
        connectionCount[l.source] = (connectionCount[l.source] || 0) + l.value;
        connectionCount[l.target] = (connectionCount[l.target] || 0) + l.value;
    });

    const sessionsMap = nodeSessionCounts.value;
    const outgoingMap = nodeOutgoingCounts.value;

    props.data.nodes.forEach(n => {
        const path = extractPath(n.name);
        nodes.push({
            id: n.id,
            name: n.name,
            label: path,
            connections: connectionCount[n.id] || 1,
            sessionCount: sessionsMap[n.id] || 0
        });
    });

    props.data.links.forEach(l => {
        const total = outgoingMap[l.source] || 0;
        const pct = total > 0 ? (l.value / total) * 100 : 0;
        links.push({
            source: l.source,
            target: l.target,
            value: l.value,
            percentage: pct < 1 && pct > 0 ? '<1' : Math.round(pct).toString()
        });
    });

    return { nodes, links };
}

function init3DGraph() {
    if (!ForceGraph3DConstructor.value || !graphContainer3D.value || !props.data || props.data.nodes.length === 0) {
        return;
    }

    // Clear existing instance
    // Note: 3d-force-graph uses _destructor internally; no public cleanup API exists
    // We clear the container to ensure DOM cleanup and call _destructor if available
    if (graph3DInstance) {
        try {
            // Stop any running animations/simulations
            graph3DInstance.pauseAnimation?.();
            // Call internal destructor if available
            if (typeof graph3DInstance._destructor === 'function') {
                graph3DInstance._destructor();
            }
        } catch {
            // Cleanup errors are expected during re-render
        }
        graph3DInstance = null;
    }
    // Clear container DOM
    if (graphContainer3D.value) {
        graphContainer3D.value.innerHTML = '';
    }

    const { nodes, links } = buildGraphData3D();
    const maxConnections = Math.max(...nodes.map(n => n.connections), 1);

    graph3DInstance = new ForceGraph3DConstructor.value(graphContainer3D.value)
        .graphData({ nodes, links })
        .backgroundColor(globalThis.getComputedStyle(document.documentElement).getPropertyValue('--color-surface-card').trim() || '#10151b')
        .nodeLabel((node: any) => {
            // Escape HTML to prevent XSS
            const escaped = String(node.label || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
            const s = globalThis.getComputedStyle(document.documentElement);
            const bg = s.getPropertyValue('--color-surface-alt').trim() || '#0b0f13';
            const border = s.getPropertyValue('--color-border-default').trim() || '#26323b';
            const text = s.getPropertyValue('--color-text-secondary').trim() || '#b4bec7';
            const sessions = node.sessionCount || 0;
            return `<div style="background: ${bg}; padding: 8px 12px; border-radius: 6px; border: 1px solid ${border}; font-size: 12px; color: ${text};">
                <div style="font-family: monospace;">${escaped}</div>
                <div style="margin-top: 4px; font-size: 10px; color: var(--color-primary-text); font-weight: bold;">${sessions} session${sessions === 1 ? '' : 's'}</div>
            </div>`;
        })
        .nodeColor((node: any) => {
            const intensity = Math.min(1, (node.connections / maxConnections) * 2);
            const r = Math.round(99 + (129 - 99) * intensity);
            const g = Math.round(102 + (140 - 102) * intensity);
            const b = Math.round(241 + (248 - 241) * intensity);
            return `rgb(${r}, ${g}, ${b})`;
        })
        .nodeVal((node: any) => Math.max(2, Math.sqrt(node.connections) * 2))
        .nodeOpacity(0.9)
        .linkColor(() => cssColor('--color-border-input', '#33424b'))
        .linkWidth((link: any) => Math.max(0.5, Math.min(4, link.value / 2)))
        .linkOpacity(0.6)
        .linkDirectionalArrowLength(4)
        .linkDirectionalArrowRelPos(1)
        .linkDirectionalArrowColor(() => cssColor('--color-text-faint', '#8b96a6'))
        .linkCurvature(0.2)
        .linkLabel((link: any) => `${link.value} (${link.percentage}%)`)
        .linkThreeObjectExtend(true)
        .onNodeClick((node: any) => {
            selectedItem.value = {
                type: 'node',
                data: {
                    name: node.label,
                    sessionCount: node.sessionCount || 0,
                    incomingCount: nodeIncomingCounts.value[node.id] || 0,
                    outgoingCount: nodeOutgoingCounts.value[node.id] || 0
                }
            };
            const distance = 120;
            const distRatio = 1 + distance / Math.hypot(node.x, node.y, node.z);
            graph3DInstance.cameraPosition(
                { x: node.x * distRatio, y: node.y * distRatio, z: node.z * distRatio },
                node,
                1000
            );
        })
        .onLinkClick((link: any) => {
            const sourceNode = typeof link.source === 'object' ? link.source : nodes.find(n => n.id === link.source);
            const targetNode = typeof link.target === 'object' ? link.target : nodes.find(n => n.id === link.target);
            selectedItem.value = {
                type: 'link',
                data: {
                    source: sourceNode?.label || link.source,
                    target: targetNode?.label || link.target,
                    value: link.value
                }
            };
        })
        .onBackgroundClick(() => {
            selectedItem.value = null;
        });

    graph3DInstance.d3Force('charge')?.strength(-200);
    graph3DInstance.d3Force('link')?.distance(80);

    // Handle resize - cleanup old observer first
    if (resizeObserver3D) {
        resizeObserver3D.disconnect();
    }
    resizeObserver3D = new ResizeObserver(() => {
        if (graphContainer3D.value && graph3DInstance) {
            graph3DInstance.width(graphContainer3D.value.clientWidth);
            graph3DInstance.height(graphContainer3D.value.clientHeight);
        }
    });
    resizeObserver3D.observe(graphContainer3D.value);

    if (is3D.value) ready.value = true;
}

// ==================== LIFECYCLE ====================

function initGraph() {
    if (graphMode.value === '3d') {
        setTimeout(init3DGraph, 100);
    } else {
        init2DGraph();
    }
}

// Track data identity to avoid unnecessary re-renders
let lastDataId = '';

watch(() => props.data, (newData) => {
    // Create a simple identity based on node/link counts to detect real changes
    const dataId = `${newData.nodes.length}-${newData.links.length}-${newData.links.reduce((s, l) => s + l.value, 0)}`;
    if (dataId === lastDataId && ready.value) {
        // Same data, skip re-init
        return;
    }
    lastDataId = dataId;
    ready.value = false;
    closeSidebar();
    initGraph();
}, { immediate: true });

watch(graphMode, async () => {
    closeSidebar();
    ready.value = false;
    if (graphMode.value === '3d' && !ForceGraph3DConstructor.value) {
        loading3D.value = true;
        const mod = await import('3d-force-graph');
        ForceGraph3DConstructor.value = mod.default;
        loading3D.value = false;
    }
    initGraph();
});

// Re-init 3D graph on theme change so it picks up new CSS variable colors
watch(resolvedTheme, () => {
    if (graphMode.value === '3d' && graph3DInstance) {
        init3DGraph();
    }
});

onUnmounted(() => {
    if (resizeObserver3D) {
        resizeObserver3D.disconnect();
        resizeObserver3D = null;
    }
    if (graph3DInstance) {
        try {
            graph3DInstance.pauseAnimation?.();
            if (typeof graph3DInstance._destructor === 'function') {
                graph3DInstance._destructor();
            }
        } catch {
            // Cleanup errors are expected on unmount
        }
        graph3DInstance = null;
    }
});
</script>
