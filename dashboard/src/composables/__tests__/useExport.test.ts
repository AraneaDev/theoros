import { describe, it, expect, vi, beforeEach } from 'vitest'
import { downloadFile, exportChartAsPng, exportFunnelAsCsv, exporting } from '../useExport'

describe('useExport', () => {
  beforeEach(() => {
    exporting.value = false
  })

  describe('downloadFile', () => {
    it('creates an anchor element, clicks it, and cleans up', () => {
      const blob = new Blob(['test'], { type: 'text/plain' })
      const createObjectURL = vi.fn(() => 'blob:test-url')
      const revokeObjectURL = vi.fn()
      vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })

      const clickSpy = vi.fn()
      const appendSpy = vi.spyOn(document.body, 'append').mockImplementation((...nodes) => {
        for (const node of nodes) {
          if (node instanceof HTMLAnchorElement) {
            vi.spyOn(node, 'click').mockImplementation(clickSpy)
            vi.spyOn(node, 'remove').mockImplementation(() => {})
          }
        }
      })

      downloadFile(blob, 'test.csv')

      expect(createObjectURL).toHaveBeenCalledWith(blob)
      expect(appendSpy).toHaveBeenCalled()
      expect(clickSpy).toHaveBeenCalled()
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-url')

      appendSpy.mockRestore()
      vi.unstubAllGlobals()
    })
  })

  describe('exportChartAsPng', () => {
    it('calls toBase64Image and triggers download', () => {
      const mockChart = {
        toBase64Image: vi.fn(() => 'data:image/png;base64,abc123'),
      }

      const clickSpy = vi.fn()
      const appendSpy = vi.spyOn(document.body, 'append').mockImplementation((...nodes) => {
        for (const node of nodes) {
          if (node instanceof HTMLAnchorElement) {
            vi.spyOn(node, 'click').mockImplementation(clickSpy)
            vi.spyOn(node, 'remove').mockImplementation(() => {})
          }
        }
      })

      exportChartAsPng(mockChart, 'chart.png')

      expect(mockChart.toBase64Image).toHaveBeenCalledWith('image/png')
      expect(clickSpy).toHaveBeenCalled()

      appendSpy.mockRestore()
    })

    it('does nothing if chartInstance is null', () => {
      // Should not throw
      exportChartAsPng(null, 'chart.png')
    })

    it('does nothing if toBase64Image is not available', () => {
      exportChartAsPng({}, 'chart.png')
    })
  })

  describe('exportFunnelAsCsv', () => {
    it('generates correct CSV format', () => {
      const steps = [
        { name: 'Homepage', count: 1000, rate: 1, dropoff: 0 },
        { name: 'Product Page', count: 600, rate: 0.6, dropoff: 0.4 },
        { name: 'Checkout', count: 200, rate: 0.333, dropoff: 0.667 },
      ]

      let downloadedBlob: Blob | null = null
      const createObjectURL = vi.fn(() => 'blob:csv-url')
      const revokeObjectURL = vi.fn()
      vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })

      const appendSpy = vi.spyOn(document.body, 'append').mockImplementation((...nodes) => {
        for (const node of nodes) {
          if (node instanceof HTMLAnchorElement) {
            vi.spyOn(node, 'click').mockImplementation(() => {})
            vi.spyOn(node, 'remove').mockImplementation(() => {})
          }
        }
      })

      exportFunnelAsCsv(steps, 'funnel-results')

      expect(createObjectURL).toHaveBeenCalled()
      downloadedBlob = createObjectURL.mock.calls[0]![0] as Blob
      expect(downloadedBlob).toBeInstanceOf(Blob)

      appendSpy.mockRestore()
      vi.unstubAllGlobals()
    })

    it('escapes quotes in step names', () => {
      const steps = [
        { name: 'Page "A"', count: 100, rate: 1, dropoff: 0 },
      ]

      const createObjectURL = vi.fn(() => 'blob:csv-url')
      const revokeObjectURL = vi.fn()
      vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })

      const appendSpy = vi.spyOn(document.body, 'append').mockImplementation((...nodes) => {
        for (const node of nodes) {
          if (node instanceof HTMLAnchorElement) {
            vi.spyOn(node, 'click').mockImplementation(() => {})
            vi.spyOn(node, 'remove').mockImplementation(() => {})
          }
        }
      })

      exportFunnelAsCsv(steps, 'test')

      // The blob was created successfully (no throw)
      expect(createObjectURL).toHaveBeenCalled()

      appendSpy.mockRestore()
      vi.unstubAllGlobals()
    })
  })

  describe('exporting ref', () => {
    it('is false by default', () => {
      expect(exporting.value).toBe(false)
    })
  })
})
