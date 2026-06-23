import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

interface Message {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
  roomId: string;
}

interface MessagesData {
  messages: Message[];
}

export function useLiveMessages(roomId: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!roomId) return;

    const es = new EventSource(
      `http://localhost:3000/api/messages/stream?roomId=${roomId}`,
      { withCredentials: true },
    );

    es.onmessage = (e) => {
      const msg = JSON.parse(e.data) as Message;

      queryClient.setQueryData<MessagesData>(["messages", roomId], (old) => {
        const prev = old?.messages ?? [];
        if (prev.some((m) => m.id === msg.id)) return old;
        return { messages: [...prev, msg] };
      });
    };

    es.addEventListener("destroy", () => {
      es.close();
      queryClient.removeQueries({ queryKey: ["messages", roomId] });
      window.location.href = "/?destroyed=true";
    });

    return () => es.close();
  }, [roomId, queryClient]);
}
