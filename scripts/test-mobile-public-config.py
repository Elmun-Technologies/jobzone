"""Check Flutter's public build inputs without a configured backend."""
import runpy
import unittest
from pathlib import Path

config = runpy.run_path(str(Path(__file__).with_name("mobile-public-config.py")))["public_config"]


class PublicConfigTest(unittest.TestCase):
    def test_excludes_secrets_and_empty_identifiers(self):
        self.assertEqual(config({"CLICK_SECRET_KEY": "private", "PAYME_KEY": "private",
                                 "SUPABASE_SERVICE_ROLE_KEY": "private", "TELEGRAM_BOT": " "}), {})

    def test_public_settings(self):
        values = {"RAHMAT_ENABLED": "1", "CLICK_MERCHANT_ID": "456",
                  "CLICK_SERVICE_ID": "123", "PAYME_MERCHANT_ID": "demo"}
        self.assertEqual(config(values), values)
        self.assertEqual(config({"WEB_BASE_URL": "https://example.org/"})["WEB_BASE_URL"],
                         "https://example.org")

    def test_invalid_inputs_fail_the_build(self):
        for bad in ({"CLICK_SERVICE_ID": "1"}, {"CLICK_MERCHANT_ID": "1"},
                    {"RAHMAT_ENABLED": "yes"}, {"WEB_BASE_URL": "http://example.org"},
                    {"WEB_BASE_URL": "https://example.org/path"}):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                config(bad)


if __name__ == "__main__":
    unittest.main()
