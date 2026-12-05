# Teacher apps

Offline Android versions of my classroom apps. Each app in `apps/` is a web app
that is packed inside an Android app, so it works without internet and without
any hosting subscription. Saved data stays on the phone.

## Getting the apps

Open **Releases** on this page (on your phone), pick the app, and download the
`.apk` file. Open it to install. The first time, Android asks you to allow
installing apps from your browser or Files app.

Install new versions over the old one. **Do not uninstall first**, because
uninstalling deletes the app's saved data (learners, attendance and so on).

## How it is built

Every push to `main` runs `.github/workflows/build-apks.yml`, which:

1. builds each web app in `apps/<app>/web`,
2. packs it into the Android shell in `android/` (camera, file picker,
   downloads to the Downloads folder, pop-up messages),
3. tests it on an Android emulator, and
4. puts the APK on the Releases page.

To build only one app, run the workflow by hand and type the app's folder name.
