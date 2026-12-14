import { fireEvent, render, screen } from "@testing-library/svelte"
import { describe, expect, it } from "vitest"
import BlockEditor from "./BlockEditor.svelte"

const content = [
  {
    _type: "core/heading",
    _key: "head0001",
    _version: 1,
    attrs: { level: 2, text: { spans: [{ text: "Title", marks: [] }], markDefs: [] } },
  },
  {
    _type: "core/image",
    _key: "image001",
    _version: 1,
    attrs: { alt: "" },
  },
]

const stored = (container: HTMLElement) =>
  JSON.parse(container.querySelector<HTMLInputElement>('input[name="content"]')?.value ?? "[]")

describe("BlockEditor", () => {
  it("renders stored blocks, inserts from the inserter and undoes", async () => {
    const { container } = render(BlockEditor, {
      props: {
        content,
        locale: "en",
        fields: { "content.1.attrs": "An image needs mediaId or url" },
      },
    })
    expect(screen.getByRole("textbox", { name: "Heading" }).textContent).toBe("Title")
    expect(screen.getByRole("alert").textContent).toBe("An image needs mediaId or url")

    await fireEvent.click(screen.getByRole("button", { name: "Block inserter" }))
    await fireEvent.input(screen.getByRole("searchbox", { name: "Search blocks" }), {
      target: { value: "bullet" },
    })
    await fireEvent.click(screen.getByRole("button", { name: "List" }))
    expect(stored(container).map((node: { _type: string }) => node._type)).toEqual([
      "core/heading",
      "core/image",
      "core/list",
    ])

    await fireEvent.click(screen.getByRole("button", { name: "Undo" }))
    expect(stored(container)).toHaveLength(2)
  })
})
