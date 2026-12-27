[Setup]
AppId={{97698E7B-67A2-43C7-99F5-1724DE3BAAA1}
AppName=元旦联欢
AppVersion={#AppVersion}
AppPublisher=JHCWColin
DefaultDirName={localappdata}\Programs\元旦联欢
DefaultGroupName=元旦联欢
DisableProgramGroupPage=yes
DisableDirPage=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern
OutputDir=..\dist\installer
OutputBaseFilename=元旦联欢-{#AppVersion}-Windows-x64
Compression=lzma2/fast
SolidCompression=no
UninstallDisplayIcon={app}\元旦联欢.exe
SetupLogging=no
CloseApplications=no

[Languages]
Name: "zhcn"; MessagesFile: "ChineseSimplified.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "快捷方式"

[Files]
Source: "{#Payload}\*"; Excludes: "programs\*,music\*,题库.json,*.gitkeep"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#Payload}\programs\*"; Excludes: "*.gitkeep"; DestDir: "{app}\programs"; Flags: ignoreversion nocompression recursesubdirs createallsubdirs
Source: "{#Payload}\music\*"; Excludes: "*.gitkeep"; DestDir: "{app}\music"; Flags: ignoreversion nocompression recursesubdirs createallsubdirs
Source: "{#Payload}\题库.json"; DestDir: "{app}"; Flags: onlyifdoesntexist uninsneveruninstall

[Icons]
Name: "{group}\元旦联欢"; Filename: "{app}\元旦联欢.exe"; WorkingDir: "{app}"
Name: "{group}\节目视频"; Filename: "{app}\programs"
Name: "{group}\主持人操作指南"; Filename: "{app}\使用说明.md"
Name: "{autodesktop}\元旦联欢"; Filename: "{app}\元旦联欢.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\元旦联欢.exe"; Description: "启动元旦联欢"; Flags: postinstall nowait skipifsilent unchecked
