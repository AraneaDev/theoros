import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import GoalsPanel from '../GoalsPanel.vue';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

// Mock the API module
const fetchGoalsMock = vi.fn();
const createGoalMock = vi.fn();
const deleteGoalMock = vi.fn();

vi.mock('../../api', () => ({
  fetchGoals: (...args: unknown[]) => fetchGoalsMock(...args),
  createGoal: (...args: unknown[]) => createGoalMock(...args),
  deleteGoal: (...args: unknown[]) => deleteGoalMock(...args),
}));

// Mock the useDateRange composable
vi.mock('../../composables/useDateRange', () => ({
  useDateRange: () => ({
    dateRangeParams: { value: { startDate: null, endDate: null } },
  }),
}));

const mockProject = {
  id: 'proj-1',
  name: 'Test Project',
  api_key: 'test-key',
  created_at: '2026-01-01T00:00:00Z',
};

const mockGoals = [
  {
    id: 'goal-1',
    project_id: 'proj-1',
    name: 'Signup Page Visit',
    goal_type: 'pageview',
    match_pattern: '/signup',
    match_mode: 'contains',
    created_at: '2026-01-15T00:00:00Z',
    conversions: 150,
    conversion_rate: 7.5,
    trend: [
      { date: '2026-02-10', count: 10 },
      { date: '2026-02-11', count: 15 },
      { date: '2026-02-12', count: 12 },
    ],
  },
  {
    id: 'goal-2',
    project_id: 'proj-1',
    name: 'Buy Button Click',
    goal_type: 'click',
    match_pattern: '#buy-now',
    match_mode: 'exact',
    created_at: '2026-01-20T00:00:00Z',
    conversions: 42,
    conversion_rate: 2.1,
    trend: [],
  },
];

function mountGoalsPanel(goals = mockGoals) {
  fetchGoalsMock.mockResolvedValue(goals);
  return mount(GoalsPanel, {
    props: { project: mockProject },
  });
}

describe('GoalsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchGoalsMock.mockResolvedValue([]);
    createGoalMock.mockResolvedValue({ id: 'new-goal', name: 'New' });
    deleteGoalMock.mockResolvedValue();
  });

  it('renders the header and Add Goal button', async () => {
    const wrapper = mountGoalsPanel();
    await flushPromises();

    expect(wrapper.text()).toContain('Goals & Conversions');
    expect(wrapper.text()).toContain('Add Goal');
  });

  it('shows empty state when no goals exist', async () => {
    const wrapper = mountGoalsPanel([]);
    await flushPromises();

    expect(wrapper.text()).toContain('No goals yet');
  });

  it('loads and displays goals on mount', async () => {
    const wrapper = mountGoalsPanel();
    await flushPromises();

    expect(fetchGoalsMock).toHaveBeenCalledWith('proj-1', null, null, {});
    expect(wrapper.text()).toContain('Signup Page Visit');
    expect(wrapper.text()).toContain('Buy Button Click');
  });

  it('displays goal conversions and rates', async () => {
    const wrapper = mountGoalsPanel();
    await flushPromises();

    expect(wrapper.text()).toContain('150');
    expect(wrapper.text()).toContain('7.5%');
    expect(wrapper.text()).toContain('42');
    expect(wrapper.text()).toContain('2.1%');
  });

  it('displays goal type badges', async () => {
    const wrapper = mountGoalsPanel();
    await flushPromises();

    expect(wrapper.text()).toContain('Page visit');
    expect(wrapper.text()).toContain('Click');
  });

  it('displays match mode badge', async () => {
    const wrapper = mountGoalsPanel();
    await flushPromises();

    expect(wrapper.text()).toContain('Contains');
    expect(wrapper.text()).toContain('/signup');
    expect(wrapper.text()).toContain('Exact match');
    expect(wrapper.text()).toContain('#buy-now');
  });

  it('renders sparkline SVG for goals with trend data', async () => {
    const wrapper = mountGoalsPanel();
    await flushPromises();

    // Goal-1 has trend data (3 points), so should render an SVG path
    const svgs = wrapper.findAll('svg[width="80"]');
    expect(svgs.length).toBeGreaterThanOrEqual(1);
  });

  it('shows "--" for goals without enough trend data', async () => {
    const wrapper = mountGoalsPanel();
    await flushPromises();

    // Goal-2 has empty trend, should show "--"
    expect(wrapper.text()).toContain('--');
  });

  it('shows error state when API fails', async () => {
    fetchGoalsMock.mockRejectedValue(new Error('Network error'));
    const wrapper = mount(GoalsPanel, {
      props: { project: mockProject },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Network error');
  });

  it('shows the create form when Add Goal is clicked', async () => {
    const wrapper = mountGoalsPanel([]);
    await flushPromises();

    const addBtn = wrapper.findAll('button').find(b => b.text().includes('Add Goal'));
    expect(addBtn).toBeTruthy();
    await addBtn!.trigger('click');
    await flushPromises();

    // The form should appear in a teleported dialog; check body
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog!.textContent).toContain('Add Goal');
    expect(dialog!.textContent).toContain('Goal name');
    expect(dialog!.textContent).toContain('Goal type');
    expect(dialog!.textContent).toContain('Match pattern');
    expect(dialog!.textContent).toContain('Match mode');
    expect(dialog!.textContent).toContain('Create Goal');
  });

  it('has a delete button for each goal', async () => {
    const wrapper = mountGoalsPanel();
    await flushPromises();

    const deleteButtons = wrapper.findAll('button[aria-label="Delete goal"]');
    expect(deleteButtons.length).toBe(2);
  });

  it('shows delete confirmation when delete button is clicked', async () => {
    const wrapper = mountGoalsPanel();
    await flushPromises();

    const deleteButtons = wrapper.findAll('button[aria-label="Delete goal"]');
    await deleteButtons[0]!.trigger('click');
    await flushPromises();

    // Multiple teleported dialogs may exist; grab the last one which is the delete confirmation
    const dialogs = document.querySelectorAll('[role="dialog"]');
    const deleteDialog = [...dialogs].find(d => d.textContent?.includes('Delete Goal'));
    expect(deleteDialog).toBeTruthy();
    expect(deleteDialog!.textContent).toContain('Are you sure');
  });
});
