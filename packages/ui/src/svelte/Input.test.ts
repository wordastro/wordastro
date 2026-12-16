import { render, screen } from "@testing-library/svelte"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import Input from "./Input.svelte"
import InputBindHost from "./InputBindHost.svelte"

describe("Input.svelte", () => {
  it("renders the Astro input contract and forwards oninput", async () => {
    const oninput = vi.fn()
    render(Input, { props: { value: "hello", size: "sm", oninput } })
    const input = screen.getByRole("textbox") as HTMLInputElement
    expect(input.getAttribute("data-slot")).toBe("input")
    expect(input.getAttribute("data-size")).toBe("sm")
    expect(input.value).toBe("hello")
    await userEvent.type(input, "!")
    expect(oninput).toHaveBeenCalled()
  })

  it("updates the bound value while typing", async () => {
    render(InputBindHost)
    const input = screen.getByRole("textbox")
    await userEvent.type(input, "bc")
    expect(screen.getByTestId("bound").textContent).toBe("abc")
  })
})
