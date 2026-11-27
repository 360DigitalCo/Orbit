# Signing updates

Orbit installs an update only if the program file inside the release zip carries an Ed25519
signature that matches a public key built into the running copy. A hijacked release page or
download therefore cannot hand out code.

## One-time setup

```sh
openssl genpkey -algorithm ed25519 -out orbit-update-key.pem
# the 64-digit public key:
openssl pkey -in orbit-update-key.pem -pubout -outform DER | tail -c 32 | xxd -p -c 64
```

1. Repository secret `ORBIT_UPDATE_KEY`: the full contents of `orbit-update-key.pem`
   (Settings, Secrets and variables, Actions, Secrets). Keep the file offline afterwards.
2. Repository variable `ORBIT_UPDATE_PUBKEY`: the 64 hex digits printed above (same page, Variables).

The build workflow puts the public key into every build, and the release job signs each program
file (`orbit.exe.sig`, `orbit.sig`, ...) into its zip. Builds made without the variable, and
zips made without the secret, still work as downloads but will not self-update: Orbit says so and
points to the releases page.

Rotating the key: users on old builds must install one release by hand, because they only
trust the old key.
