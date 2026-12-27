using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Printing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: RuntimeCompatibility(WrapNonExceptionThrows = true)]
[assembly: AssemblyTitle("Scanner Réseau Total")]
[assembly: AssemblyProduct("Scanner Réseau Total")]
[assembly: AssemblyDescription("Inventaire des appareils du réseau")]
[assembly: AssemblyVersion("2.0.0.0")]
namespace ScannerReseau
{
	public class Device
	{
		public string Ip = "";

		public string Mac = "";

		public string Vendor = "";

		public string Name = "";

		public string Type = "";

		public string Ports = "";

		public string Status = "";

		public string Changes = "";

		public int[] PortList = new int[0];

		public bool Absent;

		public string Key => (Mac.Length <= 0) ? Ip : Mac;

		public uint IpNum => Util.IpToNum(Ip);

		public Device Clone()
		{
			return (Device)MemberwiseClone();
		}
	}
	public class Cidr
	{
		public uint Base;

		public uint Mask;

		public Cidr(uint ip, int prefix)
		{
			Mask = ((prefix != 0) ? ((uint)(-1 << 32 - prefix)) : 0u);
			Base = ip & Mask;
		}

		public bool Contains(uint ip)
		{
			return (ip & Mask) == Base;
		}
	}
	public static class Util
	{
		public static readonly Dictionary<int, string> Services = new Dictionary<int, string>
		{
			{ 21, "FTP" },
			{ 22, "SSH" },
			{ 23, "Telnet" },
			{ 25, "SMTP" },
			{ 53, "DNS" },
			{ 80, "HTTP" },
			{ 110, "POP3" },
			{ 111, "RPC" },
			{ 135, "MSRPC" },
			{ 139, "NetBIOS" },
			{ 143, "IMAP" },
			{ 389, "LDAP" },
			{ 443, "HTTPS" },
			{ 445, "SMB" },
			{ 515, "LPD" },
			{ 548, "AFP" },
			{ 554, "RTSP" },
			{ 631, "IPP" },
			{ 993, "IMAPS" },
			{ 1433, "MSSQL" },
			{ 1883, "MQTT" },
			{ 3306, "MySQL" },
			{ 3389, "RDP" },
			{ 5000, "Synology/UPnP" },
			{ 5001, "Synology HTTPS" },
			{ 5353, "mDNS" },
			{ 5432, "PostgreSQL" },
			{ 5900, "VNC" },
			{ 8000, "HTTP-alt" },
			{ 8080, "HTTP-proxy" },
			{ 8123, "Home Assistant" },
			{ 8443, "HTTPS-alt" },
			{ 8554, "RTSP-alt" },
			{ 9090, "Web-alt" },
			{ 9100, "Imprimante RAW" },
			{ 32400, "Plex" },
			{ 62078, "iPhone sync" }
		};

		public static readonly HashSet<int> Risky = new HashSet<int> { 21, 23, 111, 135, 139, 445, 1433, 3306, 3389, 5900 };

		public static int[] PortsFor(int mode)
		{
			if (mode == 0)
			{
				return new int[13]
				{
					22, 23, 53, 80, 139, 443, 445, 554, 631, 3389,
					5900, 8080, 9100
				};
			}
			SortedSet<int> sortedSet = new SortedSet<int>(Services.Keys);
			if (mode == 2)
			{
				for (int i = 1; i <= 1024; i++)
				{
					sortedSet.Add(i);
				}
			}
			return sortedSet.ToArray();
		}

		public static string FmtPorts(IEnumerable<int> ports)
		{
			return string.Join(", ", ports.Select((int p) => (!Services.ContainsKey(p)) ? p.ToString() : (p + " (" + Services[p] + ")")).ToArray());
		}

		public static int[] ParsePortList(string s)
		{
			List<int> list = new List<int>();
			foreach (Match item in Regex.Matches(s ?? "", "(?:^|, )(\\d+)"))
			{
				list.Add(int.Parse(item.Groups[1].Value));
			}
			return list.ToArray();
		}

		public static uint IpToNum(string ip)
		{
			IPAddress address;
			if (!IPAddress.TryParse(ip, out address) || address.AddressFamily != AddressFamily.InterNetwork)
			{
				return 0u;
			}
			byte[] addressBytes = address.GetAddressBytes();
			return (uint)((addressBytes[0] << 24) | (addressBytes[1] << 16) | (addressBytes[2] << 8) | addressBytes[3]);
		}

		public static string NumToIp(uint n)
		{
			return $"{n >> 24}.{(n >> 16) & 0xFFu}.{(n >> 8) & 0xFFu}.{n & 0xFFu}";
		}

		public static string ParseTargets(string text, out List<string> ips, out List<Cidr> nets)
		{
			ips = new List<string>();
			nets = new List<Cidr>();
			HashSet<string> hashSet = new HashSet<string>();
			string[] array = Regex.Split((text ?? "").Trim(), "[,;\\s]+");
			foreach (string text2 in array)
			{
				if (text2.Length == 0)
				{
					continue;
				}
				Match match = Regex.Match(text2, "^(\\d+\\.\\d+\\.\\d+\\.)(\\d+)-(\\d+)$");
				if (match.Success)
				{
					int num = int.Parse(match.Groups[2].Value);
					int num2 = int.Parse(match.Groups[3].Value);
					IPAddress address;
					if (num > num2 || num2 > 255 || !IPAddress.TryParse(match.Groups[1].Value + "1", out address))
					{
						return "Plage invalide : " + text2;
					}
					for (int j = num; j <= num2; j++)
					{
						string item = match.Groups[1].Value + j;
						if (hashSet.Add(item))
						{
							ips.Add(item);
						}
					}
					nets.Add(new Cidr(IpToNum(match.Groups[1].Value + "0"), 24));
					continue;
				}
				string text3 = text2;
				int result = 32;
				int num3 = text2.IndexOf('/');
				if (num3 >= 0)
				{
					text3 = text2.Substring(0, num3);
					if (!int.TryParse(text2.Substring(num3 + 1), out result) || result < 0 || result > 32)
					{
						return "Adresse invalide : " + text2;
					}
				}
				IPAddress address2;
				if (!IPAddress.TryParse(text3, out address2) || address2.AddressFamily != AddressFamily.InterNetwork || text3.Split(new char[1] { '.' }).Length != 4)
				{
					return "Adresse invalide : " + text2;
				}
				if (32 - result > 10)
				{
					return "Réseau trop grand : " + text2 + " (maximum /22)";
				}
				Cidr cidr = new Cidr(IpToNum(text3), result);
				nets.Add(cidr);
				uint num4 = (uint)(1 << 32 - result);
				if (result >= 31)
				{
					for (uint num5 = 0u; num5 < num4; num5++)
					{
						string item2 = NumToIp(cidr.Base + num5);
						if (hashSet.Add(item2))
						{
							ips.Add(item2);
						}
					}
					continue;
				}
				for (uint num6 = 1u; num6 < num4 - 1; num6++)
				{
					string item3 = NumToIp(cidr.Base + num6);
					if (hashSet.Add(item3))
					{
						ips.Add(item3);
					}
				}
			}
			if (ips.Count == 0)
			{
				return "Aucun réseau indiqué.";
			}
			if (ips.Count > 1024)
			{
				return "Trop d'adresses (maximum 1024 au total).";
			}
			return null;
		}
	}
	public class LocalNet
	{
		public string Name;

		public string Ip;

		public string Cidr;

		public string Mac;
	}
	public static class Sys
	{
		private static Dictionary<string, string> oui;

		private static readonly object ouiLock = new object();

		private static bool Skip(NetworkInterface ni)
		{
			string text = (ni.Name + " " + ni.Description).ToLowerInvariant();
			string[] array = new string[10] { "vethernet", "virtualbox", "vmware", "docker", "veth", "virbr", "loopback", "wsl", "tailscale", "pseudo" };
			foreach (string value in array)
			{
				if (text.Contains(value))
				{
					return true;
				}
			}
			return ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback;
		}

		public static List<LocalNet> LocalNets()
		{
			List<LocalNet> list = new List<LocalNet>();
			try
			{
				NetworkInterface[] allNetworkInterfaces = NetworkInterface.GetAllNetworkInterfaces();
				foreach (NetworkInterface networkInterface in allNetworkInterfaces)
				{
					if (Skip(networkInterface))
					{
						continue;
					}
					foreach (UnicastIPAddressInformation unicastAddress in networkInterface.GetIPProperties().UnicastAddresses)
					{
						if (unicastAddress.Address.AddressFamily != AddressFamily.InterNetwork)
						{
							continue;
						}
						string text = unicastAddress.Address.ToString();
						if (!text.StartsWith("169.254."))
						{
							int prefixLength = unicastAddress.PrefixLength;
							if (prefixLength > 0 && prefixLength < 32)
							{
								Cidr cidr = new Cidr(Util.IpToNum(text), prefixLength);
								list.Add(new LocalNet
								{
									Name = networkInterface.Name,
									Ip = text,
									Cidr = Util.NumToIp(cidr.Base) + "/" + prefixLength,
									Mac = MacOf(networkInterface)
								});
							}
						}
					}
				}
			}
			catch
			{
			}
			return list;
		}

		private static string MacOf(NetworkInterface ni)
		{
			byte[] addressBytes = ni.GetPhysicalAddress().GetAddressBytes();
			return (addressBytes.Length != 6) ? "" : string.Join(":", addressBytes.Select((byte x) => x.ToString("X2")).ToArray());
		}

		public static string DefaultGateway()
		{
			try
			{
				NetworkInterface[] allNetworkInterfaces = NetworkInterface.GetAllNetworkInterfaces();
				foreach (NetworkInterface networkInterface in allNetworkInterfaces)
				{
					if (networkInterface.OperationalStatus != OperationalStatus.Up)
					{
						continue;
					}
					foreach (GatewayIPAddressInformation gatewayAddress in networkInterface.GetIPProperties().GatewayAddresses)
					{
						if (gatewayAddress.Address.AddressFamily == AddressFamily.InterNetwork && gatewayAddress.Address.ToString() != "0.0.0.0")
						{
							return gatewayAddress.Address.ToString();
						}
					}
				}
			}
			catch
			{
			}
			return "";
		}

