import importlib.util
import os
import tempfile
import unittest
from pathlib import Path


HELPER_PATH = Path(__file__).resolve().parents[1] / "nginx-helper" / "bvpn_nginx_helper.py"


def load_helper(temp_dir: str):
    os.environ["BVPN_NGINX_MANAGED_FILE"] = str(Path(temp_dir) / "sites-enabled" / "bvpn.conf")
    os.environ["BVPN_NGINX_BOOTSTRAP_FILE"] = str(Path(temp_dir) / "conf.d" / "bootstrap.conf")
    os.environ["BVPN_NGINX_STATE_FILE"] = str(Path(temp_dir) / "state.json")
    os.environ["BVPN_CERTBOT_WEBROOT"] = str(Path(temp_dir) / "webroot")
    os.environ["BVPN_LETSENCRYPT_DIR"] = str(Path(temp_dir) / "letsencrypt")
    os.environ["BVPN_FALLBACK_CERT_DIR"] = str(Path(temp_dir) / "fallback-certs")
    os.environ["BVPN_NGINX_LOG_FILES"] = (
        f"{Path(temp_dir) / 'error.log'}:{Path(temp_dir) / 'access.log'}"
    )
    os.environ["BVPN_NGINX_CONFIG_ROOTS"] = (
        f"{Path(temp_dir) / 'sites-enabled'}:{Path(temp_dir) / 'conf.d'}"
    )
    spec = importlib.util.spec_from_file_location("bvpn_nginx_helper", HELPER_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def payload():
    return {
        "desired": {
            "panel_domain": "panel.example.com",
            "panel_alias_domain": "old-panel.example.com",
            "ssh_domain": "ssh.example.com",
            "inbound_domains": {
                "VLESS-WS": "vl.example.com",
                "VMESS-WS": "xray.example.com",
                "TROJAN-WS": "xray.example.com",
            },
        },
        "inbounds": [
            {
                "tag": "VLESS-WS",
                "network": "ws",
                "path": "/vless",
                "upstream": "127.0.0.1:10000",
                "nginx_managed": True,
            },
            {
                "tag": "VMESS-WS",
                "network": "ws",
                "path": "/vmess",
                "upstream": "127.0.0.1:11000",
                "nginx_managed": True,
            },
            {
                "tag": "TROJAN-WS",
                "network": "ws",
                "path": "/trojan",
                "upstream": "127.0.0.1:12000",
                "nginx_managed": True,
            },
        ],
        "old_domains": ["panel.example.com", "ssh.example.com"],
        "panel_upstream": "127.0.0.1:8000",
        "ssh_upstream": "127.0.0.1:8880",
    }


class NginxHelperTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.helper = load_helper(self.temp.name)
        for domain in [
            "panel.example.com",
            "ssh.example.com",
            "vl.example.com",
            "xray.example.com",
        ]:
            cert_dir = Path(self.temp.name) / "fallback-certs" / domain
            cert_dir.mkdir(parents=True)
            (cert_dir / "fullchain.pem").write_text("cert", encoding="utf-8")
            (cert_dir / "privkey.pem").write_text("key", encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def test_render_groups_domains_and_preserves_ntls(self):
        validated = self.helper.validate_payload(payload())
        config = self.helper.render_managed_config(validated)
        self.assertIn(
            "server_name panel.example.com old-panel.example.com;", config
        )
        self.assertIn("server_name vl.example.com;", config)
        self.assertEqual(config.count("server_name xray.example.com;"), 2)
        self.assertIn("location ^~ /vless", config)
        self.assertIn("proxy_pass http://127.0.0.1:10000;", config)
        self.assertIn("proxy_pass http://127.0.0.1:8880;", config)
        self.assertIn("return 301 https://$host$request_uri;", config)
        self.assertIn("/.well-known/acme-challenge/", config)

    def test_rejects_unsafe_upstream_and_path(self):
        bad = payload()
        bad["panel_upstream"] = "example.com:8000; root /etc;"
        with self.assertRaises(self.helper.HelperError):
            self.helper.validate_payload(bad)

        bad = payload()
        bad["inbounds"][0]["path"] = "/vless; return 200;"
        with self.assertRaises(self.helper.HelperError):
            self.helper.validate_payload(bad)

    def test_nginx_logs_reads_only_configured_files(self):
        (Path(self.temp.name) / "error.log").write_text(
            "first\nsecond\n", encoding="utf-8"
        )
        (Path(self.temp.name) / "access.log").write_text(
            "request\n", encoding="utf-8"
        )
        self.assertEqual(
            self.helper.nginx_logs()["lines"],
            ["[error.log] first", "[error.log] second", "[access.log] request"],
        )

    def test_host_health_returns_fixed_server_metrics(self):
        result = self.helper.host_health()
        self.assertTrue(result["available"])
        self.assertIn("hostname", result)
        self.assertIn("os", result)
        self.assertIn("kernel", result)
        self.assertIn("memory", result)
        self.assertIn("disk", result)
        self.assertEqual(
            [service["unit"] for service in result["services"]],
            ["nginx", "certbot.timer", "bvpn-ssh", "bvpn-slowdns", "bvpn-nginx-helper"],
        )

    def test_scan_unmanaged_domains(self):
        sites = Path(self.temp.name) / "sites-enabled"
        sites.mkdir(parents=True)
        (sites / "loh2.conf").write_text(
            "server { listen 443 ssl; server_name toko.example.com; }",
            encoding="utf-8",
        )
        self.assertEqual(
            self.helper.scan_unmanaged_domains(), {"toko.example.com"}
        )


if __name__ == "__main__":
    unittest.main()
