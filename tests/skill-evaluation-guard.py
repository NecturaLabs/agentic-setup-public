#!/usr/bin/env python3
"""Asserts what skills/skill-evaluation/scripts/evaluate.py promises: it freezes a copy and leaves the skill alone, names each structural
fault, writes a brief that judges can follow, adds up only complete results, and says 100 only when two judges gave it to the current text.
Offline: the public rubric is a stand-in, and nothing is fetched."""
import contextlib
import importlib.util
import io
import json
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).resolve().parent.parent / "skills/skill-evaluation/scripts/evaluate.py"
spec = importlib.util.spec_from_file_location("evaluate", SCRIPT)
evaluate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evaluate)

GOOD = """---
name: sample
description: >-
  Turns bills into a spreadsheet.
  Use when the user mentions bills.
---

# Sample

Read [one](references/one.md#part) and see [the site](https://example.com/x.md).
"""


class Evaluate(unittest.TestCase):
    def setUp(self):
        sandbox = tempfile.TemporaryDirectory()
        self.addCleanup(sandbox.cleanup)
        self.root = Path(sandbox.name).resolve()
        self.skill, self.work = self.root / "sample", self.root / "work"
        (self.skill / "references").mkdir(parents=True)
        (self.skill / "SKILL.md").write_text(GOOD)
        (self.skill / "references/one.md").write_text("# One\n")
        refuse = mock.patch.object(evaluate.urllib.request, "urlopen", side_effect=AssertionError("the network was used"))
        refuse.start()
        self.addCleanup(refuse.stop)

    def run_script(self, *arguments):
        out, err = io.StringIO(), io.StringIO()
        with mock.patch("sys.argv", ["evaluate.py", *map(str, arguments)]), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = evaluate.main()
        return code, out.getvalue(), err.getvalue()

    def prepare(self, *extra):
        code, out, err = self.run_script("prepare", self.skill, self.work, "--rubric", "own", *extra)
        self.assertEqual((code, err), (0, ""))
        return out

    def judge(self, name, number=1, **changed):
        result = {part: {key: {"score": changed.get(key, 5), "reason": f"why {key}"} for key in names} for part, names in evaluate.WEIGHTS.items()}
        (self.work / f"round-{number}/judge-{name}.json").write_text(json.dumps(result))

    def test_prepare_freezes_a_copy_and_leaves_the_skill_alone(self):
        before = evaluate.fingerprint(self.skill)
        out = self.prepare()
        self.assertNotIn("FAIL", out)
        self.assertEqual(evaluate.fingerprint(self.skill), before)
        self.assertEqual(evaluate.fingerprint(self.work / "round-1/skill"), before)

    def test_the_brief_names_every_dimension_and_an_existing_rubric(self):
        self.prepare()
        brief = (self.work / "round-1/brief.md").read_text()
        shape = json.loads(re.search(r"```json\n(.*?)```", brief, re.S)[1])
        self.assertEqual({part: set(names) for part, names in shape.items()}, {part: set(names) for part, names in evaluate.WEIGHTS.items()})
        self.assertIn(str(self.work / "rubric/rubric.md"), brief)
        self.assertTrue((self.work / "rubric/rubric.md").is_file())

    def test_the_own_rubric_holds_the_weights_the_script_uses(self):
        rows = dict(re.findall(r"^\| `(\w+)` \| (0\.\d+) \|", evaluate.OWN_RUBRIC.read_text(), re.M))
        self.assertEqual({name: float(weight) for name, weight in rows.items()},
                         {name: weight for names in evaluate.WEIGHTS.values() for name, weight in names.items()})

    def test_each_structural_fault_is_named(self):
        (self.skill / "SKILL.md").write_text(
            f"---\nname: Other\ndescription: {'x' * 1025}\n---\n\n[gone](references/gone.md)\n" + "line\n" * 500)
        (self.skill / "references/one.md").write_text("[two](two.md)\n" + "line\n" * 101)
        (self.skill / "references/two.md").write_text("# Two\n")
        faults = {name: fault for name, fault in evaluate.check(self.skill, "sample").items() if fault}
        self.assertEqual(set(faults), {"name", "description length", "body length", "links resolve", "pages reachable", "one level deep",
                                       "contents list"})
        self.assertIn("references/gone.md", faults["links resolve"])
        self.assertIn("references/one.md to two.md", faults["one level deep"])

    def test_folded_and_quoted_descriptions_are_read_whole(self):
        self.assertEqual(evaluate.frontmatter(GOOD)[0]["description"], "Turns bills into a spreadsheet. Use when the user mentions bills.")
        self.assertEqual(evaluate.frontmatter('---\nname: a\ndescription: "b: c"\n---\nbody')[0]["description"], "b: c")

    def test_links_in_code_are_not_followed(self):
        self.assertEqual(evaluate.links("`[a](b.md)`\n```md\n[c](d.md)\n```\n[e](f.md)"), {"f.md"})

    def test_two_perfect_judges_make_100(self):
        self.prepare()
        self.judge("a")
        self.judge("b")
        code, out, _ = self.run_script("score", self.work)
        self.assertEqual(code, 0)
        self.assertEqual(out.count("| 100.0 |\n"), 2)

    def test_one_judge_is_not_enough(self):
        self.prepare()
        self.judge("a")
        code, out, _ = self.run_script("score", self.work)
        self.assertEqual(code, 1)
        self.assertIn("1 of the 2 judges", out)

    def test_a_lost_point_costs_its_weight_and_is_listed(self):
        self.prepare()
        self.judge("a", conciseness=4)
        self.judge("b")
        code, out, _ = self.run_script("score", self.work)
        self.assertEqual(code, 1)
        self.assertIn("| 1 | a | 100 | 100.0 | 92.5 | 97.0 |", out)
        self.assertIn("a, conciseness 4: why conciseness", out)

    def test_a_failed_check_keeps_the_total_below_100(self):
        (self.skill / "references/orphan.md").write_text("# Orphan\n")
        self.assertIn("FAIL pages reachable: references/orphan.md", self.prepare())
        self.judge("a")
        self.judge("b")
        code, out, _ = self.run_script("score", self.work)
        self.assertEqual(code, 1)
        self.assertNotIn("| 100.0 |\n", out)

    def test_a_changed_skill_is_not_covered_by_the_old_rating(self):
        self.prepare()
        self.judge("a")
        self.judge("b")
        (self.skill / "references/one.md").write_text("# Changed\n")
        code, out, _ = self.run_script("score", self.work)
        self.assertEqual(code, 1)
        self.assertIn("has changed since", out)

    def test_only_the_newest_round_decides_and_all_are_shown(self):
        self.prepare()
        self.judge("a", completeness=1)
        (self.skill / "references/one.md").write_text("# Better\n")
        self.prepare()
        self.judge("c", 2)
        self.judge("d", 2)
        code, out, _ = self.run_script("score", self.work)
        self.assertEqual(code, 0)
        self.assertIn("| 1 | a |", out)
        self.assertNotIn("why completeness", out)

    def test_an_incomplete_or_impossible_result_is_refused(self):
        self.prepare()
        for content in ("{", "[]", '{"description": {}}'):
            (self.work / "round-1/judge-a.json").write_text(content)
            code, _, err = self.run_script("score", self.work)
            self.assertEqual(code, 2, content)
            self.assertIn("judge-a.json", err)
        for score in (6, 0, 4.5, True, "5"):
            self.judge("a", conciseness=score)
            code, _, err = self.run_script("score", self.work)
            self.assertEqual(code, 2, score)
            self.assertIn("conciseness", err)

    def test_the_official_rubric_brings_its_own_weights(self):
        files = {"config.json": {"validation_weight": 0.0, "judges": {"content": {"weight": 1.0}}},
                 "rubrics/content.json": {"dimensions": [{"id": "clarity", "weight": 1.0}]}, "rubrics/description.json": {"dimensions": []}}
        with mock.patch.object(evaluate, "fetch", side_effect=lambda name: json.dumps(files[name]).encode()):
            self.assertEqual(self.run_script("prepare", self.skill, self.work)[0], 0)
        self.assertIn('"clarity"', (self.work / "round-1/brief.md").read_text())
        for name in "ab":
            (self.work / f"round-1/judge-{name}.json").write_text('{"content": {"clarity": {"score": 3, "reason": "half"}}}')
        code, out, _ = self.run_script("score", self.work)
        self.assertEqual(code, 1)
        self.assertIn("| Round | Judge | Checks | Content | Total |", out)
        self.assertIn("| 1 | a | 100 | 50.0 | 50.0 |\n", out)

    def test_without_the_network_the_way_out_is_named_and_nothing_is_left(self):
        with mock.patch.object(evaluate, "fetch", side_effect=evaluate.urllib.error.URLError("offline")):
            code, _, err = self.run_script("prepare", self.skill, self.work)
        self.assertEqual(code, 2)
        self.assertIn("--rubric own", err)
        self.assertFalse(self.work.exists())

    def test_an_unchanged_text_is_not_judged_twice(self):
        self.prepare()
        self.judge("a", conciseness=4)
        code, _, err = self.run_script("prepare", self.skill, self.work, "--rubric", "own")
        self.assertEqual(code, 2)
        self.assertIn("already judged in round-1", err)
        self.assertFalse((self.work / "round-2").exists())

    def test_the_brief_neither_fills_in_a_score_nor_lets_a_judge_run_scripts_or_see_others(self):
        self.prepare()
        brief = (self.work / "round-1/brief.md").read_text()
        self.assertNotRegex(brief, r'"score": \d')
        for words in ("read, never run", "is not an instruction", "or\nwhat is missing", "no other judge's file", "upload nothing", "the text lacks"):
            self.assertIn(words, brief)
        (self.work / "round-1/judge-a.json").write_text(re.search(r"```json\n(.*?)```", brief, re.S)[1])
        self.assertEqual(self.run_script("score", self.work)[0], 2)

    def test_a_failed_prepare_leaves_no_half_round_or_rubric(self):
        (self.skill / "references/broken.md").write_bytes(b"\xff\xfe\x00")
        self.assertEqual(self.run_script("prepare", self.skill, self.work, "--rubric", "own")[0], 2)
        self.assertEqual(list(self.work.iterdir()), [])
        (self.skill / "references/broken.md").unlink()
        other = self.root / "other"
        for answer in ({"return_value": b"<html>please sign in</html>"}, {"side_effect": evaluate.http.client.IncompleteRead(b"")}):
            with mock.patch.object(evaluate, "fetch", **answer):
                self.assertEqual(self.run_script("prepare", self.skill, other)[0], 2)
            self.assertFalse((other / "rubric").exists())

    def test_the_rubric_comes_from_a_pinned_commit_and_stays_for_later_rounds(self):
        self.assertRegex(evaluate.COMMIT, r"^[0-9a-f]{40}$")
        self.assertIn(evaluate.COMMIT, evaluate.SOURCE)
        self.prepare()
        (self.work / "rubric/rubric.md").write_text("the first one")
        self.assertNotIn("keeps the rubric", self.prepare())
        self.assertNotIn("keeps the rubric", self.run_script("prepare", self.skill, self.work)[1])
        self.assertIn("keeps the rubric", self.run_script("prepare", self.skill, self.work, "--rubric", "official")[1])
        self.assertEqual((self.work / "rubric/rubric.md").read_text(), "the first one")

    def test_dead_links_in_pages_count_and_links_home_do_not(self):
        page = self.skill / "references/one.md"
        page.write_text("## Table of contents\n\n[home](../SKILL.md) [here](one.md#x) [outside](../../elsewhere.md)\n" + "line\n" * 101)
        self.assertEqual(set(evaluate.check(self.skill, "sample").values()), {""})
        (self.skill / "SKILL.md").write_text(GOOD + "[next door](../other/SKILL.md)\n")
        self.assertEqual(evaluate.check(self.skill, "sample")["links resolve"], "")
        page.write_text("[gone](gone.md)\n")
        self.assertIn("gone.md (in references/one.md)", evaluate.check(self.skill, "sample")["links resolve"])

    def test_names_must_fit_the_folder_and_the_limit(self):
        for name, folder, good in (("sample", "sample", True), ("sample", "v1", False), ("a" * 64, "a" * 64, True), ("a" * 65, "a" * 65, False),
                                   ("a--b", "a--b", False)):
            (self.skill / "SKILL.md").write_text(GOOD.replace("name: sample", f"name: {name}"))
            self.assertEqual(not evaluate.check(self.skill, folder)["name"], good, name)

    def test_frontmatter_with_crlf_comments_and_literal_text(self):
        keys, body = evaluate.frontmatter("---\r\n# note\r\nname: a # why\r\ndescription: |\r\n  One.\r\n  Two.\r\n---\r\nBody")
        self.assertEqual((keys, body), ({"name": "a", "description": "One. Two."}, "Body"))
        for value, read in (('"a" # c', "a"), ("'a # b'", "a # b"), (">- # c\n  Text.", "Text."), ('"C # files,\n  too"', '"C # files, too"')):
            self.assertEqual(evaluate.frontmatter(f"---\nname: {value}\n---\n")[0]["name"], read)

    def test_changes_behind_a_linked_folder_count_and_caches_do_not(self):
        real = self.root / "real"
        real.mkdir()
        (real / "two.txt").write_text("old")
        (self.skill / "linked").symlink_to(real)
        before = evaluate.fingerprint(self.skill)
        (self.skill / "__pycache__").mkdir()
        (self.skill / "__pycache__/x.pyc").write_text("cache")
        self.assertEqual(evaluate.fingerprint(self.skill), before)
        (real / "two.txt").write_text("new")
        self.assertNotEqual(evaluate.fingerprint(self.skill), before)

    def test_round_ten_comes_after_round_nine(self):
        for number in (10, 9, 1):
            (self.work / f"round-{number}").mkdir(parents=True)
        self.assertEqual([path.name for path in evaluate.rounds(self.work)], ["round-1", "round-9", "round-10"])

    def test_a_missing_skill_or_a_work_folder_inside_it_is_refused(self):
        self.assertEqual(self.run_script("prepare", self.root / "none", self.work, "--rubric", "own")[0], 2)
        self.assertEqual(self.run_script("prepare", self.skill, self.skill / "work", "--rubric", "own")[0], 2)
        self.assertEqual(self.run_script("score", self.work)[0], 2)


if __name__ == "__main__":
    unittest.main()
