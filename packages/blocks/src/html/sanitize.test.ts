import { describe, expect, it } from "vitest"
import { sanitizeHtml } from "./sanitize.ts"

describe("sanitizeHtml", () => {
  it("keeps allowed markup", () => {
    expect(sanitizeHtml('<p class="x">Hi <strong>there</strong> &amp; you</p>')).toBe(
      "<p>Hi <strong>there</strong> &amp; you</p>",
    )
    expect(sanitizeHtml('<a href="/a" target="_blank">x</a>')).toBe(
      '<a href="/a" target="_blank" rel="noopener noreferrer">x</a>',
    )
  })

  it.each([
    ["<script>alert(1)</script>ok", "ok"],
    ["<style>body{}</style>ok", "ok"],
    ['<img src="x" onerror="alert(1)">', '<img src="x">'],
    ['<a href="javascript:alert(1)">x</a>', "<a>x</a>"],
    ['<a href="java&#x09;script:alert(1)">x</a>', '<a href="java&amp;#x09;script:alert(1)">x</a>'],
    ['<iframe src="https://evil"></iframe>ok', "ok"],
    ["<svg><script>alert(1)</script></svg>ok", "ok"],
    ["<!-- <script>alert(1)</script> -->ok", "ok"],
    ["<img src=x onerror=alert(1)", "&lt;img src=x onerror=alert(1)"],
    ['<div style="background:url(javascript:x)">a</div>', "<div>a</div>"],
    ["<b>open", "<b>open</b>"],
    ["</div>stray", "stray"],
    ["<p><em>unclosed</p>", "<p><em>unclosed</em></p>"],
    ['<img src="mailto:x">', "<img>"],
  ])("sanitises %j", (input, output) => expect(sanitizeHtml(input)).toBe(output))
})
