# Contributing to Bvpn

Bvpn is maintained for the bvpn.my.id service. Keep changes focused, preserve
existing account data and subscription compatibility, and verify panel, SSH,
and Xray behavior before deployment.

## Areas

- Panel backend: `app/`
- Dashboard: `app/dashboard/`
- SSH / SSH-WS service: `ssh-server/`
- Nginx + Certbot helper: `nginx-helper/`
- CLI: `cli/` and `bvpn-cli.py`

## Bvpn CLI

The CLI is built with Typer. Its generated reference is in
[`cli/README.md`](cli/README.md). Regenerate it with:

```bash
PYTHONPATH=$(pwd) typer bvpn-cli.py utils docs --name "" --output ./cli/README.md
```

## License

Contributions are accepted under the GNU Affero General Public License v3.0.
See [`LICENSE`](LICENSE) and [`NOTICE.md`](NOTICE.md).
