import type { IssueCategory } from "@bugtrack/contracts";

const KEYWORD_RULES: ReadonlyArray<{
  category: IssueCategory;
  keywords: readonly string[];
}> = [
  {
    category: "AUTHENTICATION",
    keywords: ["login", "logout", "password", "reset", "session", "auth", "token"],
  },
  {
    category: "WORKSPACES_MEMBERSHIPS",
    keywords: ["workspace", "member", "invite", "invitation", "role", "admin"],
  },
  {
    category: "PROJECTS",
    keywords: ["project", "archive"],
  },
  {
    category: "ISSUES_WORKFLOWS",
    keywords: ["issue", "kanban", "status", "priority", "severity", "assignee"],
  },
  {
    category: "COLLABORATION",
    keywords: ["comment", "mention", "notification", "socket", "reply"],
  },
  {
    category: "ATTACHMENTS",
    keywords: ["attachment", "upload", "download", "file", "image", "pdf"],
  },
  {
    category: "DASHBOARD_ANALYTICS",
    keywords: ["dashboard", "chart", "summary", "analytics", "count"],
  },
];

export function suggestCategoryByKeywords(
  title: string,
): IssueCategory | null {
  const lower = title.toLowerCase();
  for (const rule of KEYWORD_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return rule.category;
    }
  }
  return null;
}
