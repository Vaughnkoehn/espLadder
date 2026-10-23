; espLadder installer script for Inno Setup 6. Built by tools/build_installer.mjs, which passes the #defines below.
; Per-user install (no administrator needed): the program goes in %LOCALAPPDATA%\Programs\espLadder, the firmware project
; and the user's files in %LOCALAPPDATA%\espLadder (see tools/installer/sync-firmware.mjs for why they are kept apart).
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SourceDir
  #error SourceDir is not defined
#endif

[Setup]
AppId={{6F3A1C52-8D47-4B0E-9C6A-2E7B5D1F0A93}
AppName=espLadder
AppVersion={#AppVersion}
VersionInfoVersion={#AppVersion}
DefaultDirName={autopf}\espLadder
DefaultGroupName=espLadder
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#OutDir}
OutputBaseFilename={#OutName}
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\espLadder.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=no
#ifdef SignCmd
SignTool=sign
SignedUninstaller=yes
#endif

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Dirs]
Name: "{localappdata}\espLadder"

[Icons]
Name: "{group}\espLadder"; Filename: "{app}\espLadder.exe"; Comment: "Open the espLadder editor"
Name: "{group}\My espLadder files"; Filename: "{localappdata}\espLadder"; Comment: "The firmware project, libraries and board definitions"
Name: "{group}\Install firmware tools (PlatformIO)"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\app\tools\install-platformio.ps1"" -Pause"; Comment: "Only needed to build firmware and flash a board over USB"
Name: "{group}\Quit espLadder"; Filename: "{app}\espLadder.exe"; Parameters: "--quit"
Name: "{group}\Uninstall espLadder"; Filename: "{uninstallexe}"
Name: "{autodesktop}\espLadder"; Filename: "{app}\espLadder.exe"; Tasks: desktopicon

[Run]
; makes the firmware folder now, so the shortcut above has something in it and a problem shows up at install time
Filename: "{app}\runtime\espLadder-helper.exe"; Parameters: """{app}\app\launcher\launch.mjs"" --prepare"; Flags: runhidden; StatusMsg: "Preparing your firmware folder..."
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\app\tools\install-platformio.ps1"" -Pause"; Check: WantPio; StatusMsg: "Installing PlatformIO (this can take several minutes)..."
Filename: "{app}\espLadder.exe"; Description: "Open espLadder now"; Flags: postinstall nowait skipifsilent
; an update installing itself passes /RELAUNCH=1, so espLadder comes back by itself. The line above is skipped
; in a silent install, which is what an update is.
Filename: "{app}\espLadder.exe"; Flags: nowait; Check: WantRelaunch

[UninstallRun]
Filename: "{app}\espLadder.exe"; Parameters: "--quit"; Flags: runhidden; RunOnceId: "QuitEspLadder"

[Code]
var
  ToolsPage: TWizardPage;
  PioBox: TNewCheckBox;
  PioFound, PythonFound: Boolean;

function RunOk(const Cmd: String): Boolean;
var rc: Integer;
begin
  Result := Exec(ExpandConstant('{cmd}'), '/C ' + Cmd, '', SW_HIDE, ewWaitUntilTerminated, rc) and (rc = 0);
end;

function WantPio: Boolean;
begin
  Result := Assigned(PioBox) and PioBox.Checked and PioBox.Enabled;
end;

function WantRelaunch: Boolean;
begin
  Result := ExpandConstant('{param:RELAUNCH|0}') = '1';
end;

procedure StopRunningApp;
var rc: Integer; exe: String;
begin
  exe := ExpandConstant('{app}\espLadder.exe');
  if FileExists(exe) then begin
    Exec(exe, '--quit', '', SW_HIDE, ewWaitUntilTerminated, rc);
    Sleep(1500);
  end;
end;

procedure InitializeWizard;
var note: TNewStaticText;
begin
  PioFound := FileExists(ExpandConstant('{%USERPROFILE}\.platformio\penv\Scripts\pio.exe')) or RunOk('where pio');
  PythonFound := RunOk('py -3 -c "import sys;sys.exit(sys.version_info[0]<3 or sys.version_info[1]<8)"')
    or RunOk('python -c "import sys;sys.exit(sys.version_info[0]<3 or sys.version_info[1]<8)"')
    or RunOk('python3 -c "import sys;sys.exit(sys.version_info[0]<3 or sys.version_info[1]<8)"');
  ToolsPage := CreateCustomPage(wpSelectTasks, 'Firmware tools', 'Optional: only needed to build firmware and flash a board over USB.');
  note := TNewStaticText.Create(ToolsPage);
  note.Parent := ToolsPage.Surface;
  note.AutoSize := False;
  note.WordWrap := True;
  note.Width := ToolsPage.SurfaceWidth;
  note.Height := ScaleY(110);
  PioBox := TNewCheckBox.Create(ToolsPage);
  PioBox.Parent := ToolsPage.Surface;
  PioBox.Top := note.Top + note.Height + ScaleY(8);
  PioBox.Width := ToolsPage.SurfaceWidth;
  PioBox.Checked := False;
  if PioFound then begin
    note.Caption := 'PlatformIO was found on this computer, so firmware builds and USB flashing will work.' + #13#10#13#10 + 'Writing ladder logic and downloading it to a board over WiFi needs nothing more.';
    PioBox.Caption := 'PlatformIO is already installed';
    PioBox.Enabled := False;
  end else if PythonFound then begin
    note.Caption := 'PlatformIO was not found. You do not need it to write ladder logic or to download it to a board over WiFi.' + #13#10#13#10 + 'You do need it to build firmware and flash a board over USB. Installing it downloads about 100 MB now, and about 1 GB more the first time you build firmware. You can also do this later from the Start Menu.';
    PioBox.Caption := 'Install PlatformIO now (needs an internet connection, takes several minutes)';
  end else begin
    note.Caption := 'PlatformIO was not found, and neither was Python, which PlatformIO needs. You do not need either to write ladder logic or to download it to a board over WiFi.' + #13#10#13#10 + 'To build firmware and flash a board over USB, install Python 3.8 or newer from python.org (tick "Add python.exe to PATH"), then use Start Menu, espLadder, Install firmware tools.';
    PioBox.Caption := 'Python is not installed, so PlatformIO cannot be installed yet';
    PioBox.Enabled := False;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopRunningApp;
  Result := '';
end;

function InitializeUninstall: Boolean;
begin
  StopRunningApp;
  Result := True;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var dir: String;
begin
  if (CurUninstallStep = usPostUninstall) and not UninstallSilent then begin
    dir := ExpandConstant('{localappdata}\espLadder');
    if DirExists(dir) and (MsgBox('Also delete your espLadder files (firmware project, libraries and board definitions you added, and the saved backups)?' + #13#10#13#10 + dir + #13#10#13#10 + 'Choose No to keep them for a later install.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES) then
      DelTree(dir, True, True, True);
  end;
end;
