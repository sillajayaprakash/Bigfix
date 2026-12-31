"use client";

import {
  createProjectSchema,
  createWorkspaceSchema,
  updateProjectSchema,
  updateWorkspaceSchema,
} from "@bugtrack/contracts";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { IssuesPanel } from "./issues-panel";
import { AccountSettingsPanel } from "./account-settings-panel";
import { AllIssuesPanel } from "./all-issues-panel";
import { CreateIssueModal } from "./create-issue-modal";
import { InboxPanel } from "./inbox-panel";
import { MembersPanel } from "./members-panel";
import { MyIssuesPanel } from "./my-issues-panel";
import { NotificationsBell } from "./notifications-bell";
import { ReleasesPanel } from "./releases-panel";
import styles from "./workspace-dashboard.module.css";
import ui from "./ui.module.css";

const API_ORIGIN =
  process.env.NEXT_PUBLIC_API_ORIGIN ??
  (process.env.NODE_ENV === "production" ? "" : "http://127.0.0.1:4000");

type WorkspaceRole =
  | "ADMIN"
  | "PROJECT_MANAGER"
  | "DEVELOPER"
  | "QA"
  | "VIEWER";

interface User {
  id: string;
  name: string;
  email: string;
  isEmailVerified: boolean;
}

interface Workspace {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  role: WorkspaceRole;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

interface Project {
  id: string;
  workspaceId: string;
  name: string;
  key: string;
  description?: string;
  createdBy: string;
  status: "ACTIVE" | "ARCHIVED";
  createdAt: string;
  updatedAt: string;
}

interface PageResult<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

class ApiResponseError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return (
    value === "ADMIN" ||
    value === "PROJECT_MANAGER" ||
    value === "DEVELOPER" ||
    value === "QA" ||
    value === "VIEWER"
  );
}

