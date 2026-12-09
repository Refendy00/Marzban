# Bvpn Nginx Helper

Host-side helper for Domain Manager after replacing Caddy with Nginx.

The panel container talks to this service over loopback with a shared secret.
The helper only renders validated Bvpn-managed Nginx server blocks, runs
`nginx -t`, reloads Nginx, and obtains/renews validated domain certificates
with Certbot webroot. It does not accept raw Nginx configuration or arbitrary
commands.

Install on the host after installing Nginx and Certbot:

```bash
sudo bash nginx-helper/install.sh /var/lib/marzban/.env
```

The installer creates `/etc/bvpn-nginx-helper.env`, writes the matching
`DOMAIN_NGINX_HELPER_URL` and `DOMAIN_NGINX_HELPER_SECRET` to the panel env
file, and enables `bvpn-nginx-helper.service`.

Managed Nginx configuration is written to
`/etc/nginx/sites-available/bvpn-managed.conf`; link it into
`/etc/nginx/sites-enabled/` during host setup. Existing unmanaged sites, such
as `loh2.my.id`, remain separate files and are protected from Domain Manager
conflicts.
