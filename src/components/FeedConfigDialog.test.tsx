import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Dialog } from "@/components/ui/dialog";
import FeedConfigDialog from "@/components/FeedConfigDialog";

const renderDialog = (props: Partial<React.ComponentProps<typeof FeedConfigDialog>> = {}) => {
  const onSave = props.onSave ?? vi.fn();
  const onClose = props.onClose ?? vi.fn();
  render(
    <Dialog open>
      <FeedConfigDialog feedUrl="" title="" description="" {...props} onSave={onSave} onClose={onClose} />
    </Dialog>
  );
  return { onSave, onClose };
};

const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => vi.clearAllMocks());

describe("FeedConfigDialog", () => {
  it("saves a valid new feed and closes", () => {
    const onSave = vi.fn().mockReturnValue(true);
    const onClose = vi.fn();
    renderDialog({ onSave, onClose });

    fill(/feed title/i, "My Feed");
    fill(/feed url/i, "https://example.com/rss ");
    fireEvent.click(screen.getByRole("button", { name: /add feed/i }));

    expect(onSave).toHaveBeenCalledWith({ feedUrl: "https://example.com/rss", title: "My Feed", description: undefined });
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the dialog open when the parent rejects a duplicate", () => {
    const onSave = vi.fn().mockReturnValue(false);
    const onClose = vi.fn();
    renderDialog({ onSave, onClose });

    fill(/feed title/i, "Dupe");
    fill(/feed url/i, "https://example.com/rss");
    fireEvent.click(screen.getByRole("button", { name: /add feed/i }));

    expect(onClose).not.toHaveBeenCalled();
  });

  it("requires a title and URL", () => {
    const { onSave } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: /add feed/i }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("rejects unsafe URLs", () => {
    const { onSave } = renderDialog();
    fill(/feed title/i, "Bad");
    fill(/feed url/i, "javascript:alert(1)");
    fireEvent.click(screen.getByRole("button", { name: /add feed/i }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("prefills existing config and closes after saving changes", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    renderDialog({ feedUrl: "https://old.example/feed", title: "Old", description: "desc", onSave, onClose });

    expect(screen.getByLabelText(/feed url/i)).toHaveValue("https://old.example/feed");
    fill(/feed title/i, "New title");
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ title: "New title", feedUrl: "https://old.example/feed" })
    );
    expect(onClose).toHaveBeenCalled();
  });
});
