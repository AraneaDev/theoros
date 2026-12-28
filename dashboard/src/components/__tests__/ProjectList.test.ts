import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ProjectList from '../ProjectList.vue'

describe('ProjectList', () => {
  const projects = [
    { id: '1', name: 'Project A', api_key: 'abc', created_at: '' },
    { id: '2', name: 'Project B', api_key: 'def', created_at: '' }
  ]

  it('renders projects', () => {
    const wrapper = mount(ProjectList, {
      props: { projects }
    })
    
    expect(wrapper.text()).toContain('Project A')
    expect(wrapper.text()).toContain('Project B')
  })

  it('emits select event on click', async () => {
    const wrapper = mount(ProjectList, {
      props: { projects }
    })
    
    const items = wrapper.findAll('div.cursor-pointer')
    if (items[0]) {
      await items[0].trigger('click')
    }
    
    expect(wrapper.emitted()).toHaveProperty('select')
    expect(wrapper.emitted('select')?.[0]).toEqual([projects[0]])
  })

  it('emits create event', async () => {
    const wrapper = mount(ProjectList, {
      props: { projects }
    })
    
    const input = wrapper.find('input')
    await input.setValue('New Project')
    await wrapper.find('button.bg-green-accent-bg').trigger('click')
    
    expect(wrapper.emitted()).toHaveProperty('create')
    expect(wrapper.emitted('create')?.[0]).toEqual(['New Project'])
  })
})