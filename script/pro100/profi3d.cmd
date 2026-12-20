@echo off
rem KONTUR for PRO100: converts a PRO100 OBJ export and uploads it to the user's KONTUR account.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$f='%~f0'; iex ((Get-Content -LiteralPath $f -Raw -Encoding UTF8) -split '#=PS=#',3)[2]"
exit /b
#=PS=#
# ---------------------------------------------------------------------------------------------
# «KONTUR для PRO100» — помощник выгрузки (версия 3: сетки сжаты, большие кухни сохраняются быстро).
# Запускается плагином KONTUR из PRO100 (кнопка «KONTUR ▶ на сайт») — путь к OBJ в PROFI3D_OBJ,
# или вручную: тогда берёт последний экспорт OBJ (Рабочий стол, Документы, Загрузки) или даёт выбрать файл.
# 1) Переводит OBJ + MTL + текстуры в формат сайта (тот же разбор, что js/pro100.js на сайте).
# 2) Входит в аккаунт KONTUR (сессия общая со скриптом для Базиса: %APPDATA%\BazisQR\session.txt).
# 3) Сохраняет модель в «Мои работы» (Supabase, upsert по owner+slug) и открывает её на сайте.
# ---------------------------------------------------------------------------------------------
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$SITE = if ($env:PROFI3D_SITE) { $env:PROFI3D_SITE.TrimEnd('/') } else { 'https://truejoke123.github.io/bazis-qr' }
$SB_URL = 'https://bdrgkzucrqnrpjsettpb.supabase.co'
$SB_KEY = 'sb_publishable_ztqG6WteHFWmZXOAb6o8NQ_kv_dwPvX'
$SB_SYNTH = 'users.profi3d.app'
$TITLE = 'KONTUR для PRO100'
$CFG = Join-Path $env:APPDATA 'BazisQR'
$LOG = Join-Path $env:LOCALAPPDATA 'PROFI3D\pro100-helper.log'
function Log($t) { try { New-Item -ItemType Directory -Force (Split-Path $LOG) | Out-Null; Add-Content -LiteralPath $LOG -Value ((Get-Date -Format 'dd.MM HH:mm:ss') + '  ' + $t) -Encoding UTF8 } catch {} }
function Fail($t) { Log "ошибка: $t"; if ($script:pf) { $script:pf.Close() }; [Windows.Forms.MessageBox]::Show($t, $TITLE, 'OK', 'Error') | Out-Null; exit 1 }

# ---------------------------------------------------------------- перевод OBJ → модель сайта
# Порт js/pro100.js (importPro100). Меняете разбор там — поменяйте и здесь.
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Collections.Generic; using System.Globalization; using System.IO; using System.Linq;
using System.Text; using System.Text.RegularExpressions; using System.Drawing; using System.Drawing.Imaging;

public class P100Result { public string Name; public string Json; public int Count; public int Parts; public int Textures; }

public static class P100 {
  public static Action<string, double> Progress;
  static void Prog(string t, double k) { if (Progress != null) Progress(t, k); }
  static double R(double v) { return Math.Floor(v * 10 + 0.5) / 10; }
  static readonly Regex EdgeRe = new Regex("^пвх$|^кромк|^dystans|^дистанц", RegexOptions.IgnoreCase);
  static readonly Regex BuyRe = new Regex("опор|ножк|ручк|мойк|смесит|петл|направл|холод|плит|духов|вытяж|посудом|сушк|дистанц|dystans|kolo|koіo", RegexOptions.IgnoreCase);
  static readonly Regex FaceRe = new Regex("фасад|фальш|карниз|цокол", RegexOptions.IgnoreCase);
  static readonly Regex CarcRe = new Regex("бок|стоев|стойк|дно|крыш", RegexOptions.IgnoreCase);

  class Mtl { public double[] Kd = { 0.8, 0.8, 0.8 }; public double D = 1; public string Map = ""; }
  class Obj { public string Name; public List<int> F = new List<int>(); public string Mtl; }
  class Weld { public double[] V; public int[] F; public double[] Mn, Mx; }
  class Part {
    public int N; public string Name; public string Mat; public double[] Gab; public string Path = ""; public int Ord;
    public string K; public double T, W, H; public double[] M; public int Mi = -1; public bool Buy;
  }
  class Group { public List<Part> G = new List<Part>(); public double[] B; }

