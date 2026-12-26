using System.Diagnostics;
using System.Text;
using PdfSharp.Drawing;
using PdfSharp.Pdf;

namespace Paperwork.Reading;

public class ToolException(string message) : Exception(message);

/// <summary>Thin wrappers over the command-line tools the container ships: poppler for PDFs
/// (pdfinfo, pdftoppm, pdftotext) and ImageMagick for normalising photos.</summary>
public static class Tools
{
    /// <summary>The long edge the page images are rendered at. It is the most a current
    /// high-resolution vision model reads; larger images are downscaled by the provider anyway.</summary>
    public const int PageLongEdge = 2576;

    public static async Task<string> Run(string file, IEnumerable<string> args, CancellationToken ct, int timeoutSeconds = 300)
    {
        var psi = new ProcessStartInfo(file)
        {
            RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false,
            StandardOutputEncoding = Encoding.UTF8,
        };
        foreach (var a in args)
            psi.ArgumentList.Add(a);
        Process p;
        try
        {
            p = Process.Start(psi) ?? throw new ToolException($"Could not start {file}");
        }
        catch (System.ComponentModel.Win32Exception)
        {
            throw new ToolException($"{file} is not installed");
        }
        using (p)
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(timeoutSeconds));
            var stdout = p.StandardOutput.ReadToEndAsync(timeout.Token);
            var stderr = p.StandardError.ReadToEndAsync(timeout.Token);
            try
            {
                await p.WaitForExitAsync(timeout.Token);
            }
            catch (OperationCanceledException)
            {
                try { p.Kill(true); } catch (InvalidOperationException) { }
                throw new ToolException($"{file} did not finish within {timeoutSeconds} s");
            }
            if (p.ExitCode != 0)
                throw new ToolException($"{file} failed: {(await stderr).Trim().Split('\n').LastOrDefault()}");
            return await stdout;
        }
    }

    public static async Task<int> PageCount(string pdf, CancellationToken ct)
    {
        var info = await Run("pdfinfo", [pdf], ct, 60);
        var line = info.Split('\n').FirstOrDefault(l => l.StartsWith("Pages:"));
        return line is not null && int.TryParse(line[6..].Trim(), out var n) ? n : throw new ToolException("Not a readable PDF");
    }

    /// <summary>Renders every page twice: p-N.jpg for reading and viewing, t-N.jpg as a thumbnail.</summary>
    public static async Task RenderPages(string pdf, string dir, CancellationToken ct)
    {
        await Run("pdftoppm", ["-jpeg", "-jpegopt", "quality=85", "-scale-to", PageLongEdge.ToString(), pdf, Path.Combine(dir, "render")], ct, 900);
        Renumber(dir, "render", "p");
        await Run("pdftoppm", ["-jpeg", "-jpegopt", "quality=80", "-scale-to-x", "400", "-scale-to-y", "-1", pdf, Path.Combine(dir, "thumb")], ct, 900);
        Renumber(dir, "thumb", "t");
    }

    /// <summary>Renders one page like RenderPages does, turned clockwise by 0, 90, 180 or 270 degrees.
    /// It always starts from the PDF: turning the finished JPEG again and again would wear it down,
    /// and back at 0 the page is exactly the first rendering.</summary>
    public static async Task RenderPage(string pdf, int n, int turn, string page, string thumb, CancellationToken ct)
    {
        await RenderOne(pdf, n, turn, ["-scale-to", PageLongEdge.ToString()], 85, page, ct);
        // The thumbnail is 400 px wide as it is shown, which on its side is the height it is rendered at.
        await RenderOne(pdf, n, turn, turn % 180 == 0 ? ["-scale-to-x", "400", "-scale-to-y", "-1"] : ["-scale-to-x", "-1", "-scale-to-y", "400"], 80, thumb, ct);
    }

    private static async Task RenderOne(string pdf, int n, int turn, string[] scale, int quality, string target, CancellationToken ct)
    {
        var part = Path.Combine(Path.GetDirectoryName(target)!, "turning-" + Guid.NewGuid().ToString("N"));
        string[] one = ["-f", n.ToString(), "-l", n.ToString(), "-singlefile", .. scale, pdf, part];
        try
        {
            if (turn == 0)
            {
                await Run("pdftoppm", ["-jpeg", "-jpegopt", $"quality={quality}", .. one], ct);
            }
            else
            {
                await Run("pdftoppm", one, ct); // uncompressed, so the page is compressed once and not twice
                await Magick([part + ".ppm", "-rotate", turn.ToString(), "-quality", quality.ToString(), part + ".jpg"], ct);
            }
            File.Move(part + ".jpg", target, overwrite: true);
        }
        finally
        {
            File.Delete(part + ".ppm");
            File.Delete(part + ".jpg");
        }
    }

    /// <summary>pdftoppm zero-pads page numbers to the width of the page count (render-03.jpg); we want p-3.jpg.</summary>
    private static void Renumber(string dir, string from, string to)
    {
        foreach (var f in Directory.GetFiles(dir, $"{from}-*.jpg"))
        {
            var n = int.Parse(Path.GetFileNameWithoutExtension(f)[(from.Length + 1)..]);
            File.Move(f, Path.Combine(dir, $"{to}-{n}.jpg"), overwrite: true);
        }
    }

    /// <summary>The text layer of each page, in page order (pdftotext separates pages with a form feed).</summary>
    public static async Task<string[]> PageTexts(string pdf, int pageCount, CancellationToken ct)
    {
        var text = await Run("pdftotext", ["-layout", "-enc", "UTF-8", pdf, "-"], ct, 120);
        var pages = text.Split('\f');
        return Enumerable.Range(0, pageCount).Select(i => i < pages.Length ? pages[i].Trim('\n', '\r') : "").ToArray();
    }

    /// <summary>Photo to upright JPEG at reading size. Handles phone formats (HEIC, PNG) and EXIF rotation.</summary>
    public static Task NormalizeImage(string src, string dstJpg, CancellationToken ct) =>
        Magick([src + "[0]", "-auto-orient", "-strip", "-resize", $"{PageLongEdge}x{PageLongEdge}>", "-quality", "88", dstJpg], ct);

    private static async Task Magick(string[] args, CancellationToken ct)
    {
        try
        {
            await Run("magick", args, ct, 120); // ImageMagick 7
        }
        catch (ToolException e) when (e.Message.EndsWith("is not installed"))
        {
            await Run("convert", args, ct, 120); // ImageMagick 6 (Debian)
        }
    }

    /// <summary>One PDF page per image, sized like A4 in width and as tall as the image needs.</summary>
    public static void ImagesToPdf(IReadOnlyList<string> jpgs, string outPdf)
    {
        using var doc = new PdfDocument();
        foreach (var jpg in jpgs)
        {
            using var img = XImage.FromFile(jpg);
            var page = doc.AddPage();
            var landscape = img.PixelWidth > img.PixelHeight;
            var width = landscape ? 842.0 : 595.0;
            page.Width = XUnit.FromPoint(width);
            page.Height = XUnit.FromPoint(width * img.PixelHeight / img.PixelWidth);
            using var gfx = XGraphics.FromPdfPage(page);
            gfx.DrawImage(img, 0, 0, page.Width.Point, page.Height.Point);
        }
        doc.Save(outPdf);
    }
}
