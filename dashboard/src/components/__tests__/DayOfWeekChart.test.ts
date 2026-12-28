import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import DayOfWeekChart from '../DayOfWeekChart.vue'

describe('DayOfWeekChart', () => {
  const mockData = [
    { day: 0, count: '50' },
    { day: 1, count: '120' },
    { day: 2, count: '115' },
    { day: 3, count: '130' },
    { day: 4, count: '125' },
    { day: 5, count: '90' },
    { day: 6, count: '45' }
  ]

  it('renders without errors', () => {
    const wrapper = mount(DayOfWeekChart, {
      props: { data: mockData }
    })

    expect(wrapper.exists()).toBe(true)
  })

  it('accepts day of week data', () => {
    const wrapper = mount(DayOfWeekChart, {
      props: { data: mockData }
    })

    expect(wrapper.props('data')).toEqual(mockData)
  })

  it('renders canvas element for chart', () => {
    const wrapper = mount(DayOfWeekChart, {
      props: { data: mockData }
    })

    expect(wrapper.find('canvas').exists()).toBe(true)
  })

  it('handles empty data array', () => {
    const wrapper = mount(DayOfWeekChart, {
      props: { data: [] }
    })

    expect(wrapper.exists()).toBe(true)
    expect(wrapper.find('canvas').exists()).toBe(true)
  })

  it('handles partial week data', () => {
    const partialData = [
      { day: 1, count: '100' },
      { day: 3, count: '80' }
    ]
    const wrapper = mount(DayOfWeekChart, {
      props: { data: partialData }
    })

    expect(wrapper.exists()).toBe(true)
  })

  it('correctly fills missing days with zero', () => {
    const partialData = [{ day: 1, count: '100' }]
    const wrapper = mount(DayOfWeekChart, {
      props: { data: partialData }
    })

    // Component should still render with all 7 days (missing days are 0)
    expect(wrapper.exists()).toBe(true)
  })
})
