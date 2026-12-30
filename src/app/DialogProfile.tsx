
import { Match, Show, Switch, createEffect, createMemo, createSignal, onCleanup, type JSX } from "solid-js";
import { useRenderer } from "@opentui/solid";
import type { BoxRenderable, ScrollBoxRenderable } from "@opentui/core";
import { t, tPlural, type TranslationKey } from "../i18n";
import { reveal } from "../spinchat/obfuscation";
import type { UserInfo, UserInfoErrorCode } from "../spinchat/userinfo";
import {
  createItermImageOverlay,
  createMarkerRaster,
  fetchProfilePhoto,
  fitItermImageSize,
  getItermImageNativeSession,
  readImageDimensions,
  resolveItermImageTarget,
  type ItermImageEventSource,
} from "../terminal/itermImage";
import { createItermImageMetrics } from "./imageOverlay";
import { nativeImageProtocol } from "./imageProtocol";
import { useModalOwner, useOverlayOcclusion } from "./overlayOcclusion";
import {
  DEFAULT_IMAGE_PROTOCOL,
  type ImageProtocolPreference,
} from "./settings";
import { useTheme } from "../theme";

export type DialogProfileErrorCode = UserInfoErrorCode | "unknown";

export type DialogProfileState =
  | { status: "loading"; nick: string }
  | { status: "loaded"; nick: string; info: UserInfo }
  | { status: "error"; nick: string; errorCode: DialogProfileErrorCode };

const PROFILE_ERROR_KEYS: Record<DialogProfileErrorCode, TranslationKey> = {
  "http": "dialog.profile.error.http",
  "rate-limited": "dialog.profile.error.rateLimited",
  "server-error": "dialog.profile.error.serverError",
  "timeout": "dialog.profile.error.timeout",
  "network": "dialog.profile.error.network",
  "invalid-response": "dialog.profile.error.invalidResponse",
  "invalid-nick": "dialog.profile.error.invalidNick",
  "unknown": "dialog.profile.error.unknown",
};

const AIM_KEYS: Readonly<Record<string, TranslationKey>> = {
  [reveal("UVpIYFlNVlpRW0w=")]: "dialog.profile.aim.newFriends",
  [reveal("W15LVlFY")]: "dialog.profile.aim.dating",
  [reveal("UlpaSw==")]: "dialog.profile.aim.meet",
};

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function selectProfilePhoto(
  info: Pick<UserInfo, "photourl" | "fullphoto">,
): string | null {
  for (const raw of [info.fullphoto, info.photourl]) {
    if (typeof raw !== "string" || raw.trim().length === 0) continue;
    const candidate = raw.startsWith("//") ? `https:${raw}` : raw;
    if (isHttpUrl(candidate)) return candidate;
  }
  return null;
}

function loadingProfile(
  state: DialogProfileState | null,
): DialogProfileState | null {
  return state === null || state.status === "loading" ? state : null;
}

function failedProfile(
  state: DialogProfileState | null,
): Extract<DialogProfileState, { status: "error" }> | null {
  return state !== null && state.status === "error" ? state : null;
}

function loadedProfile(
  state: DialogProfileState | null,
): Extract<DialogProfileState, { status: "loaded" }> | null {
  return state !== null && state.status === "loaded" ? state : null;
}

export function profilePhotoSize(availableWidth: number): {
  width: number;
  height: number;
} {
  const width = Math.max(1, Math.floor(availableWidth));
  return { width, height: Math.max(1, Math.ceil(width / 2)) };
}

type ProfilePhotoLoad =
  | { status: "loading"; url: string }
  | { status: "loaded"; url: string; bytes: Uint8Array }
  | { status: "error"; url: string };

function loadingPhoto(
  photo: ProfilePhotoLoad,
): Extract<ProfilePhotoLoad, { status: "loading" }> | null {
  return photo.status === "loading" ? photo : null;
}

function loadedPhoto(
  photo: ProfilePhotoLoad,
): Extract<ProfilePhotoLoad, { status: "loaded" }> | null {
  return photo.status === "loaded" ? photo : null;
}