		public static Dictionary<string, string> ReadArp()
		{
			Dictionary<string, string> dictionary = new Dictionary<string, string>();
			try
			{
				if (File.Exists("/proc/net/arp"))
				{
					foreach (string item in File.ReadAllLines("/proc/net/arp").Skip(1))
					{
						string[] array = item.Split(new char[1] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
						if (array.Length >= 4 && array[2] != "0x0" && array[3] != "00:00:00:00:00:00")
						{
							dictionary[array[0]] = array[3].ToUpperInvariant();
						}
					}
					return dictionary;
				}
				ProcessStartInfo processStartInfo = new ProcessStartInfo("arp", "-a");
				processStartInfo.UseShellExecute = false;
				processStartInfo.CreateNoWindow = true;
				processStartInfo.RedirectStandardOutput = true;
				ProcessStartInfo startInfo = processStartInfo;
				using (Process process = Process.Start(startInfo))
				{
					string input = process.StandardOutput.ReadToEnd();
					process.WaitForExit(5000);
					foreach (Match item2 in Regex.Matches(input, "(?im)^\\s*(\\d+\\.\\d+\\.\\d+\\.\\d+)\\s+([0-9a-f]{2}(?:-[0-9a-f]{2}){5})\\s"))
					{
						string text = item2.Groups[2].Value.Replace('-', ':').ToUpperInvariant();
						if (!(text == "FF:FF:FF:FF:FF:FF") && !text.StartsWith("01:00:5E"))
						{
							dictionary[item2.Groups[1].Value] = text;
						}
					}
				}
			}
			catch
			{
			}
			return dictionary;
		}

		public static string VendorOf(string mac)
		{
			if (string.IsNullOrEmpty(mac))
			{
				return "";
			}
			string text = mac.Replace(":", "").ToUpperInvariant();
			if (text.Length < 6)
			{
				return "";
			}
			text = text.Substring(0, 6);
			int result;
			if (int.TryParse(text.Substring(0, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out result) && ((uint)result & 2u) != 0)
			{
				return "(MAC aléatoire / privée)";
			}
			lock (ouiLock)
			{
				if (oui == null)
				{
					oui = new Dictionary<string, string>();
					try
					{
						using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("oui.txt"))
						{
							using (StreamReader streamReader = new StreamReader(stream, Encoding.UTF8))
							{
								string text2;
								while ((text2 = streamReader.ReadLine()) != null)
								{
									int num = text2.IndexOf('\t');
									if (num == 6)
									{
										oui[text2.Substring(0, 6)] = text2.Substring(7).Trim();
									}
								}
							}
						}
					}
					catch
					{
					}
				}
				string value;
				return (!oui.TryGetValue(text, out value)) ? "Inconnu" : value;
			}
		}

		public static string GuessType(string vendor, string name, int[] ports, bool isGw, bool isSelf)
		{
			string v = (vendor ?? "").ToLowerInvariant();
			string h = (name ?? "").ToLowerInvariant();
			HashSet<int> hashSet = new HashSet<int>(ports);
			Func<string[], bool> func = (string[] words) => words.Any((string w) => v.Contains(w) || h.Contains(w));
			if (isSelf)
			{
				return "Cet ordinateur";
			}
			if (isGw)
			{
				return "Routeur / Box internet";
			}
			if (hashSet.Contains(8123) || h.Contains("homeassistant") || h.Contains("home-assistant"))
			{
				return "Home Assistant";
			}
			if (func(new string[1] { "raspberry" }))
			{
				return "Raspberry Pi";
			}
			if (func(new string[4] { "synology", "qnap", "western digital", "buffalo" }) || hashSet.Contains(5000) || hashSet.Contains(5001))
			{
				return "NAS (stockage)";
			}
			if (func(new string[9] { "hikvision", "dahua", "axis comm", "reolink", "foscam", "amcrest", "uniview", "tapo", "wyze" }) || hashSet.Contains(554) || hashSet.Contains(8554))
			{
				return "Caméra IP";
			}
			if (hashSet.Contains(9100) || hashSet.Contains(631) || hashSet.Contains(515) || func(new string[14]
			{
				"sharp", "konica", "minolta", "toshiba tec", "oki ", "canon", "epson", "brother", "xerox", "lexmark",
				"kyocera", "ricoh", "samsung print", "hp inc"
			}))
			{
				return "Imprimante / photocopieur";
			}
			if (func(new string[5] { "vmware", "virtualbox", "qemu", "hyper-v", "xen" }))
			{
				return "Machine virtuelle";
			}
			if (func(new string[15]
			{
				"cisco", "ubiquiti", "tp-link", "tplink", "netgear", "d-link", "zyxel", "mikrotik", "aruba", "juniper",
				"ruckus", "huawei tech", "avm", "freebox", "sagem"
			}))
			{
				return "Équipement réseau (switch / borne Wi-Fi)";
			}
			if (func(new string[13]
			{
				"espressif", "tuya", "shelly", "sonoff", "tasmota", "xiaomi", "yeelight", "philips lighting", "signify", "ikea",
				"nest", "ring", "amazon"
			}))
			{
				return "Objet connecté (domotique)";
			}
			if (func(new string[13]
			{
				"sonos", "roku", "chromecast", "google", "samsung electro", "lg elec", "sony", "nintendo", "playstation", "xbox",
				"vizio", "tcl", "bose"
			}))
			{
				return "Multimédia / TV / console";
			}
			if (func(new string[6] { "apple", "oneplus", "oppo", "vivo", "realme", "motorola" }) || hashSet.Contains(62078) || v.Contains("aléatoire"))
			{
				return "Smartphone / tablette";
			}
			if (hashSet.Contains(3389) || hashSet.Contains(445) || hashSet.Contains(135) || hashSet.Contains(139) || func(new string[2] { "microsoft", "windows" }))
			{
				return "PC Windows / partage SMB";
			}
			if (hashSet.Contains(22) && (hashSet.Contains(80) || hashSet.Contains(443) || hashSet.Contains(3306) || hashSet.Contains(5432)))
			{
				return "Serveur (Linux)";
			}
			if (hashSet.Contains(22))
			{
				return "Machine Linux (SSH)";
			}
			if (hashSet.Contains(80) || hashSet.Contains(443) || hashSet.Contains(8080))
			{
				return "Appareil avec interface web";
			}
			if (func(new string[12]
			{
				"intel", "dell", "lenovo", "asus", "hewlett", "hp ", "acer", "msi", "gigabyte", "realtek",
				"liteon", "azurewave"
			}))
			{
				return "Ordinateur";
			}
			return "Non identifié";
		}
	}
	public class Engine
	{
		public Action<int, int, string> OnProgress;

		public Action<Device> OnDevice;

		public string Error;

		private static readonly int[] PrinterPorts = { 515, 631, 9100 };

		private static bool PingHost(string ip)
		{
			try
			{
				using (Ping ping = new Ping())
				{
					PingReply pingReply = ping.Send(ip, 1000);
					return pingReply != null && pingReply.Status == IPStatus.Success;
				}
			}
			catch
			{
				return false;
			}
		}

		public static bool TcpOpen(string ip, int port, int ms)
		{
			IPAddress address;
			if (!IPAddress.TryParse(ip, out address))
			{
				return false;
			}
			using (Socket socket = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp))
			{
				try
				{
					socket.Blocking = false;
					try
					{
						socket.Connect(new IPEndPoint(address, port));
						return true;
					}
					catch (SocketException ex)
					{
						if (ex.SocketErrorCode != SocketError.WouldBlock && ex.SocketErrorCode != SocketError.InProgress)
						{
							return false;
						}
					}
					if (!socket.Poll(ms * 1000, SelectMode.SelectWrite))
					{
						return false;
					}
					if (socket.Poll(0, SelectMode.SelectError))
					{
						return false;
					}
					return (int)socket.GetSocketOption(SocketOptionLevel.Socket, SocketOptionName.Error) == 0;
				}
				catch
				{
					return false;
				}
			}
		}

		private static bool TcpAlive(string ip)
		{
			int[] array = new int[5] { 80, 443, 631, 22, 445 };
			foreach (int port in array)
			{
				if (TcpOpen(ip, port, 350))
				{
					return true;
				}
			}
			return false;
		}

		private static string ResolveName(string ip)
		{
			try
			{
				Task<string> task = Task.Factory.StartNew(delegate
				{
					try
					{
						return Dns.GetHostEntry(ip).HostName;
					}
					catch
					{
						return "";
					}
				});
				if (task.Wait(1500))
				{
					string result = task.Result;
					return (!(result == ip)) ? result : "";
				}
			}
			catch
			{
			}
			return "";
		}

		private static int[] ScanPorts(string ip, int[] ports, CancellationToken ct)
		{
			ConcurrentBag<int> bag = new ConcurrentBag<int>();
			try
			{
				Parallel.ForEach(ports.Where((int p) => !PrinterPorts.Contains(p)), new ParallelOptions
				{
					MaxDegreeOfParallelism = 40,
					CancellationToken = ct
				}, delegate(int p)
				{
					if (TcpOpen(ip, p, 500))
					{
						bag.Add(p);
					}
				});
			}
			catch (OperationCanceledException)
			{
			}
			// Ports d'impression testés un par un : plusieurs connexions simultanées peuvent occuper une imprimante.
			foreach (int p in ports.Where(PrinterPorts.Contains))
			{
				if (!ct.IsCancellationRequested && TcpOpen(ip, p, 500))
				{
					bag.Add(p);
				}
			}
			List<int> list = bag.ToList();
			list.Sort();
			return list.ToArray();
		}

		private void Report(int d, int t, string m)
		{
			if (OnProgress != null)
			{
				OnProgress(d, t, m);
			}
		}

