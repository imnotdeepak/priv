"use client";

import { useUsername } from "@/hooks/use-username";
import { client } from "@/lib/client";
import { useMutation } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

const ROOM_TTL_OPTIONS = [
  { label: "5 minutes", seconds: 300 },
  { label: "10 minutes", seconds: 600 },
  { label: "30 minutes", seconds: 1800 },
  { label: "1 hour", seconds: 3600 },
  { label: "2 hours", seconds: 7200 },
] as const;

const Page = () => {
  return (
    <Suspense>
      <Lobby />
    </Suspense>
  );
};

export default Page;

function Lobby() {
  const { username, regenerate } = useUsername();
  const router = useRouter();
  const destroyedRegenDone = useRef(false);

  const [joinRoomId, setJoinRoomId] = useState("");
  const [roomTtlSeconds, setRoomTtlSeconds] = useState<number>(
    ROOM_TTL_OPTIONS[1].seconds,
  );

  const searchParams = useSearchParams();
  const wasDestroyed = searchParams.get("destroyed") === "true";
  const error = searchParams.get("error");

  const [navigationChecked, setNavigationChecked] = useState(false);
  const [isReloadNavigation, setIsReloadNavigation] = useState(false);

  useEffect(() => {
    const nav = performance.getEntriesByType(
      "navigation",
    )[0] as PerformanceNavigationTiming | undefined;
    setIsReloadNavigation(nav?.type === "reload");
    setNavigationChecked(true);
  }, []);

  const showDestroyedBanner =
    navigationChecked && wasDestroyed && !isReloadNavigation;

  // Strip error params so stale ?error=… doesn’t linger on refresh.
  useEffect(() => {
    if (!error) return;
    router.replace("/");
  }, [error, router]);

  // Refresh with ?destroyed=true → clean URL, no banner (handled by showDestroyedBanner).
  useEffect(() => {
    if (!navigationChecked || !wasDestroyed || !isReloadNavigation) return;
    router.replace("/");
  }, [navigationChecked, wasDestroyed, isReloadNavigation, router]);

  useEffect(() => {
    if (!wasDestroyed) {
      destroyedRegenDone.current = false;
      return;
    }
    if (!showDestroyedBanner) return;
    if (destroyedRegenDone.current) return;
    destroyedRegenDone.current = true;
    regenerate();
  }, [wasDestroyed, showDestroyedBanner, regenerate]);

  const goToRoom = (roomId: string) => {
    const id = roomId.trim();
    if (!id) return;
    router.push(`/room/${encodeURIComponent(id)}`);
  };

  const { mutate: createRoom } = useMutation({
    mutationFn: async () => {
      const res = await client.room.create.post({
        ttlSeconds: roomTtlSeconds,
      });

      if (res.status === 200) {
        router.push(`/room/${res.data?.roomId}`);
      }
    },
  });

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-8">
        {showDestroyedBanner && (
          <div className="bg-red-950/50 border border-red-900 p-4 text-center">
            <p className="text-red-500 text-sm font-bold">ROOM DESTROYED</p>
            <p className="text-zinc-500 text-xs mt-1">
              All messages were permanently deleted.
            </p>
          </div>
        )}
        {error === "room-not-found" && (
          <div className="bg-red-950/50 border border-red-900 p-4 text-center">
            <p className="text-red-500 text-sm font-bold">ROOM NOT FOUND</p>
            <p className="text-zinc-500 text-xs mt-1">
              This room may have expired or never existed.
            </p>
          </div>
        )}
        {error === "room-full" && (
          <div className="bg-red-950/50 border border-red-900 p-4 text-center">
            <p className="text-red-500 text-sm font-bold">ROOM FULL</p>
            <p className="text-zinc-500 text-xs mt-1">
              This room is at maximum capacity.
            </p>
          </div>
        )}

        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-green-500">
            {">"}private_chat
          </h1>
          <p className="text-zinc-500 text-sm">
            A private, self-destructing chat room.
          </p>
        </div>

        <div className="border border-zinc-800 bg-zinc-900/50 p-6 backdrop-blur-md space-y-6">
          <div className="space-y-2">
            <label className="flex items-center text-zinc-500 text-sm">
              Join with room code
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={joinRoomId}
                onChange={(e) => setJoinRoomId(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") goToRoom(joinRoomId);
                }}
                placeholder="Paste room ID…"
                className="flex-1 min-w-0 bg-zinc-950 border border-zinc-800 p-3 text-sm text-zinc-100 placeholder:text-zinc-600 font-mono focus:border-zinc-600 focus:outline-none"
                spellCheck={false}
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => goToRoom(joinRoomId)}
                className="shrink-0 bg-zinc-800 text-zinc-100 px-4 text-sm font-bold hover:bg-zinc-700 transition-colors cursor-pointer disabled:opacity-50"
                disabled={!joinRoomId.trim()}
              >
                JOIN
              </button>
            </div>
          </div>

          <div className="h-px bg-zinc-800" />

          <div className="space-y-5">
            <div className="space-y-2">
              <label className="flex items-center text-zinc-500 text-sm">
                Your identity
              </label>

              <div className="flex items-center gap-3">
                <div className="flex-1 bg-zinc-950 border border-zinc-800 p-3 text-sm text-zinc-400 font-mono">
                  {username}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="room-ttl"
                className="flex items-center text-zinc-500 text-sm"
              >
                Room stays active for
              </label>
              <select
                id="room-ttl"
                value={roomTtlSeconds}
                onChange={(e) =>
                  setRoomTtlSeconds(Number(e.target.value))
                }
                className="w-full appearance-none bg-zinc-950 bg-size-[1rem] bg-position-[right_0.75rem_center] bg-no-repeat pr-10 border border-zinc-800 p-3 text-sm text-zinc-200 focus:border-zinc-600 focus:outline-none cursor-pointer bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20fill=%27none%27%20viewBox=%270%200%2024%2024%27%20stroke=%27%2371717a%27%3E%3Cpath%20stroke-linecap=%27round%27%20stroke-linejoin=%27round%27%20stroke-width=%272%27%20d=%27M19%209l-7%207-7-7%27/%3E%3C/svg%3E')]"
              >
                {ROOM_TTL_OPTIONS.map((opt) => (
                  <option key={opt.seconds} value={opt.seconds}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => createRoom()}
              className="w-full bg-zinc-100 text-black p-3 text-sm font-bold hover:bg-zinc-50 hover:text-black transition-colors cursor-pointer disabled:opacity-50"
            >
              CREATE SECURE ROOM
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