function ProfilePhoto(props: {
  url: string;
  availableWidth: number;
  viewport: ScrollBoxRenderable | null;
  imageEvents: ItermImageEventSource;
  imageProtocol: ImageProtocolPreference;
}): JSX.Element {
  const theme = useTheme();
  const renderer = useRenderer();
  const occlusion = useOverlayOcclusion();
  const modalOwner = useModalOwner();
  const size = () => profilePhotoSize(props.availableWidth);

  const [photo, setPhoto] = createSignal<ProfilePhotoLoad>({
    status: "loading",
    url: props.url,
  });
  const [markerFlip, setMarkerFlip] = createSignal<0 | 1>(0);
  const [overlayFailed, setOverlayFailed] = createSignal(false);
  const { cellSize } = createItermImageMetrics(renderer, props.imageEvents);
  let slotRef: BoxRenderable | null = null;

  createEffect(() => {
    const url = props.url;
    const controller = new AbortController();
    setPhoto({ status: "loading", url });
    void fetchProfilePhoto(url, { signal: controller.signal }).then(
      (bytes) => {
        if (controller.signal.aborted) return;
        setPhoto({ status: "loaded", url, bytes });
      },
      () => {
        if (controller.signal.aborted) return;
        setPhoto({ status: "error", url });
      },
    );
    onCleanup(() => {
      controller.abort();
    });
  });
  createEffect(() => {
    props.url;
    props.imageProtocol;
    setOverlayFailed(false);
  });

  const imageDimensions = createMemo(() => {
    const current = photo();
    if (current.status !== "loaded") return null;
    return readImageDimensions(current.bytes);
  });

  const fitted = createMemo(() => {
    const dimensions = imageDimensions();
    if (!dimensions) return null;
    const box = size();
    return fitItermImageSize(
      dimensions,
      box.width,
      box.height,
      cellSize(),
    );
  });
  const slotWidth = () => fitted()?.width ?? size().width;
  const slotHeight = () => fitted()?.height ?? size().height;

  const overlayEnabled = () =>
    props.imageProtocol === "iterm2" &&
    !overlayFailed() &&
    imageDimensions() !== null;
  const displayablePhoto = () => {
    const loaded = loadedPhoto(photo());
    if (!loaded) return null;
    if (props.imageProtocol === "iterm2" && overlayFailed()) return null;
    return loaded;
  };

  createEffect(() => {
    const current = photo();
    const protocol = props.imageProtocol;
    if (
      current.status !== "loaded" ||
      protocol !== "iterm2" ||
      !overlayEnabled()
    ) {
      return;
    }

    const overlay = createItermImageOverlay({
      renderer: props.imageEvents,
      write: (bytes) => {
        const session = getItermImageNativeSession(renderer);
        if (!session) throw new Error("Terminal session unavailable");
        return session.write(bytes);
      },
      image: current.bytes,
      getTarget: () => {
        const geometry = fitted();
        if (!geometry) return null;
        return resolveItermImageTarget({
          slot: slotRef,
          viewport: props.viewport?.viewport ?? null,
          terminalWidth: renderer.width,
          terminalHeight: renderer.height,
          fit: geometry.fit,
          background: theme.background.raised,
          suspended: false,
          isOccluded: (rect) => occlusion?.isOccluded(rect, modalOwner) ?? false,
        });
      },
      onToggleMarker: () =>
        setMarkerFlip((value) => (value === 0 ? 1 : 0)),
      onError: () => setOverlayFailed(true),
    });
    renderer.requestRender();
    onCleanup(() => overlay.dispose());
  });

  return (
    <box
      width="100%"
      height={slotHeight()}
      flexShrink={0}
      flexDirection="row"
      justifyContent="center"
    >
      <Switch
        fallback={
          <text
            height={slotHeight()}
            fg={theme.text.faint}
            wrapMode="word"
          >
            {t("dialog.profile.photoError")}
          </text>
        }
      >
        <Match when={loadingPhoto(photo())}>
          <box
            width={size().width}
            height={size().height}
            flexShrink={0}
            alignItems="center"
            justifyContent="center"
          >
            <text fg={theme.text.faint} wrapMode="word">
              {t("dialog.profile.photoLoading")}
            </text>
          </box>
        </Match>
        <Match when={displayablePhoto()}>
          {(loaded) => (
            <Show
              when={overlayEnabled()}
              fallback={
                <Show
                  when={props.imageProtocol !== "iterm2"}
                  fallback={
                    <text
                      height={slotHeight()}
                      fg={theme.text.faint}
                      wrapMode="word"
                    >
                      {t("dialog.profile.photoError")}
                    </text>
                  }
                >
                  <image
                    id="sidebar-profile-photo"
                    source={loaded().bytes}
                    width={slotWidth()}
                    height={slotHeight()}
                    protocol={nativeImageProtocol(props.imageProtocol)}
                    fit="fit"
                  />
                </Show>
              }
            >
              <box
                ref={(element) => {
                  slotRef = element ?? null;
                }}
                id="sidebar-profile-marker"
                width={slotWidth()}
                height={slotHeight()}
                flexShrink={0}
                backgroundColor={theme.background.raised}
              >
                <text
                  fg={theme.background.raised}
                  bg={theme.background.raised}
                  wrapMode="none"
                >
                  {createMarkerRaster(slotWidth(), slotHeight(), markerFlip())}
                </text>
              </box>
            </Show>
          )}
        </Match>
      </Switch>
    </box>
  );
}

