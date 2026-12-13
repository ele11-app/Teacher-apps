package app.teacherapps.shell.quiz;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UnsupportedEncodingException;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.Charset;
import java.io.RandomAccessFile;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The Classroom Quiz server: serves the teacher and student pages and the quiz API
 * to every device on the teacher's hotspot. Same behaviour as the Python server.py.
 * Plain Java only (no Android classes), so it can also be run and tested on a computer.
 */
public final class QuizServer {

    /** Told about each new submission, so the phone can notify the teacher. */
    public interface SubmitListener {
        void onSubmit(String studentName, String activityTitle, String result);
    }

    /** Where the web pages come from (the APK's assets on a phone, a folder on a computer). */
    public interface Files {
        /** Returns the file's bytes, or null if there is no such file. */
        byte[] read(String path) throws IOException;
    }

    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final Charset LATIN1 = Charset.forName("ISO-8859-1");
    private static final Pattern SPACES = Pattern.compile("[\\s\\u00a0\\u2007\\u202f\\u3000]+");

    private final int port;
    private final File dataFile;
    private final File mediaDir;
    private final Files files;
    /** How far each group has got (kept in memory only): "session/group" -> {answered, total, at}. */
    private final Map<String, Object> progress = new LinkedHashMap<>();
    private final Object lock = new Object();
    private final SecureRandom random = new SecureRandom();
    private Map<String, Object> db;
    private ServerSocket serverSocket;
    private ExecutorService pool;
    private volatile boolean running;
    private volatile SubmitListener submitListener;
    private List<String> ipCache = new ArrayList<>();
    private long ipCacheTime;

    public QuizServer(int port, File dataFile, Files files) {
        this.port = port;
        this.dataFile = dataFile;
        this.mediaDir = new File(dataFile.getAbsoluteFile().getParentFile(), "classroom-quiz-media");
        this.files = files;
    }

    public void setSubmitListener(SubmitListener listener) {
        submitListener = listener;
    }

    public int getPort() {
        return port;
    }

    public boolean isRunning() {
        return running;
    }

    // ---------- start and stop ----------

    public synchronized void start() throws IOException {
        if (running) return;
        synchronized (lock) {
            db = load();
        }
        ServerSocket ss = new ServerSocket();
        ss.setReuseAddress(true);
        ss.bind(new InetSocketAddress(port), 64);
        serverSocket = ss;
        pool = Executors.newCachedThreadPool();
        running = true;
        Thread acceptor = new Thread(this::acceptLoop, "quiz-server");
        acceptor.setDaemon(true);
        acceptor.start();
    }

    public synchronized void stop() {
        running = false;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (IOException ignored) {
            // already closed
        }
        if (pool != null) pool.shutdownNow();
    }

    private void acceptLoop() {
        while (running) {
            try {
                final Socket s = serverSocket.accept();
                pool.execute(() -> handle(s));
            } catch (IOException e) {
                if (!running) return;
            } catch (RuntimeException e) {
                // pool shut down while accepting
                if (!running) return;
            }
        }
    }

    // ---------- data ----------

    @SuppressWarnings("unchecked")
    private Map<String, Object> load() {
        Map<String, Object> d = null;
        for (File f : new File[]{dataFile, new File(dataFile.getPath() + ".bak")}) {
            if (d != null) break;
            if (!f.exists()) continue;
            try {
                Object o = Json.parse(new String(readAll(new FileInputStream(f)), UTF8));
                if (o instanceof Map) d = (Map<String, Object>) o;
            } catch (Exception ignored) {
                // try the backup
            }
        }
        if (d == null) d = new LinkedHashMap<>();
        Map<String, Object> settings = map(d.get("settings"));
        if (settings == null) {
            settings = new LinkedHashMap<>();
            d.put("settings", settings);
        }
        if (!settings.containsKey("className")) settings.put("className", "My Class");
        if (!settings.containsKey("teacherPin")) settings.put("teacherPin", "1234");
        if (!settings.containsKey("baseUrl")) settings.put("baseUrl", "");
        for (String k : new String[]{"students", "activities", "submissions", "tokens", "groupSessions"}) {
            if (!(d.get(k) instanceof List)) d.put(k, new ArrayList<Object>());
        }
        if (!(d.get("roleCounts") instanceof Map)) d.put("roleCounts", new LinkedHashMap<String, Object>());
        return d;
    }

    private void save() {
        try {
            File parent = dataFile.getParentFile();
            if (parent != null && !parent.exists()) parent.mkdirs();
            byte[] bytes = Json.write(db).getBytes(UTF8);
            File tmp = new File(dataFile.getPath() + ".tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(bytes);
                out.getFD().sync();
            }
            if (!tmp.renameTo(dataFile)) {
                try (FileOutputStream out = new FileOutputStream(dataFile)) {
                    out.write(bytes);
                }
                tmp.delete();
            }
            try (FileOutputStream out = new FileOutputStream(dataFile.getPath() + ".bak")) {
                out.write(bytes);
            }
        } catch (IOException e) {
            throw new RuntimeException("Could not save data: " + e.getMessage(), e);
        }
    }

