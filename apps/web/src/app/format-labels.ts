export function formatStatusLabel(status: string): string {
  switch (status) {
    case "OPEN":
      return "Open";
    case "IN_PROGRESS":
      return "In progress";
    case "IN_REVIEW":
      return "In review";
    case "DONE":
      return "Done";
    default:
      return status;
  }
}

export function formatPriorityLabel(priority: string): string {
  switch (priority) {
    case "LOW":
      return "Low";
    case "MEDIUM":
      return "Medium";
    case "HIGH":
      return "High";
    case "CRITICAL":
      return "Critical";
    default:
      return priority;
  }
}

export function formatRoleLabel(role: string): string {
  switch (role) {
    case "ADMIN":
      return "Admin";
    case "PROJECT_MANAGER":
      return "Project manager";
    case "DEVELOPER":
      return "Developer";
    case "VIEWER":
      return "Viewer";
    default:
      return role;
  }
}

export function formatReleaseStatusLabel(status: string): string {
  switch (status) {
    case "DRAFT":
      return "Draft";
    case "RELEASED":
      return "Released";
    default:
      return status;
  }
}
