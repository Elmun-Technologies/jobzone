import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { RegionPicker } from "@/components/home/region-picker";

afterEach(() => cleanup());

const OPTIONS = [
  { value: "", label: "Barcha hududlar" },
  { value: "Toshkent shahri", label: "Toshkent shahri" },
  { value: "Andijon", label: "Andijon" },
  { value: "Samarqand", label: "Samarqand" },
  { value: "Surxondaryo", label: "Surxondaryo" },
];

function setup() {
  const { container } = render(
    <form>
      <RegionPicker label="Hudud" options={OPTIONS} />
    </form>,
  );
  const combo = screen.getByRole("combobox", { name: "Hudud" });
  const hidden = container.querySelector(
    'input[name="region"]',
  ) as HTMLInputElement;
  return { combo, hidden };
}

const activeLabel = (combo: HTMLElement) => {
  const id = combo.getAttribute("aria-activedescendant");
  return id ? document.getElementById(id)?.textContent : null;
};

describe("home region picker", () => {
  it("starts closed on all regions with an empty region value", () => {
    const { combo, hidden } = setup();
    expect(combo).toHaveAttribute("aria-expanded", "false");
    expect(combo).toHaveTextContent("Barcha hududlar");
    expect(hidden.value).toBe("");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("opens with Enter, moves with arrows/Home/End and picks with Enter", () => {
    const { combo, hidden } = setup();
    fireEvent.keyDown(combo, { key: "Enter" });
    expect(combo).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("option")).toHaveLength(OPTIONS.length);
    expect(activeLabel(combo)).toBe("Barcha hududlar");

    fireEvent.keyDown(combo, { key: "ArrowDown" });
    fireEvent.keyDown(combo, { key: "ArrowDown" });
    expect(activeLabel(combo)).toBe("Andijon");
    fireEvent.keyDown(combo, { key: "End" });
    expect(activeLabel(combo)).toBe("Surxondaryo");
    fireEvent.keyDown(combo, { key: "Home" });
    fireEvent.keyDown(combo, { key: "ArrowDown" });
    expect(activeLabel(combo)).toBe("Toshkent shahri");

    fireEvent.keyDown(combo, { key: "Enter" });
    expect(combo).toHaveAttribute("aria-expanded", "false");
    expect(combo).toHaveTextContent("Toshkent shahri");
    expect(hidden.value).toBe("Toshkent shahri");

    // Reopening starts on the chosen row, which is marked selected.
    fireEvent.keyDown(combo, { key: " " });
    expect(activeLabel(combo)).toBe("Toshkent shahri");
    expect(
      screen.getByRole("option", { name: "Toshkent shahri" }),
    ).toHaveAttribute("aria-selected", "true");
  });

  it("Escape closes without changing the value and keeps focus", () => {
    const { combo, hidden } = setup();
    combo.focus();
    fireEvent.keyDown(combo, { key: "ArrowDown" });
    fireEvent.keyDown(combo, { key: "End" });
    fireEvent.keyDown(combo, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(hidden.value).toBe("");
    expect(document.activeElement).toBe(combo);
  });

  it("jumps by first letter", () => {
    const { combo, hidden } = setup();
    fireEvent.keyDown(combo, { key: "s" });
    expect(combo).toHaveAttribute("aria-expanded", "true");
    expect(activeLabel(combo)).toBe("Samarqand");
    fireEvent.keyDown(combo, { key: "s" });
    expect(activeLabel(combo)).toBe("Surxondaryo");
    fireEvent.keyDown(combo, { key: "Enter" });
    expect(hidden.value).toBe("Surxondaryo");
  });

  it("picks a row by click and closes on an outside press", () => {
    const { combo, hidden } = setup();
    fireEvent.click(combo);
    fireEvent.click(screen.getByRole("option", { name: "Andijon" }));
    expect(hidden.value).toBe("Andijon");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    fireEvent.click(combo);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(hidden.value).toBe("Andijon");
  });
});
