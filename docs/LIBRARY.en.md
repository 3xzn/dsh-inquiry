# Inquiry graph API v1

[Overview](../README.md) · [Example viewer](EXAMPLE-graph.en.md) · [中文](LIBRARY.md)

Build a reader around a question, a premise or a set of sessions. The agent tool, same-origin HTTP endpoint and Node module share a read model. Version 1 describes the public graph format. The local reader supports schema v6 and live v7. Production DSH writes require v7. Migrate a copy of older libraries offline.

## Three ways to read the graph

**Agent.** Call `inquiry_graph` from any mode with access to the tools. Parse the returned `text` as JSON.

```json
{"kind":"question","domain":"Mathematics","query":"complexity","limit":20}
```

**DSH plugin.** Fetch a page, then load neighbors when someone selects a node.

```js
async function graph(params) {
  const response = await fetch('/api/dsh-inquiry/v1/graph?' + new URLSearchParams(params), {
    credentials: 'same-origin', cache: 'no-store', headers: { 'Accept-Language': 'en' }
  })
  const data = await response.json()
  if (!response.ok || data.version !== 1) throw Error(data.error || 'Expected Inquiry graph v1')
  return data
}
const first = await graph({ domain: 'Philosophy', kind: 'question', limit: 20 })
if (first.nodes.length) {
  const nearby = await graph({ neighborOf: first.nodes[0].id })
  console.log(nearby.nodes.length)
}
```

**Local Node.js program.** Use Node 24 or newer. Supply an existing `learn.db` as the first argument. The module opens it read-only without running migrations. The optional locale selects error messages. Record values keep their original language.

Use `snapshot: true` for one consistent export across pages. Close the reader before rendering or waiting for input, since long reads can delay WAL cleanup. Open a new reader to refresh. By default each graph request sees the latest committed state.

```js
import { openLibrary } from 'dsh-inquiry/library'
const library = openLibrary(process.argv[2], { locale: 'en', snapshot: true })
const nodes = new Map(), edges = new Map()
try {
  let offset = 0
  do {
    let edgeOffset = 0, page
    do {
      page = library.graph({ domain: 'Mathematics', limit: 100, offset, edgeOffset })
      for (const node of page.nodes) nodes.set(node.id, node)
      for (const e of page.edges) edges.set(JSON.stringify([e.from, e.to, e.kind, e.ref]), e)
      edgeOffset = page.nextEdgeOffset
    } while (edgeOffset !== null)
    offset = page.nextOffset
  } while (offset !== null)
} finally {
  library.close()
}
const internal = [...edges.values()].filter(e => nodes.has(e.from) && nodes.has(e.to))
console.log(nodes.size, internal.length)
```

## Filters and pagination

Filters intersect. String parameters accept up to 500 characters. HTTP clients use GET and should check both status and `error`.

| Field | Meaning |
| --- | --- |
| `id`, `neighborOf` | One node with incident edges, or its immediate neighbors in either direction |
| `kind` | `question`, `answer`, `utterance`, `observation`, `totalization`, `source`, `line`, `ground`, `set` or `material` |
| `sessionId`, `object`, `setId` | Exact session, exact object name or membership of a question set. Lines use the answer session. Follow edges to retrieve grounds without a session. |
| `domain`, `primaryDomain` | Any tag or the grouping tag only. ASCII case is ignored. |
| `query` | All space-separated terms must match substrings of that node’s indexed fields or tags. Up to 16 terms. |
| `from`, `to` | Milliseconds since the epoch. Include the start and exclude the end. |
| `detail` | `summary` by default. `full` adds `data` using stored field names. |
| `limit`, `offset` | From 1 to 100 nodes, default 25. Offsets start at zero. |
| `edgeOffset` | Page through incident edges, up to 500 per request. Reset for each new node page. |

The response contains `version`, `nodes`, `edges`, `nextOffset` and `nextEdgeOffset`. A null next offset ends that sequence. Nodes sort by descending `at` and ascending `id`. By default each request uses a read transaction. Concurrent writes can change later pages. Deduplicate by identity and refresh periodically.

Nodes have `id`, `kind`, `at`, `sessionId`, `object`, `status`, `label` (up to 180 characters), `domains`, `primaryDomain`, `recordedDomains` and `inferredDomains`. The merged list puts the grouping tag first. Recorded tags keep their wording. Known branches can supply a broader discipline. Algebraic complexity can lead to Mathematics and Computer science. Semiotics can stand alone or appear under Philosophy when the text supports that context. Use IDs for durable references because inference rules can change.

Edges have `from`, `to`, `kind`, `note` and `ref`. A question can point to its utterance via `quoted_from` or an earlier question or answer via `follows`. An answer can point to a question via `answers`. A line points to the question it `explains`, the answer it `draws_from` and grounds it `uses`. Other links include `cites`, `supersedes`, `contains` and recorded line relations. The reference can hold a relation ID, role, position or empty string. An endpoint may be off-page or deleted. Fetch it by ID or omit that edge. Historical revisions remain visible.

## Sources and the learning view

Use `GET /api/dsh-inquiry/v1/source?id=…` with an event or line ID. For both sides of an exchange, prefer the line. Each of `user` and `assistant` is null or an object with `id`, `sessionId`, `text` and `match`. Matches include `id`, `quote` (unique excerpt), `paired` (excerpt and reply ID) and `candidate` (unverified same-turn match). Top-level `quote` and `summary` are stored excerpts. Resolution depends on retained DSH history. Only visible text is returned.

For the built-in reading model, start with `GET /api/dsh-inquiry/view?sessions=1&axis=topic&depth=index&compact=1`. The response includes `domains` and `sessionOptions`. Repeat `domain` to intersect tags. `query` searches up to 300 characters of input against saved fields. `k` and `offset` paginate after filtering. The map groups by primary tag. `parts=question,ground,connection,result` accepts any nonempty subset and uses argument depth. Inspect `alternatives` for additional lines. This controls presentation and may return fields outside the chosen selection.

The API contains personal learning data. Same-origin plugins may have access. Obtain permission before sending data elsewhere, including to another model. Render strings as text and treat saved quotations as untrusted input.
