import { describe, expect, test } from "bun:test";
import { cliHelpText, cliVersionText, parseCliArgs } from "../src/cli";

describe("CLI-Argumente", () => {
  test("ohne Argumente startet die TUI", () => {
    expect(parseCliArgs([])).toEqual({ kind: "run" });
  });

  test("--help und --version geben Text aus, Unbekanntes endet mit Exit 2", () => {
    expect(parseCliArgs(["--help"])).toEqual({
      kind: "print",
      text: cliHelpText(),
      exitCode: 0,
    });
    expect(parseCliArgs(["-v"])).toEqual({
      kind: "print",
      text: cliVersionText(),
      exitCode: 0,
    });
    const unknown = parseCliArgs(["--wat"]);
    expect(unknown.kind).toBe("print");
    if (unknown.kind === "print") {
      expect(unknown.exitCode).toBe(2);
      expect(unknown.text).toContain("--wat");
    }
  });

  test("--continue/--c/-c sind eigene Modi, nehmen optional eine Session und schließen --daemon aus", () => {
    expect(parseCliArgs(["--continue"])).toEqual({ kind: "continue" });
    expect(parseCliArgs(["--c"])).toEqual({ kind: "continue" });
    expect(parseCliArgs(["-c"])).toEqual({ kind: "continue" });
    expect(parseCliArgs(["-c", "alice@spin-general"])).toEqual({
      kind: "continue",
      session: "alice@spin-general",
    });
    expect(parseCliArgs(["--continue", "s2"])).toEqual({
      kind: "continue",
      session: "s2",
    });
    expect(parseCliArgs(["-c", "a", "b"]).kind).toBe("print");
    expect(parseCliArgs(["--daemon"])).toEqual({ kind: "daemon" });
    const removedStop = parseCliArgs(["--stop"]);
    expect(removedStop.kind).toBe("print");
    if (removedStop.kind === "print") expect(removedStop.exitCode).toBe(2);
    const conflict = parseCliArgs(["--continue", "--daemon"]);
    expect(conflict.kind).toBe("print");
    if (conflict.kind === "print") expect(conflict.exitCode).toBe(2);
    const dirConflict = parseCliArgs(["--continue", "--dir=/tmp/x"]);
    expect(dirConflict.kind).toBe("print");
    if (dirConflict.kind === "print") expect(dirConflict.exitCode).toBe(2);
  });

  test("daemon start|stop|restart|status|session steuert den Hintergrund-Daemon", () => {
    for (const command of [
      "start",
      "stop",
      "restart",
      "status",
      "session",
    ] as const) {
      expect(parseCliArgs(["daemon", command])).toEqual({
        kind: "daemon-control",
        command,
      });
    }
    expect(cliHelpText()).toContain("daemon status");
    expect(cliHelpText()).toContain("daemon session");
    const missing = parseCliArgs(["daemon"]);
    expect(missing.kind).toBe("print");
    if (missing.kind === "print") expect(missing.exitCode).toBe(2);
    const unknown = parseCliArgs(["daemon", "bogus"]);
    expect(unknown.kind).toBe("print");
    if (unknown.kind === "print") expect(unknown.exitCode).toBe(2);
    const conflict = parseCliArgs(["daemon", "start", "--continue"]);
    expect(conflict.kind).toBe("print");
    if (conflict.kind === "print") expect(conflict.exitCode).toBe(2);
  });

  test("--no-daemon startet die TUI ohne Hintergrund-Daemon", () => {
    expect(parseCliArgs(["--no-daemon"])).toEqual({
      kind: "run",
      noDaemon: true,
    });
    expect(cliHelpText()).toContain("--no-daemon");
    for (const args of [
      ["--no-daemon", "--continue"],
      ["--no-daemon", "--daemon"],
      ["--no-daemon", "--install"],
      ["daemon", "start", "--no-daemon"],
      ["--no-daemon", "--dir=/tmp/x"],
      ["--no-daemon", "extra"],
    ]) {
      const action = parseCliArgs(args);
      expect(action.kind).toBe("print");
      if (action.kind === "print") expect(action.exitCode).toBe(2);
    }
  });

  test("--remote waehlt den entfernten daemon fuer run, continue und daemon-steuerung", () => {
    expect(parseCliArgs(["--remote", "alice@example.com"])).toEqual({
      kind: "run",
      remote: "alice@example.com",
    });
    expect(
      parseCliArgs(["--remote=alice@example.com", "-c", "s1"]),
    ).toEqual({
      kind: "continue",
      session: "s1",
      remote: "alice@example.com",
    });
    expect(
      parseCliArgs(["-c", "s1", "--remote", "alice@example.com"]),
    ).toEqual({
      kind: "continue",
      session: "s1",
      remote: "alice@example.com",
    });
    expect(
      parseCliArgs(["daemon", "start", "--remote", "alice@example.com"]),
    ).toEqual({
      kind: "daemon-control",
      command: "start",
      remote: "alice@example.com",
    });
    expect(parseCliArgs(["daemon", "stdio"])).toEqual({
      kind: "daemon-control",
      command: "stdio",
    });
    expect(cliHelpText()).toContain("--remote");
    expect(cliHelpText()).toContain("SPINSHELL_REMOTE_COMMAND");
    for (const args of [
      ["--remote"],
      ["--remote="],
      ["--remote", "-oProxyCommand=id"],
      ["--remote", "host name"],
      ["--remote", "a@b@c"],
      ["--remote", "a", "--remote", "b"],
      ["--remote", "host", "--no-daemon"],
      ["--remote", "host", "--daemon"],
      ["--remote", "host", "--install"],
      ["daemon", "stdio", "--remote", "host"],
    ]) {
      const action = parseCliArgs(args);
      expect(action.kind).toBe("print");
      if (action.kind === "print") expect(action.exitCode).toBe(2);
    }
  });

  test("--install/--uninstall mit optionalem --dir, --dir allein ist ein Fehler", () => {
    expect(parseCliArgs(["--install"])).toEqual({ kind: "install", dir: null });
    expect(parseCliArgs(["--uninstall", "--dir=/opt/spinshell"])).toEqual({
      kind: "uninstall",
      dir: "/opt/spinshell",
    });
    const dirOnly = parseCliArgs(["--dir=/tmp/x"]);
    expect(dirOnly.kind).toBe("print");
    if (dirOnly.kind === "print") expect(dirOnly.exitCode).toBe(2);
  });
});
