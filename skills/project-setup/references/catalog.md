# Tool catalog by project type

Starting points for the selection step in `SKILL.md`. Mark an item recommended only when the survey shows the
project uses it. Names are what a Claude Code marketplace lists; drop any entry the user's setup
does not have installed, or say where to get it. In the `necturalabs` marketplace: `web-design-guidelines`,
`modern-web-guidance`, `apple-design`, `vercel-react-best-practices`, `security-audit`, `netlify-deploy`, `cloudflare-dns` and the
connectors. `impeccable` comes from its own project, https://github.com/pbakaus/impeccable.

| Project type | Recommended | Offer |
|---|---|---|
| Web app or site | the frontend suite (`impeccable`, `web-design-guidelines` and `modern-web-guidance`, Chrome's guides for modern HTML, CSS and client-side JavaScript, used with `app-ui-design`, which the `necturalabs` plugin carries; `modern-web-guidance@necturalabs` leaves out upstream's `chrome-extensions`), `vercel-react-best-practices` for React or Next.js, browser automation | `apple-design` where the site borrows Apple's guidelines, UI/UX design-intelligence skills, Sentry, the host's single-skill plugin (below) |
| Backend or API | the language server for its language, a security-review skill, error tracking | cloud-platform skills for its host |
| CLI or library | the language server, `testing`, `independent-review` | release and packaging skills |
| Game or interactive 3D | what `game-development` settled with the user: the engine's own agent plugin and MCP server (Unity, Godot, Unreal), Blender MCP for modelling, `impeccable` for the look, `fab` for assets | the generation services the user picked there (Meshy, Tripo, Higgsfield, ElevenLabs) |
| Data or ML | the language server, notebook tooling the project already uses | local model and GPU tooling |
| Desktop or mobile | the framework's skills and language server, the frontend suite with `apple-design` (Apple's Human Interface Guidelines, for any native app) | store and signing tooling |
| Infrastructure | a security-review skill, the cloud provider's skills | browser automation for dashboards |
| Docs or content | `project-docs`, a link and prose checker the repo already has | publishing-platform skills |

Always offered: `agent-instructions` for the instruction file, `testing`, `independent-review`,
`backlog-maintenance` for GitHub issues, `debugging`. For a game also `game-development`, which comes back at each milestone.

Host platform skills come as single-skill plugins, since Claude Code cannot switch off individual
plugin skills: `netlify-deploy` (create, configure and check a site) and `cloudflare-dns` (DNS). Offer one only for the host the
project uses. React rules come as `vercel-react-best-practices`.

Language servers follow the languages found in the survey: TypeScript or JavaScript
(`typescript-native-lsp@necturalabs`), Python, Rust (`rust-analyzer-lsp`), Go, C or C++
(`clangd-lsp`), C# (`csharp-lsp`), Java or Kotlin, Lua (`lua-lsp`), and so on, from
`claude-plugins-official` unless noted. Enable only those the
project needs, at project scope (`claude plugin enable <id> --scope project`), installing any that is missing first.
