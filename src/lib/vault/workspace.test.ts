import { describe, expect, it, vi } from "vitest";
import type { StackArchitecture } from "@/types/stack";
import type { VaultRepository } from "./repository";
import { createWorkspaceVault } from "./workspace";

const emptyCanvas: StackArchitecture = { nodes: [], edges: [] };

function repositoryMock(overrides: Partial<VaultRepository> = {}) {
  return {
    getGeneration: vi.fn().mockResolvedValue("generation-1"),
    saveProjectBundle: vi.fn().mockImplementation(async (bundle) => ({
      ...bundle.project,
      revision: 1,
    })),
    recordProjectOpen: vi.fn().mockResolvedValue(true),
    subscribeInvalidation: vi.fn(() => () => undefined),
    ...overrides,
  } as unknown as VaultRepository;
}

describe("workspace vault facade", () => {
  it("creates and opens a browser-local project atomically enough for navigation", async () => {
    const repository = repositoryMock();
    const workspace = createWorkspaceVault(repository, {
      createId: () => "local-map",
      now: () => 42,
    });

    const project = await workspace.createProject({
      name: "Local map",
      description: "# Requirements",
      canvasState: emptyCanvas,
      localFolder: { name: "folder", excludedPaths: ["vendor"] },
    });

    expect(repository.saveProjectBundle).toHaveBeenCalledWith(
      {
        project: {
          id: "local-map",
          name: "Local map",
          description: "# Requirements",
          repoUrl: null,
          canvasState: emptyCanvas,
          localFolder: { name: "folder", excludedPaths: ["vendor"] },
          createdAt: 42,
          updatedAt: 42,
        },
      },
      { expectedGeneration: "generation-1", expectedProjectRevision: null }
    );
    expect(repository.recordProjectOpen).toHaveBeenCalledWith("local-map", "generation-1");
    expect(project.id).toBe("local-map");
  });

  it("carries scan provenance, including the map's generating commit, into a copy", async () => {
    const repository = repositoryMock();
    const workspace = createWorkspaceVault(repository, {
      createId: () => "copy",
      now: () => 60,
    });

    await workspace.createProject({
      name: "Copy",
      repoUrl: "https://github.com/acme/app",
      canvasState: emptyCanvas,
      provenance: {
        repositoryUrl: "https://github.com/acme/app",
        commitSha: "newer",
        mapCommitSha: "older",
        scannedAt: 5,
        analysisStatus: "complete",
        warning: null,
        updatedAt: 5,
      },
    });

    expect(repository.saveProjectBundle).toHaveBeenCalledWith(
      expect.objectContaining({
        provenance: {
          projectId: "copy",
          repositoryUrl: "https://github.com/acme/app",
          commitSha: "newer",
          mapCommitSha: "older",
          scannedAt: 5,
          analysisStatus: "complete",
          warning: null,
          updatedAt: 60,
        },
      }),
      expect.anything()
    );
  });

  it("saves canvas revisions with both generation and project preconditions", async () => {
    const repository = repositoryMock({
      saveProjectBundle: vi.fn().mockImplementation(async (bundle) => ({
        ...bundle.project,
        revision: 8,
      })),
    });
    const workspace = createWorkspaceVault(repository, { now: () => 50 });
    const project = {
      id: "map-1",
      name: "Map",
      description: null,
      repoUrl: null,
      canvasState: null,
      localFolder: { name: "folder", excludedPaths: ["vendor"] },
      revision: 7,
      createdAt: 10,
      updatedAt: 20,
    };

    await workspace.saveCanvas(project, emptyCanvas, {
      expectedGeneration: "generation-1",
      expectedProjectRevision: 7,
    });

    expect(repository.saveProjectBundle).toHaveBeenCalledWith(
      {
        project: {
          id: "map-1",
          name: "Map",
          description: null,
          repoUrl: null,
          canvasState: emptyCanvas,
          localFolder: { name: "folder", excludedPaths: ["vendor"] },
          createdAt: 10,
          updatedAt: 50,
        },
      },
      { expectedGeneration: "generation-1", expectedProjectRevision: 7 }
    );
    expect(repository.getGeneration).not.toHaveBeenCalled();
  });

  it("updates a project description without changing its canvas or repository source", async () => {
    const repository = repositoryMock({
      saveProjectBundle: vi.fn().mockImplementation(async (bundle) => ({
        ...bundle.project,
        revision: 8,
      })),
    });
    const workspace = createWorkspaceVault(repository, { now: () => 50 });
    const project = {
      id: "map-1",
      name: "Map",
      description: null,
      repoUrl: "https://github.com/example/map",
      canvasState: emptyCanvas,
      localFolder: { name: "folder", excludedPaths: ["vendor"] },
      revision: 7,
      createdAt: 10,
      updatedAt: 20,
    };

    await workspace.updateProjectDescription(project, "System architecture");

    expect(repository.saveProjectBundle).toHaveBeenCalledWith(
      {
        project: {
          id: "map-1",
          name: "Map",
          description: "System architecture",
          repoUrl: "https://github.com/example/map",
          canvasState: emptyCanvas,
          localFolder: { name: "folder", excludedPaths: ["vendor"] },
          createdAt: 10,
          updatedAt: 50,
        },
      },
      { expectedGeneration: "generation-1", expectedProjectRevision: 7 }
    );
  });

  it("explicitly overwrites against the latest stored revision", async () => {
    const latest = {
      id: "map-1",
      name: "Map",
      description: null,
      repoUrl: null,
      canvasState: null,
      localFolder: { name: "folder", excludedPaths: ["vendor"] },
      revision: 9,
      createdAt: 10,
      updatedAt: 40,
    };
    const repository = repositoryMock({
      getProject: vi.fn().mockResolvedValue(latest),
    });
    const workspace = createWorkspaceVault(repository, { now: () => 60 });

    await workspace.overwriteCanvas("map-1", emptyCanvas);

    expect(repository.saveProjectBundle).toHaveBeenCalledWith(
      {
        project: {
          id: "map-1",
          name: "Map",
          description: null,
          repoUrl: null,
          canvasState: emptyCanvas,
          localFolder: { name: "folder", excludedPaths: ["vendor"] },
          createdAt: 10,
          updatedAt: 60,
        },
      },
      { expectedGeneration: "generation-1", expectedProjectRevision: 9 }
    );
  });

  it("updates the model while preserving other device preferences and skips unchanged selections", async () => {
    const preferences = {
      model: "anthropic:claude-sonnet-5",
      theme: "dark" as const,
      customSubtypes: {},
      editorDisplay: {},
      revision: 4,
    };
    const repository = repositoryMock({
      getDevicePreferencesSnapshot: vi.fn().mockResolvedValue({
        generation: "generation-1",
        preferences,
      }),
      putDevicePreferences: vi.fn().mockResolvedValue(undefined),
    });
    const workspace = createWorkspaceVault(repository);
    const selection = { provider: "openai" as const, model: "gpt-6.1-sol" };

    expect(await workspace.selectAiModel(selection)).toEqual(selection);
    expect(repository.putDevicePreferences).toHaveBeenCalledWith(
      {
        model: "openai:gpt-6.1-sol",
        theme: preferences.theme,
        customSubtypes: preferences.customSubtypes,
        editorDisplay: preferences.editorDisplay,
      },
      { expectedGeneration: "generation-1", expectedRevision: 4 }
    );

    vi.mocked(repository.putDevicePreferences).mockClear();
    const current = { provider: "anthropic" as const, model: "claude-sonnet-5" };
    expect(await workspace.selectAiModel(current)).toEqual(current);
    expect(repository.putDevicePreferences).not.toHaveBeenCalled();
  });
});
