import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useCallback, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { useModal } from "@/hooks/use-modal";

function Example() {
  const [open, setOpen] = useState(false);
  const dismiss = useCallback(() => setOpen(false), []);
  const ref = useModal(open, dismiss);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <button>Outside</button>
      {open && (
        <div ref={ref} role="dialog" aria-label="Test" tabIndex={-1}>
          <button onClick={dismiss}>Close</button>
          <button>Last</button>
        </div>
      )}
    </>
  );
}

afterEach(() => cleanup());

describe("modal keyboard behavior", () => {
  it("moves and traps focus, closes on Escape, and restores focus and scroll", () => {
    document.body.style.overflow = "auto";
    render(<Example />);
    const trigger = screen.getByText("Open");
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByText("Close")).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(screen.getByText("Last")).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(screen.getByText("Close")).toHaveFocus();
    screen.getByText("Outside").focus();
    expect(screen.getByText("Close")).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe("auto");
    document.body.style.overflow = "";
  });
});
