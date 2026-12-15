// Site-builder skill package (docs/09 §4): AI Access offers a downloadable zip with a ready MCP
// client config and SKILL.md describing the tool workflow, block JSON and auth rules.
import { requireCan, type ServiceContext } from "./context.ts"
import { createZip } from "./zip.ts"

export const MCP_SKILL_FILENAME = "wordastro-mcp-skill.zip"

export interface SkillFile {
  name: string
  content: string
}

function trimOrigin(origin: string): string {
  return origin.replace(/\/+$/, "")
}

/** Files of the skill package; exported so tests and docs share one source of truth. */
export function mcpSkillFiles(origin: string): SkillFile[] {
  const base = trimOrigin(origin)
  const endpoint = `${base}/wa-api/mcp`
  const discovery = `${base}/.well-known/oauth-protected-resource`
  const config = JSON.stringify(
    {
      mcpServers: {
        wordastro: {
          type: "http",
          url: endpoint,
          headers: { Authorization: "Bearer wa_REPLACE_WITH_API_TOKEN" },
        },
      },
    },
    null,
    2,
  )
  const skill = `---
name: wordastro-site-builder
description: Plan, build and maintain a website on a WordAstro site through its MCP server.
---

# WordAstro site builder

Use this skill when the user wants to create, redesign or fill a WordAstro website.

## Connect

- MCP endpoint: \`${endpoint}\`
- OAuth discovery: \`${discovery}\` (OAuth 2.1 with PKCE and device flow are supported)
- Or create an Application Password (API token) in the WordAstro profile and put it in \`mcp.json\`.
- Local stdio bridge:

\`\`\`sh
bun packages/mcp/src/bridge.ts --url ${base} --token wa_...
\`\`\`

## Workflow

1. Read the current site with \`site.getInfo\`, \`schema.listCollections\`, \`schema.getCollection\`
   and \`patterns.list\` so you reuse existing collections, fields and patterns.
2. Plan the site with \`site.plan\` (brief, optional locale). Review title, tagline, palette, hero,
   sections and planned pages with the user.
3. Build with \`site.build\` (brief plus the approved plan). This validates and saves the home
   design, updates site settings, creates draft pages and assigns a primary menu when it is empty.
4. Fill content with \`content.create\`, \`content.update\` and \`content.publish\`. Use
   \`content.list\` / \`content.get\` / \`search.query\` to look things up first.
5. Customize fields with \`fields.listGroups\`, \`fields.saveGroup\` and \`schema.getCollection\`.
6. Adjust navigation with \`menus.get\` / \`menus.set\` (use \`replace: true\` to rewrite a menu).
7. Improve search results with \`seo.get\` / \`seo.update\` / \`seo.analyze\`, and manage
   \`seo.listRedirects\` / \`seo.createRedirect\` / \`seo.list404\`.

## Block JSON

Design blocks are JSON arrays of nodes:

\`\`\`json
{
  "_type": "core/group",
  "_key": "k3x9a2",
  "_version": 1,
  "attrs": { "tagName": "div" },
  "className": "flex flex-col gap-4",
  "children": [
    {
      "_type": "core/heading",
      "_key": "k3x9a3",
      "_version": 1,
      "attrs": { "level": 2, "text": { "spans": [{ "text": "About us" }] } }
    }
  ]
}
\`\`\`

Read \`wa://blocks\` for the core block catalog. Only use Tailwind-like classes that exist in the
site style validator; rich text uses \`{ "spans": [{ "text": "...", "marks": [] }] }\`.

## Auth and limits

- Effective permissions = token/OAuth scopes intersected with the user's role.
- OAuth scopes: \`full\`, \`content\`, \`media\`, \`appearance\`, \`plugins\`, \`cache\`, \`seo\`,
  \`settings\`, \`users\`, or \`mcp\` (alias for \`full\`).
- Tool calls are rate limited per token: 60 read calls/min and 20 write calls/min.
- Changes made through MCP are recorded as revisions; inspect them before overwriting user work.
`
  const readme = `# WordAstro MCP skill package

- \`mcp.json\` — remote HTTP MCP configuration (replace the bearer token).
- \`SKILL.md\` — skill instructions for planning, building and updating the site.
`
  return [
    { name: "SKILL.md", content: skill },
    { name: "mcp.json", content: `${config}\n` },
    { name: "README.md", content: readme },
  ]
}

/** Zip bytes of the site-builder skill package for the AI Access screen. */
export function mcpSkillZip(ctx: ServiceContext, origin: string): Uint8Array {
  requireCan(ctx, "ai:use")
  return createZip(mcpSkillFiles(origin))
}
