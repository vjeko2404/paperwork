namespace Paperwork.Status;

public record DocumentSize(long Id, long Bytes);

/// <summary>Bytes on disk by what they are for. Disk figures are null when the system will not tell.</summary>
public record StorageReport(
    long TotalBytes, long OriginalsBytes, long PageImagesBytes, long ThumbnailsBytes, long DatabaseBytes, long OtherBytes,
    long? DiskFreeBytes, long? DiskTotalBytes, IReadOnlyList<DocumentSize> Largest);

/// <summary>Measures the data folder by walking it. That is the truth (no stored sizes to go
/// stale) and quick enough for a household archive; the result is kept for half a minute so the
/// status page can poll without walking again each time.</summary>
public class Storage(AppOptions opt)
{
    private const int LargestCount = 5;
    private static readonly TimeSpan Fresh = TimeSpan.FromSeconds(30);
    private readonly SemaphoreSlim _gate = new(1, 1);
    private StorageReport? _last;
    private DateTime _lastAt;

    public async Task<StorageReport> Measure()
    {
        await _gate.WaitAsync();
        try
        {
            if (_last is null || DateTime.UtcNow - _lastAt > Fresh)
            {
                _last = await Task.Run(Walk);
                _lastAt = DateTime.UtcNow;
            }
            return _last;
        }
        finally
        {
            _gate.Release();
        }
    }

    private StorageReport Walk()
    {
        long originals = 0, pages = 0, thumbs = 0, database = 0, other = 0;
        var sizes = new List<DocumentSize>();

        var documents = new DirectoryInfo(Path.Combine(opt.DataDir, "documents"));
        if (documents.Exists)
            foreach (var dir in documents.EnumerateDirectories())
            {
                long sum = 0;
                foreach (var file in Files(dir))
                {
                    var size = Size(file);
                    sum += size;
                    if (file.Name == "original.pdf") originals += size;
                    else if (file.Name.StartsWith("p-") && file.Extension == ".jpg") pages += size;
                    else if (file.Name.StartsWith("t-") && file.Extension == ".jpg") thumbs += size;
                    else other += size; // uploads waiting to be turned into a PDF
                }
                if (long.TryParse(dir.Name, out var id))
                    sizes.Add(new DocumentSize(id, sum));
            }

        var root = new DirectoryInfo(opt.DataDir);
        foreach (var entry in root.EnumerateFileSystemInfos())
        {
            if (entry is FileInfo file)
            {
                // The database is its main file plus the write-ahead log beside it.
                if (file.Name.StartsWith("paperwork.sqlite")) database += Size(file);
                else other += Size(file);
            }
            else if (entry is DirectoryInfo dir && dir.Name != "documents")
                other += Files(dir).Sum(Size);
        }

        long? free = null, total = null;
        try
        {
            var drive = new DriveInfo(opt.DataDir);
            (free, total) = (drive.AvailableFreeSpace, drive.TotalSize);
        }
        catch (Exception e) when (e is IOException or ArgumentException or UnauthorizedAccessException) { }

        return new StorageReport(
            originals + pages + thumbs + database + other, originals, pages, thumbs, database, other, free, total,
            sizes.OrderByDescending(s => s.Bytes).Take(LargestCount).ToList());
    }

    private static IEnumerable<FileInfo> Files(DirectoryInfo dir)
    {
        try { return dir.EnumerateFiles("*", SearchOption.AllDirectories).ToList(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return []; }
    }

    /// <summary>A file can vanish between listing and measuring (a document deleted meanwhile).</summary>
    private static long Size(FileInfo file)
    {
        try { return file.Length; }
        catch (IOException) { return 0; }
    }
}
