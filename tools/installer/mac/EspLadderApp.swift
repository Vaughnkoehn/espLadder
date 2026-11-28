// espLadder for Mac: the editor in a window of its own, with its own Dock icon and menu bar.
//
// This is only a thin shell. The editor is the same web page the Windows build and the browser use, served by the
// espLadder helper (Node) on http://localhost:9091. The shell
//   1. starts the helper through the bundled Node and launcher/launch.mjs (or reuses one that is already running),
//   2. shows the editor in a WKWebView (the system's own WebKit, so nothing like Chromium is bundled), and
//   3. stops the helper again when the app quits, but only if it started it.
// USB serial does not need a browser feature: the helper owns the port (see helper/serialbridge.py).
//
// Development: ESPLADDER_URL=http://localhost:9091 opens a window on a helper you started yourself (npm start) and
// starts nothing. ESPLADDER_NODE and ESPLADDER_LAUNCH override the bundled Node and launcher.
import Cocoa
import WebKit

let defaultPort = Int(ProcessInfo.processInfo.environment["PORT"] ?? "") ?? 9091

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
  var window: NSWindow?
  var web: WKWebView!
  var helper: Process?
  var ownsHelper = false
  var ready = false
  var quitting = false
  var lastError = ""
  var downloads = Set<WKDownload>()
  var baseURL = URL(string: "http://localhost:\(defaultPort)")!
  let supportDir = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/espLadder")

  // ---------- start ----------

  func applicationDidFinishLaunching(_ note: Notification) {
    buildMenu()
    let env = ProcessInfo.processInfo.environment
    if let u = env["ESPLADDER_URL"], let url = URL(string: u) {   // development: somebody else runs the helper
      baseURL = url
      showWindow()
      return
    }
    startHelper()
  }

  func startHelper() {
    let env = ProcessInfo.processInfo.environment
    let res = Bundle.main.resourceURL
    let node = env["ESPLADDER_NODE"] ?? res?.appendingPathComponent("runtime/node").path ?? ""
    let script = env["ESPLADDER_LAUNCH"] ?? res?.appendingPathComponent("app/launcher/launch.mjs").path ?? ""
    guard FileManager.default.isExecutableFile(atPath: node), FileManager.default.fileExists(atPath: script) else {
      fail("espLadder is missing its helper program (\(node.isEmpty ? "runtime/node" : node)). Download espLadder again.")
      return
    }
    try? FileManager.default.createDirectory(at: supportDir.appendingPathComponent("logs"), withIntermediateDirectories: true)
    let logURL = supportDir.appendingPathComponent("logs/helper.out")
    FileManager.default.createFile(atPath: logURL.path, contents: nil)
    let log = try? FileHandle(forWritingTo: logURL)

    let p = Process()
    p.executableURL = URL(fileURLWithPath: node)
    p.arguments = [script, "--no-open"]
    var penv = env
    penv["ESPLADDER_SHELL"] = "1"   // tells the helper that this shell can install an update (helper/update.mjs canApply)
    p.environment = penv
    let pipe = Pipe()
    p.standardOutput = pipe
    p.standardError = pipe
    var buf = Data()
    pipe.fileHandleForReading.readabilityHandler = { [weak self] h in
      let d = h.availableData
      if d.isEmpty { h.readabilityHandler = nil; return }
      log?.write(d)
      buf.append(d)
      while let nl = buf.firstIndex(of: 0x0A) {
        let line = String(decoding: buf[buf.startIndex..<nl], as: UTF8.self).trimmingCharacters(in: .whitespaces)
        buf.removeSubrange(buf.startIndex...nl)
        DispatchQueue.main.async { self?.helperLine(line) }
      }
    }
    p.terminationHandler = { [weak self] proc in
      DispatchQueue.main.async { self?.helperExited(proc.terminationStatus) }
    }
    do { try p.run() } catch { fail("espLadder could not start its helper: \(error.localizedDescription)"); return }
    helper = p
    // nothing said READY in time
    DispatchQueue.main.asyncAfter(deadline: .now() + 45) { [weak self] in
      guard let self = self, !self.ready, !self.quitting else { return }
      self.fail(self.lastError.isEmpty ? "espLadder did not start. Details are in \(logURL.path)" : self.lastError)
    }
  }

  func helperLine(_ line: String) {
    if line == "READY" { ownsHelper = true; becameReady() }
    else if line == "ALREADY-RUNNING" { ownsHelper = false; becameReady() }
    else if line.hasPrefix("ERROR:") { lastError = String(line.dropFirst(6)).trimmingCharacters(in: .whitespaces) }
    else if line.hasPrefix("UPDATE-RUN ") { applyUpdate(zip: String(line.dropFirst(11)).trimmingCharacters(in: .whitespaces)) }
  }

  // ---------- updates ----------
  // The helper has downloaded a new espLadder zip and checked its SHA-256 against the release's. This unpacks it, checks
  // it really is this app, then hands over to a small script that waits for this process to end, swaps the .app (the old
  // one is kept in Application Support/espLadder/app-backup) and opens the new one. If this copy cannot be replaced
  // (a folder it may not write to) nothing is touched and the zip is shown in Finder.
  var updating = false
  func applyUpdate(zip: String) {
    if updating { return }
    updating = true
    let fm = FileManager.default
    let target = Bundle.main.bundleURL
    let parent = target.deletingLastPathComponent()
    guard target.pathExtension == "app", fm.isWritableFile(atPath: parent.path) else {
      manualUpdate(zip, "espLadder cannot replace itself in \(parent.path) (the folder is read only for you).")
      return
    }
    let work = supportDir.appendingPathComponent("updates/unpack")
    try? fm.removeItem(at: work)
    try? fm.createDirectory(at: work, withIntermediateDirectories: true)
    DispatchQueue.global().async {
      let d = Process()
      d.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
      d.arguments = ["-x", "-k", zip, work.path]
      var unzipped = false
      do { try d.run(); d.waitUntilExit(); unzipped = d.terminationStatus == 0 } catch { unzipped = false }
      let newApp = work.appendingPathComponent("espLadder/espLadder.app")
      let b = Bundle(url: newApp)
      let good = unzipped && b?.bundleIdentifier == Bundle.main.bundleIdentifier
        && fm.isExecutableFile(atPath: newApp.appendingPathComponent("Contents/MacOS/espLadder").path)
      DispatchQueue.main.async {
        if good { self.swapAndRelaunch(newApp: newApp, work: work, zip: zip) }
        else { self.manualUpdate(zip, "The downloaded file did not unpack to an espLadder app.") }
      }
    }
  }

  func swapAndRelaunch(newApp: URL, work: URL, zip: String) {
    let script = supportDir.appendingPathComponent("updates/swap.sh")
    let log = supportDir.appendingPathComponent("logs/update.log").path
    let body = """
    #!/bin/sh
    PID="$1"; NEW="$2"; OLD="$3"; BAK="$4"; WORK="$5"; ZIP="$6"
    exec >>"$7" 2>&1
    echo "--- update $(date)"
    i=0; while kill -0 "$PID" 2>/dev/null && [ $i -lt 150 ]; do sleep 0.2; i=$((i+1)); done
    rm -rf "$BAK"; mkdir -p "$(dirname "$BAK")"
    if ! mv "$OLD" "$BAK"; then echo "could not move the old app away"; open "$OLD"; exit 1; fi
    if ! mv "$NEW" "$OLD"; then echo "could not put the new app in place, putting the old one back"; mv "$BAK" "$OLD"; open "$OLD"; exit 1; fi
    xattr -dr com.apple.quarantine "$OLD" 2>/dev/null
    rm -rf "$WORK"; rm -f "$ZIP"
    open "$OLD"
    echo "updated"
    """
    do {
      try body.write(to: script, atomically: true, encoding: .utf8)
      let p = Process()
      p.executableURL = URL(fileURLWithPath: "/bin/sh")
      p.arguments = [script.path, String(ProcessInfo.processInfo.processIdentifier), newApp.path, Bundle.main.bundleURL.path,
                     supportDir.appendingPathComponent("app-backup/espLadder.app").path, work.path, zip, log]
      p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice; p.standardInput = FileHandle.nullDevice
      try p.run()
    } catch { manualUpdate(zip, "The update could not be started: \(error.localizedDescription)"); return }
    quitting = true
    NSApp.terminate(nil)   // applicationWillTerminate stops the helper; the script waits for this process to be gone
  }

  func manualUpdate(_ zip: String, _ why: String) {
    updating = false
    NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: zip)])
    let a = NSAlert()
    a.messageText = "espLadder could not update itself"
    a.informativeText = why + " The new version is in the Finder window that just opened: quit espLadder and drag the espLadder.app inside it over this one."
    a.addButton(withTitle: "OK")
    a.runModal()
  }

  func becameReady() {
    if ready { return }
    ready = true
    showWindow()
  }

  func helperExited(_ status: Int32) {
    if quitting { return }
    if !ready { fail(lastError.isEmpty ? "espLadder did not start (code \(status)). Details are in \(supportDir.path)/logs/helper.out" : lastError); return }
    if ownsHelper {
      let a = NSAlert()
      a.messageText = "espLadder's helper stopped"
      a.informativeText = "Your project is still in the window, but it can no longer reach boards or USB. Quit and open espLadder again. Details are in \(supportDir.path)/logs/helper.out"
      a.addButton(withTitle: "Quit")
      a.runModal()
      NSApp.terminate(nil)
    }
  }

  func fail(_ text: String) {
    quitting = true
    let a = NSAlert()
    a.alertStyle = .warning
    a.messageText = "espLadder"
    a.informativeText = text
    a.addButton(withTitle: "OK")
    a.runModal()
    NSApp.terminate(nil)
  }

  func applicationWillTerminate(_ note: Notification) {
    quitting = true
    if ownsHelper, let h = helper, h.isRunning {
      h.terminate()
      let end = Date().addingTimeInterval(3)
      while h.isRunning && Date() < end { Thread.sleep(forTimeInterval: 0.05) }
    }
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }

  // ---------- window ----------

  func showWindow() {
    let cfg = WKWebViewConfiguration()
    cfg.websiteDataStore = .default()   // keeps the open project, theme and board addresses between runs
    web = WKWebView(frame: .zero, configuration: cfg)
    web.navigationDelegate = self
    web.uiDelegate = self
    if #available(macOS 13.3, *) { web.isInspectable = true }
    let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1500, height: 950),
                     styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    w.title = "espLadder"
    w.contentView = web
    w.minSize = NSSize(width: 800, height: 520)
    w.center()
    w.setFrameAutosaveName("espLadderMain")   // restores the size and place the user left it at
    w.isReleasedWhenClosed = false
    window = w
    web.load(URLRequest(url: baseURL))
    NSApp.activate(ignoringOtherApps: true)
    w.makeKeyAndOrderFront(nil)
  }

  func isInternal(_ u: URL) -> Bool {
    guard let h = u.host?.lowercased() else { return false }
    return (h == "localhost" || h == "127.0.0.1") && (u.port ?? 80) == (baseURL.port ?? 80)
  }

  // ---------- navigation: the editor stays here, other sites go to the browser ----------

  func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    if action.shouldPerformDownload { decisionHandler(.download); return }
    guard let url = action.request.url else { decisionHandler(.cancel); return }
    if ["blob", "about", "data"].contains(url.scheme ?? "") || isInternal(url) { decisionHandler(.allow); return }
    if action.navigationType == .linkActivated || action.targetFrame == nil {
      NSWorkspace.shared.open(url)
      decisionHandler(.cancel)
      return
    }
    decisionHandler(.allow)
  }

  func webView(_ w: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
    if let http = response.response as? HTTPURLResponse,
       (http.value(forHTTPHeaderField: "Content-Disposition") ?? "").lowercased().hasPrefix("attachment") {
      decisionHandler(.download); return
    }
    decisionHandler(response.canShowMIMEType ? .allow : .download)
  }

  func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { adopt(download) }
  func webView(_ w: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { adopt(download) }
  func adopt(_ d: WKDownload) { d.delegate = self; downloads.insert(d) }

  func webView(_ w: WKWebView, didFailProvisionalNavigation nav: WKNavigation!, withError error: Error) {
    let ns = error as NSError
    if ns.code == NSURLErrorCancelled { return }
    w.loadHTMLString("<body style='font:15px -apple-system;padding:40px'><h2>espLadder could not load the editor</h2><p>\(ns.localizedDescription)</p><p>Press Command-R to try again.</p></body>", baseURL: nil)
  }

  // ---------- downloads: the editor saves projects and hex files with a normal Save dialog ----------

  func download(_ d: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
    let panel = NSSavePanel()
    panel.nameFieldStringValue = suggestedFilename
    panel.canCreateDirectories = true
    let done: (NSApplication.ModalResponse) -> Void = { r in
      guard r == .OK, let url = panel.url else { completionHandler(nil); return }
      try? FileManager.default.removeItem(at: url)   // the panel already asked about replacing; WKDownload refuses an existing file
      completionHandler(url)
    }
    if let w = window { panel.beginSheetModal(for: w, completionHandler: done) } else { done(panel.runModal()) }
  }
  func downloadDidFinish(_ d: WKDownload) { downloads.remove(d) }
  func download(_ d: WKDownload, didFailWithError error: Error, resumeData: Data?) {
    downloads.remove(d)
    if (error as NSError).code == NSURLErrorCancelled { return }
    let a = NSAlert(); a.messageText = "The file was not saved"; a.informativeText = error.localizedDescription; a.runModal()
  }

  // ---------- page dialogs: alert, confirm, prompt and file pickers ----------

  func webView(_ w: WKWebView, createWebViewWith cfg: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let u = action.request.url, !isInternal(u) { NSWorkspace.shared.open(u) }
    return nil
  }

  func sheet(_ a: NSAlert, _ done: @escaping (NSApplication.ModalResponse) -> Void) {
    if let w = window { a.beginSheetModal(for: w, completionHandler: done) } else { done(a.runModal()) }
  }
  func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) {
    let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK")
    sheet(a) { _ in completionHandler() }
  }
  func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
    let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
    sheet(a) { completionHandler($0 == .alertFirstButtonReturn) }
  }
  func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
    let a = NSAlert(); a.messageText = prompt; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
    let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 300, height: 24)); field.stringValue = defaultText ?? ""
    a.accessoryView = field
    sheet(a) { completionHandler($0 == .alertFirstButtonReturn ? field.stringValue : nil) }
  }
  func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
    let panel = NSOpenPanel()
    panel.allowsMultipleSelection = p.allowsMultipleSelection
    panel.canChooseDirectories = p.allowsDirectories
    let done: (NSApplication.ModalResponse) -> Void = { completionHandler($0 == .OK ? panel.urls : nil) }
    if let w = window { panel.beginSheetModal(for: w, completionHandler: done) } else { done(panel.runModal()) }
  }

  // ---------- menu bar ----------

  @objc func reload(_ s: Any?) { web?.reload() }
  @objc func zoomIn(_ s: Any?) { web?.pageZoom = min(3, web.pageZoom * 1.1) }
  @objc func zoomOut(_ s: Any?) { web?.pageZoom = max(0.4, web.pageZoom / 1.1) }
  @objc func zoomReset(_ s: Any?) { web?.pageZoom = 1 }
  @objc func openLogs(_ s: Any?) { NSWorkspace.shared.open(supportDir.appendingPathComponent("logs")) }
  @objc func openData(_ s: Any?) { NSWorkspace.shared.open(supportDir) }

  func buildMenu() {
    let main = NSMenu()
    func add(_ menu: NSMenu, _ title: String, _ sel: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command, target: AnyObject? = nil) {
      let i = NSMenuItem(title: title, action: sel, keyEquivalent: key)
      i.keyEquivalentModifierMask = mods
      if let t = target { i.target = t }
      menu.addItem(i)
    }
    func submenu(_ title: String) -> NSMenu {
      let item = NSMenuItem(); main.addItem(item)
      let m = NSMenu(title: title); item.submenu = m
      return m
    }
    let app = submenu("espLadder")
    add(app, "About espLadder", #selector(NSApplication.orderFrontStandardAboutPanel(_:)))
    app.addItem(.separator())
    add(app, "Hide espLadder", #selector(NSApplication.hide(_:)), "h")
    add(app, "Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option])
    add(app, "Show All", #selector(NSApplication.unhideAllApplications(_:)))
    app.addItem(.separator())
    add(app, "Quit espLadder", #selector(NSApplication.terminate(_:)), "q")

    let edit = submenu("Edit")
    add(edit, "Undo", Selector(("undo:")), "z")
    add(edit, "Redo", Selector(("redo:")), "z", [.command, .shift])
    edit.addItem(.separator())
    add(edit, "Cut", #selector(NSText.cut(_:)), "x")
    add(edit, "Copy", #selector(NSText.copy(_:)), "c")
    add(edit, "Paste", #selector(NSText.paste(_:)), "v")
    add(edit, "Select All", #selector(NSText.selectAll(_:)), "a")

    let view = submenu("View")
    add(view, "Reload", #selector(reload(_:)), "r", target: self)
    view.addItem(.separator())
    add(view, "Actual Size", #selector(zoomReset(_:)), "0", target: self)
    add(view, "Zoom In", #selector(zoomIn(_:)), "=", target: self)
    add(view, "Zoom Out", #selector(zoomOut(_:)), "-", target: self)
    view.addItem(.separator())
    add(view, "Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])

    let win = submenu("Window")
    add(win, "Minimize", #selector(NSWindow.performMiniaturize(_:)), "m")
    add(win, "Zoom", #selector(NSWindow.performZoom(_:)))
    NSApp.windowsMenu = win

    let help = submenu("Help")
    add(help, "Show Logs in Finder", #selector(openLogs(_:)), target: self)
    add(help, "Show Data Folder in Finder", #selector(openData(_:)), target: self)
    NSApp.helpMenu = help

    NSApp.mainMenu = main
  }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
