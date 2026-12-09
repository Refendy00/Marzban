import importlib.util
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch


def load_telegram_settings():
    config = types.ModuleType("config")
    config.TELEGRAM_ADMIN_ID = []
    config.TELEGRAM_API_TOKEN = ""
    config.TELEGRAM_LOGGER_CHANNEL_ID = 0
    config.XRAY_JSON = "/tmp/xray_config.json"
    sys.modules["config"] = config
    requests = types.ModuleType("requests")
    requests.RequestException = Exception
    sys.modules["requests"] = requests
    path = (
        Path(__file__).resolve().parents[1]
        / "app"
        / "utils"
        / "telegram_settings.py"
    )
    spec = importlib.util.spec_from_file_location("bvpn_telegram_settings", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


telegram_settings = load_telegram_settings()


class TelegramSettingsTests(unittest.TestCase):
    def test_save_status_hides_token(self):
        with tempfile.TemporaryDirectory() as temp:
            with patch.object(
                telegram_settings, "XRAY_JSON", str(Path(temp) / "xray_config.json")
            ):
                status = telegram_settings.save_telegram_settings(
                    {
                        "enabled": True,
                        "bot_token": "123456:abcdefghijklmnopqrstuvwxyz",
                        "admin_ids": [123456789],
                        "logger_channel_id": 0,
                        "notify_backup": True,
                        "send_backup_file": True,
                        "notify_service": True,
                        "notify_users": False,
                    }
                )
            self.assertTrue(status["configured"])
            self.assertTrue(status["token_set"])
            self.assertNotIn("bot_token", status)
            self.assertEqual(status["admin_ids"], [123456789])


if __name__ == "__main__":
    unittest.main()