  static double Num(string s) { double v; return double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out v) ? v : double.NaN; }
  static int ParseIntLead(string t) {   // как parseInt: ведущее целое из «12/5/7»
    int i = 0, sign = 1, v = 0; if (i < t.Length && (t[i] == '-' || t[i] == '+')) { if (t[i] == '-') sign = -1; i++; }
    int st = i; while (i < t.Length && char.IsDigit(t[i])) { v = v * 10 + (t[i] - '0'); i++; }
    return i == st ? int.MinValue : sign * v;
  }

  static Dictionary<string, Mtl> ParseMtl(string text, List<string> order) {
    var mats = new Dictionary<string, Mtl>(); Mtl cur = null;
    foreach (var raw in text.Split('\n')) {
      var l = raw.Trim(); if (l.Length == 0) continue;
      int sp = l.IndexOf(' '); string k = sp < 0 ? l : l.Substring(0, sp), v = sp < 0 ? "" : l.Substring(sp + 1).Trim();
      if (k == "newmtl") { cur = new Mtl(); if (!mats.ContainsKey(v)) order.Add(v); mats[v] = cur; continue; }
      if (cur == null) continue;
      if (k == "Kd") cur.Kd = v.Split((char[])null, StringSplitOptions.RemoveEmptyEntries).Select(Num).ToArray();
      else if (k == "d") cur.D = Num(v);
      else if (k == "Tr") cur.D = 1 - Num(v);
      else if (k == "map_Kd") { var segs = v.Replace('\\', '/').Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries); cur.Map = segs.Length > 0 ? segs[segs.Length - 1] : ""; }
    }
    return mats;
  }

  static string ToHex(double[] kd) {
    var sb = new StringBuilder("#");
    for (int i = 0; i < 3; i++) { double x = i < kd.Length ? kd[i] : 0; if (double.IsNaN(x)) x = 0; sb.Append(((int)Math.Floor(Math.Max(0, Math.Min(1, x)) * 255 + 0.5)).ToString("x2")); }
    return sb.ToString();
  }

  // Текстура → маленькая картинка (до 256 px, JPEG 80%) и средний цвет.
  static string[] TexInfo(string file) {
    try {
      using (var img = Image.FromFile(file)) {
        double s = Math.Min(1.0, 256.0 / Math.Max(img.Width, img.Height));
        int w = Math.Max(1, (int)Math.Round(img.Width * s)), h = Math.Max(1, (int)Math.Round(img.Height * s));
        using (var bmp = new Bitmap(w, h, PixelFormat.Format24bppRgb)) {
          using (var g = Graphics.FromImage(bmp)) { g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; g.DrawImage(img, 0, 0, w, h); }
          long r = 0, gg = 0, b = 0, n = 0;
          for (int i = 0; i < w * h; i += 4) { var c = bmp.GetPixel(i % w, i / w); r += c.R; gg += c.G; b += c.B; n++; }
          string col = "#" + ((int)Math.Round((double)r / n)).ToString("x2") + ((int)Math.Round((double)gg / n)).ToString("x2") + ((int)Math.Round((double)b / n)).ToString("x2");
          var enc = ImageCodecInfo.GetImageEncoders().First(e => e.MimeType == "image/jpeg");
          var ep = new EncoderParameters(1); ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 80L);
          using (var ms = new MemoryStream()) { bmp.Save(ms, enc, ep); return new[] { "data:image/jpeg;base64," + System.Convert.ToBase64String(ms.ToArray()), col }; }
        }
      }
    } catch { return null; }
  }

  static Weld DoWeld(List<double> V, List<int> f) {
    var map = new Dictionary<long, int>(); var v = new List<double>(); var ff = new List<int>(f.Count);
    double[] mn = { double.PositiveInfinity, double.PositiveInfinity, double.PositiveInfinity }, mx = { double.NegativeInfinity, double.NegativeInfinity, double.NegativeInfinity };
    foreach (int i in f) {
      double x = R(V[i * 3]), y = R(V[i * 3 + 1]), z = R(V[i * 3 + 2]);
      long key = ((long)Math.Round(x * 10) * 2000003L + (long)Math.Round(y * 10)) * 2000003L + (long)Math.Round(z * 10);
      int j;
      if (!map.TryGetValue(key, out j)) {
        j = v.Count / 3; map[key] = j; v.Add(x); v.Add(y); v.Add(z);
        if (x < mn[0]) mn[0] = x; if (y < mn[1]) mn[1] = y; if (z < mn[2]) mn[2] = z;
        if (x > mx[0]) mx[0] = x; if (y > mx[1]) mx[1] = y; if (z > mx[2]) mx[2] = z;
      }
      ff.Add(j);
    }
    var outF = new List<int>();
    for (int i = 0; i + 2 < ff.Count; i += 3) if (ff[i] != ff[i + 1] && ff[i + 1] != ff[i + 2] && ff[i] != ff[i + 2]) { outF.Add(ff[i]); outF.Add(ff[i + 1]); outF.Add(ff[i + 2]); }
    return new Weld { V = v.ToArray(), F = outF.ToArray(), Mn = mn, Mx = mx };
  }

  static bool IsBox(Weld w) {
    if (w.V.Length / 3 > 64) return false;
    for (int i = 0; i < w.V.Length; i += 3) for (int k = 0; k < 3; k++) { double x = w.V[i + k]; if (Math.Abs(x - w.Mn[k]) > 0.3 && Math.Abs(x - w.Mx[k]) > 0.3) return false; }
    return true;
  }

  static bool Touch(double[] a, double[] b, double e) { return a[0] - e <= b[3] && b[0] - e <= a[3] && a[1] - e <= b[4] && b[1] - e <= a[4] && a[2] - e <= b[5] && b[2] - e <= a[5]; }
  static double Inside(double[] g, double[] B, double e) {
    double v = 1, iv = 1;
    for (int i = 0; i < 3; i++) { double d = Math.Max(g[i + 3] - g[i], 0.1); v *= d; iv *= Math.Max(0, Math.Min(g[i + 3], B[i + 3] + e) - Math.Max(g[i], B[i] - e)); }
    return iv / v;
  }
  static double Contact(double[] g, double[] B, double e) {
    if (!Touch(g, B, e)) return 0;
    var d = new double[3]; for (int i = 0; i < 3; i++) d[i] = Math.Max(0, Math.Min(g[i + 3], B[i + 3] + e) - Math.Max(g[i], B[i] - e));
    Array.Sort(d); return d[2] * d[1];
  }
  static void Grow(double[] B, double[] g) { for (int i = 0; i < 3; i++) { B[i] = Math.Min(B[i], g[i]); B[i + 3] = Math.Max(B[i + 3], g[i + 3]); } }
  static bool Face(double[] a, double[] b) {
    if (!Touch(a, b, 1)) return false;
    var d = new double[3]; for (int i = 0; i < 3; i++) d[i] = Math.Min(a[i + 3], b[i + 3]) - Math.Max(a[i], b[i]);
    Array.Sort(d); return d[2] > 5 && d[1] > 1;
  }
  static bool IsCarc(List<Part> g) { return g.Count >= 3 && g.Count(p => CarcRe.IsMatch(p.Name)) >= 2; }

  public static P100Result Convert(string objPath) {
    string dir = Path.GetDirectoryName(objPath);
    string name = Path.GetFileNameWithoutExtension(objPath);
    // Текстуры: всё, что лежит рядом с OBJ и в подпапках (PRO100 кладёт их в «имя_textures»).
    var imgs = new Dictionary<string, string>();
    foreach (var f in Directory.GetFiles(dir, "*.*", SearchOption.AllDirectories))
      if (Regex.IsMatch(f, @"\.(jpe?g|png|bmp|gif|webp)$", RegexOptions.IgnoreCase)) { var k = Path.GetFileName(f).ToLowerInvariant(); if (!imgs.ContainsKey(k)) imgs[k] = f; }

    Prog("Читаю OBJ…", 0.02);
    var V = new List<double>(1 << 20); var objs = new List<Obj>(); Obj cur = null; string mtl = ""; string mtllib = null;
    long total = new FileInfo(objPath).Length, done = 0; int line = 0;
    using (var sr = new StreamReader(objPath, new UTF8Encoding(false), true, 1 << 20)) {
      string l;
      while ((l = sr.ReadLine()) != null) {
        done += l.Length + 1;
        if (l.Length >= 2 && l[0] == 'v' && l[1] == ' ') {
          var p = l.Substring(2).Trim().Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
          V.Add(Num(p[0]) * 1000); V.Add(Num(p[1]) * 1000); V.Add(Num(p[2]) * 1000);
        } else if (l.Length >= 2 && l[0] == 'f' && l[1] == ' ') {
          if (cur == null) { cur = new Obj { Name = "", Mtl = mtl }; objs.Add(cur); }
          var t = l.Substring(2).Trim().Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
          var p = new int[t.Length];
          for (int i = 0; i < t.Length; i++) { int x = ParseIntLead(t[i]); p[i] = x < 0 ? V.Count / 3 + x : x - 1; }
          for (int k = 1; k + 1 < p.Length; k++) { cur.F.Add(p[0]); cur.F.Add(p[k]); cur.F.Add(p[k + 1]); }
        } else if (l.Length >= 2 && l[0] == 'o' && l[1] == ' ') {
          cur = new Obj { Name = l.Substring(2).Trim(), Mtl = mtl }; objs.Add(cur);
        } else if (l.StartsWith("usemtl ")) {
          mtl = l.Substring(7).Trim();
          if (cur != null && cur.F.Count == 0) cur.Mtl = mtl; else if (cur != null) { cur = new Obj { Name = cur.Name, Mtl = mtl }; objs.Add(cur); }
        } else if (mtllib == null && l.StartsWith("mtllib ")) mtllib = l.Substring(7).Trim();
        if (++line % 200000 == 0) Prog("Читаю OBJ…", 0.02 + 0.4 * done / Math.Max(1, total));
      }
    }
    var merged = new List<Obj>();
    foreach (var o in objs) {
      if (o.F.Count == 0) continue;
      var last = merged.Count > 0 ? merged[merged.Count - 1] : null;
      if (last != null && last.Name == o.Name && o.Name.Length > 0) last.F.AddRange(o.F);
      else merged.Add(new Obj { Name = o.Name, F = new List<int>(o.F), Mtl = o.Mtl });
    }

    string mtlPath = Path.Combine(dir, name + ".mtl");
    if (!File.Exists(mtlPath) && mtllib != null) mtlPath = Path.Combine(dir, mtllib);
    var mtlOrder = new List<string>();
    var mtlDefs = File.Exists(mtlPath) ? ParseMtl(File.ReadAllText(mtlPath, new UTF8Encoding(false)), mtlOrder) : new Dictionary<string, Mtl>();

    Prog("Материалы и текстуры…", 0.45);
    var matJson = new StringBuilder(); var matName = new Dictionary<string, string>(); int texCount = 0; bool firstMat = true;
    foreach (var id in mtlOrder) {
      var m = mtlDefs[id];
      string bs = m.Map.Length > 0 ? Regex.Replace(Regex.Replace(Regex.Replace(m.Map, @"\.[a-z]+$", "", RegexOptions.IgnoreCase), @"^[\d.]+\)\s*", ""), @"[.\s]+$", "").Trim() : "";
      string nm = bs.Length > 0 && !Regex.IsMatch(bs, "^[0-9a-z]{16,}$", RegexOptions.IgnoreCase) && !Regex.IsMatch(bs, @"^\d+$") ? bs : (m.D < 0.6 ? "Стекло" : "Материал " + Regex.Replace(id, @"\D", ""));
      if (m.D < 0.6 && !Regex.IsMatch(nm, "стекл", RegexOptions.IgnoreCase)) nm = "Стекло " + nm;
      string mine; matName.TryGetValue(id, out mine);
      while (matName.Values.Contains(nm) && mine != nm) nm += "*";
      matName[id] = nm;
      string c = ToHex(m.Kd), tex = null;
      string file; if (m.Map.Length > 0 && imgs.TryGetValue(m.Map.ToLowerInvariant(), out file)) { var ti = TexInfo(file); if (ti != null) { tex = ti[0]; c = ti[1]; texCount++; } }
      if (!firstMat) matJson.Append(','); firstMat = false;
      matJson.Append(Js(nm)).Append(":{\"c\":").Append(Js(c)).Append(",\"cu\":0,\"tw\":600,\"th\":600");
      if (m.D < 1) matJson.Append(",\"tr\":").Append(N(Math.Floor((1 - m.D) * 100 + 0.5) / 100));
      if (tex != null) matJson.Append(",\"tex\":").Append(Js(tex));
      matJson.Append('}');
    }

    Prog("Детали…", 0.55);
    var parts = new List<Part>(); var meshes = new List<KeyValuePair<double[], int[]>>(); var meshKey = new Dictionary<string, int>();
    int n = 0;
    for (int oi = 0; oi < merged.Count; oi++) {
      var o = merged[oi];
      string pn = Regex.Replace(o.Name, @"^\d+_?", "").Trim();
      if (EdgeRe.IsMatch(pn)) continue;
      var w = DoWeld(V, o.F); if (w.F.Length == 0) continue;
      double[] s = { w.Mx[0] - w.Mn[0], w.Mx[1] - w.Mn[1], w.Mx[2] - w.Mn[2] };
      double[] gab = { R(w.Mn[0]), R(w.Mn[1]), R(w.Mn[2]), R(w.Mx[0]), R(w.Mx[1]), R(w.Mx[2]) };
      string mat; if (!matName.TryGetValue(o.Mtl ?? "", out mat)) mat = "Материал";
      double t = Math.Min(s[0], Math.Min(s[1], s[2]));
      var p = new Part { N = ++n, Name = pn.Length > 0 ? pn : "Фурнитура", Mat = mat, Gab = gab, Ord = oi };
      if (IsBox(w) && t >= 2.5 && pn.Length > 0 && !BuyRe.IsMatch(pn)) {
        int ti = Array.IndexOf(s, t); var ab = new[] { 0, 1, 2 }.Where(k => k != ti).ToArray(); int ai = ab[0], bi = ab[1];
        double[] ax = new double[3], ay = new double[3]; ax[ai] = 1; ay[bi] = 1;
        double[] cr = { ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0] };
        double[] o0 = { w.Mn[0], w.Mn[1], w.Mn[2] };
        if (cr[ti] < 0) o0[ti] = w.Mx[ti];
        p.K = "p"; p.T = R(t); p.W = R(s[ai]); p.H = R(s[bi]);
        p.M = new[] { R(o0[0]), R(o0[1]), R(o0[2]), ax[0], ax[1], ax[2], ay[0], ay[1], ay[2], cr[0], cr[1], cr[2] };
      } else {
        var lv = new double[w.V.Length]; for (int i = 0; i < lv.Length; i++) lv[i] = R(w.V[i] - w.Mn[i % 3]);
        string key = lv.Length + ":" + w.F.Length + ":" + string.Join(",", lv.Take(60).Select(N)) + ":" + string.Join(",", lv.Skip(Math.Max(0, lv.Length - 30)).Select(N));
        int mi; if (!meshKey.TryGetValue(key, out mi)) { mi = meshes.Count; meshes.Add(new KeyValuePair<double[], int[]>(lv, w.F)); meshKey[key] = mi; }
        p.K = "x"; p.T = R(s[2]); p.Mi = mi;
        p.M = new[] { R(w.Mn[0]), R(w.Mn[1]), R(w.Mn[2]), 1, 0, 0, 0, 1, 0, 0, 0, 1.0 };
        if (pn.Length == 0 || BuyRe.IsMatch(pn) || s.Any(x => x < 2.5)) p.Buy = true;
      }
      parts.Add(p);
      if (oi % 50 == 0) Prog("Детали…", 0.55 + 0.3 * oi / Math.Max(1, merged.Count));
    }

    Prog("Собираю шкафы…", 0.88);
    var panels = parts.Where(p => !p.Buy).ToList();
    var body = panels.Where(p => !FaceRe.IsMatch(p.Name)).ToList();
    var par = Enumerable.Range(0, body.Count).ToArray();
    Func<int, int> root = null; root = i => par[i] == i ? i : (par[i] = root(par[i]));
    for (int i = 0; i < body.Count; i++) for (int j = i + 1; j < body.Count && j <= i + 6; j++) if (Face(body[i].Gab, body[j].Gab)) par[root(i)] = root(j);
    var gm = new Dictionary<int, Group>(); var gorder = new List<Group>();
    for (int i = 0; i < body.Count; i++) {
      int r = root(i); Group x;
      if (!gm.TryGetValue(r, out x)) { x = new Group { B = (double[])body[i].Gab.Clone() }; gm[r] = x; gorder.Add(x); }
      x.G.Add(body[i]); Grow(x.B, body[i].Gab);
    }
    var groups = gorder;
    var loose = panels.Where(p => FaceRe.IsMatch(p.Name)).ToList();
    if (loose.Count > 0) groups.Add(new Group { G = loose, B = new double[6] });
    var carc = groups.Where(x => IsCarc(x.G)).ToList();
    foreach (var x in groups) if (!IsCarc(x.G) && carc.Count > 0) {
      foreach (var p in x.G.ToList()) {
        Group best = null; double bsc = 0;
        foreach (var c in carc) { double s2 = Contact(p.Gab, c.B, 25); if (s2 > bsc) { bsc = s2; best = c; } }
        if (best != null) { best.G.Add(p); x.G.Remove(p); }
      }
    }
    groups = groups.Where(x => x.G.Count > 0).ToList();
    var gl = groups.Select(x => {
      var b = new[] { double.PositiveInfinity, double.PositiveInfinity, double.PositiveInfinity, double.NegativeInfinity, double.NegativeInfinity, double.NegativeInfinity };
      foreach (var p in x.G) Grow(b, p.Gab);
      return new Group { G = x.G, B = b };
    }).OrderBy(x => x, Comparer<Group>.Create((a, b) => {
      int hi = (b.B[1] > 1200 ? 1 : 0) - (a.B[1] > 1200 ? 1 : 0); if (hi != 0) return hi;
      return ((a.B[0] + a.B[2]) - (b.B[0] + b.B[2])).CompareTo(0.0);
    })).ToList();
    var blocks = new List<KeyValuePair<string, double[]>>(); int kk = 0;
    foreach (var x in gl) {
      bool single = !IsCarc(x.G);
      string nm = single ? "Отдельные детали" : "Шкаф " + (++kk);
      foreach (var p in x.G) p.Path = "PRO100 / " + nm;
      if (!single) blocks.Add(new KeyValuePair<string, double[]>(nm, x.B));
    }
    foreach (var p in parts) if (p.Buy) {
      string bl = null; double bsc = 0;
      foreach (var x in blocks) { double s2 = Contact(p.Gab, x.Value, 3) + (Inside(p.Gab, x.Value, 2) > 0.5 ? 1e9 : 0); if (s2 > bsc) { bsc = s2; bl = x.Key; } }
      p.Path = "PRO100 / " + (bl ?? "Фурнитура и техника");
    }

    Prog("Упаковываю…", 0.93);
    var sb = new StringBuilder(1 << 22);
    sb.Append("{\"v\":1,\"format\":\"bazisqr\",\"source\":\"pro100\",\"id\":").Append(Js("pro100-" + name)).Append(",\"name\":").Append(Js(name))
      .Append(",\"file\":").Append(Js(name)).Append(",\"order\":\"\",\"code\":\"\",\"date\":").Append(Js(DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture)))
      .Append(",\"parts\":[");
    for (int i = 0; i < parts.Count; i++) {
      var p = parts[i]; if (i > 0) sb.Append(',');
      sb.Append("{\"n\":").Append(p.N).Append(",\"pos\":\"").Append(p.N).Append("\",\"name\":").Append(Js(p.Name)).Append(",\"des\":\"\",\"mat\":").Append(Js(p.Mat))
        .Append(",\"gab\":").Append(Arr(p.Gab)).Append(",\"path\":").Append(Js(p.Path)).Append(",\"k\":\"").Append(p.K).Append("\",\"t\":").Append(N(p.T));
      if (p.K == "p") {
        double L = p.W, H = p.H;
        sb.Append(",\"w\":").Append(N(L)).Append(",\"h\":").Append(N(H)).Append(",\"m\":").Append(Arr(p.M))
          .Append(",\"c\":[[\"L\",0,0,").Append(N(L)).Append(",0],[\"L\",").Append(N(L)).Append(",0,").Append(N(L)).Append(',').Append(N(H))
          .Append("],[\"L\",").Append(N(L)).Append(',').Append(N(H)).Append(",0,").Append(N(H)).Append("],[\"L\",0,").Append(N(H)).Append(",0,0]],\"grain\":0}");
      } else {
        sb.Append(",\"mi\":").Append(p.Mi).Append(",\"c\":[],\"m\":").Append(Arr(p.M));
        if (p.Buy) sb.Append(",\"buy\":1");
        sb.Append('}');
      }
    }
    sb.Append("],\"meshes\":[");
    for (int i = 0; i < meshes.Count; i++) {
      if (i > 0) sb.Append(',');
      PackMesh(sb, meshes[i].Key, meshes[i].Value);
    }
    sb.Append("],\"mats\":{").Append(matJson).Append("},\"holes\":[],\"fasteners\":[],\"furn\":[]}");
    Prog("Готово", 1);
    return new P100Result { Name = name, Json = sb.ToString(), Count = parts.Count(p => !p.Buy), Parts = parts.Count, Textures = texCount };
  }

  public static string N(double v) {
    if (v == 0 || double.IsNaN(v) || double.IsInfinity(v)) return "0";
    return v.ToString("R", CultureInfo.InvariantCulture);
  }
  static string Arr(double[] a) { return "[" + string.Join(",", a.Select(N)) + "]"; }
  // Сетка в сжатом виде { qv, qf } (как у скрипта Базиса 4.15+; сайт разбирает в model.js unpackMesh):
  // координаты в 0,01 мм, разности, VLQ-строка. Строку сервер записывает в разы быстрее, чем массив чисел.
  const string B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  static void Vlq(StringBuilder sb, long x) {
    ulong n = x < 0 ? (ulong)(-x) * 2 + 1 : (ulong)x * 2;
    do { int d = (int)(n & 31); n >>= 5; if (n > 0) d |= 32; sb.Append(B64[d]); } while (n > 0);
  }
  static void PackMesh(StringBuilder sb, double[] v, int[] f) {
    var q = new long[v.Length];
    for (int i = 0; i < v.Length; i++) q[i] = (long)Math.Round(v[i] * 100, MidpointRounding.AwayFromZero);
    sb.Append("{\"qv\":\"");
    for (int i = 0; i < q.Length; i++) Vlq(sb, i < 3 ? q[i] : q[i] - q[i - 3]);
    sb.Append("\",\"qf\":\"");
    for (int i = 0; i < f.Length; i++) Vlq(sb, i > 0 ? (long)f[i] - f[i - 1] : f[i]);
    sb.Append("\"}");
  }
  public static string Js(string s) {
    var sb = new StringBuilder(s.Length + 2); sb.Append('"');
    foreach (char c in s) {
      if (c == '"' || c == '\\') sb.Append('\\').Append(c);
      else if (c < 0x20 || c > 0x7e) sb.Append("\\u").Append(((int)c).ToString("x4"));   // ASCII-JSON: без проблем с кодировкой
      else sb.Append(c);
    }
    return sb.Append('"').ToString();
  }
  public static string Slug(string name) {   // как на сайте: h = (h*31 + код) >>> 0, в 36-ричной
    uint h = 0; foreach (char c in name) h = unchecked(h * 31 + c);
    const string d = "0123456789abcdefghijklmnopqrstuvwxyz"; var sb = new StringBuilder();
    do { sb.Insert(0, d[(int)(h % 36)]); h /= 36; } while (h > 0);
    return "pro100-" + sb;
  }
}
'@

