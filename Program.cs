using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace PegDrop;

static class Program
{
    [STAThread]
    static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new MainForm());
    }
}

sealed class MainForm : Form
{
    static readonly Color Bg = Color.FromArgb(7, 6, 26);
    readonly WebView2 web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Bg };
    bool fullScreen;

    public MainForm()
    {
        Text = "Peg Drop";
        BackColor = Bg;
        ClientSize = new Size(1600, 900);
        MinimumSize = new Size(960, 600);
        StartPosition = FormStartPosition.CenterScreen;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Controls.Add(web);
        Load += async (_, _) => await StartAsync();
        SetFullScreen(true);
    }

    async Task StartAsync()
    {
        try
        {
            var dataFolder = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PegDrop");
            var env = await CoreWebView2Environment.CreateAsync(null, dataFolder);
            await web.EnsureCoreWebView2Async(env);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            MessageBox.Show(this,
                "Peg Drop needs the Microsoft Edge WebView2 Runtime, which is missing on this PC.\n\n" +
                "Install it from Microsoft (search for \"WebView2 Runtime\") and start the game again.",
                "Peg Drop", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
            return;
        }

        var core = web.CoreWebView2;
        core.SetVirtualHostNameToFolderMapping("pegdrop.local",
            Path.Combine(AppContext.BaseDirectory, "web"), CoreWebView2HostResourceAccessKind.Deny);

        var s = core.Settings;
        s.AreDefaultContextMenusEnabled = false;
        s.AreBrowserAcceleratorKeysEnabled = false;
        s.IsZoomControlEnabled = false;
        s.IsStatusBarEnabled = false;
        s.AreDevToolsEnabled = false;
        s.IsPinchZoomEnabled = false;

        core.WebMessageReceived += (_, e) =>
        {
            switch (e.TryGetWebMessageAsString())
            {
                case "fullscreen": SetFullScreen(!fullScreen); break;
                case "exitfull": SetFullScreen(false); break;
            }
        };

        // PegDrop.exe --christmas: the Christmas look, sounds and cards on any day (they come on by themselves December 24 to 26)
        if (Environment.GetCommandLineArgs().Any(x => x.Equals("--christmas", StringComparison.OrdinalIgnoreCase)))
            await core.AddScriptToExecuteOnDocumentCreatedAsync("window.PEGDROP_XMAS = true;");

        core.Navigate("https://pegdrop.local/index.html");
        web.Focus();
    }

    void SetFullScreen(bool on)
    {
        if (on == fullScreen && IsHandleCreated) return;
        fullScreen = on;
        if (on)
        {
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Normal; // re-maximize so the taskbar is covered
            WindowState = FormWindowState.Maximized;
        }
        else
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            WindowState = FormWindowState.Maximized;
        }
    }
}
