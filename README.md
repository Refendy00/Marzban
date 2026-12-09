# Bvpn

Bvpn is a self-hosted VPN account panel for **bvpn.my.id**. It manages Xray
accounts (VLESS, VMess, Trojan, and other supported protocols) and SSH /
SSH-WebSocket accounts from one dashboard.

## Features

- User management with traffic quota, expiry, status, and per-user limits
- Xray core management and subscription links
- SSH and SSH-WS accounts for HTTP Custom / DarkTunnel-style clients
- SSH Server and Xray Server operational views
- Domain Manager for panel, SSH, and per-inbound Xray domains
- Nginx route management and Let's Encrypt certificates through Certbot
- Host Settings and SSL certificate status/renewal in the dashboard
- Telegram, Discord, and webhook notifications inherited from the panel core

## Architecture

```text
Internet :80/:443
        |
      Nginx + Certbot
        +-- Bvpn panel (Docker, Python/FastAPI) :8000
        |     `-- Xray core
        +-- Bvpn SSH service (Go) :8880
        `-- Xray WebSocket inbounds

Raw SSH :143 -> Bvpn SSH service
SlowDNS UDP :53 -> DNSTT :5300 -> raw SSH :143
```

The panel and Xray run in one Docker container. Nginx, Certbot, the restricted
Nginx helper, the Go SSH service, and SlowDNS run on the host because they need
direct access to public ports, UDP, certificates, and firewall/NAT rules.

Runtime state is stored under `/var/lib/bvpn`, including the SQLite database,
panel environment, Xray configuration, SSH host key/banner, and Domain Manager
state.

## Development

The dashboard source is in `app/dashboard`. The Go SSH service is in
`ssh-server`, and the restricted host helper is in `nginx-helper`.

Build the panel image with:

```bash
docker build -t bvpn-panel:latest .
```

The included `docker-compose.yml` expects the panel environment at
`/var/lib/bvpn/.env` and persistent state at `/var/lib/bvpn`.

## License and attribution

Bvpn is distributed under the GNU Affero General Public License v3.0. See
[`LICENSE`](LICENSE) and [`NOTICE.md`](NOTICE.md) for attribution and source
obligations.
