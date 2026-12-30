; inno-setup-skript fuer den windows-installer von spinshell, aufgerufen ueber scripts/build.ts.
; installiert pro benutzer ohne adminrechte nur spinshell.exe, traegt das ziel in den benutzer-path
; (hkcu\environment\path) ein und entfernt bei der deinstallation nur diesen eintrag.

#ifndef MyAppVersion
  #error MyAppVersion muss gesetzt sein
#endif
#ifndef MySourceDir
  #define MySourceDir "."
#endif

#define MyAppName "spinshell"
#define MyAppExeName "spinshell.exe"
#define MyAppPublisher "xeno"
#define MyAppIcon "..\assets\spinshell.ico"

[Setup]
; feste app-id: updates ersetzen eine vorhandene installation, statt sie zu duplizieren.
AppId={{8F2B4C6D-7E9A-4B1C-9D3E-5F6A7B8C9D0E}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
VersionInfoCompany={#MyAppPublisher}
VersionInfoVersion={#MyAppVersion}
VersionInfoProductName={#MyAppName}
VersionInfoProductVersion={#MyAppVersion}
DefaultDirName={localappdata}\Programs\spinshell
DefaultGroupName=spinshell
SetupIconFile={#MyAppIcon}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputBaseFilename=spinshell-{#MyAppVersion}-windows-x64-setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ChangesEnvironment=yes
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}

[Files]
Source: "{#MySourceDir}\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#MySourceDir}\LICENSE"; DestDir: "{app}"; Flags: ignoreversion

[Code]
const
  EnvKey = 'Environment';

function TrimTrailingBackslash(const S: string): string;
var
  Len: Integer;
begin
  Result := S;
  Len := Length(Result);
  while (Len > 0) and (Result[Len] = '\') do
  begin
    Dec(Len);
  end;
  Result := Copy(Result, 1, Len);
end;

{ true, wenn dir (ohne beachtung der gross-/kleinschreibung und eines abschliessenden backslashs) bereits als eintrag in paths steht. }
function PathContains(const Paths, Dir: string): Boolean;
var
  I, Start: Integer;
  Part: string;
  Target: string;
begin
  Result := False;
  Target := TrimTrailingBackslash(Dir);
  Start := 1;
  for I := 1 to Length(Paths) + 1 do
  begin
    if (I > Length(Paths)) or (Paths[I] = ';') then
    begin
      Part := Copy(Paths, Start, I - Start);
      if (Part <> '') and
         (CompareText(TrimTrailingBackslash(Part), Target) = 0) then
      begin
        Result := True;
        Exit;
      end;
      Start := I + 1;
    end;
  end;
end;

procedure AddToUserPath(const Dir: string);
var
  Paths, NewPaths: string;
begin
  if not RegQueryStringValue(HKCU, EnvKey, 'Path', Paths) then
    Paths := '';
  if PathContains(Paths, Dir) then
  begin
    Log('PATH already contains ' + Dir);
    Exit;
  end;

  if Paths = '' then
    NewPaths := Dir
  else if Paths[Length(Paths)] = ';' then
    NewPaths := Paths + Dir + ';'
  else
    NewPaths := Paths + ';' + Dir;

  if RegWriteExpandStringValue(HKCU, EnvKey, 'Path', NewPaths) then
    Log('Added to PATH: ' + Dir)
  else
    Log('Error writing PATH while adding ' + Dir);
end;

procedure RemoveFromUserPath(const Dir: string);
var
  Paths, NewPaths, Part: string;
  I, Start: Integer;
  Changed, Trailing: Boolean;
  Target: string;
begin
  if not RegQueryStringValue(HKCU, EnvKey, 'Path', Paths) then
  begin
    Log('PATH not found');
    Exit;
  end;

  Target := TrimTrailingBackslash(Dir);
  Trailing := (Length(Paths) > 0) and (Paths[Length(Paths)] = ';');
  NewPaths := '';
  Changed := False;
  Start := 1;
  for I := 1 to Length(Paths) + 1 do
  begin
    if (I > Length(Paths)) or (Paths[I] = ';') then
    begin
      Part := Copy(Paths, Start, I - Start);
      if Part <> '' then
      begin
        if CompareText(TrimTrailingBackslash(Part), Target) = 0 then
          Changed := True
        else
        begin
          if NewPaths <> '' then
            NewPaths := NewPaths + ';';
          NewPaths := NewPaths + Part;
        end;
      end;
      Start := I + 1;
    end;
  end;

  if not Changed then
  begin
    Log('PATH does not contain ' + Dir);
    Exit;
  end;

  if (NewPaths <> '') and Trailing then
    NewPaths := NewPaths + ';';

  if NewPaths = '' then
  begin
    if RegDeleteValue(HKCU, EnvKey, 'Path') then
      Log('Removed empty PATH value')
    else
      Log('Error deleting empty PATH value');
  end
  else if RegWriteExpandStringValue(HKCU, EnvKey, 'Path', NewPaths) then
    Log('Removed from PATH: ' + Dir)
  else
    Log('Error writing PATH while removing ' + Dir);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    AddToUserPath(ExpandConstant('{app}'));
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
    RemoveFromUserPath(ExpandConstant('{app}'));
end;
