# From a mathematics discussion to an interactive graph

**Try the bundled [Atlas project](../examples/atlas/README.md).** Open the fictional example or export a selected slice of your library as interactive HTML, JSON and linked notes.

[Read the graph API](LIBRARY.en.md) · [Original walkthrough in Chinese](EXAMPLE-graph.md)

The December 22, 2026 experiment began with 18 mathematics questions. One explanation refined an argument about logic, so following that relationship brought a nineteenth question into the selection. The result was a collection of 20 Markdown notes, including an overview, and a separate offline viewer. The repository includes screenshots. The private snapshot, generated files and project-specific scripts stay outside it.

## One selection, two ways to read

Each note preserved the question, the recorded response, the reasoning, unresolved issues and the IDs needed to return to the evidence. A generated section listed the relationships at both ends of each edge. Obsidian also draws links from the prose and the surrounding vault. That explains why more links appear here than in the standalone graph.

![Obsidian links the selected notes to existing work](example-math-obsidian.png)

The viewer grouped 19 questions into seven groups. Its 20 relationships distinguish explicit links between lines, continuations identified in the source, shared sessions or rounds and editorial comparisons. Only a recorded relation can be treated as one supplied by the library. Editorial links need a note explaining the choice.

![The question graph with seven groups](example-math-graph.png)

Select a node to keep the immediate neighborhood visible and open a detail panel. It shows the original question, saved answer, reasoning, unresolved issues and related notes. The graph shifts to keep the selected node clear of the panel.

![Selecting one question opens its supporting records](example-math-graph-detail.png)

The optional grounds layer adds 29 grounds and 37 references. A shared premise can connect explanations that seemed unrelated when read in order.

![The grounds layer reveals reused evidence](example-math-graph-grounds.png)

## Building another reader

1. Define your selection and note the snapshot date. This experiment read a local read-only snapshot. For a portable tool, use the [public readers](LIBRARY.en.md) and fetch additional neighbors by ID.
2. Assign stable keys to questions. Keep source IDs, group, status and evidence for each relation. Distinguish your own comparisons from recorded links.
3. Generate note links and a graph from the same node and edge lists. Preserve uncertainty. In this example, all lines were still proposed. A saved answer alone tells you nothing about whether the learner understood it.
4. Embed the selected data, script and styles for offline viewing. Rebuild when the source changes. A self-contained file includes the actual data, so review its contents before sharing.
5. Verify the counts, both endpoints of each edge, all ground references and note links. Try node selection, search, local focus, group filters, the grounds layer, zoom, dragging, keyboard dismissal, deep links and the narrow-screen drawer.

The example used a custom mapping and layout. The plugin provides the records and relationships. A new topic needs its own editorial decisions.
