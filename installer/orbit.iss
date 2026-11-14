; Orbit installer (Inno Setup 6). Built by the workflow with:
;   iscc /DAppVersion=1.2.3 /DSourceExe=target\release\orbit.exe installer\orbit.iss
; Installs for the current person by default (no administrator needed, so Orbit can also update
; itself), or for everyone if the wizard is run as administrator.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SourceExe
  #define SourceExe "..\target\release\orbit.exe"
#endif

[Setup]
AppId={{6F0B8D52-3C1E-4B7A-9A52-360D1617B1A0}
AppName=Orbit
AppVersion={#AppVersion}
AppVerName=Orbit {#AppVersion}
AppPublisher=360Digital, Co.
AppPublisherURL=https://360-search.com
AppSupportURL=https://360-search.com
AppUpdatesURL=https://360-search.com
VersionInfoVersion={#AppVersion}.0
VersionInfoCompany=360Digital, Co.
VersionInfoDescription=Orbit web browser setup
DefaultDirName={autopf}\Orbit
DefaultGroupName=Orbit
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
LicenseFile=..\LICENSE
SetupIconFile=..\assets\orbit.ico
UninstallDisplayIcon={app}\orbit.exe
WizardImageFile=..\assets\wizard-side.bmp
WizardSmallImageFile=..\assets\wizard-small.bmp
WizardStyle=classic
Compression=lzma2/max
SolidCompression=yes
CloseApplications=yes
RestartApplications=no
OutputDir=Output
OutputBaseFilename=Orbit-Setup

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked
Name: "defaultapps"; Description: "Show the Windows default apps page afterwards, so I can choose Orbit as my default browser"; GroupDescription: "Default browser:"; Flags: unchecked

[Files]
Source: "{#SourceExe}"; DestDir: "{app}"; DestName: "orbit.exe"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\CREDITS.md"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\Orbit"; Filename: "{app}\orbit.exe"
Name: "{autodesktop}\Orbit"; Filename: "{app}\orbit.exe"; Tasks: desktopicon

[Registry]
; Makes Orbit show up in Windows' list of browsers (Settings, Apps, Default apps).
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Orbit"; ValueType: string; ValueName: ""; ValueData: "Orbit"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Orbit\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "Orbit"
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Orbit\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "Orbit, the web browser from 360Digital, Co."
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Orbit\Capabilities"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: "{app}\orbit.exe,0"
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Orbit\Capabilities\URLAssociations"; ValueType: string; ValueName: "http"; ValueData: "OrbitURL"
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Orbit\Capabilities\URLAssociations"; ValueType: string; ValueName: "https"; ValueData: "OrbitURL"
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Orbit\Capabilities\FileAssociations"; ValueType: string; ValueName: ".htm"; ValueData: "OrbitHTML"
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Orbit\Capabilities\FileAssociations"; ValueType: string; ValueName: ".html"; ValueData: "OrbitHTML"
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Orbit\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\orbit.exe,0"
Root: HKA; Subkey: "Software\Clients\StartMenuInternet\Orbit\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\orbit.exe"""
Root: HKA; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "Orbit"; ValueData: "Software\Clients\StartMenuInternet\Orbit\Capabilities"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\OrbitURL"; ValueType: string; ValueName: ""; ValueData: "Orbit URL"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\OrbitURL"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKA; Subkey: "Software\Classes\OrbitURL\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\orbit.exe,0"
Root: HKA; Subkey: "Software\Classes\OrbitURL\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\orbit.exe"" ""%1"""
Root: HKA; Subkey: "Software\Classes\OrbitHTML"; ValueType: string; ValueName: ""; ValueData: "Orbit HTML Document"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\OrbitHTML\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\orbit.exe,0"
Root: HKA; Subkey: "Software\Classes\OrbitHTML\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\orbit.exe"" ""%1"""

[Run]
Filename: "ms-settings:defaultapps"; Description: "Default apps"; Flags: shellexec nowait skipifsilent; Tasks: defaultapps
Filename: "{app}\orbit.exe"; Description: "{cm:LaunchProgram,Orbit}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; The updater leaves these next to the program while it swaps files.
Type: files; Name: "{app}\orbit.exe.old"
Type: files; Name: "{app}\orbit.exe.new"
