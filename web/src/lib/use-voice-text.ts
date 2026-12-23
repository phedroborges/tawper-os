"use client";

import { useEffect, useRef, useState } from "react";
import { aiTranscribe } from "@/server/ai/actions";
import { useUI } from "./ui-store";

/** Grava pelo microfone e devolve o texto transcrito em `onText`. `toggle` começa ou para a gravação. */
export function useVoiceText({ fileName, retryHint, onText }: { fileName: string; retryHint: string; onText: (text: string) => void }) {
  const toast = useUI((s) => s.toast);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);

  const stop = () => {
    const rec = recorder.current;
    if (rec && rec.state !== "inactive") rec.stop();
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop();
    };
  }, []);

  const toggle = async () => {
    if (recording) return stop();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast("Áudio indisponível neste navegador", { tone: "warn" });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        recorder.current = null;
        if (alive.current) setRecording(false);
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 400) return;
        if (alive.current) setTranscribing(true);
        const fd = new FormData();
        fd.append("file", blob, fileName);
        void aiTranscribe(fd)
          .then((res) => {
            if (!alive.current) return;
            if (!res?.trim()) return void toast("Não consegui transcrever o áudio", { sub: retryHint, tone: "warn" });
            onText(res.trim());
          })
          .catch(() => {
            if (alive.current) toast("Não consegui transcrever o áudio", { tone: "warn" });
          })
          .finally(() => {
            if (alive.current) setTranscribing(false);
          });
      };
      rec.start();
      setRecording(true);
    } catch {
      toast("Permita o uso do microfone para gravar áudio", { tone: "warn" });
    }
  };

  return { recording, transcribing, toggle };
}
