
export const HUE_NAMES = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "cyan",
  "blue",
  "purple",
  "pink",
] as const;

export type HueName = (typeof HUE_NAMES)[number];

export const HUE_STEPS = [
  100, 200, 300, 400, 500, 600, 700, 800, 900,
] as const;

export type HueStep = (typeof HUE_STEPS)[number];

export type HueScale = Record<HueStep, string>;

export type ThemeVariant = "dark" | "light";

export interface ActionTokens {
  base: string;
  text: string;
  $hovered: string;
  $focused: string;
  $selected: string;
  $disabled: string;
}

export interface TextTokens {
  base: string;
  muted: string;
  faint: string;
  selection: string;
}

export interface BackgroundTokens {
  base: string;
  raised: string;
  overlay: string;
  input: string;
  hovered: string;
  selected: string;
}

export interface BorderTokens {
  base: string;
  muted: string;
  focused: string;
  selected: string;
}

export interface ScrollbarTokens {
  track: string;
  thumb: string;
  thumbHovered: string;
  thumbActive: string;
}

export interface DiffTokens {
  added: string;
  removed: string;
  context: string;
  addedBackground: string;
  removedBackground: string;
  header: string;
}

export interface SyntaxTokens {
  keyword: string;
  string: string;
  number: string;
  comment: string;
  function: string;
  variable: string;
  type: string;
  operator: string;
  punctuation: string;
  constant: string;
  tag: string;
  attribute: string;
  property: string;
  regexp: string;
}

export interface MarkdownTokens {
  heading: string;
  link: string;
  code: string;
  codeBlock: string;
  emphasis: string;
  strong: string;
  quote: string;
  list: string;
  hr: string;
  image: string;
}

export interface StatusTokens {
  info: string;
  success: string;
  warning: string;
  error: string;
  muted: string;
}

export interface ChatTokens {
  message: string;
  emote: string;
  notice: string;
  error: string;
  system: string;
  systemText: string;
  join: string;
  joinText: string;
  leave: string;
  leaveText: string;
  warning: string;
  warningText: string;
  genderMale: string;
  genderFemale: string;
  genderNeutral: string;
  nick: string;
  nickOwner: string;
  nickOp: string;
  nickPrivate: string;
  nickSelf: string;
  nickDialog: string;
  timestamp: string;
  typing: string;
  mention: string;
}

export interface LogoTokens {
  mint: string;
  shade: string;
}

export interface EmbedTokens {
  youtube: string;
  spotify: string;
}

export interface Theme {
  id: string;
  name: string;
  variant: ThemeVariant;
  hues: Record<HueName, HueScale>;
  accent: HueScale;
  interactive: HueScale;
  neutral: HueScale;
  text: TextTokens;
  background: BackgroundTokens;
  border: BorderTokens;
  scrollbar: ScrollbarTokens;
  diff: DiffTokens;
  syntax: SyntaxTokens;
  markdown: MarkdownTokens;
  status: StatusTokens;
  primary: ActionTokens;
  secondary: ActionTokens;
  destructive: ActionTokens;
  chat: ChatTokens;
  logo: LogoTokens;
  embed: EmbedTokens;
}

export interface ThemeDefinition {
  id: string;
  name: string;
  variant: ThemeVariant;
  hues: Record<HueName, HueScale>;
  accent?: HueName;
  interactive?: HueName;
  neutral?: HueName;
  text: TextTokens;
  background: BackgroundTokens;
  border: BorderTokens;
  scrollbar: ScrollbarTokens;
  diff: DiffTokens;
  syntax: SyntaxTokens;
  markdown: MarkdownTokens;
  status: StatusTokens;
  primary: ActionTokens;
  secondary: ActionTokens;
  destructive: ActionTokens;
  chat?: Partial<ChatTokens>;
  logo?: Partial<LogoTokens>;
  embed?: Partial<EmbedTokens>;
}

export function defineTheme(definition: ThemeDefinition): Theme {
  const accent = definition.hues[definition.accent ?? "blue"];
  const interactive = definition.hues[definition.interactive ?? "cyan"];
  const neutral = definition.hues[definition.neutral ?? "gray"];
  const genderStep = definition.variant === "dark" ? 300 : 600;
  const chat: ChatTokens = {
    message: definition.text.base,
    emote: definition.markdown.emphasis,
    notice: definition.status.info,
    error: definition.status.error,
    system: definition.text.muted,
    systemText: definition.text.base,
    join: definition.status.success,
    joinText: definition.text.base,
    leave: definition.status.error,
    leaveText: definition.text.base,
    warning: definition.status.warning,
    warningText: definition.text.base,
    genderMale: definition.hues.blue[genderStep],
    genderFemale: definition.hues.pink[genderStep],
    genderNeutral: definition.text.faint,
    nick: definition.text.base,
    nickOwner: definition.status.error,
    nickOp: definition.status.info,
    nickPrivate: definition.text.muted,
    nickSelf: accent[300],
    nickDialog: interactive[300],
    timestamp: definition.text.faint,
    typing: accent[300],
    mention: "#cd5c5c",
    ...definition.chat,
  };
  const logo: LogoTokens = {
    mint:
      definition.variant === "dark"
        ? definition.hues.green[300]
        : definition.hues.green[700],
    shade: neutral[500],
    ...definition.logo,
  };
  const embedStep = definition.variant === "dark" ? 400 : 700;
  const embed: EmbedTokens = {
    youtube: definition.hues.red[embedStep],
    spotify: definition.hues.green[embedStep],
    ...definition.embed,
  };
  return {
    ...definition,
    accent,
    interactive,
    neutral,
    chat,
    logo,
    embed,
  };
}
