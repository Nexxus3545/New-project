using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Threading.Tasks;

// The Internet installer stages and authenticates the official runtime before
// modifying the installed application. The MWOS application is embedded in setup.
internal static class FetchElectron
{
    private const string Source = "https://github.com/electron/electron/releases/download/v31.7.7/electron-v31.7.7-win32-x64.zip";
    private const string Digest = "e91986dd243d55947e6c5d3fad21795562ec21fa0eec5e95f7e28c830571467f";
    private const long Size = 110740332;
    private const int BlockSize = 1024 * 1024;

    private static HttpWebRequest Request(Uri url)
    {
        var request = (HttpWebRequest)WebRequest.Create(url);
        request.Timeout = 60000;
        request.ReadWriteTimeout = 60000;
        request.UserAgent = "MWOS-Desktop-Setup";
        return request;
    }

    private static void Download(string archive)
    {
        var head = Request(new Uri(Source));
        head.Method = "HEAD";
        Uri location;
        using (var response = head.GetResponse()) location = response.ResponseUri;
        if (location.Scheme != Uri.UriSchemeHttps) throw new IOException("HTTPS download required.");
        using (var output = File.Create(archive)) output.SetLength(Size);
        int blocks = (int)((Size + BlockSize - 1) / BlockSize);
        Parallel.For(0, blocks, new ParallelOptions { MaxDegreeOfParallelism = 8 }, i => {
            long first = (long)i * BlockSize, last = Math.Min(Size - 1, first + BlockSize - 1);
            for (var attempt = 0; ; attempt++) {
                try {
                    var request = Request(location);
                    request.AddRange(first, last);
                    using (var response = (HttpWebResponse)request.GetResponse())
                    using (var input = response.GetResponseStream())
                    using (var output = new FileStream(archive, FileMode.Open, FileAccess.Write, FileShare.ReadWrite)) {
                        if (response.StatusCode != HttpStatusCode.PartialContent ||
                            response.Headers["Content-Range"] != String.Format("bytes {0}-{1}/{2}", first, last, Size))
                            throw new IOException("Unexpected runtime download response.");
                        output.Position = first;
                        var buffer = new byte[32768];
                        while (output.Position <= last) {
                            int read = input.Read(buffer, 0, (int)Math.Min(buffer.Length, last + 1 - output.Position));
                            if (read == 0) throw new EndOfStreamException();
                            output.Write(buffer, 0, read);
                        }
                    }
                    break;
                } catch (Exception ex) {
                    if (attempt >= 2 || (!(ex is WebException) && !(ex is IOException))) throw;
                }
            }
        });
    }

    public static int Main(string[] args)
    {
        try {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            ServicePointManager.DefaultConnectionLimit = 8;
            string archive = args[1];
            if (!File.Exists(archive)) {
                archive = Path.Combine(args[0], "runtime.zip");
                Download(archive);
            }
            using (var input = File.OpenRead(archive))
            using (var sha = SHA256.Create()) {
                if (input.Length != Size || BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").ToLowerInvariant() != Digest)
                    throw new InvalidDataException("Runtime verification failed.");
                input.Position = 0;
                using (var zip = new ZipArchive(input, ZipArchiveMode.Read)) zip.ExtractToDirectory(Path.Combine(args[0], "runtime"));
            }
            string staged = Path.Combine(args[0], "runtime");
            File.Move(Path.Combine(staged, "electron.exe"), Path.Combine(staged, "MWOS Desktop.exe"));
            File.Delete(Path.Combine(staged, "resources", "default_app.asar"));
            return 0;
        } catch (Exception ex) {
            Console.Error.WriteLine(ex.GetBaseException().Message);
            return 1;
        }
    }
}
