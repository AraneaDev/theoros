import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import DeviceChart from '../DeviceChart.vue'

describe('DeviceChart', () => {
  const mockData = [
    { device: 'Desktop', count: '120' },
    { device: 'Mobile', count: '80' },
    { device: 'Tablet', count: '25' }
  ]

  it('renders without errors', () => {
    const wrapper = mount(DeviceChart, {
      props: { data: mockData }
    })

    expect(wrapper.exists()).toBe(true)
  })

  it('accepts device breakdown data', () => {
    const wrapper = mount(DeviceChart, {
      props: { data: mockData }
    })

    expect(wrapper.props('data')).toEqual(mockData)
  })

  it('renders canvas element for chart', () => {
    const wrapper = mount(DeviceChart, {
      props: { data: mockData }
    })

    expect(wrapper.find('canvas').exists()).toBe(true)
  })

  it('handles empty data array', () => {
    const wrapper = mount(DeviceChart, {
      props: { data: [] }
    })

    expect(wrapper.exists()).toBe(true)
    expect(wrapper.find('canvas').exists()).toBe(true)
  })

  it('handles single device type', () => {
    const singleData = [{ device: 'Desktop', count: '100' }]
    const wrapper = mount(DeviceChart, {
      props: { data: singleData }
    })

    expect(wrapper.exists()).toBe(true)
  })
})