		public void Run(string target, int[] ports, CancellationToken ct)
		{
			List<string> ips;
			List<Cidr> nets;
			string text = Util.ParseTargets(target, out ips, out nets);
			if (text != null)
			{
				Error = text;
				return;
			}
			int total = ips.Count;
			string gw = Sys.DefaultGateway();
			Dictionary<string, string> own = new Dictionary<string, string>();
			foreach (LocalNet item in Sys.LocalNets())
			{
				own[item.Ip] = item.Mac;
			}
			Func<string, bool> func = delegate(string ip)
			{
				uint u = Util.IpToNum(ip);
				return nets.Any((Cidr c) => c.Contains(u));
			};
			HashSet<string> alive = new HashSet<string>();
			int done = 0;
			object lk = new object();
			try
			{
				Parallel.ForEach(ips, new ParallelOptions
				{
					MaxDegreeOfParallelism = 96,
					CancellationToken = ct
				}, delegate(string ip)
				{
					bool flag2 = PingHost(ip) || TcpAlive(ip);
					int num2 = Interlocked.Increment(ref done);
					if (flag2)
					{
						lock (lk)
						{
							alive.Add(ip);
						}
					}
					if (num2 % 4 == 0 || num2 == total)
					{
						Report(num2, total * 2, $"Recherche des appareils… {num2}/{total}");
					}
				});
			}
			catch (OperationCanceledException)
			{
				Report(done, total * 2, "Scan arrêté.");
				return;
			}
			Dictionary<string, string> arp = Sys.ReadArp();
			foreach (string key in arp.Keys)
			{
				if (func(key))
				{
					alive.Add(key);
				}
			}
			foreach (string key2 in own.Keys)
			{
				if (func(key2))
				{
					alive.Add(key2);
				}
			}
			List<string> list = alive.OrderBy(Util.IpToNum).ToList();
			int n2 = list.Count;
			int cnt = 0;
			try
			{
				Parallel.ForEach(list, new ParallelOptions
				{
					MaxDegreeOfParallelism = 10,
					CancellationToken = ct
				}, delegate(string ip)
				{
					string value;
					bool flag = own.TryGetValue(ip, out value);
					if (!flag && !arp.TryGetValue(ip, out value))
					{
						value = "";
					}
					int[] array = ScanPorts(ip, ports, ct);
					string name = ResolveName(ip);
					string vendor = Sys.VendorOf(value);
					Device obj = new Device
					{
						Ip = ip,
						Mac = (value ?? ""),
						Vendor = vendor,
						Name = name,
						PortList = array,
						Ports = Util.FmtPorts(array),
						Type = Sys.GuessType(vendor, name, array, ip == gw, flag)
					};
					if (OnDevice != null)
					{
						OnDevice(obj);
					}
					int num = Interlocked.Increment(ref cnt);
					Report(total + (int)((double)total * (double)num / (double)Math.Max(n2, 1)), total * 2, $"Analyse des ports… {num}/{n2}");
				});
			}
			catch (OperationCanceledException)
			{
				Report(done, total * 2, "Scan arrêté.");
				return;
			}
			Report(total * 2, total * 2, $"Terminé — {n2} appareil(s) trouvé(s)");
		}
	}
	public static class Store
	{
		public class ScanInfo
		{
			public string File;

			public string Target;

			public DateTime Date;

			public int Count;
		}

		public static string Dir;

		public static List<KeyValuePair<string, string>> Favorites = new List<KeyValuePair<string, string>>();

		public static void Init(string dir)
		{
			Dir = dir;
			try
			{
				Directory.CreateDirectory(Path.Combine(Dir, "scans"));
			}
			catch
			{
			}
			Favorites = ReadPairs(Path.Combine(Dir, "reseaux.tsv"));
		}

		private static List<KeyValuePair<string, string>> ReadPairs(string f)
		{
			List<KeyValuePair<string, string>> list = new List<KeyValuePair<string, string>>();
			try
			{
				if (File.Exists(f))
				{
					string[] array = File.ReadAllLines(f, Encoding.UTF8);
					foreach (string text in array)
					{
						int num = text.IndexOf('\t');
						if (num > 0)
						{
							list.Add(new KeyValuePair<string, string>(text.Substring(0, num), text.Substring(num + 1)));
						}
					}
				}
			}
			catch
			{
			}
			return list;
		}

		private static void WritePairs(string f, IEnumerable<KeyValuePair<string, string>> pairs)
		{
			try
			{
				File.WriteAllLines(f, pairs.Select((KeyValuePair<string, string> p) => p.Key + "\t" + p.Value).ToArray(), new UTF8Encoding(false));
			}
			catch
			{
			}
		}

		public static void SaveFavorites()
		{
			WritePairs(Path.Combine(Dir, "reseaux.tsv"), Favorites);
		}

		public static void Save(string target, List<Device> devices)
		{
			try
			{
				string path = Path.Combine(Dir, "scans", "scan-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".tsv");
				List<string> list = new List<string>();
				list.Add("#\t" + target.Replace('\t', ' ') + "\t" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
				List<string> list2 = list;
				foreach (Device item in devices.Where((Device x) => !x.Absent))
				{
					list2.Add(string.Join("\t", item.Ip, item.Mac, item.Vendor, item.Name, item.Type, item.Ports));
				}
				File.WriteAllLines(path, list2.ToArray(), new UTF8Encoding(false));
				foreach (string item2 in (from x in Directory.GetFiles(Path.Combine(Dir, "scans"), "scan-*.tsv")
					orderby x descending
					select x).Skip(60))
				{
					try
					{
						File.Delete(item2);
					}
					catch
					{
					}
				}
			}
			catch
			{
			}
		}

		public static List<ScanInfo> List()
		{
			List<ScanInfo> list = new List<ScanInfo>();
			try
			{
				foreach (string item in from x in Directory.GetFiles(Path.Combine(Dir, "scans"), "scan-*.tsv")
					orderby x descending
					select x)
				{
					string[] array = File.ReadAllLines(item, Encoding.UTF8);
					if (array.Length != 0 && array[0].StartsWith("#\t"))
					{
						string[] array2 = array[0].Split(new char[1] { '\t' });
						DateTime result;
						DateTime.TryParse((array2.Length <= 2) ? "" : array2[2], CultureInfo.InvariantCulture, DateTimeStyles.None, out result);
						list.Add(new ScanInfo
						{
							File = item,
							Target = ((array2.Length <= 1) ? "" : array2[1]),
							Date = result,
							Count = array.Length - 1
						});
					}
				}
			}
			catch
			{
			}
			return list;
		}

		public static List<Device> Load(string file)
		{
			List<Device> list = new List<Device>();
			try
			{
				foreach (string item in File.ReadAllLines(file, Encoding.UTF8).Skip(1))
				{
					string[] array = item.Split(new char[1] { '\t' });
					if (array.Length >= 6)
					{
						Device device = new Device();
						device.Ip = array[0];
						device.Mac = array[1];
						device.Vendor = array[2];
						device.Name = array[3];
						device.Type = array[4];
						device.Ports = array[5];
						Device device2 = device;
						device2.PortList = Util.ParsePortList(device2.Ports);
						list.Add(device2);
					}
				}
			}
			catch
			{
			}
			return list;
		}

		private static string Norm(string t)
		{
			return Regex.Replace((t ?? "").Trim().ToLowerInvariant(), "\\s+", " ");
		}

		public static List<Device> Previous(string target)
		{
			foreach (ScanInfo item in List())
			{
				if (Norm(item.Target) == Norm(target))
				{
					return Load(item.File);
				}
			}
			return null;
		}
	}
	internal static class Plat
	{
		public static readonly bool Linux = Environment.OSVersion.Platform == PlatformID.Unix;

		public static readonly string Ui = ((!Linux) ? "Segoe UI" : Pick(new string[4] { "Ubuntu", "Noto Sans", "DejaVu Sans", "Liberation Sans" }, "Sans"));

		public static readonly string Mono = ((!Linux) ? "Consolas" : Pick(new string[4] { "Ubuntu Mono", "DejaVu Sans Mono", "Liberation Mono", "Noto Sans Mono" }, "Monospace"));

		private static string Pick(string[] names, string dflt)
		{
			try
			{
				foreach (string text in names)
				{
					FontFamily[] families = FontFamily.Families;
					foreach (FontFamily fontFamily in families)
					{
						if (string.Equals(fontFamily.Name, text, StringComparison.OrdinalIgnoreCase))
						{
							return text;
						}
					}
				}
			}
			catch
			{
			}
			return dflt;
		}

		private static bool Run(string exe, string args)
		{
			try
			{
				ProcessStartInfo processStartInfo = new ProcessStartInfo(exe, args);
				processStartInfo.UseShellExecute = false;
				Process.Start(processStartInfo);
				return true;
			}
			catch
			{
				return false;
			}
		}

		public static void Open(string url)
		{
			try
			{
				if (Linux)
				{
					Run("xdg-open", "\"" + url + "\"");
					return;
				}
				ProcessStartInfo processStartInfo = new ProcessStartInfo(url);
				processStartInfo.UseShellExecute = true;
				Process.Start(processStartInfo);
			}
			catch
			{
			}
		}

		public static void Term(string winCmd, string linuxCmd)
		{
			try
			{
				if (!Linux)
				{
					ProcessStartInfo processStartInfo = new ProcessStartInfo("cmd.exe", "/k " + winCmd);
					processStartInfo.UseShellExecute = true;
					Process.Start(processStartInfo);
					return;
				}
				string text = "-c '" + linuxCmd + "; echo; read -p \"Appuyez sur Entree pour fermer\" x'";
				if (!Run("x-terminal-emulator", "-e bash " + text) && !Run("gnome-terminal", "-- bash " + text) && !Run("xfce4-terminal", "-e \"bash " + text.Replace("\"", "\\\"") + "\"") && !Run("mate-terminal", "-e \"bash " + text.Replace("\"", "\\\"") + "\""))
				{
					Run("xterm", "-e bash " + text);
				}
			}
			catch
			{
			}
		}

		public static void Rdp(string ip)
		{
			if (!Linux)
			{
				try
				{
					ProcessStartInfo processStartInfo = new ProcessStartInfo("mstsc.exe", "/v:" + ip);
					processStartInfo.UseShellExecute = true;
					Process.Start(processStartInfo);
					return;
				}
				catch
				{
					return;
				}
			}
			if (!Run("remmina", "-c rdp://" + ip))
			{
				Run("xfreerdp", "/v:" + ip);
			}
		}
	}
	internal static class Program
	{
		[DllImport("user32.dll")]
		private static extern bool SetProcessDPIAware();

		[STAThread]
		private static void Main(string[] args)
		{
			try
			{
				if (Environment.OSVersion.Platform == PlatformID.Win32NT)
				{
					SetProcessDPIAware();
				}
			}
			catch
			{
			}
			Application.EnableVisualStyles();
			Application.SetCompatibleTextRenderingDefault(false);
			ThreadPool.SetMinThreads(512, 512);
			string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "ScannerReseau");
			Store.Init(dir);
			Application.Run(new MainForm(args));
		}
	}
	internal class MainForm : Form
	{
		private static readonly Color Ink = Color.FromArgb(31, 41, 55);

