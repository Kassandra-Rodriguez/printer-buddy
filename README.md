# Printer Buddy

A shared notepad for a 3D print farm: what filament is in each AMS slot, which
plate is on, and which printers are prepped. Set it up on your phone in the
garage, read it at your desk.

- `docs/` is the web app (GitHub Pages) and the Scriptable widget.
- `firestore.rules` keeps each person's printers private to them.

To run your own copy: create a Firebase project with Email/Password sign-in and
Firestore, publish `firestore.rules`, and put your settings in `docs/config.js`.
