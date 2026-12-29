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

## Classroom Quiz

`apps/classroom-quiz` is different from the other apps: it runs a small class
server on the teacher's phone (`android/.../QuizService.java` and
`android/.../quiz/QuizServer.java`, switched on by `"localServer": true` in its
`app.json`). Students connect to the teacher's hotspot and open the address shown
in the app in their own browser, so they do not install anything. While a class
runs, Android shows a "Classroom Quiz is running" notification; tap **Stop** there
to end it. Data from the older Termux version can be brought over in
**Settings > Backup & restore**.

## ILAW Planner on the web

ILAW Planner also runs in a browser at https://ele11-app.github.io/Teacher-apps/ilaw/.
`.github/workflows/ilaw-web.yml` publishes it from the same code as the Android app
whenever that code changes on `main`. Saved plans stay in the browser where they
were made; they do not sync with the phone app.

## How it is built

Every push to `main` runs `.github/workflows/build-apks.yml`, which:

1. builds each web app in `apps/<app>/web`,
2. packs it into the Android shell in `android/` (camera, file picker,
   downloads to the Downloads folder, pop-up messages),
3. tests it on an Android emulator, and
4. puts the APK on the Releases page.

To build only one app, run the workflow by hand and type the app's folder name.