# ---------------------------------------------------------------- окно хода выгрузки
$pf = New-Object Windows.Forms.Form
$pf.Text = $TITLE; $pf.ClientSize = New-Object Drawing.Size(460, 120); $pf.StartPosition = 'CenterScreen'
$pf.FormBorderStyle = 'FixedDialog'; $pf.MaximizeBox = $false; $pf.MinimizeBox = $false; $pf.TopMost = $true
$pf.Font = New-Object Drawing.Font('Segoe UI', 10)
$pl = New-Object Windows.Forms.Label; $pl.SetBounds(16, 14, 428, 44); $pl.Text = 'Готовлю…'
$pb = New-Object Windows.Forms.ProgressBar; $pb.SetBounds(16, 66, 428, 22); $pb.Maximum = 1000
$pf.Controls.AddRange(@($pl, $pb))
function Step([string]$t, [double]$k) { $pl.Text = $t; if ($k -ge 0) { $pb.Style = 'Blocks'; $pb.Value = [Math]::Max(0, [Math]::Min(1000, [int]($k * 1000))) } else { $pb.Style = 'Marquee' }; [Windows.Forms.Application]::DoEvents() }

# ---------------------------------------------------------------- какой OBJ
$objPath = $env:PROFI3D_OBJ
if (-not $objPath) {
  $roots = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('MyDocuments'), (Join-Path $env:USERPROFILE 'Downloads'))
  $obj = $roots | Select-Object -Unique | Where-Object { Test-Path -LiteralPath $_ } |
    ForEach-Object { Get-ChildItem -LiteralPath $_ -Filter *.obj -File -Recurse -Depth 3 -ErrorAction SilentlyContinue } |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
  $pick = $true
  if ($obj -and $obj.LastWriteTime -gt (Get-Date).AddHours(-12)) {
    $q = "Загрузить на сайт последний экспорт PRO100?`n`n$($obj.Name)`n$($obj.DirectoryName)`nсохранён $($obj.LastWriteTime.ToString('dd.MM HH:mm'))`n`nДа — загрузить, Нет — выбрать другой файл."
    $a = [Windows.Forms.MessageBox]::Show($q, $TITLE, 'YesNoCancel', 'Question')
    if ($a -eq 'Cancel') { exit 0 }
    $pick = ($a -eq 'No')
  }
  if ($pick) {
    $dlg = New-Object Windows.Forms.OpenFileDialog
    $dlg.Title = 'Файл OBJ, выгруженный из PRO100 (Файл → Экспорт → OBJ…)'; $dlg.Filter = 'OBJ из PRO100 (*.obj)|*.obj'
    if ($obj) { $dlg.InitialDirectory = $obj.DirectoryName }
    if ($dlg.ShowDialog() -ne 'OK') { exit 0 }
    $obj = Get-Item -LiteralPath $dlg.FileName
  }
  $objPath = $obj.FullName
}
if (-not (Test-Path -LiteralPath $objPath)) { Fail "Нет файла $objPath" }
Log "OBJ: $objPath"

