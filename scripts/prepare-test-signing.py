"""Install the dedicated APK certificate on an ephemeral trusted runner."""
import base64
import os
import re
from pathlib import Path

store, password, fingerprint = (os.getenv(k, "") for k in
                                ("APK_KEYSTORE", "APK_PASSWORD", "APK_CERT"))
if not any((store, password, fingerprint)):
    print("::warning::Temporary test signing only. Leaving apk-latest unchanged.")
    raise SystemExit(0)
fingerprint = fingerprint.replace(":", "").lower()
if not (store and re.fullmatch(r"[0-9a-f]{64}", fingerprint) and
        re.fullmatch(r"[A-Za-z0-9_-]{20,}", password)):
    raise SystemExit("Incomplete APK signing configuration")
os.umask(0o077)
key = Path(os.environ["RUNNER_TEMP"]) / "yolla-test.p12"
with key.open("xb") as file:
    file.write(base64.b64decode(store, validate=True))
with Path("android/key.properties").open("x") as file:
    file.write(f"storeFile={key}\nkeyAlias=yolla-test\nstorePassword={password}\nkeyPassword={password}\n")
with open(os.environ["GITHUB_OUTPUT"], "a") as file:
    file.write(f"fingerprint={fingerprint}\n")
