import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Watchlist from "@/components/Watchlist";
import { addToSearchIndex, clearSearchIndex } from "@/services/searchService";

beforeEach(() => {
  localStorage.clear();
  clearSearchIndex();
  addToSearchIndex([
    { title: "LockBit ransomware returns", link: "https://example.com/1", contentSnippet: "ransomware" },
    { title: "Phishing kit spotted", link: "https://example.com/2", contentSnippet: "credential theft" },
  ]);
});

const openAdd = () => fireEvent.click(screen.getByRole("button", { name: /add/i }));

describe("Watchlist", () => {
  it("adds a keyword, persists it and shows the match count", async () => {
    render(<Watchlist />);
    openAdd();
    fireEvent.change(await screen.findByTestId("watchlist-keyword-input"), { target: { value: "LockBit" } });
    fireEvent.keyDown(screen.getByTestId("watchlist-keyword-input"), { key: "Enter" });

    await waitFor(() => expect(screen.getByRole("button", { name: "lockbit" })).toBeInTheDocument());
    expect(JSON.parse(localStorage.getItem("watchlist") || "[]")).toEqual(["lockbit"]);
    await waitFor(() => expect(screen.getByText("1")).toBeInTheDocument());
  });

  it("loads stored keywords on mount and removes them again", async () => {
    localStorage.setItem("watchlist", JSON.stringify(["phishing"]));
    render(<Watchlist />);
    const keyword = await screen.findByRole("button", { name: "phishing" });
    expect(keyword).toBeInTheDocument();

    // The X button next to the keyword chip
    const chip = keyword.parentElement as HTMLElement;
    fireEvent.click(chip.querySelectorAll("button")[1]);
    await waitFor(() => expect(screen.queryByRole("button", { name: "phishing" })).not.toBeInTheDocument());
    expect(JSON.parse(localStorage.getItem("watchlist") || "[]")).toEqual([]);
  });

  it("sends the clicked keyword to the search bar", async () => {
    localStorage.setItem("watchlist", JSON.stringify(["phishing"]));
    const onKeywordClick = vi.fn();
    render(<Watchlist onKeywordClick={onKeywordClick} />);
    fireEvent.click(await screen.findByRole("button", { name: "phishing" }));
    expect(onKeywordClick).toHaveBeenCalledWith("phishing");
  });

  it("remembers the minimised state", async () => {
    const { unmount } = render(<Watchlist />);
    const minimize = screen.getAllByRole("button").find(b => b.querySelector("svg.lucide-minus"));
    fireEvent.click(minimize!);
    await waitFor(() => expect(localStorage.getItem("watchlist-minimized")).toBe("true"));
    unmount();

    render(<Watchlist />);
    expect(screen.getByText("👀")).toBeInTheDocument();
  });
});
