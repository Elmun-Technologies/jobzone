"""Run with: python3 scripts/test-ios-local.py"""
import base64
import importlib.util
import json
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("ios_local", HERE / "ios-local.py")
ios = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ios)

RUNTIME = "com.apple.CoreSimulator.SimRuntime.iOS-"


def key(role):
    body = base64.urlsafe_b64encode(json.dumps({"role": role}).encode()).decode().rstrip("=")
    return f"h.{body}.s"


def device(name, state="Shutdown", available=True):
    return {"name": name, "udid": f"id-{name}", "state": state, "isAvailable": available}


class ConfigTest(unittest.TestCase):
    def test_reads_the_settings_ci_uses(self):
        config = ios.check(ios.workflow_config(ios.WORKFLOW.read_text()))
        self.assertEqual(config["SUPABASE_URL"], "https://yolla-api.oymoysklad.com")

    def test_refuses_a_server_key(self):
        with self.assertRaisesRegex(ValueError, "server key"):
            ios.check({"SUPABASE_URL": "https://a.uz", "SUPABASE_ANON_KEY": key("service_role")})

    def test_refuses_a_setting_the_app_does_not_read(self):
        with self.assertRaisesRegex(ValueError, "SUPABASE_SERVICE_ROLE_KEY"):
            ios.check({"SUPABASE_SERVICE_ROLE_KEY": "x"})

    def test_xcconfig_decodes_back_and_has_no_comment_inside(self):
        config = {"A": "https://a.uz/???", "B": "~~~???///", "EMPTY": ""}
        line = ios.xcconfig(config).splitlines()[1]
        self.assertNotIn("//", line)
        value = line.split("=", 1)[1].replace("$()", "")
        decoded = [base64.b64decode(v).decode() for v in value.split(",")]
        self.assertEqual(decoded, ["A=https://a.uz/???", "B=~~~???///"])

    def test_defines_passed_on_the_command_line_win(self):
        for name in ("Debug", "Release"):
            text = (ios.ROOT / f"ios/Flutter/{name}.xcconfig").read_text()
            self.assertLess(text.index('#include? "LocalDefines.xcconfig"'),
                            text.index('#include "Generated.xcconfig"'))


class SimulatorTest(unittest.TestCase):
    def test_prefers_a_running_iphone(self):
        data = {"devices": {RUNTIME + "27-0": [device("iPhone 16 Pro"), device("iPhone Air", "Booted")]}}
        self.assertEqual(ios.pick(data)[2], "iPhone Air")

    def test_skips_ipads_watches_and_unavailable(self):
        data = {"devices": {
            RUNTIME + "26-0": [device("iPhone 16 Pro", available=False), device("iPad Pro")],
            RUNTIME.replace("iOS", "watchOS") + "27-0": [device("iPhone 16 Pro")],
            RUNTIME + "27-0": [device("iPhone 18 Pro")],
        }}
        self.assertEqual(ios.pick(data)[2], "iPhone 18 Pro")

    def test_finds_a_named_ipad(self):
        data = {"devices": {RUNTIME + "27-0": [device("iPhone 18 Pro"), device("iPad Pro")]}}
        self.assertEqual(ios.pick(data, "iPad Pro")[0], "ready")

    def test_creates_one_on_the_newest_runtime(self):
        types = [{"name": "iPhone 18 Pro", "identifier": "type-18"}]
        data = {"devices": {}, "runtimes": [
            {"identifier": RUNTIME + v, "isAvailable": True, "supportedDeviceTypes": types}
            for v in ("9-3", "27-1")
        ]}
        self.assertEqual(ios.pick(data), ("create", "type-18", RUNTIME + "27-1", "iPhone 18 Pro"))

    def test_nothing_installed(self):
        self.assertIsNone(ios.pick({"devices": {}, "runtimes": []}))


if __name__ == "__main__":
    unittest.main()
