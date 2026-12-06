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
    private final Files files;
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
        for (String k : new String[]{"students", "activities", "submissions", "tokens"}) {
            if (!(d.get(k) instanceof List)) d.put(k, new ArrayList<Object>());
        }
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

    private static Map<String, Object> grade(Map<String, Object> activity, Map<String, Object> answers,
                                             Map<String, Object> manual) {
        if (manual == null) manual = new LinkedHashMap<>();
        if (answers == null) answers = new LinkedHashMap<>();
        double total = 0, maxs = 0;
        int pending = 0;
        Map<String, Object> detail = new LinkedHashMap<>();
        for (Object qo : list(activity.get("questions"))) {
            Map<String, Object> q = map(qo);
            if (q == null) continue;
            String qid = str(q.get("id"));
            double pts = truthy(q.get("points")) ? num(q.get("points"), 1) : 1;
            maxs += pts;
            Object a = answers.containsKey(qid) ? answers.get(qid) : "";
            String t = str(q.get("type"));
            double got;
            if (t.equals("essay")) {
                if (manual.containsKey(qid)) {
                    got = num(manual.get(qid), 0);
                } else {
                    got = 0;
                    pending++;
                }
                detail.put(qid, obj("earned", got, "correct", null));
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
                if (manual.containsKey(qid)) got = num(manual.get(qid), 0);
                detail.put(qid, obj("earned", got, "correct", ok));
            }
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

    private static Map<String, Object> publicActivity(Map<String, Object> a) {
        List<Object> qs = new ArrayList<>();
        for (Object qo : list(a.get("questions"))) {
            Map<String, Object> q = map(qo);
            if (q == null) continue;
            Map<String, Object> pq = new LinkedHashMap<>();
            for (String k : new String[]{"id", "type", "text", "choices", "points"}) pq.put(k, q.get(k));
            qs.add(pq);
        }
        return obj("id", a.get("id"), "title", a.get("title"),
                "instructions", a.containsKey("instructions") ? a.get("instructions") : "",
                "questions", qs, "showScore", bool(a.get("showScore"), true));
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
    }

    private static final class Response {
        int status = 200;
        String type = "application/json; charset=utf-8";
        byte[] body = new byte[0];
        Map<String, String> headers = new LinkedHashMap<>();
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
                res = route(req);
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
        int len = 0;
        try {
            len = Integer.parseInt(r.headers.containsKey("content-length") ? r.headers.get("content-length") : "0");
        } catch (NumberFormatException ignored) {
            len = 0;
        }
        if (len > 5_000_000) throw new IOException("Body too large");
        if (len > 0) {
            byte[] body = new byte[len];
            int off = 0;
            while (off < len) {
                int n = in.read(body, off, len - off);
                if (n < 0) break;
                off += n;
            }
            r.body = body;
        }
        return r;
    }

    private static String reason(int code) {
        switch (code) {
            case 200: return "OK";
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
        h.append("Content-Length: ").append(res.body.length).append("\r\n");
        h.append("Connection: close\r\n");
        if (!res.headers.containsKey("Cache-Control")) h.append("Cache-Control: no-cache\r\n");
        for (Map.Entry<String, String> e : res.headers.entrySet()) {
            h.append(e.getKey()).append(": ").append(e.getValue()).append("\r\n");
        }
        h.append("\r\n");
        out.write(h.toString().getBytes(UTF8));
        if (!head) out.write(res.body);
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
    }

    private Response staticFile(String path) throws IOException {
        if (path.isEmpty() || path.equals("/")) path = "/index.html";
        if (path.equals("/teacher")) path = "/teacher.html";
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
                    boolean show = a != null && bool(a.get("showScore"), true);
                    done.put(str(s.get("activityId")), obj("score", show ? s.get("score") : null,
                            "max", show ? s.get("max") : null, "pending", s.get("pending"),
                            "submittedAt", s.get("submittedAt")));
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
        if (p.equals("/api/activity")) {
            synchronized (lock) {
                Map<String, Object> a = find(col("activities"), param(req.query, "id"));
                if (a == null || !bool(a.get("open"), false)) return error("This activity is not open.", 404);
                return json(publicActivity(a));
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
                    for (String k : new String[]{"students", "activities", "submissions"}) d.put(k, db.get(k));
                    return json(d);
                }
                if (p.equals("/api/teacher/export.csv")) return exportCsv(param(req.query, "activity"));
                if (p.equals("/api/teacher/backup")) {
                    Map<String, Object> d = new LinkedHashMap<>(db);
                    d.remove("tokens");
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
                    String v = str(e.getValue());
                    answers.put(e.getKey(), v.length() > 5000 ? v.substring(0, 5000) : v);
                }
            }
            Map<String, Object> sub = obj("id", hex(10), "activityId", a.get("id"), "studentId", st.get("id"),
                    "answers", answers, "manual", new LinkedHashMap<String, Object>(), "submittedAt", now());
            sub.putAll(grade(a, answers, null));
            if (prev != null) col("submissions").remove(prev);
            col("submissions").add(sub);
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

        if (!p.startsWith("/api/teacher/")) return error("Unknown", 404);
        if (!isTeacher(req)) return error("Please log in as teacher.", 401);

        if (p.equals("/api/teacher/activity")) {
            Map<String, Object> a = map(b.get("activity"));
            if (a == null) a = new LinkedHashMap<>();
            if (str(a.get("title")).trim().isEmpty()) return error("Title is required.", 400);
            for (Object qo : list(a.get("questions"))) {
                Map<String, Object> q = map(qo);
                if (q != null && !truthy(q.get("id"))) q.put("id", hex(8));
            }
            if (!a.containsKey("questions")) a.put("questions", new ArrayList<Object>());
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
            return json(obj("ok", true));
        }
        if (p.equals("/api/teacher/activity/toggle")) {
            Map<String, Object> a = find(col("activities"), b.get("id"));
            if (a != null) {
                for (String k : new String[]{"open", "showScore", "allowRetake"}) {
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
            save();
            return json(obj("ok", true, "submission", s));
        }
        if (p.equals("/api/teacher/submission/delete")) {
            removeWhere(col("submissions"), "id", str(b.get("id")));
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
            db = d;
            save();
            return json(obj("ok", true, "students", list(d.get("students")).size(),
                    "activities", list(d.get("activities")).size(), "submissions", list(d.get("submissions")).size()));
        }
        return error("Unknown", 404);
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
