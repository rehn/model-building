# model-building

Build a house exterior from settings in the browser and print it: as parts that need no support (the body standing, each roof face lying flat), or in one piece. Requirements are in [docs/PRD.md](docs/PRD.md), decisions in [docs/DECISIONS.md](docs/DECISIONS.md).

```
backend/    Go API: accounts, invites, saved houses, the user's printer settings (SQLite or Postgres)
frontend/   Next.js app; frontend/src/core is the house model and STL export (no DOM, runs in Node too)
charts/     Helm chart for Kubernetes
docs/       PRD and decisions
```

## Run it

You need Docker. Copy the settings file and set at least `ADMIN_EMAIL`:

```sh
cp .env.example .env
docker compose up -d --build
```

Open http://localhost:3000, click **Create the admin account** and sign up with the `ADMIN_EMAIL` address. Invite others under **Invites**.

## Run it on Kubernetes

The Helm chart in [charts/model-building](charts/model-building) runs the web app and the API; only the web app is exposed,
through a Gateway API `HTTPRoute` or an `Ingress`. The houses are in SQLite on a PVC that is kept when the release is
uninstalled, or in your own Postgres (`database.type=postgres` with `database.postgres.url` or `existingSecret`).

```sh
helm install model-building oci://registry-1.docker.io/<dockerhub-user>/model-building --version 0.1.0 \
  --namespace model-building --create-namespace \
  --set adminEmail=you@example.se \
  --set httpRoute.enabled=true --set 'httpRoute.hostnames[0]=hus.example.se' --set httpRoute.tls=true \
  --set 'httpRoute.parentRefs[0].name=gateway' --set 'httpRoute.parentRefs[0].namespace=gateway-system' \
  --set 'httpRoute.parentRefs[0].sectionName=https'
```

Every setting is described in [values.yaml](charts/model-building/values.yaml); `charts/test.sh` checks the chart.

## Release

Pushing a tag `vX.Y.Z` runs the tests and then publishes the images (`model-building-api`, `model-building-web`, for
amd64 and arm64) and the chart to Docker Hub, and makes a GitHub release. The repository needs the variable
`DOCKERHUB_USERNAME` and the secret `DOCKERHUB_TOKEN`.

## Develop

```sh
cd backend && go test ./...
cd frontend && npm install && npm test
charts/test.sh
```

The STL export also works from the command line, without the app:

```sh
cd frontend
npm run stl -- -o house.stl                    # parts: house-body.stl, house-roof-front.stl ...
npm run stl -- house.json -o house.stl --whole --scale 87 --bed 256x256
```
