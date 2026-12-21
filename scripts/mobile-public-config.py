"""Build a Flutter defines file from an explicit list of public identifiers."""
import json
import os
from urllib.parse import urlsplit

PUBLIC_KEYS = (
    "PAYME_MERCHANT_ID",
    "CLICK_SERVICE_ID",
    "CLICK_MERCHANT_ID",
    "RAHMAT_ENABLED",
    "AGORA_APP_ID",
    "TELEGRAM_BOT",
    "WEB_BASE_URL",
)


def public_config(env):
    config = {key: env[key].strip() for key in PUBLIC_KEYS if env.get(key, "").strip()}
    if ("CLICK_SERVICE_ID" in config) != ("CLICK_MERCHANT_ID" in config):
        raise ValueError("Set both Click public IDs together")
    if config.get("RAHMAT_ENABLED", "0") not in ("0", "1", "false", "true"):
        raise ValueError("Use 1, 0, true or false for RAHMAT_ENABLED")
    if "WEB_BASE_URL" in config:
        url = urlsplit(config["WEB_BASE_URL"])
        if (url.scheme != "https" or not url.hostname or url.username is not None
                or url.path not in ("", "/") or url.query or url.fragment):
            raise ValueError("WEB_BASE_URL must be an HTTPS origin")
        config["WEB_BASE_URL"] = "https://" + url.netloc
    return config


if __name__ == "__main__":
    print(json.dumps(public_config(os.environ)))
