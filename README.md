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

The rules follow the original game's own data where it exists. The real part figures were read from the Steam build's files (see "Credits" below): health, cost, mass, engine strength, projectile damage, fire rate, speed and tracking, shield size, the £1,350 budget, and the overtime and stalemate rules. Parts marked *Remake extra* in the shipyard are our own additions.

- £1,350 per ship on an 11×11 grid. Every part must connect to the Core. A ship needs at least one armour piece, at least 2 engines and at least one weapon.
- **Weapons mount on armour**, as in the original. Turrets swivel within their tracking arc at their own turn speed.
- **Q / E / R** rotate the part you're placing. Clicking a placed part turns it, and clicking a mounted weapon with the same weapon selected turns the turret.
- **Damage types:** *hull damage* hits blocks and *shield damage* hits shield bubbles. The Energy Blaster hits shields twice as hard as hull. The Phase Cannon breaks shields but barely scratches hull. Missiles only take 5 off a shield.
- **Shields** recharge slowly on their own, and much faster with a Generator and Capacitor. A shield that is knocked down stays off until it has recharged to half.
- **Overtime:** from 15 seconds in, and every 15 seconds after, fire rate goes up, turret arcs widen by 1° and the arena shrinks by 15. If nobody deals damage for 15 seconds, or nobody fires for 5, both cores take 15 damage.
- **Movement:** ships drift through space with almost no drag. To change course or slow down they turn and burn against their momentum. Engines only push the way they face, so nothing slides sideways. Each fight starts with both ships facing away from each other, with a little random drift and spin. Ships weave at random, dodge incoming shots and mines when their engines are strong enough, and their turrets lead moving targets.
- **Burst Thruster** (remake extra): a short, powerful kick every 2.5 seconds, used for dodging and quick course changes.
- **Attack modes:** Collide, Close (~8 cells), Medium (~18) and Far (~32). **AI speed** sets the throttle.
- **Original parts:**
  - Core, Basic Armour, Basic Engine, Thrust Engine MK1, Maneuvre Engine MK1
  - Basic Shield, Basic Capacitor, Basic Generator
  - Energy Blaster, Mass Thrower, Phase Cannon, Money Shot, Coherent Laser, Railgun
  - Singleshot Launcher, Rapid Disabler Launcher, Basic and Magnetic Mine Layers
  - Sawblades, Flail, Magnetic Flail, Grappler, plus the unreleased Ramming Prow
- **Remake extras:** Heavy and Reactive Armour, Burst Thruster, Gatling Gun, Flak Cannon, Laser Turret, Swarm Rack, Torpedo Tube, Drill, Repair Bay.

## Credits

*Tactics Forever* is by Projector Games. This is an unofficial fan remake with its own code and artwork. The original part figures come from the data catalogue extracted in [kynigos260-hub/tacticsnow](https://github.com/kynigos260-hub/tacticsnow), which reads them from Steam build 18665242. Only the numbers were used, not any code.
