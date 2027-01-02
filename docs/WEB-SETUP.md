# Website setup — Dokploy (neoplanner.neomaticlabs.com)

How to put the website (`apps/web`) on our VPS. It's static: Astro builds the pages, Caddy serves
them on port 8080 inside the container, and Traefik (Dokploy's) does HTTPS in front. It's its own
Dokploy **Application**, separate from the server's Compose app (SERVER-SETUP.md): either one can
be redeployed or stopped without touching the other. No environment variables and no secrets.

- ✅ **checked** against Dokploy's current docs (2027-01-01) or tested on the PC.
- ⚠️ **from memory**: check it on the first deploy.

**Before you start:** the website is on `main` and pushed, **with the `pnpm-lock.yaml` that
includes it**. The build stops if the lockfile doesn't match `apps/web/package.json`.

## 1. DNS (Hostinger)

Do this first: if the domain is added in Dokploy before it points to the VPS, the certificate isn't
made ✅.

1. hPanel → **Domains** → `neomaticlabs.com` → **DNS / Nameservers** ⚠️ (menu names).
2. Add a record: type **A**, name **`neoplanner`**, points to **the VPS IP**, TTL **300**.
   Only `neoplanner`, not the whole hostname: Hostinger adds the rest.
3. After a few minutes, on the PC: `nslookup neoplanner.neomaticlabs.com` → the VPS IP.

## 2. The application in Dokploy

1. In the project (`Planner`), create an **Application**. Name: `web`.
2. **General → Source:** this repository, branch **`main`**, Build Path `/` ⚠️.
   - **GitHub** provider (Dokploy's GitHub App): each push deploys by itself ✅.
   - **Public Git URL** also works, but needs a webhook ✅: **Deployments → ⋯ → Copy webhook URL**,
     then on GitHub, the repository's **Settings → Webhooks**: push events, content type
     `application/json`. Treat that URL as a secret.
3. **Autodeploy** on, **Trigger Type: On Push** (GitHub provider) ✅.
4. **Watch Paths** ✅, so only changes to the website redeploy it. Add each one:
   - `apps/web/**`
   - `pnpm-lock.yaml`
   - `pnpm-workspace.yaml`
   - `package.json`
   - `.dockerignore`
5. **Build Type: Dockerfile** ✅

   | Field | Value |
   |---|---|
   | Dockerfile Path | `apps/web/Dockerfile` |
   | Docker Context Path | `.` (the repo root: the lockfile is there) |
   | Docker Build Stage | empty |

6. **Deploy**, and wait until it's done. Leave **Ports** (Advanced) empty: only Traefik should
   reach it ✅.

## 3. The domain

In the application's **Domains**, create one ✅:

| Field | Value |
|---|---|
| Host | `neoplanner.neomaticlabs.com` |
| Path | `/` |
| Container Port | `8080` |
| HTTPS | on |
| Certificate | Let's Encrypt |

An Application's domain works at once, without a redeploy ✅ (the server's Compose app does need
one).

## 4. Check it works

In PowerShell (`curl.exe`, not `curl`):

| Check | Expected |
|---|---|
| `curl.exe -I https://neoplanner.neomaticlabs.com/` | `200`, `cache-control: no-cache`, a `content-security-policy` |
| `curl.exe -I http://neoplanner.neomaticlabs.com/` | a redirect to `https://` |
| `curl.exe -I -H "Accept-Encoding: br" https://neoplanner.neomaticlabs.com/` | `content-encoding: br` |
| `curl.exe -I https://neoplanner.neomaticlabs.com/privacy` | `308` to `/privacy/` |
| `curl.exe -I https://neoplanner.neomaticlabs.com/nope` | `404` (in the browser, our 404 page) |

Then open it in the browser and on the phone, and click both downloads.

If something fails:

- **The build stops at `pnpm install`** with `ERR_PNPM_OUTDATED_LOCKFILE`: run `pnpm install` on the
  PC, commit `pnpm-lock.yaml`, push.
- **`502` or `404 page not found` in plain text** (Traefik's, not ours): the container port isn't
  8080, or the container isn't healthy yet. See its **Logs**.
- **Certificate error:** the DNS didn't point to the VPS yet. Fix it, then delete the domain in
  Dokploy and add it again ✅.
- **The browser blocks something** ("Content Security Policy" in its console): the page loads from
  another site. Keep the file in `apps/web`, or allow that site in `apps/web/Caddyfile`.

## 5. Later

- **New version of the apps:** publish the release on GitHub first, then change the version in
  `apps/web/src/site.ts` (the only place), push to `main`. Dokploy redeploys it. Click both
  downloads afterwards.
- **Another address:** the new A record (§1), the address in `apps/web/src/site.ts`, push, then the
  new domain in Dokploy (§3). Keep the old domain there until nobody uses it. Browsers that
  visited the old one only accept HTTPS on it for a year (HSTS), so don't serve it without HTTPS.
- **Headers and caching** are in `apps/web/Caddyfile`. Pages are checked on every visit, so a
  deploy shows at once; the favicon and the social image can take a day.
- **The logs** (Dokploy → **Logs**) have one line per request, with the visitor's IP and browser.
