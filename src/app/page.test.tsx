import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AI_PROVIDERS, AI_PROVIDER_IDS } from "@/lib/ai/providers";
import { takePickedLocalFolder } from "@/lib/local-source/folder-session";
import LandingPage from "./page";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", setTheme: vi.fn() }),
}));

const SOURCE_URL = "https://github.com/mwmdev/stackhatch";

function region(name: string) {
  return document.querySelector<HTMLElement>(`[data-landing-region="${name}"]`)!;
}

describe("LandingPage", () => {
  it("tells the story once, in order: hero, audience, features, privacy, closing call", () => {
    render(<LandingPage />);

    const regions = Array.from(document.querySelectorAll<HTMLElement>("[data-landing-region]")).map(
      (element) => element.dataset.landingRegion
    );
    expect(regions).toEqual(["hero", "audience", "features", "privacy", "final-cta"]);
    expect(region("features")).toHaveAttribute("id", "features");

    expect(
      screen.getByRole("heading", { level: 1, name: "Keep the whole stack in view" })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("starts a repository map or a blank one from the hero", () => {
    render(<LandingPage />);

    const hero = region("hero");
    expect(within(hero).getByRole("link", { name: "Start a blank map" })).toHaveAttribute(
      "href",
      "/project/new?mode=blank"
    );
    expect(within(hero).queryByText("or", { exact: true })).toBeNull();
    // Every page-level conversion starts a new map; the bar's own link is the
    // shared public chrome.
    for (const link of within(screen.getByRole("main")).getAllByRole("link", {
      name: "Start a map",
    })) {
      expect(link).toHaveAttribute("href", "/project/new");
    }
    expect(screen.queryByRole("link", { name: /pricing|plans|sign in/i })).toBeNull();
  });

  it("offers a local folder start that hands the picked folder to the New map page", async () => {
    push.mockClear();
    const handle = { kind: "directory", name: "repo" } as FileSystemDirectoryHandle;
    const picker = vi.fn().mockResolvedValue(handle);
    Object.defineProperty(window, "showDirectoryPicker", { configurable: true, value: picker });
    render(<LandingPage />);
    fireEvent.click(within(region("hero")).getByRole("button", { name: "Choose a local folder" }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/project/new"));
    expect(picker).toHaveBeenCalledWith({ id: "stackhatch-local-source", mode: "read" });
    expect(takePickedLocalFolder()).toBe(handle);
    Reflect.deleteProperty(window, "showDirectoryPicker");
  });

  it("disables the local start where folders cannot be opened", () => {
    render(<LandingPage />);
    expect(
      within(region("hero")).getByRole("button", { name: "Choose a local folder" })
    ).toBeDisabled();
    expect(region("hero")).toHaveTextContent("Needs a desktop browser that can open folders.");
    expect(within(region("hero")).getByText(/Needs a desktop browser/)).not.toHaveTextContent(
      /Chrome|Edge/
    );
  });

  it("hands a pasted GitHub link to the repository start, and rejects anything else", () => {
    push.mockClear();
    render(<LandingPage />);

    const hero = region("hero");
    const field = within(hero).getByRole("textbox", { name: "GitHub repository" });
    const submit = within(hero).getByRole("button", { name: "Map repository" });

    fireEvent.change(field, { target: { value: "gitlab.com/acme/shop" } });
    fireEvent.click(submit);
    expect(push).not.toHaveBeenCalled();
    expect(within(hero).getByRole("alert")).toHaveTextContent("owner/repo");
    expect(field).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(field, { target: { value: "https://github.com/umami-software/umami.git" } });
    expect(within(hero).queryByRole("alert")).toBeNull();
    fireEvent.click(submit);
    expect(push).toHaveBeenCalledWith("/project/new?mode=repository#repo=umami-software%2Fumami");
  });

  it("offers the narrated tour on request and never starts it by itself", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    render(<LandingPage />);

    const slot = screen.getByTestId("hero-proof");
    const video = within(slot).getByLabelText<HTMLVideoElement>(
      "StackHatch in two and a half minutes"
    );
    expect(video.autoplay).toBe(false);
    expect(video).not.toHaveAttribute("controls");
    expect(play).not.toHaveBeenCalled();

    fireEvent.click(within(slot).getByRole("button", { name: /Watch the tour/ }));

    expect(play).toHaveBeenCalledOnce();
    expect(video).toHaveAttribute("controls");
    expect(within(slot).queryByRole("button", { name: /Watch the tour/ })).toBeNull();
    play.mockRestore();
  });

  it("names every starting point in the hero", () => {
    render(<LandingPage />);

    const hero = region("hero");
    expect(hero).toHaveTextContent("GitHub repository");
    expect(hero).not.toHaveTextContent("public GitHub repository");
    expect(hero).toHaveTextContent("local folder");
    expect(hero).toHaveTextContent("Markdown brief");
    expect(hero).toHaveTextContent("editable architecture map");
  });

  it("states the privacy boundary once", () => {
    render(<LandingPage />);

    const privacy = region("privacy");
    expect(within(privacy).getByRole("region", { name: /Network boundary/ })).toBeInTheDocument();
    expect(
      within(privacy)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent)
    ).toEqual(["No account", "Stays in your browser", "Your key, direct", "Open source"]);
    for (const id of AI_PROVIDER_IDS) {
      expect(privacy).toHaveTextContent(AI_PROVIDERS[id].name);
    }
    expect(within(privacy).getByRole("link", { name: "View on GitHub" })).toHaveAttribute(
      "href",
      SOURCE_URL
    );
  });

  it("embeds the interactive sandbox inside the features section", () => {
    render(<LandingPage />);

    const features = region("features");
    expect(within(features).getByTestId("landing-sandbox")).toBeInTheDocument();
    expect(within(features).getByRole("link", { name: "Open full workspace" })).toHaveAttribute(
      "href",
      "/project/new"
    );
  });

  it("closes with the conversion under its own heading", () => {
    push.mockClear();
    render(<LandingPage />);

    const closing = region("final-cta");
    expect(
      within(closing).getByRole("heading", {
        level: 2,
        name: "Make the next architecture decision visible",
      })
    ).toBeInTheDocument();
    expect(within(closing).getByRole("link", { name: "Start a map" })).toHaveAttribute(
      "href",
      "/project/new"
    );
    expect(
      within(closing).getByRole("link", { name: "Read the privacy boundary" })
    ).toHaveAttribute("href", "/privacy");

    const closingInput = within(closing).getByRole("textbox", { name: "Repository to map" });
    fireEvent.change(closingInput, { target: { value: "mwmdev/stackhatch" } });
    fireEvent.click(within(closing).getByRole("button", { name: "Map repository" }));
    expect(push).toHaveBeenCalledWith("/project/new?mode=repository#repo=mwmdev%2Fstackhatch");
  });

  it("keeps the public navigation and footer destinations", () => {
    render(<LandingPage />);

    const primary = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(primary).getByRole("link", { name: "Features" })).toHaveAttribute(
      "href",
      "/#features"
    );
    expect(
      screen.getByRole("button", { name: "Theme: Light. Change appearance" })
    ).toBeInTheDocument();

    const footer = screen.getByRole("navigation", { name: "Footer navigation" });
    expect(within(footer).getByRole("link", { name: "Help" })).toHaveAttribute("href", "/support");
    expect(within(footer).getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "/privacy"
    );
    expect(within(footer).getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
  });
});