# ---------------------------------------------------------------- Supabase
function Sb($method, $path, $body, $token, $prefer) {
  $req = [Net.HttpWebRequest]::Create($SB_URL + $path)
  $req.Method = $method; $req.Timeout = 600000; $req.ReadWriteTimeout = 600000; $req.UserAgent = 'KONTUR-PRO100'
  $req.Headers.Add('apikey', $SB_KEY)
  if ($token) { $req.Headers.Add('Authorization', 'Bearer ' + $token) }
  if ($prefer) { $req.Headers.Add('Prefer', $prefer) }
  if ($null -ne $body) {
    $bytes = [Text.Encoding]::UTF8.GetBytes($body); $req.ContentType = 'application/json'; $req.ContentLength = $bytes.Length
    $s = $req.GetRequestStream(); $off = 0
    while ($off -lt $bytes.Length) { $n = [Math]::Min(262144, $bytes.Length - $off); $s.Write($bytes, $off, $n); $off += $n; [Windows.Forms.Application]::DoEvents() }
    $s.Close()
  }
  try { $res = $req.GetResponse() } catch [Net.WebException] { $res = $_.Exception.Response; if (-not $res) { return @{ code = 0; text = $_.Exception.Message } } }
  $rd = New-Object IO.StreamReader($res.GetResponseStream(), [Text.Encoding]::UTF8); $text = $rd.ReadToEnd(); $rd.Close()
  $code = [int]$res.StatusCode; $res.Close()
  $json = $null; try { $json = $text | ConvertFrom-Json } catch {}
  Log "$method $($path.Split('?')[0]) -> $code"
  return @{ code = $code; text = $text; json = $json }
}
function SbErr($r) {
  if (-not $r.code) { return 'Нет связи с сервером: ' + $r.text }
  $m = $null; if ($r.json) { foreach ($k in 'msg', 'message', 'error_description', 'error') { if ($r.json.$k) { $m = $r.json.$k; break } } }
  return "Сервер ответил $($r.code)" + $(if ($m) { ": $m" } else { '' })
}
function JStr($s) { return [P100]::Js([string]$s) }
function SaveSession($login, $auth) {
  New-Item -ItemType Directory -Force $CFG | Out-Null
  [IO.File]::WriteAllText((Join-Path $CFG 'session.txt'), '{"login":' + (JStr $login) + ',"refresh":' + (JStr $auth.refresh_token) + '}')
  [IO.File]::WriteAllText((Join-Path $CFG 'account.txt'), $login)
  return @{ token = $auth.access_token; uid = $auth.user.id; login = $login }
}
function Resume {
  $f = Join-Path $CFG 'session.txt'
  if (-not (Test-Path -LiteralPath $f)) { return $null }
  try { $s = Get-Content -LiteralPath $f -Raw -Encoding UTF8 | ConvertFrom-Json } catch { return $null }
  if (-not $s.refresh) { return $null }
  $r = Sb 'POST' '/auth/v1/token?grant_type=refresh_token' ('{"refresh_token":' + (JStr $s.refresh) + '}') $null $null
  if ($r.code -eq 200 -and $r.json.access_token) { return SaveSession $s.login $r.json }
  return $null
}
function SignIn($login, $password) {
  $login = $login.Trim().ToLower(); $email = "$login@$SB_SYNTH"
  $le = Sb 'POST' '/rest/v1/rpc/login_email' ('{"p_login":' + (JStr $login) + '}') $null $null
  if ($le.code -eq 200 -and $le.json -is [string] -and $le.json) { $email = $le.json }
  $r = Sb 'POST' '/auth/v1/token?grant_type=password' ('{"email":' + (JStr $email) + ',"password":' + (JStr $password) + '}') $null $null
  if ($r.code -eq 200 -and $r.json.access_token) { return @{ sess = (SaveSession $login $r.json) } }
  if ($r.code -eq 400) { return @{ err = 'Неверный логин или пароль.' } }
  return @{ err = (SbErr $r) }
}
function AskLogin($hint) {
  $f = New-Object Windows.Forms.Form
  $f.Text = 'KONTUR — вход'; $f.ClientSize = New-Object Drawing.Size(400, 230); $f.StartPosition = 'CenterScreen'
  $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false; $f.MinimizeBox = $false; $f.TopMost = $true
  $f.Font = New-Object Drawing.Font('Segoe UI', 10)
  $l0 = New-Object Windows.Forms.Label; $l0.SetBounds(16, 10, 368, 40); $l0.Text = $hint
  $l1 = New-Object Windows.Forms.Label; $l1.SetBounds(16, 58, 80, 24); $l1.Text = 'Логин'
  $t1 = New-Object Windows.Forms.TextBox; $t1.SetBounds(100, 55, 284, 26)
  $l2 = New-Object Windows.Forms.Label; $l2.SetBounds(16, 96, 80, 24); $l2.Text = 'Пароль'
  $t2 = New-Object Windows.Forms.TextBox; $t2.SetBounds(100, 93, 284, 26); $t2.UseSystemPasswordChar = $true
  $lk = New-Object Windows.Forms.LinkLabel; $lk.SetBounds(16, 134, 368, 24); $lk.Text = 'Нет аккаунта? Зарегистрируйтесь на сайте KONTUR'
  $lk.Add_LinkClicked({ Start-Process ($SITE + '/') })
  $b1 = New-Object Windows.Forms.Button; $b1.Text = 'Войти'; $b1.SetBounds(164, 176, 110, 34); $b1.DialogResult = 'OK'
  $b2 = New-Object Windows.Forms.Button; $b2.Text = 'Отмена'; $b2.SetBounds(284, 176, 100, 34); $b2.DialogResult = 'Cancel'
  $f.Controls.AddRange(@($l0, $l1, $t1, $l2, $t2, $lk, $b1, $b2)); $f.AcceptButton = $b1; $f.CancelButton = $b2
  $acc = Join-Path $CFG 'account.txt'; if (Test-Path -LiteralPath $acc) { $t1.Text = (Get-Content -LiteralPath $acc -Raw).Trim() }
  $f.Add_Shown({ $f.Activate(); if ($t1.Text) { [void]$t2.Focus() } else { [void]$t1.Focus() } })
  if ($f.ShowDialog() -ne 'OK') { return $null }
  return @{ login = $t1.Text; password = $t2.Text }
}

