"""Build TikTok/Reels ad batches for dropshipping products.

Reads a product catalog (see dropshipping/catalog/beauty.json) and writes:

* a JSONL batch manifest that ``cli.py --batch-file`` runs, one vertical
  9:16 English video per product and ad angle;
* a Markdown file with the post caption and hashtags for each video.

Usage (from the repository root):

    python dropshipping/build_ads.py dropshipping/catalog/beauty.json
    uv run python cli.py --batch-file dropshipping/out/beauty.jsonl --stop-at script
    uv run python cli.py --batch-file dropshipping/out/beauty.jsonl

Only the standard library is used so the script runs without the app's
dependencies installed.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Any

DEFAULT_VOICE = "en-US-AvaMultilingualNeural-Female"
DEFAULT_FONT = "BeVietnamPro-Bold.ttf"

# The pipeline's LLM writes each script with this system prompt instead of the
# generic one, so every ad follows the same short-form direct-response shape.
AD_SYSTEM_PROMPT = """
# Role: Short-form video ad copywriter for a US e-commerce brand

## Goal
Write the spoken voiceover for a 20-30 second TikTok / Instagram Reels ad.

## Rules
1. 55 to 80 words in total, written as one paragraph of short spoken sentences.
2. The first sentence is the hook: it must stop the scroll in under 3 seconds.
   Speak directly to the viewer ("you"), name a problem or a surprising result.
3. Sound like a real person talking to a friend (UGC style), not a TV commercial.
4. Mention the product by its short name at most twice.
5. End with one clear call to action that includes the offer.
6. Plain American English. No emojis, hashtags, markdown, titles, stage
   directions, speaker labels or quotation marks. Return only the words spoken.
7. Compliance: cosmetic claims only. Never claim to cure, treat or heal a
   condition, never mention the FDA, doctors or clinical studies, and never
   promise guaranteed or permanent results. Do not invent numbers or reviews.
