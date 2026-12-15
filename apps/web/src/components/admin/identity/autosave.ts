// Client-side autosave for Appearance → Identity: debounced PATCH /wa-api/options with status
// indicator and live iframe refresh (Svelte islands/handlers live in the panel Astro component).
export function initIdentityAutosave(): void {
  const form = document.querySelector<HTMLFormElement>("[data-identity-form]")
  const status = document.querySelector<HTMLElement>("[data-identity-status]")
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let saveSeq = 0
  const setStatus = (state: "saving" | "saved" | "error") => {
    if (!status) return
    status.dataset.state = state
    status.textContent =
      state === "saving"
        ? (status.dataset.saving ?? "Saving…")
        : state === "error"
          ? (status.dataset.error ?? "Could not save.")
          : (status.dataset.saved ?? "Saved")
    status.classList.toggle("text-destructive", state === "error")
  }
  const payload = () => {
    if (!form) return {}
    const value = (name: string) =>
      (form.querySelector<HTMLInputElement>(`[name="${name}"]`)?.value ?? "").trim()
    return {
      "site:blogname": value("blogname"),
      "site:blogdescription": value("blogdescription"),
      "site:logo": value("logo"),
      "site:site_icon": value("site_icon"),
    }
  }
  const flush = async () => {
    const mine = ++saveSeq
    setStatus("saving")
    try {
      const response = await fetch("/wa-api/options", {
        method: "PATCH",
        headers: { "content-type": "application/json", "X-WA-Request": "1" },
        body: JSON.stringify(payload()),
      })
      if (mine !== saveSeq) return
      setStatus(response.ok ? "saved" : "error")
      if (response.ok) {
        document
          .querySelector<HTMLIFrameElement>("[data-identity-preview]")
          ?.contentWindow?.location.reload()
      }
    } catch {
      if (mine === saveSeq) setStatus("error")
    }
  }
  const schedule = () => {
    setStatus("saving")
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = undefined
      void flush()
    }, 600)
  }
  form?.addEventListener("input", schedule)
  form?.addEventListener("change", schedule)
  const emitChange = (input: HTMLInputElement) => {
    input.dispatchEvent(new Event("input", { bubbles: true }))
  }
  const setValue = (kind: string, url: string) => {
    const input = document.querySelector<HTMLInputElement>(`[data-identity-input="${kind}"]`)
    if (!input) return
    input.value = url
    emitChange(input)
  }
  const showSelected = (kind: string, url: string) => {
    const input = document.querySelector<HTMLInputElement>(`[data-identity-input="${kind}"]`)
    const wrapper = input?.closest("div")
    if (!wrapper) return
    wrapper.querySelector("[data-media-row]")?.remove()
    if (!url) return
    const row = document.createElement("div")
    row.dataset.mediaRow = kind
    row.className = "mb-1 flex items-center gap-3 rounded-xs border border-wa-nav-tab p-2"
    const image = document.createElement("img")
    image.src = url
    image.alt = ""
    image.className = "size-12 rounded-xs object-contain"
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "text-admin-xs text-primary underline"
    remove.textContent = "Remove"
    remove.addEventListener("click", () => {
      setValue(kind, "")
      showSelected(kind, "")
    })
    row.append(image, remove)
    const picker = wrapper.querySelector('[data-slot="dialog"]')
    if (picker) wrapper.insertBefore(row, picker)
    else wrapper.append(row)
  }
  document.querySelectorAll<HTMLButtonElement>("[data-pick-media]").forEach((button) => {
    button.addEventListener("click", () => {
      const picker = button.closest<HTMLElement>("[data-media-picker]")
      const kind = picker?.dataset.mediaPicker ?? ""
      if (!kind) return
      const url = button.dataset.url ?? ""
      setValue(kind, url)
      showSelected(kind, url)
      picker?.querySelector<HTMLButtonElement>('[data-slot="dialog-close"]')?.click()
    })
  })
  document.querySelectorAll<HTMLElement>("[data-media-dialog]").forEach((dialog) => {
    const search = dialog.querySelector<HTMLInputElement>("[data-media-search]")
    const items = [...dialog.querySelectorAll<HTMLElement>("[data-pick-media]")]
    const empty = dialog.querySelector<HTMLElement>("[data-media-empty]")
    if (!search) return
    const filter = () => {
      const term = search.value.trim().toLowerCase()
      let shown = 0
      for (const item of items) {
        const match = !term || (item.dataset.label ?? "").toLowerCase().includes(term)
        item.hidden = !match
        if (match) shown += 1
      }
      if (empty) empty.hidden = shown > 0 || items.length === 0
    }
    search.addEventListener("input", filter)
    filter()
  })
  document.querySelectorAll<HTMLButtonElement>("[data-clear-media]").forEach((button) => {
    button.addEventListener("click", () => {
      const kind = button.dataset.clearMedia ?? ""
      setValue(kind, "")
      showSelected(kind, "")
    })
  })
}
