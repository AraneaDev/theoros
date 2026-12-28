/**
 * Demo user and project protection utilities
 *
 * Centralizes protection logic to prevent demo accounts from performing
 * destructive or creation actions.
 */

export const DEMO_USER_EMAIL = 'demo@example.com';
export const DEMO_PROJECT_NAME = 'Demo Project';

export interface DemoCheckUser {
  email: string;
}

export interface DemoCheckProject {
  name: string;
  is_demo?: boolean;
}

/**
 * Check if a user is the demo account
 */
export function isDemoUser(user: DemoCheckUser): boolean {
  return user.email === DEMO_USER_EMAIL;
}

/**
 * Check if a project is the demo project.
 * Prefers the `is_demo` DB flag when available, falls back to name comparison.
 */
export function isDemoProject(project: DemoCheckProject): boolean {
  if (project.is_demo !== undefined) return project.is_demo;
  return project.name === DEMO_PROJECT_NAME;
}
