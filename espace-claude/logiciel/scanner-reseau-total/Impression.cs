using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Printing;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace ScannerReseau
{
	// Une opération de dessin, en points (1/72 pouce), origine en haut à gauche d'une feuille A4 paysage.
	internal class Op
	{
		public char Kind; // R = rectangle plein, L = trait, T = texte (Y = ligne de base)
		public float X, Y, W, H, Size;
		public bool Bold;
		public Color Color;
		public string Text;
	}

	internal class PrintPageOps
	{
		public List<Op> Ops = new List<Op>();

		public void Rect(float x, float y, float w, float h, Color c) { Ops.Add(new Op { Kind = 'R', X = x, Y = y, W = w, H = h, Color = c }); }

		public void Line(float x1, float y1, float x2, float y2, float size, Color c) { Ops.Add(new Op { Kind = 'L', X = x1, Y = y1, W = x2, H = y2, Size = size, Color = c }); }

		public void Text(string s, float x, float y, float size, bool bold, Color c)
		{
			if (!string.IsNullOrEmpty(s)) Ops.Add(new Op { Kind = 'T', X = x, Y = y, Size = size, Bold = bold, Color = c, Text = s });
		}
	}

	internal static class Report
	{
		public const float PW = 842f, PH = 595f;
		private const float M = 28f, Fs = 8.5f, Lh = 10.5f, PadX = 4f, PadY = 4.5f;
		private static readonly string[] Heads = { "Adresse IP", "Adresse MAC", "Fabricant", "Nom d'hôte", "Type d'appareil", "Ports ouverts", "Statut" };
		private static readonly float[] Cw = { 78, 98, 118, 130, 112, 196, 54 };
		private static readonly Color Grey = Color.FromArgb(228, 231, 235);
		private static readonly Color Sep = Color.FromArgb(70, 80, 92);
		private static readonly Color Vert = Color.FromArgb(190, 197, 205);
		private static readonly Color HeadBg = Color.FromArgb(38, 56, 76);

		public static byte Code(char c)
		{
			switch (c)
			{
				case '€': return 128; case '…': return 133; case 'Œ': return 140; case '‘': return 145; case '’': return 146;
				case '“': return 147; case '”': return 148; case '•': return 149; case '–': return 150; case '—': return 151; case 'œ': return 156;
			}
			return (c >= 32 && c < 127) || (c >= 160 && c < 256) ? (byte)c : (byte)'?';
		}

		public static float Width(string s, float size, bool bold)
		{
			int[] w = bold ? Largeurs.Gras : Largeurs.Normal;
			int t = 0;
			foreach (char c in s) t += w[Code(c)];
			return t * size / 1000f;
		}

		// Coupe le texte à la largeur donnée ; les noms trop longs sans espace sont coupés au caractère.
		public static List<string> Wrap(string s, float max, float size, bool bold)
		{
			List<string> res = new List<string>();
			string line = "";
			foreach (Match m in Regex.Matches(s ?? "", @"\d+ \([^)]*\),?|\S+"))
			{
				string word = m.Value;
				string test = line.Length == 0 ? word : line + " " + word;
				if (Width(test, size, bold) <= max) { line = test; continue; }
				if (line.Length > 0) res.Add(line);
				while (word.Length > 1 && Width(word, size, bold) > max)
				{
					int n = word.Length;
					while (n > 1 && Width(word.Substring(0, n), size, bold) > max) n--;
					res.Add(word.Substring(0, n));
					word = word.Substring(n);
				}
				line = word;
			}
			if (line.Length > 0 || res.Count == 0) res.Add(line);
			return res;
		}

		public static List<PrintPageOps> Build(string title, string info, List<Device> rows)
		{
			List<PrintPageOps> pages = new List<PrintPageOps>();
			PrintPageOps pg = null;
			float y = 0, bottom = PH - M - 14, right = M + Cw.Sum(), top = 0;
			Action newPage = () => { pg = new PrintPageOps(); pages.Add(pg); y = M; };
			Action header = () =>
			{
				pg.Rect(M, y, right - M, 18, HeadBg);
				float x = M;
				for (int i = 0; i < Heads.Length; i++) { pg.Text(Heads[i], x + PadX, y + 12, 8.5f, true, Color.White); x += Cw[i]; }
				y += 18;
				top = y;
			};
			List<float> seps = new List<float>();
			Action close = () =>
			{
				// Cadre et traits verticaux, une fois la hauteur du tableau connue.
				float x = M;
				for (int i = 0; i < Cw.Length - 1; i++) { x += Cw[i]; pg.Line(x, top, x, y, 0.5f, Vert); }
				// Un trait net sous chaque appareil, dessiné après les fonds gris pour rester bien visible.
				foreach (float sy in seps) pg.Line(M, sy, right, sy, 1f, Sep);
				seps.Clear();
				pg.Line(M, top, M, y, 0.8f, Sep);
				pg.Line(right, top, right, y, 0.8f, Sep);
			};
			newPage();
			pg.Text(title, M, y + 13, 14, true, Color.Black);
			pg.Text(info, M, y + 28, 8.5f, false, Color.DimGray);
			y += 38;
			header();
			int row = 0;
			foreach (Device d in rows)
			{
				string[] cells = { d.Ip, d.Mac, d.Vendor, d.Name, d.Type, d.Ports, d.Status };
				List<string>[] lines = cells.Select((s, i) => Wrap(s, Cw[i] - 2 * PadX, Fs, i == 0)).ToArray();
				float h = lines.Max(l => l.Count) * Lh + 2 * PadY - 1;
				if (y + h > bottom && y > top) { close(); newPage(); header(); }
				if (row % 2 == 1) pg.Rect(M, y, right - M, h, Grey);
				Color ink = d.Absent ? Color.FromArgb(110, 110, 110) : Color.Black;
				float x = M;
				for (int i = 0; i < cells.Length; i++)
				{
					bool bold = i == 0 || (i == 6 && d.Status.Length > 0 && !d.Absent);
					float ty = y + PadY + 7.5f;
					foreach (string l in lines[i]) { if (ty < bottom + 4) pg.Text(l, x + PadX, ty, Fs, bold, ink); ty += Lh; }
					x += Cw[i];
				}
				y = Math.Min(y + h, bottom);
				seps.Add(y);
				row++;
			}
			close();
			List<Device> risky = rows.Where(d => !d.Absent && d.PortList.Any(Util.Risky.Contains)).ToList();
			if (risky.Count > 0)
			{
				if (y + 20 + 2 * Lh > bottom) newPage(); else y += 10;
				pg.Text("Points d'attention : services sensibles ouverts", M, y + 10, 9.5f, true, Color.Black);
				y += 16;
				foreach (Device d in risky)
				{
					string t = d.Ip + (d.Name.Length > 0 ? " (" + d.Name + ")" : "") + " : " + string.Join(", ", d.PortList.Where(Util.Risky.Contains).Select(p => Util.Services.ContainsKey(p) ? p + " " + Util.Services[p] : p.ToString()).ToArray());
					foreach (string l in Wrap(t, right - M, Fs, false))
					{
						if (y + Lh > bottom) newPage();
						pg.Text(l, M, y + 8, Fs, false, Color.Black);
						y += Lh + 1;
					}
				}
			}
			for (int i = 0; i < pages.Count; i++)
			{
				string t = "Page " + (i + 1) + " / " + pages.Count;
				pages[i].Text(t, right - Width(t, 8, false), PH - M + 2, 8, false, Color.DimGray);
			}
			return pages;
		}

		private static string N(float v) { return v.ToString("0.###", CultureInfo.InvariantCulture); }

		private static string Rgb(Color c) { return N(c.R / 255f) + " " + N(c.G / 255f) + " " + N(c.B / 255f); }

		// Feuille A4 portrait avec contenu tourné : toutes les imprimantes l'acceptent. « lecture » ajoute la rotation à l'écran.
		public static byte[] ToPdf(List<PrintPageOps> pages, bool lecture)
		{
			Encoding l1 = Encoding.GetEncoding(28591);
			MemoryStream ms = new MemoryStream();
			List<long> off = new List<long>();
			Action<string> w = s => { byte[] b = l1.GetBytes(s); ms.Write(b, 0, b.Length); };
			Action<string> obj = s => { off.Add(ms.Position); w(off.Count + " 0 obj\n" + s + "\nendobj\n"); };
			w("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
			obj("<< /Type /Catalog /Pages 2 0 R >>");
			obj("<< /Type /Pages /Count " + pages.Count + " /Kids [" + string.Join(" ", pages.Select((p, i) => (5 + 2 * i) + " 0 R").ToArray()) + "] >>");
			obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
			obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
			for (int i = 0; i < pages.Count; i++)
			{
				obj("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842]" + (lecture ? " /Rotate 90" : "") + " /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + (6 + 2 * i) + " 0 R >>");
				StringBuilder sb = new StringBuilder("0 1 -1 0 595 0 cm\n");
				foreach (Op o in pages[i].Ops)
				{
					if (o.Kind == 'R') sb.Append(Rgb(o.Color) + " rg " + N(o.X) + " " + N(PH - o.Y - o.H) + " " + N(o.W) + " " + N(o.H) + " re f\n");
					else if (o.Kind == 'L') sb.Append(Rgb(o.Color) + " RG " + N(o.Size) + " w " + N(o.X) + " " + N(PH - o.Y) + " m " + N(o.W) + " " + N(PH - o.H) + " l S\n");
					else
					{
						sb.Append(Rgb(o.Color) + " rg BT /F" + (o.Bold ? 2 : 1) + " " + N(o.Size) + " Tf " + N(o.X) + " " + N(PH - o.Y) + " Td <");
						foreach (char c in o.Text) sb.Append(Code(c).ToString("X2"));
						sb.Append("> Tj ET\n");
					}
				}
				obj("<< /Length " + sb.Length + " >>\nstream\n" + sb + "endstream");
			}
			long xref = ms.Position;
			w("xref\n0 " + (off.Count + 1) + "\n0000000000 65535 f \n");
			foreach (long p in off) w(p.ToString("0000000000") + " 00000 n \n");
			w("trailer\n<< /Size " + (off.Count + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
			return ms.ToArray();
		}

		public static void Paint(Graphics g, PrintPageOps page, float ox, float oy, float k)
		{
			g.SmoothingMode = SmoothingMode.AntiAlias;
			g.TextRenderingHint = TextRenderingHint.AntiAlias;
			Dictionary<string, Font> fonts = new Dictionary<string, Font>();
			foreach (Op o in page.Ops)
			{
				using (SolidBrush b = new SolidBrush(o.Color))
				{
					if (o.Kind == 'R') g.FillRectangle(b, ox + o.X * k, oy + o.Y * k, o.W * k, o.H * k);
					else if (o.Kind == 'L') { using (Pen p = new Pen(o.Color, Math.Max(o.Size * k, 0.6f))) g.DrawLine(p, ox + o.X * k, oy + o.Y * k, ox + o.W * k, oy + o.H * k); }
					else
					{
						string key = o.Size + "|" + o.Bold;
						Font f;
						if (!fonts.TryGetValue(key, out f)) fonts[key] = f = new Font(Plat.Linux ? "Liberation Sans" : "Arial", o.Size * k, o.Bold ? FontStyle.Bold : FontStyle.Regular, Plat.Linux ? GraphicsUnit.Pixel : GraphicsUnit.World);
						g.DrawString(o.Text, f, b, ox + o.X * k, oy + (o.Y - o.Size * 0.905f) * k, StringFormat.GenericTypographic);
					}
				}
			}
			foreach (Font f in fonts.Values) f.Dispose();
		}
	}

	// Dialogue avec CUPS par ses commandes (lpstat, lp, lpadmin), toujours avec un délai maximum : rien ne peut figer la fenêtre.
	internal static class Cups
	{
		public class Result { public int Code; public string Out = "", Err = ""; }

		public class Printer { public string Name; public string State = ""; public bool Stopped; public bool Queue; }

		public static Result Exec(int ms, string exe, params string[] args)
		{
			Result r = new Result();
			try
			{
				ProcessStartInfo si = new ProcessStartInfo(exe, string.Join(" ", args.Select(a => "\"" + a.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"").ToArray()));
				si.UseShellExecute = false;
				si.RedirectStandardInput = si.RedirectStandardOutput = si.RedirectStandardError = true;
				si.EnvironmentVariables["LC_ALL"] = "C.UTF-8";
				using (Process p = Process.Start(si))
				{
					p.StandardInput.Close();
					Task<string> o = Task.Factory.StartNew(() => p.StandardOutput.ReadToEnd(), TaskCreationOptions.LongRunning);
					Task<string> e = Task.Factory.StartNew(() => p.StandardError.ReadToEnd(), TaskCreationOptions.LongRunning);
					if (!p.WaitForExit(ms))
					{
						try { p.Kill(); } catch { }
						r.Code = -2;
						r.Err = "pas de réponse après " + ms / 1000 + " s";
						return r;
					}
					Task.WaitAll(new Task[] { o, e }, 2000);
					r.Out = o.IsCompleted ? o.Result : "";
					r.Err = e.IsCompleted ? e.Result.Trim() : "";
					r.Code = p.ExitCode;
				}
			}
			catch (Exception ex) { r.Code = -1; r.Err = exe + " : " + ex.Message; }
			return r;
		}

		public static string Default()
		{
			Match m = Regex.Match(Exec(5000, "lpstat", "-d").Out, @"destination: (\S+)");
			return m.Success ? m.Groups[1].Value : "";
		}

		public static List<Printer> List()
		{
			Dictionary<string, Printer> d = new Dictionary<string, Printer>();
			Printer cur = null;
			foreach (string l in Exec(8000, "lpstat", "-p").Out.Split('\n'))
			{
				Match m = Regex.Match(l, @"^printer (\S+) (.*)");
				if (m.Success)
				{
					cur = new Printer { Name = m.Groups[1].Value, Queue = true };
					string t = m.Groups[2].Value;
					cur.Stopped = t.StartsWith("disabled");
					cur.State = cur.Stopped ? "en pause" : t.Contains("now printing") ? "impression en cours" : "prête";
					d[cur.Name] = cur;
				}
				else if (cur != null && l.Trim().Length > 0 && !l.Contains("reason unknown")) cur.State += " (" + l.Trim() + ")";
			}
			// Imprimantes annoncées sur le réseau, sans file permanente.
			foreach (string l in Exec(8000, "lpstat", "-e").Out.Split('\n'))
			{
				string n = l.Trim();
				if (n.Length > 0 && !d.ContainsKey(n)) d[n] = new Printer { Name = n, State = "détectée sur le réseau" };
			}
			return d.Values.OrderBy(p => p.Name).ToList();
		}

		public static bool Pending(string printer, string job)
		{
			return Regex.IsMatch(Exec(5000, "lpstat", "-o", printer).Out, "(?m)^" + Regex.Escape(job) + @"\s");
		}

		// Essai direct, puis avec la fenêtre de mot de passe du système si les droits manquent.
		private static Result Admin(int ms, string exe, params string[] args)
		{
			Result r = Exec(ms, exe, args);
			if (r.Code != 0 && Regex.IsMatch(r.Err, "(?i)forbidden|unauthorized|password|not permitted|permission")) r = Exec(120000, "pkexec", new[] { exe }.Concat(args).ToArray());
			return r;
		}

		public static string Unblock(string name)
		{
			Exec(8000, "cancel", "-a", name);
			Result a = Admin(8000, "cupsenable", name);
			Result b = Admin(8000, "cupsaccept", name);
			return a.Code != 0 ? a.Err : b.Code != 0 ? b.Err : null;
		}

		public static string AddNetwork(string ip, out string name)
		{
			name = "Imprimante_" + ip.Replace('.', '_');
			string err = "", n = name;
			bool existed = List().Any(p => p.Name == n);
			foreach (string path in new[] { "ipp/print", "ipp/printer" })
			{
				Result r = Admin(30000, "lpadmin", "-p", name, "-D", "Imprimante réseau " + ip, "-E", "-v", "ipp://" + ip + ":631/" + path, "-m", "everywhere");
				if (r.Code == 0) return null;
				if (err.Length == 0) err = r.Err;
			}
			// CUPS garde une file inutilisable après un ajout raté : on la retire.
			if (!existed) Admin(8000, "lpadmin", "-x", name);
			return err.Length > 0 ? err : "réponse inattendue de l'imprimante";
		}
	}

	internal class PrintForm : Form
	{
		private readonly List<PrintPageOps> pages;
		private readonly List<Device> devices;
		private readonly ComboBox cb = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Width = Sc(400) };
		private readonly NumericUpDown copies = new NumericUpDown { Minimum = 1, Maximum = 20, Value = 1, Width = Sc(52) };
		private readonly Label status = new Label { AutoSize = false, TextAlign = ContentAlignment.MiddleLeft };
		private readonly Label pageLbl = new Label { AutoSize = true };
		private readonly Button bPrint, bRefresh, bPdf, bUnblock, bAdd, bPrev, bNext;
		private readonly PreviewBox box = new PreviewBox { Dock = DockStyle.Fill };
		private List<Cups.Printer> printers = new List<Cups.Printer>();
		private int page;
		private bool busy;

		private class PreviewBox : Panel
		{
			public PreviewBox() { DoubleBuffered = true; ResizeRedraw = true; BackColor = Color.FromArgb(120, 128, 138); }
		}

		private static readonly float ds = Dpi();

		private static float Dpi()
		{
			try { using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) return Math.Max(1f, g.DpiX / 96f); } catch { return 1f; }
		}

		public static int Sc(int v) { return (int)Math.Round(v * ds); }

		private static string PrefFile { get { return Path.Combine(Store.Dir, "imprimante.txt"); } }

		public PrintForm(List<PrintPageOps> p, List<Device> devs)
		{
			pages = p;
			devices = devs;
			Text = "Impression du scan";
			Font = new Font(Plat.Ui, 9.5f);
			ClientSize = new Size(Math.Min(Sc(1120), Screen.PrimaryScreen.WorkingArea.Width - 40), Math.Min(Sc(780), Screen.PrimaryScreen.WorkingArea.Height - 60));
			MinimumSize = new Size(Sc(900), Sc(500));
			AutoScaleMode = AutoScaleMode.None;
			StartPosition = FormStartPosition.CenterParent;
			BackColor = Color.White;
			bPrint = Btn("Imprimer"); bRefresh = Btn("Actualiser"); bPdf = Btn("Enregistrer en PDF"); bUnblock = Btn("Débloquer"); bAdd = Btn("Ajouter une imprimante réseau"); bPrev = Btn("<"); bNext = Btn(">");
			bPrint.BackColor = Color.FromArgb(47, 93, 138);
			bPrint.ForeColor = Color.White;
			Panel top = new Panel { Dock = DockStyle.Top, Height = Sc(126) };
			Label l1 = new Label { Text = "Imprimante", AutoSize = true }, l2 = new Label { Text = "Copies", AutoSize = true };
			Row(Sc(14), l1, cb, bRefresh, l2, copies, bPrint);
			Row(Sc(54), bPdf, bUnblock, bAdd, bPrev, pageLbl, bNext);
			status.SetBounds(Sc(14), Sc(94), ClientSize.Width - Sc(28), Sc(26));
			status.Anchor = AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top;
			top.Width = ClientSize.Width;
			top.Controls.AddRange(new Control[] { l1, cb, bRefresh, l2, copies, bPrint, bPdf, bUnblock, bAdd, bPrev, pageLbl, bNext, status });
			Controls.Add(box);
			Controls.Add(top);
			bUnblock.Visible = bAdd.Visible = Plat.Linux;
			box.Paint += (s, e) =>
			{
				float k = Math.Min((box.Width - 30) / Report.PW, (box.Height - 30) / Report.PH);
				if (k <= 0) return;
				float x = (box.Width - Report.PW * k) / 2, y = (box.Height - Report.PH * k) / 2;
				e.Graphics.FillRectangle(Brushes.White, x, y, Report.PW * k, Report.PH * k);
				Report.Paint(e.Graphics, pages[page], x, y, k);
			};
			bPrev.Click += (s, e) => Go(page - 1);
			bNext.Click += (s, e) => Go(page + 1);
			bRefresh.Click += (s, e) => Reload(null);
			bPrint.Click += (s, e) => Print();
			bPdf.Click += (s, e) => SavePdf();
			bUnblock.Click += (s, e) => Unblock();
			bAdd.Click += (s, e) => AddPrinter();
			cb.SelectedIndexChanged += (s, e) => ShowState();
			Go(0);
			Load += (s, e) => Reload(null);
		}

		private Button Btn(string t)
		{
			Button b = new Button { Text = t, AutoSize = true, FlatStyle = FlatStyle.Flat, Padding = new Padding(Sc(8), Sc(2), Sc(8), Sc(2)), MinimumSize = new Size(0, Sc(30)), BackColor = Color.White };
			b.FlatAppearance.BorderColor = Color.FromArgb(184, 193, 204);
			return b;
		}

		private void Row(int y, params Control[] cs)
		{
			int x = Sc(14);
			foreach (Control c in cs)
			{
				if (c == bPrev) x += Sc(40);
				if (c == pageLbl) pageLbl.Text = "Page 00 / 00";
				Size z = c is Button || c is Label ? c.PreferredSize : c.Size;
				c.Location = new Point(x, y + (c is Button ? 0 : c is Label ? Sc(6) : Sc(3)));
				x += z.Width + Sc(c is Button ? 18 : 10);
			}
		}

		private void Go(int n)
		{
			page = Math.Max(0, Math.Min(pages.Count - 1, n));
			pageLbl.Text = "Page " + (page + 1) + " / " + pages.Count;
			bPrev.Enabled = page > 0;
			bNext.Enabled = page < pages.Count - 1;
			box.Invalidate();
		}

		private void Say(string t, bool bad)
		{
			status.Text = t;
			status.ForeColor = bad ? Color.FromArgb(169, 40, 40) : Color.FromArgb(55, 65, 81);
		}

		private void Work(string msg, Func<Action> job)
		{
			if (busy) return;
			busy = true;
			Say(msg, false);
			bPrint.Enabled = bRefresh.Enabled = bUnblock.Enabled = bAdd.Enabled = false;
			Task.Factory.StartNew(() =>
			{
				Action after;
				try { after = job(); }
				catch (Exception ex) { string m = ex.Message; after = () => Say(m, true); }
				Later(() => { busy = false; bRefresh.Enabled = bAdd.Enabled = true; bPrint.Enabled = bUnblock.Enabled = cb.SelectedIndex >= 0; after(); });
			}, TaskCreationOptions.LongRunning);
		}

		private void Later(Action a)
		{
			try { if (!IsDisposed && IsHandleCreated) BeginInvoke(a); } catch { }
		}

		private Cups.Printer Current { get { return cb.SelectedIndex >= 0 && cb.SelectedIndex < printers.Count ? printers[cb.SelectedIndex] : null; } }

		private void ShowState()
		{
			Cups.Printer p = Current;
			if (p == null || busy) return;
			Say("État : " + p.State + (p.Stopped ? "  —  cliquez sur « Débloquer »." : ""), p.Stopped);
		}

		private void Reload(string want)
		{
			Work("Recherche des imprimantes…", () =>
			{
				List<Cups.Printer> l = Find();
				string def = "";
				if (Plat.Linux) def = Cups.Default();
				return () => Fill(l, want, def);
			});
		}

		private static List<Cups.Printer> Find()
		{
			if (Plat.Linux) return Cups.List();
			return PrinterSettings.InstalledPrinters.Cast<string>().Select(n => new Cups.Printer { Name = n, State = "prête", Queue = true }).ToList();
		}

		private void Fill(List<Cups.Printer> l, string want, string def)
		{
			string saved = "";
			try { saved = File.ReadAllText(PrefFile).Trim(); } catch { }
			string cur = Current == null ? "" : Current.Name;
			printers = l;
			cb.Items.Clear();
			foreach (Cups.Printer p in l) cb.Items.Add(p.Name.Replace('_', ' '));
			bPrint.Enabled = bUnblock.Enabled = l.Count > 0;
			if (l.Count == 0)
			{
				Say("Aucune imprimante déclarée sur ce PC. Cliquez sur « Ajouter une imprimante réseau », ou enregistrez en PDF.", true);
				return;
			}
			int i = -1;
			foreach (string n in new[] { want, cur, saved, def }) if (i < 0 && !string.IsNullOrEmpty(n)) i = l.FindIndex(p => p.Name == n);
			cb.SelectedIndex = Math.Max(i, 0);
			ShowState();
		}

		private void Print()
		{
			Cups.Printer p = Current;
			if (p == null) return;
			try { File.WriteAllText(PrefFile, p.Name); } catch { }
			int n = (int)copies.Value;
			if (!Plat.Linux) { PrintWindows(p.Name, n); return; }
			Work("Envoi à l'imprimante…", () =>
			{
				string f = Path.Combine(Path.GetTempPath(), "scan-reseau-" + Guid.NewGuid().ToString("N") + ".pdf");
				Cups.Result r;
				try
				{
					File.WriteAllBytes(f, Report.ToPdf(pages, false));
					r = Cups.Exec(25000, "lp", "-d", p.Name, "-n", n.ToString(), "-t", "Scan réseau", "-o", "media=A4", "--", f);
				}
				finally { try { File.Delete(f); } catch { } }
				if (r.Code != 0)
				{
					string err = r.Err;
					return () => Say("Impression refusée : " + err + "  —  essayez « Actualiser » ou « Débloquer ».", true);
				}
				string job = Regex.Match(r.Out, @"request id is (\S+)").Groups[1].Value;
				for (int i = 0; i < 30; i++)
				{
					System.Threading.Thread.Sleep(1500);
					if (!Cups.Pending(p.Name, job)) return () => Say("Document transmis à l'imprimante (" + pages.Count + " page(s)).", false);
					Cups.Printer now = Cups.List().FirstOrDefault(x => x.Name == p.Name);
					if (now != null && now.Stopped) return () => Say("L'imprimante s'est mise " + now.State + "  —  cliquez sur « Débloquer », puis réimprimez.", true);
				}
				return () => Say("Le document attend toujours dans la file. Vérifiez que l'imprimante est allumée et a du papier, sinon « Débloquer ».", true);
			});
		}

		private void PrintWindows(string name, int n)
		{
			try
			{
				SendWindows(pages, name, n, null);
				Say("Document transmis à l'imprimante (" + pages.Count + " page(s)).", false);
			}
			catch (Exception ex) { Say("Impression impossible : " + ex.Message, true); }
		}

		public static void SendWindows(List<PrintPageOps> pages, string printer, int n, string file)
		{
			using (PrintDocument d = new PrintDocument { DocumentName = "Scan réseau" })
			{
				d.PrinterSettings.PrinterName = printer;
				d.PrinterSettings.Copies = (short)n;
				if (file != null) { d.PrinterSettings.PrintToFile = true; d.PrinterSettings.PrintFileName = file; }
				foreach (PaperSize z in d.PrinterSettings.PaperSizes) if (z.Kind == PaperKind.A4) { d.DefaultPageSettings.PaperSize = z; break; }
				d.DefaultPageSettings.Landscape = true;
				int i = 0;
				d.PrintPage += (s, e) =>
				{
					Report.Paint(e.Graphics, pages[i], -e.PageSettings.HardMarginX, -e.PageSettings.HardMarginY, 100f / 72f);
					e.HasMorePages = ++i < pages.Count;
				};
				d.Print();
			}
		}

		private void SavePdf()
		{
			using (SaveFileDialog s = new SaveFileDialog { Filter = "Document PDF (*.pdf)|*.pdf", FileName = "scan-reseau-" + DateTime.Now.ToString("yyyyMMdd-HHmm") + ".pdf" })
			{
				if (s.ShowDialog(this) != DialogResult.OK) return;
				try
				{
					File.WriteAllBytes(s.FileName, Report.ToPdf(pages, true));
					Say("Enregistré : " + s.FileName, false);
					Plat.Open(s.FileName);
				}
				catch (Exception ex) { Say("Enregistrement impossible : " + ex.Message, true); }
			}
		}

		private void Unblock()
		{
			Cups.Printer p = Current;
			if (p == null) return;
			if (MessageBox.Show(this, "Les documents en attente sur « " + p.Name.Replace('_', ' ') + " » seront annulés et l'imprimante remise en service.\n\nContinuer ?", "Débloquer l'imprimante", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
			Work("Déblocage…", () =>
			{
				string err = Cups.Unblock(p.Name);
				List<Cups.Printer> l = Cups.List();
				return () => { Fill(l, p.Name, ""); if (err != null) Say("Déblocage incomplet : " + err, true); else Say("File vidée, imprimante remise en service.", false); };
			});
		}

		private void AddPrinter()
		{
			Device d = devices.FirstOrDefault(x => !x.Absent && x.PortList.Contains(631) && x.Type.StartsWith("Imprimante"));
			string ip = MainForm.Prompt(this, "Ajouter une imprimante réseau", "Adresse IP de l'imprimante :", d == null ? "" : d.Ip);
			if (string.IsNullOrEmpty(ip)) return;
			System.Net.IPAddress a;
			if (!Regex.IsMatch(ip, @"^\d+\.\d+\.\d+\.\d+$") || !System.Net.IPAddress.TryParse(ip, out a)) { Say("Adresse IP invalide : " + ip, true); return; }
			Work("Ajout de l'imprimante " + ip + "…", () =>
			{
				string name;
				string err = Cups.AddNetwork(ip, out name);
				List<Cups.Printer> l = Cups.List();
				return () => { Fill(l, err == null ? name : null, ""); if (err != null) Say("Ajout impossible : " + err, true); else Say("Imprimante ajoutée. Elle restera dans la liste.", false); };
			});
		}
	}
}
