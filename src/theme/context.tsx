
import { createContext, useContext } from "solid-js";
import type { JSX } from "@opentui/solid";
import type { Theme } from "./tokens";

const ThemeContext = createContext<() => Theme>();

export interface ThemeProviderProps {
  theme: Theme;
  children: JSX.Element;
}

export function ThemeProvider(props: ThemeProviderProps): JSX.Element {
  const accessor = () => props.theme;
  return (
    <ThemeContext.Provider value={accessor}>
      {props.children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): Theme {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return new Proxy({} as Theme, {
    get(_target, prop) {
      return Reflect.get(ctx(), prop);
    },
    has(_target, prop) {
      return Reflect.has(ctx(), prop);
    },
    ownKeys() {
      return Reflect.ownKeys(ctx());
    },
    getOwnPropertyDescriptor(_target, prop) {
      const descriptor = Reflect.getOwnPropertyDescriptor(ctx(), prop);
      return descriptor ? { ...descriptor, configurable: true } : undefined;
    },
  });
}
