"""Unit economics for dropshipping products: will paid ads be profitable?

For each product in a catalog it computes, per order:

* contribution margin (what is left after product, shipping, payment fees,
  refunds and the average bundle add-on) before ads;
* breakeven CPA and breakeven ROAS: the most you can pay per purchase and the
  lowest ROAS before you lose money;
* profit at a CPA you enter (default: the US beauty Meta benchmark of $45).

Usage:

    python dropshipping/economics.py dropshipping/catalog/beauty.json
    python dropshipping/economics.py dropshipping/catalog/beauty.json --cpa 35

Catalog fields used per product: price_usd, est_cost_usd, and optionally
est_shipping_usd, refund_rate, upsell {price_usd, est_cost_usd, take_rate}.
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass
from typing import Any

# Shopify Payments Basic plan, US online card rate.
PAYMENT_FEE_RATE = 0.029
PAYMENT_FEE_FIXED = 0.30
DEFAULT_SHIPPING_USD = 5.0
DEFAULT_REFUND_RATE = 0.06
DEFAULT_CPA_USD = 45.0
# Below this breakeven CPA a product cannot survive cold Meta traffic.
MIN_VIABLE_BREAKEVEN_CPA = 30.0


@dataclass(frozen=True)
class Economics:
    product_id: str
    aov: float
    contribution: float
    breakeven_cpa: float
    breakeven_roas: float
    profit_at_cpa: float
    cpa: float

    @property
    def margin_pct(self) -> float:
        return self.contribution / self.aov * 100 if self.aov else 0.0

    @property
    def verdict(self) -> str:
        if self.breakeven_cpa < MIN_VIABLE_BREAKEVEN_CPA:
            return "NO: margin too thin for paid ads (organic/upsell only)"
        if self.profit_at_cpa <= 0:
            return "RISKY: needs a CPA below breakeven to profit"
        return "GO: test with ads"


def compute(product: dict[str, Any], cpa: float = DEFAULT_CPA_USD) -> Economics:
    price = float(product["price_usd"])
    cost = float(product["est_cost_usd"])
    shipping = float(product.get("est_shipping_usd", DEFAULT_SHIPPING_USD))
    refund_rate = float(product.get("refund_rate", DEFAULT_REFUND_RATE))
    if price <= 0 or cost < 0 or shipping < 0 or not 0 <= refund_rate < 1:
        raise ValueError(f"invalid economics for {product.get('id', '?')}")

    upsell = product.get("upsell") or {}
    take = float(upsell.get("take_rate", 0))
    upsell_price = float(upsell.get("price_usd", 0)) * take
    upsell_cost = float(upsell.get("est_cost_usd", 0)) * take

    aov = price + upsell_price
    fees = aov * PAYMENT_FEE_RATE + PAYMENT_FEE_FIXED
    # A refunded order loses its revenue; the goods and shipping are rarely
    # recovered in dropshipping, so costs stay.
    contribution = aov * (1 - refund_rate) - cost - upsell_cost - shipping - fees
    breakeven_roas = aov / contribution if contribution > 0 else float("inf")
    return Economics(
        product_id=product["id"],
        aov=aov,
        contribution=contribution,
        breakeven_cpa=contribution,
        breakeven_roas=breakeven_roas,
        profit_at_cpa=contribution - cpa,
        cpa=cpa,
    )


def report(catalog: dict[str, Any], cpa: float) -> str:
    rows = [
        compute(p, cpa)
        for p in catalog["products"]
        if p.get("price_usd") and p.get("est_cost_usd") is not None
    ]
    rows.sort(key=lambda e: e.breakeven_cpa, reverse=True)
    header = (
        f"{'product':<22}{'AOV':>9}{'margin':>9}{'BE CPA':>9}"
        f"{'BE ROAS':>9}{'@CPA $' + format(cpa, 'g'):>11}  verdict"
    )
    lines = [header, "-" * len(header)]
    for e in rows:
        lines.append(
            f"{e.product_id:<22}{e.aov:>9.2f}{e.margin_pct:>8.0f}%"
            f"{e.breakeven_cpa:>9.2f}{e.breakeven_roas:>9.2f}"
            f"{e.profit_at_cpa:>11.2f}  {e.verdict}"
        )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("catalog")
    parser.add_argument(
        "--cpa",
        type=float,
        default=DEFAULT_CPA_USD,
        help="expected cost per purchase from ads, USD",
    )
    args = parser.parse_args(argv)
    with open(args.catalog, encoding="utf-8") as handle:
        catalog = json.load(handle)
    print(report(catalog, args.cpa))
    return 0


if __name__ == "__main__":
    sys.exit(main())
