import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "dropshipping"))

import economics  # noqa: E402


class TestEconomics(unittest.TestCase):
    def test_contribution_breakeven_and_upsell(self):
        product = {
            "id": "p",
            "price_usd": 50.0,
            "est_cost_usd": 10.0,
            "est_shipping_usd": 5.0,
            "refund_rate": 0.1,
            "upsell": {"price_usd": 20.0, "est_cost_usd": 4.0, "take_rate": 0.5},
        }
        e = economics.compute(product, cpa=20.0)
        # AOV 60; fees 60*0.029+0.30 = 2.04; 60*0.9 - 10 - 2 - 5 - 2.04 = 34.96
        self.assertAlmostEqual(e.aov, 60.0)
        self.assertAlmostEqual(e.contribution, 34.96)
        self.assertAlmostEqual(e.breakeven_roas, 60.0 / 34.96)
        self.assertAlmostEqual(e.profit_at_cpa, 14.96)
        self.assertTrue(e.verdict.startswith("GO"))

    def test_cheap_product_is_rejected_for_paid_ads(self):
        e = economics.compute({"id": "c", "price_usd": 19.99, "est_cost_usd": 4.0})
        self.assertTrue(e.verdict.startswith("NO"))

    def test_invalid_input_raises(self):
        with self.assertRaises(ValueError):
            economics.compute({"id": "x", "price_usd": 0, "est_cost_usd": 1})


if __name__ == "__main__":
    unittest.main()
