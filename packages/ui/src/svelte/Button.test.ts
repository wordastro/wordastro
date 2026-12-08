import { render, screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { createRawSnippet } from "svelte"
import { describe, expect, it, vi } from "vitest"
import Button from "./Button.svelte"

const children = createRawSnippet(() => ({ render: () => "<span>Save</span>" }))

describe("Button.svelte", () => {
  it("renders the Astro button contract", () => {
    render(Button, { props: { children } })
    const button = screen.getByRole("button")
    expect(button.getAttribute("data-slot")).toBe("button")
    expect(button.getAttribute("data-variant")).toBe("default")
    expect(button.getAttribute("data-size")).toBe("default")
    expect(button.classList.contains("bg-primary")).toBe(true)
    expect(button.textContent).toContain("Save")
  })

  it("applies variant and size classes", () => {
    render(Button, { props: { variant: "outline", size: "sm", children } })
    const button = screen.getByRole("button")
    expect(button.classList.contains("border-primary")).toBe(true)
    expect(button.classList.contains("h-6")).toBe(true)
  })

  it("renders an anchor when href is set", () => {
    render(Button, { props: { href: "/wa-admin", children } })
    const link = screen.getByRole("link")
    expect(link.getAttribute("href")).toBe("/wa-admin")
    expect(link.getAttribute("data-slot")).toBe("button")
  })

  it("forwards click events", async () => {
    const onclick = vi.fn()
    render(Button, { props: { onclick, children } })
    await userEvent.click(screen.getByRole("button"))
    expect(onclick).toHaveBeenCalledOnce()
  })
})
