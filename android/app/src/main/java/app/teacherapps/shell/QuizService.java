package app.teacherapps.shell;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.AssetManager;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import app.teacherapps.shell.quiz.QuizServer;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.InputStream;
import java.util.List;

/**
 * Keeps the Classroom Quiz server running while the teacher uses other apps or the
 * screen is off. Android shows a notification while it runs; "Stop" ends the class.
 * Only apps whose app.json sets "localServer": true start this service.
 */
public class QuizService extends Service {
    private static final String TAG = "TeacherApp";
    public static final int PORT = 8000;
    private static final String CHANNEL = "class_server";
    private static final String CHANNEL_SUBMISSIONS = "submissions";
    private static final int NOTIFICATION_ID = 8000;
    private static final int SUBMISSIONS_ID = 8001;
    private static final String ACTION_STOP = "app.teacherapps.shell.STOP_CLASS";

    private static volatile QuizServer server;
    private static volatile String startError;
    private PowerManager.WakeLock wakeLock;

    // New submissions that arrived while the app was not on screen.
    private static volatile boolean appVisible;
    private static final java.util.ArrayList<String> unseen = new java.util.ArrayList<>();
    private static int unseenCount;

    /** The teacher is looking at the app: the page shows new submissions itself. */
    public static void appShown(Context context) {
        appVisible = true;
        synchronized (unseen) {
            unseen.clear();
            unseenCount = 0;
        }
        NotificationManager nm = (NotificationManager) context.getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(SUBMISSIONS_ID);
    }

    public static void appHidden() {
        appVisible = false;
    }

    public static void start(Context context) {
        Intent intent = new Intent(context, QuizService.class);
        if (Build.VERSION.SDK_INT >= 26) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }
    }

    /** Waits up to the given time for the server to accept connections. */
    public static boolean waitUntilReady(long millis) {
        long end = System.currentTimeMillis() + millis;
        while (System.currentTimeMillis() < end) {
            QuizServer s = server;
            if (s != null && s.isRunning()) return true;
            if (startError != null) return false;
            try {
                Thread.sleep(100);
            } catch (InterruptedException e) {
                return false;
            }
        }
        return false;
    }

    public static boolean isRunning() {
        QuizServer s = server;
        return s != null && s.isRunning();
    }

    public static String getStartError() {
        return startError;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        goForeground("Starting the class…");
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ClassroomQuiz:server");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire(12 * 60 * 60 * 1000L);
        }
        new Thread(this::startServer, "quiz-start").start();
    }

    private void startServer() {
        synchronized (QuizService.class) {
            startServerLocked();
        }
    }

    private void startServerLocked() {
        if (server != null && server.isRunning()) {
            updateNotification();
            return;
        }
        startError = null;
        final AssetManager assets = getAssets();
        QuizServer s = new QuizServer(PORT, new File(getFilesDir(), "classroom-quiz.json"), path -> {
            try (InputStream in = assets.open("www/" + path)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                return out.toByteArray();
            } catch (FileNotFoundException e) {
                return null;
            }
        });
        s.setSubmitListener(this::notifySubmission);
        try {
            s.start();
            server = s;
            updateNotification();
        } catch (Throwable e) {
            Log.e(TAG, "Class server did not start", e);
            startError = "Could not start the class on port " + PORT
                    + ". Is another copy running (for example in Termux)? " + e.getMessage();
            updateText("Could not start: port " + PORT + " is busy");
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopClass();
            return START_NOT_STICKY;
        }
        goForeground(server != null && server.isRunning() ? addressText() : "Starting the class…");
        if (server == null || !server.isRunning()) new Thread(this::startServer, "quiz-start").start();
        return START_STICKY;
    }

    private void stopClass() {
        QuizServer s = server;
        server = null;
        if (s != null) s.stop();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        QuizServer s = server;
        server = null;
        if (s != null) s.stop();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    // ---------- notification ----------

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Class in progress",
                NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Shows while students can join your class");
        channel.setShowBadge(false);
        nm.createNotificationChannel(channel);
        NotificationChannel subs = new NotificationChannel(CHANNEL_SUBMISSIONS, "New submissions",
                NotificationManager.IMPORTANCE_HIGH);
        subs.setDescription("Tells you when a student submits an activity");
        subs.enableVibration(true);
        nm.createNotificationChannel(subs);
    }

    /** Called by the server for every submission; shows one notification that lists the newest ones. */
    private void notifySubmission(String student, String activity, String result) {
        if (appVisible) return;
        String line = student + " submitted " + activity + " · " + result;
        int count;
        java.util.ArrayList<String> lines;
        synchronized (unseen) {
            unseen.add(0, line);
            while (unseen.size() > 6) unseen.remove(unseen.size() - 1);
            unseenCount++;
            count = unseenCount;
            lines = new java.util.ArrayList<>(unseen);
        }
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(this, 2, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.InboxStyle style = new Notification.InboxStyle();
        for (String l : lines) style.addLine(l);
        if (count > lines.size()) style.setSummaryText("+" + (count - lines.size()) + " more");
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL_SUBMISSIONS)
                : new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.stat_notify_chat)
                .setContentTitle(count == 1 ? "New submission" : count + " new submissions")
                .setContentText(line)
                .setStyle(style)
                .setNumber(count)
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_MESSAGE)
                .setContentIntent(openPending);
        if (Build.VERSION.SDK_INT < 26) {
            b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(SUBMISSIONS_ID, b.build());
    }

    private String addressText() {
        QuizServer s = server;
        if (s == null) return "Starting the class…";
        List<String> ips = s.lanIps();
        if (ips.isEmpty()) return "Turn on your hotspot so students can join";
        return "Students join at " + ips.get(0) + ":" + PORT;
    }

    private Notification build(String text) {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
                : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent openPending = PendingIntent.getActivity(this, 0, open, flags);
        Intent stop = new Intent(this, QuizService.class).setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(this, 1, stop, flags);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL)
                : new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.stat_sys_upload_done)
                .setContentTitle(getString(R.string.app_name) + " is running")
                .setContentText(text)
                .setOngoing(true)
                .setShowWhen(false)
                .setContentIntent(openPending)
                .addAction(new Notification.Action.Builder(
                        Icon.createWithResource(this, android.R.drawable.ic_menu_close_clear_cancel),
                        "Stop", stopPending).build());
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    private void goForeground(String text) {
        Notification n = build(text);
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIFICATION_ID, n);
            }
        } catch (RuntimeException e) {
            // Android may refuse when the service is restarted in the background;
            // the class starts again the next time the teacher opens the app.
            Log.w(TAG, "Could not show the class notification", e);
        }
    }

    private void updateNotification() {
        updateText(addressText());
    }

    private void updateText(String text) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIFICATION_ID, build(text));
    }
}
