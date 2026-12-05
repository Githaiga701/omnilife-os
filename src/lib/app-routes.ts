export const APP_ROUTES = {
  dashboard: "/",
  finances: "/finances",
  learning: "/learning",
  projects: "/projects",
  calendar: "/calendar",
  events: "/events",
  skills: "/skills",
  hobbies: "/hobbies",
} as const;

export const REVALIDATE_ALL_ROUTES = Object.values(APP_ROUTES);
