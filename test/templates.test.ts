
import { describe, expect, test } from "bun:test";
import { parseSettings, serializeSettings } from "../src/app/persistence";
import {
  applyNicknameTemplate,
  defaultTemplate,
  formatFeedbackText,
  formatTemplateById,
  parseTemplateOverrides,
  previewTemplate,
  renderNicknameSegments,
  resolveEntryTemplate,
  resolveTemplate,
  templateSignature,
  templateVariables,
  updateTemplateOverride,
} from "../src/app/templates";

describe("templates", () => {
  test("renders placeholders literally and formats nicks through the global template", () => {
    expect(applyNicknameTemplate("Alice", "<${user}>", "en")).toBe("<Alice>");
    expect(applyNicknameTemplate("Alice", "{nick}", "en")).toBe("Alice");
    expect(
      renderNicknameSegments("Alice", "<${user}>").map((segment) => [
        segment.kind,
        segment.text,
      ]),
    ).toEqual([
      ["nickWrapper", "<"],
      ["nick", "Alice"],
      ["nickWrapper", ">"],
    ]);

    const resolved = resolveEntryTemplate(
      {
        type: "system",
        key: "room.userJoined",
        params: { nick: "*Velinelle*", room: "singletreff" },
      },
      {
        nickname: "<${user}>",
        "room.userJoined": "[User ${user} joined channel #${room}.]",
      },
      "en",
    );
    expect(resolved.id).toBe("room.userJoined");
    expect(resolved.text).toBe(
      "[User <*Velinelle*> joined channel #singletreff.]",
    );
    expect(
      resolved.segments
        .filter((segment) => segment.kind === "nick")
        .map((segment) => segment.text),
    ).toEqual(["*Velinelle*"]);
    expect(
      resolved.segments
        .filter((segment) => segment.kind === "bracket")
        .map((segment) => segment.text),
    ).toEqual(["[", "]"]);

    expect(
      formatTemplateById(
        "chat.message",
        { nick: "Alice", text: "${nick} [x] <b>" },
        { nickname: "${user}", "chat.message": "${nick}: ${text}" },
        "en",
      ),
    ).toBe("Alice: ${nick} [x] <b>");

    expect(
      formatTemplateById(
        "room.usersIdle",
        { nicks: ["Alice", "Bob"] },
        { nickname: "<${user}>", "room.usersIdle": "${nicks} gone" },
        "en",
      ),
    ).toBe("<Alice> and <Bob> gone");

    expect(
      formatTemplateById(
        "room.warned.other",
        { user: "-", op: "Bob" },
        { nickname: "<${user}>", "room.warned.other": "${op} | ${user}" },
        "en",
      ),
    ).toBe("<Bob> | -");

    expect(
      resolveEntryTemplate(
        {
          type: "system",
          key: "room.userJoined",
          params: { nick: "Alice", room: "lobby" },
        },
        {
          nickname: "${user}",
          "room.userJoined":
            "${user}@${room} ${unknown} {also} ${text}",
        },
        "en",
      ).text,
    ).toBe("Alice@lobby ${unknown} {also} ${text}");
    expect(templateSignature({ nickname: "${user}" }, "en")).not.toBe(
      templateSignature({}, "en"),
    );
  });

  test("resolves localized defaults, previews, variables and now playing feedback", () => {
    expect(defaultTemplate("nickname", "en")).toBe("<${user}>");
    expect(defaultTemplate("room.userJoined", "en")).toBe(
      "[${nick} joined the room.]",
    );
    expect(defaultTemplate("chat.notice", "en")).toBe("Notice ${text}");
    expect(defaultTemplate("dialog.newIncoming", "en")).toBe(
      "Notice ${nick} started a private dialog with you.",
    );
    expect(
      resolveTemplate("room.userJoined", { "room.userJoined": "   " }, "en"),
    ).toBe("[${nick} joined the room.]");
    expect(
      resolveTemplate("room.userJoined", { "room.userJoined": "X" }, "en"),
    ).toBe("X");

    expect(previewTemplate("nickname", "[${user}]", "<${user}>")).toBe(
      "[Alice]",
    );
    expect(
      previewTemplate(
        "room.userJoined",
        "[User ${user} joined channel #${room}.]",
        "<${user}>",
      ),
    ).toBe("[User <Alice> joined channel #lobby.]");
    expect(templateVariables("room.userJoined")).toEqual([
      "room",
      "nick",
      "user",
    ]);
    expect(templateVariables("command.np.playing")).toEqual([
      "title",
      "artist",
    ]);

    expect(
      formatFeedbackText(
        { key: "command.np.playing", params: { title: "Song", artist: "Artist" } },
        { "command.np.playing": "${artist} - ${title}" },
      ),
    ).toBe("Artist - Song");
  });

  test("sanitizes, updates and persists only custom template overrides", () => {
    expect(
      parseTemplateOverrides({
        nickname: "[${user}]",
        "room.userJoined": "X",
        unbekannt: "Y",
        "chat.message": "   ",
      }),
    ).toEqual({ nickname: "[${user}]", "room.userJoined": "X" });
    expect(
      updateTemplateOverride(undefined, "nickname", "${user}"),
    ).toEqual({ nickname: "${user}" });
    expect(
      updateTemplateOverride({ nickname: "[${user}]" }, "nickname", "  "),
    ).toEqual({});
    expect(
      parseSettings({
        templates: {
          nickname: "${user}",
          bogus: "x",
          "chat.notice": "   ",
        },
      }),
    ).toEqual({ templates: { nickname: "${user}" } });
    expect(parseSettings({ templates: "x" })).toEqual({});
    expect(
      JSON.parse(
        serializeSettings({
          profiles: { tester: { templates: { nickname: "${user}" } } },
        }),
      ),
    ).toEqual({
      profiles: { tester: { templates: { nickname: "${user}" } } },
    });
  });
});
