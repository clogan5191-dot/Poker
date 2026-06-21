export type ProjectMilestone = {
  name: string;
  description: string;
  status: 'Planned' | 'In progress' | 'Done';
};

export function getProjectMilestones(): ProjectMilestone[] {
  return [
    {
      name: 'Foundation',
      description: 'Monorepo, UI shell, and shared package structure.',
      status: 'In progress'
    },
    {
      name: 'Auth',
      description: 'Username/password login with secure sessions.',
      status: 'Planned'
    },
    {
      name: 'Poker engine',
      description: 'Server-owned shuffle, hand evaluation, and betting rounds.',
      status: 'Planned'
    },
    {
      name: 'Realtime table',
      description: 'WebSocket table room and action broadcasting.',
      status: 'Planned'
    }
  ];
}