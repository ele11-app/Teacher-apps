package app.teacherapps.shell.quiz;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Grades the parts ("slots") of an interactive activity item, the same way as
 * shared/activity-kit.js does on the phones: eq (a card in the right box), num (a count),
 * in (a tap inside a circle), expr (slider settings that reach a goal) and pts (plotted points).
 * Plain Java only, so it can be tested on a computer.
 */
final class Slots {
    private Slots() {
    }

    private static final java.util.regex.Pattern SPACES = java.util.regex.Pattern.compile("[\\s\\u00a0\\u2007\\u202f\\u3000]+");

    static String norm(Object s) {
        return SPACES.matcher(s == null ? "" : String.valueOf(s instanceof Double ? fmt((Double) s) : s)).replaceAll(" ").trim().toLowerCase(Locale.ROOT);
    }

    private static String fmt(double d) {
        if (d == Math.rint(d) && Math.abs(d) < 1e15) return Long.toString((long) d);
        return Double.toString(d);
    }

    static double num(Object o, double fallback) {
        if (o instanceof Number) return ((Number) o).doubleValue();
        if (o instanceof String) {
            try {
                return Double.parseDouble(((String) o).trim().replace(",", ""));
            } catch (NumberFormatException e) {
                return fallback;
            }
        }
        return fallback;
    }

    @SuppressWarnings("unchecked")
    private static List<Object> list(Object o) {
        return o instanceof List ? (List<Object>) o : new ArrayList<Object>();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object o) {
        return o instanceof Map ? (Map<String, Object>) o : null;
    }

    /** 1 when the slot is right, 0 when wrong (pts: the share of points that are right). */
    static double score(Map<String, Object> slot, Object value) {
        String kind = String.valueOf(slot.get("kind"));
        switch (kind) {
            case "eq": {
                String v = norm(value);
                if (v.isEmpty()) return 0;
                for (Object a : list(slot.get("accept"))) if (norm(a).equals(v)) return 1;
                return 0;
            }
            case "num": {
                double n = num(value, Double.NaN);
                return !Double.isNaN(n) && Math.abs(n - num(slot.get("target"), 0)) <= num(slot.get("tol"), 0) + 1e-9 ? 1 : 0;
            }
            case "in": {
                String[] m = String.valueOf(value == null ? "" : value).split(",");
                if (m.length < 2) return 0;
                double x = num(m[0], Double.NaN), y = num(m[1], Double.NaN);
                if (Double.isNaN(x) || Double.isNaN(y)) return 0;
                double ratio = num(slot.get("ratio"), 1);
                if (ratio <= 0) ratio = 1;
                for (Object ro : list(slot.get("regions"))) {
                    List<Object> r = list(ro);
                    if (r.size() < 3) continue;
                    double dx = x - num(r.get(0), 0), dy = (y - num(r.get(1), 0)) / ratio;
                    if (Math.sqrt(dx * dx + dy * dy) <= num(r.get(2), 0) + 1e-9) return 1;
                }
                return 0;
            }
            case "expr": {
                Map<String, Object> v = map(value);
                if (v == null) return 0;
                Map<String, Double> vars = new HashMap<>();
                Map<String, Object> low = new HashMap<>();
                for (Map.Entry<String, Object> e : v.entrySet()) low.put(e.getKey().toLowerCase(Locale.ROOT), e.getValue());
                for (Object d : list(slot.get("vars"))) {
                    List<Object> def = list(d);
                    if (def.size() < 4) continue;
                    String name = String.valueOf(def.get(0)).toLowerCase(Locale.ROOT);
                    double min = num(def.get(1), 0), max = num(def.get(2), 0);
                    double x = num(low.get(name), num(def.get(3), min));
                    vars.put(name, Math.max(min, Math.min(max, x)));
                }
                try {
                    double val = Expr.eval(String.valueOf(slot.get("expr")), vars);
                    return !Double.isNaN(val) && !Double.isInfinite(val)
                            && Math.abs(val - num(slot.get("target"), 0)) <= num(slot.get("tol"), 0) + 1e-9 ? 1 : 0;
                } catch (RuntimeException e) {
                    return 0;
                }
            }
            case "pts": {
                List<double[]> given = new ArrayList<>();
                for (Object po : list(value)) {
                    List<Object> p = list(po);
                    if (p.isEmpty()) continue;
                    double x = num(p.get(0), Double.NaN), y = p.size() > 1 ? num(p.get(1), 0) : 0;
                    if (!Double.isNaN(x) && !Double.isNaN(y)) given.add(new double[]{x, y});
                }
                List<Object> want = list(slot.get("pts"));
                if (want.isEmpty()) return 0;
                double tx = num(slot.get("tx"), 0), ty = num(slot.get("ty"), 0);
                boolean[] used = new boolean[given.size()];
                int hits = 0;
                for (Object eo : want) {
                    List<Object> e = list(eo);
                    double ex = num(e.size() > 0 ? e.get(0) : null, 0), ey = num(e.size() > 1 ? e.get(1) : null, 0);
                    // A point may carry its own tolerance (map tasks: 0 on whole-degree crossings).
                    double px = e.size() > 2 ? num(e.get(2), tx) : tx, py = e.size() > 3 ? num(e.get(3), ty) : ty;
                    for (int i = 0; i < given.size(); i++) {
                        if (used[i]) continue;
                        if (Math.abs(given.get(i)[0] - ex) <= px + 1e-6 && Math.abs(given.get(i)[1] - ey) <= py + 1e-6) {
                            used[i] = true;
                            hits++;
                            break;
                        }
                    }
                }
                return (double) hits / Math.max(want.size(), given.size());
            }
            default:
                return 0;
        }
    }