function ProfileFact(props: {
  icon: string;
  iconColor: string;
  textColor: string;
  label: string;
}): JSX.Element {
  return (
    <box flexDirection="row" gap={1} flexShrink={1} minWidth={0}>
      <text fg={props.iconColor} flexShrink={0}>
        {props.icon}
      </text>
      <text
        fg={props.textColor}
        wrapMode="word"
        flexShrink={1}
        minWidth={0}
      >
        {props.label}
      </text>
    </box>
  );
}

export interface DialogProfileProps {
  state: DialogProfileState | null;
  width: number;
  viewport?: ScrollBoxRenderable | null;
  imageEvents: ItermImageEventSource;
  imageProtocol?: ImageProtocolPreference;
}

export function DialogProfile(props: DialogProfileProps): JSX.Element {
  const theme = useTheme();

  return (
    <box flexDirection="column" width="100%">
      <Switch
        fallback={
          <text fg={theme.text.faint} wrapMode="word">
            {t("dialog.profile.loading")}
          </text>
        }
      >
        <Match when={loadingProfile(props.state)}>
          <text fg={theme.text.faint} wrapMode="word">
            {t("dialog.profile.loading")}
          </text>
        </Match>
        <Match when={failedProfile(props.state)}>
          {(failed) => (
            <text fg={theme.status.error} wrapMode="word">
              {t(PROFILE_ERROR_KEYS[failed().errorCode])}
            </text>
          )}
        </Match>
        <Match when={loadedProfile(props.state)}>
          {(loaded) => {
            const info = () => loaded().info;
            const photoUrl = () => selectProfilePhoto(info());
            const aimKey = () => AIM_KEYS[info().aim];
            return (
              <Show
                when={info().id > 0}
                fallback={
                  <text fg={theme.text.faint} wrapMode="word">
                    {t("dialog.profile.unknown")}
                  </text>
                }
              >
                <box flexDirection="column" width="100%" gap={1}>
                  <Show when={photoUrl()}>
                    {(url) => (
                      <ProfilePhoto
                        url={url()}
                        availableWidth={props.width}
                        viewport={props.viewport ?? null}
                        imageEvents={props.imageEvents}
                        imageProtocol={
                          props.imageProtocol ?? DEFAULT_IMAGE_PROTOCOL
                        }
                      />
                    )}
                  </Show>
                  <box
                    flexDirection="row"
                    flexWrap="wrap"
                    alignItems="flex-start"
                    width="100%"
                    columnGap={2}
                    rowGap={0}
                  >
                    <ProfileFact
                      icon={info().online > 0 ? "●" : "○"}
                      iconColor={
                        info().online > 0
                          ? theme.status.success
                          : theme.text.faint
                      }
                      textColor={
                        info().online > 0 ? theme.text.base : theme.text.faint
                      }
                      label={
                        info().online > 0
                          ? t("dialog.profile.online")
                          : t("dialog.profile.offline")
                      }
                    />
                    <Show when={info().sex === 1 || info().sex === 2}>
                      <ProfileFact
                        icon={info().sex === 1 ? "♂" : "♀"}
                        iconColor={
                          info().sex === 1
                            ? theme.chat.genderMale
                            : theme.chat.genderFemale
                        }
                        textColor={theme.text.base}
                        label={
                          info().sex === 1
                            ? t("dialog.profile.sex.male")
                            : t("dialog.profile.sex.female")
                        }
                      />
                    </Show>
                    <Show when={info().age > 0}>
                      <ProfileFact
                        icon="◷"
                        iconColor={theme.text.muted}
                        textColor={theme.text.base}
                        label={tPlural(info().age, {
                          one: t("dialog.profile.age.one"),
                          other: t("dialog.profile.age.other"),
                        })}
                      />
                    </Show>
                    <Show when={info().location.trim().length > 0}>
                      <ProfileFact
                        icon="⌖"
                        iconColor={theme.text.muted}
                        textColor={theme.text.base}
                        label={t("dialog.profile.location", {
                          location: info().location.trim(),
                        })}
                      />
                    </Show>
                    <Show when={aimKey()}>
                      {(key) => (
                        <ProfileFact
                          icon="♡"
                          iconColor={theme.text.muted}
                          textColor={theme.text.base}
                          label={t(key())}
                        />
                      )}
                    </Show>
                    <Show when={info().nofake > 0}>
                      <ProfileFact
                        icon="✓"
                        iconColor={theme.status.success}
                        textColor={theme.status.success}
                        label={t("dialog.profile.nofake")}
                      />
                    </Show>
                    <Show when={info().underage > 0}>
                      <ProfileFact
                        icon="⚠"
                        iconColor={theme.status.warning}
                        textColor={theme.status.warning}
                        label={t("dialog.profile.underage")}
                      />
                    </Show>
                  </box>
                </box>
              </Show>
            );
          }}
        </Match>
      </Switch>
    </box>
  );
}
