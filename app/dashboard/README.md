# Bvpn Dashboard

React dashboard for the Bvpn panel.

## Development

Install dependencies and start the development server:

```bash
npm install
npm run dev
```

Set `VITE_BASE_API` in `.env` when the dashboard needs to talk to a panel API
on another origin.

## Production build

```bash
npm run build
```

The production assets are written to `build/` and served by the Bvpn panel.