# ---------------------------------------------------------------- ход работы
$pf.Show(); $pf.Activate()
Step 'Вход в аккаунт KONTUR…' -1
$sess = Resume
$hint = 'Войдите в аккаунт KONTUR — модель сохранится в «Мои работы».'
while (-not $sess) {
  $pf.Hide()
  $a = AskLogin $hint
  if (-not $a) { Log 'вход отменён'; exit 0 }
  $pf.Show(); Step 'Вход…' -1
  $r = SignIn $a.login $a.password
  if ($r.sess) { $sess = $r.sess } else { $hint = $r.err }
}
Log "аккаунт: $($sess.login)"

[P100]::Progress = [Action[string, double]] { param($t, $k) Step ("Перевожу модель: " + $t) ($k * 0.6) }
try { $res = [P100]::Convert($objPath) } catch { Fail ('Не удалось прочитать экспорт PRO100: ' + $_.Exception.Message) }
Log "модель: $($res.Name), деталей $($res.Parts) (панелей $($res.Count)), текстур $($res.Textures), JSON $([Math]::Round($res.Json.Length / 1MB, 1)) МБ"
if ($res.Parts -eq 0) { Fail 'В экспорте нет деталей. В PRO100 снимите галочку «только выбранное» и выгрузите снова.' }

