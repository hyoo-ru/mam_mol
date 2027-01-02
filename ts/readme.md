# $mol_ts

## Build and run

```sh
MAM_PULL_DISABLED=1 npm exec mam mol/build
killall node
MAM_PULL_DISABLED=1 node ./mol/build/-/node.js
```

## Test

Open in a browser:

http://localhost:9080/mol/app/docs/-/test.html

Headless:

```sh
curl -sS --max-time 180 -o /tmp/audit.js -w 'audit=%{http_code} time=%{time_total}s\n' \
  'http://localhost:9080/mol/app/docs/-/web.audit.js'
```

Success — `Audit passed` in `/tmp/audit.js`; TS errors — `Audit fail ...` with `error TS...` in the server log.