function readWorkspace(value: unknown): Workspace {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.slug !== "string" ||
    typeof value.ownerId !== "string" ||
    !isWorkspaceRole(value.role) ||
    typeof value.createdAt !== "string" ||
    typeof value.updatedAt !== "string" ||
    (value.description !== undefined && typeof value.description !== "string")
  ) {
    throw new Error("The API returned an invalid workspace.");
  }

  return {
    id: value.id,
    name: value.name,
    slug: value.slug,
    ownerId: value.ownerId,
    role: value.role,
    ...(typeof value.description === "string"
      ? { description: value.description }
      : {}),
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function readProject(value: unknown): Project {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.workspaceId !== "string" ||
    typeof value.name !== "string" ||
    typeof value.key !== "string" ||
    typeof value.createdBy !== "string" ||
    (value.status !== "ACTIVE" && value.status !== "ARCHIVED") ||
    typeof value.createdAt !== "string" ||
    typeof value.updatedAt !== "string" ||
    (value.description !== undefined && typeof value.description !== "string")
  ) {
    throw new Error("The API returned an invalid project.");
  }

  return {
    id: value.id,
    workspaceId: value.workspaceId,
    name: value.name,
    key: value.key,
    ...(typeof value.description === "string"
      ? { description: value.description }
      : {}),
    createdBy: value.createdBy,
    status: value.status,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function readPage<T>(
  value: unknown,
  parseItem: (item: unknown) => T,
): PageResult<T> {
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    !isRecord(value.pagination) ||
    typeof value.pagination.page !== "number" ||
    typeof value.pagination.limit !== "number" ||
    typeof value.pagination.totalItems !== "number" ||
    typeof value.pagination.totalPages !== "number"
  ) {
    throw new Error("The API returned an invalid page.");
  }
  return {
    items: value.items.map(parseItem),
    pagination: {
      page: value.pagination.page,
      limit: value.pagination.limit,
      totalItems: value.pagination.totalItems,
      totalPages: value.pagination.totalPages,
    },
  };
}

async function callApi(
  path: string,
  csrfToken: string,
  options: {
    method: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
  },
): Promise<unknown> {
  const headers = new Headers();
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (options.method !== "GET") {
    headers.set("X-CSRF-Token", csrfToken);
  }
  const response = await fetch(`${API_ORIGIN}/api/v1${path}`, {
    method: options.method,
    credentials: "include",
    headers,
    ...(options.body === undefined
      ? {}
      : { body: JSON.stringify(options.body) }),
  });

  let responseBody: unknown;
  try {
    responseBody = await response.json();
  } catch {
    if (response.status === 401 && typeof window !== "undefined") {
      window.dispatchEvent(new Event("bugtrack:session-expired"));
    }
    throw new Error("The API returned an unreadable response.");
  }

  if (response.status === 401 && typeof window !== "undefined") {
    window.dispatchEvent(new Event("bugtrack:session-expired"));
  }
  if (
    !isRecord(responseBody) ||
    typeof responseBody.success !== "boolean" ||
    typeof responseBody.message !== "string"
  ) {
    throw new Error("The API returned an invalid response.");
  }
  if (!response.ok || !responseBody.success) {
    throw new ApiResponseError(responseBody.message, response.status);
  }
  return responseBody.data;
}

function readWorkspaceFromData(data: unknown): Workspace {
  if (!isRecord(data)) {
    throw new Error("The API response did not include a workspace.");
  }
  return readWorkspace(data.workspace);
}

function readProjectFromData(data: unknown): Project {
  if (!isRecord(data)) {
    throw new Error("The API response did not include a project.");
  }
  return readProject(data.project);
}

function canManageProjects(role: WorkspaceRole): boolean {
  return role === "ADMIN" || role === "PROJECT_MANAGER";
}

function roleLabel(role: WorkspaceRole): string {
  return role
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export default function WorkspaceDashboard({
  user,
  csrfToken,
  onLogout,
  onSessionExpired,
}: {
  user: User;
  csrfToken: string;
  onLogout: () => void;
  onSessionExpired?: () => void;
}) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspacePage, setWorkspacePage] = useState(1);
  const [workspacePageCount, setWorkspacePageCount] = useState(0);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(
    null,
  );
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectPage, setProjectPage] = useState(1);
  const [projectPageCount, setProjectPageCount] = useState(0);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [activeSection, setActiveSection] = useState<
    | "projects"
    | "all-issues"
    | "my-issues"
    | "inbox"
    | "releases"
    | "members"
    | "invitations"
    | "settings"
  >("projects");
  const [globalSearch, setGlobalSearch] = useState("");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [showCreateIssueModal, setShowCreateIssueModal] = useState(false);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMobileMenuOpen]);

  function selectSection(
    section:
      | "projects"
      | "all-issues"
      | "my-issues"
      | "inbox"
      | "releases"
      | "members"
      | "invitations"
      | "settings",
  ) {
    setActiveSection(section);
    setIsMobileMenuOpen(false);
  }
  const [pendingInviteCount, setPendingInviteCount] = useState(0);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setProfileMenuOpen(false);
      }
    }
    function handlePointerDown(event: MouseEvent) {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [profileMenuOpen]);
  const [isLoadingWorkspaces, setIsLoadingWorkspaces] = useState(true);

  useEffect(() => {
    if (!onSessionExpired) return;
    const handleExpired = () => onSessionExpired();
    window.addEventListener("bugtrack:session-expired", handleExpired);
    return () => {
      window.removeEventListener("bugtrack:session-expired", handleExpired);
    };
  }, [onSessionExpired]);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);
  const [isLoadingProject, setIsLoadingProject] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmArchiveProject, setConfirmArchiveProject] =
    useState<Project | null>(null);
  const [confirmDeleteProject, setConfirmDeleteProject] =
    useState<Project | null>(null);
  const [undoArchivedProject, setUndoArchivedProject] =
    useState<Project | null>(null);
  const [showArchivedProjects, setShowArchivedProjects] = useState(false);
  const [showWorkspaceForm, setShowWorkspaceForm] = useState(false);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [showWorkspaceSettings, setShowWorkspaceSettings] = useState(false);
  const [showProjectEditor, setShowProjectEditor] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("");
  const [workspaceDescription, setWorkspaceDescription] = useState("");
  const [projectName, setProjectName] = useState("");
  const [projectKey, setProjectKey] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [editWorkspaceName, setEditWorkspaceName] = useState("");
  const [editWorkspaceDescription, setEditWorkspaceDescription] = useState("");
  const [editProjectName, setEditProjectName] = useState("");
  const [editProjectDescription, setEditProjectDescription] = useState("");

  useEffect(() => {
    let active = true;
    void callApi("/invitations/inbox", csrfToken, { method: "GET" })
      .then((data) => {
        if (!active || !isRecord(data) || !Array.isArray(data.items)) return;
        setPendingInviteCount(data.items.length);
      })
      .catch(() => {
        // Ignore transient inbox count error
      });
    return () => {
      active = false;
    };
  }, [csrfToken]);

  useEffect(() => {
    let active = true;
    setIsLoadingWorkspaces(true);
    void callApi(`/workspaces?page=${workspacePage}&limit=100`, csrfToken, {
      method: "GET",
    })
      .then((data) => readPage(data, readWorkspace))
      .then((result) => {
        if (!active) {
          return;
        }
        setWorkspaces(result.items);
        setWorkspacePageCount(result.pagination.totalPages);
        setSelectedWorkspaceId(
          (current) => current ?? result.items[0]?.id ?? null,
        );
        setErrorMessage("");
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Could not load your workspaces.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingWorkspaces(false);
        }
      });

    return () => {
      active = false;
    };
  }, [csrfToken, workspacePage]);

  useEffect(() => {
    if (!selectedWorkspaceId) {
      setWorkspace(null);
      setProjects([]);
      setSelectedProject(null);
      return;
    }

    let active = true;
    setIsLoadingWorkspace(true);
    setWorkspace(null);
    setProjects([]);
    setSelectedProject(null);
    setProjectPage(1);
    setShowProjectForm(false);
    setShowProjectEditor(false);

    void Promise.all([
      callApi(`/workspaces/${selectedWorkspaceId}`, csrfToken, {
        method: "GET",
      }).then(readWorkspaceFromData),
      callApi(
        `/workspaces/${selectedWorkspaceId}/projects?page=${projectPage}&limit=100`,
        csrfToken,
        { method: "GET" },
      ).then((data) => readPage(data, readProject)),
    ])
      .then(([workspaceData, projectData]) => {
        if (!active) {
          return;
        }
        setWorkspace(workspaceData);
        setEditWorkspaceName(workspaceData.name);
        setEditWorkspaceDescription(workspaceData.description ?? "");
        setProjects(projectData.items);
        setProjectPageCount(projectData.pagination.totalPages);
        setErrorMessage("");
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Could not load this workspace.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingWorkspace(false);
        }
      });

    return () => {
      active = false;
    };
  }, [csrfToken, selectedWorkspaceId, projectPage]);

  function showError(error: unknown, fallback: string) {
    setErrorMessage(error instanceof Error ? error.message : fallback);
    setNotice("");
  }

  async function submitWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setNotice("");
    const parsed = createWorkspaceSchema.safeParse({
      name: workspaceName,
      ...(workspaceDescription.trim()
        ? { description: workspaceDescription }
        : {}),
    });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? "Check workspace details.");
      return;
    }

    setIsWorking(true);
    try {
      const data = await callApi("/workspaces", csrfToken, {
        method: "POST",
        body: parsed.data,
      });
      const created = readWorkspaceFromData(data);
      setWorkspacePage(1);
      setSelectedWorkspaceId(created.id);
      setWorkspaces((current) => [created, ...current]);
      setWorkspaceName("");
      setWorkspaceDescription("");
      setShowWorkspaceForm(false);
      setNotice(`Workspace “${created.name}” created.`);
    } catch (error) {
      showError(error, "Workspace creation failed.");
    } finally {
      setIsWorking(false);
    }
  }

  async function submitWorkspaceSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace) {
      return;
    }
    setErrorMessage("");
    setNotice("");
    const parsed = updateWorkspaceSchema.safeParse({
      name: editWorkspaceName,
      description: editWorkspaceDescription.trim() || null,
    });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? "Check workspace details.");
      return;
    }

    setIsWorking(true);
    try {
      const data = await callApi(`/workspaces/${workspace.id}`, csrfToken, {
        method: "PATCH",
        body: parsed.data,
      });
      const updated = readWorkspaceFromData(data);
      setWorkspace(updated);
      setWorkspaces((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setEditWorkspaceName(updated.name);
      setEditWorkspaceDescription(updated.description ?? "");
      setShowWorkspaceSettings(false);
      setNotice("Workspace settings saved.");
    } catch (error) {
      showError(error, "Workspace settings could not be saved.");
    } finally {
      setIsWorking(false);
    }
  }

  async function submitProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace) {
      return;
    }
    setErrorMessage("");
    setNotice("");
    const parsed = createProjectSchema.safeParse({
      name: projectName,
      key: projectKey,
      ...(projectDescription.trim()
        ? { description: projectDescription }
        : {}),
    });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? "Check project details.");
      return;
    }

    setIsWorking(true);
    try {
      const data = await callApi(
        `/workspaces/${workspace.id}/projects`,
        csrfToken,
        { method: "POST", body: parsed.data },
      );
      const created = readProjectFromData(data);
      setProjects((current) => [created, ...current]);
      setSelectedProject(created);
      setProjectName("");
      setProjectKey("");
      setProjectDescription("");
      setShowProjectForm(false);
      setNotice(`Project “${created.key}” created.`);
    } catch (error) {
      showError(error, "Project creation failed.");
    } finally {
      setIsWorking(false);
    }
  }

  async function openProject(projectId: string) {
    setErrorMessage("");
    setNotice("");
    setIsLoadingProject(true);
    setSelectedProject(null);
    try {
      const data = await callApi(`/projects/${projectId}`, csrfToken, {
        method: "GET",
      });
      const selected = readProjectFromData(data);
      setSelectedProject(selected);
      setEditProjectName(selected.name);
      setEditProjectDescription(selected.description ?? "");
    } catch (error) {
      showError(error, "Project details could not be loaded.");
    } finally {
      setIsLoadingProject(false);
    }
  }

  async function submitProjectSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProject) {
      return;
    }
    setErrorMessage("");
    setNotice("");
    const parsed = updateProjectSchema.safeParse({
      name: editProjectName,
      description: editProjectDescription.trim() || null,
    });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? "Check project details.");
      return;
    }

    setIsWorking(true);
    try {
      const data = await callApi(
        `/projects/${selectedProject.id}`,
        csrfToken,
        { method: "PATCH", body: parsed.data },
      );
      const updated = readProjectFromData(data);
      setSelectedProject(updated);
      setProjects((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setEditProjectName(updated.name);
      setEditProjectDescription(updated.description ?? "");
      setShowProjectEditor(false);
      setNotice("Project details saved.");
    } catch (error) {
      showError(error, "Project details could not be saved.");
    } finally {
      setIsWorking(false);
    }
  }

  async function archiveProject(target: Project | null = selectedProject) {
    if (!target) {
      return;
    }
    setErrorMessage("");
    setNotice("");
    setIsWorking(true);
    try {
      const data = await callApi(
        `/projects/${target.id}/archive`,
        csrfToken,
        { method: "POST", body: {} },
      );
      const archived = readProjectFromData(data);
      setProjects((current) =>
        current.map((item) => (item.id === archived.id ? archived : item)),
      );
      if (selectedProject?.id === archived.id) {
        setSelectedProject(null);
      }
      setConfirmArchiveProject(null);
      setUndoArchivedProject(archived);
      setNotice(`Project “${archived.key}” archived.`);
    } catch (error) {
      showError(error, "Project could not be archived.");
    } finally {
      setIsWorking(false);
    }
  }

  async function restoreProject(target: Project) {
    setErrorMessage("");
    setNotice("");
    setIsWorking(true);
    try {
      const data = await callApi(
        `/projects/${target.id}/restore`,
        csrfToken,
        { method: "POST", body: {} },
      );
      const restored = readProjectFromData(data);
      setProjects((current) =>
        current.map((item) => (item.id === restored.id ? restored : item)),
      );
      if (selectedProject?.id === restored.id) {
        setSelectedProject(restored);
      }
      if (undoArchivedProject?.id === restored.id) {
        setUndoArchivedProject(null);
      }
      setNotice(`Project “${restored.key}” restored.`);
    } catch (error) {
      showError(error, "Project could not be restored.");
    } finally {
      setIsWorking(false);
    }
  }

  async function deleteProjectPermanently(target: Project) {
    setErrorMessage("");
    setNotice("");
    setIsWorking(true);
    try {
      await callApi(`/projects/${target.id}`, csrfToken, {
        method: "DELETE",
      });
      setProjects((current) => current.filter((item) => item.id !== target.id));
      if (selectedProject?.id === target.id) {
        setSelectedProject(null);
      }
      if (undoArchivedProject?.id === target.id) {
        setUndoArchivedProject(null);
      }
      setConfirmDeleteProject(null);
      setNotice(`Project “${target.key}” permanently deleted.`);
    } catch (error) {
      showError(error, "Project could not be permanently deleted.");
    } finally {
      setIsWorking(false);
    }
  }

  const canManage = workspace ? canManageProjects(workspace.role) : false;

  return (
    <main className={styles.appShell} style={{ overflowX: "hidden" }}>
      {isMobileMenuOpen && (
        <div
          className={styles.drawerBackdrop}
          aria-hidden="true"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}
      <aside
        id="workspace-sidebar"
        className={`${styles.sidebar} ${
          isMobileMenuOpen ? styles.sidebarOpen : ""
        } ${isSidebarCollapsed ? styles.sidebarCollapsed : styles.sidebarExpanded}`}
        aria-label="Workspace navigation"
      >
        <div className={styles.sidebarHeaderRow}>
          <a className={styles.brand} href="/" aria-label="BugTrack home">
            <span className={styles.brandMark} aria-hidden="true">
              B
            </span>
            <span className={styles.brandText}>BugTrack</span>
          </a>
          <button
            type="button"
            className={styles.sidebarCollapseBtn}
            aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setIsSidebarCollapsed((prev) => !prev)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              {isSidebarCollapsed ? (
                <polyline points="9 18 15 12 9 6" />
              ) : (
                <polyline points="15 18 9 12 15 6" />
              )}
            </svg>
          </button>
          <button
            type="button"
            className={styles.mobileDrawerClose}
            aria-label="Close navigation menu"
            onClick={() => setIsMobileMenuOpen(false)}
          >
            ×
          </button>
        </div>
        <div className={styles.sidebarSection}>
          <div className={styles.sidebarHeading}>
            <span>Workspaces</span>
            <button
              className={styles.iconButton}
              type="button"
              onClick={() => {
                setErrorMessage("");
                setShowWorkspaceForm((current) => !current);
              }}
              aria-label="Create workspace"
              title="Create workspace"
            >
              +
            </button>
          </div>
          {isLoadingWorkspaces && workspaces.length === 0 ? (
            <p className={styles.sidebarHint} role="status">
              Loading…
            </p>
          ) : workspaces.length === 0 ? (
            <p className={styles.sidebarHint}>No workspaces yet</p>
          ) : (
            <nav className={styles.workspaceNav} aria-label="Your workspaces">
              {workspaces.map((item) => (
                <button
                  className={`${styles.workspaceNavItem} ${
                    selectedWorkspaceId === item.id ? styles.navItemSelected : ""
                  }`}
                  type="button"
                  key={item.id}
                  aria-current={
                    selectedWorkspaceId === item.id ? "page" : undefined
                  }
                  onClick={() => {
                    setSelectedWorkspaceId(item.id);
                    setSelectedProject(null);
                    setErrorMessage("");
                    setNotice("");
                  }}
                >
                  <span className={styles.workspaceInitial} aria-hidden="true">
                    {item.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className={styles.workspaceName}>{item.name}</span>
                </button>
              ))}
            </nav>
          )}
          {workspacePageCount > 1 && (
            <div className={styles.pager}>
              <button
                type="button"
                className={styles.textButton}
                disabled={workspacePage <= 1 || isLoadingWorkspaces}
                onClick={() => setWorkspacePage((page) => page - 1)}
              >
                Previous
              </button>
              <span>
                {workspacePage} / {workspacePageCount}
              </span>
              <button
                type="button"
                className={styles.textButton}
                disabled={
                  workspacePage >= workspacePageCount || isLoadingWorkspaces
                }
                onClick={() => setWorkspacePage((page) => page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>
        <nav className={styles.navSection} aria-label="Workspace sections">
          <button
            className={`${styles.navItem} ${
              activeSection === "projects" ? styles.navItemActive : ""
            }`}
            type="button"
            onClick={() => selectSection("projects")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>
            <span>Projects</span>
          </button>
          <button
            className={`${styles.navItem} ${
              activeSection === "all-issues" ? styles.navItemActive : ""
            }`}
            type="button"
            onClick={() => selectSection("all-issues")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><circle cx="3" cy="6" r="1" /><circle cx="3" cy="12" r="1" /><circle cx="3" cy="18" r="1" /></svg>
            <span>All Issues</span>
          </button>
          <button
            className={`${styles.navItem} ${
              activeSection === "my-issues" ? styles.navItemActive : ""
            }`}
            type="button"
            onClick={() => selectSection("my-issues")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
            <span>My Issues</span>
          </button>
          <button
            className={`${styles.navItem} ${
              activeSection === "inbox" ? styles.navItemActive : ""
            }`}
            type="button"
            onClick={() => selectSection("inbox")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12" /><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" /></svg>
            <span>Inbox</span>
            {unreadNotificationCount + pendingInviteCount > 0 && (
              <span
                className={ui.statusBadge}
                style={{ marginLeft: "auto" }}
                aria-label={`${unreadNotificationCount + pendingInviteCount} inbox items`}
              >
                {unreadNotificationCount + pendingInviteCount}
              </span>
            )}
          </button>
          <button
            className={`${styles.navItem} ${
              activeSection === "releases" ? styles.navItemActive : ""
            }`}
            type="button"
            onClick={() => selectSection("releases")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></svg>
            <span>Releases</span>
          </button>
          <button
            className={`${styles.navItem} ${
              activeSection === "members" ? styles.navItemActive : ""
            }`}
            type="button"
            onClick={() => selectSection("members")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
            <span>Members</span>
          </button>
          <button
            className={`${styles.navItem} ${
              activeSection === "invitations" ? styles.navItemActive : ""
            }`}
            type="button"
            onClick={() => selectSection("invitations")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" /><polyline points="22,6 12,13 2,6" /></svg>
            <span>Invitations</span>
            {pendingInviteCount > 0 && (
              <span
                className={ui.statusBadge}
                style={{ marginLeft: "auto" }}
                aria-label={`${pendingInviteCount} pending invitations`}
              >
                {pendingInviteCount}
              </span>
            )}
          </button>
          <button
            className={`${styles.navItem} ${
              activeSection === "settings" ? styles.navItemActive : ""
            }`}
            type="button"
            onClick={() => selectSection("settings")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
            <span>Account settings</span>
          </button>
        </nav>

        <div className={styles.sidebarFooter}>
          <div ref={profileMenuRef} className={styles.profileMenuWrapper}>
            {profileMenuOpen && (
              <div className={styles.profileMenu} role="menu" aria-label="Account menu">
                <button
                  type="button"
                  role="menuitem"
                  className={styles.profileMenuItem}
                  onClick={() => {
                    setProfileMenuOpen(false);
                    selectSection("settings");
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
                  <span>Account settings</span>
                </button>
                <hr className={styles.profileMenuDivider} />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.profileMenuItem}
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onLogout();
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
                  <span>Sign out</span>
                </button>
              </div>
            )}
            <button
              type="button"
              className={styles.profileCardButton}
              aria-haspopup="menu"
              aria-expanded={profileMenuOpen}
              onClick={() => setProfileMenuOpen((prev) => !prev)}
            >
              <span className={styles.avatar} aria-hidden="true">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <span className={styles.userText}>
                <strong>{user.name}</strong>
                <span>{user.email}</span>
              </span>
            </button>
          </div>
        </div>
      </aside>

      <section className={styles.mainContent}>
        <header className={styles.topbar}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", minWidth: 0 }}>
            <button
              type="button"
              className={styles.mobileMenuButton}
              aria-label="Open navigation menu"
              aria-expanded={isMobileMenuOpen}
              onClick={() => setIsMobileMenuOpen(true)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <div>
              <p className={styles.eyebrow}>
                BugTrack / {activeSection.replace(/-/g, " ")}
              </p>
              <div className={styles.topbarTitleRow}>
                <h1>{workspace?.name ?? "Your workspaces"}</h1>
                {workspace && (
                  <span className={styles.roleBadge}>{roleLabel(workspace.role)}</span>
                )}
              </div>
            </div>
          </div>
          {workspace && (
            <div className={styles.topbarMeta}>
              <input
                className={ui.input}
                style={{ maxWidth: "220px", padding: "6px 10px" }}
                type="search"
                aria-label="Search current workspace issues"
                placeholder="Search workspace issues..."
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  if (e.target.value.trim()) {
                    setActiveSection("all-issues");
                  }
                }}
              />
              {workspace.role !== "VIEWER" && projects.length > 0 && (
                <button
                  type="button"
                  className={`${ui.button} ${ui.primaryButton}`}
                  style={{ whiteSpace: "nowrap" }}
                  onClick={() => setShowCreateIssueModal(true)}
                >
                  <span aria-hidden="true">+</span> Create Issue
                </button>
              )}
              <NotificationsBell
                apiBaseUrl={API_ORIGIN}
                csrfToken={csrfToken}
                workspaceId={selectedWorkspaceId}
                onUnreadCountChange={setUnreadNotificationCount}
              />
            </div>
          )}
        </header>

        <div className={styles.contentArea}>
          {errorMessage && (
            <p className={styles.errorBanner} role="alert">
              {errorMessage}
            </p>
          )}
          {notice && (
            <div className={ui.noticeSuccess} role="status">
              <span>{notice}</span>
              <button
                type="button"
                className={ui.dismissButton}
                onClick={() => setNotice("")}
              >
                Dismiss
              </button>
            </div>
          )}

          {showWorkspaceForm && (
            <section className={styles.formCard} aria-labelledby="create-workspace">
              <div className={styles.sectionHeader}>
                <div>
                  <p className={styles.eyebrow}>GET STARTED</p>
                  <h2 id="create-workspace">Create a workspace</h2>
                </div>
                <button
                  className={styles.textButton}
                  type="button"
                  onClick={() => setShowWorkspaceForm(false)}
                >
                  Cancel
                </button>
              </div>
              <form className={styles.formGrid} onSubmit={submitWorkspace}>
                <label>
                  Workspace name
                  <input
                    autoFocus
                    maxLength={100}
                    value={workspaceName}
                    onChange={(event) => setWorkspaceName(event.target.value)}
                    required
                  />
                </label>
                <label>
                  Description <span className={styles.optional}>(optional)</span>
                  <textarea
                    maxLength={1000}
                    rows={3}
                    value={workspaceDescription}
                    onChange={(event) =>
                      setWorkspaceDescription(event.target.value)
                    }
                  />
                </label>
                <p className={styles.fieldHint}>
                  The workspace URL will be generated from its name.
                </p>
                <div className={styles.formActions}>
                  <button
                    className={styles.primaryButton}
                    type="submit"
                    disabled={isWorking}
                  >
                    {isWorking ? "Creating…" : "Create workspace"}
                  </button>
                </div>
              </form>
            </section>
          )}

          {activeSection === "projects" &&
            !isLoadingWorkspaces &&
            workspaces.length === 0 &&
            !showWorkspaceForm && (
              <section className={styles.emptyState}>
                <div className={styles.emptyIcon} aria-hidden="true">
                  W
                </div>
                <p className={styles.eyebrow}>A PLACE FOR YOUR TEAM</p>
                <h2>Create your first workspace</h2>
                <p>
                  Keep projects together in a workspace. You’ll be its admin,
                  and can manage its projects locally.
                </p>
                <button
                  className={styles.primaryButton}
                  type="button"
                  onClick={() => setShowWorkspaceForm(true)}
                >
                  Create workspace
                </button>
              </section>
            )}

          {isLoadingWorkspace && (
            <p className={styles.loadingState} role="status">
              Loading workspace…
            </p>
          )}

          {activeSection === "all-issues" && (
            <AllIssuesPanel
              apiBaseUrl={API_ORIGIN}
              workspaceId={workspace?.id ?? null}
              initialSearch={globalSearch}
              onOpenProject={(projectId) => {
                const target = projects.find((p) => p.id === projectId);
                if (target) {
                  setSelectedProject(target);
                  setActiveSection("projects");
                }
              }}
            />
          )}

          {activeSection === "inbox" && (
            <InboxPanel
              apiBaseUrl={API_ORIGIN}
              csrfToken={csrfToken}
              workspaceId={workspace?.id ?? null}
              onMembershipChanged={() => window.location.reload()}
              onUnreadCountChange={setUnreadNotificationCount}
              onInboxCountChange={setPendingInviteCount}
              onOpenIssue={(projectId) => {
                const target = projects.find((p) => p.id === projectId);
                if (target) {
                  setSelectedProject(target);
                  setActiveSection("projects");
                }
              }}
            />
          )}

          {activeSection === "my-issues" && (
            <MyIssuesPanel
              apiBaseUrl={API_ORIGIN}
              workspaceId={workspace?.id ?? null}
              onOpenProject={(projectId) => {
                const target = projects.find((p) => p.id === projectId);
                if (target) {
                  setSelectedProject(target);
                  setActiveSection("projects");
                }
              }}
            />
          )}

          {activeSection === "releases" && (
            <ReleasesPanel
              apiBaseUrl={API_ORIGIN}
              csrfToken={csrfToken}
              workspaceId={workspace?.id ?? null}
              canManageReleases={
                workspace
                  ? workspace.role === "ADMIN" ||
                    workspace.role === "PROJECT_MANAGER"
                  : false
              }
            />
          )}

          {activeSection === "invitations" && (
            <MembersPanel
              apiBaseUrl={API_ORIGIN}
              csrfToken={csrfToken}
              workspaceId={workspace?.id ?? null}
              currentUserId={user.id}
              isAdmin={workspace ? workspace.role === "ADMIN" : false}
              onMembershipChanged={() => window.location.reload()}
              onInboxCountChange={setPendingInviteCount}
              view="invitations"
            />
          )}

          {activeSection === "members" &&
            (workspace ? (
              <MembersPanel
                apiBaseUrl={API_ORIGIN}
                csrfToken={csrfToken}
                workspaceId={workspace.id}
                currentUserId={user.id}
                isAdmin={workspace.role === "ADMIN"}
                onMembershipChanged={() => window.location.reload()}
                onInboxCountChange={setPendingInviteCount}
                view="members"
              />
            ) : (
              !isLoadingWorkspaces &&
              !isLoadingWorkspace && (
                <section className={ui.emptyState}>
                  <p style={{ margin: 0 }}>
                    No workspace selected. Create a workspace or accept an
                    invitation to view members.
                  </p>
                </section>
              )
            ))}

          {activeSection === "settings" && (
            <AccountSettingsPanel
              apiBaseUrl={API_ORIGIN}
              csrfToken={csrfToken}
              currentName={user.name}
              currentEmail={user.email}
              onUpdated={() => window.location.reload()}
              onDeleted={onLogout}
            />
          )}

          {activeSection === "projects" && workspace && !isLoadingWorkspace && (
            <>
              {selectedProject ? (
                <section className={styles.projectDetail}>
                  <nav
                    aria-label="Breadcrumb"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.4rem",
                      fontSize: "0.85rem",
                      marginBottom: "0.5rem",
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      type="button"
                      className={ui.linkButton}
                      onClick={() => setSelectedProject(null)}
                    >
                      {workspace.name}
                    </button>
                    <span aria-hidden="true">/</span>
                    <span>{selectedProject.name}</span>
                  </nav>
                  <button
                    type="button"
                    className={styles.backButton}
                    onClick={() => setSelectedProject(null)}
                  >
                    <span aria-hidden="true">←</span> All projects
                  </button>
                  <div className={styles.detailHeading}>
                    <div className={styles.projectKeyLarge}>
                      {selectedProject.key}
                    </div>
                    <div className={styles.detailTitle}>
                      <p className={styles.eyebrow}>PROJECT</p>
                      <h2>{selectedProject.name}</h2>
                    </div>
                    <span
                      className={`${styles.statusBadge} ${
                        selectedProject.status === "ARCHIVED"
                          ? styles.archivedBadge
                          : styles.activeBadge
                      }`}
                    >
                      {selectedProject.status === "ACTIVE" ? "Active" : "Archived"}
                    </span>
                  </div>
                  <div className={styles.detailCard}>
                    <p className={styles.description}>
                      Key: <strong>{selectedProject.key}</strong> · Created{" "}
                      {new Date(selectedProject.createdAt).toLocaleDateString()}
                      {selectedProject.description
                        ? ` · ${selectedProject.description}`
                        : ""}
                    </p>
                    {activeSection === "projects" && (
                      <IssuesPanel
                        apiBaseUrl={API_ORIGIN}
                        csrfToken={csrfToken}
                        workspaceId={selectedProject.workspaceId}
                        projectId={selectedProject.id}
                        projectKey={selectedProject.key}
                        projectStatus={selectedProject.status}
                        canWrite={workspace ? workspace.role !== "VIEWER" : false}
                      />
                    )}
                    {canManage && selectedProject.status === "ACTIVE" && (
                      <div className={styles.detailActions}>
                        <button
                          className={styles.secondaryButton}
                          type="button"
                          onClick={() => {
                            setEditProjectName(selectedProject.name);
                            setEditProjectDescription(
                              selectedProject.description ?? "",
                            );
                            setShowProjectEditor((current) => !current);
                          }}
                        >
                          {showProjectEditor ? "Cancel editing" : "Edit project"}
                        </button>
                        {selectedProject.status === "ACTIVE" ? (
                          <button
                            className={styles.dangerButton}
                            type="button"
                            disabled={isWorking}
                            onClick={() => setConfirmArchiveProject(selectedProject)}
                          >
                            {isWorking ? "Archiving…" : "Archive project"}
                          </button>
                        ) : (
                          <>
                            <button
                              className={styles.secondaryButton}
                              type="button"
                              disabled={isWorking}
                              onClick={() => void restoreProject(selectedProject)}
                            >
                              {isWorking ? "Restoring…" : "Restore project"}
                            </button>
                            <button
                              className={styles.dangerButton}
                              type="button"
                              disabled={isWorking}
                              onClick={() => setConfirmDeleteProject(selectedProject)}
                            >
                              Delete permanently
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  {showProjectEditor && canManage && (
                    <section className={styles.formCard}>
                      <h3>Edit project</h3>
                      <form
                        className={styles.formGrid}
                        onSubmit={submitProjectSettings}
                      >
                        <label>
                          Project name
                          <input
                            maxLength={100}
                            value={editProjectName}
                            onChange={(event) =>
                              setEditProjectName(event.target.value)
                            }
                            required
                          />
                        </label>
                        <label>
                          Description
                          <textarea
                            maxLength={1000}
                            rows={3}
                            value={editProjectDescription}
                            onChange={(event) =>
                              setEditProjectDescription(event.target.value)
                            }
                          />
                        </label>
                        <div className={styles.formActions}>
                          <button
                            className={styles.primaryButton}
                            type="submit"
                            disabled={isWorking}
                          >
                            {isWorking ? "Saving…" : "Save changes"}
                          </button>
                        </div>
                      </form>
                    </section>
                  )}
                </section>
              ) : (
                <>
                  <div className={styles.workspaceHeading}>
                    <div>
                      <p className={styles.eyebrow}>WORKSPACE</p>
                      <h2>{workspace.name}</h2>
                      <p className={styles.description}>
                        {workspace.description || "No workspace description."}
                      </p>
                    </div>
                    {workspace.role === "ADMIN" && (
                      <button
                        className={styles.secondaryButton}
                        type="button"
                        onClick={() => {
                          setEditWorkspaceName(workspace.name);
                          setEditWorkspaceDescription(
                            workspace.description ?? "",
                          );
                          setShowWorkspaceSettings((current) => !current);
                        }}
                      >
                        {showWorkspaceSettings
                          ? "Close settings"
                          : "Workspace settings"}
                      </button>
                    )}
                  </div>

                  {showWorkspaceSettings && workspace.role === "ADMIN" && (
                    <section className={styles.formCard}>
                      <div className={styles.sectionHeader}>
                        <div>
                          <p className={styles.eyebrow}>ADMIN SETTINGS</p>
                          <h3>Edit workspace</h3>
                        </div>
                      </div>
                      <form
                        className={styles.formGrid}
                        onSubmit={submitWorkspaceSettings}
                      >
                        <label>
                          Workspace name
                          <input
                            maxLength={100}
                            value={editWorkspaceName}
                            onChange={(event) =>
                              setEditWorkspaceName(event.target.value)
                            }
                            required
                          />
                        </label>
                        <label>
                          Description
                          <textarea
                            maxLength={1000}
                            rows={3}
                            value={editWorkspaceDescription}
                            onChange={(event) =>
                              setEditWorkspaceDescription(event.target.value)
                            }
                          />
                        </label>
                        <div className={styles.formActions}>
                          <button
                            className={styles.primaryButton}
                            type="submit"
                            disabled={isWorking}
                          >
                            {isWorking ? "Saving…" : "Save settings"}
                          </button>
                        </div>
                      </form>
                    </section>
                  )}

                  <div className={styles.sectionHeader}>
                    <div>
                      <p className={styles.eyebrow}>WORKSPACE PROJECTS</p>
                      <h2>Projects</h2>
                    </div>
                    {canManage && (
                      <button
                        className={styles.primaryButton}
                        type="button"
                        onClick={() => {
                          setErrorMessage("");
                          setShowProjectForm((current) => !current);
                        }}
                      >
                        {showProjectForm ? "Cancel" : "New project"}
                      </button>
                    )}
                  </div>

                  {showProjectForm && canManage && (
                    <section className={styles.formCard}>
                      <h3>Create a project</h3>
                      <form className={styles.formGrid} onSubmit={submitProject}>
                        <label>
                          Project name
                          <input
                            autoFocus
                            maxLength={100}
                            value={projectName}
                            onChange={(event) =>
                              setProjectName(event.target.value)
                            }
                            required
                          />
                        </label>
                        <label>
                          Project key
                          <input
                            autoCapitalize="characters"
                            maxLength={10}
                            pattern="[A-Z][A-Z0-9]{1,9}"
                            placeholder="e.g. WEB1"
                            value={projectKey}
                            onChange={(event) =>
                              setProjectKey(event.target.value.toUpperCase())
                            }
                            required
                          />
                          <span className={styles.fieldHint}>
                            2–10 uppercase letters or digits; start with a letter.
                          </span>
                        </label>
                        <label>
                          Description <span className={styles.optional}>(optional)</span>
                          <textarea
                            maxLength={1000}
                            rows={3}
                            value={projectDescription}
                            onChange={(event) =>
                              setProjectDescription(event.target.value)
                            }
                          />
                        </label>
                        <div className={styles.formActions}>
                          <button
                            className={styles.primaryButton}
                            type="submit"
                            disabled={isWorking}
                          >
                            {isWorking ? "Creating…" : "Create project"}
                          </button>
                        </div>
                      </form>
                    </section>
                  )}

                  {isLoadingProject && (
                    <p className={styles.loadingState} role="status">
                      Loading project…
                    </p>
                  )}
                  {undoArchivedProject && (
                    <div
                      role="status"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "0.75rem",
                        padding: "0.65rem 0.9rem",
                        marginBottom: "0.75rem",
                        borderRadius: "8px",
                        border: "1px solid var(--border, #2a2f3a)",
                        background: "var(--surface-elevated, rgba(255,255,255,0.04))",
                      }}
                    >
                      <span>
                        Archived <strong>{undoArchivedProject.name}</strong> ({undoArchivedProject.key}).
                      </span>
                      <div style={{ display: "flex", gap: "0.5rem" }}>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          disabled={isWorking}
                          onClick={() => void restoreProject(undoArchivedProject)}
                        >
                          Undo
                        </button>
                        <button
                          type="button"
                          className={styles.textButton}
                          onClick={() => setUndoArchivedProject(null)}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                  {confirmArchiveProject && (
                    <div
                      role="dialog"
                      aria-modal="true"
                      aria-label="Confirm archive project"
                      className={styles.formCard}
                      style={{ marginBottom: "0.75rem" }}
                    >
                      <h3>Archive project “{confirmArchiveProject.name}”?</h3>
                      <p>
                        Archived projects are hidden from the active list, while all issues, comments, and history are preserved. You can restore it anytime.
                      </p>
                      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                        <button
                          type="button"
                          className={styles.dangerButton}
                          disabled={isWorking}
                          onClick={() => void archiveProject(confirmArchiveProject)}
                        >
                          {isWorking ? "Archiving…" : "Confirm archive"}
                        </button>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          disabled={isWorking}
                          onClick={() => setConfirmArchiveProject(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  {confirmDeleteProject && (
                    <div
                      role="dialog"
                      aria-modal="true"
                      aria-label="Confirm permanent project deletion"
                      className={styles.formCard}
                      style={{ marginBottom: "0.75rem" }}
                    >
                      <h3>Permanently delete “{confirmDeleteProject.name}”?</h3>
                      <p>
                        This action cannot be undone. All issues, comments, activity history, releases, and attachment records for this project will be permanently deleted.
                      </p>
                      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                        <button
                          type="button"
                          className={styles.dangerButton}
                          disabled={isWorking}
                          onClick={() => void deleteProjectPermanently(confirmDeleteProject)}
                        >
                          {isWorking ? "Deleting…" : "Delete permanently"}
                        </button>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          disabled={isWorking}
                          onClick={() => setConfirmDeleteProject(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  {projects.filter((p) => p.status === "ACTIVE").length === 0 && !isLoadingProject ? (
                    <div className={styles.emptyProjects}>
                      <h3>No active projects in this workspace yet</h3>
                      <p>
                        {canManage
                          ? "Create a project to organize work for this team."
                          : "A workspace project manager can create projects here."}
                      </p>
                    </div>
                  ) : (
                    <div className={styles.projectList}>
                      {projects
                        .filter((project) => project.status === "ACTIVE")
                        .map((project) => (
                        <button
                          type="button"
                          className={styles.projectRow}
                          key={project.id}
                          onClick={() => void openProject(project.id)}
                        >
                          <span className={styles.projectKey}>
                            {project.key}
                          </span>
                          <span
                            className={styles.projectRowName}
                            style={{ minWidth: 0, flex: 1, whiteSpace: "normal", wordBreak: "break-word" }}
                          >
                            <strong>{project.name}</strong>
                            <span>
                              {project.description || "No description"}
                            </span>
                          </span>
                          <span
                            className={`${styles.statusBadge} ${
                              project.status === "ARCHIVED"
                                ? styles.archivedBadge
                                : styles.activeBadge
                            }`}
                          >
                            {project.status === "ACTIVE" ? "Active" : "Archived"}
                          </span>
                          <span className={styles.rowArrow} aria-hidden="true">
                            →
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {projects.some((p) => p.status === "ARCHIVED") && (
                    <section style={{ marginTop: "1rem" }}>
                      <button
                        type="button"
                        className={styles.textButton}
                        onClick={() => setShowArchivedProjects((c) => !c)}
                      >
                        {showArchivedProjects
                          ? "Hide archived projects"
                          : `Archived projects (${projects.filter((p) => p.status === "ARCHIVED").length})`}
                      </button>
                      {showArchivedProjects && (
                        <div className={styles.projectList} style={{ marginTop: "0.5rem" }}>
                          {projects
                            .filter((p) => p.status === "ARCHIVED")
                            .map((project) => (
                              <div
                                key={project.id}
                                className={styles.projectRow}
                                style={{ cursor: "default", justifyContent: "space-between" }}
                              >
                                <span className={styles.projectKey}>{project.key}</span>
                                <span
                            className={styles.projectRowName}
                            style={{ minWidth: 0, flex: 1, whiteSpace: "normal", wordBreak: "break-word" }}
                          >
                                  <strong>{project.name}</strong>
                                  <span>
                                    Archived {new Date(project.updatedAt).toLocaleDateString()}
                                  </span>
                                </span>
                                {canManage && (
                                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                                    <button
                                      type="button"
                                      className={styles.secondaryButton}
                                      disabled={isWorking}
                                      onClick={() => void restoreProject(project)}
                                    >
                                      Restore
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.dangerButton}
                                      disabled={isWorking}
                                      onClick={() => setConfirmDeleteProject(project)}
                                    >
                                      Delete permanently
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                        </div>
                      )}
                    </section>
                  )}
                  {projectPageCount > 1 && (
                    <div className={styles.pager}>
                      <button
                        type="button"
                        className={styles.textButton}
                        disabled={projectPage <= 1 || isLoadingWorkspace}
                        onClick={() => setProjectPage((page) => page - 1)}
                      >
                        Previous
                      </button>
                      <span>
                        {projectPage} / {projectPageCount}
                      </span>
                      <button
                        type="button"
                        className={styles.textButton}
                        disabled={
                          projectPage >= projectPageCount || isLoadingWorkspace
                        }
                        onClick={() => setProjectPage((page) => page + 1)}
                      >
                        Next
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </section>
      {showCreateIssueModal && workspace && (
        <CreateIssueModal
          apiBaseUrl={API_ORIGIN}
          csrfToken={csrfToken}
          workspaceId={workspace.id}
          projects={projects}
          defaultProjectId={selectedProject?.id ?? null}
          onClose={() => setShowCreateIssueModal(false)}
          onCreated={() => {
            setNotice("Issue created.");
          }}
        />
      )}
    </main>
  );
}