""".strip()

# Each angle is a proven short-form ad structure. Keys are used on the CLI.
AD_ANGLES: dict[str, dict[str, str]] = {
    "problem": {
        "label": "Problem / solution",
        "brief": (
            "Open by calling out the pain point, agitate it in one sentence, "
            "then reveal the product as the easy fix and list two benefits."
        ),
    },
    "pov": {
        "label": "POV / UGC testimonial",
        "brief": (
            "Write it as a first-person creator who just tried the product, "
            "starting with 'Okay, I did not expect this' or a similar honest "
            "reaction, then describe the experience and two benefits."
        ),
    },
    "demo": {
        "label": "How it works demo",
        "brief": (
            "Walk through how it works in three quick steps as if the viewer "
            "is watching it happen, then say why it beats the usual way."
        ),
    },
    # The next three angles come from competitor research (Dec 2026): the
    # longest-running depuffing/sculpting ads in the US Meta library all use
    # one of them.
    "fluid": {
        "label": "It's fluid, not fat",
        "brief": (
            "Contrarian hook: the puffiness or soft jawline the viewer sees in "
            "the mirror is often fluid that settled overnight, not fat. Then "
            "show that five minutes of cold massage moves it and the contour "
            "looks sharper. Use 'looks' and 'appearance', never promise fat loss."
        ),
    },
    "spa_math": {
        "label": "Spa math",
        "brief": (
            "Open with the cost math: one sculpting facial costs about as much "
            "as a nice dinner, a monthly habit of them costs a vacation. The "
            "product does the same kind of routine at your mirror, five "
            "minutes a day, for less than one visit, once."
        ),
    },
    "jawline": {
        "label": "Jawline / under-eye zone",
        "brief": (
            "Focus on one zone the viewer hates in photos: a soft jawline or "
            "tired under-eyes. Hook with a direct question about it, then "
            "describe the five-minute routine on that zone and how it looks "
            "more defined and awake afterwards. No fat-loss or medical claims."
        ),
    },
    "gift": {
        "label": "Holiday gift",
        "brief": (
            "Pitch it as the perfect holiday gift for a sister, mom, partner "
            "or best friend who loves self-care, with urgency to order early "
            "so it arrives in time."
        ),
    },
}


def load_catalog(path: str) -> dict[str, Any]:
    with open(path, encoding="utf-8") as handle:
        catalog = json.load(handle)
    products = catalog.get("products")
    if not isinstance(products, list) or not products:
        raise ValueError(f"catalog has no products: {path}")
    seen: set[str] = set()
    for product in products:
        for field in ("id", "name", "short_name", "pain_point", "benefits", "offer"):
            if not product.get(field):
                raise ValueError(f"product {product.get('id', '?')!r} is missing {field!r}")
        if product["id"] in seen:
            raise ValueError(f"duplicate product id: {product['id']}")
        seen.add(product["id"])
    return catalog


def product_brief(
    product: dict[str, Any],
    angle: dict[str, str],
    hook: dict[str, Any] | None = None,
) -> str:
    benefits = "; ".join(product["benefits"])
    lines = []
    if hook:
        lines.append(
            "Hook: the first sentence must be exactly, word for word: "
            f"\"{hook['hook']}\" Then continue the ad naturally from it."
        )
    lines += [
        f"Ad angle: {angle['label']}. {angle['brief']}",
        f"Product: {product['name']} (say it as '{product['short_name']}').",
        f"Target viewer: {product.get('audience', 'US adults')}.",
        f"Pain point: {product['pain_point']}.",
        f"Benefits: {benefits}.",
    ]
    if product.get("how_it_works"):
        lines.append(f"How it works: {product['how_it_works']}.")
    if product.get("price_usd"):
        lines.append(f"Price: ${product['price_usd']:.2f}.")
    lines.append(f"Offer for the call to action: {product['offer']}.")
    return "\n".join(lines)


def build_task(
    product: dict[str, Any],
    angle_key: str,
    *,
    voice_name: str,
    catalog_dir: str,
    manifest_dir: str,
    hook: dict[str, Any] | None = None,
) -> dict[str, Any]:
    angle = AD_ANGLES[angle_key]
    label = f"{angle['label']} / hook {hook['id']}" if hook else angle["label"]
    task: dict[str, Any] = {
        "video_subject": f"{product['name']} - {label} ad",
        "video_script_prompt": product_brief(product, angle, hook),
        "custom_system_prompt": AD_SYSTEM_PROMPT,
        "video_language": "en-US",
        "paragraph_number": 1,
        "video_aspect": "9:16",
        "video_clip_duration": 3,
        "video_concat_mode": "random",
        "voice_name": voice_name,
        "voice_rate": 1.1,
        "bgm_type": "random",
        "bgm_volume": 0.15,
        "subtitle_enabled": True,
        "subtitle_position": "two_thirds_bottom",
        "subtitle_display_mode": "word_by_word",
        "subtitle_animation": "pop_spring",
        "font_name": DEFAULT_FONT,
        "font_size": 70,
        "text_fore_color": "#FFFFFF",
        "stroke_color": "#000000",
        "stroke_width": 2.0,
    }

    media = [m for m in product.get("media") or [] if m]
    if media:
        # Real supplier clips of the product convert far better than stock
        # footage. Paths in the catalog are relative to the catalog file; the
        # manifest stores them relative to the manifest, as cli.py expects.
        task["video_source"] = "local"
        task["video_materials"] = [
            {
                "provider": "local",
                "url": _rebase(path, catalog_dir, manifest_dir),
            }
            for path in media
        ]
    else:
        task["video_source"] = "pexels"
        task["video_terms"] = list(product.get("search_terms") or [])
    return task


def _rebase(path: str, from_dir: str, to_dir: str) -> str:
    if os.path.isabs(path):
        return path
    absolute = os.path.realpath(os.path.join(from_dir, path))
    return os.path.relpath(absolute, to_dir)


def caption_markdown(
    catalog: dict[str, Any],
    rows: list[tuple[dict, str, dict | None]],
) -> str:
    lines = [f"# Ad captions: {catalog.get('niche', 'products')}", ""]
    lines.append(
        "Task order matches the manifest (index 1 = first line). Paste the "
        "caption when you post the video it belongs to."
    )
    lines.append("")
    for index, (product, angle_key, hook) in enumerate(rows, start=1):
        angle = AD_ANGLES[angle_key]
        hashtags = " ".join(product.get("hashtags") or [])
        price = product.get("price_usd")
        price_text = f" Only ${price:.2f}." if price else ""
        lines.append(f"## {index}. {product['name']} - {angle['label']}")
        lines.append("")
        if hook:
            lines.append(f"Hook {hook['id']} ({hook.get('type', '')}): \"{hook['hook']}\"")
            lines.append("")
        lines.append(
            f"{product['pain_point'].capitalize()}? Meet the {product['short_name']}."
            f"{price_text} {product['offer'].capitalize()}. Link in bio."
        )
        lines.append("")
        if hashtags:
            lines.append(hashtags)
            lines.append("")
        if product.get("est_cost_usd") and price:
            margin = price - product["est_cost_usd"]
            lines.append(
                f"_Margin estimate: ${margin:.2f} per sale before ads and fees._"
            )
            lines.append("")
    return "\n".join(lines)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("catalog", help="path to a product catalog JSON file")
    parser.add_argument(
        "--out",
        help="manifest path (default: dropshipping/out/<catalog name>.jsonl)",
    )
    parser.add_argument(
        "--products",
        help="comma-separated product ids to include (default: all)",
    )
    parser.add_argument(
        "--angles",
        help=(
            "comma-separated angles or 'all' (default: fluid,spa_math,jawline,"
            "problem,pov; with --hooks: problem). "
            f"Available: {', '.join(AD_ANGLES)}"
        ),
    )
    parser.add_argument(
        "--hooks",
        help=(
            "hook library JSON (see dropshipping/hooks/). Builds one video per "
            "hook and angle for the library's product, so tests differ only "
            "in the hook"
        ),
    )
    parser.add_argument(
        "--platform",
        choices=("tiktok", "meta", "both"),
        help="with --hooks: keep hooks meant for this platform (and 'both')",
    )
    parser.add_argument("--voice", default=DEFAULT_VOICE, help="TTS voice name")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    catalog = load_catalog(args.catalog)

    hooks: list[dict[str, Any]] = []
    hook_product = None
    if args.hooks:
        with open(args.hooks, encoding="utf-8") as handle:
            library = json.load(handle)
        hook_product = library.get("product_id")
        hooks = [
            h
            for h in library.get("hooks") or []
            if h.get("hook")
            and (
                not args.platform
                or args.platform == "both"
                or h.get("platform", "both") in (args.platform, "both")
            )
        ]
        if not hooks:
            print("hook library has no hooks for this selection", file=sys.stderr)
            return 2

    angles_arg = args.angles or ("problem" if hooks else "fluid,spa_math,jawline,problem,pov")
    angle_keys = (
        list(AD_ANGLES)
        if angles_arg.strip() == "all"
        else [a.strip() for a in angles_arg.split(",") if a.strip()]
    )
    unknown = [a for a in angle_keys if a not in AD_ANGLES]
    if unknown or not angle_keys:
        print(f"unknown angles: {', '.join(unknown) or '(none given)'}", file=sys.stderr)
        return 2

    products = catalog["products"]
    if args.products:
        wanted = [p.strip() for p in args.products.split(",") if p.strip()]
        by_id = {p["id"]: p for p in products}
        missing = [p for p in wanted if p not in by_id]
        if missing:
            print(f"unknown product ids: {', '.join(missing)}", file=sys.stderr)
            return 2
        products = [by_id[p] for p in wanted]
    if hook_product:
        products = [p for p in products if p["id"] == hook_product]
        if not products:
            print(f"hook library product {hook_product!r} is not selected", file=sys.stderr)
            return 2

    catalog_dir = os.path.dirname(os.path.realpath(args.catalog))
    out_path = args.out or os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "out",
        os.path.splitext(os.path.basename(args.catalog))[0] + ".jsonl",
    )
    manifest_dir = os.path.dirname(os.path.realpath(out_path))
    os.makedirs(manifest_dir, exist_ok=True)

    hook_options: list[dict[str, Any] | None] = hooks or [None]
    rows = [(p, a, h) for p in products for a in angle_keys for h in hook_options]
    if len(rows) > 100:
        print(
            f"{len(rows)} videos exceed cli.py's 100-task batch limit; "
            "narrow --products or --angles",
            file=sys.stderr,
        )
        return 2

    with open(out_path, "w", encoding="utf-8") as handle:
        for product, angle_key, hook in rows:
            task = build_task(
                product,
                angle_key,
                voice_name=args.voice,
                catalog_dir=catalog_dir,
                manifest_dir=manifest_dir,
                hook=hook,
            )
            handle.write(json.dumps(task, ensure_ascii=False) + "\n")

    captions_path = os.path.splitext(out_path)[0] + ".captions.md"
    with open(captions_path, "w", encoding="utf-8") as handle:
        handle.write(caption_markdown(catalog, rows))

    print(f"wrote {len(rows)} ad tasks to {out_path}")
    print(f"wrote captions to {captions_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