		private static readonly Color Mut = Color.FromArgb(107, 114, 128);

		private static readonly Color Line = Color.FromArgb(213, 219, 227);

		private static readonly Color RowGrey = Color.FromArgb(232, 236, 241);

		private static readonly Color RowLine = Color.FromArgb(120, 134, 150);

		private static readonly Color Head = Color.FromArgb(38, 56, 76);

		private static readonly Color Accent = Color.FromArgb(47, 93, 138);

		private static readonly Color Danger = Color.FromArgb(169, 68, 66);

		private static readonly Color Page = Color.FromArgb(243, 245, 248);

		private static readonly string[] Cols = new string[8] { "N°", "Adresse IP", "Adresse MAC", "Fabricant", "Nom d'hôte", "Type d'appareil", "Ports ouverts", "Statut" };

		private static readonly int[] Widths = new int[8] { 52, 125, 140, 200, 200, 230, 300, 95 };

		private static readonly Color[] Bar = new Color[8]
		{
			Color.FromArgb(75, 91, 109),
			Color.FromArgb(74, 123, 176),
			Color.FromArgb(132, 112, 176),
			Color.FromArgb(74, 153, 168),
			Color.FromArgb(93, 149, 119),
			Color.FromArgb(192, 138, 62),
			Color.FromArgb(184, 107, 107),
			Color.FromArgb(120, 130, 142)
		};

		private readonly Font fUi = new Font(Plat.Ui, 9.5f);

		private readonly Font fBold = new Font(Plat.Ui, 9.5f, FontStyle.Bold);

		private readonly Font fHead = new Font(Plat.Ui, 9.25f, FontStyle.Bold);

		private readonly Font fMono = new Font(Plat.Mono, 9.5f);

		private readonly Font fChip = new Font(Plat.Ui, 8.5f);

		private readonly Font fItalic = new Font(Plat.Ui, 9.5f, FontStyle.Italic);

		private ComboBox cbNet;

		private ComboBox cbMode;

		private TextBox tbFilter;

		private CheckBox chkAbsent;

		private Button btnGo;

		private Button btnStop;

		private Button btnCsv;

		private Button btnPrint;

		private Button btnHist;

		private Button btnFav;

		private ProgressBar pb;

		private Label lblStatus;

		private Label lblSummary;

		private DataGridView grid;

		private ContextMenuStrip ctx;

		private System.Windows.Forms.Timer uiTimer;

		private List<Device> all = new List<Device>();

		private List<Device> view = new List<Device>();

		private string currentTarget = "";

		private string viewInfo = "";

		private int sortCol = 1;

		private bool sortAsc = true;

		private bool dirty;

		private bool running;

		private bool viewingHistory;

		private int hoverRow = -1;

		private CancellationTokenSource cts;

		private float ds = 1f;

		public MainForm(string[] args)
		{
			MainForm mainForm = this;
			try
			{
				using (Graphics graphics = Graphics.FromHwnd(IntPtr.Zero))
				{
					ds = Math.Max(1f, graphics.DpiX / 96f);
				}
			}
			catch
			{
			}
			Text = "Scanner Réseau Total";
			Font = fUi;
			BackColor = Page;
			Rectangle ecran = Screen.PrimaryScreen.WorkingArea;
			base.ClientSize = new Size(Math.Min(Sc(1500), ecran.Width - 20), Math.Min(Sc(820), ecran.Height - 45));
			MinimumSize = new Size(Math.Min(Sc(1000), ecran.Width), Math.Min(Sc(560), ecran.Height));
			base.StartPosition = FormStartPosition.CenterScreen;
			try
			{
				base.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
			}
			catch
			{
			}
			BuildUi();
			base.Load += delegate
			{
				List<LocalNet> list = Sys.LocalNets();
				foreach (LocalNet item in list)
				{
					mainForm.cbNet.Items.Add(item.Cidr);
				}
				if (list.Count > 0)
				{
					mainForm.cbNet.Text = list[0].Cidr;
				}
				if (args.Contains("--demo"))
				{
					mainForm.Demo();
				}
				else
				{
					mainForm.UpdateSummary();
				}
				int num = Array.IndexOf(args, "--autoscan");
				if (num >= 0 && num + 1 < args.Length)
				{
					mainForm.cbNet.Text = args[num + 1];
					mainForm.BeginInvoke(new Action(mainForm.StartScan));
				}
				int num3 = Array.IndexOf(args, "--csv");
				if (num3 >= 0 && num3 + 1 < args.Length)
				{
					mainForm.LoadCsv(args[num3 + 1]);
				}
				int num4 = Array.IndexOf(args, "--essai-impression");
				if (num4 >= 0 && num4 + 2 < args.Length)
				{
					PrintForm.SendWindows(mainForm.BuildReport(), args[num4 + 1], 1, args[num4 + 2]);
					Environment.Exit(0);
				}
				if (args.Contains("--demo-print"))
				{
					mainForm.BeginInvoke(new Action(mainForm.DoPrint));
				}
				int num2 = Array.IndexOf(args, "--pdf");
				if (num2 >= 0 && num2 + 1 < args.Length)
				{
					File.WriteAllBytes(args[num2 + 1], Report.ToPdf(mainForm.BuildReport(), true));
					Environment.Exit(0);
				}
			};
		}

		private int Sc(int v)
		{
			return (int)Math.Round((float)v * ds);
		}

		private Button MakeBtn(string text, bool primary, bool danger)
		{
			Button button = new Button();
			button.Text = text;
			button.AutoSize = true;
			button.FlatStyle = FlatStyle.Flat;
			button.Padding = new Padding(Sc(10), Sc(3), Sc(10), Sc(3));
			button.Margin = Padding.Empty;
			button.Cursor = Cursors.Hand;
			button.Font = ((!primary) ? fUi : fBold);
			button.MinimumSize = new Size(0, Sc(32));
			Button button2 = button;
			button2.FlatAppearance.BorderColor = (primary ? Accent : ((!danger) ? Color.FromArgb(184, 193, 204) : Color.FromArgb(217, 170, 169)));
			button2.BackColor = ((!primary) ? Color.White : Accent);
			button2.ForeColor = (primary ? Color.White : ((!danger) ? Ink : Danger));
			button2.FlatAppearance.MouseOverBackColor = ((!primary) ? Color.FromArgb(238, 242, 246) : Color.FromArgb(36, 74, 112));
			return button2;
		}

		private void Ui(Action a)
		{
			try
			{
				if (!base.IsDisposed && base.IsHandleCreated)
				{
					BeginInvoke(a);
				}
			}
			catch
			{
			}
		}

		protected override void OnFormClosing(FormClosingEventArgs e)
		{
			try
			{
				if (cts != null)
				{
					cts.Cancel();
				}
			}
			catch
			{
			}
			base.OnFormClosing(e);
		}

		private void PlaceRow(int y, int gap, params Control[] cs)
		{
			int num = Sc(18);
			foreach (Control control in cs)
			{
				Size size = ((!(control is Label) && !(control is Button) && !(control is CheckBox)) ? control.Size : control.PreferredSize);
				int num2 = ((!(control is Label)) ? ((!(control is ComboBox) && !(control is TextBox)) ? ((control is CheckBox) ? Sc(6) : 0) : Sc(4)) : Sc(7));
				control.Location = new Point(num, y + num2);
				num += size.Width + gap + ((control.Tag is int) ? ((int)control.Tag) : 0);
			}
		}

