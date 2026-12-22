"""Tests docs_index.py: python3 skills/project-docs/scripts/docs_index_test.py"""
import contextlib
import io
import tempfile
import unittest
from pathlib import Path

import docs_index

GOOD = "---\nsummary: One line.\nstatus: current\narea: ui\n---\n# Title\n\nBody.\n"


def run(root, *args):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = docs_index.main(["--root", str(root), *args])
    return code, out.getvalue()


class ReadHead(unittest.TestCase):
    def head(self, text):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "a.md"
            path.write_text(text)
            return docs_index.read_head(path)

    def test_front_matter_summary_and_status(self):
        self.assertEqual(self.head(GOOD), ("Title", "One line.", "current"))

    def test_summary_comment_beats_the_first_prose_line(self):
        text = "# Product\n\n<!-- tool:schema 1 -->\n<!-- summary: Who it is for. -->\n\n## Platform\n\ndesktop\n"
        self.assertEqual(self.head(text)[1], "Who it is for.")

    def test_first_prose_line_without_bold_markers(self):
        self.assertEqual(self.head("# T\n\nRules for **the app**.\n")[1], "Rules for the app.")

    def test_long_summary_is_cut(self):
        summary = self.head("# T\n\n" + "word " * 60 + "\n")[1]
        self.assertTrue(summary.endswith("...") and len(summary) == docs_index.SUMMARY_MAX + 3)


class Index(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name)

    def write(self, name, text):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def test_lists_top_level_docs_subfolders_agents_and_skills_with_relative_links(self):
        self.write("AGENTS.md", "# Agents\n\nHow to work here.\n")
        self.write("docs/a.md", GOOD)
        self.write("docs/playbook/b.md", GOOD.replace("Title", "Playbook B"))
        self.write(".claude/agents/r.md", "---\nname: r\ndescription: Reviews.\n---\n# R\n")
        self.write(".claude/skills/s/SKILL.md", "---\nname: s\ndescription: Does s.\n---\n# S\n")
        self.assertEqual(run(self.root)[0], 0)
        text = (self.root / "docs/INDEX.md").read_text()
        for expected in ("[AGENTS.md](../AGENTS.md)", "[docs/a.md](a.md)", "[docs/playbook/b.md](playbook/b.md)",
                         "## docs/playbook", "[.claude/agents/r.md](../.claude/agents/r.md)", "Does s."):
            self.assertIn(expected, text)
        self.assertNotIn("docs/INDEX.md]", text)

    def test_check_passes_on_a_fresh_index_and_fails_when_stale(self):
        self.write("docs/a.md", GOOD)
        run(self.root)
        self.assertEqual(run(self.root, "--check"), (0, ""))
        self.write("docs/b.md", GOOD)
        code, output = run(self.root, "--check")
        self.assertEqual(code, 1)
        self.assertIn("out of date", output)

    def test_check_fails_without_an_index(self):
        self.write("docs/a.md", GOOD)
        self.assertEqual(run(self.root, "--check")[0], 1)

    def test_check_names_a_doc_without_front_matter_and_one_with_a_bad_status(self):
        self.write("docs/plain.md", "# Plain\n\nNo front matter.\n")
        self.write("docs/odd.md", GOOD.replace("current", "wip"))
        self.write("docs/old.md", GOOD.replace("current", "superseded-by: docs/new.md"))
        run(self.root)
        code, output = run(self.root, "--check")
        self.assertEqual(code, 1)
        self.assertIn("docs/plain.md: no summary/status/area front matter", output)
        self.assertIn("docs/odd.md: status 'wip'", output)
        self.assertNotIn("docs/old.md", output)

    def test_check_accepts_a_summary_comment_in_place_of_front_matter(self) -> None:
        self.write("docs/tool.md", "# Tool\n\n<!-- summary: Who it is for. -->\n\nBody.\n")
        run(self.root)
        self.assertEqual(run(self.root, "--check"), (0, ""))
        self.write("docs/empty.md", "# Empty\n\n<!-- summary:  -->\n\nBody.\n")
        run(self.root)
        code, output = run(self.root, "--check")
        self.assertEqual(code, 1)
        self.assertIn("docs/empty.md: no summary/status/area front matter", output)


if __name__ == "__main__":
    unittest.main()
