"use client";

import { useUsername } from "@/hooks/use-username";
import { client } from "@/lib/client";
import {
  MAX_IMAGE_BYTES,
  MAX_INPUT_FILE_BYTES,
  compressImageToDataUrl,
} from "@/lib/image-upload";
import { useRealtime } from "@/lib/realtime-client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const ACCEPT_IMAGES = "image/jpeg,image/png,image/gif,image/webp";

function formatTimeRemaining(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

const Page = () => {
  const params = useParams();
  const roomId = params.roomId as string;

  const router = useRouter();

  const { username } = useUsername();
  const [input, setInput] = useState("");
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [copyStatus, setCopyStatus] = useState("COPY");
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null);

  const { data: ttlData } = useQuery({
    queryKey: ["ttl", roomId],
    queryFn: async () => {
      const res = await client.room.ttl.get({ query: { roomId } });
      return res.data;
    },
  });

  useEffect(() => {
    if (ttlData?.ttl !== undefined) setTimeRemaining(ttlData.ttl);
  }, [ttlData]);

  useEffect(() => {
    if (timeRemaining === null || timeRemaining < 0) return;

    if (timeRemaining === 0) {
      router.push("/?destroyed=true");
      return;
    }

    const interval = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [timeRemaining, router]);

  const { data: messages, refetch } = useQuery({
    queryKey: ["messages", roomId],
    queryFn: async () => {
      const res = await client.messages.get({ query: { roomId } });
      return res.data;
    },
  });

  const { mutate: sendMessage, isPending } = useMutation({
    mutationFn: async ({
      text,
      imageDataUrl,
    }: {
      text: string;
      imageDataUrl?: string;
    }) => {
      await client.messages.post(
        {
          sender: username,
          text,
          ...(imageDataUrl ? { imageDataUrl } : {}),
        },
        { query: { roomId } },
      );

      setInput("");
      setPendingImage(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
  });

  const onPickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ACCEPT_IMAGES.split(",").includes(file.type)) {
      window.alert("Use JPEG, PNG, GIF, or WebP.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_INPUT_FILE_BYTES) {
      window.alert(
        `Choose an image under ${MAX_INPUT_FILE_BYTES / (1024 * 1024)} MB (it will be compressed before sending).`,
      );
      e.target.value = "";
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPendingImage(dataUrl);
    } catch (err) {
      window.alert(
        err instanceof Error ? err.message : "Could not compress that image.",
      );
      e.target.value = "";
    }
  };

  const submitMessage = () => {
    const text = input.trim();
    if (!text && !pendingImage) return;
    sendMessage({
      text,
      ...(pendingImage ? { imageDataUrl: pendingImage } : {}),
    });
    inputRef.current?.focus();
  };

  useRealtime({
    channels: [roomId],
    events: ["chat.message", "chat.destroy"],
    onData: ({ event }) => {
      if (event === "chat.message") {
        refetch();
      }

      if (event === "chat.destroy") {
        router.push("/?destroyed=true");
      }
    },
  });

  const { mutate: destroyRoom } = useMutation({
    mutationFn: async () => {
      await client.room.delete(null, { query: { roomId } });
    },
  });

  const copyRoomId = () => {
    navigator.clipboard.writeText(roomId);
    setCopyStatus("COPIED!");
    setTimeout(() => setCopyStatus("COPY"), 2000);
  };

  return (
    <main className="flex flex-col h-screen max-h-screen overflow-hidden">
      <header className="border-b border-zinc-800 p-4 flex items-center justify-between bg-zinc-900/30">
        <div className="flex items-center gap-4">
          <div className="flex flex-col">
            <span className="text-xs text-zinc-500 uppercase">Room ID</span>
            <div className="flex items-center gap-2">
              <span className="font-bold text-green-500 truncate">
                {roomId.slice(0, 10) + "..."}
              </span>
              <button
                type="button"
                onClick={copyRoomId}
                className="text-[10px] bg-zinc-800 hover:bg-zinc-700 px-2 py-0.5 rounded text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                {copyStatus}
              </button>
            </div>
          </div>

          <div className="h-8 w-px bg-zinc-800" />

          <div className="flex flex-col">
            <span className="text-xs text-zinc-500 uppercase">
              Self-Destruct
            </span>
            <span
              className={`text-sm font-bold flex items-center gap-2 ${
                timeRemaining !== null && timeRemaining < 60
                  ? "text-red-500"
                  : "text-amber-500"
              }`}
            >
              {timeRemaining !== null
                ? formatTimeRemaining(timeRemaining)
                : "--:--"}
            </span>
          </div>
        </div>

        <button
          onClick={() => destroyRoom()}
          className="text-xs bg-zinc-800 hover:bg-red-600 px-3 py-1.5 rounded text-zinc-400 hover:text-white font-bold transition-all group flex items-center gap-2 disabled:opacity-50"
        >
          <span className="group-hover:animate-pulse">💣</span>
          DESTROY NOW
        </button>
      </header>

      {/* MESSAGES */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin">
        {messages?.messages.length === 0 && (
          <div className="flex items-center justify-center h-full">
            <p className="text-zinc-600 text-sm font-mono">
              No messages yet, start the conversation.
            </p>
          </div>
        )}

        {messages?.messages.map((msg) => (
          <div key={msg.id} className="flex flex-col items-start">
            <div className="max-w-[80%] group">
              <div className="flex items-baseline gap-3 mb-1">
                <span
                  className={`text-xs font-bold ${
                    msg.sender === username ? "text-green-500" : "text-blue-500"
                  }`}
                >
                  {msg.sender === username ? "YOU" : msg.sender}
                </span>

                <span className="text-[10px] text-zinc-600">
                  {format(msg.timestamp, "HH:mm")}
                </span>
              </div>

              {msg.imageDataUrl ? (
                <img
                  src={msg.imageDataUrl}
                  alt=""
                  className="max-w-full max-h-72 rounded border border-zinc-800 object-contain mt-1"
                />
              ) : null}

              {msg.text?.trim() ? (
                <p className="text-sm text-zinc-300 leading-relaxed break-all mt-1">
                  {msg.text.trim()}
                </p>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <div className="p-4 border-t border-zinc-800 bg-zinc-900/30 space-y-3">
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPT_IMAGES}
          className="hidden"
          onChange={onPickImage}
        />
        {pendingImage ? (
          <div className="flex items-start gap-3 rounded border border-zinc-800 bg-zinc-950/80 p-2">
            <img
              src={pendingImage}
              alt="Preview"
              className="h-16 w-16 shrink-0 rounded object-cover border border-zinc-800"
            />
            <div className="flex flex-col gap-1 min-w-0">
              <p className="text-xs text-zinc-500">
                Compressed for chat (stored ≤ {MAX_IMAGE_BYTES / (1024 * 1024)} MB)
              </p>
              <button
                type="button"
                onClick={() => {
                  setPendingImage(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="text-xs text-red-400 hover:text-red-300 w-fit"
              >
                Remove image
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isPending}
            className="shrink-0 bg-zinc-900 border border-zinc-800 text-zinc-400 px-3 py-3 text-sm hover:bg-zinc-800 hover:text-zinc-200 transition-colors disabled:opacity-50 cursor-pointer"
            title="Attach image"
          >
            IMG
          </button>
          <div className="flex-1 relative group min-w-0">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-green-500 animate-pulse">
              {">"}
            </span>
            <input
              autoFocus
              type="text"
              value={input}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitMessage();
                }
              }}
              placeholder="Type message…"
              onChange={(e) => setInput(e.target.value)}
              className="w-full bg-black border border-zinc-800 focus:border-zinc-700 focus:outline-none transition-colors text-zinc-100 placeholder:text-zinc-700 py-3 pl-8 pr-4 text-sm"
            />
          </div>

          <button
            type="button"
            onClick={() => submitMessage()}
            disabled={(!input.trim() && !pendingImage) || isPending}
            className="shrink-0 bg-zinc-800 text-zinc-400 px-4 sm:px-6 text-sm font-bold hover:text-zinc-200 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            SEND
          </button>
        </div>
      </div>
    </main>
  );
};

export default Page;
