import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SearchBar from "@/components/SearchBar";
import { addToSearchIndex, clearSearchIndex } from "@/services/searchService";

beforeEach(() => {
  clearSearchIndex();
  addToSearchIndex([
    {
      title: "Ransomware hits hospital",
      link: "https://example.com/1",
      contentSnippet: "LockBit affiliate",
      feedTitle: "Example Feed",
    },
  ]);
});

describe("SearchBar", () => {
  it("shows results for a query and links open in a new tab", () => {
    render(<SearchBar />);
    fireEvent.change(screen.getByPlaceholderText(/search all news sources/i), { target: { value: "ransomware" } });
    fireEvent.click(screen.getByRole("button", { name: /search/i }));

    const link = screen.getByRole("link", { name: /ransomware hits hospital/i });
    expect(link).toHaveAttribute("href", "https://example.com/1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("searches on Enter and reports empty results", () => {
    render(<SearchBar />);
    const input = screen.getByPlaceholderText(/search all news sources/i);
    fireEvent.change(input, { target: { value: "zzz-nothing" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText(/no results found/i)).toBeInTheDocument();
  });

  it("clearing the query notifies the parent so the same keyword can be searched again", () => {
    const onChange = vi.fn();
    render(<SearchBar searchQuery="" onSearchQueryChange={onChange} />);
    const input = screen.getByPlaceholderText(/search all news sources/i);
    fireEvent.change(input, { target: { value: "ransomware" } });
    expect(onChange).toHaveBeenCalledWith("ransomware");

    fireEvent.click(screen.getAllByRole("button")[0]);
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("runs a search when a watchlist keyword arrives from the parent", () => {
    render(<SearchBar searchQuery="lockbit" />);
    expect(screen.getByText(/1 Results for "lockbit"/i)).toBeInTheDocument();
  });
});
