import { nanoid } from "nanoid";
import { useCallback, useEffect, useState } from "react";

const ANIMALS = ["wolf", "hawk", "bear", "shark"];
const STORAGE_KEY = "chat_username";

const generateUsername = () => {
  const word = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
  return `anonymous-${word}-${nanoid(5)}`;
};

export const useUsername = () => {
  const [username, setUsername] = useState("");

  const regenerate = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    const next = generateUsername();
    try {
      sessionStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    setUsername(next);
  }, []);

  useEffect(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore — migrate off localStorage */
    }

    const nav = performance.getEntriesByType?.("navigation")?.[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (nav?.type === "reload") {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }
    }

    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored) {
        setUsername(stored);
        return;
      }
    } catch {
      /* ignore */
    }

    const generated = generateUsername();
    try {
      sessionStorage.setItem(STORAGE_KEY, generated);
    } catch {
      /* ignore */
    }
    setUsername(generated);
  }, []);

  return { username, regenerate };
};