		private void BuildUi()
		{
			Panel top = new Panel
			{
				Dock = DockStyle.Top,
				BackColor = Color.White,
				Height = Sc(180)
			};
			Panel panel = new Panel();
			panel.Dock = DockStyle.Top;
			panel.Height = 1;
			panel.BackColor = Line;
			Panel value = panel;
			Label label = new Label();
			label.Text = "Scanner Réseau Total";
			label.Font = new Font(Plat.Ui, 15f, FontStyle.Bold);
			label.AutoSize = true;
			label.ForeColor = Ink;
			Label label2 = label;
			label = new Label();
			label.Text = "Inventaire des appareils : adresses, type et ports ouverts";
			label.ForeColor = Mut;
			label.AutoSize = true;
			Label label3 = label;
			label2.Location = new Point(Sc(18), Sc(10));
			label3.Location = new Point(Sc(18) + label2.PreferredSize.Width + Sc(14), Sc(18));
			Func<string, Label> func = (string t) => new Label
			{
				Text = t,
				AutoSize = true,
				ForeColor = Mut
			};
			cbNet = new ComboBox
			{
				Width = Sc(360),
				DropDownStyle = ComboBoxStyle.DropDown
			};
			btnFav = MakeBtn("Réseaux favoris", false, false);
			btnFav.Tag = Sc(24);
			cbMode = new ComboBox
			{
				Width = Sc(250),
				DropDownStyle = ComboBoxStyle.DropDownList
			};
			cbMode.Items.AddRange(new object[3] { "Rapide (13 ports)", "Standard (environ 40 ports)", "Étendu (1 à 1024 et services)" });
			cbMode.SelectedIndex = 1;
			btnGo = MakeBtn("Lancer le scan", true, false);
			btnStop = MakeBtn("Arrêter", false, true);
			btnStop.Enabled = false;
			btnCsv = MakeBtn("Exporter CSV", false, false);
			btnPrint = MakeBtn("Imprimer", false, false);
			btnHist = MakeBtn("Historique", false, false);
			btnHist.Tag = Sc(24);
			tbFilter = new TextBox
			{
				Width = Sc(220)
			};
			tbFilter.Tag = Sc(10);
			chkAbsent = new CheckBox
			{
				Text = "Afficher les appareils absents",
				AutoSize = true,
				Checked = true,
				ForeColor = Ink
			};
			Label label4 = func("Réseau");
			Label label5 = func("Ports");
			Label label6 = func("Filtre");
			PlaceRow(Sc(46), Sc(8), label4, cbNet, btnFav, label5, cbMode);
			PlaceRow(Sc(88), Sc(8), btnGo, btnStop, btnCsv, btnPrint, btnHist, label6, tbFilter, chkAbsent);
			pb = new ProgressBar
			{
				Location = new Point(Sc(18), Sc(138)),
				Height = Sc(8),
				Anchor = (AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right),
				Style = ProgressBarStyle.Continuous
			};
			lblStatus = new Label
			{
				Location = new Point(Sc(18), Sc(154)),
				AutoSize = true,
				ForeColor = Mut,
				Text = "Prêt. Plusieurs réseaux peuvent être séparés par des virgules ; une adresse seule ou une plage (192.168.1.100-120) est acceptée."
			};
			top.Resize += delegate
			{
				pb.Width = top.ClientSize.Width - Sc(36);
			};
			top.Controls.AddRange(new Control[17]
			{
				label2, label3, label4, cbNet, btnFav, label5, cbMode, btnGo, btnStop, btnCsv,
				btnPrint, btnHist, label6, tbFilter, chkAbsent, pb, lblStatus
			});
			panel = new Panel();
			panel.Dock = DockStyle.Bottom;
			panel.Height = Sc(30);
			panel.BackColor = Page;
			Panel panel2 = panel;
			lblSummary = new Label
			{
				Dock = DockStyle.Fill,
				TextAlign = ContentAlignment.MiddleLeft,
				Padding = new Padding(Sc(18), 0, 0, 0),
				ForeColor = Ink
			};
			label = new Label();
			label.Dock = DockStyle.Right;
			label.AutoSize = false;
			label.Width = Sc(520);
			label.TextAlign = ContentAlignment.MiddleRight;
			label.Padding = new Padding(0, 0, Sc(18), 0);
			label.ForeColor = Mut;
			label.Text = "Ports en rouge : services sensibles (Telnet, FTP, SMB, RDP, VNC…)";
			Label value2 = label;
			panel2.Controls.Add(lblSummary);
			panel2.Controls.Add(value2);
			BuildGrid();
			panel = new Panel();
			panel.Dock = DockStyle.Fill;
			panel.Padding = new Padding(Sc(18), Sc(14), Sc(18), Sc(4));
			panel.BackColor = Page;
			Panel panel3 = panel;
			panel3.Controls.Add(grid);
			base.Controls.Add(panel3);
			base.Controls.Add(panel2);
			base.Controls.Add(value);
			base.Controls.Add(top);
			btnGo.Click += delegate
			{
				StartScan();
			};
			btnStop.Click += delegate
			{
				if (cts != null)
				{
					cts.Cancel();
				}
				lblStatus.Text = "Arrêt en cours…";
			};
			btnCsv.Click += delegate
			{
				ExportCsv();
			};
			btnPrint.Click += delegate
			{
				DoPrint();
			};
			btnHist.Click += delegate
			{
				ShowHistory();
			};
			btnFav.Click += delegate
			{
				ShowFavorites();
			};
			tbFilter.TextChanged += delegate
			{
				ApplyView();
			};
			chkAbsent.CheckedChanged += delegate
			{
				ApplyView();
			};
			uiTimer = new System.Windows.Forms.Timer
			{
				Interval = 450
			};
			uiTimer.Tick += delegate
			{
				if (dirty)
				{
					dirty = false;
					ApplyView();
				}
			};
			uiTimer.Start();
		}

