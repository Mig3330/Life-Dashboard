# Life dashboard

A semester dashboard that installs from the browser, works offline and syncs through Firebase.

- `docs/` is the app that GitHub Pages serves.
- `source/` has the readable storage code, the service worker and the Firestore security rules.

No entries are stored here. They live in a private Firestore database and on signed-in devices. The Firebase settings in `docs/config.js` identify the project and are not secret: the security rules control access.
