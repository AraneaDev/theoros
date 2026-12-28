import { computed, type Ref, type ComputedRef } from 'vue';
import type { Annotation } from '../api';
import type { AnnotationElement, AnnotationOptions } from 'chartjs-plugin-annotation';
import { formatChartDate } from '../utils/formatters';
import { getChartColors } from '../constants/colors';

/** Annotation category colors, matching the dots in the annotations bar. */
const CATEGORY_COLORS: Record<string, string> = {
  deploy: '#3b82f6',
  campaign: '#22c55e',
  incident: '#ef4444',
  feature: '#a855f7',
  other: '#9ca3af',
};

/** Show or hide an annotation's label; returning true asks the plugin to redraw. */
function toggleLabel(element: AnnotationElement, visible: boolean): boolean {
  if (element.label) (element.label.options as { display: boolean }).display = visible;
  return true;
}

/** Build Chart.js annotation line configs from annotation data and visible chart dates. */
export function useAnnotationLines(
  annotations: Ref<Annotation[] | undefined>,
  chartDates: Ref<string[]>
): ComputedRef<Record<string, AnnotationOptions>> {
  return computed(() => {
    if (!annotations.value?.length) return {};
    const colors = getChartColors();
    const dateSet = new Set(chartDates.value);
    const lines: Record<string, AnnotationOptions> = {};
    annotations.value.forEach((a, i) => {
      const dateStr = formatChartDate(a.timestamp);
      if (!dateSet.has(dateStr)) return;
      const color = (a.category && CATEGORY_COLORS[a.category]) || colors.amber;
      lines[`annotation-${i}`] = {
        type: 'line' as const,
        xMin: dateStr,
        xMax: dateStr,
        borderColor: color,
        borderWidth: 1.5,
        borderDash: [4, 4],
        hitTolerance: 8,
        // Labels only show on hover: drawn permanently they cover each other and the data
        enter: ({ element }) => toggleLabel(element, true),
        leave: ({ element }) => toggleLabel(element, false),
        label: {
          display: false,
          content: a.content,
          position: 'end' as const,
          backgroundColor: colors.tooltipBg,
          borderColor: color,
          borderWidth: 1,
          borderRadius: 4,
          color: colors.tooltipText,
          font: { size: 11 },
          padding: 6,
          z: 10,
        }
      };
    });
    return lines;
  });
}
