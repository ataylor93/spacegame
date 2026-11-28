# Tactics Forever remake

A fan remake of *Tactics Forever* by Projector Games. Players build block spaceships in the browser and submit them. The big screen runs winner-stays-on fights on its own, with no one controlling the ships.

- **`/`** is the shipyard. Players build, test-fight and submit ships, and can watch the live ladder.
- **`/show`** is the projector view. It runs fights non-stop, shows the champion and the queue, and displays the address people use to join.

## Run it on Unraid

Every push to `main` builds a Docker image at `ghcr.io/ataylor93/spacegame:latest` (see `.github/workflows/docker.yml`).

1. **One-off:** after the first build finishes, go to GitHub → your profile → Packages → `spacegame` → Package settings, and set visibility to **Public**. Otherwise Unraid needs a GitHub token to pull the image.
2. In Unraid go to **Docker → Add Container** and enter:
   - Repository: `ghcr.io/ataylor93/spacegame:latest`
   - Port: container `8080` → host `8080` (or any free port)
   - Path: container `/data` → host `/mnt/user/appdata/spacegame`
   - Variable `ADMIN_KEY`: a password for the admin actions below
   - Variable `PUBLIC_URL` (optional): the address shown on the projector, e.g. `http://192.168.1.10:8080` or `https://tactics.example.com`
3. Open `http://<unraid-ip>:8080/show` on the projector PC and click **Full screen**, or press F11. For a hands-off setup, run Chrome in kiosk mode: `chrome --kiosk http://<unraid-ip>:8080/show`.
4. Players open `http://<unraid-ip>:8080/` on their phone or laptop.

To let people join from outside your network, put the container behind Nginx Proxy Manager with a hostname, and set `PUBLIC_URL` to that hostname.

`docker-compose.yml` is included if you prefer Compose.

## Settings (environment variables)

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `8080` | Port the server listens on |
| `DATA_DIR` | `/data` | Where `state.json` (queue, champion, log) is saved |
| `ADMIN_KEY` | *(none)* | Turns on the admin API |
| `PUBLIC_URL` | page address | Join link shown on the projector |
| `SEED_PRESETS` | `1` | Start a fresh ladder with the house ships |
| `REQUEUE_LOSERS` | `1` | Losers go to the back of the queue, so the show never stops |
| `MAX_QUEUE` | `100` | Maximum number of ships waiting |

## Admin

```sh
# reset the ladder (house ships only); add {"empty":true} for a completely empty ladder
curl -X POST -H "x-admin-key: $KEY" http://host:8080/api/admin/reset
# remove a ship by name
curl -X POST -H "x-admin-key: $KEY" -d '{"name":"Wasp"}' http://host:8080/api/admin/remove
# put the current fight back in the queue
curl -X POST -H "x-admin-key: $KEY" http://host:8080/api/admin/skip
```

## How it works

- `public/sim.js` is the battle simulation. It's deterministic: the same two ships and the same seed always give the same fight. The server and browser share this file, so the projector plays the fight and the server re-runs it to record the result. A browser can't fake a win.
- `server.js` is plain Node with no npm packages. It serves the page, validates submissions (one every 5 seconds per IP, and resubmitting the same ship name replaces the queued version), and runs the ladder.
- `public/index.html` contains the shipyard, test arena, live ladder and projector view.

Run it locally with `node server.js`, then open http://localhost:8080.

## Gameplay summary

- 1,500 cash per ship, on a 15×15 grid. Every block must connect to the Command Core, and a ship needs at least one engine and one weapon.
- **Q / E / R** rotate the part you're placing. Click a placed part to turn it. Rotation matters: engines push the way they face, and weapons fire within an arc around where they point.
- **Attack modes:** Collide (ram and stay in contact), Close (~6 cells), Medium (~14), Far (~26). **AI speed** sets the throttle.
- **Parts:**
  - Armour: plating, heavy armour, reactive armour
  - Engines: basic, MK1, manoeuvre thrusters
  - Weapons: pulse cannon, gatling, flak, laser turret, ion cannon, heavy laser, railgun
  - Shields: generator
  - Missiles: missile pod, swarm rack, torpedo
  - Melee: ram prow, saw blade, drill
  - Engineering: repair bay
- Melee ignores shields. The drill also ignores armour damage reduction. Ion cannons do triple damage to shields and half to hull.
