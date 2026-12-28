import { vi } from 'vitest';
import { config } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { tooltip } from '../directives/tooltip';

// Polyfill localStorage for happy-dom environments where it may be missing or incomplete
if (globalThis.localStorage === undefined || typeof globalThis.localStorage.getItem !== 'function') {
  const store: Record<string, string> = {};
  globalThis.localStorage = {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = String(value); },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { for (const k of Object.keys(store)) delete store[k]; },
    get length() { return Object.keys(store).length; },
    key: (index: number) => Object.keys(store)[index] ?? null,
  } as Storage;
}

// Register the tooltip directive globally for all tests
config.global.directives = { tooltip };

// Mock vue-chartjs to prevent "can't acquire context" warnings in tests
// happy-dom doesn't support canvas context
const createMockChartComponent = (name: string) => defineComponent({
  name,
  props: {
    data: { type: Object, default: () => ({}) },
    options: { type: Object, default: () => ({}) }
  },
  setup() {
    return () => h('canvas', { 'data-testid': `mock-${name.toLowerCase()}` });
  }
});

vi.mock('vue-chartjs', () => ({
  Bar: createMockChartComponent('Bar'),
  Line: createMockChartComponent('Line'),
  Doughnut: createMockChartComponent('Doughnut'),
  Pie: createMockChartComponent('Pie')
}));

// Mock Chart.js registration functions
vi.mock('chart.js', () => ({
  Chart: {
    register: vi.fn()
  },
  Title: {},
  Tooltip: {},
  Legend: {},
  ArcElement: {},
  CategoryScale: {},
  LinearScale: {},
  PointElement: {},
  LineElement: {},
  BarElement: {},
  Filler: {}
}));
