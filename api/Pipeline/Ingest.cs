using System.Security.Cryptography;
using System.Text;
using System.Threading.Channels;
using Paperwork.Data;
using Paperwork.Status;

namespace Paperwork.Pipeline;

/// <summary>Documents waiting to be read. The database is the real queue (status = queued);
/// this channel only wakes the worker, which is why a restart loses nothing.</summary>
public class ReadQueue
{
    private readonly Channel<long> _channel = Channel.CreateUnbounded<long>();
    public void Enqueue(long id) => _channel.Writer.TryWrite(id);
    public IAsyncEnumerable<long> ReadAll(CancellationToken ct) => _channel.Reader.ReadAllAsync(ct);
}

public record Ingested(long Id, bool Duplicate);

/// <summary>Takes what was uploaded and makes documents of it: every PDF is one document, and
/// all images sent together are the pages of one document (that is what a phone scan is).</summary>
public class IngestService(AppOptions opt, DocumentStore docs, ReadQueue queue, ActivityLog activity)
{
    private static readonly string[] ImageExtensions = [".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp", ".tif", ".tiff", ".bmp", ".gif"];

    public async Task<IReadOnlyList<Ingested>> Ingest(IReadOnlyList<IFormFile> files, string source, CancellationToken ct)
    {
        if (files.Count == 0)
            throw ApiException.Bad("No file was sent (expected a multipart field named \"file\")");

        var staging = Path.Combine(opt.DataDir, "tmp", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging);
        try
        {
            var pdfs = new List<(string Path, string Name, string Sha)>();
            var images = new List<(string Path, string Name, string Sha)>();
            for (var i = 0; i < files.Count; i++)
            {
                var file = files[i];
                var name = Path.GetFileName(file.FileName ?? "");
                var ext = Path.GetExtension(name).ToLowerInvariant();
                var path = Path.Combine(staging, $"{i}{(ImageExtensions.Contains(ext) ? ext : ".bin")}");
                string sha;
                await using (var target = File.Create(path))
                {
                    await file.CopyToAsync(target, ct);
                    target.Position = 0;
                    sha = Convert.ToHexString(await SHA256.HashDataAsync(target, ct));
                }

                if (await IsPdf(path))
                    pdfs.Add((path, name, sha));
                else if (ImageExtensions.Contains(ext) || (file.ContentType ?? "").StartsWith("image/"))
                    images.Add((path, name, sha));
                else
                    throw new ApiException(415, "unsupported_file", $"\"{name}\" is neither a PDF nor an image");
            }

            var result = new List<Ingested>();
            foreach (var pdf in pdfs)
                result.Add(await Store(pdf.Sha, string.IsNullOrEmpty(pdf.Name) ? "document.pdf" : pdf.Name, source, dir =>
                    File.Move(pdf.Path, Path.Combine(dir, "original.pdf"))));

            if (images.Count > 0)
            {
                // The same photos in the same order are the same document.
                var sha = Convert.ToHexString(SHA256.HashData(Encoding.ASCII.GetBytes(string.Join("|", images.Select(i => i.Sha)))));
                var name = Path.GetFileNameWithoutExtension(images[0].Name);
                name = string.IsNullOrWhiteSpace(name) ? $"Scan {DateTime.Now:yyyy-MM-dd HH.mm}" : name;
                result.Add(await Store(sha, name + ".pdf", source, dir =>
                {
                    // Kept as uploaded; the worker turns them into the PDF.
                    for (var i = 0; i < images.Count; i++)
                        File.Move(images[i].Path, Path.Combine(dir, $"upload-{i + 1:000}{Path.GetExtension(images[i].Path)}"));
                }));
            }
            return result;
        }
        finally
        {
            try { Directory.Delete(staging, true); } catch (IOException) { }
        }
    }

    private async Task<Ingested> Store(string sha, string name, string source, Action<string> place)
    {
        if (await docs.FindBySha(sha) is { } existing)
        {
            // Worth a line: a scan that "never arrived" is usually one that was already there.
            activity.Info("duplicate", existing, name, new { source });
            return new Ingested(existing, true);
        }
        var id = await docs.Insert(sha, name, source);
        var dir = opt.DocDir(id);
        Directory.CreateDirectory(dir);
        place(dir);
        activity.Info("received", id, name, new { source });
        queue.Enqueue(id);
        return new Ingested(id, false);
    }

    private static async Task<bool> IsPdf(string path)
    {
        var head = new byte[1024];
        await using var f = File.OpenRead(path);
        var n = await f.ReadAsync(head);
        return Encoding.ASCII.GetString(head, 0, n).Contains("%PDF-");
    }
}