$mb = [Math]::Round($res.Json.Length / 1MB, 1)
Step "Отправляю на сайт ($mb МБ)… Не закрывайте это окно." -1
$slug = [P100]::Slug($res.Name)
$now = [DateTime]::UtcNow.ToString('yyyy-MM-dd''T''HH:mm:ss.fff''Z''')
$bodyFn = { param($uid) '{"owner":' + (JStr $uid) + ',"slug":' + (JStr $slug) + ',"name":' + (JStr $res.Name) + ',"ord":null,"parts":' + $res.Count + ',"data":' + $res.Json + ',"updated_at":"' + $now + '"}' }
$pref = 'resolution=merge-duplicates,return=representation'
$up = Sb 'POST' '/rest/v1/models?on_conflict=owner%2Cslug&select=id,slug,share_code' (& $bodyFn $sess.uid) $sess.token $pref
if ($up.code -eq 401) { $s2 = Resume; if ($s2) { $sess = $s2; $up = Sb 'POST' '/rest/v1/models?on_conflict=owner%2Cslug&select=id,slug,share_code' (& $bodyFn $sess.uid) $sess.token $pref } }
if ($up.code -ne 200 -and $up.code -ne 201) {
  # Копия на этом компьютере — можно загрузить вручную.
  Fail ("Модель не отправлена.`n`n" + (SbErr $up) + "`n`nМожно загрузить вручную: сайт → «Мои работы» → «Из PRO100» → перетащить папку:`n" + (Split-Path $objPath))
}
$rec = @($up.json)[0]
Log "сохранено: id=$($rec.id)"
Step 'Готово! Открываю модель на сайте…' 1
Start-Process ($SITE + '/?id=' + $rec.id)
Start-Sleep -Milliseconds 1500
$pf.Close()
