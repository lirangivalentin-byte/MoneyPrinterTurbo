import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "dropshipping"))

import build_ads  # noqa: E402

import cli  # noqa: E402

BEAUTY = os.path.join(ROOT, "dropshipping", "catalog", "beauty.json")


class TestBuildAds(unittest.TestCase):
    def test_beauty_catalog_manifest_passes_cli_batch_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "beauty.jsonl")
            self.assertEqual(build_ads.main([BEAUTY, "--out", out, "--angles", "all"]), 0)
            with open(out, encoding="utf-8") as handle:
                lines = [line for line in handle if line.strip()]
            with open(BEAUTY, encoding="utf-8") as handle:
                product_count = len(json.load(handle)["products"])
            self.assertEqual(len(lines), product_count * len(build_ads.AD_ANGLES))

            tasks = cli._build_batch_tasks(cli.parse_args(["--batch-file", out]))
            self.assertEqual(len(tasks), len(lines))
            first = tasks[0]
            self.assertEqual(first.video_aspect.value, "9:16")
            self.assertEqual(first.video_source, "pexels")
            self.assertTrue(first.video_terms)
            self.assertIn("Ad angle:", first.video_script_prompt)
            self.assertTrue(os.path.exists(os.path.join(tmp, "beauty.captions.md")))

    def test_local_media_switches_to_local_source_relative_to_manifest(self):
        with tempfile.TemporaryDirectory() as tmp:
            catalog_dir = os.path.join(tmp, "catalog")
            os.makedirs(os.path.join(catalog_dir, "media"))
            clip = os.path.join(catalog_dir, "media", "clip.mp4")
            open(clip, "wb").close()
            product = {
                "id": "p",
                "name": "Product",
                "short_name": "product",
                "pain_point": "pain",
                "benefits": ["a"],
                "offer": "free shipping",
                "media": ["media/clip.mp4"],
            }
            task = build_ads.build_task(
                product,
                "demo",
                voice_name=build_ads.DEFAULT_VOICE,
                catalog_dir=catalog_dir,
                manifest_dir=os.path.join(tmp, "out"),
            )
            self.assertEqual(task["video_source"], "local")
            self.assertNotIn("video_terms", task)
            resolved = os.path.realpath(
                os.path.join(tmp, "out", task["video_materials"][0]["url"])
            )
            self.assertEqual(resolved, os.path.realpath(clip))

    def test_rejects_duplicate_ids_and_unknown_selection(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "dup.json")
            product = {
                "id": "x",
                "name": "X",
                "short_name": "x",
                "pain_point": "p",
                "benefits": ["b"],
                "offer": "o",
            }
            with open(path, "w", encoding="utf-8") as handle:
                json.dump({"products": [product, product]}, handle)
            with self.assertRaises(ValueError):
                build_ads.load_catalog(path)

            out = os.path.join(tmp, "o.jsonl")
            self.assertEqual(build_ads.main([BEAUTY, "--out", out, "--angles", "nope"]), 2)
            self.assertEqual(build_ads.main([BEAUTY, "--out", out, "--products", "nope"]), 2)


    def test_hook_library_builds_one_video_per_hook_for_its_product(self):
        hooks_path = os.path.join(ROOT, "dropshipping", "hooks", "wand-hooks.json")
        with open(hooks_path, encoding="utf-8") as handle:
            library = json.load(handle)
        meta_hooks = [
            h for h in library["hooks"] if h.get("platform", "both") in ("meta", "both")
        ]
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "hooks.jsonl")
            self.assertEqual(
                build_ads.main(
                    [BEAUTY, "--out", out, "--hooks", hooks_path, "--platform", "meta"]
                ),
                0,
            )
            with open(out, encoding="utf-8") as handle:
                tasks = [json.loads(line) for line in handle if line.strip()]
            self.assertEqual(len(tasks), len(meta_hooks))
            self.assertTrue(all("/ hook h" in t["video_subject"] for t in tasks))
            self.assertIn(meta_hooks[0]["hook"], tasks[0]["video_script_prompt"])
            self.assertTrue(tasks[0]["video_script_prompt"].startswith("Hook:"))
            validated = cli._build_batch_tasks(cli.parse_args(["--batch-file", out]))
            self.assertEqual(len(validated), len(tasks))


if __name__ == "__main__":
    unittest.main()
