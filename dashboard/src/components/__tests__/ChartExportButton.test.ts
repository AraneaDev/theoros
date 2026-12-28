import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ChartExportButton from '../ChartExportButton.vue'

vi.mock('../../composables/useExport', () => ({
  exportChartAsPng: vi.fn(),
}))

import { exportChartAsPng } from '../../composables/useExport'

describe('ChartExportButton', () => {
  it('renders a button with download icon', () => {
    const wrapper = mount(ChartExportButton, {
      props: { chartRef: null, filename: 'test' },
    })
    expect(wrapper.find('button').exists()).toBe(true)
    expect(wrapper.find('svg').exists()).toBe(true)
  })

  it('has correct aria-label', () => {
    const wrapper = mount(ChartExportButton, {
      props: { chartRef: null, filename: 'test' },
    })
    expect(wrapper.find('button').attributes('aria-label')).toBe('Download chart as PNG')
  })

  it('calls exportChartAsPng on click when chartRef has chart property', async () => {
    const mockChartInstance = { toBase64Image: vi.fn() }
    const mockChartRef = { chart: mockChartInstance }
    const wrapper = mount(ChartExportButton, {
      props: { chartRef: mockChartRef, filename: 'my-chart' },
    })

    await wrapper.find('button').trigger('click')

    expect(exportChartAsPng).toHaveBeenCalledWith(mockChartInstance, 'my-chart')
  })

  it('falls back to chartRef directly if no chart property', async () => {
    const mockChartRef = { toBase64Image: vi.fn() }
    const wrapper = mount(ChartExportButton, {
      props: { chartRef: mockChartRef, filename: 'test' },
    })

    await wrapper.find('button').trigger('click')

    expect(exportChartAsPng).toHaveBeenCalledWith(mockChartRef, 'test')
  })

  it('does not throw when chartRef is null', async () => {
    const wrapper = mount(ChartExportButton, {
      props: { chartRef: null, filename: 'test' },
    })

    // Should not throw
    await wrapper.find('button').trigger('click')
  })
})