    /** Formulas of slider labs: + - * / % ^ ( ) , numbers, names, functions (angles in degrees). */
    static final class Expr {
        private final String s;
        private int p;
        private final Map<String, Double> vars;

        private Expr(String s, Map<String, Double> vars) {
            this.s = tidy(s);
            this.vars = vars;
        }

        static double eval(String src, Map<String, Double> vars) {
            Expr e = new Expr(src, vars);
            double v = e.add();
            e.space();
            if (e.p < e.s.length()) throw new IllegalArgumentException("Formula has extra parts");
            return v;
        }

        private static String tidy(String src) {
            return String.valueOf(src)
                    .replaceAll("[×·∙]", "*").replace("÷", "/").replaceAll("[−–—]", "-")
                    .replace("²", "^2").replace("³", "^3").replace("π", "pi").replaceAll("√\\s*\\(", "sqrt(")
                    .toLowerCase(Locale.ROOT);
        }

        private void space() {
            while (p < s.length() && Character.isWhitespace(s.charAt(p))) p++;
        }

        private boolean take(char c) {
            space();
            if (p < s.length() && s.charAt(p) == c) {
                p++;
                return true;
            }
            return false;
        }

        private double add() {
            double v = mul();
            while (true) {
                if (take('+')) v += mul();
                else if (take('-')) v -= mul();
                else return v;
            }
        }

        private double mul() {
            double v = pow();
            while (true) {
                if (take('*')) v *= pow();
                else if (take('/')) v /= pow();
                else if (take('%')) v %= pow();
                else return v;
            }
        }

        private double pow() {
            double v = unary();
            if (take('^')) return Math.pow(v, pow());
            return v;
        }

        private double unary() {
            if (take('-')) return -unary();
            if (take('+')) return unary();
            return atom();
        }

        private double atom() {
            space();
            if (p >= s.length()) throw new IllegalArgumentException("Formula is not complete");
            char c = s.charAt(p);
            if (c == '(') {
                p++;
                double v = add();
                if (!take(')')) throw new IllegalArgumentException("Expected )");
                return v;
            }
            if (Character.isDigit(c) || c == '.') {
                int start = p;
                while (p < s.length() && (Character.isDigit(s.charAt(p)) || s.charAt(p) == '.')) p++;
                if (p < s.length() && s.charAt(p) == 'e' && p + 1 < s.length()
                        && (Character.isDigit(s.charAt(p + 1)) || ((s.charAt(p + 1) == '+' || s.charAt(p + 1) == '-') && p + 2 < s.length() && Character.isDigit(s.charAt(p + 2))))) {
                    p += 2;
                    while (p < s.length() && Character.isDigit(s.charAt(p))) p++;
                }
                return Double.parseDouble(s.substring(start, p));
            }
            if (Character.isLetter(c) || c == '_') {
                int start = p;
                while (p < s.length() && (Character.isLetterOrDigit(s.charAt(p)) || s.charAt(p) == '_')) p++;
                String name = s.substring(start, p);
                if (take('(')) {
                    List<Double> args = new ArrayList<>();
                    if (!take(')')) {
                        args.add(add());
                        while (take(',')) args.add(add());
                        if (!take(')')) throw new IllegalArgumentException("Expected )");
                    }
                    return call(name, args);
                }
                Double v = vars.get(name);
                if (v != null) return v;
                if (name.equals("pi")) return Math.PI;
                if (name.equals("e")) return Math.E;
                throw new IllegalArgumentException("Unknown name " + name);
            }
            throw new IllegalArgumentException("Unknown sign " + c);
        }

        private static double arg(List<Double> a, int i) {
            if (i >= a.size()) throw new IllegalArgumentException("Missing number");
            return a.get(i);
        }

        private static double call(String f, List<Double> a) {
            switch (f) {
                case "sqrt": return Math.sqrt(arg(a, 0));
                case "abs": return Math.abs(arg(a, 0));
                case "sin": return Math.sin(Math.toRadians(arg(a, 0)));
                case "cos": return Math.cos(Math.toRadians(arg(a, 0)));
                case "tan": return Math.tan(Math.toRadians(arg(a, 0)));
                case "asin": return Math.toDegrees(Math.asin(arg(a, 0)));
                case "acos": return Math.toDegrees(Math.acos(arg(a, 0)));
                case "atan": return Math.toDegrees(Math.atan(arg(a, 0)));
                case "log": return Math.log10(arg(a, 0));
                case "ln": return Math.log(arg(a, 0));
                case "exp": return Math.exp(arg(a, 0));
                case "floor": return Math.floor(arg(a, 0));
                case "ceil": return Math.ceil(arg(a, 0));
                case "pow": return Math.pow(arg(a, 0), arg(a, 1));
                case "round": {
                    double f10 = Math.pow(10, a.size() > 1 ? a.get(1) : 0);
                    return Math.round(arg(a, 0) * f10) / f10;
                }
                case "min": {
                    double m = Double.POSITIVE_INFINITY;
                    for (double x : a) m = Math.min(m, x);
                    return m;
                }
                case "max": {
                    double m = Double.NEGATIVE_INFINITY;
                    for (double x : a) m = Math.max(m, x);
                    return m;
                }
                default:
                    throw new IllegalArgumentException("Unknown function " + f);
            }
        }
    }
}
