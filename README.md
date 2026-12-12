# model-building

Build a house exterior from settings in the browser and print it: as parts that need no support (the body standing, each roof face lying flat), or in one piece. Requirements are in [docs/PRD.md](docs/PRD.md), decisions in [docs/DECISIONS.md](docs/DECISIONS.md).

```
backend/    Go API: accounts, invites, saved houses, the user's printer settings (SQLite or Postgres)
frontend/   Next.js app; frontend/src/core is the house model and STL export (no DOM, runs in Node too)
docs/       PRD and decisions
```

## Run it

You need Docker. Copy the settings file and set at least `ADMIN_EMAIL`:

```sh
cp .env.example .env
docker compose up -d --build
```

Open http://localhost:3000, click **Create the admin account** and sign up with the `ADMIN_EMAIL` address. Invite others under **Invites**.

## Develop

```sh
cd backend && go test ./...
cd frontend && npm install && npm test
```

The STL export also works from the command line, without the app:

```sh
cd frontend
npm run stl -- -o house.stl                    # parts: house-body.stl, house-roof-front.stl ...
npm run stl -- house.json -o house.stl --whole --scale 87 --bed 256x256
```
