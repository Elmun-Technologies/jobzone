"""Local iOS helpers for scripts/run-ios-local.sh.

config     write env/local.json and ios/Flutter/LocalDefines.xcconfig, so a run
           from Xcode gets the same public settings as one from the Flutter CLI
simulator  read `simctl list -j` on stdin and print the simulator to use
"""
import base64
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORKFLOW = ROOT / ".github/workflows/ios-build.yml"
ENV_FILE = ROOT / "env/local.json"
XCCONFIG = ROOT / "ios/Flutter/LocalDefines.xcconfig"

PREFERRED = (
    "iPhone 16 Pro", "iPhone 16 Pro Max", "iPhone 15 Pro",
    "iPhone 17 Pro", "iPhone 18 Pro", "iPhone 17", "iPhone 18",
)
# Everything lib/core/config/env.dart reads. All of it ships inside the app.
ALLOWED = {
    "FLAVOR", "SUPABASE_URL", "SUPABASE_ANON_KEY", "SEARCH_PROXY_URL",
    "AGORA_APP_ID", "TELEGRAM_BOT", "WEB_BASE_URL", "PAYME_MERCHANT_ID",
    "CLICK_SERVICE_ID", "CLICK_MERCHANT_ID", "RAHMAT_ENABLED", "SENTRY_DSN",
}


def workflow_config(text):
    """The client settings CI builds the app with (the one place they live)."""
    config = {"FLAVOR": "prod"}
    for key in ("SUPABASE_URL", "SUPABASE_ANON_KEY"):
        found = re.search(rf"^  {key}:\s*(\S+)\s*$", text, re.M)
        if not found:
            raise ValueError(f"{key} is missing from {WORKFLOW.name}")
        config[key] = found.group(1).strip("\"'")
    return config


def check(config):
    unknown = sorted(set(config) - ALLOWED)
    if unknown:
        raise ValueError("Not a public app setting: " + ", ".join(unknown))
    if not str(config.get("SUPABASE_URL", "")).startswith("https://"):
        raise ValueError("SUPABASE_URL must be an https:// address")
    key = str(config.get("SUPABASE_ANON_KEY", ""))
    if key.startswith("sb_publishable_"):
        return config
    try:
        part = key.split(".")[1]
        role = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))["role"]
    except Exception:
        raise ValueError("SUPABASE_ANON_KEY is not a valid client key") from None
    if role != "anon":
        raise ValueError("SUPABASE_ANON_KEY must be the anon key, never a server key")
    return config


def xcconfig(config):
    """DART_DEFINES in the encoding of Flutter's own Generated.xcconfig."""
    encoded = ",".join(
        base64.b64encode(f"{key}={value}".encode()).decode()
        for key, value in config.items() if str(value) != ""
    )
    # `//` starts a comment in an xcconfig file; an empty $() splits it.
    while "//" in encoded:
        encoded = encoded.replace("//", "/$()/")
    return (
        "// Written by scripts/run-ios-local.sh from env/local.json. Not in git.\n"
        f"DART_DEFINES={encoded}\n"
    )


def write_config():
    if ENV_FILE.exists():
        config = check(json.loads(ENV_FILE.read_text()))
    else:
        config = check(workflow_config(WORKFLOW.read_text()))
        ENV_FILE.write_text(json.dumps(config, indent=2) + "\n")
    XCCONFIG.write_text(xcconfig(config))
    return config


def version(runtime):
    return tuple(int(n) for n in re.findall(r"\d+", runtime.rsplit("iOS", 1)[-1]))


def pick(data, wanted=""):
    """`ready <udid> <name>`, `create <type> <runtime> <name>` or None."""
    found = [
        (runtime, device)
        for runtime, devices in data.get("devices", {}).items() if ".iOS-" in runtime
        for device in devices if device.get("isAvailable")
    ]
    if wanted:
        found = [f for f in found if wanted in (f[1]["name"], f[1]["udid"])]
        # Named but absent: fall through and create it if a runtime supports it.
    else:
        found = [f for f in found if f[1]["name"].startswith("iPhone")]

    def rank(item):
        runtime, device = item
        name = device["name"]
        place = PREFERRED.index(name) if name in PREFERRED else len(PREFERRED)
        return (device.get("state") != "Booted", place, [-n for n in version(runtime)])

    if found:
        device = min(found, key=rank)[1]
        return ("ready", device["udid"], device["name"])

    runtimes = [r for r in data.get("runtimes", [])
                if r.get("isAvailable") and ".iOS-" in r["identifier"]]
    for runtime in sorted(runtimes, key=lambda r: version(r["identifier"]), reverse=True):
        types = {t["name"]: t["identifier"] for t in runtime.get("supportedDeviceTypes", [])}
        names = [wanted] if wanted else [*PREFERRED, *(n for n in types if n.startswith("iPhone"))]
        for name in names:
            if name in types:
                return ("create", types[name], runtime["identifier"], name)
    return None


def main(args):
    if args[:1] == ["config"]:
        config = write_config()
        print("Backend:", config["SUPABASE_URL"])
        return 0
    if args[:1] == ["simulator"]:
        choice = pick(json.load(sys.stdin), args[1] if len(args) > 1 else "")
        if not choice:
            return 1
        print("\t".join(choice))
        return 0
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except ValueError as error:
        sys.exit(f"error: {error}")