		private void BuildGrid()
		{
			grid = new DataGridView
			{
				Dock = DockStyle.Fill,
				AllowUserToAddRows = false,
				AllowUserToDeleteRows = false,
				AllowUserToResizeRows = false,
				ReadOnly = true,
				RowHeadersVisible = false,
				VirtualMode = true,
				SelectionMode = DataGridViewSelectionMode.FullRowSelect,
				MultiSelect = true,
				EnableHeadersVisualStyles = false,
				ColumnHeadersHeightSizeMode = DataGridViewColumnHeadersHeightSizeMode.DisableResizing,
				ColumnHeadersHeight = Sc(36),
				BorderStyle = BorderStyle.FixedSingle,
				CellBorderStyle = DataGridViewCellBorderStyle.SingleHorizontal,
				GridColor = RowLine,
				BackgroundColor = Color.White,
				ShowCellToolTips = true,
				AllowUserToOrderColumns = false
			};
			typeof(DataGridView).GetProperty("DoubleBuffered", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(grid, true, null);
			grid.DefaultCellStyle.Font = fUi;
			grid.DefaultCellStyle.ForeColor = Ink;
			grid.DefaultCellStyle.Padding = new Padding(Sc(4), Sc(3), Sc(4), Sc(3));
			grid.ColumnHeadersDefaultCellStyle.BackColor = Head;
			grid.ColumnHeadersDefaultCellStyle.ForeColor = Color.White;
			for (int i = 0; i < Cols.Length; i++)
			{
				DataGridViewTextBoxColumn dataGridViewTextBoxColumn = new DataGridViewTextBoxColumn();
				dataGridViewTextBoxColumn.HeaderText = Cols[i];
				dataGridViewTextBoxColumn.Width = Sc(Widths[i] + ((i == 2 && Plat.Linux) ? 40 : 0));
				dataGridViewTextBoxColumn.SortMode = DataGridViewColumnSortMode.Programmatic;
				dataGridViewTextBoxColumn.MinimumWidth = Sc(50);
				DataGridViewTextBoxColumn dataGridViewTextBoxColumn2 = dataGridViewTextBoxColumn;
				if (i == 6)
				{
					dataGridViewTextBoxColumn2.AutoSizeMode = DataGridViewAutoSizeColumnMode.Fill;
					dataGridViewTextBoxColumn2.MinimumWidth = Sc(240);
				}
				if (i == 0)
				{
					dataGridViewTextBoxColumn2.Resizable = DataGridViewTriState.False;
				}
				grid.Columns.Add(dataGridViewTextBoxColumn2);
			}
			grid.CellValueNeeded += GridValue;
			grid.CellFormatting += GridFormat;
			grid.CellPainting += GridPaint;
			grid.CellToolTipTextNeeded += delegate(object s, DataGridViewCellToolTipTextNeededEventArgs e)
			{
				if (e.RowIndex >= 0 && e.RowIndex < view.Count && e.ColumnIndex == 7)
				{
					e.ToolTipText = view[e.RowIndex].Changes;
				}
			};
			grid.ColumnHeaderMouseClick += delegate(object s, DataGridViewCellMouseEventArgs e)
			{
				if (e.ColumnIndex != 0)
				{
					if (sortCol == e.ColumnIndex)
					{
						sortAsc = !sortAsc;
					}
					else
					{
						sortCol = e.ColumnIndex;
						sortAsc = true;
					}
					ApplyView();
				}
			};
			grid.CellMouseEnter += delegate(object s, DataGridViewCellEventArgs e)
			{
				SetHover(e.RowIndex);
			};
			grid.CellMouseLeave += delegate
			{
				SetHover(-1);
			};
			// Windows interdit de changer la hauteur des lignes pendant qu'une colonne se redimensionne : on le fait juste après.
			bool pending = false;
			grid.ColumnWidthChanged += delegate
			{
				if (!pending && base.IsHandleCreated)
				{
					pending = true;
					BeginInvoke(new Action(delegate
					{
						pending = false;
						RecomputeHeights();
					}));
				}
			};
			grid.SelectionChanged += delegate
			{
				grid.Invalidate();
			};
			ctx = new ContextMenuStrip();
			grid.CellMouseDown += delegate(object s, DataGridViewCellMouseEventArgs e)
			{
				if (e.Button == MouseButtons.Right && e.RowIndex >= 0)
				{
					if (!grid.Rows[e.RowIndex].Selected)
					{
						grid.ClearSelection();
						grid.Rows[e.RowIndex].Selected = true;
					}
					BuildContext();
					ctx.Show(Cursor.Position);
				}
			};
			grid.KeyDown += delegate(object s, KeyEventArgs e)
			{
				if (e.Control && e.KeyCode == Keys.C)
				{
					CopyRows();
					e.Handled = true;
				}
			};
		}

		private static Color Darken(Color c, double f)
		{
			return Color.FromArgb((int)((double)(int)c.R * f), (int)((double)(int)c.G * f), (int)((double)(int)c.B * f));
		}

		private Color BackFor(int row)
		{
			Color color = (row % 2 == 1) ? RowGrey : Color.White;
			if (row == hoverRow)
			{
				color = Darken(color, 0.93);
			}
			if (row >= 0 && row < grid.RowCount && grid.Rows[row].Selected)
			{
				color = Color.FromArgb(207, 224, 242);
			}
			return color;
		}

		private void SetHover(int row)
		{
			if (row != hoverRow)
			{
				int num = hoverRow;
				hoverRow = row;
				if (num >= 0 && num < grid.RowCount)
				{
					grid.InvalidateRow(num);
				}
				if (row >= 0 && row < grid.RowCount)
				{
					grid.InvalidateRow(row);
				}
			}
		}

		private void GridValue(object s, DataGridViewCellValueEventArgs e)
		{
			if (e.RowIndex >= 0 && e.RowIndex < view.Count)
			{
				Device device = view[e.RowIndex];
				switch (e.ColumnIndex)
				{
				case 0:
					e.Value = (e.RowIndex + 1).ToString();
					break;
				case 1:
					e.Value = device.Ip;
					break;
				case 2:
					e.Value = device.Mac;
					break;
				case 3:
					e.Value = device.Vendor;
					break;
				case 4:
					e.Value = device.Name;
					break;
				case 5:
					e.Value = device.Type;
					break;
				case 6:
					e.Value = device.Ports;
					break;
				case 7:
					e.Value = device.Status;
					break;
				}
			}
		}

		private void GridFormat(object s, DataGridViewCellFormattingEventArgs e)
		{
			if (e.RowIndex < 0 || e.RowIndex >= view.Count)
			{
				return;
			}
			Device device = view[e.RowIndex];
			DataGridViewCellStyle cellStyle = e.CellStyle;
			cellStyle.BackColor = BackFor(e.RowIndex);
			cellStyle.SelectionBackColor = cellStyle.BackColor;
			cellStyle.SelectionForeColor = Ink;
			cellStyle.ForeColor = Ink;
			cellStyle.Font = fUi;
			if (device.Absent)
			{
				cellStyle.ForeColor = Mut;
				cellStyle.Font = fItalic;
			}
			switch (e.ColumnIndex)
			{
			case 0:
				cellStyle.ForeColor = Mut;
				cellStyle.Font = fBold;
				cellStyle.Alignment = DataGridViewContentAlignment.TopCenter;
				break;
			case 1:
				if (!device.Absent)
				{
					cellStyle.ForeColor = Color.FromArgb(31, 58, 90);
					cellStyle.Font = fMono;
				}
				break;
			case 2:
				cellStyle.Font = ((!device.Absent) ? fMono : fItalic);
				break;
			case 7:
				if (device.Status == "Nouveau")
				{
					cellStyle.ForeColor = Color.FromArgb(27, 107, 58);
					cellStyle.Font = fBold;
				}
				else if (device.Status == "Modifié")
				{
					cellStyle.ForeColor = Color.FromArgb(154, 106, 18);
					cellStyle.Font = fBold;
				}
				break;
			}
			cellStyle.SelectionForeColor = cellStyle.ForeColor;
			if (e.ColumnIndex != 0)
			{
				cellStyle.Alignment = DataGridViewContentAlignment.TopLeft;
			}
		}

		private int LayoutChips(string ports, Rectangle cell, Graphics g, bool draw, bool absent)
		{
			int num = Sc(20);
			int num2 = Sc(4);
			int num3 = Sc(6);
			int num4 = cell.X + num3;
			int num5 = cell.Y + Sc(4);
			int num6 = cell.Right - num3;
			if (string.IsNullOrEmpty(ports))
			{
				if (draw)
				{
					TextRenderer.DrawText(g, "—", fUi, new Rectangle(num4, num5, 30, num), Mut, TextFormatFlags.VerticalCenter);
				}
				return num + Sc(8);
			}
			string[] array = ports.Split(new string[1] { ", " }, StringSplitOptions.RemoveEmptyEntries);
			foreach (string text in array)
			{
				int num7 = TextRenderer.MeasureText(text, fChip, new Size(int.MaxValue, int.MaxValue), TextFormatFlags.NoPadding).Width + Sc(12);
				if (num4 + num7 > num6 && num4 > cell.X + num3)
				{
					num4 = cell.X + num3;
					num5 += num + num2;
				}
				if (draw)
				{
					int result;
					int.TryParse(text.Split(new char[1] { ' ' })[0], out result);
					bool flag = Util.Risky.Contains(result) && !absent;
					Rectangle rect = new Rectangle(num4, num5, num7, num);
					using (SolidBrush brush = new SolidBrush((!flag) ? Color.White : Color.FromArgb(251, 234, 234)))
					{
						g.FillRectangle(brush, rect);
					}
					using (Pen pen = new Pen((!flag) ? Color.FromArgb(201, 209, 219) : Color.FromArgb(227, 179, 179)))
					{
						g.DrawRectangle(pen, rect.X, rect.Y, rect.Width - 1, rect.Height - 1);
					}
					TextRenderer.DrawText(g, text, fChip, rect, (!flag) ? Color.FromArgb(55, 65, 81) : Color.FromArgb(138, 47, 47), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
				}
				num4 += num7 + num2;
			}
			return num5 - cell.Y + num + Sc(6);
		}

		private void RecomputeHeights()
		{
			if (grid == null || grid.RowCount == 0 || grid.Columns.Count <= 6)
			{
				return;
			}
			int width = grid.Columns[6].Width;
			for (int i = 0; i < view.Count && i < grid.RowCount; i++)
			{
				int num = Math.Max(Sc(30), LayoutChips(view[i].Ports, new Rectangle(0, 0, width, 0), null, false, false));
				if (grid.Rows[i].Height != num)
				{
					grid.Rows[i].Height = num;
				}
			}
		}

		private void GridPaint(object s, DataGridViewCellPaintingEventArgs e)
		{
			if (e.ColumnIndex < 0)
			{
				return;
			}
			if (e.RowIndex == -1)
			{
				Rectangle cellBounds = e.CellBounds;
				using (SolidBrush brush = new SolidBrush(Head))
				{
					e.Graphics.FillRectangle(brush, cellBounds);
				}
				using (SolidBrush brush2 = new SolidBrush(Bar[e.ColumnIndex]))
				{
					e.Graphics.FillRectangle(brush2, cellBounds.X, cellBounds.Bottom - Sc(4), cellBounds.Width, Sc(3));
				}
				using (Pen pen = new Pen(Color.FromArgb(29, 44, 61)))
				{
					e.Graphics.DrawLine(pen, cellBounds.Right - 1, cellBounds.Y, cellBounds.Right - 1, cellBounds.Bottom - 1);
					e.Graphics.DrawLine(pen, cellBounds.X, cellBounds.Y, cellBounds.Right, cellBounds.Y);
				}
				TextRenderer.DrawText(bounds: new Rectangle(cellBounds.X + Sc(8), cellBounds.Y, cellBounds.Width - Sc(30), cellBounds.Height - Sc(4)), dc: e.Graphics, text: Cols[e.ColumnIndex], font: fHead, foreColor: Color.White, flags: (TextFormatFlags)(((e.ColumnIndex == 0) ? 1 : 0) | 4 | 0x8000 | 0x10000000));
				if (e.ColumnIndex == sortCol)
				{
					int num = cellBounds.Right - Sc(14);
					int num2 = cellBounds.Y + (cellBounds.Height - Sc(4)) / 2;
					Point[] points = (sortAsc ? new Point[3]
					{
						new Point(num - Sc(4), num2 + Sc(2)),
						new Point(num + Sc(4), num2 + Sc(2)),
						new Point(num, num2 - Sc(3))
					} : new Point[3]
					{
						new Point(num - Sc(4), num2 - Sc(2)),
						new Point(num + Sc(4), num2 - Sc(2)),
						new Point(num, num2 + Sc(3))
					});
					e.Graphics.FillPolygon(Brushes.White, points);
				}
				e.Handled = true;
			}
			else if (e.ColumnIndex == 6 && e.RowIndex >= 0 && e.RowIndex < view.Count)
			{
				Rectangle cellBounds2 = e.CellBounds;
				using (SolidBrush brush3 = new SolidBrush(BackFor(e.RowIndex)))
				{
					e.Graphics.FillRectangle(brush3, cellBounds2);
				}
				LayoutChips(view[e.RowIndex].Ports, cellBounds2, e.Graphics, true, view[e.RowIndex].Absent);
				e.Paint(e.ClipBounds, DataGridViewPaintParts.Border);
				e.Handled = true;
			}
		}

		private void ApplyView()
		{
			string f = (tbFilter.Text ?? "").Trim().ToLowerInvariant();
			IEnumerable<Device> source = all.ToList();
			if (!chkAbsent.Checked)
			{
				source = source.Where((Device d) => !d.Absent);
			}
			if (f.Length > 0)
			{
				source = source.Where((Device d) => (d.Ip + "|" + d.Mac + "|" + d.Vendor + "|" + d.Name + "|" + d.Type + "|" + d.Ports + "|" + d.Status).ToLowerInvariant().Contains(f));
			}
			Func<Device, object> keySelector;
			switch (sortCol)
			{
			case 2:
				keySelector = (Device d) => d.Mac;
				break;
			case 3:
				keySelector = (Device d) => d.Vendor;
				break;
			case 4:
				keySelector = (Device d) => d.Name;
				break;
			case 5:
				keySelector = (Device d) => d.Type;
				break;
			case 6:
				keySelector = (Device d) => d.PortList.Length;
				break;
			case 7:
				keySelector = (Device d) => d.Status;
				break;
			default:
				keySelector = (Device d) => d.IpNum;
				break;
			}
			IOrderedEnumerable<Device> source2 = ((!sortAsc) ? source.OrderByDescending(keySelector).ThenBy((Device d) => d.IpNum) : source.OrderBy(keySelector).ThenBy((Device d) => d.IpNum));
			view = source2.ToList();
			int num = -1;
			try
			{
				num = grid.FirstDisplayedScrollingRowIndex;
			}
			catch
			{
			}
			grid.RowCount = 0;
			grid.RowCount = view.Count;
			RecomputeHeights();
			if (num > 0 && num < grid.RowCount)
			{
				try
				{
					grid.FirstDisplayedScrollingRowIndex = num;
				}
				catch
				{
				}
			}
			grid.Invalidate();
			UpdateSummary();
		}

		private void UpdateSummary()
		{
			List<Device> list = all.Where((Device d) => !d.Absent).ToList();
			List<string> list2 = new List<string>();
			list2.Add(list.Count + " appareil(s)");
			List<string> list3 = list2;
			int num = all.Count((Device d) => d.Status == "Nouveau");
			int num2 = all.Count((Device d) => d.Status == "Modifié");
			int num3 = all.Count((Device d) => d.Absent);
			if (num > 0)
			{
				list3.Add(num + " nouveau(x)");
			}
			if (num2 > 0)
			{
				list3.Add(num2 + " modifié(s)");
			}
			if (num3 > 0)
			{
				list3.Add(num3 + " absent(s)");
			}
			int num4 = list.Count((Device d) => d.PortList.Any(Util.Risky.Contains));
			if (num4 > 0)
			{
				list3.Add(num4 + " avec ports sensibles");
			}
			if (view.Count != all.Count)
			{
				list3.Add("affichés : " + view.Count);
			}
			lblSummary.Text = string.Join("   |   ", list3.ToArray()) + ((!viewingHistory) ? "" : ("   |   " + viewInfo));
		}

		private void StartScan()
		{
			if (running)
			{
				return;
			}
			string target = cbNet.Text.Trim();
			List<string> ips;
			List<Cidr> nets;
			string text = Util.ParseTargets(target, out ips, out nets);
			if (text != null)
			{
				MessageBox.Show(this, text + "\n\nExemples :\n192.168.1.0/24\n192.168.1.105\n192.168.1.100-120\n172.20.21.0/24, 192.168.1.0/24", "Réseau invalide", MessageBoxButtons.OK, MessageBoxIcon.Exclamation);
				return;
			}
			currentTarget = target;
			viewingHistory = false;
			all = new List<Device>();
			ApplyView();
			cts = new CancellationTokenSource();
			CancellationToken ct = cts.Token;
			running = true;
			btnGo.Enabled = false;
			btnStop.Enabled = true;
			pb.Value = 0;
			int[] ports = Util.PortsFor(cbMode.SelectedIndex);
			Engine eng = new Engine();
			eng.OnProgress = delegate(int d, int t, string m)
			{
				Ui(delegate
				{
					pb.Value = Math.Min(100, (int)(100.0 * (double)d / (double)Math.Max(t, 1)));
					lblStatus.Text = m;
				});
			};
			eng.OnDevice = delegate(Device dev)
			{
				Ui(delegate
				{
					all.Add(dev);
					dirty = true;
				});
			};
			Task.Factory.StartNew(delegate
			{
				eng.Run(target, ports, ct);
			}).ContinueWith(delegate
			{
				Ui(delegate
				{
					ScanDone(eng, ct.IsCancellationRequested);
				});
			});
		}

		private void ScanDone(Engine eng, bool cancelled)
		{
			running = false;
			btnGo.Enabled = true;
			btnStop.Enabled = false;
			if (eng.Error != null)
			{
				MessageBox.Show(this, eng.Error, "Erreur", MessageBoxButtons.OK, MessageBoxIcon.Exclamation);
				return;
			}
			if (!cancelled)
			{
				string text = Compare();
				Store.Save(currentTarget, all);
				lblStatus.Text += ((text.Length <= 0) ? "" : ("  —  " + text));
			}
			ApplyView();
		}

		private string Compare()
		{
			List<Device> list = Store.Previous(currentTarget);
			if (list == null)
			{
				return "premier scan de ce réseau (aucune comparaison)";
			}
			Dictionary<string, Device> dictionary = new Dictionary<string, Device>();
			Dictionary<string, Device> dictionary2 = new Dictionary<string, Device>();
			foreach (Device item in list)
			{
				dictionary2[item.Ip] = item;
			}
			// D'abord même MAC et même IP, pour ne pas confondre les deux adresses d'un même appareil.
			HashSet<Device> matched = new HashSet<Device>();
			Dictionary<Device, Device> exact = new Dictionary<Device, Device>();
			foreach (Device cur in all)
			{
				Device old;
				if (dictionary2.TryGetValue(cur.Ip, out old) && old.Key == cur.Key)
				{
					exact[cur] = old;
					matched.Add(old);
				}
			}
			foreach (Device item in list.Where((Device x) => !matched.Contains(x)))
			{
				dictionary[item.Key] = item;
			}
			foreach (Device item2 in all.ToList())
			{
				Device value;
				bool flag = exact.TryGetValue(item2, out value) || dictionary.TryGetValue(item2.Key, out value);
				if (!flag && item2.Mac.Length == 0 && dictionary2.TryGetValue(item2.Ip, out value))
				{
					flag = true;
				}
				if (!flag)
				{
					item2.Status = "Nouveau";
					item2.Changes = "Appareil absent du scan précédent";
					continue;
				}
				matched.Add(value);
				List<string> list2 = new List<string>();
				if (value.Ip != item2.Ip)
				{
					list2.Add("IP : " + value.Ip + " → " + item2.Ip);
				}
				List<int> list3 = item2.PortList.Except(value.PortList).ToList();
				List<int> list4 = value.PortList.Except(item2.PortList).ToList();
				if (list3.Count > 0)
				{
					list2.Add("ports ouverts : " + string.Join(", ", list3.Select((int x) => x.ToString()).ToArray()));
				}
				if (list4.Count > 0)
				{
					list2.Add("ports fermés : " + string.Join(", ", list4.Select((int x) => x.ToString()).ToArray()));
				}
				if (list2.Count > 0)
				{
					item2.Status = "Modifié";
					item2.Changes = string.Join(" ; ", list2.ToArray());
				}
			}
			foreach (Device item3 in list.Where((Device x) => !matched.Contains(x)))
			{
				Device device = item3.Clone();
				device.Absent = true;
				device.Status = "Absent";
				device.Changes = "Présent au scan précédent, introuvable cette fois";
				all.Add(device);
			}
			return "comparé au scan précédent";
		}

		private List<Device> Selected()
		{
			List<Device> list = new List<Device>();
			foreach (DataGridViewRow selectedRow in grid.SelectedRows)
			{
				if (selectedRow.Index < view.Count)
				{
					list.Add(view[selectedRow.Index]);
				}
			}
			return list.OrderBy((Device d) => d.IpNum).ToList();
		}

		private void BuildContext()
		{
			ctx.Items.Clear();
			List<Device> sel = Selected();
			if (sel.Count == 0)
			{
				return;
			}
			Device d = sel[0];
			ctx.Items.Add("Copier l'adresse IP", null, delegate
			{
				SetClip(string.Join("\r\n", sel.Select((Device x) => x.Ip).ToArray()));
			});
			ToolStripItem toolStripItem = ctx.Items.Add("Copier l'adresse MAC", null, delegate
			{
				SetClip(string.Join("\r\n", sel.Select((Device x) => x.Mac).ToArray()));
			});
			toolStripItem.Enabled = sel.Any((Device x) => x.Mac.Length > 0);
			ctx.Items.Add("Copier la ligne", null, delegate
			{
				CopyRows();
			});
			ctx.Items.Add(new ToolStripSeparator());
			ToolStripItem toolStripItem3 = ctx.Items.Add("Ouvrir dans le navigateur", null, delegate
			{
				OpenWeb(d);
			});
			toolStripItem3.Enabled = d.PortList.Any((int p) => p == 80 || p == 443 || p == 8080 || p == 8123 || p == 8443 || p == 631 || p == 5000 || p == 5001);
			ctx.Items.Add((!Plat.Linux) ? "Ping continu (fenêtre de commande)" : "Ping continu (terminal)", null, delegate
			{
				Plat.Term("ping " + ((!Plat.Linux) ? "-t " : "") + d.Ip, "ping " + d.Ip);
			});
			ToolStripItem toolStripItem4 = ctx.Items.Add("Connexion SSH", null, delegate
			{
				Plat.Term("ssh " + d.Ip, "ssh " + d.Ip);
			});
			toolStripItem4.Enabled = d.PortList.Contains(22);
			ToolStripItem toolStripItem5 = ctx.Items.Add("Bureau à distance (RDP)", null, delegate
			{
				Plat.Rdp(d.Ip);
			});
			toolStripItem5.Enabled = d.PortList.Contains(3389);
		}

		private static void Launch(string exe, string args)
		{
			Plat.Open(exe);
		}

		private static void SetClip(string s)
		{
			try
			{
				Clipboard.SetText(s);
			}
			catch
			{
			}
		}

		private void OpenWeb(Device d)
		{
			string exe = (d.PortList.Contains(80) ? ("http://" + d.Ip) : (d.PortList.Contains(443) ? ("https://" + d.Ip) : (d.PortList.Contains(8123) ? ("http://" + d.Ip + ":8123") : (d.PortList.Contains(8080) ? ("http://" + d.Ip + ":8080") : (d.PortList.Contains(8443) ? ("https://" + d.Ip + ":8443") : (d.PortList.Contains(631) ? ("http://" + d.Ip + ":631") : ((!d.PortList.Contains(5001)) ? ("http://" + d.Ip + ":5000") : ("https://" + d.Ip + ":5001"))))))));
			Launch(exe, "");
		}

		private void CopyRows()
		{
			List<Device> list = Selected();
			if (list.Count != 0)
			{
				SetClip(string.Join("\r\n", list.Select((Device d) => string.Join("\t", d.Ip, d.Mac, d.Vendor, d.Name, d.Type, d.Ports, d.Status)).ToArray()));
			}
		}

		public static string Prompt(IWin32Window owner, string title, string label, string initial)
		{
			using (Form form = new Form())
			{
				form.Text = title;
				form.FormBorderStyle = FormBorderStyle.FixedDialog;
				form.StartPosition = FormStartPosition.CenterParent;
				form.MaximizeBox = false;
				form.MinimizeBox = false;
				form.ShowInTaskbar = false;
				form.ClientSize = new Size(PrintForm.Sc(440), PrintForm.Sc(124));
				form.Font = new Font(Plat.Ui, 9.5f);
				Label label2 = new Label();
				label2.Text = label;
				label2.Left = PrintForm.Sc(14);
				label2.Top = PrintForm.Sc(14);
				label2.Width = PrintForm.Sc(412);
				label2.Height = PrintForm.Sc(22);
				Label label3 = label2;
				TextBox textBox = new TextBox();
				textBox.Left = PrintForm.Sc(14);
				textBox.Top = PrintForm.Sc(40);
				textBox.Width = PrintForm.Sc(412);
				textBox.Text = initial ?? "";
				TextBox textBox2 = textBox;
				Button button = new Button();
				button.Text = "OK";
				button.DialogResult = DialogResult.OK;
				button.Left = PrintForm.Sc(248);
				button.Top = PrintForm.Sc(80);
				button.Width = PrintForm.Sc(84);
				button.Height = PrintForm.Sc(28);
				Button button2 = button;
				button = new Button();
				button.Text = "Annuler";
				button.DialogResult = DialogResult.Cancel;
				button.Left = PrintForm.Sc(342);
				button.Top = PrintForm.Sc(80);
				button.Width = PrintForm.Sc(84);
				button.Height = PrintForm.Sc(28);
				Button button3 = button;
				form.Controls.AddRange(new Control[4] { label3, textBox2, button2, button3 });
				form.AcceptButton = button2;
				form.CancelButton = button3;
				return (form.ShowDialog(owner) != DialogResult.OK) ? null : textBox2.Text.Trim();
			}
		}

		private void ShowFavorites()
		{
			ContextMenuStrip contextMenuStrip = new ContextMenuStrip();
			foreach (KeyValuePair<string, string> favorite in Store.Favorites)
			{
				KeyValuePair<string, string> f = favorite;
				contextMenuStrip.Items.Add(f.Key + "  —  " + f.Value, null, delegate
				{
					cbNet.Text = f.Value;
				});
			}
			if (Store.Favorites.Count == 0)
			{
				contextMenuStrip.Items.Add("(aucun favori)").Enabled = false;
			}
			contextMenuStrip.Items.Add(new ToolStripSeparator());
			contextMenuStrip.Items.Add("Ajouter le réseau saisi aux favoris…", null, delegate
			{
				string value = cbNet.Text.Trim();
				List<string> ips;
				List<Cidr> nets;
				if (Util.ParseTargets(value, out ips, out nets) != null)
				{
					MessageBox.Show(this, "Saisissez d'abord un réseau valide.", "Favoris");
				}
				else
				{
					string name = Prompt(this, "Nouveau favori", "Nom du réseau (ex : Lycée, Salle TP, Maison) :", "");
					if (!string.IsNullOrEmpty(name))
					{
						Store.Favorites.RemoveAll((KeyValuePair<string, string> x) => x.Key == name);
						Store.Favorites.Add(new KeyValuePair<string, string>(name, value));
						Store.SaveFavorites();
					}
				}
			});
			if (Store.Favorites.Count > 0)
			{
				ToolStripMenuItem toolStripMenuItem = new ToolStripMenuItem("Supprimer un favori");
				foreach (KeyValuePair<string, string> item in Store.Favorites.ToList())
				{
					KeyValuePair<string, string> f2 = item;
					toolStripMenuItem.DropDownItems.Add(f2.Key, null, delegate
					{
						Store.Favorites.Remove(f2);
						Store.SaveFavorites();
					});
				}
				contextMenuStrip.Items.Add(toolStripMenuItem);
			}
			contextMenuStrip.Show(btnFav, new Point(0, btnFav.Height));
		}

		private void ShowHistory()
		{
			ContextMenuStrip contextMenuStrip = new ContextMenuStrip();
			List<Store.ScanInfo> list = Store.List().Take(20).ToList();
			foreach (Store.ScanInfo item in list)
			{
				Store.ScanInfo si = item;
				contextMenuStrip.Items.Add(si.Date.ToString("dd/MM/yyyy HH:mm") + "  —  " + si.Target + "  (" + si.Count + " appareils)", null, delegate
				{
					LoadHistory(si);
				});
			}
			if (list.Count == 0)
			{
				contextMenuStrip.Items.Add("(aucun scan enregistré)").Enabled = false;
			}
			contextMenuStrip.Items.Add(new ToolStripSeparator());
			contextMenuStrip.Items.Add("Ouvrir le dossier des scans", null, delegate
			{
				Launch(Path.Combine(Store.Dir, "scans"), "");
			});
			contextMenuStrip.Show(btnHist, new Point(0, btnHist.Height));
		}

		private void LoadHistory(Store.ScanInfo s)
		{
			if (running)
			{
				return;
			}
			all = Store.Load(s.File);
			viewingHistory = true;
			viewInfo = "historique du " + s.Date.ToString("dd/MM/yyyy HH:mm");
			cbNet.Text = s.Target;
			currentTarget = s.Target;
			pb.Value = 100;
			lblStatus.Text = "Affichage d'un scan enregistré (" + s.Date.ToString("dd/MM/yyyy HH:mm") + "). Lancez un scan pour actualiser.";
			ApplyView();
		}

		private void ExportCsv()
		{
			if (view.Count == 0)
			{
				MessageBox.Show(this, "Rien à exporter : lancez d'abord un scan.", "Export", MessageBoxButtons.OK, MessageBoxIcon.Asterisk);
				return;
			}
			SaveFileDialog saveFileDialog = new SaveFileDialog();
			saveFileDialog.Filter = "Fichier CSV (*.csv)|*.csv";
			saveFileDialog.FileName = "scan-reseau-" + DateTime.Now.ToString("yyyyMMdd-HHmm") + ".csv";
			using (SaveFileDialog saveFileDialog2 = saveFileDialog)
			{
				if (saveFileDialog2.ShowDialog(this) != DialogResult.OK)
				{
					return;
				}
				Func<string, string> func = (string s) => "\"" + (s ?? "").Replace("\"", "\"\"") + "\"";
				StringBuilder stringBuilder = new StringBuilder();
				stringBuilder.Append("Adresse IP;Adresse MAC;Fabricant;Nom d'hôte;Type d'appareil;Ports ouverts;Statut\r\n");
				foreach (Device item in view)
				{
					stringBuilder.Append(string.Join(";", func(item.Ip), func(item.Mac), func(item.Vendor), func(item.Name), func(item.Type), func(item.Ports), func(item.Status))).Append("\r\n");
				}
				try
				{
					File.WriteAllText(saveFileDialog2.FileName, stringBuilder.ToString(), new UTF8Encoding(true));
					lblStatus.Text = "Exporté : " + saveFileDialog2.FileName;
				}
				catch (Exception ex)
				{
					MessageBox.Show(this, ex.Message, "Export impossible");
				}
			}
		}

		private List<PrintPageOps> BuildReport()
		{
			string info = DateTime.Now.ToString("dd/MM/yyyy HH:mm") + "   —   " + view.Count((Device d) => !d.Absent) + " appareil(s)" + ((!viewingHistory) ? "" : ("   —   " + viewInfo));
			return Report.Build("Scan réseau — " + cbNet.Text.Trim(), info, view);
		}

		private void DoPrint()
		{
			if (view.Count == 0)
			{
				MessageBox.Show(this, "Rien à imprimer : lancez d'abord un scan.", "Impression", MessageBoxButtons.OK, MessageBoxIcon.Asterisk);
				return;
			}
			using (PrintForm form = new PrintForm(BuildReport(), all))
			{
				form.ShowDialog(this);
			}
		}

		private void LoadCsv(string file)
		{
			string[] lines = File.ReadAllLines(file, Encoding.UTF8);
			List<string> heads = lines[0].TrimStart(new char[] { '\uFEFF' }).Split(';').ToList();
			all = new List<Device>();
			foreach (string line in lines.Skip(1).Where((string l) => l.Length > 2))
			{
				string[] c = line.Trim().Substring(1, line.Trim().Length - 2).Split(new string[1] { "\";\"" }, StringSplitOptions.None);
				Func<string, string> f = (string h) => c[heads.IndexOf(h)];
				all.Add(new Device
				{
					Ip = f("Adresse IP"), Mac = f("Adresse MAC"), Vendor = f("Fabricant"), Name = f("Nom d'hôte"), Type = f("Type d'appareil"),
					Ports = f("Ports ouverts"), PortList = Util.ParsePortList(f("Ports ouverts")), Status = f("Statut"), Absent = f("Statut") == "Absent"
				});
			}
			ApplyView();
		}

		private void Demo()
		{
			Func<string, string, string, string, string, string, Device> func = (string ip, string mac, string v, string n, string t, string p) => new Device
			{
				Ip = ip,
				Mac = mac,
				Vendor = v,
				Name = n,
				Type = t,
				Ports = Util.FmtPorts(Util.ParsePortList(p.Replace("|", ", "))),
				PortList = Util.ParsePortList(p.Replace("|", ", "))
			};
			all = new List<Device>
			{
				func("172.20.21.1", "A4:77:33:AA:BB:CC", "Cisco Systems, Inc", "passerelle.lan", "Routeur / Box internet", "22|80|443"),
				func("172.20.21.20", "3C:97:0E:12:34:56", "Intel Corporate", "PC-SALLE-B12", "PC Windows / partage SMB", "135|139|445|3389"),
				func("172.20.21.30", "B8:27:EB:12:34:56", "Raspberry Pi Foundation", "", "Raspberry Pi", "22|8123"),
				func("172.20.21.41", "00:11:32:AB:CD:EF", "Synology Incorporated", "nas-ds218", "NAS (stockage)", "80|443|445|5000|5001"),
				func("192.168.1.105", "", "", "", "Imprimante / photocopieur", "80|515|631|9100"),
				func("172.20.21.77", "40:A3:6B:12:99:01", "", "cam-entree", "Caméra IP", "80|554")
			};
			all[1].Status = "Modifié";
			all[1].Changes = "ports ouverts : 3389";
			all[3].Status = "Nouveau";
			all[4].Status = "";
			Device device = new Device();
			device.Ip = "172.20.21.99";
			device.Mac = "AA:BB:CC:00:11:22";
			device.Vendor = "Apple, Inc.";
			device.Type = "Smartphone / tablette";
			device.Status = "Absent";
			device.Absent = true;
			device.Name = "iphone-eleve";
			Device item = device;
			all.Add(item);
			pb.Value = 100;
			lblStatus.Text = "Terminé — 6 appareil(s) trouvé(s)  —  comparé au scan précédent";
			cbNet.Text = "172.20.21.0/24, 192.168.1.105";
			ApplyView();
			grid.ClearSelection();
			if (grid.RowCount > 2)
			{
				grid.Rows[2].Selected = true;
				SetHover(2);
			}
		}
	}
}
