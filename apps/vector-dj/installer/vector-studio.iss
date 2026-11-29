#ifndef SourceDir
  #error Supply /DSourceDir=absolute-path-to-verified-electron-package
#endif
#define AppName "VECTOR DJ Studio"
#define AppVersion "0.1.0"
#define ExeName "VECTOR DJ Studio.exe"
[Setup]
AppId={{B6262A0E-4CBD-4C2D-B31D-2F7284145DCE}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=VECTOR DJ Studio
DefaultDirName={localappdata}\Programs\VECTOR DJ Studio
DefaultGroupName=VECTOR DJ Studio
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputBaseFilename=VECTOR-DJ-Studio-{#AppVersion}-Setup-UNSIGNED
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\{#ExeName}
CloseApplications=yes
RestartApplications=no
DisableProgramGroupPage=yes
UsePreviousAppDir=yes
SetupLogging=yes
[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked
[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs; Excludes: "*.pdb,*.map"
[Icons]
Name: "{group}\VECTOR DJ Studio"; Filename: "{app}\{#ExeName}"
Name: "{autodesktop}\VECTOR DJ Studio"; Filename: "{app}\{#ExeName}"; Tasks: desktopicon
[Run]
Filename: "{app}\{#ExeName}"; Description: "Launch VECTOR DJ Studio"; Flags: nowait postinstall skipifsilent