    // ---------- helpers ----------

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object o) {
        return o instanceof Map ? (Map<String, Object>) o : null;
    }

    @SuppressWarnings("unchecked")
    private static List<Object> list(Object o) {
        return o instanceof List ? (List<Object>) o : new ArrayList<Object>();
    }

    private List<Object> col(String name) {
        return list(db.get(name));
    }

    private Map<String, Object> settings() {
        return map(db.get("settings"));
    }

    private static String str(Object o) {
        if (o == null) return "";
        if (o instanceof Double) {
            double d = (Double) o;
            if (d == Math.rint(d) && Math.abs(d) < 1e15) return Long.toString((long) d);
        }
        return o.toString();
    }

    /** Python-style truthiness, as server.py uses "x or default". */
    private static boolean truthy(Object o) {
        if (o == null) return false;
        if (o instanceof Boolean) return (Boolean) o;
        if (o instanceof Number) return ((Number) o).doubleValue() != 0;
        if (o instanceof String) return !((String) o).isEmpty();
        if (o instanceof List) return !((List<?>) o).isEmpty();
        if (o instanceof Map) return !((Map<?, ?>) o).isEmpty();
        return true;
    }

    private static double num(Object o, double fallback) {
        if (o instanceof Number) return ((Number) o).doubleValue();
        if (o instanceof String) {
            try {
                return Double.parseDouble(((String) o).trim());
            } catch (NumberFormatException e) {
                return fallback;
            }
        }
        if (o instanceof Boolean) return ((Boolean) o) ? 1 : 0;
        return fallback;
    }

    private static boolean bool(Object o, boolean fallback) {
        if (o == null) return fallback;
        return truthy(o);
    }

    private static Map<String, Object> find(List<Object> lst, Object id) {
        if (id == null) return null;
        for (Object o : lst) {
            Map<String, Object> m = map(o);
            if (m != null && str(m.get("id")).equals(str(id))) return m;
        }
        return null;
    }

    private Map<String, Object> findStudentIgnoreCase(String id) {
        for (Object o : col("students")) {
            Map<String, Object> m = map(o);
            if (m != null && str(m.get("id")).equalsIgnoreCase(id)) return m;
        }
        return null;
    }

    private static String hex(int n) {
        return UUID.randomUUID().toString().replace("-", "").substring(0, n);
    }

    private static String now() {
        return new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(new Date());
    }

    private static String norm(Object s) {
        return SPACES.matcher(str(s)).replaceAll(" ").trim().toLowerCase(Locale.ROOT);
    }

    private static double round2(double d) {
        return Math.round(d * 100.0) / 100.0;
    }

    private static Map<String, Object> obj(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int k = 0; k + 1 < kv.length; k += 2) m.put((String) kv[k], kv[k + 1]);
        return m;
    }

    // ---------- grading ----------

    /** An interactive item's answer: the JSON object the phone sent ({part: value}). */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> answerObject(Object a) {
        if (a instanceof Map) return (Map<String, Object>) a;
        String t = str(a).trim();
        if (t.startsWith("{")) {
            try {
                Object o = Json.parse(t);
                if (o instanceof Map) return (Map<String, Object>) o;
            } catch (RuntimeException ignored) {
                // a broken answer counts as blank
            }
        }
        return new LinkedHashMap<>();
    }

    private static Map<String, Object> grade(Map<String, Object> activity, Map<String, Object> answers,
                                             Map<String, Object> manual) {
        if (manual == null) manual = new LinkedHashMap<>();
        if (answers == null) answers = new LinkedHashMap<>();
        Set<String> hints = new HashSet<>();
        for (String h : str(answers.get("_hints")).split(",")) if (!h.trim().isEmpty()) hints.add(h.trim());
        double total = 0, maxs = 0;
        int pending = 0;
        Map<String, Object> detail = new LinkedHashMap<>();
        for (Object qo : list(activity.get("questions"))) {
            Map<String, Object> q = map(qo);
            if (q == null) continue;
            String qid = str(q.get("id"));
            Map<String, Object> key = map(q.get("key"));
            double pts = key != null ? num(q.get("points"), 0) : truthy(q.get("points")) ? num(q.get("points"), 1) : 1;
            maxs += pts;
            Object a = answers.containsKey(qid) ? answers.get(qid) : "";
            String t = str(q.get("type"));
            double got;
            Boolean correct;
            Map<String, Object> parts = null;
            if (key != null) {
                // interactive item: each part (card, count, tap, goal, point) is graded on its own
                Map<String, Object> v = answerObject(a);
                parts = new LinkedHashMap<>();
                double sum = 0;
                int n = 0;
                for (Object so : list(key.get("slots"))) {
                    Map<String, Object> slot = map(so);
                    if (slot == null) continue;
                    double sc = Slots.score(slot, v.get(str(slot.get("id"))));
                    parts.put(str(slot.get("id")), round2(sc));
                    sum += sc;
                    n++;
                }
                if (n == 0) {
                    got = 0;
                    correct = null;
                } else {
                    double frac = sum / n;
                    got = round2(pts * frac);
                    correct = frac >= 1 - 1e-9;
                }
            } else if (t.equals("essay")) {
                got = 0;
                correct = null;
                if (!manual.containsKey(qid)) pending++;
            } else {
                boolean ok;
                if (t.equals("short")) {
                    ok = false;
                    String na = norm(a);
                    for (String x : str(q.get("answer")).split("\\|", -1)) {
                        String nx = norm(x);
                        if (!nx.isEmpty() && nx.equals(na)) ok = true;
                    }
                } else {
                    ok = norm(a).equals(norm(q.get("answer")));
                }
                got = ok ? pts : 0;
                correct = ok;
            }
            boolean usedHint = hints.contains(qid) && truthy(q.get("hint"));
            if (usedHint) got = Math.max(0, round2(got - (q.containsKey("hintCost") ? num(q.get("hintCost"), 0.5) : 0.5)));
            if (manual.containsKey(qid)) got = num(manual.get(qid), 0);
            Map<String, Object> d = obj("earned", got, "correct", correct);
            if (parts != null) d.put("parts", parts);
            if (usedHint) d.put("hint", true);
            detail.put(qid, d);
            total += got;
        }
        return obj("score", round2(total), "max", round2(maxs), "pending", pending, "detail", detail);
    }

    private void regradeAll(String activityId) {
        for (Object so : col("submissions")) {
            Map<String, Object> s = map(so);
            if (s == null) continue;
            if (activityId != null && !str(s.get("activityId")).equals(activityId)) continue;
            Map<String, Object> a = find(col("activities"), s.get("activityId"));
            if (a != null) s.putAll(grade(a, map(s.get("answers")), map(s.get("manual"))));
        }
    }

    /** What the students' phones receive: the questions without their answers. */
    private static Map<String, Object> publicActivity(Map<String, Object> a) {
        List<Object> qs = new ArrayList<>();
        for (Object qo : list(a.get("questions"))) {
            Map<String, Object> q = map(qo);
            if (q == null) continue;
            Map<String, Object> pq;
            if (map(q.get("pub")) != null) {
                // interactive item: its student version was made by the activity kit when the teacher saved it
                pq = new LinkedHashMap<>(map(q.get("pub")));
                pq.put("id", q.get("id"));
                pq.put("type", q.get("type"));
                if (q.containsKey("text")) pq.put("text", q.get("text"));
                pq.put("points", q.get("points"));
            } else {
                pq = new LinkedHashMap<>();
                for (String k : new String[]{"id", "type", "text", "choices", "points", "media", "table", "hint", "hintCost"}) {
                    if (q.containsKey(k)) pq.put(k, q.get(k));
                }
            }
            qs.add(pq);
        }
        return obj("id", a.get("id"), "title", a.get("title"),
                "instructions", a.containsKey("instructions") ? a.get("instructions") : "",
                "questions", qs, "showScore", bool(a.get("showScore"), true),
                "showFeedback", bool(a.get("showFeedback"), false), "minutes", a.get("minutes"), "timeLimit", a.get("timeLimit"));
    }

    // ---------- network addresses ----------

    /** Hotspot addresses first; mobile data and VPN addresses are left out. */
    public List<String> lanIps() {
        synchronized (this) {
            if (System.currentTimeMillis() - ipCacheTime < 15000 && !ipCache.isEmpty()) return ipCache;
        }
        final Map<String, Integer> ranked = new LinkedHashMap<>();
        try {
            Enumeration<NetworkInterface> all = NetworkInterface.getNetworkInterfaces();
            if (all != null) {
                for (NetworkInterface ni : Collections.list(all)) {
                    try {
                        if (!ni.isUp() || ni.isLoopback()) continue;
                    } catch (SocketException e) {
                        continue;
                    }
                    String name = ni.getName() == null ? "" : ni.getName().toLowerCase(Locale.ROOT);
                    int rank = rankInterface(name);
                    if (rank < 0) continue;
                    for (InetAddress addr : Collections.list(ni.getInetAddresses())) {
                        if (!(addr instanceof Inet4Address)) continue;
                        String ip = addr.getHostAddress();
                        if (ip.startsWith("127.") || ip.startsWith("169.254.") || ip.startsWith("0.")) continue;
                        Integer old = ranked.get(ip);
                        if (old == null || rank < old) ranked.put(ip, rank);
                    }
                }
            }
        } catch (Exception ignored) {
            // fall back to the route probe below
        }
        if (ranked.isEmpty()) {
            for (String target : new String[]{"192.168.43.255", "10.255.255.255", "172.20.10.15", "8.8.8.8"}) {
                try (DatagramSocket d = new DatagramSocket()) {
                    d.connect(InetAddress.getByName(target), 80);
                    String ip = d.getLocalAddress().getHostAddress();
                    if (!ip.startsWith("0.") && !ip.startsWith("127.") && !ranked.containsKey(ip)) ranked.put(ip, 5);
                } catch (Exception ignored) {
                    // no route
                }
            }
        }
        List<String> out = new ArrayList<>(ranked.keySet());
        Collections.sort(out, (x, y) -> {
            int c = Integer.compare(ranked.get(x), ranked.get(y));
            return c != 0 ? c : x.compareTo(y);
        });
        synchronized (this) {
            ipCache = out;
            ipCacheTime = System.currentTimeMillis();
        }
        return out;
    }

    private static int rankInterface(String name) {
        if (name.startsWith("rmnet") || name.startsWith("ccmni") || name.startsWith("v4-") || name.startsWith("tun")
                || name.startsWith("ppp") || name.startsWith("dummy") || name.startsWith("ifb") || name.startsWith("ims")
                || name.startsWith("seth") || name.startsWith("clat") || name.startsWith("p2p") || name.startsWith("aware")) {
            return -1;
        }
        if (name.startsWith("ap") || name.startsWith("swlan") || name.startsWith("softap") || name.startsWith("wlan1")
                || name.startsWith("wlan2") || name.startsWith("wigig")) {
            return 0;
        }
        if (name.startsWith("rndis") || name.startsWith("usb") || name.startsWith("ncm") || name.startsWith("bt-pan")) return 1;
        if (name.startsWith("wlan") || name.startsWith("eth") || name.startsWith("en")) return 2;
        return 3;
    }

    // ---------- HTTP ----------

    private static final class Request {
        String method;
        String path;
        String query = "";
        Map<String, String> headers = new LinkedHashMap<>();
        byte[] body = new byte[0];
        boolean loopback;
        long length;
        InputStream in;
    }

    private static final class Response {
        int status = 200;
        String type = "application/json; charset=utf-8";
        byte[] body = new byte[0];
        Map<String, String> headers = new LinkedHashMap<>();
        /** A file sent from the disk (pictures and videos), from byte fileStart, fileLength bytes. */
        File file;
        long fileStart;
        long fileLength;
    }

    private void handle(Socket s) {
        try {
            s.setSoTimeout(20000);
            InputStream in = new BufferedInputStream(s.getInputStream());
            Request req = readRequest(in);
            if (req == null) return;
            req.loopback = s.getInetAddress() != null && s.getInetAddress().isLoopbackAddress();
            Response res;
            try {
                if (req.method.equals("POST") && req.path.equals("/api/teacher/media")) {
                    res = isTeacher(req) ? uploadMedia(req) : error("Please log in as teacher.", 401);
                } else if (req.length > 25_000_000) {
                    res = error("This is too large to send.", 400);
                } else {
                    readBody(req);
                    res = route(req);
                }
            } catch (Exception e) {
                res = error("Server error: " + e.getMessage(), 500);
            }
            writeResponse(s.getOutputStream(), res, "HEAD".equals(req.method));
        } catch (IOException ignored) {
            // the browser closed the connection
        } finally {
            try {
                s.close();
            } catch (IOException ignored) {
                // already closed
            }
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') b.write(c);
            if (b.size() > 16384) throw new IOException("Header too long");
        }
        if (c == -1 && b.size() == 0) return null;
        return new String(b.toByteArray(), LATIN1);
    }

    private static Request readRequest(InputStream in) throws IOException {
        String line = readLine(in);
        if (line == null || line.isEmpty()) return null;
        String[] parts = line.split(" ");
        if (parts.length < 2) return null;
        Request r = new Request();
        r.method = parts[0].toUpperCase(Locale.ROOT);
        String target = parts[1];
        int q = target.indexOf('?');
        String rawPath = q >= 0 ? target.substring(0, q) : target;
        if (q >= 0) r.query = target.substring(q + 1);
        int hash = rawPath.indexOf('#');
        if (hash >= 0) rawPath = rawPath.substring(0, hash);
        r.path = rawPath;
        int count = 0;
        while (true) {
            String h = readLine(in);
            if (h == null || h.isEmpty()) break;
            if (++count > 100) throw new IOException("Too many headers");
            int c = h.indexOf(':');
            if (c > 0) r.headers.put(h.substring(0, c).trim().toLowerCase(Locale.ROOT), h.substring(c + 1).trim());
        }
        try {
            r.length = Long.parseLong(r.headers.containsKey("content-length") ? r.headers.get("content-length") : "0");
        } catch (NumberFormatException ignored) {
            r.length = 0;
        }
        r.in = in;
        return r;
    }

    private static void readBody(Request r) throws IOException {
        int len = (int) Math.max(0, r.length);
        if (len <= 0) return;
        byte[] body = new byte[len];
        int off = 0;
        while (off < len) {
            int n = r.in.read(body, off, len - off);
            if (n < 0) break;
            off += n;
        }
        r.body = body;
    }

    private static String reason(int code) {
        switch (code) {
            case 200: return "OK";
            case 206: return "Partial Content";
            case 302: return "Found";
            case 400: return "Bad Request";
            case 401: return "Unauthorized";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            default: return "Error";
        }
    }

    private static void writeResponse(OutputStream out, Response res, boolean head) throws IOException {
        StringBuilder h = new StringBuilder();
        h.append("HTTP/1.1 ").append(res.status).append(' ').append(reason(res.status)).append("\r\n");
        h.append("Server: ClassroomQuiz/1.0\r\n");
        h.append("Content-Type: ").append(res.type).append("\r\n");
        h.append("Content-Length: ").append(res.file != null ? res.fileLength : res.body.length).append("\r\n");
        h.append("Connection: close\r\n");
        if (!res.headers.containsKey("Cache-Control")) h.append("Cache-Control: no-cache\r\n");
        for (Map.Entry<String, String> e : res.headers.entrySet()) {
            h.append(e.getKey()).append(": ").append(e.getValue()).append("\r\n");
        }
        h.append("\r\n");
        out.write(h.toString().getBytes(UTF8));
        if (!head && res.file != null) {
            try (RandomAccessFile f = new RandomAccessFile(res.file, "r")) {
                f.seek(res.fileStart);
                byte[] buf = new byte[65536];
                long left = res.fileLength;
                while (left > 0) {
                    int n = f.read(buf, 0, (int) Math.min(buf.length, left));
                    if (n < 0) break;
                    out.write(buf, 0, n);
                    left -= n;
                }
            }
        } else if (!head) {
            out.write(res.body);
        }
        out.flush();
    }

    private static Response json(Object obj, int code) {
        Response r = new Response();
        r.status = code;
        r.body = Json.write(obj).getBytes(UTF8);
        r.headers.put("Cache-Control", "no-store");
        return r;
    }

    private static Response json(Object obj) {
        return json(obj, 200);
    }

    private static Response error(String msg, int code) {
        return json(obj("error", msg), code);
    }

    private static Response redirect(String loc) {
        Response r = new Response();
        r.status = 302;
        r.type = "text/plain";
        r.headers.put("Location", loc);
        return r;
    }

    private static String param(String query, String name) {
        for (String pair : query.split("&")) {
            int e = pair.indexOf('=');
            String k = e >= 0 ? pair.substring(0, e) : pair;
            if (decode(k).equals(name)) return e >= 0 ? decode(pair.substring(e + 1)) : "";
        }
        return "";
    }

    private static String decode(String s) {
        try {
            return URLDecoder.decode(s, "UTF-8");
        } catch (UnsupportedEncodingException | IllegalArgumentException e) {
            return s;
        }
    }

    private boolean isTeacher(Request req) {
        if (req.loopback) return true; // the teacher's own phone
        String cookie = req.headers.get("cookie");
        if (cookie == null) return false;
        for (String part : cookie.split(";")) {
            int e = part.indexOf('=');
            if (e < 0) continue;
            if (part.substring(0, e).trim().equals("cq_teacher")) {
                String tok = part.substring(e + 1).trim();
                synchronized (lock) {
                    for (Object t : col("tokens")) if (str(t).equals(tok)) return true;
                }
            }
        }
        return false;
    }

    private static final Map<String, String> MIME = new LinkedHashMap<>();

    static {
        MIME.put(".html", "text/html; charset=utf-8");
        MIME.put(".js", "application/javascript; charset=utf-8");
        MIME.put(".mjs", "application/javascript; charset=utf-8");
        MIME.put(".css", "text/css; charset=utf-8");
        MIME.put(".svg", "image/svg+xml");
        MIME.put(".png", "image/png");
        MIME.put(".jpg", "image/jpeg");
        MIME.put(".ico", "image/x-icon");
        MIME.put(".json", "application/json");
        MIME.put(".webmanifest", "application/manifest+json");
        MIME.put(".woff2", "font/woff2");
        MIME.put(".txt", "text/plain; charset=utf-8");
        MIME.put(".jpeg", "image/jpeg");
        MIME.put(".gif", "image/gif");
        MIME.put(".webp", "image/webp");
        MIME.put(".mp4", "video/mp4");
        MIME.put(".m4v", "video/mp4");
        MIME.put(".webm", "video/webm");
        MIME.put(".3gp", "video/3gpp");
        MIME.put(".mov", "video/quicktime");
        MIME.put(".mp3", "audio/mpeg");
        MIME.put(".m4a", "audio/mp4");
    }

    private Response staticFile(String path) throws IOException {
        if (path.isEmpty() || path.equals("/")) path = "/index.html";
        if (path.equals("/teacher")) path = "/teacher.html";
        if (path.equals("/tv")) path = "/tv.html";
        String clean = decode(path);
        if (clean.contains("..") || clean.contains("\\")) return notFound();
        byte[] data = files.read(clean.substring(1));
        if (data == null) return notFound();
        Response r = new Response();
        int dot = clean.lastIndexOf('.');
        String ext = dot >= 0 ? clean.substring(dot).toLowerCase(Locale.ROOT) : "";
        r.type = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
        r.body = data;
        return r;
    }

    private static Response notFound() {
        Response r = new Response();
        r.status = 404;
        r.type = "text/plain; charset=utf-8";
        r.body = "Not found".getBytes(UTF8);
        return r;
    }

    private Response route(Request req) throws IOException {
        String p = req.path;
        if (req.method.equals("POST")) {
            Map<String, Object> b;
            try {
                Object o = Json.parse(new String(req.body, UTF8));
                b = map(o) != null ? map(o) : new LinkedHashMap<String, Object>();
            } catch (Exception e) {
                return error("Bad request", 400);
            }
            synchronized (lock) {
                return post(req, p, b);
            }
        }
        if (!req.method.equals("GET") && !req.method.equals("HEAD")) return error("Unknown", 404);

        Matcher card = Pattern.compile("^/card/([^/]+)$").matcher(p);
        if (card.matches()) {
            String sid = decode(card.group(1));
            String enc = URLEncoder.encode(sid, "UTF-8").replace("+", "%20");
            return isTeacher(req) ? redirect("/teacher.html#student=" + enc) : redirect("/?id=" + enc);
        }
        if (p.equals("/api/info")) {
            Map<String, Object> s = settings();
            return json(obj("className", s.get("className"), "ips", lanIps(), "port", port,
                    "baseUrl", s.containsKey("baseUrl") ? s.get("baseUrl") : "", "teacher", isTeacher(req),
                    "loopback", req.loopback, "server", "android"));
        }
        if (p.equals("/api/student")) {
            String sid = param(req.query, "id").trim();
            synchronized (lock) {
                Map<String, Object> st = findStudentIgnoreCase(sid);
                if (st == null) return error("Student ID not found. Check your card or ask your teacher.", 404);
                Map<String, Object> done = new LinkedHashMap<>();
                for (Object so : col("submissions")) {
                    Map<String, Object> s = map(so);
                    if (s == null || !str(s.get("studentId")).equals(str(st.get("id")))) continue;
                    Map<String, Object> a = find(col("activities"), s.get("activityId"));
                    if (a == null) continue;
                    boolean show = bool(a.get("showScore"), true);
                    // review: the teacher lets learners see their answers with corrections and feedback
                    done.put(str(s.get("activityId")), obj("score", show ? s.get("score") : null,
                            "max", show ? s.get("max") : null, "pending", s.get("pending"),
                            "submittedAt", s.get("submittedAt"), "title", a.get("title"),
                            "review", bool(a.get("showFeedback"), false),
                            "group", s.containsKey("groupName") ? s.get("groupName") : null));
                }
                List<Object> acts = new ArrayList<>();
                for (Object ao : col("activities")) {
                    Map<String, Object> a = map(ao);
                    if (a != null && bool(a.get("open"), false)) {
                        acts.add(obj("id", a.get("id"), "title", a.get("title"),
                                "count", list(a.get("questions")).size()));
                    }
                }
                return json(obj("student", st, "activities", acts, "done", done));
            }
        }
        if (p.startsWith("/media/")) return mediaFile(p.substring(7), req.headers.get("range"));
        if (p.equals("/api/group")) {
            synchronized (lock) {
                return groupInfo(param(req.query, "token"));
            }
        }
        if (p.equals("/api/review")) {
            synchronized (lock) {
                return studentReview(param(req.query, "activity"), param(req.query, "student"), param(req.query, "token"));
            }
        }
        if (p.equals("/api/activity")) {
            synchronized (lock) {
                Map<String, Object> a = find(col("activities"), param(req.query, "id"));
                if (a == null || !bool(a.get("open"), false)) return error("This activity is not open.", 404);
                Map<String, Object> out = publicActivity(a);
                // A time limit for each learner: the clock starts the first time the learner opens the activity and
                // is kept here, so reloading the page (or another phone) does not start it again.
                double limit = num(a.get("timeLimit"), 0);
                String sid = param(req.query, "student");
                Map<String, Object> st = sid.isEmpty() ? null : findStudentIgnoreCase(sid);
                if (limit > 0 && st != null) {
                    Map<String, Object> starts = map(db.get("starts"));
                    if (starts == null) {
                        starts = new LinkedHashMap<>();
                        db.put("starts", starts);
                    }
                    String key = str(st.get("id")) + "|" + str(a.get("id"));
                    double nowMs = (double) System.currentTimeMillis();
                    if (!(starts.get(key) instanceof Number)) {
                        starts.put(key, nowMs);
                        save();
                    }
                    out.put("endsAt", num(starts.get(key), nowMs) + limit * 60000);
                    out.put("now", nowMs);
                }
                return json(out);
            }
        }
        if (p.startsWith("/api/teacher/")) {
            if (!isTeacher(req)) return error("Please log in as teacher.", 401);
            synchronized (lock) {
                if (p.equals("/api/teacher/state")) {
                    Map<String, Object> d = new LinkedHashMap<>();
                    Map<String, Object> st = new LinkedHashMap<>(settings());
                    st.remove("teacherPin");
                    d.put("settings", st);
                    for (String k : new String[]{"students", "activities", "submissions", "groupSessions"}) d.put(k, db.get(k));
                    return json(d);
                }
                // preview: the activity exactly as the learners' phones get it, open or closed
                if (p.equals("/api/teacher/preview")) {
                    Map<String, Object> a = find(col("activities"), param(req.query, "id"));
                    if (a == null) return error("This activity was deleted.", 404);
                    return json(publicActivity(a));
                }
                if (p.equals("/api/teacher/live")) return json(liveState());
                if (p.equals("/api/teacher/export.csv")) return exportCsv(param(req.query, "activity"));
                if (p.equals("/api/teacher/backup")) {
                    Map<String, Object> d = new LinkedHashMap<>(db);
                    d.remove("tokens");
                    d.put("media", mediaForBackup());
                    Response r = json(d);
                    r.headers.put("Content-Disposition", "attachment; filename=\"classroom-quiz-backup.json\"");
                    return r;
                }
            }
            return error("Unknown", 404);
        }
        if (p.startsWith("/api/")) return error("Unknown", 404);
        return staticFile(p);
    }

    private static String csvCell(String v) {
        if (v.contains(",") || v.contains("\"") || v.contains("\n") || v.contains("\r")) {
            return "\"" + v.replace("\"", "\"\"") + "\"";
        }
        return v;
    }

    private static String fmt(Object o) {
        return str(o instanceof Number ? Double.valueOf(((Number) o).doubleValue()) : o);
    }

    private Response exportCsv(String aid) {
        List<Map<String, Object>> acts = new ArrayList<>();
        for (Object ao : col("activities")) {
            Map<String, Object> a = map(ao);
            if (a != null && (aid.isEmpty() || str(a.get("id")).equals(aid))) acts.add(a);
        }
        StringBuilder out = new StringBuilder("﻿");
        List<String> head = new ArrayList<>();
        head.add("Student ID");
        head.add("Name");
        head.add("Section");
        for (Map<String, Object> a : acts) head.add(str(a.get("title")));
        head.add("Total");
        appendRow(out, head);
        for (Object so : col("students")) {
            Map<String, Object> st = map(so);
            if (st == null) continue;
            List<String> row = new ArrayList<>();
            row.add(str(st.get("id")));
            row.add(str(st.get("name")));
            row.add(str(st.get("section")));
            double tot = 0;
            for (Map<String, Object> a : acts) {
                Map<String, Object> s = null;
                for (Object xo : col("submissions")) {
                    Map<String, Object> x = map(xo);
                    if (x != null && str(x.get("studentId")).equals(str(st.get("id")))
                            && str(x.get("activityId")).equals(str(a.get("id")))) {
                        s = x;
                        break;
                    }
                }
                if (s != null) {
                    row.add(fmt(s.get("score")) + "/" + fmt(s.get("max")));
                    tot += num(s.get("score"), 0);
                } else {
                    row.add("");
                }
            }
            row.add(fmt(tot));
            appendRow(out, row);
        }
        Response r = new Response();
        r.type = "text/csv; charset=utf-8";
        r.body = out.toString().getBytes(UTF8);
        r.headers.put("Content-Disposition", "attachment; filename=\"scores.csv\"");
        return r;
    }

    private static void appendRow(StringBuilder out, List<String> cells) {
        for (int k = 0; k < cells.size(); k++) {
            if (k > 0) out.append(',');
            out.append(csvCell(cells.get(k)));
        }
        out.append("\r\n");
    }

    // ---------- POST routes ----------

    private Response post(Request req, String p, Map<String, Object> b) {
        if (p.equals("/api/login")) {
            if (!str(b.get("pin")).equals(str(settings().get("teacherPin")))) return error("Wrong PIN", 403);
            byte[] t = new byte[16];
            random.nextBytes(t);
            StringBuilder tok = new StringBuilder();
            for (byte x : t) tok.append(String.format("%02x", x & 0xff));
            List<Object> tokens = col("tokens");
            tokens.add(tok.toString());
            while (tokens.size() > 20) tokens.remove(0);
            db.put("tokens", tokens);
            save();
            Response r = json(obj("ok", true));
            r.headers.put("Set-Cookie", "cq_teacher=" + tok + "; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax");
            return r;
        }
        if (p.equals("/api/logout")) {
            Response r = json(obj("ok", true));
            r.headers.put("Set-Cookie", "cq_teacher=; Path=/; Max-Age=0");
            return r;
        }
        if (p.equals("/api/submit")) {
            Map<String, Object> a = find(col("activities"), b.get("activityId"));
            if (a == null || !bool(a.get("open"), false)) return error("This activity is closed.", 400);
            Map<String, Object> st = findStudentIgnoreCase(str(b.get("studentId")));
            if (st == null) return error("Unknown student ID.", 400);
            Map<String, Object> prev = null;
            for (Object so : col("submissions")) {
                Map<String, Object> s = map(so);
                if (s != null && str(s.get("studentId")).equals(str(st.get("id")))
                        && str(s.get("activityId")).equals(str(a.get("id")))) {
                    prev = s;
                    break;
                }
            }
            if (prev != null && !bool(a.get("allowRetake"), false)) return error("You already submitted this activity.", 400);
            Map<String, Object> answers = new LinkedHashMap<>();
            Map<String, Object> raw = map(b.get("answers"));
            if (raw != null) {
                for (Map.Entry<String, Object> e : raw.entrySet()) {
                    String v = e.getValue() instanceof Map || e.getValue() instanceof List ? Json.write(e.getValue()) : str(e.getValue());
                    answers.put(e.getKey(), v.length() > 5000 ? v.substring(0, 5000) : v);
                }
            }
            Map<String, Object> sub = obj("id", hex(10), "activityId", a.get("id"), "studentId", st.get("id"),
                    "answers", answers, "manual", new LinkedHashMap<String, Object>(), "submittedAt", now());
            sub.putAll(grade(a, answers, null));
            if (prev != null) col("submissions").remove(prev);
            col("submissions").add(sub);
            // the learner's clock is done (a retake, when allowed, starts a new one)
            Map<String, Object> starts = map(db.get("starts"));
            if (starts != null) starts.remove(str(st.get("id")) + "|" + str(a.get("id")));
            save();
            SubmitListener listener = submitListener;
            if (listener != null) {
                String result = fmt(sub.get("score")) + "/" + fmt(sub.get("max"));
                int pending = (int) num(sub.get("pending"), 0);
                if (pending > 0) result += " (" + pending + " to check)";
                try {
                    listener.onSubmit(str(st.get("name")), str(a.get("title")), result);
                } catch (RuntimeException ignored) {
                    // a notification problem must never lose a submission
                }
            }
            Map<String, Object> res = obj("ok", true);
            if (bool(a.get("showScore"), true)) {
                res.put("score", sub.get("score"));
                res.put("max", sub.get("max"));
                res.put("pending", sub.get("pending"));
            }
            return json(res);
        }

        if (p.equals("/api/group/progress")) {
            Object[] sg = findGroup(str(b.get("token")));
            if (sg != null) {
                Map<String, Object> session = map(sg[0]), group = map(sg[1]);
                progress.put(str(session.get("id")) + "/" + str(group.get("id")),
                        obj("answered", num(b.get("answered"), 0), "total", num(b.get("total"), 0), "at", (double) System.currentTimeMillis()));
            }
            return json(obj("ok", true));
        }
        if (p.equals("/api/group/submit")) return groupSubmit(str(b.get("token")), map(b.get("answers")));

        if (!p.startsWith("/api/teacher/")) return error("Unknown", 404);
        if (!isTeacher(req)) return error("Please log in as teacher.", 401);

        if (p.equals("/api/teacher/groups/make")) return makeGroups(b);
        if (p.equals("/api/teacher/groups/phase")) return groupPhase(b);

        if (p.equals("/api/teacher/activity")) {
            Map<String, Object> a = map(b.get("activity"));
            if (a == null) a = new LinkedHashMap<>();
            if (str(a.get("title")).trim().isEmpty()) return error("Title is required.", 400);
            for (Object qo : list(a.get("questions"))) {
                Map<String, Object> q = map(qo);
                if (q != null && !truthy(q.get("id"))) q.put("id", hex(8));
            }
            if (!a.containsKey("questions")) a.put("questions", new ArrayList<Object>());
            // pictures sent inside the activity (from ILAW) are kept as files, not in the data file
            extractDataUrls(a);
            if (!truthy(a.get("id"))) {
                a.put("id", hex(8));
                a.put("created", new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(new Date()));
                col("activities").add(a);
            } else {
                Map<String, Object> old = find(col("activities"), a.get("id"));
                if (old != null) {
                    old.clear();
                    old.putAll(a);
                } else {
                    col("activities").add(a);
                }
            }
            regradeAll(str(a.get("id")));
            save();
            return json(obj("ok", true, "id", a.get("id")));
        }
        if (p.equals("/api/teacher/activity/delete")) {
            String id = str(b.get("id"));
            removeWhere(col("activities"), "id", id);
            removeWhere(col("submissions"), "activityId", id);
            save();
            cleanMedia();
            return json(obj("ok", true));
        }
        if (p.equals("/api/teacher/preview/check")) {
            // practice answers from the preview are graded like real ones, and never saved
            Map<String, Object> a = find(col("activities"), b.get("activityId"));
            if (a == null) return error("This activity was deleted.", 400);
            Map<String, Object> answers = new LinkedHashMap<>();
            Map<String, Object> raw = map(b.get("answers"));
            if (raw != null) {
                for (Map.Entry<String, Object> e : raw.entrySet()) {
                    String v = e.getValue() instanceof Map || e.getValue() instanceof List ? Json.write(e.getValue()) : str(e.getValue());
                    answers.put(e.getKey(), v.length() > 5000 ? v.substring(0, 5000) : v);
                }
            }
            Map<String, Object> g = grade(a, answers, null);
            return json(obj("activity", a, "submission", obj("answers", answers, "detail", g.get("detail"),
                    "score", g.get("score"), "max", g.get("max"), "pending", g.get("pending"))));
        }
        if (p.equals("/api/teacher/activity/toggle")) {
            Map<String, Object> a = find(col("activities"), b.get("id"));
            if (a != null) {
                for (String k : new String[]{"open", "showScore", "allowRetake", "showFeedback"}) {
                    if (b.containsKey(k)) a.put(k, truthy(b.get(k)));
                }
                save();
            }
            return json(obj("ok", true));
        }
        if (p.equals("/api/teacher/students")) {
            Set<String> existing = new HashSet<>();
            for (Object so : col("students")) {
                Map<String, Object> s = map(so);
                if (s != null) existing.add(str(s.get("id")));
            }
            int n = col("students").size();
            int added = 0;
            for (Object so : list(b.get("students"))) {
                Map<String, Object> s = map(so);
                if (s == null) continue;
                String name = str(s.get("name")).trim();
                if (name.isEmpty()) continue;
                String sid = str(s.get("id")).trim();
                if (sid.isEmpty()) {
                    while (true) {
                        n++;
                        sid = String.format(Locale.US, "S%03d", n);
                        if (!existing.contains(sid)) break;
                    }
                }
                if (existing.contains(sid)) continue;
                existing.add(sid);
                col("students").add(obj("id", sid, "name", name, "section", str(s.get("section")).trim()));
                added++;
            }
            save();
            return json(obj("ok", true, "added", added));
        }
        if (p.equals("/api/teacher/student/update")) {
            Map<String, Object> st = find(col("students"), b.get("id"));
            if (st != null) {
                String name = b.containsKey("name") ? str(b.get("name")).trim() : str(st.get("name"));
                if (!name.isEmpty()) st.put("name", name);
                st.put("section", b.containsKey("section") ? str(b.get("section")).trim() : str(st.get("section")));
                save();
            }
            return json(obj("ok", true));
        }
        if (p.equals("/api/teacher/student/delete")) {
            String id = str(b.get("id"));
            removeWhere(col("students"), "id", id);
            removeWhere(col("submissions"), "studentId", id);
            save();
            return json(obj("ok", true));
        }
        if (p.equals("/api/teacher/grade")) {
            Map<String, Object> s = find(col("submissions"), b.get("submissionId"));
            if (s == null) return error("Submission not found", 400);
            Map<String, Object> manual = map(s.get("manual"));
            if (manual == null) {
                manual = new LinkedHashMap<>();
                s.put("manual", manual);
            }
            String qid = str(b.get("questionId"));
            Map<String, Object> a = find(col("activities"), s.get("activityId"));
            Object pts = b.get("points");
            if (pts == null || str(pts).trim().isEmpty()) {
                manual.remove(qid);
            } else {
                double mx = 1;
                if (a != null) {
                    Map<String, Object> q = find(list(a.get("questions")), qid);
                    if (q != null && truthy(q.get("points"))) mx = num(q.get("points"), 1);
                }
                manual.put(qid, Math.max(0, Math.min(mx, num(pts, 0))));
            }
            if (a != null) s.putAll(grade(a, map(s.get("answers")), manual));
            // a group's work: the same score for every member of the group
            String gk = str(s.get("groupKey"));
            if (!gk.isEmpty()) {
                for (Object oo : col("submissions")) {
                    Map<String, Object> o = map(oo);
                    if (o == null || o == s || !gk.equals(str(o.get("groupKey")))) continue;
                    o.put("manual", new LinkedHashMap<>(manual));
                    if (a != null) o.putAll(grade(a, map(o.get("answers")), map(o.get("manual"))));
                }
            }
            save();
            return json(obj("ok", true, "submission", s));
        }
        if (p.equals("/api/teacher/submission/delete")) {
            // a group's work is kept once per member: all of it goes together
            String gk = str(b.get("groupKey"));
            if (!gk.isEmpty()) removeWhere(col("submissions"), "groupKey", gk);
            else removeWhere(col("submissions"), "id", str(b.get("id")));
            save();
            return json(obj("ok", true));
        }
        if (p.equals("/api/teacher/settings")) {
            Map<String, Object> st = settings();
            if (b.containsKey("className")) {
                String c = str(b.get("className")).trim();
                st.put("className", c.isEmpty() ? "My Class" : c);
            }
            if (b.containsKey("baseUrl")) {
                String u = str(b.get("baseUrl")).trim();
                while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
                st.put("baseUrl", u);
            }
            if (truthy(b.get("teacherPin"))) {
                st.put("teacherPin", str(b.get("teacherPin")).trim());
                db.put("tokens", new ArrayList<Object>());
                save();
                return json(obj("ok", true, "relogin", !req.loopback));
            }
            save();
            return json(obj("ok", true));
        }
        if (p.equals("/api/teacher/restore")) {
            Map<String, Object> d = map(b.get("data"));
            if (d == null || !(d.get("students") instanceof List) || !(d.get("activities") instanceof List)
                    || !(d.get("submissions") instanceof List)) {
                return error("This is not a Classroom Quiz backup file.", 400);
            }
            Map<String, Object> st = map(d.get("settings"));
            if (st == null) st = new LinkedHashMap<>();
            Map<String, Object> keep = settings();
            if (!truthy(st.get("teacherPin"))) st.put("teacherPin", keep.get("teacherPin"));
            if (!truthy(st.get("className"))) st.put("className", keep.get("className"));
            st.put("baseUrl", ""); // the phone finds its own hotspot address
            d.put("settings", st);
            d.put("tokens", col("tokens"));
            Map<String, Object> media = map(d.remove("media"));
            if (media != null) {
                for (Map.Entry<String, Object> e : media.entrySet()) {
                    if (!MEDIA_NAME.matcher(e.getKey()).matches()) continue;
                    try {
                        mediaDir.mkdirs();
                        try (FileOutputStream out = new FileOutputStream(new File(mediaDir, e.getKey()))) {
                            out.write(B64.decode(str(e.getValue())));
                        }
                    } catch (IOException | IllegalArgumentException ignored) {
                        // a picture that cannot be restored is left out
                    }
                }
            }
            if (!(d.get("groupSessions") instanceof List)) d.put("groupSessions", new ArrayList<Object>());
            if (!(d.get("roleCounts") instanceof Map)) d.put("roleCounts", new LinkedHashMap<String, Object>());
            db = d;
            save();
            return json(obj("ok", true, "students", list(d.get("students")).size(),
                    "activities", list(d.get("activities")).size(), "submissions", list(d.get("submissions")).size()));
        }
        return error("Unknown", 404);
    }


    // ---------- pictures and videos ----------

    private static final Pattern MEDIA_NAME = Pattern.compile("^[a-f0-9]{40}\\.[a-z0-9]{2,5}$");
    private static final Pattern DATA_URL = Pattern.compile("^data:([a-z]+/[a-z0-9.+-]+);base64,", Pattern.CASE_INSENSITIVE);

    private static String extFor(String mime) {
        switch (mime.toLowerCase(Locale.ROOT)) {
            case "image/jpeg": return "jpg";
            case "image/png": return "png";
            case "image/gif": return "gif";
            case "image/webp": return "webp";
            case "image/svg+xml": return "svg";
            case "video/mp4": return "mp4";
            case "video/webm": return "webm";
            case "video/3gpp": return "3gp";
            case "video/quicktime": return "mov";
            case "audio/mpeg": return "mp3";
            default: return "bin";
        }
    }

    private static String hexOf(byte[] d) {
        StringBuilder b = new StringBuilder();
        for (byte x : d) b.append(String.format("%02x", x & 0xff));
        return b.toString();
    }

    /** Keeps bytes as a media file named by their content, so the same picture is stored once. */
    private String saveMedia(byte[] bytes, String ext) throws IOException {
        try {
            String name = hexOf(MessageDigest.getInstance("SHA-1").digest(bytes)) + "." + ext;
            mediaDir.mkdirs();
            File f = new File(mediaDir, name);
            if (!f.exists()) {
                try (FileOutputStream out = new FileOutputStream(f)) {
                    out.write(bytes);
                }
            }
            return "/media/" + name;
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
    }

    /** Replaces every "data:...;base64," text inside the activity by a media file address. */
    @SuppressWarnings("unchecked")
    private void extractDataUrls(Object node) {
        if (node instanceof Map) {
            for (Map.Entry<String, Object> e : ((Map<String, Object>) node).entrySet()) {
                Object v = e.getValue();
                String saved = dataUrlToMedia(v);
                if (saved != null) e.setValue(saved);
                else extractDataUrls(v);
            }
        } else if (node instanceof List) {
            List<Object> l = (List<Object>) node;
            for (int i = 0; i < l.size(); i++) {
                String saved = dataUrlToMedia(l.get(i));
                if (saved != null) l.set(i, saved);
                else extractDataUrls(l.get(i));
            }
        }
    }

    private String dataUrlToMedia(Object v) {
        if (!(v instanceof String)) return null;
        String t = (String) v;
        if (!t.startsWith("data:")) return null;
        Matcher m = DATA_URL.matcher(t);
        if (!m.find()) return null;
        try {
            byte[] bytes = B64.decode(t.substring(m.end()));
            return saveMedia(bytes, extFor(m.group(1)));
        } catch (IOException | IllegalArgumentException e) {
            return null;
        }
    }

    /** POST /api/teacher/media?ext=mp4 with the file's bytes as the body (videos can be large). */
    private Response uploadMedia(Request req) throws IOException {
        String ext = param(req.query, "ext").toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        if (ext.isEmpty() || ext.length() > 5) ext = "bin";
        if (req.length <= 0) return error("The file is empty.", 400);
        if (req.length > 300_000_000L) return error("The file is too large (over 300 MB).", 400);
        mediaDir.mkdirs();
        File tmp = new File(mediaDir, "upload-" + hex(8) + ".tmp");
        MessageDigest sha;
        try {
            sha = MessageDigest.getInstance("SHA-1");
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
        long left = req.length;
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            byte[] buf = new byte[65536];
            while (left > 0) {
                int n = req.in.read(buf, 0, (int) Math.min(buf.length, left));
                if (n < 0) break;
                out.write(buf, 0, n);
                sha.update(buf, 0, n);
                left -= n;
            }
        }
        if (left > 0) {
            tmp.delete();
            return error("The upload was not complete. Please try again.", 400);
        }
        String name = hexOf(sha.digest()) + "." + ext;
        File f = new File(mediaDir, name);
        if (f.exists()) tmp.delete();
        else if (!tmp.renameTo(f)) {
            tmp.delete();
            return error("Could not keep the file.", 500);
        }
        return json(obj("ok", true, "url", "/media/" + name));
    }

    /** Serves a picture or video, also in parts (video players ask for the part they play). */
    private Response mediaFile(String name, String range) {
        if (!MEDIA_NAME.matcher(name).matches()) return notFound();
        File f = new File(mediaDir, name);
        if (!f.isFile()) return notFound();
        Response r = new Response();
        String ext = name.substring(name.lastIndexOf('.'));
        r.type = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
        r.file = f;
        long total = f.length();
        r.fileStart = 0;
        r.fileLength = total;
        r.headers.put("Accept-Ranges", "bytes");
        r.headers.put("Cache-Control", "max-age=31536000, immutable");
        if (range != null) {
            Matcher m = Pattern.compile("bytes=(\\d*)-(\\d*)").matcher(range.trim());
            if (m.matches() && !(m.group(1).isEmpty() && m.group(2).isEmpty())) {
                long a, z;
                if (m.group(1).isEmpty()) {
                    a = Math.max(0, total - Long.parseLong(m.group(2)));
                    z = total - 1;
                } else {
                    a = Long.parseLong(m.group(1));
                    z = m.group(2).isEmpty() ? total - 1 : Math.min(total - 1, Long.parseLong(m.group(2)));
                }
                if (a < total && a <= z) {
                    r.status = 206;
                    r.fileStart = a;
                    r.fileLength = z - a + 1;
                    r.headers.put("Content-Range", "bytes " + a + "-" + z + "/" + total);
                }
            }
        }
        return r;
    }

    /** Removes media files that no activity uses any more (after a few hours, so new uploads are safe). */
    private void cleanMedia() {
        File[] all = mediaDir.listFiles();
        if (all == null) return;
        String used = Json.write(col("activities"));
        long old = System.currentTimeMillis() - 6L * 3600 * 1000;
        for (File f : all) {
            if (f.getName().endsWith(".tmp") ? f.lastModified() < old : !used.contains(f.getName()) && f.lastModified() < old) f.delete();
        }
    }

    /** Pictures (up to 5 MB each) go into backups; videos stay on the phone. */
    private Map<String, Object> mediaForBackup() {
        Map<String, Object> out = new LinkedHashMap<>();
        File[] all = mediaDir.listFiles();
        if (all == null) return out;
        String used = Json.write(col("activities"));
        for (File f : all) {
            if (!MEDIA_NAME.matcher(f.getName()).matches() || f.length() > 5_000_000L || !used.contains(f.getName())) continue;
            try {
                out.put(f.getName(), B64.encode(readAll(new FileInputStream(f))));
            } catch (IOException ignored) {
                // left out of the backup
            }
        }
        return out;
    }

    // ---------- group activities ----------

    private static final String[] ROLES = {"Phone handler", "Reader", "Reporter", "Checker", "Recorder"};
    private static final String[][] TEAMS = {
            {"Eagles", "🦅", "#e4572e"}, {"Dolphins", "🐬", "#2e86ab"}, {"Turtles", "🐢", "#2f9e44"},
            {"Bees", "🐝", "#e8a400"}, {"Owls", "🦉", "#7b4fb8"}, {"Tigers", "🐯", "#d9480f"},
            {"Parrots", "🦜", "#0b7285"}, {"Whales", "🐳", "#364fc7"}};

    private Map<String, Object> liveSession() {
        List<Object> all = col("groupSessions");
        for (int i = all.size() - 1; i >= 0; i--) {
            Map<String, Object> s = map(all.get(i));
            if (s != null && !"done".equals(str(s.get("phase")))) return s;
        }
        return null;
    }

    /** {session, group} for a group code, or null. */
    private Object[] findGroup(String token) {
        String t = token.trim();
        if (t.isEmpty()) return null;
        List<Object> all = col("groupSessions");
        for (int i = all.size() - 1; i >= 0; i--) {
            Map<String, Object> s = map(all.get(i));
            if (s == null) continue;
            for (Object go : list(s.get("groups"))) {
                Map<String, Object> g = map(go);
                if (g != null && str(g.get("token")).equalsIgnoreCase(t)) return new Object[]{s, g};
            }
        }
        return null;
    }

    private String newGroupCode() {
        String chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
        while (true) {
            StringBuilder b = new StringBuilder("TEAM-");
            for (int i = 0; i < 4; i++) b.append(chars.charAt(random.nextInt(chars.length())));
            if (findGroup(b.toString()) == null) return b.toString();
        }
    }

    private List<Object> membersOf(Map<String, Object> g) {
        List<Object> out = new ArrayList<>();
        Map<String, Object> roles = map(g.get("roles"));
        for (Object id : list(g.get("members"))) {
            Map<String, Object> st = find(col("students"), id);
            out.add(obj("id", id, "name", st != null ? st.get("name") : str(id),
                    "role", roles != null && roles.containsKey(str(id)) ? roles.get(str(id)) : "Member"));
        }
        return out;
    }

    private Map<String, Object> groupSubmission(String groupKey) {
        for (Object so : col("submissions")) {
            Map<String, Object> s = map(so);
            if (s != null && groupKey.equals(str(s.get("groupKey")))) return s;
        }
        return null;
    }

    /** POST /api/teacher/groups/make {activityId, count, present: [ids], minutes}: new random groups with roles. */
    private Response makeGroups(Map<String, Object> b) {
        Map<String, Object> a = find(col("activities"), b.get("activityId"));
        if (a == null) return error("Choose an activity first.", 400);
        List<String> present = new ArrayList<>();
        Set<String> want = new HashSet<>();
        for (Object o : list(b.get("present"))) want.add(str(o));
        for (Object so : col("students")) {
            Map<String, Object> st = map(so);
            if (st != null && (want.isEmpty() || want.contains(str(st.get("id"))))) present.add(str(st.get("id")));
        }
        if (present.size() < 2) return error("Add at least 2 students to the class list first.", 400);
        int count = (int) Math.max(2, Math.min(8, Math.min(present.size(), num(b.get("count"), 5))));
        Collections.shuffle(present, random);
        List<List<String>> teams = new ArrayList<>();
        for (int i = 0; i < count; i++) teams.add(new ArrayList<String>());
        for (int i = 0; i < present.size(); i++) teams.get(i % count).add(present.get(i));
        Map<String, Object> counts = map(db.get("roleCounts"));
        List<Object> groups = new ArrayList<>();
        int offset = random.nextInt(TEAMS.length);
        for (int i = 0; i < count; i++) {
            List<String> members = teams.get(i);
            Map<String, Object> roles = new LinkedHashMap<>();
            Set<String> taken = new HashSet<>();
            // each role goes to the member who has had it the fewest times, so roles rotate across sessions
            for (String role : ROLES) {
                String best = null;
                double bestCount = Double.MAX_VALUE;
                for (String sid : members) {
                    if (taken.contains(sid)) continue;
                    Map<String, Object> mine = counts != null ? map(counts.get(sid)) : null;
                    double c = mine != null ? num(mine.get(role), 0) : 0;
                    if (c < bestCount) {
                        best = sid;
                        bestCount = c;
                    }
                }
                if (best == null) break;
                taken.add(best);
                roles.put(best, role);
            }
            for (String sid : members) if (!roles.containsKey(sid)) roles.put(sid, "Member");
            String[] team = TEAMS[(offset + i) % TEAMS.length];
            groups.add(obj("id", "g" + (i + 1), "token", newGroupCode(), "name", team[0], "emoji", team[1], "color", team[2],
                    "members", new ArrayList<Object>(members), "roles", roles));
        }
        Map<String, Object> live = liveSession();
        if (live != null) live.put("phase", "done");
        double minutes = Math.max(1, Math.min(120, num(b.get("minutes"), num(a.get("minutes"), 10))));
        Map<String, Object> session = obj("id", hex(8), "activityId", a.get("id"), "created", now(), "phase", "join",
                "minutes", minutes, "startedAt", 0.0, "endsAt", 0.0, "showItem", 0.0, "groups", groups);
        List<Object> all = col("groupSessions");
        all.add(session);
        while (all.size() > 60) all.remove(0);
        save();
        return json(obj("ok", true, "session", session));
    }

    /** POST /api/teacher/groups/phase {sessionId, phase, addMinutes, showItem}: the teacher's controls. */
    private Response groupPhase(Map<String, Object> b) {
        Map<String, Object> s = find(col("groupSessions"), b.get("sessionId"));
        if (s == null) return error("This group session is no longer there.", 400);
        long nowMs = System.currentTimeMillis();
        String phase = str(b.get("phase"));
        if (phase.equals("work") && num(s.get("startedAt"), 0) == 0) {
            s.put("startedAt", (double) nowMs);
            s.put("endsAt", (double) (nowMs + (long) (num(s.get("minutes"), 10) * 60000)));
            Map<String, Object> counts = map(db.get("roleCounts"));
            for (Object go : list(s.get("groups"))) {
                Map<String, Object> roles = map(map(go).get("roles"));
                if (roles == null) continue;
                for (Map.Entry<String, Object> e : roles.entrySet()) {
                    Map<String, Object> mine = map(counts.get(e.getKey()));
                    if (mine == null) {
                        mine = new LinkedHashMap<>();
                        counts.put(e.getKey(), mine);
                    }
                    String role = str(e.getValue());
                    mine.put(role, num(mine.get(role), 0) + 1);
                }
            }
            Map<String, Object> a = find(col("activities"), s.get("activityId"));
            if (a != null) a.put("open", true);
        }
        if (java.util.Arrays.asList("join", "work", "results", "answers", "done").contains(phase)) s.put("phase", phase);
        if (b.containsKey("addMinutes")) {
            double base = Math.max(num(s.get("endsAt"), 0), nowMs);
            s.put("endsAt", base + num(b.get("addMinutes"), 1) * 60000);
        }
        if (b.containsKey("showItem")) s.put("showItem", Math.max(0, num(b.get("showItem"), 0)));
        save();
        return json(obj("ok", true, "session", s));
    }

    /** GET /api/teacher/live: the group session now running, for the teacher's controls and the TV. */
    private Map<String, Object> liveState() {
        Map<String, Object> s = liveSession();
        Map<String, Object> out = obj("now", (double) System.currentTimeMillis(), "session", s);
        if (s == null) return out;
        Map<String, Object> a = find(col("activities"), s.get("activityId"));
        out.put("activity", a);
        List<Object> groups = new ArrayList<>();
        for (Object go : list(s.get("groups"))) {
            Map<String, Object> g = new LinkedHashMap<>(map(go));
            String gk = str(s.get("id")) + "/" + str(g.get("id"));
            g.put("people", membersOf(map(go)));
            g.put("progress", progress.get(gk));
            Map<String, Object> sub = groupSubmission(gk);
            if (sub != null) {
                g.put("result", obj("score", sub.get("score"), "max", sub.get("max"), "pending", sub.get("pending"),
                        "submittedAt", sub.get("submittedAt"), "detail", sub.get("detail"), "answers", sub.get("answers"),
                        "submissionId", sub.get("id")));
            }
            groups.add(g);
        }
        out.put("groups", groups);
        return out;
    }

    /** GET /api/group?token=TEAM-XXXX: what a group's phone shows. */
    private Response groupInfo(String token) {
        Object[] sg = findGroup(token);
        if (sg == null) return error("Group code not found. Check the code on the TV or ask your teacher.", 404);
        Map<String, Object> s = map(sg[0]), g = map(sg[1]);
        if ("done".equals(str(s.get("phase")))) return error("This group activity has ended.", 400);
        Map<String, Object> a = find(col("activities"), s.get("activityId"));
        if (a == null) return error("The activity was deleted.", 400);
        String gk = str(s.get("id")) + "/" + str(g.get("id"));
        Map<String, Object> sub = groupSubmission(gk);
        boolean show = bool(a.get("showScore"), true);
        Map<String, Object> out = obj(
                "group", obj("id", g.get("id"), "token", g.get("token"), "name", g.get("name"), "emoji", g.get("emoji"), "color", g.get("color"), "members", membersOf(g)),
                "session", obj("id", s.get("id"), "phase", s.get("phase"), "endsAt", s.get("endsAt"), "now", (double) System.currentTimeMillis(), "minutes", s.get("minutes")),
                "activity", "join".equals(str(s.get("phase"))) ? obj("id", a.get("id"), "title", a.get("title")) : publicActivity(a),
                "submitted", sub != null,
                "showFeedback", bool(a.get("showFeedback"), false));
        if (sub != null && show) out.put("result", obj("score", sub.get("score"), "max", sub.get("max"), "pending", sub.get("pending")));
        return json(out);
    }

    /** POST /api/group/submit {token, answers}: one grading for the group, saved for every member. */
    private Response groupSubmit(String token, Map<String, Object> raw) {
        Object[] sg = findGroup(token);
        if (sg == null) return error("Group code not found.", 400);
        Map<String, Object> s = map(sg[0]), g = map(sg[1]);
        if ("done".equals(str(s.get("phase")))) return error("This group activity has ended.", 400);
        Map<String, Object> a = find(col("activities"), s.get("activityId"));
        if (a == null) return error("The activity was deleted.", 400);
        String gk = str(s.get("id")) + "/" + str(g.get("id"));
        if (groupSubmission(gk) != null && !bool(a.get("allowRetake"), false)) return error("Your group already submitted.", 400);
        Map<String, Object> answers = new LinkedHashMap<>();
        if (raw != null) {
            for (Map.Entry<String, Object> e : raw.entrySet()) {
                String v = e.getValue() instanceof Map || e.getValue() instanceof List ? Json.write(e.getValue()) : str(e.getValue());
                answers.put(e.getKey(), v.length() > 5000 ? v.substring(0, 5000) : v);
            }
        }
        Map<String, Object> graded = grade(a, answers, null);
        String when = now();
        removeWhere(col("submissions"), "groupKey", gk);
        for (Object id : list(g.get("members"))) {
            // the group's score replaces any earlier score of the member in this activity
            for (int i = col("submissions").size() - 1; i >= 0; i--) {
                Map<String, Object> o = map(col("submissions").get(i));
                if (o != null && str(o.get("studentId")).equals(str(id)) && str(o.get("activityId")).equals(str(a.get("id")))) {
                    col("submissions").remove(i);
                }
            }
            Map<String, Object> sub = obj("id", hex(10), "activityId", a.get("id"), "studentId", id,
                    "answers", new LinkedHashMap<>(answers), "manual", new LinkedHashMap<String, Object>(), "submittedAt", when,
                    "groupKey", gk, "groupName", g.get("name"), "sessionId", s.get("id"));
            sub.putAll(graded);
            col("submissions").add(sub);
        }
        Map<String, Object> pr = map(progress.get(gk));
        double all = pr != null ? num(pr.get("total"), 0) : 0;
        progress.put(gk, obj("answered", all, "total", all, "at", (double) System.currentTimeMillis()));
        save();
        SubmitListener listener = submitListener;
        if (listener != null) {
            String result = fmt(graded.get("score")) + "/" + fmt(graded.get("max"));
            try {
                listener.onSubmit(str(g.get("emoji")) + " " + str(g.get("name")) + " (group)", str(a.get("title")), result);
            } catch (RuntimeException ignored) {
                // a notification problem must never lose a submission
            }
        }
        Map<String, Object> res = obj("ok", true);
        if (bool(a.get("showScore"), true)) {
            res.put("score", graded.get("score"));
            res.put("max", graded.get("max"));
            res.put("pending", graded.get("pending"));
        }
        return json(res);
    }

    /** GET /api/review: after submitting, the answers with feedback (only when the teacher allows it). */
    private Response studentReview(String activityId, String studentId, String token) {
        Map<String, Object> sub = null;
        Map<String, Object> a = null;
        if (!token.isEmpty()) {
            Object[] sg = findGroup(token);
            if (sg == null) return error("Group code not found.", 404);
            Map<String, Object> s = map(sg[0]);
            a = find(col("activities"), s.get("activityId"));
            sub = groupSubmission(str(s.get("id")) + "/" + str(map(sg[1]).get("id")));
        } else {
            a = find(col("activities"), activityId);
            Map<String, Object> st = findStudentIgnoreCase(studentId);
            if (st != null) {
                for (Object so : col("submissions")) {
                    Map<String, Object> x = map(so);
                    if (x != null && str(x.get("studentId")).equals(str(st.get("id"))) && a != null
                            && str(x.get("activityId")).equals(str(a.get("id")))) sub = x;
                }
            }
        }
        if (a == null || sub == null) return error("Submit your answers first.", 400);
        if (!bool(a.get("showFeedback"), false)) return error("Your teacher will go over the answers with the class.", 403);
        return json(obj("activity", a, "submission", obj("answers", sub.get("answers"), "detail", sub.get("detail"),
                "score", sub.get("score"), "max", sub.get("max"), "pending", sub.get("pending"))));
    }

    private static void removeWhere(List<Object> lst, String key, String value) {
        for (int k = lst.size() - 1; k >= 0; k--) {
            Map<String, Object> m = map(lst.get(k));
            if (m != null && str(m.get(key)).equals(value)) lst.remove(k);
        }
    }

    static byte[] readAll(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        } finally {
            in.close();
        }
    }

    /** Lets a computer run the server: java ... QuizServer <port> <data.json> <web folder>. */
    public static void main(String[] args) throws Exception {
        final File web = new File(args.length > 2 ? args[2] : "web");
        QuizServer server = new QuizServer(args.length > 0 ? Integer.parseInt(args[0]) : 8000,
                new File(args.length > 1 ? args[1] : "data.json"),
                path -> {
                    File f = new File(web, path);
                    return f.isFile() ? readAll(new FileInputStream(f)) : null;
                });
        server.start();
        System.out.println("Classroom Quiz running on port " + server.getPort() + " " + server.lanIps());
        Thread.currentThread().join();
    }
}
